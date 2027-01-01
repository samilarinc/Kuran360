package expo.modules.quranspeech

import android.net.Uri
import android.system.Os
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.typedarray.Float32Array
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Longest recording kept; the app stops earlier (MAX_RECORDING_SECONDS in src/services/verseFinder.ts). */
private const val MAX_RECORDING_SECONDS = 60

/**
 * Speech recognition for the verse finder and memorization check on Android: microphone
 * recording, audio file decoding, playback, the FastConformer model and the small model that hears
 * sounds, which also follows the microphone live. Also runs the topic search's embedding model, as
 * it shares ONNX Runtime with them.
 *
 * Samples cross to JS only through the synchronous putSamples/takeSamples, since a typed array
 * can only be read on the JS thread; the async functions take or return a handle to them.
 */
class QuranSpeechModule : Module() {
  init {
    // Read when ONNX Runtime's library is loaded, which the first model does
    Os.setenv("ORT_DISABLE_TELEMETRY", "1", true)
  }

  private val buffers = ConcurrentHashMap<Int, FloatArray>()
  private val nextHandle = AtomicInteger(1)
  @Volatile
  private var recorder: Recorder? = null
  private var model: FastConformer? = null
  private var modelDir: String? = null
  private var soundModel: SoundModel? = null
  private var soundModelPath: String? = null
  private val modelLock = Mutex()
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
  @Volatile
  private var listening: Listening? = null
  private var embedder: E5Embedder? = null
  private val embedderLock = Mutex()

  private fun store(samples: FloatArray): Int = nextHandle.getAndIncrement().also { buffers[it] = samples }

  private fun take(handle: Int): FloatArray = buffers.remove(handle) ?: throw IllegalArgumentException("Unknown audio handle")

  private fun samplesResult(samples: FloatArray, truncated: Boolean = false) =
    mapOf("handle" to store(samples), "length" to samples.size, "truncated" to truncated)

  /** Feeds the microphone to the sound model; `id` marks its events, so JS can drop those of a session it left. */
  private inner class Listening(private val id: Int, private val model: SoundModel) {
    private val audio = Channel<FloatArray>(Channel.UNLIMITED)
    private val microphone = LiveMicrophone { audio.trySend(it) }
    private val rest = CompletableDeferred<FloatArray>()
    @Volatile
    private var stopping = false

    init {
      scope.launch {
        try {
          model.open().use { stream ->
            var unsent = FloatArray(0)
            for (samples in audio) {
              val scores = guarded { stream.push(samples) }
              if (stopping) unsent += scores
              else if (scores.isNotEmpty()) sendEvent("onHeard", samplesResult(scores) + ("id" to id))
            }
            rest.complete(unsent + guarded { stream.end() })
          }
        } catch (error: Throwable) {
          microphone.stop()
          rest.completeExceptionally(error)
          if (!stopping) sendEvent("onListeningError", mapOf("id" to id, "message" to (error.message ?: error.toString())))
        }
      }
    }

    /** The model may be unloaded between two steps, never during one. */
    private suspend fun guarded(step: () -> FloatArray): FloatArray = modelLock.withLock {
      if (soundModel !== model) throw IllegalStateException("Model unloaded")
      step()
    }

    /** Stops the microphone and returns the scores not sent yet, once everything said has been heard. */
    suspend fun stop(): FloatArray {
      stopping = true
      microphone.stop()
      audio.close()
      return rest.await()
    }

    fun cancel() {
      stopping = true
      microphone.stop()
      audio.cancel()
    }
  }

  private fun closeModels() {
    model?.close()
    model = null
    modelDir = null
    soundModel?.close()
    soundModel = null
    soundModelPath = null
  }

  override fun definition() = ModuleDefinition {
    Name("QuranSpeech")

    Events("onHeard", "onListeningError")

    /** This build has the Quick Settings tile, which needs files from the app (src/services/verseTile.ts). */
    Constants("hasVerseTile" to true)

    OnDestroy {
      recorder?.stop()
      listening?.cancel()
      scope.cancel()
      closeModels()
      embedder?.close()
    }

    AsyncFunction("startRecording") {
      recorder?.stop()
      recorder = Recorder(MAX_RECORDING_SECONDS)
    }

    AsyncFunction("stopRecording") {
      val samples = recorder?.stop() ?: throw IllegalStateException("Not recording")
      recorder = null
      samplesResult(samples)
    }

    Function("cancelRecording") {
      recorder?.stop()
      recorder = null
    }

    AsyncFunction("decodeFile") Coroutine { uri: String, maxSeconds: Int ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val decoded = withContext(Dispatchers.IO) { decodeAudioFile(context, Uri.parse(uri), maxSeconds) }
      samplesResult(decoded.samples, decoded.truncated)
    }

    /** Copies samples from JS into a new handle. */
    Function("putSamples") { data: Float32Array ->
      val samples = FloatArray(data.length)
      data.toDirectBuffer().asFloatBuffer().get(samples)
      store(samples)
    }

    /** Copies a handle's samples into `out` (sized from the handle's length) and frees it. */
    Function("takeSamples") { handle: Int, out: Float32Array ->
      out.toDirectBuffer().asFloatBuffer().put(take(handle))
    }

    Function("releaseSamples") { handle: Int ->
      buffers.remove(handle)
    }

    AsyncFunction("play") Coroutine { handle: Int ->
      playSamples(take(handle))
    }

    /** Loads the model from a folder holding encoder.int8.onnx, decoder.int8.onnx and tokens.txt. */
    AsyncFunction("loadModel") Coroutine { dir: String ->
      modelLock.withLock {
        if (model == null || modelDir != dir) {
          model?.close()
          model = null
          model = withContext(Dispatchers.Default) { FastConformer(File(dir)) }
          modelDir = dir
        }
      }
    }

    AsyncFunction("unloadModel") Coroutine { ->
      modelLock.withLock {
        closeModels()
      }
    }

    AsyncFunction("transcribe") Coroutine { handle: Int ->
      val audio = take(handle)
      modelLock.withLock {
        val loaded = model ?: throw IllegalStateException("Model not loaded")
        val started = System.currentTimeMillis()
        val text = withContext(Dispatchers.Default) { loaded.transcribe(audio) }
        mapOf("text" to text, "ms" to (System.currentTimeMillis() - started))
      }
    }

    /** Loads the small model that hears sounds; needed by hearSounds and startListening. */
    AsyncFunction("loadSoundModel") Coroutine { path: String ->
      modelLock.withLock {
        if (soundModel == null || soundModelPath != path) {
          soundModel?.close()
          soundModel = null
          soundModel = withContext(Dispatchers.Default) { SoundModel(File(path)) }
          soundModelPath = path
        }
      }
    }

    /** Returns the token scores of a whole recording as samples (see SoundModel.Stream.push). */
    AsyncFunction("hearSounds") Coroutine { handle: Int ->
      val audio = take(handle)
      modelLock.withLock {
        val loaded = soundModel ?: throw IllegalStateException("Model not loaded")
        val started = System.currentTimeMillis()
        val scores = withContext(Dispatchers.Default) { loaded.open().use { it.push(audio) + it.end() } }
        samplesResult(scores) + ("ms" to (System.currentTimeMillis() - started))
      }
    }

    /** Listens until stopListening, sending the scores as onHeard events. */
    AsyncFunction("startListening") { id: Int ->
      listening?.cancel()
      listening = null
      listening = Listening(id, soundModel ?: throw IllegalStateException("Model not loaded"))
    }

    AsyncFunction("stopListening") Coroutine { ->
      val session = listening ?: throw IllegalStateException("Not listening")
      listening = null
      samplesResult(session.stop())
    }

    Function("cancelListening") {
      listening?.cancel()
      listening = null
    }

    /** Loads the topic search model from a folder holding tokenizer.json and onnx/model_quantized.onnx. */
    AsyncFunction("loadEmbedder") Coroutine { dir: String ->
      embedderLock.withLock {
        if (embedder == null) embedder = withContext(Dispatchers.Default) { E5Embedder(File(dir)) }
      }
    }

    AsyncFunction("unloadEmbedder") Coroutine { ->
      embedderLock.withLock {
        embedder?.close()
        embedder = null
      }
    }

    AsyncFunction("embed") Coroutine { text: String ->
      embedderLock.withLock {
        val loaded = embedder ?: throw IllegalStateException("Embedding model not loaded")
        withContext(Dispatchers.Default) { loaded.embed(text) }.toList()
      }
    }
  }
}

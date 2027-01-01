package expo.modules.quranspeech

import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.system.Os
import org.json.JSONArray
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Listens to a recitation and looks for its verse while it goes on: the first look is after a few seconds, and it
 * ends as soon as one place in the Quran fits well. `onResult` and `onSearching` come on the main thread.
 */
class VerseListener(private val data: VerseTileData, private val onSearching: () -> Unit, private val onResult: (Result) -> Unit) {
  sealed interface Result {
    /** `places` is how many places in the Quran have these words. */
    class Found(val verses: List<VerseTileData.Verse>, val places: Int) : Result
    data object NotFound : Result
    class Failed(val error: Throwable) : Result
  }

  /** Runs the model, so it is never closed in the middle of its work. */
  private val worker = Executors.newSingleThreadExecutor()
  private val main = Handler(Looper.getMainLooper())
  private var engine: Engine? = null
  private var session: Session? = null

  /** How loud the last tenth of a second was, 0-1. */
  val level: Float get() = session?.level ?: 0f

  /** Starts over; the microphone opens at once, while the model may still be loading. */
  fun start() {
    session?.cancel()
    val started = try {
      Session()
    } catch (error: Exception) {
      session = null
      onResult(Result.Failed(error))
      return
    }
    session = started
    worker.execute { started.run() }
  }

  /** Looks for what was heard until now instead of waiting for more. */
  fun finish() {
    session?.finish()
  }

  fun close() {
    session?.cancel()
    session = null
    worker.execute {
      engine?.close()
      engine = null
    }
    worker.shutdown()
  }

  private inner class Session {
    private val lock = Object()
    private val samples = FloatArray(MAX_SECONDS * SAMPLE_RATE)
    private var count = 0
    private var finishing = false
    private var cancelled = false
    @Volatile
    var level = 0f
      private set
    // MIC keeps the device's gain control, like the app's own page
    private val microphone = LiveMicrophone(MediaRecorder.AudioSource.MIC) { add(it) }

    private fun add(heard: FloatArray) = synchronized(lock) {
      val taken = min(heard.size, samples.size - count)
      heard.copyInto(samples, count, 0, taken)
      count += taken
      var peak = 0f
      for (sample in heard) peak = max(peak, abs(sample))
      level = peak
      lock.notifyAll()
    }

    fun finish() = synchronized(lock) {
      finishing = true
      lock.notifyAll()
    }

    fun cancel() {
      synchronized(lock) {
        cancelled = true
        lock.notifyAll()
      }
      microphone.stop()
    }

    private fun post(action: () -> Unit) = main.post { if (session === this) action() }

    /** Waits for `wanted` samples and returns everything heard; null when it was left. */
    private fun take(wanted: Int): FloatArray? = synchronized(lock) {
      while (count < wanted && !finishing && !cancelled) lock.wait()
      if (cancelled) null else samples.copyOf(count)
    }

    fun run() {
      try {
        val loaded = engine ?: Engine(data).also { engine = it }
        var wanted = FIRST_LOOK
        while (true) {
          val audio = take(wanted) ?: return
          val last = audio.size >= samples.size || synchronized(lock) { finishing }
          if (last) {
            microphone.stop()
            level = 0f
            post(onSearching)
          }
          val found = loaded.find(audio, last)
          if (found != null || last) {
            microphone.stop()
            level = 0f
            post { onResult(found ?: Result.NotFound) }
            return
          }
          wanted = min(samples.size, audio.size + NEXT_LOOK)
        }
      } catch (error: Throwable) {
        microphone.stop()
        post { onResult(Result.Failed(error)) }
      }
    }
  }

  /** The speech model of the app's page and the search over the whole Quran. */
  private class Engine(data: VerseTileData) : AutoCloseable {
    private val verses = data.readVerses()
    private val matcher: VerseMatcher
    private val transcribe: (FloatArray) -> String
    private val model: AutoCloseable

    init {
      // Read when ONNX Runtime's library is loaded
      Os.setenv("ORT_DISABLE_TELEMETRY", "1", true)
      val surahs = IntArray(verses.size) { verses[it].surah }
      if (data.network == null) {
        matcher = VerseMatcher(verses.map { it.arabic }, surahs, VerseMatcher.Script.LETTERS)
        val letters = FastConformer(data.modelDir)
        model = letters
        transcribe = letters::transcribe
      } else {
        val spoken = JSONArray(data.sounds.readText())
        matcher = VerseMatcher(verses.map { spoken.getJSONArray(it.surah - 1).getString(it.number - 1) }, surahs, VerseMatcher.Script.SOUNDS)
        val reader = SoundReader(data.modelDir.resolve("tokens.txt").readText())
        val sounds = SoundModel(data.network)
        model = sounds
        transcribe = { audio -> reader.read(sounds.open().use { it.push(audio) + it.end() }) }
      }
    }

    override fun close() = model.close()

    /** Before the end, only a sure match of one place counts. */
    fun find(audio: FloatArray, last: Boolean): Result.Found? {
      if (audio.size < SAMPLE_RATE / 2) return null
      var text = transcribe(audio)
      // The model sometimes hears nothing in a short recitation because of the silence around it
      if (text.isBlank()) text = trimSilence(audio)?.let(transcribe) ?: return null
      val matches = matcher.find(text)
      val best = matches.firstOrNull() ?: return null
      val sure = if (last) best.score >= LAST_SCORE else best.score >= SURE_SCORE && matches.size == 1 && matcher.isEnough(text)
      return if (sure) Result.Found(verses.subList(best.firstIndex, best.lastIndex + 1), matches.size) else null
    }
  }

  private companion object {
    /** Like the app's page (MAX_RECORDING_SECONDS in src/services/verseFinder.ts) */
    const val MAX_SECONDS = 15
    const val FIRST_LOOK = 4 * SAMPLE_RATE
    const val NEXT_LOOK = 2 * SAMPLE_RATE
    const val SURE_SCORE = 0.8
    /** The app's page lists weaker guesses with their percentage; here one verse is shown, so it has to be likely */
    const val LAST_SCORE = 0.6

    /** The recording without the silence around it, as in src/services/verseFinder.ts; null when there is none. */
    fun trimSilence(audio: FloatArray): FloatArray? {
      val frame = SAMPLE_RATE / 50
      val margin = SAMPLE_RATE / 10
      val levels = FloatArray(audio.size / frame) { at ->
        var sum = 0f
        for (i in at * frame until (at + 1) * frame) sum += audio[i] * audio[i]
        sqrt(sum / frame)
      }
      val threshold = (levels.maxOrNull() ?: return null) * 0.08f
      val first = levels.indexOfFirst { it > threshold }
      if (first < 0) return null
      val last = levels.indexOfLast { it > threshold }
      val speech = audio.copyOfRange(max(0, first * frame - margin), min(audio.size, (last + 1) * frame + margin))
      return speech.takeIf { it.size < audio.size }
    }
  }
}

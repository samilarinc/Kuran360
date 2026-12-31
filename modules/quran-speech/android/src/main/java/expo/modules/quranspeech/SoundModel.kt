package expo.modules.quranspeech

import ai.onnxruntime.OnnxJavaType
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import java.io.File
import java.nio.FloatBuffer
import java.nio.LongBuffer
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.pow

/**
 * The small streaming model that writes down sounds (Quran-Lab zipformer_p v3.1, NPL-1.2) on ONNX Runtime.
 * A Kotlin port of the filterbank and the stepping in public/workers/sound-model-core.js: keep the two in step.
 * It gives the raw token scores; src/utils/soundDecoder.ts turns them into sounds, so that part can change over the air.
 */
class SoundModel(file: File) : AutoCloseable {
  private val env = OrtEnvironment.getEnvironment()
  private val session: OrtSession = env.createSession(file.path, OrtSession.SessionOptions())

  override fun close() = session.close()

  fun open() = Stream()

  /** One recitation. The model takes 61 frames at a time and moves on by 48, handing its states to the next step. */
  inner class Stream : AutoCloseable {
    private val filterbank = Filterbank()
    private val frames = ArrayDeque<FloatArray>()
    private val firstStates = session.inputInfo.filterKeys { it != "x" }.mapValues { (_, node) ->
      val info = node.info as TensorInfo
      // The batch size is the only open dimension
      val shape = LongArray(info.shape.size) { max(1L, info.shape[it]) }
      val size = shape.fold(1L) { a, b -> a * b }.toInt()
      if (info.type == OnnxJavaType.INT64) OnnxTensor.createTensor(env, LongBuffer.allocate(size), shape)
      else OnnxTensor.createTensor(env, FloatBuffer.allocate(size), shape)
    }
    /** Holds the states for the next step. */
    private var last: OrtSession.Result? = null
    private var started = false

    override fun close() {
      firstStates.values.forEach { it.close() }
      last?.close()
      last = null
    }

    /** Takes 16 kHz samples and returns the scores of the steps they completed: one row of every token per output frame. */
    fun push(samples: FloatArray): FloatArray {
      if (!started) {
        started = true
        frames.addAll(filterbank.push(FloatArray(LEAD)))
      }
      frames.addAll(filterbank.push(samples))
      var scores = FloatArray(0)
      while (frames.size >= WINDOW_FRAMES) {
        scores += step()
        repeat(STEP_FRAMES) { frames.removeFirst() }
      }
      return scores
    }

    /** Pushes the last sounds through the model's look-ahead. */
    fun end(): FloatArray = push(FloatArray(TAIL))

    private fun step(): FloatArray {
      val x = FloatBuffer.allocate(WINDOW_FRAMES * MELS)
      for (i in 0 until WINDOW_FRAMES) x.put(frames[i])
      x.rewind()
      return OnnxTensor.createTensor(env, x, longArrayOf(1, WINDOW_FRAMES.toLong(), MELS.toLong())).use { input ->
        val previous = last
        val states = firstStates.mapValues { (name, first) -> previous?.get("new_$name")?.get() as OnnxTensor? ?: first }
        val result = session.run(states + ("x" to input))
        last = result
        previous?.close()
        val scores = (result.get("log_probs").get() as OnnxTensor).floatBuffer
        FloatArray(scores.remaining()).also { scores.get(it) }
      }
    }
  }
}

private const val FRAME = 400
private const val SHIFT = 160
private const val FFT_SIZE = 512
private const val MELS = 80
private const val LOW_HZ = 20.0
private const val HIGH_HZ = 7600.0
private const val ENERGY_FLOOR = 1.1920928955078125e-7
private const val WINDOW_FRAMES = 61
private const val STEP_FRAMES = 48

/** Silence before the speech, and after it. */
private const val LEAD = SAMPLE_RATE * 3 / 10
private const val TAIL = SAMPLE_RATE

private class MelFilter(val first: Int, val weights: DoubleArray)

private fun toMel(hz: Double) = 1127 * ln(1 + hz / 700)

private val soundFilters: List<MelFilter> by lazy {
  val low = toMel(LOW_HZ)
  val width = (toMel(HIGH_HZ) - low) / (MELS + 1)
  List(MELS) { band ->
    val left = low + band * width
    val places = (0 until FFT_SIZE / 2).map { bin -> bin to (toMel(bin.toDouble() * SAMPLE_RATE / FFT_SIZE) - left) / width }
      .filter { (_, at) -> at > 0 && at < 2 }
    MelFilter(places.firstOrNull()?.first ?: 0, DoubleArray(places.size) { i -> places[i].second.let { if (it <= 1) it else 2 - it } })
  }
}

// Kaldi's own window
private val poveyWindow = DoubleArray(FRAME) { (0.5 - 0.5 * cos(2 * PI * it / (FRAME - 1))).pow(0.85) }

/** Turns audio into filterbank frames as it comes in (kaldi-native-fbank, snip_edges off). */
private class Filterbank {
  private var samples = FloatArray(0)
  /** Position of samples[0] in the whole recording. */
  private var offset = 0L
  private var next = 0L

  private fun frameStart() = next * SHIFT + SHIFT / 2 - FRAME / 2

  fun push(added: FloatArray): List<FloatArray> {
    val drop = max(0L, frameStart() - offset).toInt()
    samples = samples.copyOfRange(drop, samples.size) + added
    offset += drop
    val frames = mutableListOf<FloatArray>()
    while (true) {
      val from = (frameStart() - offset).toInt()
      if (from + FRAME > samples.size) return frames
      frames += compute(from)
      next++
    }
  }

  private fun compute(from: Int): FloatArray {
    val re = DoubleArray(FFT_SIZE)
    val im = DoubleArray(FFT_SIZE)
    var mean = 0.0
    for (i in 0 until FRAME) {
      // The first frames reach before the start, where the audio is mirrored
      val at = from + i
      re[i] = samples[if (at < 0) -at - 1 else at].toDouble()
      mean += re[i] / FRAME
    }
    for (i in 0 until FRAME) re[i] -= mean
    for (i in FRAME - 1 downTo 0) re[i] = (re[i] - 0.97 * re[max(0, i - 1)]) * poveyWindow[i]
    FastConformer.fft(re, im)
    return FloatArray(MELS) { band ->
      val filter = soundFilters[band]
      var energy = 0.0
      for (i in filter.weights.indices) {
        val bin = filter.first + i
        energy += filter.weights[i] * (re[bin] * re[bin] + im[bin] * im[bin])
      }
      ln(max(ENERGY_FLOOR, energy)).toFloat()
    }
  }
}

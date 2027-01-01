package expo.modules.quranspeech

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.os.Build
import android.os.SystemClock
import android.util.AttributeSet
import android.view.View
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** A turning globe of gilded diamonds that swells with the voice. */
class GlobeView(context: Context, attributes: AttributeSet?) : View(context, attributes) {
  enum class Mode { LISTENING, SEARCHING, FOUND, NOTHING }

  var mode = Mode.LISTENING
    set(value) {
      field = value
      invalidate()
    }

  /** Asked on every frame while listening, 0-1. */
  var voice: () -> Float = { 0f }

  private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = context.getColor(R.color.verse_listen_gilding) }
  private val path = Path()
  private val moves = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled()
  private var turn = 0.0
  private var level = 0.0
  private var lastFrame = 0L

  override fun onDraw(canvas: Canvas) {
    val now = SystemClock.uptimeMillis()
    // In sixtieths of a second, so it turns as fast on every screen
    val step = if (lastFrame == 0L) 1.0 else min(6.0, (now - lastFrame) * 0.06)
    lastFrame = now
    val heard = if (mode == Mode.LISTENING) min(1.0, sqrt(voice().toDouble()) * 1.3) else 0.0
    level += (heard - level) * min(1.0, 0.15 * step)
    turn += step * when (mode) {
      Mode.SEARCHING -> 0.05
      Mode.LISTENING -> 0.006 + level * 0.012
      else -> 0.002
    }

    val size = min(width, height) / 640f
    val sin = sin(turn)
    val cos = cos(turn)
    for (point in POINTS) {
      val x = point[0] * cos + point[2] * sin
      val depth = (point[2] * cos - point[0] * sin + 1) / 2
      val radius = 235 * (1 + level * 0.2 * sin(point[1] * 7 + now / 180.0))
      val half = ((4 + depth * 7 + level * 4) * size).toFloat()
      val centerX = (width / 2f + x * radius * size).toFloat()
      val centerY = (height / 2f + point[1] * radius * size).toFloat()
      paint.alpha = (255 * (if (mode == Mode.NOTHING) 0.35 else 1.0) * (0.18 + depth * 0.82)).toInt()
      path.rewind()
      path.moveTo(centerX, centerY - half)
      path.lineTo(centerX + half * 0.7f, centerY)
      path.lineTo(centerX, centerY + half)
      path.lineTo(centerX - half * 0.7f, centerY)
      path.close()
      canvas.drawPath(path, paint)
    }
    if (moves) postInvalidateOnAnimation()
  }

  private companion object {
    const val COUNT = 150
    /** Spread evenly over a sphere by the golden angle. */
    val POINTS = Array(COUNT) {
      val y = 1 - 2 * (it + 0.5) / COUNT
      val ring = sqrt(1 - y * y)
      val angle = it * PI * (3 - sqrt(5.0))
      doubleArrayOf(ring * cos(angle), y, ring * sin(angle))
    }
  }
}

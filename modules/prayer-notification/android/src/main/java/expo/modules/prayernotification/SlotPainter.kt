package expo.modules.prayernotification

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import android.text.TextUtils
import android.text.format.DateFormat
import java.io.File
import java.text.SimpleDateFormat
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.ceil
import kotlin.math.roundToInt

private const val MAX_TEXT = 2000
/** The look of the countdowns and clocks, which the launcher draws (widget_slot_countdown.xml, widget_slot_clock.xml) */
private const val LIVE_FONT = "medium"
private const val HALF_DAY_MS = 12 * 60 * 60 * 1000L

/** Kept between draws, as each tap draws a widget again; files by path and date */
private val fonts = ConcurrentHashMap<String, Typeface>()

/** Draws a design laid out by SlotLayout. `scale`: pixels per unit of the design. */
internal class SlotPainter(private val context: Context, private val values: SlotValues, private val scale: Float, private val now: Long) : SlotMeasurer {

  override fun measure(node: SlotNode, maxWidth: Float, maxHeight: Float): Pair<Float, Float> {
    val layout = text(node, maxWidth, maxHeight)
    val width = (0 until layout.lineCount).maxOfOrNull { layout.getLineWidth(it) } ?: 0f
    // A pixel more, so rounding never wraps the text when it is laid out again in its own width
    return minOf((ceil(width) + 1) / scale, maxWidth) to layout.height / scale
  }

  /** The size a countdown's or clock's text has in its place, in the design's units */
  fun liveSize(frame: SlotFrame) =
    text(frame.node, frame.width - frame.node.pad.x, frame.height - frame.node.pad.y).paint.textSize / scale

  fun draw(frames: List<SlotFrame>, width: Int, height: Int, dark: Boolean): Bitmap {
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)
    for (frame in frames) draw(canvas, frame, dark)
    return bitmap
  }

  private fun SlotColor.of(dark: Boolean) = if (dark) this.dark else light

  private fun draw(canvas: Canvas, frame: SlotFrame, dark: Boolean) {
    val node = frame.node
    val box = RectF(frame.x, frame.y, frame.x + frame.width, frame.y + frame.height)
    val inner = RectF(box.left + node.pad.left, box.top + node.pad.top, box.right - node.pad.right, box.bottom - node.pad.bottom)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    node.fill?.let {
      paint.color = it.of(dark)
      canvas.drawRoundRect(box, node.radius, node.radius, paint)
    }
    if (inner.width() > 0f && inner.height() > 0f) {
      paint.color = node.color.of(dark)
      when (node.type) {
        NodeType.TEXT -> drawText(canvas, node, inner, paint.color)
        NodeType.IMAGE -> drawImage(canvas, node, inner, if (dark) node.src.second else node.src.first)
        NodeType.LINE -> canvas.drawRoundRect(inner, node.radius, node.radius, paint)
        NodeType.PROGRESS -> drawProgress(canvas, node, inner, paint, dark)
        NodeType.RING -> drawRing(canvas, node, inner, paint, dark)
        NodeType.ICON -> drawIcon(canvas, node, inner, paint)
        NodeType.BOX, NodeType.ROW, NodeType.COLUMN, NodeType.COUNTDOWN, NodeType.COUNTUP, NodeType.CLOCK -> Unit
      }
    }
    if (node.stroke != null && node.strokeWidth > 0f) {
      val half = node.strokeWidth / 2
      paint.reset()
      paint.flags = Paint.ANTI_ALIAS_FLAG
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = node.strokeWidth
      paint.color = node.stroke.of(dark)
      val radius = (node.radius - half).coerceAtLeast(0f)
      canvas.drawRoundRect(RectF(box.left + half, box.top + half, box.right - half, box.bottom - half), radius, radius, paint)
    }
  }

  private fun drawText(canvas: Canvas, node: SlotNode, box: RectF, color: Int) {
    val layout = text(node, box.width(), box.height())
    layout.paint.color = color
    val spare = box.height() - layout.height / scale
    val top = box.top + when (node.alignY) {
      SlotAlign.CENTER -> spare / 2
      SlotAlign.END -> spare
      else -> 0f
    }
    canvas.save()
    // The text is laid out in pixels, as line widths are whole numbers
    canvas.translate(box.left, top)
    canvas.scale(1 / scale, 1 / scale)
    layout.draw(canvas)
    canvas.restore()
  }

  /** The text in the largest size that fits; cut short when even the smallest doesn't */
  private fun text(node: SlotNode, maxWidth: Float, maxHeight: Float): StaticLayout {
    val live = node.type in LIVE_TYPES
    val text = when (node.type) {
      NodeType.TEXT -> values.text(node.text).take(MAX_TEXT)
      NodeType.CLOCK -> clockSample(node)
      else -> values.runningSample(node, now).orEmpty()
    }
    val width = (maxWidth * scale).roundToInt().coerceAtLeast(1)
    val height = maxHeight * scale + 1
    val font = font(if (live) LIVE_FONT else node.font)
    // Text more than twice as high as its room never fits, so it isn't tried
    val most = (2 * maxHeight).coerceAtLeast(1f)
    val smallest = minOf(node.minSize, most)
    var size = minOf(node.size, most)
    while (true) {
      val layout = layout(node, text, font, size, width, Int.MAX_VALUE)
      if (layout.lineCount <= node.maxLines && layout.height <= height && wholeWords(layout, text)) return layout
      if (size <= smallest) {
        val lines = (0 until layout.lineCount).count { layout.getLineBottom(it) <= height }.coerceIn(1, node.maxLines)
        return layout(node, text, font, size, width, lines)
      }
      size = maxOf(size * 0.94f, smallest)
    }
  }

  /** The longest a clock's text gets in the coming week */
  private fun clockSample(node: SlotNode): String {
    val format = node.formats?.let { if (DateFormat.is24HourFormat(context)) it.second else it.first }
      ?: (DateFormat.getTimeFormat(context) as? SimpleDateFormat)?.toPattern() ?: "HH:mm"
    return (0..13).map { DateFormat.format(format, now + it * HALF_DAY_MS).toString() }.maxBy { it.length }
  }

  private fun wholeWords(layout: StaticLayout, text: String) =
    (0 until layout.lineCount - 1).all { line -> text[layout.getLineEnd(line) - 1].let { it.isWhitespace() || it == '-' || it == '\u200b' } }

  private fun layout(node: SlotNode, text: String, font: Typeface?, size: Float, width: Int, lines: Int): StaticLayout {
    val paint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
      typeface = font
      textSize = size * scale
      if (node.type in LIVE_TYPES) fontFeatureSettings = "tnum"
    }
    return StaticLayout.Builder.obtain(text, 0, text.length, paint, width)
      // Arabic starts on the right
      .setTextDirection(TextDirectionHeuristics.FIRSTSTRONG_LTR)
      .setAlignment(
        when (node.alignX) {
          SlotAlign.CENTER -> Layout.Alignment.ALIGN_CENTER
          SlotAlign.END -> Layout.Alignment.ALIGN_OPPOSITE
          else -> Layout.Alignment.ALIGN_NORMAL
        },
      )
      .setIncludePad(false)
      .setLineSpacing(0f, node.lineSpacing.coerceIn(0.5f, 4f))
      .setMaxLines(lines)
      .setEllipsize(if (lines == Int.MAX_VALUE) null else TextUtils.TruncateAt.END)
      .build()
  }

  /** A font of the app by name, or a file the app has saved */
  private fun font(name: String): Typeface {
    val file = if ('/' in name) file(name) else null
    return fonts.getOrPut(if (file == null) name else "$name ${file.lastModified()}") { load(name, file) ?: Typeface.DEFAULT }
  }

  private fun load(name: String, file: File?): Typeface? =
    when (name) {
      "bold" -> Typeface.DEFAULT_BOLD
      "medium" -> Typeface.create("sans-serif-medium", Typeface.NORMAL)
      "arabic" -> PrayerWidgets.font(context, R.font.widget_arabic)
      "meal" -> PrayerWidgets.font(context, R.font.widget_meal)
      "classic" -> PrayerWidgets.font(context, R.font.leaf_classic)
      "gilded" -> PrayerWidgets.font(context, R.font.leaf_gilded)
      else -> file?.let { runCatching { Typeface.createFromFile(it) }.getOrNull() }
    }

  private fun file(path: String) = File(path.removePrefix("file://")).takeIf { it.isAbsolute && it.isFile }

  private fun drawImage(canvas: Canvas, node: SlotNode, box: RectF, src: String) {
    val path = file(values.text(src))?.path ?: return
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, size)
    if (size.outWidth <= 0 || size.outHeight <= 0) return
    val fits = listOf(box.width() / size.outWidth, box.height() / size.outHeight)
    val zoom = if (node.cover) fits.max() else fits.min()
    val picture = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply {
      inSampleSize = Integer.highestOneBit((1 / (zoom * scale)).toInt().coerceAtLeast(1))
    }) ?: return
    val (width, height) = size.outWidth * zoom to size.outHeight * zoom
    val at = RectF(0f, 0f, width, height).apply { offset(box.centerX() - width / 2, box.centerY() - height / 2) }
    canvas.save()
    canvas.clipPath(Path().apply { addRoundRect(box, node.radius, node.radius, Path.Direction.CW) })
    canvas.drawBitmap(picture, null, at, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
    canvas.restore()
    picture.recycle()
  }

  private fun drawProgress(canvas: Canvas, node: SlotNode, box: RectF, paint: Paint, dark: Boolean) {
    val round = minOf(box.width(), box.height()) / 2
    node.track?.let { canvas.drawRoundRect(box, round, round, Paint(paint).apply { color = it.of(dark) }) }
    val share = values.share(node)
    if (share <= 0f) return
    val filled = if (node.vertical) RectF(box.left, box.bottom - maxOf(box.height() * share, 2 * round), box.right, box.bottom)
    else RectF(box.left, box.top, box.left + maxOf(box.width() * share, 2 * round), box.bottom)
    canvas.drawRoundRect(filled, round, round, paint)
  }

  private fun drawRing(canvas: Canvas, node: SlotNode, box: RectF, paint: Paint, dark: Boolean) {
    val radius = (minOf(box.width(), box.height()) - node.thickness) / 2
    if (radius <= 0f) return
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = node.thickness
    node.track?.let { canvas.drawCircle(box.centerX(), box.centerY(), radius, Paint(paint).apply { color = it.of(dark) }) }
    val share = values.share(node)
    if (share <= 0f) return
    paint.strokeCap = Paint.Cap.ROUND
    canvas.drawArc(box.centerX() - radius, box.centerY() - radius, box.centerX() + radius, box.centerY() + radius, -90f, 360 * share, false, paint)
  }

  private fun drawIcon(canvas: Canvas, node: SlotNode, box: RectF, paint: Paint) {
    val side = minOf(box.width(), box.height())
    canvas.save()
    canvas.translate(box.centerX() - side / 2, box.centerY() - side / 2)
    canvas.scale(side / node.viewBox, side / node.viewBox)
    if (node.strokeWidth > 0f) {
      paint.style = Paint.Style.STROKE
      paint.strokeWidth = node.strokeWidth
      paint.strokeCap = Paint.Cap.ROUND
      paint.strokeJoin = Paint.Join.ROUND
    }
    canvas.drawPath(androidPath(node.path), paint)
    canvas.restore()
  }
}

internal fun androidPath(steps: List<PathStep>) = Path().apply {
  for (step in steps) {
    val at = step.at
    when (step.command) {
      'M' -> moveTo(at[0], at[1])
      'L' -> lineTo(at[0], at[1])
      'C' -> cubicTo(at[0], at[1], at[2], at[3], at[4], at[5])
      else -> close()
    }
  }
}

package expo.modules.prayernotification

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/** Reads the `d` of an SVG path into absolute moves, lines and curves; throws on anything else. */
internal class SvgPath(private val d: String) {
  private var pos = 0
  private val steps = mutableListOf<PathStep>()
  private var x = 0f
  private var y = 0f
  private var startX = 0f
  private var startY = 0f
  /** The control point a following S or T mirrors, when the last curve was of its kind */
  private var mirror: Triple<Char, Float, Float>? = null

  fun steps(): List<PathStep> {
    var command = ' '
    while (true) {
      skip()
      if (pos >= d.length) break
      if (d[pos].isLetter()) command = d[pos++]
      // Further pairs after a move are lines; nothing can follow a Z without a letter
      else if (command == 'M') command = 'L' else if (command == 'm') command = 'l' else require(command != ' ' && command.uppercaseChar() != 'Z') { "Bad path" }
      require(steps.isNotEmpty() || command.uppercaseChar() == 'M') { "A path starts with a move" }
      step(command)
    }
    require(steps.isNotEmpty()) { "Empty path" }
    return steps
  }

  private fun step(command: Char) {
    val (fromX, fromY) = if (command.isLowerCase()) x to y else 0f to 0f
    fun px() = number() + fromX
    fun py() = number() + fromY
    when (command.uppercaseChar()) {
      'M' -> { val (a, b) = px() to py(); add('M', a, b); startX = a; startY = b; mirror = null }
      'L' -> { val (a, b) = px() to py(); line(a, b) }
      'H' -> line(px(), y)
      'V' -> line(x, py())
      'C' -> curve(px(), py(), px(), py(), px(), py())
      'S' -> { val (a, b) = mirrored('C'); curve(a, b, px(), py(), px(), py()) }
      'Q' -> quad(px(), py(), px(), py())
      'T' -> { val (a, b) = mirrored('Q'); quad(a, b, px(), py()) }
      'A' -> { val (rx, ry) = number() to number(); arc(rx, ry, number(), flag(), flag(), px(), py()) }
      'Z' -> { steps += PathStep('Z', FloatArray(0)); x = startX; y = startY; mirror = null }
      else -> throw IllegalArgumentException("Unknown path command $command")
    }
  }

  private fun add(command: Char, vararg at: Float) {
    steps += PathStep(command, at)
    x = at[at.size - 2]
    y = at[at.size - 1]
  }

  private fun line(a: Float, b: Float) {
    add('L', a, b)
    mirror = null
  }

  private fun curve(x1: Float, y1: Float, x2: Float, y2: Float, a: Float, b: Float) {
    add('C', x1, y1, x2, y2, a, b)
    mirror = Triple('C', x2, y2)
  }

  private fun quad(cx: Float, cy: Float, a: Float, b: Float) {
    add('C', x + (cx - x) * 2 / 3, y + (cy - y) * 2 / 3, a + (cx - a) * 2 / 3, b + (cy - b) * 2 / 3, a, b)
    mirror = Triple('Q', cx, cy)
  }

  private fun mirrored(kind: Char) = mirror?.takeIf { it.first == kind }?.let { (_, cx, cy) -> 2 * x - cx to 2 * y - cy } ?: (x to y)

  /** An elliptical arc as curves of at most a quarter turn (SVG 1.1, appendix F.6) */
  private fun arc(radiusX: Float, radiusY: Float, turn: Float, large: Boolean, sweep: Boolean, toX: Float, toY: Float) {
    var (rx, ry) = abs(radiusX.toDouble()) to abs(radiusY.toDouble())
    if (rx == 0.0 || ry == 0.0 || (toX == x && toY == y)) return line(toX, toY)
    val phi = turn * PI / 180
    val (c, s) = cos(phi) to sin(phi)
    val (dx, dy) = (x - toX) / 2.0 to (y - toY) / 2.0
    val px = c * dx + s * dy
    val py = -s * dx + c * dy
    val grow = px * px / (rx * rx) + py * py / (ry * ry)
    if (grow > 1) { rx *= sqrt(grow); ry *= sqrt(grow) }
    val below = rx * rx * py * py + ry * ry * px * px
    val f = sqrt(((rx * rx * ry * ry - below) / below).coerceAtLeast(0.0)) * if (large == sweep) -1 else 1
    val (ccx, ccy) = f * rx * py / ry to -f * ry * px / rx
    val (cx, cy) = c * ccx - s * ccy + (x + toX) / 2.0 to s * ccx + c * ccy + (y + toY) / 2.0
    fun angle(ux: Double, uy: Double, vx: Double, vy: Double): Double {
      val a = acos(((ux * vx + uy * vy) / sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy))).coerceIn(-1.0, 1.0))
      return if (ux * vy - uy * vx < 0) -a else a
    }
    val (ux, uy) = (px - ccx) / rx to (py - ccy) / ry
    var from = angle(1.0, 0.0, ux, uy)
    var sweepAngle = angle(ux, uy, (-px - ccx) / rx, (-py - ccy) / ry)
    if (!sweep && sweepAngle > 0) sweepAngle -= 2 * PI else if (sweep && sweepAngle < 0) sweepAngle += 2 * PI
    val parts = ceil(abs(sweepAngle) / (PI / 2) - 1e-6).toInt().coerceAtLeast(1)
    val part = sweepAngle / parts
    val k = 4.0 / 3 * tan(part / 4)
    repeat(parts) { i ->
      val to = from + part
      fun at(ex: Double, ey: Double) = (cx + c * rx * ex - s * ry * ey).toFloat() to (cy + s * rx * ex + c * ry * ey).toFloat()
      val (x1, y1) = at(cos(from) - k * sin(from), sin(from) + k * cos(from))
      val (x2, y2) = at(cos(to) + k * sin(to), sin(to) - k * cos(to))
      val (a, b) = if (i == parts - 1) toX to toY else at(cos(to), sin(to))
      add('C', x1, y1, x2, y2, a, b)
      from = to
    }
    mirror = null
  }

  private fun skip() {
    while (pos < d.length && (d[pos].isWhitespace() || d[pos] == ',')) pos++
  }

  /** The flags of an arc may be written without a space after them */
  private fun flag(): Boolean {
    skip()
    require(pos < d.length && d[pos] in "01") { "Bad arc flag" }
    return d[pos++] == '1'
  }

  private fun number(): Float {
    skip()
    val match = requireNotNull(NUMBER.matchAt(d, pos)) { "Bad number in path" }
    pos = match.range.last + 1
    return match.value.toFloat()
  }

  private companion object {
    val NUMBER = Regex("[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?")
  }
}

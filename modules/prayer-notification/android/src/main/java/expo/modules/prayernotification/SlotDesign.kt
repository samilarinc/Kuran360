package expo.modules.prayernotification

import kotlin.math.sqrt
import org.json.JSONArray
import org.json.JSONObject

/*
 * The designs of the widget slots (WidgetSlots.kt): the JSON from src/services/widgetSlots.ts read into nodes, the values
 * filled in, and every node given its place. Nothing here needs Android, so it is tested off the device (SlotDesignTest);
 * SlotPainter draws the result.
 */

/** Raised with every new drawing ability; JS keeps back the designs that need more (`engine` of a design) */
internal const val SLOT_ENGINE = 1

private const val MAX_NODES = 300
private const val MAX_DEPTH = 16
private const val MAX_TEXT_SIZE = 400f
/** An alarm wakes the phone, so the designs don't get one sooner than this */
internal const val MIN_REFRESH_MS = 60_000L
/** The pictures of a widget may take 1.5 screens in all; some is left for rounding and the launcher's own count */
private const val PICTURE_SCREENS = 1.2f
private val NAME = Regex("[A-Za-z0-9_]+")
private val OPERATORS = setOf("=", "!=", "<", "<=", ">", ">=")
/** Letters of android.text.format.DateFormat; quotes are left out, as the launcher would have to read unclosed ones */
private val CLOCK_FORMAT = Regex("[hHkKmsaEdMLyz :.,/-]+")
private val BINDING = Regex("\\{([A-Za-z0-9_]+)\\}")
/** A page of the app; other characters percent-encoded. It always goes after "kuran360://", to the app's own activity. */
internal val APP_PATH = Regex("(?:[0-9a-zA-Z/_?=&.-]|%[0-9A-Fa-f]{2})*")

internal enum class Slot(val code: String) {
  SMALL("small"), WIDE("wide"), TALL("tall"), LARGE("large");

  companion object {
    fun of(code: String) = entries.find { it.code == code }
  }
}

internal enum class NodeType { BOX, ROW, COLUMN, TEXT, IMAGE, LINE, PROGRESS, RING, ICON, COUNTDOWN, COUNTUP, CLOCK }

/** Kept running by the launcher, as views over the picture */
internal val LIVE_TYPES = setOf(NodeType.COUNTDOWN, NodeType.COUNTUP, NodeType.CLOCK)

internal enum class SlotAlign { START, CENTER, END, BETWEEN }

/** A light and a dark color */
internal class SlotColor(val light: Int, val dark: Int)

internal class SlotEdges(val left: Float, val top: Float, val right: Float, val bottom: Float) {
  val x get() = left + right
  val y get() = top + bottom
}

/** What a tap does: opens a page of the app, or changes one of the widget's own variables */
internal sealed class SlotTap {
  class Open(val path: String) : SlotTap()
  class Add(val variable: String, val by: Long, val modulo: Long) : SlotTap()
  class Reset(val variable: String) : SlotTap()
}

/** `left` and `right` are compared once their values are filled in: as numbers when both are, else as text */
internal class SlotCondition(val left: String, val operator: String, val right: String)

/** A step of an icon's outline: M (2 numbers), L (2), C (6) or Z (none), always absolute */
internal class PathStep(val command: Char, val at: FloatArray)

/** As wide or high as there is room; without a width or height a node is as large as its content */
internal const val FILL = -1f

internal class SlotNode(
  val type: NodeType,
  val children: List<SlotNode>,
  val width: Float?,
  val height: Float?,
  val weight: Float,
  val pad: SlotEdges,
  val gap: Float,
  val alignX: SlotAlign,
  val alignY: SlotAlign,
  val fill: SlotColor?,
  val stroke: SlotColor?,
  val strokeWidth: Float,
  val radius: Float,
  /** Shown only while all of these hold, and not while all of `unless` do */
  val onlyWhen: List<SlotCondition>,
  val unless: List<SlotCondition>,
  val taps: List<SlotTap>,
  /** What a tap area says to a screen reader */
  val description: String,
  val text: String,
  val font: String,
  val size: Float,
  /** The text shrinks down to this to fit; the same as `size` when it doesn't */
  val minSize: Float,
  val maxLines: Int,
  val lineSpacing: Float,
  /** The text, the filled part of a bar or ring, the line or the icon */
  val color: SlotColor,
  val track: SlotColor?,
  /** The picture's file for light and dark */
  val src: Pair<String, String>,
  val cover: Boolean,
  val value: String,
  val min: String,
  val max: String,
  val thickness: Float,
  val vertical: Boolean,
  val path: List<PathStep>,
  val viewBox: Float,
  /** Epoch millis a countdown runs to or a count-up from */
  val moment: String,
  /** A clock's time zone ("Asia/Riyadh"); the phone's without one */
  val zone: String,
  /** A clock's patterns for 12 and 24 hours; the phone's own without them */
  val formats: Pair<String, String>?,
) {
  fun withChildren(): List<SlotNode> = listOf(this) + children.flatMap { it.withChildren() }
}

/** `base`: the size the design is made for; the whole design is scaled from it to the widget's size */
internal class SlotLook(val base: Pair<Float, Float>?, val root: SlotNode)

/** A look for the widgets whose size in dp is in these ranges */
internal class SlotBreakpoint(private val widths: ClosedFloatingPointRange<Float>, private val heights: ClosedFloatingPointRange<Float>, val look: SlotLook) {
  fun fits(width: Float, height: Float) = width in widths && height in heights
}

internal class SlotView(private val look: SlotLook, private val breakpoints: List<SlotBreakpoint>) {
  /** The first breakpoint that fits, or the view's own look */
  fun at(width: Float, height: Float) = breakpoints.find { it.fits(width, height) }?.look ?: look
}

internal class SlotDesign(
  val id: String,
  val views: Map<Slot, SlotView>,
  /** With their first values; every widget has its own */
  val variables: Map<String, Long>,
  /** The variables that start over at midnight */
  val daily: Set<String>,
  /** What the widget says to a screen reader */
  val description: String,
  /** The page a tap outside the design's own tap areas opens */
  val path: String,
)

internal object SlotParser {
  /** The designs that can be drawn; one with a mistake, or for a newer engine, is left out. Throws when there is no list. */
  fun designs(json: String): List<SlotDesign> {
    val designs = JSONObject(json).getJSONArray("designs")
    return List(designs.length()) { i -> runCatching { design(designs.getJSONObject(i)) }.getOrNull() }.filterNotNull()
  }

  private fun design(o: JSONObject): SlotDesign {
    require(o.optInt("engine", 1) <= SLOT_ENGINE) { "Needs a newer app" }
    val id = o.getString("id").also { require(it.matches(NAME)) { "Bad id" } }
    val colors = o.optJSONObject("colors")?.let { c -> c.keys().asSequence().associateWith { color(c.get(it), emptyMap()) } }.orEmpty()
    val views = o.getJSONObject("views")
    val variables = o.optJSONObject("variables")?.let { v -> v.keys().asSequence().associateWith { v.get(it) } }.orEmpty()
    return SlotDesign(
      id,
      views.keys().asSequence().associate { code ->
        requireNotNull(Slot.of(code)) { "Unknown size $code" } to view(views.getJSONObject(code), colors)
      }.also { require(it.isNotEmpty()) { "No view" } },
      variables.mapValues { (_, value) -> if (value is JSONObject) value.getLong("first") else (value as Number).toLong() },
      variables.filterValues { it is JSONObject && it.optBoolean("daily") }.keys,
      o.optString("description"),
      o.optString("path"),
    )
  }

  private fun view(o: JSONObject, colors: Map<String, SlotColor>): SlotView {
    fun look(o: JSONObject) = SlotLook(
      o.optJSONArray("base")?.let { positive(it, 0) to positive(it, 1) },
      Reader(colors).node(o.getJSONObject("root"), 0),
    )
    fun range(o: JSONObject, side: String) =
      o.optDouble("min$side", 0.0).toFloat()..o.optDouble("max$side", Double.MAX_VALUE).toFloat()
    val sizes = o.optJSONArray("sizes")
    return SlotView(look(o), List(sizes?.length() ?: 0) { i ->
      val size = sizes!!.getJSONObject(i)
      SlotBreakpoint(range(size, "Width"), range(size, "Height"), look(size))
    })
  }

  private fun positive(a: JSONArray, i: Int) = a.getDouble(i).toFloat().also { require(it > 0f && it.isFinite()) { "Bad size" } }

  /** "#RRGGBB", "#AARRGGBB", a name from the design's `colors`, or a light and dark pair of those */
  fun color(value: Any, names: Map<String, SlotColor>): SlotColor = when (value) {
    is JSONArray -> SlotColor(color(value.getString(0), names).light, color(value.getString(1), names).dark)
    is String -> names[value] ?: hex(value).let { SlotColor(it, it) }
    else -> throw IllegalArgumentException("Bad color")
  }

  private fun hex(text: String): Int {
    val digits = text.removePrefix("#")
    require(text.startsWith("#") && digits.length in setOf(6, 8)) { "Bad color $text" }
    val number = digits.toLong(16)
    return (if (digits.length == 6) number or 0xFF000000 else number).toInt()
  }

  private val BLACK = SlotColor(0xFF000000.toInt(), 0xFFFFFFFF.toInt())

  private class Reader(private val colors: Map<String, SlotColor>) {
    private var count = 0

    fun node(o: JSONObject, depth: Int): SlotNode {
      require(++count <= MAX_NODES && depth <= MAX_DEPTH) { "Design too large" }
      val type = NodeType.entries.find { it.name.equals(o.getString("type"), true) } ?: throw IllegalArgumentException("Unknown node")
      val children = o.optJSONArray("children")
      val size = number(o, "size", 14f).coerceAtMost(MAX_TEXT_SIZE)
      val textAlign = align(o, "align", SlotAlign.START)
      return SlotNode(
        type = type,
        children = List(children?.length() ?: 0) { node(children!!.getJSONObject(it), depth + 1) },
        width = length(o, "width"),
        height = length(o, "height"),
        weight = number(o, "weight", 0f),
        pad = edges(o.opt("pad")),
        gap = number(o, "gap", 0f),
        // A text's `align` places its lines; for the others alignX and alignY place what is inside
        alignX = if (type == NodeType.TEXT || type in LIVE_TYPES) textAlign else align(o, "alignX", SlotAlign.START),
        alignY = align(o, "alignY", SlotAlign.START),
        fill = colorOf(o, "fill"),
        stroke = colorOf(o, "stroke"),
        strokeWidth = number(o, "strokeWidth", if (type == NodeType.ICON) 0f else 1f),
        radius = number(o, "radius", 0f),
        onlyWhen = conditions(o.optJSONArray("when")),
        unless = conditions(o.optJSONArray("unless")),
        taps = taps(o.opt("tap")),
        description = o.optString("description"),
        text = o.optString("text"),
        font = o.optString("font"),
        size = size,
        minSize = minOf(number(o, "minSize", size), size).coerceAtLeast(1f),
        maxLines = o.optInt("maxLines", 1).coerceIn(1, 100),
        lineSpacing = number(o, "lineSpacing", 1f),
        color = colorOf(o, "color") ?: BLACK,
        track = colorOf(o, "track"),
        src = when (val src = o.opt("src")) {
          is JSONArray -> src.getString(0) to src.getString(1)
          is String -> src to src
          else -> "" to ""
        },
        cover = o.optString("fit") == "cover",
        value = o.optString("value", "0"),
        min = o.optString("min", "0"),
        max = o.optString("max", "100"),
        thickness = number(o, "thickness", if (type == NodeType.LINE) 1f else 6f),
        vertical = o.optBoolean("vertical"),
        path = if (type == NodeType.ICON) SvgPath(o.getString("path")).steps() else emptyList(),
        viewBox = number(o, "viewBox", 24f).also { require(it > 0f) { "Bad viewBox" } },
        moment = if (type == NodeType.COUNTUP) o.optString("from", "{currentAt}") else o.optString("to", "{nextAt}"),
        zone = o.optString("zone"),
        formats = when (val format = o.opt("format")) {
          null -> null
          is JSONArray -> clockFormat(format.getString(0)) to clockFormat(format.getString(1))
          else -> clockFormat(format.toString()).let { it to it }
        },
      )
    }

    private fun number(o: JSONObject, key: String, default: Float): Float {
      if (!o.has(key)) return default
      return o.getDouble(key).toFloat().also { require(it >= 0f && it.isFinite()) { "Bad $key" } }
    }

    private fun length(o: JSONObject, key: String): Float? = when {
      !o.has(key) -> null
      o.opt(key) == "fill" -> FILL
      else -> number(o, key, 0f)
    }

    private fun align(o: JSONObject, key: String, default: SlotAlign): SlotAlign {
      if (!o.has(key)) return default
      return SlotAlign.entries.find { it.name.equals(o.getString(key), true) } ?: throw IllegalArgumentException("Bad $key")
    }

    /** One number for every side, [sides, top and bottom], or [left, top, right, bottom] */
    private fun edges(value: Any?): SlotEdges {
      fun checked(n: Double) = n.toFloat().also { require(it >= 0f && it.isFinite()) { "Bad pad" } }
      return when (value) {
        null -> SlotEdges(0f, 0f, 0f, 0f)
        is Number -> checked(value.toDouble()).let { SlotEdges(it, it, it, it) }
        is JSONArray -> List(value.length()) { checked(value.getDouble(it)) }.let { e ->
          require(e.size == 2 || e.size == 4) { "Bad pad" }
          SlotEdges(e[0], e[1], e[if (e.size == 4) 2 else 0], e[if (e.size == 4) 3 else 1])
        }
        else -> throw IllegalArgumentException("Bad pad")
      }
    }

    private fun colorOf(o: JSONObject, key: String) = if (o.has(key)) color(o.get(key), colors) else null

    private fun clockFormat(pattern: String) = pattern.also { require(it.matches(CLOCK_FORMAT)) { "Bad clock format" } }

    /** [a, b] when equal, [a, "<", b], or a list of those */
    private fun conditions(a: JSONArray?): List<SlotCondition> {
      if (a == null) return emptyList()
      if (a.opt(0) is JSONArray) return List(a.length()) { conditions(a.getJSONArray(it)).single() }
      val operator = if (a.length() == 2) "=" else a.getString(1).also { require(a.length() == 3 && it in OPERATORS) { "Bad condition" } }
      return listOf(SlotCondition(a.get(0).toString(), operator, a.get(a.length() - 1).toString()))
    }

    private fun taps(value: Any?): List<SlotTap> = when (value) {
      null -> emptyList()
      is JSONObject -> listOf(tap(value))
      is JSONArray -> List(value.length()) { tap(value.getJSONObject(it)) }
      else -> throw IllegalArgumentException("Bad tap")
    }.also { taps -> require(taps.count { it is SlotTap.Open } <= 1) { "A tap opens one page" } }
  }

  fun tap(o: JSONObject): SlotTap = when {
    o.has("open") -> SlotTap.Open(o.getString("open"))
    o.has("add") -> SlotTap.Add(variable(o.getString("add")), o.optLong("by", 1), o.optLong("modulo", 0))
    o.has("reset") -> SlotTap.Reset(variable(o.getString("reset")))
    else -> throw IllegalArgumentException("Unknown tap")
  }

  private fun variable(name: String) = name.also { require(it.matches(NAME)) { "Bad variable" } }

  /** Changes to variables in the form `taps` reads back, to send along with a tap */
  fun write(taps: List<SlotTap>): String = JSONArray().apply {
    for (tap in taps) when (tap) {
      is SlotTap.Add -> put(JSONObject().put("add", tap.variable).put("by", tap.by).put("modulo", tap.modulo))
      is SlotTap.Reset -> put(JSONObject().put("reset", tap.variable))
      is SlotTap.Open -> Unit
    }
  }.toString()

  fun read(taps: String): List<SlotTap> = JSONArray(taps).let { a -> List(a.length()) { tap(a.getJSONObject(it)) } }
}

/** Values JS knows ahead of time, e.g. one set for each day, and the ones that don't change */
internal class SlotData(private val constants: Map<String, String>, private val timeline: List<Pair<Long, Map<String, String>>>) {
  /** Later entries of the timeline replace what they name and leave the rest */
  fun at(now: Long): Map<String, String> = timeline.filter { it.first <= now }.fold(constants) { all, (_, values) -> all + values }

  fun nextChange(now: Long): Long? = timeline.firstOrNull { it.first > now }?.first

  companion object {
    val NONE = SlotData(emptyMap(), emptyList())

    fun parse(json: String): SlotData {
      val o = JSONObject(json)
      val timeline = o.optJSONArray("timeline")
      return SlotData(
        strings(o.optJSONObject("values")),
        List(timeline?.length() ?: 0) { i -> timeline!!.getJSONObject(i).let { it.getLong("at") to strings(it.optJSONObject("values")) } }.sortedBy { it.first },
      )
    }

    private fun strings(o: JSONObject?) = o?.keys()?.asSequence()?.associateWith { o.get(it).toString() }.orEmpty()
  }
}

/** Fills in `{name}`; a name nobody knows is left empty */
internal class SlotValues(private val values: Map<String, String>) {
  /** Whether `{now}` was asked for: the widget is then drawn again every now and then */
  var readNow = false
    private set

  fun text(template: String): String {
    if ('{' !in template) return template
    return BINDING.replace(template) {
      val name = it.groupValues[1]
      if (name == "now") readNow = true
      values[name].orEmpty()
    }
  }

  private fun number(template: String): Double? = text(template).trim().toDoubleOrNull()?.takeIf { it.isFinite() }

  fun shows(node: SlotNode) = node.onlyWhen.all(::holds) && (node.unless.isEmpty() || !node.unless.all(::holds))

  private fun holds(condition: SlotCondition): Boolean {
    val (left, right) = text(condition.left) to text(condition.right)
    if (condition.operator == "=") return left == right
    if (condition.operator == "!=") return left != right
    // Nothing is before or after a value that isn't there
    if (left.isBlank() || right.isBlank()) return false
    val (a, b) = number(left) to number(right)
    val order = if (a != null && b != null) a.compareTo(b) else left.compareTo(right)
    return when (condition.operator) {
      "<" -> order < 0
      "<=" -> order <= 0
      ">" -> order > 0
      else -> order >= 0
    }
  }

  /** A page of the app; "" (the home page) for anything that doesn't look like one */
  fun path(template: String) = text(template).takeIf { it.matches(APP_PATH) }.orEmpty()

  /** How full a bar or ring is, 0 to 1 */
  fun share(node: SlotNode): Float {
    val (min, max) = (number(node.min) ?: 0.0) to (number(node.max) ?: 0.0)
    val value = number(node.value) ?: return 0f
    return if (max > min) ((value - min) / (max - min)).coerceIn(0.0, 1.0).toFloat() else 0f
  }

  /** When a countdown ends or a count-up began */
  fun moment(node: SlotNode): Long? = text(node.moment).trim().toLongOrNull()

  /**
   * Text as wide as a countdown or count-up gets before the widget is drawn again (at midnight at the latest); null
   * while it doesn't run, as the launcher would go on past zero.
   */
  fun runningSample(node: SlotNode, now: Long): String? {
    val moment = moment(node) ?: return null
    val up = node.type == NodeType.COUNTUP
    val length = if (up) now - moment else moment - now
    if (length < 0 || (!up && length == 0L)) return null
    val hours = length / 3_600_000 + if (up) 24 else 0
    return if (hours == 0L) "00:00" else "0".repeat(hours.toString().length) + ":00:00"
  }

  /** When a countdown in this look ends or a count-up starts */
  fun nextMoment(node: SlotNode, now: Long): Long? {
    if (!shows(node)) return null
    val own = if (node.type == NodeType.COUNTDOWN || node.type == NodeType.COUNTUP) moment(node)?.takeIf { it > now } else null
    return (node.children.mapNotNull { nextMoment(it, now) } + listOfNotNull(own)).minOrNull()
  }
}

/** When the designs need an alarm, from the moments something in them changes */
internal fun slotRefreshAt(now: Long, changes: List<Long>): Long? = changes.filter { it > now }.minOrNull()?.coerceAtLeast(now + MIN_REFRESH_MS)

/** Pixels per dp of the pictures, a light and a dark one for each size the launcher asked for, within the widget's budget */
internal fun pictureScale(sizes: List<Pair<Float, Float>>, screenPixels: Float, density: Float): Float {
  val area = 2 * sizes.sumOf { (width, height) -> (width * height).toDouble() }
  return minOf(density, sqrt(PICTURE_SCREENS * screenPixels / area).toFloat())
}

/** What is left of the stored variables today: those that start over at midnight are gone when they are from an earlier day */
internal fun variablesOn(today: String, stored: Map<String, Long>, storedOn: String?, daily: Set<String>) =
  if (storedOn != null && storedOn < today) stored - daily else stored

/**
 * The stored entries to write (null to remove) when a restored home screen gives widgets new ids. An id can be one
 * widget's old and another's new one, so everything is read from `stored` and nothing from what was moved.
 */
internal fun movedState(stored: Map<String, *>, prefixes: List<String>, oldIds: IntArray, newIds: IntArray): Map<String, String?> = buildMap {
  for (prefix in prefixes) {
    for (id in oldIds) put(prefix + id, null)
    for ((old, new) in oldIds.zip(newIds)) put(prefix + new, stored[prefix + old] as? String)
  }
}

/** The widget's variables after a tap */
internal fun changedVariables(variables: Map<String, Long>, first: Map<String, Long>, taps: List<SlotTap>): Map<String, Long> =
  taps.fold(variables) { all, tap ->
    when (tap) {
      is SlotTap.Add -> {
        val sum = (all[tap.variable] ?: first[tap.variable] ?: 0L) + tap.by
        all + (tap.variable to if (tap.modulo > 0) Math.floorMod(sum, tap.modulo) else sum)
      }
      is SlotTap.Reset -> all + (tap.variable to (first[tap.variable] ?: 0L))
      is SlotTap.Open -> all
    }
  }

/** A node in its place, in the design's units */
internal class SlotFrame(val node: SlotNode, val x: Float, val y: Float, val width: Float, val height: Float)

/** Measures a text, countdown or clock that may take up at most this much room */
internal fun interface SlotMeasurer {
  fun measure(node: SlotNode, maxWidth: Float, maxHeight: Float): Pair<Float, Float>
}

internal class SlotLayout(private val values: SlotValues, private val measurer: SlotMeasurer) {
  private val frames = mutableListOf<SlotFrame>()
  /** Every level measures what is in it, so without this the work would double with each level */
  private val sizes = HashMap<Triple<SlotNode, Float, Float>, Pair<Float, Float>>()

  /** Every node that shows, those drawn first at the front; the root fills the widget */
  fun place(root: SlotNode, width: Float, height: Float): List<SlotFrame> {
    frames.clear()
    sizes.clear()
    if (values.shows(root)) place(root, 0f, 0f, width, height)
    return frames.toList()
  }

  private fun place(node: SlotNode, x: Float, y: Float, width: Float, height: Float) {
    frames += SlotFrame(node, x, y, width, height)
    val children = node.children.filter(values::shows)
    if (children.isEmpty()) return
    val (left, top) = x + node.pad.left to y + node.pad.top
    val roomX = (width - node.pad.x).coerceAtLeast(0f)
    val roomY = (height - node.pad.y).coerceAtLeast(0f)
    if (node.type != NodeType.ROW && node.type != NodeType.COLUMN) {
      for (child in children) {
        val (w, h) = size(child, roomX, roomY)
        place(child, left + before(node.alignX, roomX - w), top + before(node.alignY, roomY - h), w, h)
      }
      return
    }
    val row = node.type == NodeType.ROW
    val sizes = stack(node, children, roomX, roomY)
    val spare = ((if (row) roomX else roomY) - sizes.sumOf { (if (row) it.first else it.second).toDouble() }.toFloat() - node.gap * (children.size - 1)).coerceAtLeast(0f)
    val along = if (row) node.alignX else node.alignY
    var at = before(along, spare)
    val gap = node.gap + if (along == SlotAlign.BETWEEN && children.size > 1) spare / (children.size - 1) else 0f
    children.zip(sizes).forEach { (child, size) ->
      val (w, h) = size
      if (row) place(child, left + at, top + before(node.alignY, roomY - h), w, h)
      else place(child, left + before(node.alignX, roomX - w), top + at, w, h)
      at += (if (row) w else h) + gap
    }
  }

  private fun before(align: SlotAlign, spare: Float) = when (align) {
    SlotAlign.CENTER -> spare / 2
    SlotAlign.END -> spare
    else -> 0f
  }

  /** The sizes of a row's or column's children: the weighted ones share what the others leave */
  private fun stack(node: SlotNode, children: List<SlotNode>, roomX: Float, roomY: Float): List<Pair<Float, Float>> {
    val row = node.type == NodeType.ROW
    var left = ((if (row) roomX else roomY) - node.gap * (children.size - 1)).coerceAtLeast(0f)
    val fixed = children.associateWith { child ->
      if (child.weight > 0f) return@associateWith null
      size(child, if (row) left else roomX, if (row) roomY else left).also { left = (left - if (row) it.first else it.second).coerceAtLeast(0f) }
    }
    val weights = children.sumOf { it.weight.toDouble() }.toFloat()
    return children.map { child ->
      fixed[child] ?: run {
        val share = left * child.weight / weights
        val (w, h) = size(child, if (row) share else roomX, if (row) roomY else share)
        if (row) share to h else w to share
      }
    }
  }

  private fun size(node: SlotNode, roomX: Float, roomY: Float) = sizes.getOrPut(Triple(node, roomX, roomY)) { measured(node, roomX, roomY) }

  private fun measured(node: SlotNode, roomX: Float, roomY: Float): Pair<Float, Float> {
    val width = fixed(node.width, roomX)
    val height = fixed(node.height, roomY)
    if (width != null && height != null) return width to height
    val (w, h) = content(node, ((width ?: roomX) - node.pad.x).coerceAtLeast(0f), ((height ?: roomY) - node.pad.y).coerceAtLeast(0f))
    return (width ?: minOf(w + node.pad.x, roomX)) to (height ?: minOf(h + node.pad.y, roomY))
  }

  private fun fixed(length: Float?, room: Float) = when (length) {
    null -> null
    FILL -> room
    else -> minOf(length, room)
  }

  private fun content(node: SlotNode, roomX: Float, roomY: Float): Pair<Float, Float> {
    val children = node.children.filter(values::shows)
    return when (node.type) {
      NodeType.TEXT, NodeType.COUNTDOWN, NodeType.COUNTUP, NodeType.CLOCK -> measurer.measure(node, roomX, roomY)
      NodeType.IMAGE -> roomX to roomY
      NodeType.LINE -> if (node.vertical) node.thickness to roomY else roomX to node.thickness
      NodeType.PROGRESS -> roomX to node.thickness
      NodeType.ICON -> minOf(node.viewBox, roomX, roomY).let { it to it }
      NodeType.RING -> minOf(roomX, roomY).let { it to it }
      NodeType.BOX -> children.map { size(it, roomX, roomY) }.let { s -> (s.maxOfOrNull { it.first } ?: 0f) to (s.maxOfOrNull { it.second } ?: 0f) }
      NodeType.ROW, NodeType.COLUMN -> {
        if (children.isEmpty()) return 0f to 0f
        val sizes = stack(node, children, roomX, roomY)
        val gaps = node.gap * (children.size - 1)
        if (node.type == NodeType.ROW) sizes.sumOf { it.first.toDouble() }.toFloat() + gaps to sizes.maxOf { it.second }
        else sizes.maxOf { it.first } to sizes.sumOf { it.second.toDouble() }.toFloat() + gaps
      }
    }
  }
}

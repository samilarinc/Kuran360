package expo.modules.prayernotification

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import org.json.JSONObject

const val ACTION_LEAF_TURN = "expo.modules.prayernotification.LEAF_TURN"
const val ACTION_LEAF_TEAR = "expo.modules.prayernotification.LEAF_TEAR"
const val ACTION_LEAF_PUT_BACK = "expo.modules.prayernotification.LEAF_PUT_BACK"

private const val TAG = "CalendarLeaf"
private const val PREFS = "calendar_leaf"
private const val KEY_SETTINGS = "settings"
/** The day ("yyyy-MM-dd") of the leaf on top */
private const val KEY_SHOWN = "shown"
/** The day torn-off leaves can be put back to */
private const val KEY_FLOOR = "floor"
private const val KEY_BACK = "back"
/** When the leaf was last tapped */
private const val KEY_TOUCHED = "touched"
private const val DEFAULT_URL = "https://kuran360.com/leaf"
/** A little longer than the longest animation in res/anim/leaf_*.xml */
private const val MOVE_MS = 700L
/** Left alone this long, the leaf goes back to today's front */
private const val IDLE_MS = 15 * 60_000L
/** The folded corner, in the leaf's own units (see draw_leaves.py) */
private const val FOLD = 30f

/** Resizable (4x4 by default): a tear-off wall calendar. */
class LeafWidget : PrayerWidgetProvider()

internal enum class LeafTheme(val code: String) { LIGHT("l"), DARK("d") }

internal enum class LeafView(val code: String) { FRONT("front"), BACK("back"), WIDE("wide"), SMALL("small") }

/** Where the prayer times go on a day's leaf */
internal class LeafTimes(val centered: Boolean, val size: Float, val line: Float, val slots: List<Pair<Float, Float>>)

/** Paper, ink, accent and the text on the accent: the colors of the leaf the phone draws when a picture is missing */
internal class PlainColors(val paper: Int, val ink: Int, val accent: Int, val onAccent: Int)

/** A look of the leaf, as told by the server (catalog.json): a new one needs no new app */
internal class LeafStyle(val id: String, val binding: Float, private val plain: Map<LeafTheme, PlainColors>) {
  fun plain(theme: LeafTheme) = plain.getValue(theme)
}

/** A daily card (DailyCard.kt), also told by the server: its sizes in its own units and the app page it opens */
internal class CardDesign(val id: String, val sizes: Map<String, Pair<Float, Float>>, private val tap: String, private val taps: JSONObject?) {
  fun tapPath(day: String): String = (taps?.optString(day).orEmpty()).ifEmpty { tap }.takeIf { it.matches(Regex("[0-9a-zA-Z/_-]*")) } ?: ""
}

private val ID = Regex("[a-z0-9]+")

/** index.json of draw_leaves.py */
internal class LeafIndex(private val json: JSONObject) {
  val days: List<String> = json.getJSONArray("days").let { a -> List(a.length()) { a.getString(it) } }

  /** Picture name → its hash */
  val files: Map<String, String> = json.getJSONObject("files").let { f -> f.keys().asSequence().associateWith { f.getString(it) } }

  init {
    require(json.getInt("version") == 2) { "Unknown leaf index version" }
    // They become file names
    require(files.all { (name, hash) -> name.matches(Regex("[0-9a-z-]+")) && hash.matches(Regex("[0-9a-f]+")) }) { "Bad name in the leaf index" }
  }

  val styles: List<LeafStyle> = json.getJSONArray("styles").let { a ->
    List(a.length()) { i ->
      val style = a.getJSONObject(i)
      LeafStyle(style.getString("id"), style.getDouble("binding").toFloat(), LeafTheme.entries.associateWith { theme ->
        val colors = style.getJSONObject("plain").getJSONArray(theme.code).let { c -> List(4) { Color.parseColor(c.getString(it)) } }
        PlainColors(colors[0], colors[1], colors[2], colors[3])
      })
    }
  }

  val cards: List<CardDesign> = json.getJSONArray("cards").let { a ->
    List(a.length()) { i ->
      val card = a.getJSONObject(i)
      val sizes = card.getJSONObject("sizes")
      CardDesign(
        card.getString("id"),
        sizes.keys().asSequence().associateWith { sizes.getJSONArray(it).let { s -> s.getDouble(0).toFloat() to s.getDouble(1).toFloat() } },
        card.optString("tap"),
        card.optJSONObject("taps"),
      )
    }
  }

  init {
    require(styles.isNotEmpty() && (styles.map { it.id } + cards.flatMap { listOf(it.id) + it.sizes.keys }).all { it.matches(ID) }) { "Bad style or card in the leaf index" }
    require(cards.all { it.sizes.isNotEmpty() }) { "Card without a size in the leaf index" }
  }

  fun ink(style: String, theme: LeafTheme) = Color.parseColor(json.getJSONObject("ink").getString(style + theme.code))

  fun times(day: String, style: String, view: LeafView): LeafTimes? {
    val spot = json.getJSONObject("times").optJSONObject(day)?.optJSONObject(if (view == LeafView.WIDE) "$style-wide" else style) ?: return null
    val slots = spot.getJSONArray("slots")
    return LeafTimes(
      spot.getString("align") == "c",
      spot.getDouble("size").toFloat(),
      spot.getDouble("line").toFloat(),
      List(slots.length()) { i -> slots.getJSONArray(i).let { it.getDouble(0).toFloat() to it.getDouble(1).toFloat() } },
    )
  }
}

/** The settings from JS (syncLeafWidget in src/services/widgets.ts) and the fetched leaves. */
internal object LeafStore {
  const val INDEX_FILE = "index.json"

  fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun settings(context: Context) = JSONObject(prefs(context).getString(KEY_SETTINGS, null) ?: "{}")

  /** The chosen style; the first one when it isn't there (any more), and before the index arrives */
  fun style(context: Context, index: LeafIndex?): String {
    val chosen = settings(context).optString("style")
    return index?.styles?.let { styles -> (styles.find { it.id == chosen } ?: styles.first()).id } ?: FIRST_STYLE
  }

  /** The chosen daily card, or the first one; null when the server has none */
  fun card(context: Context, index: LeafIndex?): CardDesign? {
    val chosen = settings(context).optString("card")
    return index?.cards?.let { cards -> cards.find { it.id == chosen } ?: cards.firstOrNull() }
  }

  /** The user tears off each day's leaf; otherwise it changes at midnight */
  fun tearsByHand(context: Context) = settings(context).optBoolean("tearByHand", false)

  fun baseUrl(context: Context): String = settings(context).optString("url").ifEmpty { DEFAULT_URL }

  fun dir(context: Context) = File(context.filesDir, "calendar-leaves")

  fun index(context: Context): LeafIndex? = try {
    File(dir(context), INDEX_FILE).takeIf { it.exists() }?.let { LeafIndex(JSONObject(it.readText())) }
  } catch (e: Exception) {
    Log.w(TAG, "Unreadable leaf index", e)
    null
  }

  fun saveIndex(context: Context, bytes: ByteArray) {
    val part = File(dir(context), "$INDEX_FILE.part")
    part.writeBytes(bytes)
    part.renameTo(File(dir(context), INDEX_FILE))
  }

  fun pictureName(day: String, style: String, theme: LeafTheme, view: LeafView) = "$day-$style${theme.code}-${view.code}"

  fun picture(context: Context, index: LeafIndex?, day: String, style: String, theme: LeafTheme, view: LeafView): File? =
    file(context, index, pictureName(day, style, theme, view))

  /** The typeface the prayer times are written in, drawn for the style */
  fun fontName(style: String) = "font-$style"

  /** Fonts are fetched like the pictures */
  fun fileName(name: String, hash: String) = "$name.$hash." + extension(name)

  fun extension(name: String) = if (name.startsWith("font-")) "ttf" else "webp"

  fun file(context: Context, index: LeafIndex?, name: String): File? {
    val hash = index?.files?.get(name) ?: return null
    return File(dir(context), fileName(name, hash)).takeIf { it.exists() }
  }

  /** What the widgets on the home screen need for a day, of what the server has; `everySize` for a widget resized later */
  fun wanted(context: Context, index: LeafIndex, day: String, everySize: Boolean): List<String> {
    val names = mutableListOf<String>()
    if (CalendarLeaf.widgetIds(context).isNotEmpty()) {
      val style = style(context, index)
      val views = if (everySize) LeafView.entries else CalendarLeaf.viewsInUse(context)
      for (theme in LeafTheme.entries) for (view in views) names += pictureName(day, style, theme, view)
      names += fontName(style)
    }
    if (DailyCard.widgetIds(context).isNotEmpty()) card(context, index)?.let { names += DailyCard.pictureNames(it, day) }
    return names.filter { it in index.files }
  }

  /** Whether a widget lacks something for the next days */
  fun isMissing(context: Context, index: LeafIndex?): Boolean {
    val days = index?.days.orEmpty().filter { it >= CalendarLeaf.today() }.take(METERED_DAYS)
    return index == null || days.isEmpty() || days.any { day -> wanted(context, index, day, false).any { file(context, index, it) == null } }
  }
}

/**
 * The calendar leaf widget. The leaves are pictures drawn on the server and fetched by LeafDownload; the
 * prayer times are written on them here, as they differ by place. Tapping the leaf turns it over, its
 * folded corner tears it off and the binding puts the last one back. Left alone for a while it goes back
 * to today's front, unless the user tears the leaves off by hand.
 */
internal object CalendarLeaf {
  private class Scene(
    val context: Context,
    val config: Config?,
    val index: LeafIndex?,
    val style: String,
    val view: LeafView,
    /** Pixels per unit of the leaf */
    val scale: Float,
  ) {
    private val look = index?.styles?.find { it.id == style }

    /** The strip that stays when a leaf is torn off */
    val binding = look?.binding ?: 35f

    fun plain(theme: LeafTheme) = look?.plain(theme)
      ?: if (theme == LeafTheme.LIGHT) PlainColors(0xFFFDFCF6.toInt(), 0xFF1C1B19.toInt(), 0xFFB3261E.toInt(), Color.WHITE)
      else PlainColors(0xFF1D1C1A.toInt(), 0xFFECE7DA.toInt(), 0xFFA5312A.toInt(), Color.WHITE)

    val font: Typeface? by lazy {
      LeafStore.file(context, index, LeafStore.fontName(style))?.let { runCatching { Typeface.createFromFile(it) }.getOrNull() }
        ?: PrayerWidgets.font(context, if (style == FIRST_STYLE) R.font.leaf_classic else R.font.leaf_gilded)
    }
  }

  fun today(): String = PrayerNotifier.dateKey(Calendar.getInstance())

  fun saveSettings(context: Context, json: String) {
    val settings = JSONObject(json) // throws on bad data, before it replaces the stored one
    if (settings.optBoolean("hasCards")) DailyCard.offer(context)
    if (json == LeafStore.prefs(context).getString(KEY_SETTINGS, null)) return
    LeafStore.prefs(context).edit().putString(KEY_SETTINGS, json).apply()
    PrayerWidgets.updateAll(context)
  }

  fun widgetIds(context: Context): IntArray =
    AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, LeafWidget::class.java))

  /** The pictures the widgets on the home screen need */
  fun viewsInUse(context: Context): Set<LeafView> {
    val manager = AppWidgetManager.getInstance(context)
    return widgetIds(context).flatMapTo(sortedSetOf()) { id ->
      val view = viewFor(PrayerWidgets.widgetSizeDp(manager, id))
      if (view == LeafView.FRONT) listOf(LeafView.FRONT, LeafView.BACK) else listOf(view)
    }
  }

  /** Called with every widget update: the prayer times, midnight, a new picture, a resize */
  fun update(context: Context, config: Config?, index: LeafIndex?) {
    val ids = widgetIds(context)
    if (ids.isEmpty()) return
    settle(context)
    val manager = AppWidgetManager.getInstance(context)
    for (id in ids) manager.updateAppWidget(id, still(scene(context, manager, id, config, index)))
  }

  /** A tap on the leaf; the widget is redrawn in motion, then still again. */
  fun onTap(context: Context, action: String, pending: BroadcastReceiver.PendingResult) {
    val prefs = LeafStore.prefs(context)
    val config = PrayerWidgets.loadData(context)
    val index = LeafStore.index(context)
    val shown = prefs.getString(KEY_SHOWN, null) ?: today()
    val back = prefs.getBoolean(KEY_BACK, false)
    val manager = AppWidgetManager.getInstance(context)
    val scenes = widgetIds(context).associateWith { scene(context, manager, it, config, index) }.filterValues { it.view == LeafView.FRONT }
    val style = LeafStore.style(context, index)
    val next = when (action) {
      ACTION_LEAF_TURN -> shown
      ACTION_LEAF_TEAR -> plusDays(shown, 1).takeIf { !back && canTear(context, index, style, shown) }
      else -> plusDays(shown, -1).takeIf { shown > (prefs.getString(KEY_FLOOR, null) ?: shown) }
    }
    if (next == null || scenes.isEmpty()) {
      pending.finish()
      return
    }
    val turnedBack = action == ACTION_LEAF_TURN && !back
    prefs.edit().putString(KEY_SHOWN, next).putBoolean(KEY_BACK, turnedBack).putLong(KEY_TOUCHED, System.currentTimeMillis()).apply()
    if (!LeafStore.tearsByHand(context)) settleLater(context)

    val theme = currentTheme(context)
    for ((id, scene) in scenes) {
      val (layout, below, above) = when (action) {
        ACTION_LEAF_TURN -> Triple(R.layout.widget_leaf_turning, side(scene, shown, theme, back), side(scene, shown, theme, turnedBack))
        ACTION_LEAF_TEAR -> Triple(R.layout.widget_leaf_tearing, side(scene, next, theme, false), withoutBinding(scene, side(scene, shown, theme, false)))
        else -> Triple(R.layout.widget_leaf_putting_back, side(scene, shown, theme, false), withoutBinding(scene, side(scene, next, theme, false)))
      }
      manager.updateAppWidget(id, RemoteViews(context.packageName, layout).apply {
        setImageViewBitmap(R.id.leaf_below, below)
        setImageViewBitmap(R.id.leaf_above, above)
      })
    }
    Handler(Looper.getMainLooper()).postDelayed({
      try {
        for ((id, scene) in scenes) manager.updateAppWidget(id, still(scene))
      } finally {
        pending.finish()
      }
    }, MOVE_MS)
  }

  /**
   * Today's leaf, front up, once the shown one is past or was left alone for IDLE_MS. Torn off by hand, the
   * leaves stay as the user left them, and those torn off a while ago can't be put back.
   */
  private fun settle(context: Context) {
    val prefs = LeafStore.prefs(context)
    val today = today()
    val shown = prefs.getString(KEY_SHOWN, null) ?: today
    val floor = prefs.getString(KEY_FLOOR, null) ?: today
    val idle = System.currentTimeMillis() - prefs.getLong(KEY_TOUCHED, 0) !in 0 until IDLE_MS
    val edit = prefs.edit()
    if (LeafStore.tearsByHand(context)) {
      val kept = maxOf(shown, plusDays(today, -OLDEST_LEAF_DAYS))
      edit.putString(KEY_SHOWN, kept).putString(KEY_FLOOR, minOf(kept, if (idle) today else floor))
    } else if (idle || shown < today) {
      edit.putString(KEY_SHOWN, today).putString(KEY_FLOOR, today).putBoolean(KEY_BACK, false)
    } else {
      edit.putString(KEY_FLOOR, maxOf(floor, today))
    }
    edit.apply()
  }

  /** Doesn't wake the phone: a leaf nobody sees can wait for the screen */
  private fun settleLater(context: Context) {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(ACTION_WIDGET_REFRESH)
    val pending = PendingIntent.getBroadcast(context, 6, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    context.getSystemService(AlarmManager::class.java).set(AlarmManager.RTC, System.currentTimeMillis() + IDLE_MS, pending)
  }

  private fun canTear(context: Context, index: LeafIndex?, style: String, shown: String) =
    shown < today() || LeafStore.picture(context, index, plusDays(shown, 1), style, currentTheme(context), LeafView.FRONT) != null

  /** The view whose shape fills the widget best; the full leaf needs room to be read */
  private fun viewFor(sizeDp: Pair<Float, Float>): LeafView {
    val (width, height) = sizeDp
    if (width <= 0f || height <= 0f) return LeafView.FRONT
    return when {
      width / height > 1.45f -> LeafView.WIDE
      width < 200f || height < 220f -> LeafView.SMALL
      else -> LeafView.FRONT
    }
  }

  private fun units(view: LeafView) = when (view) {
    LeafView.FRONT, LeafView.BACK -> 344f to 408f
    LeafView.WIDE -> 344f to 168f
    LeafView.SMALL -> 164f to 168f
  }

  private fun scene(context: Context, manager: AppWidgetManager, id: Int, config: Config?, index: LeafIndex?): Scene {
    val size = PrayerWidgets.widgetSizeDp(manager, id)
    val view = viewFor(size)
    val (width, height) = units(view)
    val metrics = context.resources.displayMetrics
    val fit = if (size.first > 0f && size.second > 0f) minOf(size.first / width, size.second / height) else 1f
    // A widget may hold pictures of 1.5 screens in all, and it holds two
    val most = kotlin.math.sqrt(0.6f * metrics.widthPixels * metrics.heightPixels / (width * height))
    return Scene(context, config, index, LeafStore.style(context, index), view, minOf(fit * metrics.density, most, 3f).coerceAtLeast(0.5f))
  }

  private fun still(scene: Scene): RemoteViews {
    val context = scene.context
    val prefs = LeafStore.prefs(context)
    val shown = prefs.getString(KEY_SHOWN, null) ?: today()
    val back = prefs.getBoolean(KEY_BACK, false) && scene.view == LeafView.FRONT
    return RemoteViews(context.packageName, R.layout.widget_leaf).apply {
      for ((id, theme) in listOf(R.id.leaf_light to LeafTheme.LIGHT, R.id.leaf_dark to LeafTheme.DARK)) {
        setImageViewBitmap(id, side(scene, shown, theme, back))
        setContentDescription(id, description(scene, shown))
      }
      if (scene.view == LeafView.FRONT) {
        setOnClickPendingIntent(R.id.leaf_turn, tapIntent(context, ACTION_LEAF_TURN))
        setOnClickPendingIntent(R.id.leaf_put_back, tapIntent(context, ACTION_LEAF_PUT_BACK))
        setOnClickPendingIntent(R.id.leaf_tear, tapIntent(context, ACTION_LEAF_TEAR))
        val canPutBack = shown > (prefs.getString(KEY_FLOOR, null) ?: shown)
        setViewVisibility(R.id.leaf_put_back, if (canPutBack) View.VISIBLE else View.GONE)
        setViewVisibility(R.id.leaf_tear, if (!back && canTear(context, scene.index, scene.style, shown)) View.VISIBLE else View.GONE)
      } else {
        setOnClickPendingIntent(R.id.leaf_turn, PrayerWidgets.openAppIntent(context, "prayer-times"))
        setViewVisibility(R.id.leaf_put_back, View.GONE)
        setViewVisibility(R.id.leaf_tear, View.GONE)
      }
    }
  }

  private fun description(scene: Scene, day: String): String {
    val times = scene.config?.days?.get(day)?.times ?: return longDate(day)
    return longDate(day) + ", " + scene.config.labels.zip(times).joinToString { (label, time) -> "$label $time" }
  }

  /** Today's date in a widget's size, for a card whose picture isn't here */
  fun plainPicture(context: Context, manager: AppWidgetManager, id: Int, index: LeafIndex?, theme: LeafTheme): Bitmap {
    val scene = scene(context, manager, id, null, index)
    val (width, height) = units(scene.view)
    val bitmap = Bitmap.createBitmap((width * scene.scale).toInt(), (height * scene.scale).toInt(), Bitmap.Config.ARGB_8888)
    plainLeaf(scene, Canvas(bitmap).apply { scale(scene.scale, scene.scale) }, today(), theme, scene.view, null)
    return bitmap
  }

  fun longDateToday() = longDate(today())

  /** One side of a day's leaf with its prayer times, or a plain one when its picture isn't here */
  private fun side(scene: Scene, day: String, theme: LeafTheme, back: Boolean): Bitmap {
    val view = if (back) LeafView.BACK else scene.view
    val (width, height) = units(view)
    val bitmap = Bitmap.createBitmap((width * scene.scale).toInt(), (height * scene.scale).toInt(), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scene.scale, scene.scale)
    val file = LeafStore.picture(scene.context, scene.index, day, scene.style, theme, view)
    val picture = file?.let { BitmapFactory.decodeFile(it.path) }
    val times = scene.config?.days?.get(day)?.times
    if (picture != null && scene.index != null) {
      canvas.drawBitmap(picture, null, RectF(0f, 0f, width, height), Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
      picture.recycle()
      val spot = if (view == LeafView.FRONT || view == LeafView.WIDE) scene.index.times(day, scene.style, view) else null
      if (times != null && spot != null) {
        val ink = scene.index.ink(scene.style, theme)
        times.zip(spot.slots).forEach { (time, at) -> text(scene, canvas, time, at.first, at.second, spot.size, spot.line, ink, spot.centered) }
      }
    } else {
      plainLeaf(scene, canvas, day, theme, view, times)
    }
    if (view == LeafView.FRONT && canTear(scene.context, scene.index, scene.style, day)) fold(canvas, width, height)
    return bitmap
  }

  /** The lower right corner folded up, where the leaf is torn off */
  private fun fold(canvas: Canvas, width: Float, height: Float) {
    val (x, y) = width - FOLD to height - FOLD
    val clear = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }
    canvas.drawRect(x, y, width + 1, height + 1, clear)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      shader = LinearGradient(x, y, x + FOLD / 2, y + FOLD / 2, Color.parseColor("#e6dfcc"), Color.parseColor("#b9b098"), Shader.TileMode.CLAMP)
    }
    canvas.drawPath(Path().apply { moveTo(x, y); lineTo(width, y); lineTo(x, height); close() }, paint)
  }

  private fun withoutBinding(scene: Scene, leaf: Bitmap): Bitmap {
    Canvas(leaf).drawRect(0f, 0f, leaf.width.toFloat(), scene.binding * scene.scale, Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) })
    return leaf
  }

  /** Text in a line box, placed like the server places it: the font's ascent and descent centered in the line */
  private fun text(scene: Scene, canvas: Canvas, text: String, x: Float, top: Float, size: Float, line: Float, color: Int, centered: Boolean) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
      typeface = scene.font
      textSize = size
      this.color = color
      textAlign = if (centered) Paint.Align.CENTER else Paint.Align.LEFT
    }
    val font = paint.fontMetrics
    canvas.drawText(text, x, top + (line - (font.descent - font.ascent)) / 2 - font.ascent, paint)
  }

  /** The date and prayer times alone: before the first leaves arrive, or after a month without internet */
  private fun plainLeaf(scene: Scene, canvas: Canvas, day: String, theme: LeafTheme, view: LeafView, times: List<String>?) {
    val (width, height) = units(view)
    val colors = scene.plain(theme)
    val tall = height > 200f
    val binding = if (tall) 34f else 26f
    canvas.save()
    canvas.clipPath(Path().apply { addRoundRect(RectF(0f, 0f, width, height), 20f, 20f, Path.Direction.CW) })
    canvas.drawColor(colors.paper)
    canvas.drawRect(0f, 0f, width, binding, Paint().apply { color = colors.accent })
    canvas.restore()
    val date = parse(day)
    fun part(pattern: String) = SimpleDateFormat(pattern, Locale.getDefault()).format(date.time)
    text(scene, canvas, part("LLLL yyyy"), width / 2, 0f, if (tall) 16f else 13f, binding, colors.onAccent, true)
    val number = if (tall) 120f else 64f
    val room = height - binding
    val withTimes = tall && times != null && scene.config != null
    val top = binding + if (withTimes) 24f else (room - number - 24f) / 2
    text(scene, canvas, part("d"), width / 2, top, number, number, colors.ink, true)
    text(scene, canvas, part("EEEE"), width / 2, top + number + 4f, if (tall) 24f else 16f, if (tall) 30f else 20f, colors.ink, true)
    if (withTimes) {
      val cell = (width - 28f) / 6
      times!!.forEachIndexed { i, time ->
        text(scene, canvas, scene.config!!.labels[i], 14f + cell * (i + .5f), top + number + 60f, 12f, 18f, colors.ink, true)
        text(scene, canvas, time, 14f + cell * (i + .5f), top + number + 78f, 16f, 22f, colors.ink, true)
      }
    }
  }

  private fun currentTheme(context: Context) =
    if (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES) LeafTheme.DARK else LeafTheme.LIGHT

  private fun parse(day: String): Calendar {
    val (y, m, d) = day.split("-").map { it.toInt() }
    return Calendar.getInstance().apply { clear(); set(y, m - 1, d) }
  }

  private fun plusDays(day: String, days: Int) = PrayerNotifier.dateKey(parse(day).apply { add(Calendar.DAY_OF_MONTH, days) })

  private fun longDate(day: String) = SimpleDateFormat("d MMMM yyyy EEEE", Locale.getDefault()).format(parse(day).time)

  private fun tapIntent(context: Context, action: String): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(action).addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
    return PendingIntent.getBroadcast(context, 5, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}

/** The classic leaf, whose font and colors come with the app */
private const val FIRST_STYLE = "k"

/** The server keeps the leaves of a week past */
private const val OLDEST_LEAF_DAYS = 7

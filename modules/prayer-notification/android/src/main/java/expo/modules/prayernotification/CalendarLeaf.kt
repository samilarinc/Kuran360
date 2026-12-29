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
/** The binding and the folded corner, in the leaf's own units (see draw_leaves.py) */
private const val BINDING = 35f
private const val FOLD = 30f

/** Resizable (4x4 by default): a tear-off wall calendar. */
class LeafWidget : PrayerWidgetProvider()

internal enum class LeafTheme(val code: String) { LIGHT("l"), DARK("d") }

internal enum class LeafView(val code: String) { FRONT("front"), BACK("back"), WIDE("wide"), SMALL("small") }

/** Where the prayer times go on a day's leaf */
internal class LeafTimes(val centered: Boolean, val size: Float, val line: Float, val slots: List<Pair<Float, Float>>)

/** index.json of draw_leaves.py */
internal class LeafIndex(private val json: JSONObject) {
  val days: List<String> = json.getJSONArray("days").let { a -> List(a.length()) { a.getString(it) } }

  /** Picture name → its hash */
  val files: Map<String, String> = json.getJSONObject("files").let { f -> f.keys().asSequence().associateWith { f.getString(it) } }

  init {
    require(json.getInt("version") == 1) { "Unknown leaf index version" }
    // They become file names
    require(files.all { (name, hash) -> name.matches(Regex("[0-9a-z-]+")) && hash.matches(Regex("[0-9a-f]+")) }) { "Bad name in the leaf index" }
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

  /** "k" (classic) or "y" (gilded), as in the picture names */
  fun style(context: Context) = if (settings(context).optString("style") == "gilded") "y" else "k"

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

  fun picture(context: Context, index: LeafIndex?, day: String, style: String, theme: LeafTheme, view: LeafView): File? {
    val name = pictureName(day, style, theme, view)
    val hash = index?.files?.get(name) ?: return null
    return File(dir(context), "$name.$hash.webp").takeIf { it.exists() }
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
  )

  fun today(): String = PrayerNotifier.dateKey(Calendar.getInstance())

  fun saveSettings(context: Context, json: String) {
    JSONObject(json) // reject bad data before replacing the stored one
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
  fun update(context: Context, config: Config?) {
    val ids = widgetIds(context)
    if (ids.isEmpty()) {
      LeafDownload.cancel(context)
      return
    }
    settle(context)
    val index = LeafStore.index(context)
    val style = LeafStore.style(context)
    val days = index?.days.orEmpty().filter { it >= today() }.take(METERED_DAYS).ifEmpty { listOf(today()) }
    val missing = viewsInUse(context).any { view -> days.any { LeafStore.picture(context, index, it, style, LeafTheme.LIGHT, view) == null } }
    LeafDownload.schedule(context, now = missing)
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
    val style = LeafStore.style(context)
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
    return Scene(context, config, index, LeafStore.style(context), view, minOf(fit * metrics.density, most, 3f).coerceAtLeast(0.5f))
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
    Canvas(leaf).drawRect(0f, 0f, leaf.width.toFloat(), BINDING * scene.scale, Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) })
    return leaf
  }

  /** Text in a line box, placed like the server places it: the font's ascent and descent centered in the line */
  private fun text(scene: Scene, canvas: Canvas, text: String, x: Float, top: Float, size: Float, line: Float, color: Int, centered: Boolean) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
      typeface = PrayerWidgets.font(scene.context, if (scene.style == "k") R.font.leaf_classic else R.font.leaf_gilded)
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
    val classic = scene.style == "k"
    val light = theme == LeafTheme.LIGHT
    val paper = Color.parseColor(if (classic) (if (light) "#fdfcf6" else "#1d1c1a") else if (light) "#fafbf7" else "#0e1512")
    val ink = Color.parseColor(if (light) "#1c1b19" else "#ece7da")
    val accent = Color.parseColor(if (!classic) "#1e4a38" else if (light) "#b3261e" else "#a5312a")
    val onAccent = Color.parseColor(if (classic) "#ffffff" else "#e3c27e")
    val tall = height > 200f
    val binding = if (tall) 34f else 26f
    canvas.save()
    canvas.clipPath(Path().apply { addRoundRect(RectF(0f, 0f, width, height), 20f, 20f, Path.Direction.CW) })
    canvas.drawColor(paper)
    canvas.drawRect(0f, 0f, width, binding, Paint().apply { color = accent })
    canvas.restore()
    val date = parse(day)
    fun part(pattern: String) = SimpleDateFormat(pattern, Locale.getDefault()).format(date.time)
    text(scene, canvas, part("LLLL yyyy"), width / 2, 0f, if (tall) 16f else 13f, binding, onAccent, true)
    val number = if (tall) 120f else 64f
    val room = height - binding
    val withTimes = tall && times != null && scene.config != null
    val top = binding + if (withTimes) 24f else (room - number - 24f) / 2
    text(scene, canvas, part("d"), width / 2, top, number, number, ink, true)
    text(scene, canvas, part("EEEE"), width / 2, top + number + 4f, if (tall) 24f else 16f, if (tall) 30f else 20f, ink, true)
    if (withTimes) {
      val cell = (width - 28f) / 6
      times!!.forEachIndexed { i, time ->
        text(scene, canvas, scene.config!!.labels[i], 14f + cell * (i + .5f), top + number + 60f, 12f, 18f, ink, true)
        text(scene, canvas, time, 14f + cell * (i + .5f), top + number + 78f, 16f, 22f, ink, true)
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

/** The server keeps the leaves of a week past */
private const val OLDEST_LEAF_DAYS = 7

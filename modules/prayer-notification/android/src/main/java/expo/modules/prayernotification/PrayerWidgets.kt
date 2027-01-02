package expo.modules.prayernotification

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import org.json.JSONObject

private const val PREFS = "prayer_widgets"
/** The times the widgets show (location, labels and days, as in the notification config); kept even when notifications are off */
private const val KEY_DATA = "data"
/** The verses the verse widgets show (see syncVerseWidget in src/services/widgets.ts) */
private const val KEY_VERSES = "verses"
/** Position in the verse pool; grows by one per prayer time or tap and wraps around the pool */
private const val KEY_VERSE_INDEX = "verse_index"
/** The prayer time ("yyyy-MM-dd:index") the verse was last changed for, so it changes once per prayer time */
private const val KEY_VERSE_PERIOD = "verse_period"
/** When the next rebuild is due */
private const val KEY_REFRESH_AT = "refresh_at"
const val ACTION_WIDGET_REFRESH = "expo.modules.prayernotification.WIDGET_REFRESH"
const val ACTION_WIDGET_NEXT_VERSE = "expo.modules.prayernotification.WIDGET_NEXT_VERSE"

private const val PRAYER_COUNT = 6

private val WIDGET_LABEL_IDS = intArrayOf(R.id.widget_label_0, R.id.widget_label_1, R.id.widget_label_2, R.id.widget_label_3, R.id.widget_label_4, R.id.widget_label_5)
private val WIDGET_TIME_IDS = intArrayOf(R.id.widget_time_0, R.id.widget_time_1, R.id.widget_time_2, R.id.widget_time_3, R.id.widget_time_4, R.id.widget_time_5)
private val WIDGET_RULE_IDS = intArrayOf(R.id.widget_rule_0, R.id.widget_rule_1, R.id.widget_rule_2, R.id.widget_rule_3, R.id.widget_rule_4, R.id.widget_rule_5)

/**
 * The times part's text sizes (widget_times_part.xml) are set for a content area of this size, a 4x1-like
 * widget; bindTimes scales them all by one factor from the real size so they keep those proportions.
 */
private const val TIMES_BASE_WIDTH_DP = 274f
private const val TIMES_BASE_HEIGHT_DP = 71f
/** The same for the two-row times widget (widget_times_part_grid.xml): half the width, the height of two rows */
private const val TIMES_GRID_BASE_WIDTH_DP = 137f
private const val TIMES_GRID_BASE_HEIGHT_DP = 120f
/** "Yatsı vaktine kalan" grows less than the rest, so it still fits next to the countdown */
private const val TIMES_LABEL_MAX_SCALE = 1.3f
private const val TIMES_LABEL_SIZE = 13f
private const val TIMES_COUNTDOWN_SIZE = 22f
private const val TIMES_CELL_LABEL_SIZE = 11f
private const val TIMES_CELL_TIME_SIZE = 16f
/** The widgets' padding (widget_times.xml, widget_combined*.xml) and, in the combined ones, the divider with its margins */
private const val WIDGET_PADDING_DP = 10f
private const val COMBINED_DIVIDER_DP = 17f

private val SLOT_DATES = mapOf("date" to "d MMMM yyyy EEEE", "day" to "d", "month" to "LLLL", "year" to "yyyy", "weekday" to "EEEE")

/** Resizable (1x1 by default): the next prayer's name and the countdown to it. */
class CountdownWidget : PrayerWidgetProvider()

/** Resizable (4x2 by default): the countdown and today's six times. */
class TimesWidget : PrayerWidgetProvider()

/** Resizable (4x2 by default): a verse in Arabic with its translation. */
class VerseWidget : PrayerWidgetProvider()

/** Resizable (4x3 by default): the times on top, a verse below. */
class CombinedWidget : PrayerWidgetProvider()

/** Resizable (4x3 by default): the times on top, a verse's translation (no Arabic) below. */
class CombinedMealWidget : PrayerWidgetProvider()

/** Every widget is rebuilt together, so the providers only differ in their class (and layout, see PrayerWidgets). */
open class PrayerWidgetProvider : AppWidgetProvider() {
  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    WidgetSlots.holdWhileDrawing { goAsync() }
  }

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = PrayerWidgets.updateAll(context)

  override fun onDisabled(context: Context) = PrayerWidgets.updateAll(context)

  /** Resized: the times part's text sizes follow the widget's size */
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = PrayerWidgets.updateAll(context)
}

/** How the verse widgets pick their verse; set in the app's settings. */
private enum class VerseMode { PRAYER, TAP, FIXED }

/** A verse as the widgets show it: `ref` ("Bakara, 255") and the translation come from JS, already translated. */
private class WidgetVerse(val surah: Int, val verse: Int, val ref: String, val arabic: String, val meal: String)

private class VerseData(
  val mode: VerseMode,
  /** Changes when JS sends a new pool, which starts from its first verse */
  val poolId: String,
  /** "Tap for a new verse", shown in TAP mode */
  val hint: String,
  /** The verse and combined widgets show the translation without the Arabic */
  val mealOnly: Boolean,
  val verses: List<WidgetVerse>,
)

/** The last text read, so that each tap on a widget doesn't parse it again */
internal class Parsed<T> {
  @Volatile private var last: Pair<String, T>? = null

  fun read(text: String, parse: () -> T): T = last?.takeIf { it.first == text }?.second ?: parse().also { last = text to it }
}

/** Today's times at this moment; null in the widgets when the app hasn't sent them or the year's data ran out. */
private class Times(val config: Config, val state: State)

/**
 * Home screen widgets. The times come from JS (see syncPrayerNotifications in src/services/prayerTimes.ts)
 * and the verses too (syncVerseWidget in src/services/widgets.ts); both are kept in SharedPreferences,
 * like the notification config. Countdowns are Chronometers the launcher ticks on its own; one alarm at
 * the next prayer time (or midnight) rebuilds the widgets, which is also when the verse changes.
 */
object PrayerWidgets {
  private val parsedData = Parsed<Config?>()
  private val parsedVerses = Parsed<VerseData?>()

  fun setData(context: Context, json: String) {
    PrayerNotifier.parseConfig(json) // reject bad data before replacing the stored one
    prefs(context).edit().putString(KEY_DATA, json).apply()
    updateAll(context)
  }

  /** Stores the verses for the verse widgets; a new pool (another poolId) starts from its first verse. */
  fun setVerses(context: Context, json: String) {
    val data = parseVerses(json)
    val oldPoolId = loadVerses(context)?.poolId
    val edit = prefs(context).edit().putString(KEY_VERSES, json)
    if (data.poolId != oldPoolId) edit.putInt(KEY_VERSE_INDEX, 0).remove(KEY_VERSE_PERIOD)
    edit.apply()
    updateAll(context)
  }

  /** The verse widgets' "new verse" tap */
  fun nextVerse(context: Context) {
    val prefs = prefs(context)
    prefs.edit().putInt(KEY_VERSE_INDEX, prefs.getInt(KEY_VERSE_INDEX, 0) + 1).apply()
    updateAll(context)
  }

  /** Rebuilds every widget for this moment and schedules the next rebuild; cancels it when there are no widgets. */
  fun updateAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    val countdownIds = widgetIds(context, manager, CountdownWidget::class.java)
    val timesIds = widgetIds(context, manager, TimesWidget::class.java)
    val verseIds = widgetIds(context, manager, VerseWidget::class.java)
    val combinedIds = widgetIds(context, manager, CombinedWidget::class.java)
    val combinedMealIds = widgetIds(context, manager, CombinedMealWidget::class.java)
    // The widgets whose pictures come from the server and change at midnight
    val pictured = CalendarLeaf.widgetIds(context).isNotEmpty() || DailyCard.widgetIds(context).isNotEmpty()
    val slotted = WidgetSlots.isPlaced(context)
    val now = System.currentTimeMillis()
    val config = loadData(context)
    val times = config?.let { PrayerNotifier.computeState(it, now) }?.let { Times(config, it) }
    if (pictured) {
      val index = LeafStore.index(context)
      LeafDownload.schedule(context, now = LeafStore.isMissing(context, index))
      CalendarLeaf.update(context, config, index)
      DailyCard.update(context, index)
    } else {
      LeafDownload.cancel(context)
    }
    if (!pictured && !slotted && countdownIds.isEmpty() && timesIds.isEmpty() && verseIds.isEmpty() && combinedIds.isEmpty() && combinedMealIds.isEmpty()) {
      cancelRefresh(context)
      return
    }
    val verseData = if (slotted || verseIds.isNotEmpty() || combinedIds.isNotEmpty() || combinedMealIds.isNotEmpty()) loadVerses(context) else null
    val verse = verseData?.let { currentVerse(context, it, times) }

    if (countdownIds.isNotEmpty()) manager.updateAppWidget(countdownIds, countdownViews(context, times, now))
    // The widgets with the times part are built one by one, for their own size
    for (id in timesIds) {
      val (width, height) = widgetSizeDp(manager, id).let { (w, h) -> w - 2 * WIDGET_PADDING_DP to h - 2 * WIDGET_PADDING_DP }
      // Six times in a row, or in two rows of three when that lets the text grow larger (a tall, narrow widget)
      val rowScale = timesScale(width, height)
      val gridScale = timesScale(width, height, TIMES_GRID_BASE_WIDTH_DP, TIMES_GRID_BASE_HEIGHT_DP)
      val grid = gridScale > rowScale
      manager.updateAppWidget(id, RemoteViews(context.packageName, if (grid) R.layout.widget_times_grid else R.layout.widget_times).apply {
        bindTimes(this, times, now, if (grid) gridScale else rowScale)
        setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, "prayer-times"))
      })
    }
    if (verseIds.isNotEmpty()) {
      val layout = if (verseData?.mealOnly == true) R.layout.widget_verse_meal else R.layout.widget_verse
      manager.updateAppWidget(verseIds, RemoteViews(context.packageName, layout).apply {
        bindVerse(context, this, verseData, verse, showArabic = verseData?.mealOnly != true)
      })
    }
    for (id in combinedIds) {
      val mealOnly = verseData?.mealOnly == true
      manager.updateAppWidget(id, RemoteViews(context.packageName, if (mealOnly) R.layout.widget_combined_meal else R.layout.widget_combined).apply {
        bindTimes(this, times, now, combinedTimesScale(manager, id))
        setOnClickPendingIntent(R.id.widget_times_part, openAppIntent(context, "prayer-times"))
        bindVerse(context, this, verseData, verse, showArabic = !mealOnly)
      })
    }
    for (id in combinedMealIds) {
      manager.updateAppWidget(id, RemoteViews(context.packageName, R.layout.widget_combined_meal).apply {
        bindTimes(this, times, now, combinedTimesScale(manager, id))
        setOnClickPendingIntent(R.id.widget_times_part, openAppIntent(context, "prayer-times"))
        bindVerse(context, this, verseData, verse, showArabic = false)
      })
    }

    // No times for today: the app hasn't sent them yet, or the year's data ran out; JS sends new ones when the app opens
    // (the calendar leaf, daily card and widget slots still change at midnight)
    val refreshAt = times?.state?.refreshAt ?: PrayerNotifier.startOfDay(now, 1).timeInMillis.takeIf { pictured || slotted }
    if (refreshAt == null) cancelRefresh(context) else scheduleRefresh(context, refreshAt)
    // Last, as they are drawn on their own thread and may bring the alarm forward
    if (slotted) WidgetSlots.updateSoon(context)
  }

  private fun scheduleRefresh(context: Context, at: Long) = synchronized(this) {
    PrayerNotifier.scheduleScreenUpdate(context, at, refreshIntent(context))
    prefs(context).edit().putLong(KEY_REFRESH_AT, at).apply()
  }

  /** Brings the next rebuild forward; one that is already overdue stays, or it would be put off */
  internal fun refreshBy(context: Context, at: Long) = synchronized(this) {
    val due = prefs(context).getLong(KEY_REFRESH_AT, 0)
    if (due == 0L || at < due) scheduleRefresh(context, at)
  }

  /** What the designs of the widget slots can write without JS: the times, the date and the verse of this moment */
  internal fun slotValues(context: Context, now: Long): Map<String, String> = buildMap {
    val config = loadData(context)
    val state = config?.let { PrayerNotifier.computeState(it, now) }
    val today = PrayerNotifier.startOfDay(now)
    put("now", now.toString())
    put("dayStart", today.timeInMillis.toString())
    put("dayEnd", PrayerNotifier.startOfDay(now, 1).timeInMillis.toString())
    for ((name, pattern) in SLOT_DATES) put(name, SimpleDateFormat(pattern, Locale.getDefault()).format(Date(now)))
    val times = if (config != null && state != null) Times(config, state) else null
    if (times != null) {
      val (day, labels) = times.state.day to times.config.labels
      put("location", times.config.location)
      put("hijri", day.info)
      put("next", labels[times.state.nextIndex])
      put("nextIndex", times.state.nextIndex.toString())
      put("nextAt", times.state.nextAt.toString())
      put("until", PrayerNotifier.untilTitle(times.config, times.state))
      put("current", labels[times.state.currentIndex])
      put("currentIndex", times.state.currentIndex.toString())
      // Before imsak the current prayer began yesterday
      val began = if (times.state.currentDate == day.date) today else PrayerNotifier.startOfDay(now, -1)
      times.config.days[times.state.currentDate]?.let { put("currentAt", PrayerNotifier.timeOn(began, it.times[times.state.currentIndex]).toString()) }
      put("kerahat", if (times.state.inKerahat) "1" else "0")
      for (i in 0 until PRAYER_COUNT) {
        put("label$i", labels[i])
        put("time$i", day.times[i])
        put("at$i", PrayerNotifier.timeOn(today, day.times[i]).toString())
      }
    }
    loadVerses(context)?.let { shownVerse(context, it) }?.let {
      put("verseArabic", it.arabic)
      put("verseMeal", it.meal)
      put("verseRef", it.ref)
      put("versePath", "surah/${it.surah}/verse/${it.verse}")
    }
  }

  /**
   * The widget's size in dp, as in portrait (the smallest width and the largest height the launcher gives);
   * 0 when the launcher hasn't told it yet.
   */
  internal fun widgetSizeDp(manager: AppWidgetManager, id: Int): Pair<Float, Float> {
    val options = manager.getAppWidgetOptions(id)
    return options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH).toFloat() to
      options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT).toFloat()
  }

  /** The times part's scale for a content area of this size; 1 (the layout's own sizes) when the size isn't known yet */
  private fun timesScale(
    widthDp: Float,
    heightDp: Float,
    baseWidthDp: Float = TIMES_BASE_WIDTH_DP,
    baseHeightDp: Float = TIMES_BASE_HEIGHT_DP,
  ): Float {
    if (widthDp <= 0f || heightDp <= 0f) return 1f
    return minOf(widthDp / baseWidthDp, heightDp / baseHeightDp).coerceIn(0.6f, 3f)
  }

  /** In the combined widgets the times part takes half the height under the padding and divider */
  private fun combinedTimesScale(manager: AppWidgetManager, id: Int): Float {
    val (width, height) = widgetSizeDp(manager, id)
    return timesScale(width - 2 * WIDGET_PADDING_DP, (height - 2 * WIDGET_PADDING_DP - COMBINED_DIVIDER_DP) / 2)
  }

  private fun widgetIds(context: Context, manager: AppWidgetManager, provider: Class<out AppWidgetProvider>) =
    manager.getAppWidgetIds(ComponentName(context, provider))

  private fun countdownViews(context: Context, times: Times?, now: Long) =
    RemoteViews(context.packageName, R.layout.widget_countdown).apply {
      if (times == null) {
        setViewVisibility(R.id.widget_label, View.GONE)
        setViewVisibility(R.id.widget_countdown, View.GONE)
        setViewVisibility(R.id.widget_empty, View.VISIBLE)
      } else {
        setViewVisibility(R.id.widget_label, View.VISIBLE)
        setViewVisibility(R.id.widget_countdown, View.VISIBLE)
        setViewVisibility(R.id.widget_empty, View.GONE)
        setTextViewText(R.id.widget_label, PrayerNotifier.fastingUntil(times.config, times.state, true) ?: times.config.labels[times.state.nextIndex])
        startCountdown(this, R.id.widget_countdown, times.state.nextAt, now)
      }
      setOnClickPendingIntent(R.id.widget_root, openAppIntent(context, "prayer-times"))
    }

  /**
   * The times part (widget_times_part.xml): the countdown to the next prayer and today's six times, the
   * current one marked. Text sizes are the layout's ones times `scale`, in dp so they fit the widget
   * whatever the system font size (the widget grows instead).
   */
  private fun bindTimes(views: RemoteViews, times: Times?, now: Long, scale: Float) {
    val visibility = if (times == null) View.GONE else View.VISIBLE
    views.setViewVisibility(R.id.widget_times_header, visibility)
    views.setViewVisibility(R.id.widget_times_row, visibility)
    views.setViewVisibility(R.id.widget_times_empty, if (times == null) View.VISIBLE else View.GONE)
    if (times == null) return
    val (config, state) = times.config to times.state
    views.setTextViewText(R.id.widget_next_label, PrayerNotifier.untilTitle(config, state))
    startCountdown(views, R.id.widget_times_countdown, state.nextAt, now)
    views.setTextViewTextSize(R.id.widget_next_label, TypedValue.COMPLEX_UNIT_DIP, TIMES_LABEL_SIZE * minOf(scale, TIMES_LABEL_MAX_SCALE))
    views.setTextViewTextSize(R.id.widget_times_countdown, TypedValue.COMPLEX_UNIT_DIP, TIMES_COUNTDOWN_SIZE * scale)
    for (i in 0 until PRAYER_COUNT) {
      views.setTextViewText(WIDGET_LABEL_IDS[i], config.labels[i])
      views.setTextViewText(WIDGET_TIME_IDS[i], state.day.times[i])
      views.setTextViewTextSize(WIDGET_LABEL_IDS[i], TypedValue.COMPLEX_UNIT_DIP, TIMES_CELL_LABEL_SIZE * scale)
      views.setTextViewTextSize(WIDGET_TIME_IDS[i], TypedValue.COMPLEX_UNIT_DIP, TIMES_CELL_TIME_SIZE * scale)
      views.setViewVisibility(WIDGET_RULE_IDS[i], if (i == state.currentIndex) View.VISIBLE else View.INVISIBLE)
    }
  }

  /**
   * The verse part (widget_verse_part.xml; widget_meal_part.xml with `showArabic` off). Tapping it shows a new verse in TAP mode and opens the
   * verse in the app otherwise; in TAP mode the reference, outlined with an arrow, still opens it. (Widgets get
   * no long press: the launcher keeps it for moving and removing the widget.)
   */
  private fun bindVerse(context: Context, views: RemoteViews, data: VerseData?, verse: WidgetVerse?, showArabic: Boolean = true) {
    val visibility = if (verse == null) View.GONE else View.VISIBLE
    views.setViewVisibility(R.id.widget_verse_arabic, if (showArabic) visibility else View.GONE)
    views.setViewVisibility(R.id.widget_verse_meal, visibility)
    views.setViewVisibility(R.id.widget_verse_footer, visibility)
    views.setViewVisibility(R.id.widget_verse_empty, if (verse == null) View.VISIBLE else View.GONE)
    if (data == null || verse == null) {
      views.setOnClickPendingIntent(R.id.widget_verse_part, openAppIntent(context, ""))
      return
    }
    views.setTextViewText(R.id.widget_verse_arabic, verse.arabic)
    views.setTextViewText(R.id.widget_verse_meal, verse.meal)
    val tap = data.mode == VerseMode.TAP
    views.setTextViewText(R.id.widget_verse_ref, if (tap) "${verse.ref}  ›" else verse.ref)
    views.setInt(R.id.widget_verse_ref, "setBackgroundResource", if (tap) R.drawable.widget_ref_link else 0)
    val padX = if (tap) dp(context, 9) else dp(context, 2)
    views.setViewPadding(R.id.widget_verse_ref, padX, dp(context, 3), padX, dp(context, 3))
    views.setViewVisibility(R.id.widget_verse_hint, if (tap && data.hint.isNotEmpty()) View.VISIBLE else View.GONE)
    views.setTextViewText(R.id.widget_verse_hint, data.hint)
    val openVerse = openAppIntent(context, "surah/${verse.surah}/verse/${verse.verse}")
    views.setOnClickPendingIntent(R.id.widget_verse_part, if (tap) nextVerseIntent(context) else openVerse)
    views.setOnClickPendingIntent(R.id.widget_verse_ref, openVerse)
  }

  private fun dp(context: Context, value: Int) = (value * context.resources.displayMetrics.density).toInt()

  private fun startCountdown(views: RemoteViews, id: Int, at: Long, now: Long) {
    views.setChronometer(id, SystemClock.elapsedRealtime() + (at - now), null, true)
    views.setChronometerCountDown(id, true)
  }

  /** The verse to show; in PRAYER mode it moves on once each time a new prayer time comes in. */
  private fun currentVerse(context: Context, data: VerseData, times: Times?): WidgetVerse? {
    if (data.verses.isEmpty()) return null
    val prefs = prefs(context)
    var index = prefs.getInt(KEY_VERSE_INDEX, 0)
    if (data.mode == VerseMode.PRAYER && times != null) {
      val period = "${times.state.currentDate}:${times.state.currentIndex}"
      val last = prefs.getString(KEY_VERSE_PERIOD, null)
      if (period != last) {
        // The first rebuild after a new pool only notes the prayer time; the pool starts from its first verse
        if (last != null) index++
        prefs.edit().putString(KEY_VERSE_PERIOD, period).putInt(KEY_VERSE_INDEX, index).apply()
      }
    }
    return data.verses[Math.floorMod(index, data.verses.size)]
  }

  /** The verse currentVerse last moved to */
  private fun shownVerse(context: Context, data: VerseData): WidgetVerse? =
    if (data.verses.isEmpty()) null else data.verses[Math.floorMod(prefs(context).getInt(KEY_VERSE_INDEX, 0), data.verses.size)]

  internal fun font(context: Context, id: Int): Typeface? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.resources.getFont(id) else Typeface.DEFAULT_BOLD

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  internal fun loadData(context: Context): Config? {
    val json = prefs(context).getString(KEY_DATA, null) ?: return null
    return parsedData.read(json) {
      try {
        PrayerNotifier.parseConfig(json)
      } catch (e: Exception) {
        null
      }
    }
  }

  private fun loadVerses(context: Context): VerseData? {
    val json = prefs(context).getString(KEY_VERSES, null) ?: return null
    return parsedVerses.read(json) {
      try {
        parseVerses(json)
      } catch (e: Exception) {
        null
      }
    }
  }

  private fun parseVerses(json: String): VerseData {
    val obj = JSONObject(json)
    val arr = obj.getJSONArray("verses")
    val verses = List(arr.length()) {
      val v = arr.getJSONObject(it)
      WidgetVerse(v.getInt("surah"), v.getInt("verse"), v.getString("ref"), v.getString("arabic"), v.getString("meal"))
    }
    val mode = when (obj.getString("mode")) {
      "tap" -> VerseMode.TAP
      "fixed" -> VerseMode.FIXED
      else -> VerseMode.PRAYER
    }
    return VerseData(mode, obj.optString("poolId"), obj.optString("hint"), obj.optBoolean("mealOnly", false), verses)
  }

  /**
   * Opens the app at `path` ("prayer-times", "surah/2/verse/255"; "" for the home screen): a VIEW
   * intent, which React Native hands to JS as a link (Linking), sent straight to the app's own activity.
   */
  internal fun openAppIntent(context: Context, path: String): PendingIntent? {
    val intent = appIntent(context, path) ?: return null
    return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  internal fun appIntent(context: Context, path: String): Intent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return Intent(Intent.ACTION_VIEW, Uri.parse("kuran360://$path")).setComponent(launch.component).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
  }

  private fun nextVerseIntent(context: Context): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(ACTION_WIDGET_NEXT_VERSE)
    return PendingIntent.getBroadcast(context, 4, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun refreshIntent(context: Context): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(ACTION_WIDGET_REFRESH)
    return PendingIntent.getBroadcast(context, 3, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun cancelRefresh(context: Context) = synchronized(this) {
    prefs(context).edit().remove(KEY_REFRESH_AT).apply()
    (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(refreshIntent(context))
  }
}

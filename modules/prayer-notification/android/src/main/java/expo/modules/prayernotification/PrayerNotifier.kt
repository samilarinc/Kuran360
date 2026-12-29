package expo.modules.prayernotification

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

/** Number of prayer times in a day: imsak, güneş, öğle, ikindi, akşam, yatsı. */
private const val PRAYER_COUNT = 6
internal const val IMSAK = 0
internal const val GUNES = 1
internal const val OGLE = 2
private const val AKSAM = 4

private const val PREFS = "prayer_notification"
private const val KEY_CONFIG = "config"
/** Prayers answered with "Kıldım" or "Kılmadım", as "yyyy-MM-dd:index" (kept a week) */
private const val KEY_ANSWERED = "answered"
/** Prayers answered with "Kılmadım" and not made up yet: the kaza list */
private const val KEY_MISSED = "missed"
/** The fasting question on the iftar alert, answered and not yet taken by the app: "yyyy-MM-dd:1" fasted, ":0" not */
private const val KEY_FAST_ANSWERS = "fast_answers"
/** When the alert alarm that is set is due */
private const val KEY_PENDING_ALERT = "pending_alert"
private const val CHANNEL_ID = "prayer_times_ongoing"
/** Alert channels are per sound ("prayer_alerts_<sound>"), since a channel's sound can't change after it is created */
private const val ALERT_CHANNEL_PREFIX = "prayer_alerts_"
const val ACTION_REFRESH = "expo.modules.prayernotification.REFRESH"
const val ACTION_DISMISSED = "expo.modules.prayernotification.DISMISSED"
const val ACTION_ALERT = "expo.modules.prayernotification.ALERT"
const val ACTION_PRAYED = "expo.modules.prayernotification.PRAYED"
const val ACTION_MISSED = "expo.modules.prayernotification.MISSED"
const val ACTION_MADE_UP = "expo.modules.prayernotification.MADE_UP"
const val ACTION_FASTED = "expo.modules.prayernotification.FASTED"
const val ACTION_NOT_FASTED = "expo.modules.prayernotification.NOT_FASTED"
/** Sent (to this app only) when an alert is answered or closed, so its full-screen PrayerAlertActivity closes too */
internal const val ACTION_ALERT_CLOSED = "expo.modules.prayernotification.ALERT_CLOSED"
const val NOTIFICATION_ID = 36001
/** Prayer alerts use one id per prayer, so a new alert for the same prayer replaces the old one */
private const val ALERT_NOTIFICATION_ID = 37000
private const val KAZA_NOTIFICATION_ID = 37100
private const val OTHER_NOTIFICATION_ID = 37200
/** Kandil and blessed-day reminders: 1024 ids, picked from the reminder's time and title */
private const val SPECIAL_NOTIFICATION_ID = 38000
internal const val EXTRA_AT = "at"
internal const val EXTRA_INDEX = "index"
internal const val EXTRA_DATE = "date"
internal const val EXTRA_NOTIFICATION = "notification"

/** An alert delivered later than this (device off, inexact alarm) is dropped instead of shown out of time. */
internal const val ALERT_MAX_DELAY_MS = 10 * 60_000L

/** How long after the user swipes the notification away it comes back (Android 14+ lets ongoing notifications be dismissed). */
private const val RESHOW_DELAY_MS = 60_000L

/** Answers older than this are dropped; the questions are only asked for today and the night before. */
private const val ANSWERED_KEEP_DAYS = 7

private val CELL_IDS = intArrayOf(R.id.prayer_cell_0, R.id.prayer_cell_1, R.id.prayer_cell_2, R.id.prayer_cell_3, R.id.prayer_cell_4, R.id.prayer_cell_5)
private val LABEL_IDS = intArrayOf(R.id.prayer_label_0, R.id.prayer_label_1, R.id.prayer_label_2, R.id.prayer_label_3, R.id.prayer_label_4, R.id.prayer_label_5)
private val TIME_IDS = intArrayOf(R.id.prayer_time_0, R.id.prayer_time_1, R.id.prayer_time_2, R.id.prayer_time_3, R.id.prayer_time_4, R.id.prayer_time_5)

/**
 * One day of the config: "yyyy-MM-dd", six "HH:mm" times, the date line shown under them, whether it is in Ramadan
 * and whether it is a fasting day (Ramadan, or fasting mode on).
 */
internal class Day(val date: String, val times: List<String>, val info: String, val ramadan: Boolean, val fasting: Boolean = false)

/** The countdown's titles on fasting days: to imsak as sahur, to akşam as iftar; full and short ("İftara kalan", "İftara"). */
internal class FastingUntil(val sahur: String, val iftar: String, val sahurShort: String, val iftarShort: String)

/** A kandil or blessed-day reminder, due at epoch millis `at`, with its translated title and text. */
internal class Reminder(val at: Long, val title: String, val text: String)

/** Texts from JS, already translated; `%1` is replaced with a prayer's name, `%2` with minutes. */
internal class Texts(
  val alertAt: String,
  val alertBefore: String,
  val cuma: String,
  val kaza: String,
  val sahur: String,
  val iftar: String,
  val prayed: String,
  val notPrayed: String,
  val madeUp: String,
  /** The fasting question's buttons on the iftar alert ("Tuttum" / "Tutmadım") */
  val fasted: String,
  val notFasted: String,
  val kerahat: String,
  /** Prayer names in kaza texts ("Sabah" instead of "İmsak") */
  val kazaLabels: List<String>,
  /** The morning alarm's title ("Sabah namazı") */
  val alarmTitle: String,
  /** The snooze button, `%2` is replaced with its minutes ("Ertele (%2 dk)") */
  val snooze: String,
  /** Closes the full-screen alert and stops the morning alarm ("Kapat") */
  val dismiss: String,
)

/**
 * The morning alarm, for the dawn prayer: rings `minutes` after imsak, or `minutes` before güneş when
 * `beforeSunrise`, with `sound` ("alarm" for the system's alarm sound or a file name in
 * filesDir/prayer_sounds) on a loop, and can be snoozed for `snooze` minutes (see PrayerMorningAlarm).
 */
internal class MorningAlarm(
  val beforeSunrise: Boolean,
  val minutes: Int,
  val sound: String,
  val vibrate: Boolean,
  val snooze: Int,
)

/** The ongoing notification's looks, picked in the settings (`ongoingStyle` in the config). */
internal enum class OngoingStyle {
  /** One line, "İkindiye 1:12:45": no location, no times and no expanded view */
  LINE,
  /** The countdown and the location; expanded, today's times with the one counted down to in the countdown's colour */
  SIMPLE,
  /** SIMPLE with the times in the collapsed notification too */
  SIMPLE_TIMES,
  /** Expanded, a gilded rule under the countdown and the prayer counted down to in a gilded frame */
  CLASSIC,
  /** A gilded countdown and, expanded, the prayer counted down to on solid gilding */
  GOLD;

  companion object {
    /** A config saved before the styles existed only had `collapsedTimes` */
    fun parse(value: String, collapsedTimes: Boolean) = when (value) {
      "line" -> LINE
      "simpleTimes" -> SIMPLE_TIMES
      "classic" -> CLASSIC
      "gold" -> GOLD
      "simple" -> SIMPLE
      else -> if (collapsedTimes) SIMPLE_TIMES else SIMPLE
    }
  }
}

internal class Config(
  val location: String,
  val labels: List<String>,
  val untilFormat: String,
  /** Whether the ongoing notification is on */
  val ongoing: Boolean,
  /** How the ongoing notification looks */
  val ongoingStyle: OngoingStyle,
  /** Short labels before the countdown, imsak first ("Öğlene"); empty in a config saved before they existed */
  val untilShort: List<String>,
  /** Sahur and iftar titles for the countdown on fasting days; null in a config saved before they existed */
  val fastingUntil: FastingUntil?,
  /** Per prayer: alert when its time begins */
  val alertAt: BooleanArray,
  /** Per prayer: also alert this many minutes before (0 = no) */
  val alertBefore: IntArray,
  /** Per prayer: "default", "vibrate", "silent" or a file name in filesDir/prayer_sounds */
  val alertSound: List<String>,
  /** Fridays: remind this many minutes before öğle (0 = off) */
  val cumaBefore: Int,
  /** Fridays: put the ringer on vibrate from öğle for this many minutes (0 = off), see PrayerCumaSilence */
  val cumaSilence: Int,
  /** Kaza tracking: "Kıldım" / "Kılmadım" buttons, and a reminder the next day for prayers answered "Kılmadım" */
  val kaza: Boolean,
  /** Sahur (this many minutes before imsak, 0 = off) and iftar reminders, in Ramadan or every day in fasting mode */
  val fastingRamadan: Boolean,
  val fastingMode: Boolean,
  val sahurBefore: Int,
  val iftar: Boolean,
  /** Minutes of the kerahat windows: after güneş, before öğle (istiva) and before akşam */
  val kerahatAfterSunrise: Int,
  val kerahatBeforeOgle: Int,
  val kerahatBeforeAksam: Int,
  val texts: Texts,
  val days: Map<String, Day>,
  /** Kandil nights and blessed days, soonest first; not tied to the prayer times */
  val reminders: List<Reminder>,
  /** Show the alert when a prayer time begins full screen, over the lock screen (PrayerAlertActivity) */
  val fullScreen: Boolean,
  /** The morning alarm, null when it is off */
  val morningAlarm: MorningAlarm?,
)

/** CUMA_SILENCE marks the edges of the Cuma silence window: it wakes PrayerCumaSilence and shows nothing. */
private enum class AlertKind { PRAYER, CUMA, CUMA_SILENCE, SAHUR, IFTAR, KAZA_CHECK, SPECIAL }

/** One scheduled alert, due `at`, about prayer `index` at `time` ("HH:mm") on `date`. */
private class Alert(
  val at: Long,
  val kind: AlertKind,
  val index: Int,
  val minutesBefore: Int,
  val time: String,
  val date: String,
  /** SPECIAL alerts carry their own texts */
  val title: String = "",
  val text: String = "",
)

/** What the ongoing notification shows at a given moment. */
internal class State(
  val day: Day,
  /** Date the current prayer belongs to: before imsak it is still the previous night's yatsı */
  val currentDate: String,
  val currentIndex: Int,
  val nextIndex: Int,
  val nextAt: Long,
  val inKerahat: Boolean,
  /** When the notification has to be rebuilt: the next prayer time, kerahat boundary or midnight. */
  val refreshAt: Long,
)

/**
 * Prayer time notifications: alerts (prayer times, Cuma, sahur/iftar, kaza reminders) and the
 * ongoing notification with today's six times and a live countdown to the next one. The countdown
 * is a Chronometer the system ticks on its own, so nothing runs in the background; alarms rebuild
 * the notification when it changes and fire the alerts one after another. The times and settings
 * come from JS (see src/services/prayerTimes.ts) and are kept in SharedPreferences so the receiver
 * can rebuild everything after a reboot without starting the app.
 */
object PrayerNotifier {
  /** When the notification on screen goes stale (its countdown reaches zero or kerahat changes). */
  @Volatile
  private var shownRefreshAt = Long.MAX_VALUE

  /** Rebuilds the notification if its refresh alarm hasn't come yet, e.g. when the screen turns on. */
  fun refreshIfStale(context: Context) {
    if (System.currentTimeMillis() >= shownRefreshAt) refresh(context)
  }

  fun start(context: Context, configJson: String) {
    parseConfig(configJson) // reject a bad config before replacing the stored one
    prefs(context).edit().putString(KEY_CONFIG, configJson).apply()
    refresh(context)
  }

  fun stop(context: Context) {
    prefs(context).edit().remove(KEY_CONFIG).remove(KEY_PENDING_ALERT).apply()
    stopOngoing(context)
    alarmManager(context).cancel(alertIntent(context, null))
    PrayerMorningAlarm.stop(context)
    PrayerCumaSilence.restore(context)
  }

  /** Whether the ongoing notification is on */
  fun isActive(context: Context) = loadConfig(context)?.ongoing == true

  /** Rebuilds the ongoing notification and schedules the next alert, e.g. after a reboot or a clock change. */
  fun refresh(context: Context) {
    val config = loadConfig(context) ?: run {
      stopOngoing(context)
      alarmManager(context).cancel(alertIntent(context, null))
      prefs(context).edit().remove(KEY_PENDING_ALERT).apply()
      PrayerMorningAlarm.schedule(context, null)
      PrayerCumaSilence.restore(context)
      return
    }
    PrayerCumaSilence.apply(context, config)
    val notification = if (config.ongoing) currentNotification(context, config) else null
    if (notification == null) {
      // Turned off, or no times stored for today (the year's data ran out); JS sends new ones when the app opens
      stopOngoing(context)
    } else {
      notificationManager(context).notify(NOTIFICATION_ID, notification)
      if (!PrayerForegroundService.isRunning) startService(context)
    }
    removeUnusedAlertChannels(context, config)
    // An inexact alarm that is overdue would be replaced below before it arrives: show its alert now
    val now = System.currentTimeMillis()
    val pendingAt = prefs(context).getLong(KEY_PENDING_ALERT, 0L)
    if (pendingAt <= now && now - pendingAt < ALERT_MAX_DELAY_MS) showAlerts(context, config, pendingAt, now)
    scheduleNextAlert(context, config, now)
    PrayerMorningAlarm.schedule(context, config)
  }

  /** The ongoing notification for this moment (scheduling its next rebuild), or null when there is nothing to show. */
  fun currentNotification(context: Context): Notification? =
    loadConfig(context)?.takeIf { it.ongoing }?.let { currentNotification(context, it) }

  /** A bare notification that only satisfies startForeground() when the service has nothing to show and stops right after. */
  fun placeholderNotification(context: Context): Notification {
    ensureOngoingChannel(context)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL_ID) else Notification.Builder(context)
    return builder
      .setSmallIcon(R.drawable.ic_stat_prayer)
      .setContentTitle(context.getString(R.string.prayer_notification_channel))
      .setOngoing(true)
      .build()
  }

  private fun currentNotification(context: Context, config: Config): Notification? {
    val now = System.currentTimeMillis()
    val state = computeState(config, now) ?: return null
    ensureOngoingChannel(context)
    scheduleRefresh(context, state.refreshAt)
    shownRefreshAt = state.refreshAt
    return buildNotification(context, config, state, now)
  }

  private fun stopOngoing(context: Context) {
    context.stopService(Intent(context, PrayerForegroundService::class.java))
    notificationManager(context).cancel(NOTIFICATION_ID)
    alarmManager(context).cancel(refreshIntent(context))
  }

  internal fun loadConfig(context: Context): Config? {
    val json = prefs(context).getString(KEY_CONFIG, null) ?: return null
    return try {
      parseConfig(json)
    } catch (e: Exception) {
      prefs(context).edit().remove(KEY_CONFIG).apply()
      null
    }
  }

  /**
   * The foreground service only holds the notification: launchers (Samsung's among them) list
   * foreground service notifications above all others, and Android keeps it from being cleared.
   * Starting it can be refused while the app is in the background (Android 12+); the notification
   * is then shown on its own and the service starts the next time the app is opened.
   */
  private fun startService(context: Context) {
    val intent = Intent(context, PrayerForegroundService::class.java)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
    } catch (e: Exception) {
      Log.w("PrayerNotifier", "Couldn't start the foreground service", e)
    }
  }

  /** Brings the notification back a minute after the user swipes it away; it is only turned off from the app. */
  fun onDismissed(context: Context) {
    if (!isActive(context)) return
    scheduleRefresh(context, System.currentTimeMillis() + RESHOW_DELAY_MS)
  }

  fun canScheduleExactAlarms(context: Context) =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager(context).canScheduleExactAlarms()

  /** Android 14+ lets the user take away full-screen notifications (alerts over the lock screen, the morning alarm). */
  fun canUseFullScreenIntent(context: Context) =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE || notificationManager(context).canUseFullScreenIntent()

  internal fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  internal fun notificationManager(context: Context) = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  internal fun alarmManager(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

  internal fun parseConfig(json: String): Config {
    val obj = JSONObject(json)
    val labels = obj.getJSONArray("labels").let { arr -> List(arr.length()) { arr.getString(it) } }
    require(labels.size == PRAYER_COUNT) { "Expected $PRAYER_COUNT labels" }
    val daysArr = obj.getJSONArray("days")
    val days = HashMap<String, Day>(daysArr.length())
    for (i in 0 until daysArr.length()) {
      val d = daysArr.getJSONObject(i)
      val times = d.getJSONArray("times").let { arr -> List(arr.length()) { arr.getString(it) } }
      require(times.size == PRAYER_COUNT) { "Expected $PRAYER_COUNT times" }
      val day = Day(d.getString("date"), times, d.optString("info"), d.optBoolean("ramadan"), d.optBoolean("fasting"))
      days[day.date] = day
    }
    val alerts = obj.optJSONArray("alerts")
    val texts = obj.optJSONObject("texts") ?: JSONObject()
    val kazaLabels = texts.optJSONArray("kazaLabels")?.let { arr -> List(arr.length()) { arr.getString(it) } }
    val cuma = obj.optJSONObject("cuma")
    val kaza = obj.optJSONObject("kaza")
    val fasting = obj.optJSONObject("fasting")
    val kerahat = obj.optJSONObject("kerahat")
    val alarm = obj.optJSONObject("morningAlarm")?.takeIf { it.optBoolean("enabled") }
    val remindersArr = obj.optJSONArray("reminders")
    val reminders = List(remindersArr?.length() ?: 0) {
      val r = remindersArr!!.getJSONObject(it)
      Reminder(r.getLong("at"), r.getString("title"), r.optString("text"))
    }
    return Config(
      location = obj.getString("location"),
      labels = labels,
      untilFormat = obj.getString("untilFormat"),
      ongoing = obj.optBoolean("ongoing", true),
      ongoingStyle = OngoingStyle.parse(obj.optString("ongoingStyle"), obj.optBoolean("collapsedTimes")),
      untilShort = obj.optJSONArray("untilShort")?.let { arr -> List(arr.length()) { arr.getString(it) } }.orEmpty(),
      fastingUntil = obj.optJSONObject("fastingUntil")?.let {
        FastingUntil(it.optString("sahur"), it.optString("iftar"), it.optString("sahurShort"), it.optString("iftarShort"))
      },
      alertAt = BooleanArray(PRAYER_COUNT) { alerts?.optJSONObject(it)?.optBoolean("atTime") ?: false },
      alertBefore = IntArray(PRAYER_COUNT) { alerts?.optJSONObject(it)?.optInt("before") ?: 0 },
      alertSound = List(PRAYER_COUNT) { alerts?.optJSONObject(it)?.optString("sound").orEmpty().ifEmpty { "default" } },
      cumaBefore = if (cuma?.optBoolean("enabled") == true) cuma.optInt("before") else 0,
      cumaSilence = cuma?.optInt("silence")?.coerceIn(0, 180) ?: 0,
      kaza = kaza?.optBoolean("enabled") == true,
      fastingRamadan = fasting?.optBoolean("ramadan") ?: false,
      fastingMode = fasting?.optBoolean("mode") ?: false,
      sahurBefore = fasting?.optInt("sahurBefore") ?: 0,
      iftar = fasting?.optBoolean("iftar") ?: false,
      kerahatAfterSunrise = kerahat?.optInt("afterSunrise") ?: 0,
      kerahatBeforeOgle = kerahat?.optInt("beforeOgle") ?: 0,
      kerahatBeforeAksam = kerahat?.optInt("beforeAksam") ?: 0,
      texts = Texts(
        alertAt = texts.optString("alertAt", "%1"),
        alertBefore = texts.optString("alertBefore", "%1 (%2)"),
        cuma = texts.optString("cuma", "%2"),
        kaza = texts.optString("kaza", "%1"),
        sahur = texts.optString("sahur", "%2"),
        iftar = texts.optString("iftar", "%1"),
        prayed = texts.optString("prayed", "OK"),
        notPrayed = texts.optString("notPrayed", "No"),
        madeUp = texts.optString("madeUp", "OK"),
        fasted = texts.optString("fasted"),
        notFasted = texts.optString("notFasted"),
        kerahat = texts.optString("kerahat"),
        kazaLabels = if (kazaLabels?.size == PRAYER_COUNT) kazaLabels else labels,
        alarmTitle = texts.optString("alarmTitle", labels[IMSAK]),
        snooze = texts.optString("snooze", "+%2"),
        dismiss = texts.optString("dismiss", "OK"),
      ),
      days = days,
      reminders = reminders,
      fullScreen = obj.optBoolean("fullScreen"),
      morningAlarm = alarm?.let {
        MorningAlarm(
          beforeSunrise = it.optString("anchor") == "gunes",
          minutes = it.optInt("offset").coerceIn(0, 180),
          sound = it.optString("sound").ifEmpty { "alarm" },
          vibrate = it.optBoolean("vibrate", true),
          snooze = it.optInt("snooze", 10).coerceIn(1, 60),
        )
      },
    )
  }

  internal fun dateKey(cal: Calendar) =
    String.format(Locale.ROOT, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH))

  internal fun startOfDay(millis: Long, offsetDays: Int = 0) = Calendar.getInstance().apply {
    timeInMillis = millis
    set(Calendar.HOUR_OF_DAY, 0)
    set(Calendar.MINUTE, 0)
    set(Calendar.SECOND, 0)
    set(Calendar.MILLISECOND, 0)
    add(Calendar.DAY_OF_MONTH, offsetDays)
  }

  /** Epoch millis of "HH:mm" on the day of `dayStart` (local midnight). */
  internal fun timeOn(dayStart: Calendar, hhmm: String): Long {
    val (h, m) = hhmm.split(":").map { it.trim().toInt() }
    return (dayStart.clone() as Calendar).apply {
      set(Calendar.HOUR_OF_DAY, h)
      set(Calendar.MINUTE, m)
    }.timeInMillis
  }

  /** Kerahat windows of a day: after güneş, before öğle (istiva) and before akşam. */
  private fun kerahatWindows(config: Config, dayStart: Calendar, day: Day): List<LongRange> {
    if (config.texts.kerahat.isEmpty()) return emptyList()
    val gunes = timeOn(dayStart, day.times[GUNES])
    val ogle = timeOn(dayStart, day.times[OGLE])
    val aksam = timeOn(dayStart, day.times[AKSAM])
    return listOf(
      gunes until gunes + config.kerahatAfterSunrise * 60_000L,
      ogle - config.kerahatBeforeOgle * 60_000L until ogle,
      aksam - config.kerahatBeforeAksam * 60_000L until aksam,
    ).filter { !it.isEmpty() }
  }

  internal fun computeState(config: Config, now: Long): State? {
    val todayStart = startOfDay(now)
    val tomorrowStart = startOfDay(now, 1)
    val today = config.days[dateKey(todayStart)] ?: return null
    val todayTimes = today.times.map { timeOn(todayStart, it) }

    val nextToday = todayTimes.indexOfFirst { it > now }
    val (nextIndex, nextAt) = if (nextToday >= 0) {
      nextToday to todayTimes[nextToday]
    } else {
      // After yatsı: count down to tomorrow's imsak
      val tomorrow = config.days[dateKey(tomorrowStart)] ?: return null
      0 to timeOn(tomorrowStart, tomorrow.times[0])
    }
    // Before imsak it is still the previous night's yatsı
    val currentIndex = if (nextToday == 0) PRAYER_COUNT - 1 else (if (nextToday < 0) PRAYER_COUNT else nextToday) - 1
    val currentDate = if (nextToday == 0) dateKey(startOfDay(now, -1)) else today.date

    val kerahat = kerahatWindows(config, todayStart, today)
    val inKerahat = kerahat.any { now in it }
    val boundaries = kerahat.flatMap { listOf(it.first, it.last + 1) }.filter { it > now }
    val refreshAt = (boundaries + nextAt + tomorrowStart.timeInMillis).min()
    return State(today, currentDate, currentIndex, nextIndex, nextAt, inKerahat, refreshAt)
  }

  /**
   * On a fasting day the countdown to imsak is the time left for sahur and the one to akşam the time to iftar:
   * their title (`short`: the short label), or null when the countdown runs to another prayer or the day isn't one.
   * The day is the one the countdown runs to, so after yatsı tomorrow's imsak decides.
   */
  internal fun fastingUntil(config: Config, state: State, short: Boolean): String? {
    val labels = config.fastingUntil ?: return null
    if (config.days[dateKey(startOfDay(state.nextAt))]?.fasting != true) return null
    val label = when (state.nextIndex) {
      IMSAK -> if (short) labels.sahurShort else labels.sahur
      AKSAM -> if (short) labels.iftarShort else labels.iftar
      else -> null
    }
    return label?.takeIf { it.isNotBlank() }
  }

  /** The countdown's title: "Akşam vaktine kalan", or "İftara kalan" on a fasting day */
  internal fun untilTitle(config: Config, state: State) =
    fastingUntil(config, state, false) ?: config.untilFormat.replace("%s", config.labels[state.nextIndex])

  // --- Kaza tracking ---

  private fun prayerKey(date: String, index: Int) = "$date:$index"

  private fun marks(context: Context, key: String) = prefs(context).getStringSet(key, emptySet())!!

  internal fun isAnswered(context: Context, date: String, index: Int) = marks(context, KEY_ANSWERED).contains(prayerKey(date, index))

  private fun isMissed(context: Context, date: String, index: Int) = marks(context, KEY_MISSED).contains(prayerKey(date, index))

  private fun answer(context: Context, date: String, index: Int, prayed: Boolean) {
    val oldest = dateKey(startOfDay(System.currentTimeMillis(), -ANSWERED_KEEP_DAYS))
    val answered = marks(context, KEY_ANSWERED).filter { it.substringBefore(':') >= oldest }.toMutableSet()
    answered.add(prayerKey(date, index))
    val missed = marks(context, KEY_MISSED).toMutableSet()
    if (prayed) missed.remove(prayerKey(date, index)) else missed.add(prayerKey(date, index))
    prefs(context).edit().putStringSet(KEY_ANSWERED, answered).putStringSet(KEY_MISSED, missed).apply()
  }

  /** The kaza list: prayers answered "Kılmadım" and not made up, as "yyyy-MM-dd:index" */
  fun missedPrayers(context: Context): List<String> = marks(context, KEY_MISSED).sorted()

  /** Prayers of the last week answered either way, as "yyyy-MM-dd:index" */
  fun answeredPrayers(context: Context): List<String> = marks(context, KEY_ANSWERED).sorted()

  /** Marked as prayed inside the app: the same as "Kıldım" on the prayer's notification, which goes away */
  fun markPrayed(context: Context, date: String, index: Int) {
    if (index !in 0 until PRAYER_COUNT) return
    answer(context, date, index, prayed = true)
    closeAlert(context, ALERT_NOTIFICATION_ID + index)
    refresh(context)
  }

  fun makeUp(context: Context, date: String, index: Int) {
    val missed = marks(context, KEY_MISSED).toMutableSet()
    missed.remove(prayerKey(date, index))
    prefs(context).edit().putStringSet(KEY_MISSED, missed).apply()
  }

  /**
   * The "Kıldım" / "Kılmadım" buttons and the kaza reminder's "Kaza kıldım": records the answer,
   * closes the notification it was on and updates the ongoing one.
   */
  fun onAnswer(context: Context, intent: Intent) {
    val date = intent.getStringExtra(EXTRA_DATE) ?: return
    val index = intent.getIntExtra(EXTRA_INDEX, -1)
    if (index !in 0 until PRAYER_COUNT) return
    when (intent.action) {
      ACTION_PRAYED -> answer(context, date, index, prayed = true)
      ACTION_MISSED -> answer(context, date, index, prayed = false)
      ACTION_MADE_UP -> makeUp(context, date, index)
    }
    val notificationId = intent.getIntExtra(EXTRA_NOTIFICATION, 0)
    if (notificationId != 0 && notificationId != NOTIFICATION_ID) closeAlert(context, notificationId)
    refresh(context)
  }

  /** Removes an alert and closes its full-screen PrayerAlertActivity if that is open. */
  internal fun closeAlert(context: Context, notificationId: Int) {
    notificationManager(context).cancel(notificationId)
    context.sendBroadcast(Intent(ACTION_ALERT_CLOSED).setPackage(context.packageName).putExtra(EXTRA_NOTIFICATION, notificationId))
  }

  // --- Fasting question ---

  private fun fastAnswers(context: Context) = marks(context, KEY_FAST_ANSWERS)

  private fun isFastAnswered(context: Context, date: String) = fastAnswers(context).any { it.substringBefore(':') == date }

  /** Answers to the fasting question the app hasn't taken into its fasting log yet, as "yyyy-MM-dd:1" (fasted) or ":0" */
  fun pendingFastAnswers(context: Context): List<String> = fastAnswers(context).sorted()

  /** Forgets answers the app has taken */
  fun clearFastAnswers(context: Context, entries: List<String>) {
    prefs(context).edit().putStringSet(KEY_FAST_ANSWERS, fastAnswers(context) - entries.toSet()).apply()
  }

  /** "Tuttum" / "Tutmadım" on the iftar alert: records the answer (one per day) and closes the alert */
  fun onFastAnswer(context: Context, intent: Intent) {
    val date = intent.getStringExtra(EXTRA_DATE) ?: return
    val answers = fastAnswers(context).filter { it.substringBefore(':') != date }.toMutableSet()
    answers.add("$date:${if (intent.action == ACTION_FASTED) 1 else 0}")
    prefs(context).edit().putStringSet(KEY_FAST_ANSWERS, answers).apply()
    val notificationId = intent.getIntExtra(EXTRA_NOTIFICATION, 0)
    if (notificationId != 0) closeAlert(context, notificationId)
  }

  /** The intent of a "Kıldım" / "Kılmadım" / "Kaza kıldım" answer, for onAnswer: sent by the notification buttons and PrayerAlertActivity alike. */
  internal fun answerIntent(context: Context, action: String, date: String, index: Int, notificationId: Int): Intent =
    Intent(context, PrayerAlarmReceiver::class.java)
      .setAction(action)
      .putExtra(EXTRA_DATE, date)
      .putExtra(EXTRA_INDEX, index)
      .putExtra(EXTRA_NOTIFICATION, notificationId)

  private fun answerAction(context: Context, action: String, title: String, date: String, index: Int, notificationId: Int): Notification.Action {
    val intent = answerIntent(context, action, date, index, notificationId)
    // A distinct request code per notification and button, or the PendingIntents would share their extras
    val requestCode = 1000 + notificationId * 8 + listOf(ACTION_PRAYED, ACTION_MISSED, ACTION_MADE_UP, ACTION_FASTED, ACTION_NOT_FASTED).indexOf(action)
    val pending = PendingIntent.getBroadcast(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    @Suppress("DEPRECATION")
    return Notification.Action.Builder(null, title, pending).build()
  }

  /** "Kıldım" and "Kılmadım" on a prayer's notification, unless it was already answered */
  private fun addQuestion(context: Context, builder: Notification.Builder, config: Config, date: String, index: Int, notificationId: Int) {
    if (!tracksKaza(config, index) || isAnswered(context, date, index)) return
    builder.addAction(answerAction(context, ACTION_PRAYED, config.texts.prayed, date, index, notificationId))
    builder.addAction(answerAction(context, ACTION_MISSED, config.texts.notPrayed, date, index, notificationId))
  }

  /** Güneş isn't a prayer, so it is never asked about */
  internal fun tracksKaza(config: Config, index: Int) = config.kaza && index != GUNES

  // --- Ongoing notification ---

  private fun ensureOngoingChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = notificationManager(context)
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    // Default importance keeps it with the regular notifications at the top of the shade (low
    // importance would move it to the silent section); sound and vibration are off
    val channel = NotificationChannel(CHANNEL_ID, context.getString(R.string.prayer_notification_channel), NotificationManager.IMPORTANCE_DEFAULT).apply {
      setSound(null, null)
      enableVibration(false)
      enableLights(false)
      setShowBadge(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  /** "İkindiye", the countdown, the kerahat note and the location (the one-line layout has no location) */
  private fun bindHeader(context: Context, views: RemoteViews, config: Config, state: State, now: Long) {
    val label = fastingUntil(config, state, true) ?: config.untilShort.getOrNull(state.nextIndex) ?: untilTitle(config, state)
    views.setTextViewText(R.id.prayer_next_label, label)
    views.setChronometer(R.id.prayer_countdown, SystemClock.elapsedRealtime() + (state.nextAt - now), null, true)
    views.setChronometerCountDown(R.id.prayer_countdown, true)
    if (config.ongoingStyle == OngoingStyle.GOLD) views.setTextColor(R.id.prayer_countdown, context.getColor(R.color.notification_gilding))
    views.setTextViewText(R.id.prayer_kerahat, config.texts.kerahat)
    views.setViewVisibility(R.id.prayer_kerahat, if (state.inKerahat) View.VISIBLE else View.GONE)
    if (config.ongoingStyle != OngoingStyle.LINE) views.setTextViewText(R.id.prayer_location, config.location)
  }

  /**
   * Today's times, the ones already past faded. The one the countdown runs to is in the countdown's colour, or
   * in the classic style in a gilded frame and in the gold style on solid gilding (expanded only: the collapsed
   * row has no room for them). After yatsı the countdown runs to tomorrow's imsak and nothing is faded; before
   * imsak nothing has passed.
   */
  private fun bindTimes(context: Context, views: RemoteViews, config: Config, state: State, expanded: Boolean) {
    val pastBefore = if (state.nextIndex == 0) 0 else state.currentIndex
    val text = context.getColor(R.color.notification_text)
    val secondary = context.getColor(R.color.notification_text_secondary)
    val hint = context.getColor(R.color.notification_text_hint)
    val style = if (expanded) config.ongoingStyle else OngoingStyle.SIMPLE
    val (nextTime, nextLabel, nextBackground) = when (style) {
      OngoingStyle.CLASSIC -> Triple(text, secondary, R.drawable.prayer_cell_current)
      OngoingStyle.GOLD -> context.getColor(R.color.notification_on_gilding).let { Triple(it, it, R.drawable.prayer_cell_filled) }
      else -> context.getColor(R.color.notification_countdown).let { Triple(it, it, 0) }
    }
    for (i in 0 until PRAYER_COUNT) {
      val isNext = i == state.nextIndex
      val past = i < pastBefore
      views.setTextViewText(TIME_IDS[i], state.day.times[i])
      views.setTextColor(TIME_IDS[i], if (isNext) nextTime else if (past) hint else text)
      if (expanded) {
        views.setTextViewText(LABEL_IDS[i], config.labels[i])
        views.setTextColor(LABEL_IDS[i], if (isNext) nextLabel else if (past) hint else secondary)
        views.setInt(CELL_IDS[i], "setBackgroundResource", if (isNext) nextBackground else 0)
      }
    }
    if (expanded) views.setViewVisibility(R.id.prayer_rule, if (style == OngoingStyle.CLASSIC) View.VISIBLE else View.GONE)
  }

  private fun buildNotification(context: Context, config: Config, state: State, now: Long): Notification {
    val style = config.ongoingStyle
    val collapsed = if (style == OngoingStyle.LINE) {
      RemoteViews(context.packageName, R.layout.prayer_notification_simple).also { bindHeader(context, it, config, state, now) }
    } else {
      RemoteViews(context.packageName, R.layout.prayer_notification).also {
        bindHeader(context, it, config, state, now)
        if (style == OngoingStyle.SIMPLE_TIMES) bindTimes(context, it, config, state, false)
        it.setViewVisibility(R.id.prayer_times_row, if (style == OngoingStyle.SIMPLE_TIMES) View.VISIBLE else View.GONE)
      }
    }
    // The one-line style has no expanded view
    val expanded = if (style == OngoingStyle.LINE) null else RemoteViews(context.packageName, R.layout.prayer_notification_big).also {
      bindHeader(context, it, config, state, now)
      bindTimes(context, it, config, state, true)
      it.setTextViewText(R.id.prayer_date, state.day.info)
    }

    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL_ID) else Notification.Builder(context).setPriority(Notification.PRIORITY_DEFAULT)
    builder
      .setSmallIcon(R.drawable.ic_stat_prayer)
      .setColor(context.getColor(R.color.notification_accent))
      .setContentTitle(untilTitle(config, state))
      .setContentText(config.location)
      .setStyle(Notification.DecoratedCustomViewStyle())
      .setCustomContentView(collapsed)
      .setCustomBigContentView(expanded)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      // Not shown, but the shade sorts ongoing notifications by it, newest first: the next prayer
      // time (in the future) keeps it above ones that are reposted every few minutes
      .setWhen(state.nextAt)
      .setCategory(Notification.CATEGORY_STATUS)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentIntent(launchIntent(context))
      .setDeleteIntent(dismissIntent(context))
    addQuestion(context, builder, config, state.currentDate, state.currentIndex, NOTIFICATION_ID)
    return builder.build()
  }

  // --- Alerts ---

  /** Every alert of the day starting at `dayStart`, unordered. */
  private fun alertsOf(context: Context, config: Config, dayStart: Calendar, day: Day): List<Alert> {
    val result = mutableListOf<Alert>()
    val times = day.times.map { timeOn(dayStart, it) }
    for (i in 0 until PRAYER_COUNT) {
      if (config.alertAt[i]) result.add(Alert(times[i], AlertKind.PRAYER, i, 0, day.times[i], day.date))
      if (config.alertBefore[i] > 0) {
        result.add(Alert(times[i] - config.alertBefore[i] * 60_000L, AlertKind.PRAYER, i, config.alertBefore[i], day.times[i], day.date))
      }
      // At each prayer time, remind of the same prayer of the day before if it was answered "Kılmadım"
      if (tracksKaza(config, i)) {
        val yesterday = dateKey(startOfDay(dayStart.timeInMillis, -1))
        if (isMissed(context, yesterday, i)) result.add(Alert(times[i], AlertKind.KAZA_CHECK, i, 0, day.times[i], yesterday))
      }
    }
    if (config.cumaBefore > 0 && dayStart.get(Calendar.DAY_OF_WEEK) == Calendar.FRIDAY) {
      result.add(Alert(times[OGLE] - config.cumaBefore * 60_000L, AlertKind.CUMA, OGLE, config.cumaBefore, day.times[OGLE], day.date))
    }
    if (config.cumaSilence > 0 && dayStart.get(Calendar.DAY_OF_WEEK) == Calendar.FRIDAY) {
      for (at in listOf(times[OGLE], times[OGLE] + config.cumaSilence * 60_000L)) {
        result.add(Alert(at, AlertKind.CUMA_SILENCE, OGLE, 0, day.times[OGLE], day.date))
      }
    }
    if ((day.ramadan && config.fastingRamadan) || config.fastingMode) {
      if (config.sahurBefore > 0) {
        result.add(Alert(times[IMSAK] - config.sahurBefore * 60_000L, AlertKind.SAHUR, IMSAK, config.sahurBefore, day.times[IMSAK], day.date))
      }
      if (config.iftar) result.add(Alert(times[AKSAM], AlertKind.IFTAR, AKSAM, 0, day.times[AKSAM], day.date))
    }
    return result
  }

  private fun reminderAlert(reminder: Reminder) =
    Alert(reminder.at, AlertKind.SPECIAL, 0, 0, "", "", reminder.title, reminder.text)

  /** The first alert due after `from`: prayer alerts of today and the next two days, or a kandil / blessed-day reminder. */
  private fun nextAlert(context: Context, config: Config, from: Long): Alert? {
    var prayerAlert: Alert? = null
    for (offset in 0..2) {
      val dayStart = startOfDay(from, offset)
      val day = config.days[dateKey(dayStart)] ?: continue
      prayerAlert = alertsOf(context, config, dayStart, day).filter { it.at > from }.minByOrNull { it.at }
      if (prayerAlert != null) break
    }
    val reminder = config.reminders.filter { it.at > from }.minByOrNull { it.at }?.let { reminderAlert(it) }
    return listOfNotNull(prayerAlert, reminder).minByOrNull { it.at }
  }

  /** One alarm at a time: the next alert, which schedules the one after it when it fires. */
  private fun scheduleNextAlert(context: Context, config: Config, from: Long) {
    val manager = alarmManager(context)
    val alert = nextAlert(context, config, from) ?: run {
      manager.cancel(alertIntent(context, null))
      prefs(context).edit().remove(KEY_PENDING_ALERT).apply()
      return
    }
    prefs(context).edit().putLong(KEY_PENDING_ALERT, alert.at).apply()
    val pending = alertIntent(context, alert)
    // Alerts have to sound on time even while the phone sleeps, unlike the ongoing notification's refresh
    if (canScheduleExactAlarms(context)) {
      manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alert.at, pending)
    } else {
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alert.at, pending)
    }
  }

  /** Shows the alerts due at the time the alarm was set for (several can share it) and schedules the next one. */
  fun onAlert(context: Context, intent: Intent) {
    val config = loadConfig(context) ?: return
    val at = intent.getLongExtra(EXTRA_AT, 0L)
    val now = System.currentTimeMillis()
    // Before the alerts, so the öğle alert on Friday comes silenced; and even when late, so the sound always comes back
    PrayerCumaSilence.apply(context, config, now)
    // A later pending alarm means a refresh has already shown this one
    if (now - at < ALERT_MAX_DELAY_MS && at >= prefs(context).getLong(KEY_PENDING_ALERT, at)) {
      showAlerts(context, config, at, maxOf(now, at))
    }
    scheduleNextAlert(context, config, maxOf(now, at))
  }

  /** Shows the alerts of every alert time from `first` through `until`. */
  private fun showAlerts(context: Context, config: Config, first: Long, until: Long) {
    var at = first
    while (at <= until) {
      for (offset in -1..0) {
        val dayStart = startOfDay(at, offset)
        val day = config.days[dateKey(dayStart)] ?: continue
        // alertsOf leaves out kaza reminders for prayers made up since the alarm was set
        val due = alertsOf(context, config, dayStart, day).filter { it.at == at }
        // On Fridays the Cuma reminder replaces an öğle reminder set to the same time
        val cuma = due.any { it.kind == AlertKind.CUMA }
        due.filterNot { it.kind == AlertKind.CUMA_SILENCE || (cuma && it.kind == AlertKind.PRAYER && it.index == OGLE && it.minutesBefore > 0) }
          .forEach { showAlert(context, config, it) }
      }
      config.reminders.filter { it.at == at }.forEach { showAlert(context, config, reminderAlert(it)) }
      at = nextAlert(context, config, at)?.at ?: break
    }
  }

  private fun showAlert(context: Context, config: Config, alert: Alert) {
    if (alert.kind == AlertKind.SPECIAL) {
      showSpecialAlert(context, alert)
      return
    }
    val texts = config.texts
    val label = config.labels[alert.index]
    fun format(template: String, name: String = label) = template.replace("%1", name).replace("%2", alert.minutesBefore.toString())
    val (title, notificationId) = when (alert.kind) {
      AlertKind.PRAYER -> (if (alert.minutesBefore > 0) format(texts.alertBefore) else format(texts.alertAt)) to ALERT_NOTIFICATION_ID + alert.index
      AlertKind.CUMA -> format(texts.cuma) to OTHER_NOTIFICATION_ID
      AlertKind.CUMA_SILENCE -> return // never shown, see onAlert
      AlertKind.SAHUR -> format(texts.sahur) to OTHER_NOTIFICATION_ID + 1
      AlertKind.IFTAR -> format(texts.iftar) to OTHER_NOTIFICATION_ID + 2
      AlertKind.KAZA_CHECK -> format(texts.kaza, texts.kazaLabels[alert.index]) to KAZA_NOTIFICATION_ID + alert.index
      AlertKind.SPECIAL -> alert.title to SPECIAL_NOTIFICATION_ID // shown by showSpecialAlert, never here
    }
    // Cuma, sahur and iftar sound like öğle, imsak and akşam
    val sound = config.alertSound[alert.index]
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, ensureAlertChannel(context, sound))
    } else {
      Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH).also { legacySound(context, it, sound) }
    }
    builder
      .setSmallIcon(R.drawable.ic_stat_prayer)
      .setColor(context.getColor(R.color.notification_alert))
      .setContentTitle(title)
      // "İstanbul · 12:34": where and when the prayer time is
      .setContentText(listOf(config.location, alert.time).filter { it.isNotBlank() }.joinToString(" · "))
      .setWhen(alert.at)
      .setShowWhen(true)
      .setCategory(Notification.CATEGORY_REMINDER)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .setContentIntent(launchIntent(context))
    val atTime = alert.kind == AlertKind.PRAYER && alert.minutesBefore == 0
    when {
      alert.kind == AlertKind.KAZA_CHECK -> builder.addAction(answerAction(context, ACTION_MADE_UP, texts.madeUp, alert.date, alert.index, notificationId))
      // Did you fast today? Asked once a day, at iftar (configs from before the question have no button texts)
      alert.kind == AlertKind.IFTAR && texts.fasted.isNotEmpty() && !isFastAnswered(context, alert.date) -> {
        builder.addAction(answerAction(context, ACTION_FASTED, texts.fasted, alert.date, alert.index, notificationId))
        builder.addAction(answerAction(context, ACTION_NOT_FASTED, texts.notFasted, alert.date, alert.index, notificationId))
      }
      atTime -> addQuestion(context, builder, config, alert.date, alert.index, notificationId)
    }
    if (atTime && config.fullScreen) {
      val screen = PrayerAlertActivity.intent(
        context,
        title = title,
        time = alert.time,
        location = config.location,
        info = config.days[alert.date]?.info.orEmpty(),
        date = alert.date,
        index = alert.index,
        notificationId = notificationId,
        ask = tracksKaza(config, alert.index) && !isAnswered(context, alert.date, alert.index),
        texts = texts,
      )
      // A distinct request code per alert, or the PendingIntents would share their extras
      val pending = PendingIntent.getActivity(context, 2000 + notificationId, screen, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      builder.setFullScreenIntent(pending, true)
    }
    notificationManager(context).notify(notificationId, builder.build())
  }

  /** A kandil or blessed-day reminder: the default alert sound, whatever the prayers are set to. */
  private fun showSpecialAlert(context: Context, alert: Alert) {
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, ensureAlertChannel(context, "default"))
    } else {
      Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH).also { legacySound(context, it, "default") }
    }
    builder
      .setSmallIcon(R.drawable.ic_stat_prayer)
      .setColor(context.getColor(R.color.notification_alert))
      .setContentTitle(alert.title)
      .setContentText(alert.text)
      .setStyle(Notification.BigTextStyle().bigText(alert.text))
      .setCategory(Notification.CATEGORY_REMINDER)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setAutoCancel(true)
      .setContentIntent(launchIntent(context))
    // One id per reminder, so an early reminder and the one on the day don't replace each other
    val id = SPECIAL_NOTIFICATION_ID + ((alert.title.hashCode() xor alert.at.hashCode()) and 0x3FF)
    notificationManager(context).notify(id, builder.build())
  }

  private fun customSoundUri(context: Context, sound: String): Uri? =
    if (sound in listOf("default", "vibrate", "silent")) null else PrayerSoundProvider.uri(context, sound)

  private fun alertChannelId(sound: String) = ALERT_CHANNEL_PREFIX + sound.replace(Regex("[^A-Za-z0-9_.-]"), "_")

  /** Android fixes a channel's sound when it is created, so each sound gets its own channel; drops the ones no prayer uses any more. */
  private fun removeUnusedAlertChannels(context: Context, config: Config) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    // The default channel also carries the kandil reminders
    val used = config.alertSound.map { alertChannelId(it) }.toSet() + alertChannelId("default")
    val manager = notificationManager(context)
    manager.notificationChannels
      .filter { (it.id.startsWith(ALERT_CHANNEL_PREFIX) || it.id == "prayer_times_alerts") && it.id !in used }
      .forEach { manager.deleteNotificationChannel(it.id) }
  }

  /** The alert channel for `sound`, created on first use */
  private fun ensureAlertChannel(context: Context, sound: String): String {
    val manager = notificationManager(context)
    val id = alertChannelId(sound)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return id
    if (manager.getNotificationChannel(id) != null) return id
    val channel = NotificationChannel(id, context.getString(R.string.prayer_alerts_channel), NotificationManager.IMPORTANCE_HIGH).apply {
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      val attributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()
      when (sound) {
        "default" -> enableVibration(true)
        "vibrate" -> {
          setSound(null, null)
          enableVibration(true)
        }
        "silent" -> {
          setSound(null, null)
          enableVibration(false)
        }
        else -> {
          setSound(customSoundUri(context, sound), attributes)
          enableVibration(true)
        }
      }
    }
    manager.createNotificationChannel(channel)
    return id
  }

  @Suppress("DEPRECATION")
  private fun legacySound(context: Context, builder: Notification.Builder, sound: String) {
    when (sound) {
      "default" -> builder.setDefaults(Notification.DEFAULT_ALL)
      "vibrate" -> builder.setDefaults(Notification.DEFAULT_VIBRATE)
      "silent" -> Unit
      else -> builder.setSound(customSoundUri(context, sound)).setDefaults(Notification.DEFAULT_VIBRATE)
    }
  }

  internal fun launchIntent(context: Context): PendingIntent? =
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

  /** The alert alarm's intent, carrying the time it is due; with `alert` null only to cancel it (extras don't matter for matching). */
  private fun alertIntent(context: Context, alert: Alert?): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(ACTION_ALERT)
    if (alert != null) intent.putExtra(EXTRA_AT, alert.at)
    return PendingIntent.getBroadcast(context, 2, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun refreshIntent(context: Context): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(ACTION_REFRESH)
    return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun dismissIntent(context: Context): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(ACTION_DISMISSED)
    return PendingIntent.getBroadcast(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Rebuilds the ongoing notification at `at`; see scheduleScreenUpdate. */
  private fun scheduleRefresh(context: Context, at: Long) = scheduleScreenUpdate(context, at, refreshIntent(context))

  /**
   * A wakeup alarm allowed in Doze, for the ongoing notification and the widgets. A non-wakeup
   * alarm is held back while the device sleeps and can stay held back long after the screen comes
   * on (app standby, Samsung/Xiaomi battery savers), so the countdown runs past zero and counts up
   * again. It fires only a few times a day (prayer times, kerahat edges, midnight).
   */
  internal fun scheduleScreenUpdate(context: Context, at: Long, pending: PendingIntent) {
    val manager = alarmManager(context)
    if (canScheduleExactAlarms(context)) {
      manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    } else {
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    }
  }
}

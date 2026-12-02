package expo.modules.prayernotification

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import java.util.Calendar

const val ACTION_MORNING_ALARM = "expo.modules.prayernotification.MORNING_ALARM"
const val ACTION_ALARM_SNOOZE = "expo.modules.prayernotification.ALARM_SNOOZE"
const val ACTION_ALARM_DISMISS = "expo.modules.prayernotification.ALARM_DISMISS"
/** Sent (to this app only) when the alarm stops ringing, so PrayerAlarmActivity closes */
internal const val ACTION_ALARM_STOPPED = "expo.modules.prayernotification.ALARM_STOPPED"
internal const val MORNING_ALARM_NOTIFICATION_ID = 37300
private const val MORNING_ALARM_CHANNEL_ID = "prayer_morning_alarm"
/** When a snoozed alarm rings again (epoch millis) */
private const val KEY_SNOOZE_AT = "alarm_snooze_at"
/** The day ("yyyy-MM-dd") whose alarm last rang, so changing the settings afterwards doesn't ring it again that morning */
private const val KEY_LAST_DATE = "alarm_last_date"

/** What the ringing alarm shows: the notification and PrayerAlarmActivity. */
internal class AlarmRing(
  val title: String,
  /** "İmsak 05:30 · Güneş 07:01" */
  val times: String,
  val location: String,
  /** The Hijri date */
  val info: String,
  val snoozeLabel: String,
  val dismissLabel: String,
  val sound: String,
  val vibrate: Boolean,
)

/**
 * The morning alarm for the dawn prayer: a real alarm (AlarmManager.setAlarmClock, shown as the next
 * alarm in the status bar) at a set time after imsak or before güneş, rescheduled every day and whenever
 * PrayerNotifier.refresh runs (start, reboot, clock or time zone change). When it goes off
 * PrayerAlarmService rings and vibrates and shows PrayerAlarmActivity over the lock screen, until it
 * is snoozed, dismissed or has rung for ten minutes.
 */
object PrayerMorningAlarm {
  /** Schedules the next ring: a pending snooze or the next morning's alarm; cancels it when the alarm is off (`config` null or without one). */
  internal fun schedule(context: Context, config: Config?) {
    val manager = PrayerNotifier.alarmManager(context)
    val alarm = config?.morningAlarm
    val prefs = PrayerNotifier.prefs(context)
    if (config == null || alarm == null) {
      manager.cancel(alarmIntent(context, 0L, ""))
      prefs.edit().remove(KEY_SNOOZE_AT).apply()
      return
    }
    val now = System.currentTimeMillis()
    val snoozeAt = prefs.getLong(KEY_SNOOZE_AT, 0L).takeIf { it > now }
    val next = nextRing(config, alarm, now, prefs.getString(KEY_LAST_DATE, null))
    val (at, date) = when {
      snoozeAt != null && (next == null || snoozeAt <= next.first) -> snoozeAt to ""
      next != null -> next
      else -> {
        manager.cancel(alarmIntent(context, 0L, ""))
        return
      }
    }
    val pending = alarmIntent(context, at, date)
    try {
      if (PrayerNotifier.canScheduleExactAlarms(context)) {
        manager.setAlarmClock(AlarmManager.AlarmClockInfo(at, PrayerNotifier.launchIntent(context)), pending)
      } else {
        // Without "Alarms & reminders" it can come a few minutes late, like the alerts
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      }
    } catch (e: SecurityException) {
      Log.w("PrayerMorningAlarm", "Couldn't set an exact alarm", e)
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    }
  }

  /** Turns the alarm off: cancels it, any snooze, and the ringing. */
  internal fun stop(context: Context) {
    PrayerNotifier.alarmManager(context).cancel(alarmIntent(context, 0L, ""))
    PrayerNotifier.prefs(context).edit().remove(KEY_SNOOZE_AT).apply()
    stopRinging(context)
  }

  /** The ring time on the day starting at `dayStart`: imsak + minutes, or güneş - minutes. */
  private fun ringAt(dayStart: Calendar, day: Day, alarm: MorningAlarm) =
    if (alarm.beforeSunrise) {
      PrayerNotifier.timeOn(dayStart, day.times[GUNES]) - alarm.minutes * 60_000L
    } else {
      PrayerNotifier.timeOn(dayStart, day.times[IMSAK]) + alarm.minutes * 60_000L
    }

  /** The first morning's ring after `from`, with its date; skips the morning that already rang. */
  private fun nextRing(config: Config, alarm: MorningAlarm, from: Long, lastDate: String?): Pair<Long, String>? {
    for (offset in 0..2) {
      val dayStart = PrayerNotifier.startOfDay(from, offset)
      val day = config.days[PrayerNotifier.dateKey(dayStart)] ?: continue
      if (day.date == lastDate) continue
      val at = ringAt(dayStart, day, alarm)
      if (at > from) return at to day.date
    }
    return null
  }

  /** The alarm went off (or a snooze ended): rings unless it comes too late, and schedules the next one. */
  fun onAlarm(context: Context, intent: Intent) {
    val config = PrayerNotifier.loadConfig(context)
    val at = intent.getLongExtra(EXTRA_AT, 0L)
    val date = intent.getStringExtra(EXTRA_DATE).orEmpty()
    val edit = PrayerNotifier.prefs(context).edit().remove(KEY_SNOOZE_AT)
    if (date.isNotEmpty()) edit.putString(KEY_LAST_DATE, date)
    edit.apply()
    // Late after the phone was off, it would only wake the user for nothing
    if (config?.morningAlarm != null && System.currentTimeMillis() - at < ALERT_MAX_DELAY_MS) startRinging(context, config)
    schedule(context, config)
  }

  /** "Ertele": stops ringing and rings again in the snooze minutes. */
  fun snooze(context: Context) {
    val config = PrayerNotifier.loadConfig(context)
    val alarm = config?.morningAlarm
    if (alarm != null) {
      PrayerNotifier.prefs(context).edit().putLong(KEY_SNOOZE_AT, System.currentTimeMillis() + alarm.snooze * 60_000L).apply()
    }
    stopRinging(context)
    schedule(context, config)
  }

  /** "Kapat", or ten minutes without an answer: stops ringing until the next morning. */
  fun dismiss(context: Context) {
    PrayerNotifier.prefs(context).edit().remove(KEY_SNOOZE_AT).apply()
    stopRinging(context)
    schedule(context, PrayerNotifier.loadConfig(context))
  }

  private fun startRinging(context: Context, config: Config) {
    val intent = Intent(context, PrayerAlarmService::class.java)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
    } catch (e: Exception) {
      // Alarm clock alarms may start foreground services from the background; if the system refuses
      // anyway, the full-screen notification still comes, without the sound
      Log.w("PrayerMorningAlarm", "Couldn't start the alarm service", e)
      ring(config)?.let { PrayerNotifier.notificationManager(context).notify(MORNING_ALARM_NOTIFICATION_ID, notification(context, it)) }
    }
  }

  private fun stopRinging(context: Context) {
    context.stopService(Intent(context, PrayerAlarmService::class.java))
    PrayerNotifier.notificationManager(context).cancel(MORNING_ALARM_NOTIFICATION_ID)
    context.sendBroadcast(Intent(ACTION_ALARM_STOPPED).setPackage(context.packageName))
  }

  /** What the ringing alarm shows, from the stored config; null when the alarm is off. */
  internal fun ring(context: Context): AlarmRing? = PrayerNotifier.loadConfig(context)?.let { ring(it) }

  private fun ring(config: Config): AlarmRing? {
    val alarm = config.morningAlarm ?: return null
    val day = config.days[PrayerNotifier.dateKey(PrayerNotifier.startOfDay(System.currentTimeMillis()))]
    val texts = config.texts
    val times = day?.let { "${config.labels[IMSAK]} ${it.times[IMSAK]} · ${config.labels[GUNES]} ${it.times[GUNES]}" }.orEmpty()
    return AlarmRing(
      title = texts.alarmTitle,
      times = times,
      location = config.location,
      info = day?.info.orEmpty(),
      snoozeLabel = texts.snooze.replace("%2", alarm.snooze.toString()),
      dismissLabel = texts.dismiss,
      sound = alarm.sound,
      vibrate = alarm.vibrate,
    )
  }

  /** The ringing alarm's notification: an alarm with a full-screen PrayerAlarmActivity and the "Ertele" / "Kapat" buttons. */
  internal fun notification(context: Context, ring: AlarmRing): Notification {
    ensureChannel(context)
    val screen = PendingIntent.getActivity(
      context,
      4,
      PrayerAlarmActivity.intent(context, ring),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, MORNING_ALARM_CHANNEL_ID)
    } else {
      Notification.Builder(context).setPriority(Notification.PRIORITY_MAX)
    }
    builder
      .setSmallIcon(R.drawable.ic_stat_prayer)
      .setColor(context.getColor(R.color.notification_alert))
      .setContentTitle(ring.title)
      .setContentText(listOf(ring.times, ring.location).filter { it.isNotBlank() }.joinToString(" · "))
      .setCategory(Notification.CATEGORY_ALARM)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setFullScreenIntent(screen, true)
      .setContentIntent(screen)
      .addAction(action(context, ACTION_ALARM_SNOOZE, ring.snoozeLabel, 5))
      .addAction(action(context, ACTION_ALARM_DISMISS, ring.dismissLabel, 6))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    return builder.build()
  }

  private fun action(context: Context, action: String, title: String, requestCode: Int): Notification.Action {
    val intent = Intent(context, PrayerAlarmReceiver::class.java).setAction(action)
    val pending = PendingIntent.getBroadcast(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    @Suppress("DEPRECATION")
    return Notification.Action.Builder(null, title, pending).build()
  }

  /** Its own channel, silent: PrayerAlarmService plays the sound (on the alarm stream, looping) and vibrates. */
  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = PrayerNotifier.notificationManager(context)
    if (manager.getNotificationChannel(MORNING_ALARM_CHANNEL_ID) != null) return
    val channel = NotificationChannel(MORNING_ALARM_CHANNEL_ID, context.getString(R.string.prayer_morning_alarm_channel), NotificationManager.IMPORTANCE_HIGH).apply {
      setSound(null, null)
      enableVibration(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  /** The alarm's intent, carrying when it is due and the morning it belongs to ("" for a snooze); extras don't matter for cancelling. */
  private fun alarmIntent(context: Context, at: Long, date: String): PendingIntent {
    val intent = Intent(context, PrayerAlarmReceiver::class.java)
      .setAction(ACTION_MORNING_ALARM)
      .putExtra(EXTRA_AT, at)
      .putExtra(EXTRA_DATE, date)
    return PendingIntent.getBroadcast(context, 3, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }
}

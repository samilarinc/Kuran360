package expo.modules.prayernotification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

private val HANDLED_ACTIONS = setOf(
  ACTION_REFRESH,
  Intent.ACTION_BOOT_COMPLETED,
  Intent.ACTION_MY_PACKAGE_REPLACED,
  Intent.ACTION_TIME_CHANGED,
  Intent.ACTION_TIMEZONE_CHANGED,
  "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
)

/**
 * Rebuilds the ongoing prayer times notification at each prayer time, after a reboot or update, and
 * when the clock or time zone changes; schedules it back when the user swipes it away; shows alerts
 * and handles their "Kıldım" / "Kılmadım" / "Kaza kıldım" buttons; rings the morning alarm and handles
 * its "Ertele" / "Kapat" buttons; rebuilds the home screen widgets too and moves their verse on when it
 * is tapped, and turns or tears off the calendar leaf; changes
 * a widget slot's variables.
 */
class PrayerAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      ACTION_DISMISSED -> PrayerNotifier.onDismissed(context)
      ACTION_ALERT -> PrayerNotifier.onAlert(context, intent)
      ACTION_PRAYED, ACTION_MISSED, ACTION_MADE_UP -> PrayerNotifier.onAnswer(context, intent)
      ACTION_FASTED, ACTION_NOT_FASTED -> PrayerNotifier.onFastAnswer(context, intent)
      ACTION_MORNING_ALARM -> PrayerMorningAlarm.onAlarm(context, intent)
      ACTION_ALARM_SNOOZE -> PrayerMorningAlarm.snooze(context)
      ACTION_ALARM_DISMISS -> PrayerMorningAlarm.dismiss(context)
      ACTION_WIDGET_REFRESH -> PrayerWidgets.updateAll(context)
      ACTION_WIDGET_NEXT_VERSE -> PrayerWidgets.nextVerse(context)
      ACTION_SLOT_TAP -> WidgetSlots.onTap(context, intent, goAsync())
      ACTION_SLOT_REFRESH -> WidgetSlots.updateSoon(context)
      ACTION_LEAF_TURN, ACTION_LEAF_TEAR, ACTION_LEAF_PUT_BACK -> CalendarLeaf.onTap(context, intent.action!!, goAsync())
      in HANDLED_ACTIONS -> {
        PrayerNotifier.refresh(context)
        PrayerWidgets.updateAll(context)
      }
    }
    WidgetSlots.holdWhileDrawing { goAsync() }
  }
}

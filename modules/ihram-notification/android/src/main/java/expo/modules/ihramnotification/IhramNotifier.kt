package expo.modules.ihramnotification

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build

private const val CHANNEL_ID = "ihram"
private const val NOTIFICATION_ID = 7303
private const val REQUEST_OPEN = 7303
private const val REQUEST_DUAS = 7304
private const val REQUEST_PROHIBITIONS = 7305
private const val REQUEST_DISMISSED = 7306
private const val INK_GREEN = 0xFF1E4A38.toInt()

private const val PREFS = "ihram_notification"
/** Stored exactly while in ihram: without a title there is nothing to show. */
private const val KEY_TITLE = "title"
private const val KEY_TEXT = "text"
private const val KEY_BIG_TEXT = "bigText"
private const val KEY_CHANNEL = "channel"
private const val KEY_DUAS = "duasLabel"
private const val KEY_PROHIBITIONS = "prohibitionsLabel"
/** Laps are being counted, and the counter's own notification stands in for this one. */
private const val KEY_PAUSED = "paused"

/**
 * The ongoing notification while in ihram, kept in preferences so that it can come back without JS.
 * Synchronized: the receiver runs on the main thread, the module's calls on the JS thread, and a swipe must not
 * bring back what was hidden in the meantime. Each change is stored (commit) before the notification follows it.
 */
internal object IhramNotifier {
  @Synchronized
  fun show(context: Context, content: IhramContent) {
    prefs(context).edit()
      .putString(KEY_TITLE, content.title)
      .putString(KEY_TEXT, content.text)
      .putString(KEY_BIG_TEXT, content.bigText)
      .putString(KEY_CHANNEL, content.channel)
      .putString(KEY_DUAS, content.duasLabel)
      .putString(KEY_PROHIBITIONS, content.prohibitionsLabel)
      .remove(KEY_PAUSED)
      .commit()
    restore(context)
  }

  @Synchronized
  fun pause(context: Context) {
    prefs(context).edit().putBoolean(KEY_PAUSED, true).commit()
    manager(context).cancel(NOTIFICATION_ID)
  }

  @Synchronized
  fun hide(context: Context) {
    prefs(context).edit().clear().commit()
    manager(context).cancel(NOTIFICATION_ID)
  }

  /** Counting is over without JS there to say so. */
  @Synchronized
  fun resume(context: Context) {
    prefs(context).edit().remove(KEY_PAUSED).commit()
    restore(context)
  }

  @Synchronized
  fun restore(context: Context) {
    val stored = prefs(context)
    if (stored.getBoolean(KEY_PAUSED, false) || !stored.contains(KEY_TITLE)) return
    // Without the notification permission this does nothing
    manager(context).notify(NOTIFICATION_ID, build(context, stored))
  }

  private fun build(context: Context, stored: SharedPreferences): Notification {
    fun text(key: String) = stored.getString(key, null).orEmpty()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      // Low: no sound, vibration or heads-up, also when it comes back
      val channel = NotificationChannel(CHANNEL_ID, text(KEY_CHANNEL), NotificationManager.IMPORTANCE_LOW)
      channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      channel.setShowBadge(false)
      manager(context).createNotificationChannel(channel)
    }
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL_ID) else Notification.Builder(context).setPriority(Notification.PRIORITY_LOW)
    val dismissed = Intent(context, IhramNotificationReceiver::class.java).setAction(ACTION_DISMISSED)
    return builder
      .setSmallIcon(R.drawable.ic_stat_ihram)
      .setColor(INK_GREEN)
      .setContentTitle(text(KEY_TITLE))
      .setContentText(text(KEY_TEXT))
      .setStyle(Notification.BigTextStyle().bigText(text(KEY_BIG_TEXT)))
      .setContentIntent(open(context, "umrah-progress", REQUEST_OPEN))
      .addAction(action(text(KEY_DUAS), open(context, "umrah-duas", REQUEST_DUAS)))
      .addAction(action(text(KEY_PROHIBITIONS), open(context, "umrah-progress/prohibitions", REQUEST_PROHIBITIONS)))
      // From Android 14 on an ongoing notification can be swiped away too
      .setDeleteIntent(PendingIntent.getBroadcast(context, REQUEST_DISMISSED, dismissed, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setCategory(Notification.CATEGORY_STATUS)
      .build()
  }

  @Suppress("DEPRECATION")
  private fun action(label: String, intent: PendingIntent?) = Notification.Action.Builder(null, label, intent).build()

  /** A link the app opens itself (AppNavigator's parseUrl), sent straight to its own activity. */
  private fun open(context: Context, path: String, requestCode: Int): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("kuran360://$path"))
      .setComponent(launch.component)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)
}

package expo.modules.ihramnotification

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

internal const val ACTION_DISMISSED = "expo.modules.ihramnotification.DISMISSED"

/** Shows the stored notification again, without JS. */
class IhramNotificationReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      // Sent only when the user swiped it away, not when the app cancelled it
      ACTION_DISMISSED -> IhramNotifier.restore(context)
      // Nothing was left running, so no laps are being counted
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> IhramNotifier.resume(context)
    }
  }
}

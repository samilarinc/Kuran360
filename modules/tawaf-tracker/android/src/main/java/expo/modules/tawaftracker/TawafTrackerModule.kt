package expo.modules.tawaftracker

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Feeds src/services/tawafTracking.ts, where the laps are counted (see index.ts). */
class TawafTrackerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("TawafTracker")

    Events("onLocation", "onMotion", "onStopped")

    OnDestroy {
      // Without JS nobody counts, so nothing may go on using the location
      TawafTrackerService.listener = null
      appContext.reactContext?.let { TawafTrackerService.stop(it) }
    }

    AsyncFunction("start") { title: String, text: String ->
      TawafTrackerService.listener = { event, data -> sendEvent(event, data) }
      TawafTrackerService.start(context, title, text)
    }

    AsyncFunction("stop") {
      TawafTrackerService.listener = null
      TawafTrackerService.stop(context)
    }

    Function("isPrecise") {
      ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    }

    Function("announce") { title: String, text: String, alert: String ->
      TawafTrackerService.announce(context, title, text, alert)
    }
  }
}

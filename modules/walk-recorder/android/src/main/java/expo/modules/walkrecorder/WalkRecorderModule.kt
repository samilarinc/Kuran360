package expo.modules.walkrecorder

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Records real walks to test the tawaf and sa'y counters with (see index.ts). */
class WalkRecorderModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("WalkRecorder")

    Events("onChanged")

    OnCreate {
      WalkRecorderService.onChanged = { appContext.reactContext?.let { sendEvent("onChanged", WalkRecorderService.state(it)) } }
    }

    OnDestroy {
      WalkRecorderService.onChanged = null
    }

    AsyncFunction("start") { kind: String, title: String, markLabel: String ->
      WalkRecorderService.start(context, kind, title, markLabel)
    }

    AsyncFunction("stop") {
      WalkRecorderService.stop(context)
    }

    Function("mark") {
      WalkRecorderService.mark(context)
    }

    Function("state") {
      WalkRecorderService.state(context)
    }
  }
}

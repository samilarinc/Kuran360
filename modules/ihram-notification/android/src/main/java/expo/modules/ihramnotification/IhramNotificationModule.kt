package expo.modules.ihramnotification

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class IhramContent : Record {
  @Field val title: String = ""
  @Field val text: String = ""
  @Field val bigText: String = ""
  @Field val channel: String = ""
  @Field val duasLabel: String = ""
  @Field val prohibitionsLabel: String = ""
}

/** Driven by src/services/ihramNotification.ts (see index.ts). */
class IhramNotificationModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("IhramNotification")

    // The lap counter stops with JS, and nobody would be left to say that it did
    OnDestroy {
      appContext.reactContext?.let { IhramNotifier.resume(it) }
    }

    Function("show") { content: IhramContent -> IhramNotifier.show(context, content) }

    Function("pause") { IhramNotifier.pause(context) }

    Function("hide") { IhramNotifier.hide(context) }
  }
}

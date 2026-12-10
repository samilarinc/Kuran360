package expo.modules.androidauto

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Hands the app's state to the Android Auto media browser (AutoPlaybackService). */
class AndroidAutoModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AndroidAuto")

    AsyncFunction("setState") { json: String ->
      AutoStore.setState(context, json)
      AutoPlaybackService.refresh()
    }

    AsyncFunction("setMeal") { json: String ->
      AutoStore.setMeal(context, json)
    }

    Function("takeCarChanges") {
      AutoStore.takeCarChanges(context)
    }

    // Reciter folders may be absolute URLs (EveryAyah); builds without this function only reach kuran360.com
    Function("supportsReciterUrls") {
      true
    }
  }
}

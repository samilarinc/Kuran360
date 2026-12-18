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

    // What the car plays, on every change of verse or play/pause (and after a setting is picked in the car)
    Events(PLAYBACK_EVENT)

    OnStartObserving {
      AutoPlaybackService.playbackListener = { sendEvent(PLAYBACK_EVENT, it) }
    }

    OnStopObserving {
      AutoPlaybackService.playbackListener = null
    }

    /** { surah, verse, isPlaying } of what the car plays, or null */
    Function("getAutoPlayback") {
      AutoPlaybackService.currentPlayback()
    }

    AsyncFunction("pauseAutoPlayback") {
      AutoPlaybackService.pausePlayback()
    }

    AsyncFunction("resumeAutoPlayback") {
      AutoPlaybackService.resumePlayback()
    }

    /** True while the car is connected: the phone's verse playback then goes to the car's player (playOnAuto) */
    Function("isAutoActive") {
      AutoPlaybackService.isCarActive()
    }

    AsyncFunction("playOnAuto") { surah: Int, verse: Int ->
      AutoPlaybackService.playOnCar(surah, verse)
    }

    AsyncFunction("skipAutoPlayback") { forward: Boolean ->
      AutoPlaybackService.skipVerse(forward)
    }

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

  companion object {
    private const val PLAYBACK_EVENT = "onAutoPlayback"
  }
}

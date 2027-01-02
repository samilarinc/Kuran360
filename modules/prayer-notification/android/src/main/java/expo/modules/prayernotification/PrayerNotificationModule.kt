package expo.modules.prayernotification

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import java.io.File
import java.util.UUID
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Starts and stops the prayer time notifications (see PrayerNotifier). */
class PrayerNotificationModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PrayerNotification")

    /** Stores the times and settings (JSON, see PrayerNotificationConfig in index.ts) and shows, updates or schedules the notifications. */
    AsyncFunction("start") { configJson: String ->
      PrayerNotifier.start(context, configJson)
    }

    /** Its presence tells JS that this build reads the instants of the times (`at` of a day) */
    Function("readsInstants") {
      true
    }

    /** Stores the times for the home screen widgets (location, labels and days, as in the config) and updates them. */
    AsyncFunction("setWidgetData") { json: String ->
      PrayerWidgets.setData(context, json)
    }

    /** Stores the verses for the verse widgets (the mode, and a pool to go through or the one fixed verse) and updates them. */
    AsyncFunction("setWidgetVerses") { json: String ->
      PrayerWidgets.setVerses(context, json)
    }

    /** Stores the calendar leaf widget's settings (a LeafWidgetSettings) and updates it. */
    AsyncFunction("setLeafSettings") { json: String ->
      CalendarLeaf.saveSettings(context, json)
    }

    /** What this build can draw; designs made for a later engine are left out */
    Function("getSlotEngine") {
      SLOT_ENGINE
    }

    /** Stores the designs of the widget slots (`{ designs }`) and their values (SlotData), and returns the ids of the designs that can be drawn. */
    AsyncFunction("setSlots") { designsJson: String, dataJson: String ->
      WidgetSlots.save(context, designsJson, dataJson)
    }

    /** The slot widgets on the home screen, with their design and size in dp */
    Function("getSlotWidgets") {
      WidgetSlots.list(context)
    }

    Function("setSlotDesign") { id: Int, design: String ->
      WidgetSlots.setDesign(context, id, design)
    }

    /** Asks the launcher to put a widget with this design on the home screen; false when it can't */
    AsyncFunction("pinSlot") { slot: String, design: String ->
      WidgetSlots.pin(context, slot, design)
    }

    Function("getSlotVariables") { id: Int ->
      WidgetSlots.variables(context, id).mapValues { it.value.toDouble() }
    }

    Function("setSlotVariables") { id: Int, variables: Map<String, Double> ->
      WidgetSlots.setVariables(context, id, variables.mapValues { it.value.toLong() })
    }

    /** Sets up the blank Quick Settings tiles: a list of `{ label, icon, path }`, the first tile first */
    AsyncFunction("setSlotTiles") { json: String ->
      SlotTiles.save(context, json)
    }

    /** Android 13+: asks to add a tile; true once it is in Quick Settings */
    AsyncFunction("requestSlotTile") { index: Int, promise: Promise ->
      SlotTiles.request(context, index) { promise.resolve(it) }
    }

    AsyncFunction("stop") {
      PrayerNotifier.stop(context)
    }

    Function("isActive") {
      PrayerNotifier.isActive(context)
    }

    /**
     * Copies a sound the user picked (content:// or file:// uri) into the app's sound library and
     * returns its file name, to use as a prayer's `sound` in the config.
     */
    AsyncFunction("importSound") Coroutine { uri: String, extension: String ->
      val context = context
      withContext(Dispatchers.IO) {
        val dir = PrayerSoundProvider.soundsDir(context).apply { mkdirs() }
        val ext = extension.lowercase().filter { it.isLetterOrDigit() }.take(5).ifEmpty { "mp3" }
        val file = File(dir, "sound_${UUID.randomUUID()}.$ext")
        val input = context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw IllegalArgumentException("Can't open $uri")
        input.use { source -> file.outputStream().use { source.copyTo(it) } }
        file.name
      }
    }

    /** Removes a sound from the library; prayers still set to it fall back to the default (JS updates the config) */
    Function("deleteSound") { name: String ->
      PrayerSoundProvider.soundFile(context, name).delete()
    }

    /** The kaza list: prayers answered "Kılmadım" and not made up, as "yyyy-MM-dd:index" */
    Function("getMissedPrayers") {
      PrayerNotifier.missedPrayers(context)
    }

    /** Prayers of the last week answered on their notification or marked in the app, as "yyyy-MM-dd:index" */
    Function("getAnsweredPrayers") {
      PrayerNotifier.answeredPrayers(context)
    }

    Function("markPrayed") { date: String, index: Int ->
      PrayerNotifier.markPrayed(context, date, index)
    }

    /** Takes a prayer off the kaza list once it is made up */
    Function("makeUpPrayer") { date: String, index: Int ->
      PrayerNotifier.makeUp(context, date, index)
    }

    /** Answers to the fasting question on the iftar alert, not yet taken into the app's fasting log */
    Function("getFastAnswers") {
      PrayerNotifier.pendingFastAnswers(context)
    }

    Function("clearFastAnswers") { entries: List<String> ->
      PrayerNotifier.clearFastAnswers(context, entries)
    }

    Function("canScheduleExactAlarms") {
      PrayerNotifier.canScheduleExactAlarms(context)
    }

    /** Android 14+: whether full-screen notifications (the full-screen alert, the morning alarm) are allowed */
    Function("canUseFullScreenIntent") {
      PrayerNotifier.canUseFullScreenIntent(context)
    }

    /** Opens the full-screen notifications permission screen (Android 14+) */
    Function("openFullScreenIntentSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
      }
    }

    /** Opens the "Alarms & reminders" permission screen (Android 12+), which lets the countdown switch to the next prayer on time. */
    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
      }
    }
  }
}

package expo.modules.androidauto

import android.content.Context
import org.json.JSONObject
import java.io.File

/** One reciter the car can pick */
data class AutoReciter(val id: String, val name: String, val folder: String)

/** The app's state for the car (AutoState in index.ts), with Turkish fallbacks until the app first sends it */
class AutoState(private val json: JSONObject) {
  private val labels = json.optJSONObject("labels") ?: JSONObject()
  private val modes = labels.optJSONObject("modes") ?: JSONObject()

  val reciters: List<AutoReciter> = json.optJSONArray("reciters")?.let { array ->
    (0 until array.length()).map { i ->
      val r = array.getJSONObject(i)
      AutoReciter(r.getString("id"), r.getString("name"), r.getString("folder"))
    }
  } ?: listOf(AutoReciter("sudais", "Abdul Rahman Al-Sudais", "sudais_all_verse"))

  val reciter: AutoReciter = reciters.firstOrNull { it.id == json.optString("reciterId") } ?: reciters.first()
  // The player throws on a speed of 0 or below, and what is stored may come from before values were checked
  val speed: Float = json.optDouble("speed", 1.0).toFloat().takeIf { it in 0.25f..4f } ?: 1f
  val mode: String = json.optString("mode", "nextSurah").takeIf { it in AutoStore.MODES } ?: "nextSurah"

  fun surahName(surah: Int): String = json.optJSONArray("surahs")?.optString(surah - 1)?.takeIf { it.isNotEmpty() } ?: "Sure $surah"
  fun label(key: String, fallback: String): String = labels.optString(key, fallback)
  fun modeLabel(mode: String): String = modes.optString(mode, mode)
  fun verseLabel(verse: Int): String = label("verseN", "%d. ayet").replace("%d", verse.toString())
  fun verseCountLabel(count: Int): String = label("verseCount", "%d ayet").replace("%d", count.toString())
  /** Verses saved in the app (newest first) */
  val bookmarks: List<Pair<Int, Int>> = json.optJSONArray("bookmarks")?.let { array ->
    (0 until array.length()).mapNotNull { i ->
      val pair = array.optJSONArray(i) ?: return@mapNotNull null
      val surah = pair.optInt(0)
      val verse = pair.optInt(1)
      if (surah in 1..114 && verse in 1..AutoStore.VERSE_COUNTS[surah - 1]) surah to verse else null
    }
  } ?: emptyList()

  fun juzLabel(juz: Int): String = label("juzN", "%d. Cüz").replace("%d", juz.toString())

  /** The app's offline audio folder (a file:// URI from expo-file-system), null until the app sends it */
  private val audioDir: File? = json.optString("audioDir").takeIf { it.isNotEmpty() }?.let { dir ->
    (if (dir.startsWith("file:")) android.net.Uri.parse(dir).path else dir)?.let { File(it) }
  }

  /** The downloaded file of a verse for a reciter (<audioDir>/<reciter id>/<SSSAAA>.mp3), null when it isn't on the device */
  fun localVerseFile(reciterId: String, surah: Int, verse: Int): File? {
    val dir = audioDir ?: return null
    val file = File(File(dir, reciterId), "${surah.toString().padStart(3, '0')}${verse.toString().padStart(3, '0')}.mp3")
    return if (file.isFile) file else null
  }
}

/** What the car browses and plays: the state and the translation the app sends, the last position, and the changes made in the car. */
object AutoStore {
  /** Verse count of each surah, 1-based by index + 1 */
  val VERSE_COUNTS = intArrayOf(
    7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60,
    34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18,
    12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8,
    11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
  )

  /** First verse (surah, verse) of each juz; same table as JUZ_START_VERSES in src/data/pageMapping.ts */
  val JUZ_STARTS = arrayOf(
    1 to 1, 2 to 142, 2 to 253, 3 to 93, 4 to 24, 4 to 148, 5 to 82, 6 to 111, 7 to 88, 8 to 41,
    9 to 93, 11 to 6, 12 to 53, 15 to 1, 17 to 1, 18 to 75, 21 to 1, 23 to 1, 25 to 21, 27 to 56,
    29 to 46, 33 to 31, 36 to 28, 39 to 32, 41 to 47, 46 to 1, 51 to 31, 58 to 1, 67 to 1, 78 to 1,
  )

  val SPEEDS = floatArrayOf(0.75f, 1f, 1.25f, 1.5f)
  val MODES = arrayOf("nextSurah", "loopSurah", "loopVerse", "stopAtEnd")

  private const val PREFS = "kuran360_android_auto"
  private const val STATE = "state"
  private const val CAR_CHANGES = "carChanges"
  private const val LAST = "last"
  private const val RECENTS = "recents"
  private const val MAX_RECENTS = 10
  private const val MEAL_FILE = "android_auto_meal.json"

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private var cachedStateJson: String? = null
  private var cachedState: AutoState? = null

  @Synchronized
  fun state(context: Context): AutoState {
    val raw = prefs(context).getString(STATE, null) ?: "{}"
    if (raw != cachedStateJson) {
      cachedState = AutoState(runCatching { JSONObject(raw) }.getOrDefault(JSONObject()))
      cachedStateJson = raw
    }
    return cachedState!!
  }

  fun setState(context: Context, json: String) {
    prefs(context).edit().putString(STATE, json).apply()
  }

  /** A setting picked in the car: stored in the state and remembered for the app (takeCarChanges) */
  fun applyCarChange(context: Context, key: String, value: Any) {
    val prefs = prefs(context)
    val state = runCatching { JSONObject(prefs.getString(STATE, "{}")!!) }.getOrDefault(JSONObject())
    val changes = runCatching { JSONObject(prefs.getString(CAR_CHANGES, "{}")!!) }.getOrDefault(JSONObject())
    state.put(key, value)
    changes.put(key, value)
    prefs.edit().putString(STATE, state.toString()).putString(CAR_CHANGES, changes.toString()).apply()
  }

  fun takeCarChanges(context: Context): String {
    val prefs = prefs(context)
    val changes = prefs.getString(CAR_CHANGES, "{}") ?: "{}"
    prefs.edit().remove(CAR_CHANGES).apply()
    return changes
  }

  fun lastPosition(context: Context): Pair<Int, Int>? {
    val parts = prefs(context).getString(LAST, null)?.split(":") ?: return null
    val surah = parts.getOrNull(0)?.toIntOrNull() ?: return null
    val verse = parts.getOrNull(1)?.toIntOrNull() ?: return null
    return if (surah in 1..114 && verse in 1..VERSE_COUNTS[surah - 1]) surah to verse else null
  }

  fun setLastPosition(context: Context, surah: Int, verse: Int) {
    // Recents: one entry per surah, the latest verse reached, newest first
    val recents = recentPositions(context).filter { it.first != surah }.toMutableList()
    recents.add(0, surah to verse)
    val encoded = recents.take(MAX_RECENTS).joinToString(";") { "${it.first}:${it.second}" }
    prefs(context).edit().putString(LAST, "$surah:$verse").putString(RECENTS, encoded).apply()
  }

  fun recentPositions(context: Context): List<Pair<Int, Int>> =
    (prefs(context).getString(RECENTS, null) ?: "").split(";").mapNotNull { entry ->
      val parts = entry.split(":")
      val surah = parts.getOrNull(0)?.toIntOrNull() ?: return@mapNotNull null
      val verse = parts.getOrNull(1)?.toIntOrNull() ?: return@mapNotNull null
      if (surah in 1..114 && verse in 1..VERSE_COUNTS[surah - 1]) surah to verse else null
    }

  private var meal: JSONObject? = null

  @Synchronized
  fun setMeal(context: Context, json: String) {
    File(context.filesDir, MEAL_FILE).writeText(json)
    meal = null
  }

  /** The translation of a verse, or null when the app hasn't sent one */
  @Synchronized
  fun meal(context: Context, surah: Int, verse: Int): String? {
    if (meal == null) {
      val file = File(context.filesDir, MEAL_FILE)
      meal = if (file.exists()) runCatching { JSONObject(file.readText()) }.getOrNull() else null
      if (meal == null) meal = JSONObject()
    }
    return meal!!.optJSONArray(surah.toString())?.optString(verse - 1)?.takeIf { it.isNotEmpty() }
  }
}

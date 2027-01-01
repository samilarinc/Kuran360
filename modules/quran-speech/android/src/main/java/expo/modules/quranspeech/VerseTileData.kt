package expo.modules.quranspeech

import android.content.Context
import org.json.JSONObject
import java.io.File

/** What the app left for the Quick Settings tile (src/services/verseTile.ts), which works without starting the app. */
class VerseTileData private constructor(private val dir: File, private val json: JSONObject) {
  class Verse(val surah: Int, val number: Int, val arabic: String, val meal: String)

  private val model = json.getJSONObject("model")
  val modelDir = File(model.getString("dir"))
  /** Only for the model that hears sounds. */
  val network = model.optString("network").ifEmpty { null }?.let { File(modelDir, it) }
  val sounds = File(model.optString("sounds"))

  fun text(key: String): String = json.getJSONObject("texts").getString(key)

  fun surahName(surah: Int): String = json.getJSONArray("surahs").getString(surah - 1)

  /** The whole Quran in order, one verse a line: surah, verse, Arabic and translation, with tabs between. */
  fun readVerses(): List<Verse> = File(dir, "verses.tsv").useLines { lines ->
    lines.filter { it.isNotEmpty() }.map {
      val (surah, number, arabic, meal) = it.split('\t', limit = 4)
      Verse(surah.toInt(), number.toInt(), arabic, meal)
    }.toList()
  }

  private fun isComplete() = File(dir, "verses.tsv").exists() &&
    if (network == null) MODEL_FILES.all { File(modelDir, it).exists() }
    else network.exists() && File(modelDir, "tokens.txt").exists() && sounds.exists()

  companion object {
    private val MODEL_FILES = listOf("encoder.int8.onnx", "decoder.int8.onnx", "tokens.txt")

    /** Null until the app has the verses and a speech model on the device. */
    fun read(context: Context): VerseTileData? = try {
      val dir = File(context.filesDir, "verse-tile")
      VerseTileData(dir, JSONObject(File(dir, "config.json").readText())).takeIf { it.isComplete() }
    } catch (_: Exception) {
      null
    }
  }
}

package expo.modules.quranspeech

/**
 * Turns the small model's token scores into its sounds as letters, for the Quick Settings tile.
 * A Kotlin port of what src/utils/soundDecoder.ts does without the scores: keep the two in step.
 */
class SoundReader(tokenFile: String) {
  /** Every token's sounds; empty for the blank. */
  private val tokens: Array<String>

  init {
    val byId = HashMap<Int, String>()
    for (line in tokenFile.split('\n')) {
      val at = line.lastIndexOf(' ')
      if (at <= 0) continue
      val token = line.substring(0, at)
      val sounds = if (token.startsWith("<")) "" else token.filterIndexed { i, sound -> sound in SOUNDS && (i == 0 || token[i - 1] != sound) }
      byId[line.substring(at + 1).trim().toInt()] = sounds
    }
    tokens = Array((byId.keys.maxOrNull() ?: -1) + 1) { byId[it].orEmpty() }
  }

  fun read(scores: FloatArray): String {
    val text = StringBuilder()
    var open = -1
    for (row in 0 until scores.size / tokens.size) {
      val offset = row * tokens.size
      var best = 0
      for (i in 1 until tokens.size) if (scores[offset + i] > scores[offset + best]) best = i
      if (best != open) for (sound in tokens[best]) if (text.isEmpty() || text.last() != sound) text.append(sound)
      open = best
    }
    return text.toString()
  }

  private companion object {
    const val SOUNDS = "\u0621\u0628\u062A\u062B\u062C\u062D\u062E\u062F\u0630\u0631\u0632\u0633\u0634\u0635\u0636\u0637\u0638\u0639\u063A\u0641\u0642\u0643\u0644\u0645\u0646\u0647\u0648\u064A\u0627\u06E6\u06E5\u064E\u064F\u0650\u06EA\u0640\u0672\u0687\u06BA\u06FE\u0619\u06DC"
  }
}

package expo.modules.quranspeech

import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/** Where a recited passage stands; `score` is 0-1, how closely it matches the text. */
data class VerseMatch(val firstIndex: Int, val lastIndex: Int, val score: Double)

/**
 * Finds which verses a transcript comes from, for the Quick Settings tile, which runs without JS.
 * A Kotlin port of src/utils/verseMatcher.ts, where the method is explained: keep the two in step.
 */
class VerseMatcher(texts: List<String>, private val surahs: IntArray, private val script: Script) {
  /** What the text and the transcripts are written in. */
  enum class Script(val gram: Int, val enough: Int, private val preludeTexts: List<String>, val opening: Regex?) {
    LETTERS(3, 8, listOf("\u0623\u0639\u0648\u0630 \u0628\u0627\u0644\u0644\u0647 \u0645\u0646 \u0627\u0644\u0634\u064A\u0637\u0627\u0646 \u0627\u0644\u0631\u062C\u064A\u0645", "\u0628\u0633\u0645 \u0627\u0644\u0644\u0647 \u0627\u0644\u0631\u062D\u0645\u0646 \u0627\u0644\u0631\u062D\u064A\u0645"), null) {
      override fun fold(text: String) = buildString {
        for (c in text) {
          when (c) {
            '\u0627', '\u0623', '\u0625', '\u0622', '\u0621', '\u0640' -> {}
            '\u0649', '\u0626' -> append('\u064A')
            '\u0624' -> append('\u0648')
            '\u0629' -> append('\u0647')
            in '\u0621'..'\u064A' -> append(c)
          }
        }
      }
    },
    SOUNDS(5, 14, listOf("\u0621\u064E\u0639\u064F\u06E5\u0630\u064F\u0628\u0650\u0644\u064E\u0627\u0647\u0650\u0645\u0650\u0646\u064E\u0634\u064E\u064A\u0637\u064E\u0627\u0646\u0650\u0631\u064E\u062C\u0650\u06E6\u0645", "\u0628\u0650\u0633\u0645\u0650\u0644\u064E\u0627\u0647\u0650\u0631\u064E\u062D\u0645\u064E\u0627\u0646\u0650\u0631\u064E\u062D\u0650\u06E6\u0645"), Regex("^\u0621[\u064E\u064F\u0650]")) {
      override fun fold(text: String) = buildString {
        for (c in text) {
          val sound = when (c) {
            '\u0640' -> continue
            '\u0627', '\u0672' -> '\u064E'
            '\u06E5' -> '\u064F'
            '\u06E6' -> '\u0650'
            '\u06BA' -> '\u0646'
            '\u06FE' -> '\u0645'
            in '\u0621'..'\u064A', '\u064E', '\u064F', '\u0650' -> c
            else -> continue
          }
          if (isEmpty() || last() != sound) append(sound)
        }
      }
    };

    abstract fun fold(text: String): String

    /** What is recited before a surah but is no part of its text. */
    val preludes by lazy { preludeTexts.map { fold(it) } }
  }

  private val text: String
  /** Where each verse begins in `text`, with one extra entry for the end. */
  private val starts = IntArray(texts.size + 1)
  private val exact = HashMap<String, MutableList<Int>>()
  /** Every n-gram of the text with its place in the low bits, sorted: far less memory than lists by n-gram. */
  private val grams: LongArray

  init {
    val joined = StringBuilder()
    texts.forEachIndexed { i, verse ->
      val skeleton = script.fold(verse)
      joined.append(skeleton)
      starts[i + 1] = joined.length
      if (skeleton.length <= 8) exact.getOrPut(skeleton) { mutableListOf() }.add(i)
    }
    text = joined.toString()
    grams = LongArray(max(0, text.length - script.gram + 1)) { (gramAt(text, it) shl PLACE_BITS) or it.toLong() }
    grams.sort()
  }

  /** The n-gram as a number; every letter lies in the Arabic block, so its low byte tells it apart. */
  private fun gramAt(source: String, at: Int): Long {
    var gram = 0L
    for (i in at until at + script.gram) gram = (gram shl 8) or (source[i].code and 0xFF).toLong()
    return gram
  }

  private fun firstGram(key: Long): Int {
    var low = 0
    var high = grams.size
    while (low < high) {
      val mid = (low + high) ushr 1
      if (grams[mid] < key) low = mid + 1 else high = mid
    }
    return low
  }

  /** Whether enough was heard to trust a single match before the recitation ends. */
  fun isEnough(transcript: String) = script.fold(transcript).length >= script.enough

  fun find(transcript: String): List<VerseMatch> {
    val query = script.fold(transcript)
    val queries = mutableListOf(query, withoutPrelude(query))
    script.opening?.let { opening -> queries += queries.map { it.replaceFirst(opening, "") } }
    return queries.distinct().map { search(it) }
      .reduce { best, matches -> if ((matches.firstOrNull()?.score ?: 0.0) > (best.firstOrNull()?.score ?: 0.0)) matches else best }
  }

  private fun withoutPrelude(query: String): String {
    var rest = query
    for (prelude in script.preludes) {
      var cut = 0
      var best = PRELUDE_SLACK + 1
      for (length in prelude.length - PRELUDE_SLACK..prelude.length + PRELUDE_SLACK) {
        if (length >= rest.length - 1) break
        val distance = editDistance(rest.substring(0, length), prelude)
        if (distance < best || (distance == best && length == prelude.length)) {
          best = distance
          cut = length
        }
      }
      if (best <= PRELUDE_SLACK) rest = rest.substring(cut)
    }
    return rest
  }

  private fun editDistance(a: String, b: String): Int {
    var previous = IntArray(a.length + 1) { it }
    for (j in 1..b.length) {
      val current = IntArray(a.length + 1)
      current[0] = j
      for (i in 1..a.length) {
        current[i] = minOf(current[i - 1] + 1, previous[i] + 1, previous[i - 1] + if (a[i - 1] == b[j - 1]) 0 else 1)
      }
      previous = current
    }
    return previous[a.length]
  }

  /** Index of the verse containing a place in the text. */
  private fun verseAt(place: Int): Int {
    var low = 0
    var high = surahs.size - 1
    while (low < high) {
      val mid = (low + high + 1) / 2
      if (starts[mid] <= place) low = mid else high = mid - 1
    }
    return low
  }

  private class Candidate(val match: VerseMatch, val coverage: Double)

  private fun search(query: String): List<VerseMatch> {
    if (query.length < 2) return emptyList()
    exact[query]?.let { hits -> return hits.take(MAX_RESULTS).map { VerseMatch(it, it, 1.0) } }

    val votes = LinkedHashMap<Int, Int>()
    for (i in 0..query.length - script.gram) {
      val gram = gramAt(query, i)
      val from = firstGram(gram shl PLACE_BITS)
      val to = firstGram((gram + 1) shl PLACE_BITS)
      if (to - from > MAX_GRAM_HITS) continue
      for (k in from until to) {
        val bucket = Math.floorDiv((grams[k] and PLACE_MASK).toInt() - i, BUCKET)
        votes[bucket] = (votes[bucket] ?: 0) + 1
      }
    }

    val slack = BUCKET + ceil(query.length * 0.3).toInt()
    val candidates = mutableListOf<Candidate>()
    for ((bucket) in votes.entries.sortedByDescending { it.value }.take(CANDIDATES)) {
      val from = max(0, bucket * BUCKET - slack)
      val to = min(text.length, bucket * BUCKET + BUCKET + query.length + slack)
      align(query, from, to, candidates)
    }

    val unique = candidates
      .sortedWith(compareByDescending<Candidate> { it.match.score }.thenByDescending { it.coverage })
      .map { it.match }
      .distinctBy { it.firstIndex }
    val best = unique.firstOrNull()?.score ?: return emptyList()
    return unique.filter { it.score >= best - SCORE_BAND - 1e-9 }.take(if (best >= CONFIDENT_SCORE) MAX_RESULTS else MAX_WEAK_RESULTS)
  }

  /** Adds every place in text[from, to) that reaches the query's smallest edit distance there. */
  private fun align(query: String, from: Int, to: Int, out: MutableList<Candidate>) {
    val width = to - from
    var previous = IntArray(width + 1)
    var current = IntArray(width + 1)
    var previousStart = IntArray(width + 1) { it }
    var currentStart = IntArray(width + 1)
    for (i in 1..query.length) {
      current[0] = i
      currentStart[0] = 0
      val letter = query[i - 1]
      for (j in 1..width) {
        val sub = previous[j - 1] + if (text[from + j - 1] == letter) 0 else 1
        val del = previous[j] + 1
        val ins = current[j - 1] + 1
        if (sub <= del && sub <= ins) {
          current[j] = sub
          currentStart[j] = previousStart[j - 1]
        } else if (del <= ins) {
          current[j] = del
          currentStart[j] = previousStart[j]
        } else {
          current[j] = ins
          currentStart[j] = currentStart[j - 1]
        }
      }
      previous = current.also { current = previous }
      previousStart = currentStart.also { currentStart = previousStart }
    }

    var distance = previous[0]
    for (value in previous) distance = min(distance, value)
    val score = 1 - distance.toDouble() / query.length
    if (score < MIN_SCORE) return
    var lastEnd = from
    for (j in 0..width) {
      val start = from + previousStart[j]
      if (previous[j] != distance || start < lastEnd) continue
      lastEnd = from + j
      if (lastEnd > start) out += candidate(start, lastEnd, score)
    }
  }

  /** The verses of a place in the text; one that crosses into another surah belongs to the surah holding most of it. */
  private fun candidate(start: Int, end: Int, score: Double): Candidate {
    val heard = LinkedHashMap<Int, Int>()
    val firsts = HashMap<Int, Int>()
    var i = verseAt(start)
    while (i < surahs.size && starts[i] < end) {
      heard[surahs[i]] = (heard[surahs[i]] ?: 0) + min(end, starts[i + 1]) - max(start, starts[i])
      firsts.getOrPut(surahs[i]) { i }
      i++
    }
    val (surah, length) = heard.entries.maxByOrNull { it.value }!!
    val first = firsts.getValue(surah)
    var last = first
    while (last + 1 < surahs.size && surahs[last + 1] == surah && starts[last + 1] < end) last++
    return Candidate(VerseMatch(first, last, score), length.toDouble() / (starts[last + 1] - starts[first]))
  }

  private companion object {
    const val PLACE_BITS = 20
    const val PLACE_MASK = (1L shl PLACE_BITS) - 1
    const val BUCKET = 16
    const val MAX_GRAM_HITS = 3000
    const val CANDIDATES = 100
    const val MIN_SCORE = 0.4
    const val SCORE_BAND = 0.05
    const val MAX_RESULTS = 50
    const val CONFIDENT_SCORE = 0.8
    const val MAX_WEAK_RESULTS = 5
    const val PRELUDE_SLACK = 2
  }
}

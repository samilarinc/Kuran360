package expo.modules.androidauto

import java.text.Normalizer
import java.util.Locale

/** Finds what a spoken request means ("Yasin suresini oku", "Bakara 255", "3. cüz"), as an id AutoPlaybackService plays. */
object VoiceQuery {
  private val TURKISH = (
    "Fatiha,Bakara,Al-i İmran,Nisa,Maide,Enam,Araf,Enfal,Tevbe,Yunus,Hud,Yusuf,Rad,İbrahim,Hicr,Nahl,İsra,Kehf,Meryem,Taha,Enbiya,Hac,Muminun,Nur," +
      "Furkan,Şuara,Neml,Kasas,Ankebut,Rum,Lokman,Secde,Ahzab,Sebe,Fatır,Yasin,Saffat,Sad,Zümer,Mümin,Fussilet,Şura,Zuhruf,Duhan,Casiye,Ahkaf," +
      "Muhammed,Fetih,Hucurat,Kaf,Zariyat,Tur,Necm,Kamer,Rahman,Vakia,Hadid,Mücadele,Haşr,Mümtehine,Saff,Cuma,Münafikun,Teğabün,Talak,Tahrim," +
      "Mülk,Kalem,Hakka,Mearic,Nuh,Cin,Müzzemmil,Müddessir,Kıyamet,İnsan,Mürselat,Nebe,Naziat,Abese,Tekvir,İnfitar,Mutaffifin,İnşikak,Buruc," +
      "Tarık,Ala,Gaşiye,Fecr,Beled,Şems,Leyl,Duha,İnşirah,Tin,Alak,Kadir,Beyyine,Zilzal,Adiyat,Karia,Tekasür,Asr,Hümeze,Fil,Kureyş,Maun,Kevser," +
      "Kafirun,Nasr,Tebbet,İhlas,Felak,Nas"
    ).split(",")

  /** The Arabic names as written in English, without the article */
  private val ENGLISH = (
    "Fatihah,Baqarah,Imran,Nisa,Maidah,Anam,Araf,Anfal,Tawbah,Yunus,Hud,Yusuf,Rad,Ibrahim,Hijr,Nahl,Isra,Kahf,Maryam,Taha,Anbiya,Hajj,Muminun,Nur," +
      "Furqan,Shuara,Naml,Qasas,Ankabut,Rum,Luqman,Sajdah,Ahzab,Saba,Fatir,Yaseen,Saffat,Saad,Zumar,Ghafir,Fussilat,Shura,Zukhruf,Dukhan,Jathiyah,Ahqaf," +
      "Muhammad,Fath,Hujurat,Qaf,Dhariyat,Tur,Najm,Qamar,Rahman,Waqiah,Hadid,Mujadila,Hashr,Mumtahanah,Saff,Jumuah,Munafiqun,Taghabun,Talaq,Tahrim," +
      "Mulk,Qalam,Haqqah,Maarij,Nuh,Jinn,Muzzammil,Muddaththir,Qiyamah,Insan,Mursalat,Naba,Naziat,Abasa,Takwir,Infitar,Mutaffifin,Inshiqaq,Buruj," +
      "Tariq,Ala,Ghashiyah,Fajr,Balad,Shams,Layl,Duha,Sharh,Tin,Alaq,Qadr,Bayyinah,Zalzalah,Adiyat,Qariah,Takathur,Asr,Humazah,Fil,Quraysh,Maun,Kawthar," +
      "Kafirun,Nasr,Masad,Ikhlas,Falaq,Nas"
    ).split(",")

  /** Other names, and the ways speech recognition writes them */
  private val ALIASES = mapOf(
    "Ayetel Kürsi" to "v:2:255", "Ayet el Kürsi" to "v:2:255", "Ayatul Kursi" to "v:2:255", "Amenerrasulü" to "v:2:285", "Amene Resulü" to "v:2:285",
    "Amme Cüzü" to "j:30", "Tebareke" to "s:67", "Ali İmran" to "s:3", "Kehif" to "s:18", "Hicir" to "s:15", "Gafir" to "s:40", "Haşir" to "s:59",
    "Necim" to "s:53", "Fecir" to "s:89", "Leyil" to "s:92", "Asır" to "s:103", "Nasır" to "s:110", "Mesed" to "s:111", "Leheb" to "s:111",
    "Kadr" to "s:97", "Vakıa" to "s:56", "Baqara" to "s:2", "Fatiha" to "s:1", "Kausar" to "s:108",
  )

  private val UNITS = listOf("bir", "iki", "uc", "dort", "bes", "alti", "yedi", "sekiz", "dokuz")
  private val TENS = listOf("on", "yirmi", "otuz", "kirk", "elli", "altmis", "yetmis", "seksen", "doksan")
  private val UNIT_ORDINALS = listOf("birinci", "ikinci", "ucuncu", "dorduncu", "besinci", "altinci", "yedinci", "sekizinci", "dokuzuncu")
  private val TEN_ORDINALS = listOf("onuncu", "yirminci", "otuzuncu", "kirkinci", "ellinci", "altmisinci", "yetmisinci", "sekseninci", "doksaninci")
  private val NUMBER_WORDS: Map<String, Int> = buildMap {
    listOf(UNITS, UNIT_ORDINALS).forEach { words -> words.forEachIndexed { i, word -> put(word, i + 1) } }
    listOf(TENS, TEN_ORDINALS).forEach { words -> words.forEachIndexed { i, word -> put(word, (i + 1) * 10) } }
    put("yuz", 100)
    put("yuzuncu", 100)
  }

  /** The app's own name in the request: "Kuran360'ta", "Kur'an 360 Dev'de" */
  private val APP_NAME = Regex("\\bkur'?an ?(360|uc yuz altmis)('?[dt][ae]n?)?( dev('?[dt][ae]n?)?)?\\b")
  private val SURAH_WORD = Regex("sure(si|sini|sinden|sinin|yi)?|surah?|surat")
  private val JUZ_WORD = Regex("(cuz|juz)(u|un|unu|unden)?")
  /** Endings on a name that speech recognition wrote without an apostrophe: "Yasini", "Bakaradan" */
  private val ENDING = Regex("[iu]|y[iu]|n?[iu]n|[dt][ae]n?")
  private const val MIN_NAME_WITH_ENDING = 5
  private const val MAX_NAME_WORDS = 4

  private val names: Map<String, String> = buildMap {
    ENGLISH.forEachIndexed { i, name -> put(key(name), "s:${i + 1}") }
    TURKISH.forEachIndexed { i, name -> put(key(name), "s:${i + 1}") }
    ALIASES.forEach { (name, id) -> put(key(name), id) }
  }

  private fun normalize(text: String): String = Normalizer.normalize(text.lowercase(Locale("tr")), Normalizer.Form.NFD)
    .replace(Regex("\\p{Mn}+"), "").replace('ı', 'i').replace(Regex("[’‘`´ʿʾ]"), "'")
    .replace(Regex("[^a-z0-9']+"), " ").trim()

  /** A name as compared: one word, and doubled letters as one, since speech recognition writes them both ways */
  private fun key(text: String): String = normalize(text).replace(Regex("[ ']"), "").replace(Regex("([a-z])\\1+"), "$1")

  private class Match(val id: String, val length: Int, val end: Int, val named: Boolean)

  /**
   * The id to play: "s:36", "v:2:255" or "j:3"; null when nothing is recognised.
   * [appNames] are the surah names in the app's language.
   */
  fun target(query: String, appNames: List<String> = emptyList()): String? {
    val text = normalize(query).replace(APP_NAME, " ")
    // An apostrophe is either inside a name ("En'am") or before an ending ("Mülk'ü"): both readings are tried
    val readings = listOf(text.replace(Regex("'[a-z]*"), ""), text.replace("'", "")).distinct()
      .map { reading -> reading.split(" ").filter { it.isNotEmpty() } }
    val known = names + appNames.mapIndexed { i, name -> key(name) to "s:${i + 1}" }.filter { it.first.isNotEmpty() }

    for (words in readings) juz(words)?.let { return it }
    val found = readings.flatMap { words -> matches(words, known).map { it to words } }
      // "Muhammed ... Yasin suresi": the name said as a surah comes before a longer one
      .maxWithOrNull(compareBy({ it.first.named }, { it.first.length }))
    if (found == null) return readings.firstNotNullOfOrNull { surahByNumber(it) }

    val (match, words) = found
    val surah = match.id.removePrefix("s:").toIntOrNull() ?: return match.id
    val verses = AutoStore.VERSE_COUNTS[surah - 1]
    val verse = (numbers(words.drop(match.end)) + numbers(words.take(match.end))).map { it.value }.firstOrNull { it in 1..verses }
    return if (verse != null) "v:$surah:$verse" else match.id
  }

  private fun matches(words: List<String>, known: Map<String, String>): List<Match> = words.indices.flatMap { start ->
    (start + 1..minOf(start + MAX_NAME_WORDS, words.size)).mapNotNull { end ->
      val said = key(words.subList(start, end).joinToString(""))
      val name = said.takeIf { it in known }
        ?: known.keys.filter { it.length >= MIN_NAME_WITH_ENDING && said.startsWith(it) && ENDING.matches(said.substring(it.length)) }.maxByOrNull { it.length }
        ?: return@mapNotNull null
      val named = words.getOrNull(end)?.let(SURAH_WORD::matches) == true || words.getOrNull(start - 1)?.let(SURAH_WORD::matches) == true
      Match(known.getValue(name), name.length, end, named)
    }
  }

  private fun juz(words: List<String>): String? {
    val at = words.indexOfFirst(JUZ_WORD::matches)
    if (at < 0) return null
    val numbers = numbers(words).filter { it.value in 1..30 }
    return (numbers.firstOrNull { it.end == at } ?: numbers.firstOrNull { it.start == at + 1 })?.let { "j:${it.value}" }
  }

  /** "36. sure", "surah 36" */
  private fun surahByNumber(words: List<String>): String? {
    val at = words.indexOfFirst(SURAH_WORD::matches)
    if (at < 0) return null
    val numbers = numbers(words).filter { it.value in 1..114 }
    val surah = (numbers.firstOrNull { it.end == at && words[it.start] != "bir" } ?: numbers.firstOrNull { it.start == at + 1 })?.value ?: return null
    return "s:$surah"
  }

  private class Number(val value: Int, val start: Int, val end: Int)

  /** The numbers said, in digits or in Turkish words ("iki yüz elli beş") */
  private fun numbers(words: List<String>): List<Number> {
    val result = mutableListOf<Number>()
    var i = 0
    while (i < words.size) {
      val start = i
      val digits = words[i].takeWhile { it.isDigit() }
      if (digits.isNotEmpty()) {
        digits.toIntOrNull()?.let { result.add(Number(it, start, start + 1)) }
        i++
        continue
      }
      var total = 0
      // Each word must be smaller in place than the one before it, so "iki üç" stays two numbers
      var place = Int.MAX_VALUE
      while (i < words.size) {
        val value = NUMBER_WORDS[words[i]] ?: break
        val wordPlace = if (value >= 100) 100 else if (value >= 10) 10 else 1
        if (value == 100 && total in 1..9) total *= 100
        else if (wordPlace < place) total += value
        else break
        place = wordPlace
        i++
      }
      if (i > start) result.add(Number(total, start, i)) else i++
    }
    return result
  }
}

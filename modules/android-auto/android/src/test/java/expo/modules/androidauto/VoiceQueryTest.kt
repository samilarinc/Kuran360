package expo.modules.androidauto

import org.junit.Assert.assertEquals
import org.junit.Test

class VoiceQueryTest {
  private fun check(vararg cases: Pair<String, String?>) =
    cases.forEach { (query, id) -> assertEquals(query, id, VoiceQuery.target(query)) }

  @Test
  fun surahs() = check(
    "Yasin suresini oku" to "s:36", "Ya Sin" to "s:36", "Yâsîn" to "s:36", "Yasini oku" to "s:36", "YASİN SURESİ" to "s:36",
    "Ali İmran suresi" to "s:3", "Al-i İmran" to "s:3", "Âl-i İmrân" to "s:3", "Mülk'ü aç" to "s:67", "En'am suresi" to "s:6", "Kâf suresi" to "s:50",
    "Kafirun" to "s:109", "Nasr suresi" to "s:110", "Nas" to "s:114", "Saffat" to "s:37", "Saf suresi" to "s:61", "Müzemmil suresi" to "s:73",
    "Surah Al-Baqarah" to "s:2", "play surah yaseen" to "s:36", "36. sure" to "s:36", "surah 36" to "s:36",
    "Muhammed Minşevi Yasin suresi" to "s:36",
  )

  @Test
  fun verses() = check(
    "Bakara 255" to "v:2:255", "Bakara suresi 255. ayet" to "v:2:255", "Bakara'nın 5. ayeti" to "v:2:5", "Bakara iki yüz elli beş" to "v:2:255",
    "Ayetel Kürsi" to "v:2:255", "Ayet-el Kürsi'yi oku" to "v:2:255", "Amenerrasulü" to "v:2:285", "Yasin 200" to "s:36",
  )

  @Test
  fun juz() = check("3. cüz" to "j:3", "cüz 30" to "j:30", "otuzuncu cüzü oku" to "j:30", "yirmi üçüncü cüz" to "j:23", "Amme cüzü" to "j:30", "juz 5" to "j:5")

  @Test
  fun appName() = check(
    "Kuran360'ta Yasin suresini oku" to "s:36", "Kur'an 360'da Bakara" to "s:2", "Kuran360 Dev'de Yasin suresini oku" to "s:36",
    "kuran 360 ta 3. cüz" to "j:3", "Kuran360" to null,
  )

  @Test
  fun nothingRecognised() = check("" to null, "bir şeyler çal" to null, "bir sure oku" to null, "benim için Kuran oku" to null, "nasıl yapılır" to null)

  @Test
  fun namesInTheAppsLanguage() {
    val english = listOf("The Opening", "The Cow")
    assertEquals("s:2", VoiceQuery.target("play the cow", english))
  }
}

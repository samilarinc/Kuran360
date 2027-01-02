package expo.modules.prayernotification

import java.time.Instant
import java.util.TimeZone
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

/** The same moments as in tests/unit/prayerPlace.test.ts, on a phone in Istanbul */
class PrayerDaysTest {
  private val phoneZone = TimeZone.getDefault()

  @Before
  fun inIstanbul() = TimeZone.setDefault(TimeZone.getTimeZone("Europe/Istanbul"))

  @After
  fun back() = TimeZone.setDefault(phoneZone)

  private fun millis(instant: String) = Instant.parse(instant).toEpochMilli()

  /** A day of the config; its instants are `hoursBehind` UTC, or left out as older versions did */
  private fun day(date: String, times: String, hoursBehind: Int? = null, fasting: Boolean = false): String {
    val clock = times.split(" ")
    val at = hoursBehind?.let { behind ->
      clock.map { time ->
        val (hours, minutes) = time.split(":").map { it.toInt() }
        millis("${date}T00:00:00Z") + ((hours + behind) * 60 + minutes) * 60_000L
      }
    }
    return """{ "date": "$date", "times": ${clock.map { "\"$it\"" }}, "info": "", "ramadan": false, "fasting": $fasting${at?.let { ", \"at\": $it" }.orEmpty()} }"""
  }

  private fun config(vararg days: String) = PrayerNotifier.parseConfig(
    """{ "location": "x", "untilFormat": "%s", "labels": ["0", "1", "2", "3", "4", "5"], "cuma": { "silence": 60 },
      "fastingUntil": { "sahur": "sahur", "iftar": "iftar" }, "days": [${days.joinToString()}] }""",
  )

  /** At UTC-8 in June; yatsı comes after midnight */
  private val anchorage = config(
    day("2027-06-01", "03:39 04:36 13:57 18:33 23:25 24:21", 8),
    day("2027-06-02", "03:36 04:34 13:57 18:34 23:27 24:22", 8, fasting = true),
    day("2027-06-03", "03:34 04:33 13:58 18:35 23:28 24:24", 8),
  )

  @Test
  fun aYatsiAfterMidnightKeepsItsDay() {
    val before = computeState(anchorage, millis("2027-06-02T08:10:00Z"))!!
    assertEquals(listOf("2027-06-01", "2027-06-01", 4, 5), listOf(before.day.date, before.currentDate, before.currentIndex, before.nextIndex))
    assertEquals("00:21", before.day.times[5])
    assertEquals(millis("2027-06-02T08:21:00Z"), before.nextAt)
    assertEquals(before.nextAt, before.refreshAt)
  }

  @Test
  fun afterItTheNewDayIsShown() {
    val after = computeState(anchorage, millis("2027-06-02T08:21:00Z"))!!
    assertEquals(listOf("2027-06-02", "2027-06-01", 5, 0), listOf(after.day.date, after.currentDate, after.currentIndex, after.nextIndex))
    assertEquals(millis("2027-06-02T11:36:00Z"), after.nextAt)
    assertEquals("sahur", PrayerNotifier.untilTitle(anchorage, after))
  }

  private val istanbul = arrayOf("2027-01-01", "2027-01-02", "2027-01-03")

  @Test
  fun aConfigWithoutInstantsGoesByThePhonesClock() {
    val config = config(*istanbul.map { day(it, "06:50 08:21 13:13 15:33 17:54 19:20") }.toTypedArray())
    val evening = computeState(config, millis("2027-01-02T18:00:00Z"))!! // 21:00
    assertEquals(listOf("2027-01-02", "2027-01-02", 5, 0), listOf(evening.day.date, evening.currentDate, evening.currentIndex, evening.nextIndex))
    assertEquals(millis("2027-01-02T21:00:00Z"), evening.refreshAt)
    val night = computeState(config, millis("2027-01-02T22:00:00Z"))!! // 01:00
    assertEquals(listOf("2027-01-03", "2027-01-02", 5, 0), listOf(night.day.date, night.currentDate, night.currentIndex, night.nextIndex))
    assertNull(computeState(config, millis("2027-01-03T18:00:00Z")))
    assertNull(computeState(config, millis("2026-12-30T12:00:00Z")))
  }

  @Test
  fun theNextAlertCanBeAWeekOff() {
    val dates = (0..14).map { plusDays("2027-01-01", it) }
    val config = config(*dates.map { day(it, "06:50 08:21 13:13 15:33 17:54 19:20", -3) }.toTypedArray())
    fun next(from: String) = soonest(daysFrom(config, millis(from)), { at: Long -> at }) { day ->
      listOf(day.at(OGLE)).filter { day.isFriday && it > millis(from) }
    }
    assertEquals(millis("2027-01-08T10:13:00Z"), next("2027-01-01T10:13:00Z"))
    assertEquals(millis("2027-01-15T10:13:00Z"), next("2027-01-08T12:00:00Z"))
    assertNull(next("2027-01-15T12:00:00Z"))
    // An alert 240 minutes before the imsak of the 2nd comes before a yatsı at 24:21
    val night = soonest(daysFrom(anchorage, millis("2027-06-02T07:30:00Z")), { at: Long -> at }) { day ->
      listOf(day.at(IMSAK) - 240 * 60_000L, day.at(YATSI)).filter { it > millis("2027-06-02T07:30:00Z") }
    }
    assertEquals(millis("2027-06-02T07:36:00Z"), night)
  }

  @Test
  fun anotherZoneGoesByThePlacesDate() {
    TimeZone.setDefault(TimeZone.getTimeZone("Pacific/Honolulu"))
    val config = config(*istanbul.map { day(it, "06:50 08:21 13:13 15:33 17:54 19:20", -3) }.toTypedArray())
    val state = computeState(config, millis("2027-01-02T05:00:00Z"))!! // the 1st, 19:00 on the phone
    assertEquals(listOf("2027-01-02", 0, 1), listOf(state.day.date, state.currentIndex, state.nextIndex))
    val alarm = MorningAlarm(beforeSunrise = false, minutes = 10, sound = "alarm", vibrate = true, snooze = 10)
    assertEquals(millis("2027-01-02T04:00:00Z") to "2027-01-02", nextRing(config, alarm, millis("2027-01-02T03:55:00Z"), "2027-01-01"))
    assertEquals("2027-01-03", nextRing(config, alarm, millis("2027-01-02T03:55:00Z"), "2027-01-02")?.second)
    // 1 January 2027 is a Friday, öğle at 10:13 UTC
    assertEquals("2027-01-01", silencedFriday(config, millis("2027-01-01T10:13:00Z"))?.date)
    assertNull(silencedFriday(config, millis("2027-01-01T11:13:00Z")))
    assertNull(silencedFriday(config, millis("2027-01-02T10:13:00Z")))
  }
}

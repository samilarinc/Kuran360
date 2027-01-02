package expo.modules.prayernotification

import java.util.Calendar
import java.util.Locale

private const val MINUTE_MS = 60_000L
private const val DAY_MINUTES = 24 * 60

/** One day of the config, by the date at the place the times are for: the phone may be in another time zone. */
internal class Day(
  /** "yyyy-MM-dd" */
  val date: String,
  /** The six times as JS sends them: hours of 24 and over are the next date's */
  private val clock: List<String>,
  /** Their epoch millis; null in a config saved by an older version, whose times are on the phone's clock */
  private val instants: List<Long>?,
  /** The date line shown under the times */
  val info: String,
  val ramadan: Boolean,
  /** A fasting day: Ramadan, or fasting mode on */
  val fasting: Boolean,
) {
  /** The six times to show: "00:39" for "24:39" */
  val times = clock.map { shownTime(it) }

  /** Epoch millis of a prayer time */
  fun at(index: Int): Long = instants?.get(index) ?: PrayerNotifier.timeOn(parseDay(date), clock[index])

  /** The place's midnights before and after the day, told from its first and its last time */
  val start get() = at(IMSAK) - minutesOf(clock[IMSAK]) * MINUTE_MS
  val end get() = at(YATSI) + (DAY_MINUTES - minutesOf(clock[YATSI])) * MINUTE_MS

  val isFriday get() = parseDay(date).get(Calendar.DAY_OF_WEEK) == Calendar.FRIDAY
}

private fun minutesOf(time: String): Int {
  val (hours, minutes) = time.split(":").map { it.trim().toInt() }
  return hours * 60 + minutes
}

internal fun shownTime(time: String): String {
  val minutes = minutesOf(time)
  return if (minutes < DAY_MINUTES) time else "%02d:%02d".format(Locale.ROOT, minutes / 60 - 24, minutes % 60)
}

/** Midnight of a "yyyy-MM-dd" date on the phone's clock */
internal fun parseDay(day: String): Calendar {
  val (y, m, d) = day.split("-").map { it.toInt() }
  return Calendar.getInstance().apply { clear(); set(y, m - 1, d) }
}

internal fun plusDays(day: String, days: Int) = PrayerNotifier.dateKey(parseDay(day).apply { add(Calendar.DAY_OF_MONTH, days) })

/** The place's yesterday to the day after its tomorrow, in order; its date is at most one off the phone's */
internal fun daysNear(config: Config, now: Long): List<Day> =
  (-2..3).mapNotNull { config.days[PrayerNotifier.dateKey(PrayerNotifier.startOfDay(now, it))] }

/** Every day from the place's yesterday on, in order */
internal fun daysFrom(config: Config, now: Long): List<Day> {
  val first = PrayerNotifier.dateKey(PrayerNotifier.startOfDay(now, -2))
  return config.days.values.filter { it.date >= first }.sortedBy { it.date }
}

/** The soonest of what `of` finds for the days: on the first day that has any, or before it on the next (sahur can come before a late yatsı) */
internal fun <T : Any> soonest(days: List<Day>, at: (T) -> Long, of: (Day) -> List<T>): T? {
  val first = days.indexOfFirst { of(it).isNotEmpty() }
  if (first < 0) return null
  return days.drop(first).take(2).flatMap(of).minByOrNull(at)
}

/** What the ongoing notification and the widgets show at a given moment. */
internal class State(
  /** The day whose times are shown: until a yatsı after midnight comes still the one it belongs to */
  val day: Day,
  /** Date the current prayer belongs to: before imsak it is still the previous night's yatsı */
  val currentDate: String,
  val currentIndex: Int,
  /** The day the next prayer belongs to: after yatsı already the one after `day` */
  val nextDay: Day,
  val nextIndex: Int,
  val inKerahat: Boolean,
  /** When they have to be rebuilt: the next prayer time, kerahat boundary or midnight (the place's or the phone's). */
  val refreshAt: Long,
) {
  val nextAt = nextDay.at(nextIndex)
}

/** Null when there are no times for now. Same as getPrayerStatus in src/services/prayerTimes.ts and computePrayerState in PrayerCore.swift. */
internal fun computeState(config: Config, now: Long): State? {
  val nextDay = daysNear(config, now).firstOrNull { it.at(YATSI) > now } ?: return null
  val nextIndex = (IMSAK..YATSI).first { nextDay.at(it) > now }
  val dateBefore = plusDays(nextDay.date, -1)
  val dayBefore = config.days[dateBefore]
  val midnight = dayBefore?.end ?: nextDay.start
  val day = (if (nextIndex > IMSAK || now >= midnight) nextDay else dayBefore) ?: return null

  val kerahat = kerahatWindows(config, day)
  val changes = kerahat.flatMap { listOf(it.first, it.last + 1) } +
    listOf(nextDay.at(nextIndex), midnight, PrayerNotifier.startOfDay(now, 1).timeInMillis)
  return State(
    day = day,
    currentDate = if (nextIndex == IMSAK) dateBefore else nextDay.date,
    currentIndex = if (nextIndex == IMSAK) YATSI else nextIndex - 1,
    nextDay = nextDay,
    nextIndex = nextIndex,
    inKerahat = kerahat.any { now in it },
    refreshAt = changes.filter { it > now }.min(),
  )
}

/** Kerahat windows of a day: after güneş, before öğle (istiva) and before akşam. */
private fun kerahatWindows(config: Config, day: Day): List<LongRange> {
  if (config.texts.kerahat.isEmpty()) return emptyList()
  val (gunes, ogle, aksam) = listOf(GUNES, OGLE, AKSAM).map { day.at(it) }
  return listOf(
    gunes until gunes + config.kerahatAfterSunrise * MINUTE_MS,
    ogle - config.kerahatBeforeOgle * MINUTE_MS until ogle,
    aksam - config.kerahatBeforeAksam * MINUTE_MS until aksam,
  ).filter { !it.isEmpty() }
}

/** The ring time of the day's morning alarm: imsak + minutes, or güneş - minutes. */
private fun ringAt(day: Day, alarm: MorningAlarm) =
  if (alarm.beforeSunrise) day.at(GUNES) - alarm.minutes * MINUTE_MS else day.at(IMSAK) + alarm.minutes * MINUTE_MS

/** The first morning's ring after `from`, with its date; skips the morning that already rang. */
internal fun nextRing(config: Config, alarm: MorningAlarm, from: Long, lastDate: String?): Pair<Long, String>? =
  daysNear(config, from).filter { it.date != lastDate }.map { ringAt(it, alarm) to it.date }.firstOrNull { it.first > from }

/** The Friday whose silence window (`cumaSilence` minutes from öğle) `now` is in, or null */
internal fun silencedFriday(config: Config, now: Long): Day? =
  daysNear(config, now).firstOrNull { it.isFriday && now in it.at(OGLE) until it.at(OGLE) + config.cumaSilence * MINUTE_MS }

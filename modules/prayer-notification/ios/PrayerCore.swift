import Foundation

// Shared by the PrayerNotification module and the PrayerWidgets extension (targets/prayer-widgets links
// this same file), so both read the stored times the same way. A Swift port of the parsing and state
// parts of PrayerNotifier.kt / PrayerDays.kt / PrayerWidgets.kt: keep them in step.

/// Number of prayer times in a day: imsak, güneş, öğle, ikindi, akşam, yatsı.
let PRAYER_COUNT = 6
let PRAYER_IMSAK = 0
let PRAYER_GUNES = 1
let PRAYER_OGLE = 2
let PRAYER_AKSAM = 4
let PRAYER_YATSI = 5

/// The App Group shared by the app and the widget extension (see app.config.js and targets/prayer-widgets).
let PRAYER_APP_GROUP = "group.com.kuran360"

/// Keys in the App Group's UserDefaults, read by the widgets.
enum PrayerWidgetKeys {
  /// The times the widgets show (location, labels and days, as in the notification config)
  static let data = "prayer_widgets.data"
  /// The verses the verse widgets show (see syncVerseWidget in src/services/widgets.ts)
  static let verses = "prayer_widgets.verses"
  /// Position in the verse pool; grows by one per prayer time or tap and wraps around the pool
  static let verseIndex = "prayer_widgets.verse_index"
  /// The prayer time ("yyyy-MM-dd:index") the verse was last changed for
  static let versePeriod = "prayer_widgets.verse_period"
  /// When the verse period was last checked (epoch millis); the widget counts the prayer times passed since then
  static let versePeriodAt = "prayer_widgets.verse_period_at"
}

enum PrayerCoreError: Error {
  case invalid(String)
}

private let MINUTE_MS: Int64 = 60_000
private let DAY_MINUTES = 24 * 60

/// One day of the config, by the date at the place the times are for: the phone may be in another time zone.
struct PrayerDay {
  /// "yyyy-MM-dd"
  let date: String
  /// The date line shown under the times
  let info: String
  let ramadan: Bool
  /// A fasting day: Ramadan, or fasting mode on
  let fasting: Bool
  /// The six times to show: "00:39" for "24:39"
  let times: [String]
  /// The six times as JS sends them: hours of 24 and over are the next date's
  private let clock: [String]
  /// Their epoch millis; nil in a config saved by an older version, whose times are on the phone's clock
  private let instants: [Int64]?

  init(date: String, clock: [String], instants: [Int64]?, info: String, ramadan: Bool, fasting: Bool) {
    self.date = date
    self.info = info
    self.ramadan = ramadan
    self.fasting = fasting
    self.clock = clock
    self.instants = instants
    times = clock.map(shownPrayerTime)
  }

  var hasInstants: Bool { instants != nil }

  /// Epoch millis of a prayer time
  func at(_ index: Int) -> Int64 { instants?[index] ?? PrayerTime.timeOn(PrayerTime.parseDay(date), clock[index]) }

  /// The place's midnights before and after the day, told from its first and its last time
  var start: Int64 { at(PRAYER_IMSAK) - Int64(minutesOf(clock[PRAYER_IMSAK])) * MINUTE_MS }
  var end: Int64 { at(PRAYER_YATSI) + Int64(DAY_MINUTES - minutesOf(clock[PRAYER_YATSI])) * MINUTE_MS }

  var isFriday: Bool { PrayerTime.calendar.component(.weekday, from: PrayerTime.parseDay(date)) == 6 }
}

private func minutesOf(_ time: String) -> Int {
  let parts = time.split(separator: ":").map { Int($0.trimmingCharacters(in: .whitespaces)) ?? 0 }
  return (parts.first ?? 0) * 60 + (parts.count > 1 ? parts[1] : 0)
}

private func shownPrayerTime(_ time: String) -> String {
  let minutes = minutesOf(time)
  return minutes < DAY_MINUTES ? time : String(format: "%02d:%02d", minutes / 60 - 24, minutes % 60)
}

/// The countdown's titles on fasting days: to imsak as sahur, to akşam as iftar; full and short ("İftara kalan", "İftara").
struct PrayerFastingUntil {
  let sahur: String
  let iftar: String
  let sahurShort: String
  let iftarShort: String
}

/// A kandil or blessed-day reminder, due at epoch millis `at`, with its translated title and text.
struct PrayerReminder {
  let at: Int64
  let title: String
  let text: String
}

/// Texts from JS, already translated; `%1` is replaced with a prayer's name, `%2` with minutes.
struct PrayerTexts {
  let alertAt: String
  let alertBefore: String
  let cuma: String
  let kaza: String
  let sahur: String
  let iftar: String
  let prayed: String
  let notPrayed: String
  let madeUp: String
  /// The fasting question's buttons on the iftar alert ("Tuttum" / "Tutmadım")
  var fasted: String = ""
  var notFasted: String = ""
  let kerahat: String
  /// Prayer names in kaza texts ("Sabah" instead of "İmsak")
  let kazaLabels: [String]
}

struct PrayerConfig {
  let location: String
  let labels: [String]
  let untilFormat: String
  /// Sahur and iftar titles for the countdown on fasting days; nil in a config saved before they existed
  var fastingUntil: PrayerFastingUntil? = nil
  let ongoing: Bool
  /// Per prayer: alert when its time begins
  let alertAt: [Bool]
  /// Per prayer: also alert this many minutes before (0 = no)
  let alertBefore: [Int]
  /// Per prayer: "default", "vibrate", "silent" or a file name in Library/Sounds
  let alertSound: [String]
  /// Fridays: remind this many minutes before öğle (0 = off)
  let cumaBefore: Int
  let kaza: Bool
  let fastingRamadan: Bool
  let fastingMode: Bool
  let sahurBefore: Int
  let iftar: Bool
  let kerahatAfterSunrise: Int
  let kerahatBeforeOgle: Int
  let kerahatBeforeAksam: Int
  let texts: PrayerTexts
  let days: [String: PrayerDay]
  /// Kandil nights and blessed days, soonest first; not tied to the prayer times
  let reminders: [PrayerReminder]

  /// JS sends the instants with every day or, in a config saved by an older version, with none
  var hasInstants: Bool { days.values.first?.hasInstants ?? false }
}

/// What the countdown shows at a given moment.
struct PrayerState {
  /// The day whose times are shown: until a yatsı after midnight comes still the one it belongs to
  let day: PrayerDay
  /// Date the current prayer belongs to: before imsak it is still the previous night's yatsı
  let currentDate: String
  let currentIndex: Int
  /// The day the next prayer belongs to: after yatsı already the one after `day`
  let nextDay: PrayerDay
  let nextIndex: Int
  let inKerahat: Bool
  /// When the display has to change: the next prayer time, kerahat boundary or midnight, the place's or the phone's (epoch millis).
  let refreshAt: Int64

  /// Epoch millis
  var nextAt: Int64 { nextDay.at(nextIndex) }
}

// MARK: - JSON helpers mirroring org.json's opt* defaults

private func optBool(_ obj: [String: Any]?, _ key: String, _ fallback: Bool = false) -> Bool {
  (obj?[key] as? NSNumber)?.boolValue ?? fallback
}

private func optInt(_ obj: [String: Any]?, _ key: String) -> Int {
  (obj?[key] as? NSNumber)?.intValue ?? 0
}

private func optString(_ obj: [String: Any]?, _ key: String, _ fallback: String = "") -> String {
  if let value = obj?[key] as? String { return value }
  if let value = obj?[key], !(value is NSNull) { return "\(value)" }
  return fallback
}

private func stringArray(_ value: Any?) -> [String]? {
  guard let array = value as? [Any] else { return nil }
  return array.map { ($0 as? String) ?? "\($0)" }
}

func parseJsonObject(_ json: String) throws -> [String: Any] {
  guard let data = json.data(using: .utf8),
        let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
    throw PrayerCoreError.invalid("Not a JSON object")
  }
  return obj
}

/// Parses the notification config, or the widgets' times part of it (the rest is optional).
func parsePrayerConfig(_ json: String) throws -> PrayerConfig {
  let obj = try parseJsonObject(json)
  guard let labels = stringArray(obj["labels"]), labels.count == PRAYER_COUNT else {
    throw PrayerCoreError.invalid("Expected \(PRAYER_COUNT) labels")
  }
  guard let daysArr = obj["days"] as? [[String: Any]] else { throw PrayerCoreError.invalid("No days") }
  var days: [String: PrayerDay] = [:]
  for d in daysArr {
    guard let date = d["date"] as? String, let times = stringArray(d["times"]), times.count == PRAYER_COUNT else {
      throw PrayerCoreError.invalid("Expected \(PRAYER_COUNT) times")
    }
    let instants = (d["at"] as? [NSNumber])?.map(\.int64Value)
    guard instants == nil || instants?.count == PRAYER_COUNT else { throw PrayerCoreError.invalid("Expected \(PRAYER_COUNT) instants") }
    days[date] = PrayerDay(
      date: date, clock: times, instants: instants, info: optString(d, "info"), ramadan: optBool(d, "ramadan"), fasting: optBool(d, "fasting"))
  }
  guard let location = obj["location"] as? String, let untilFormat = obj["untilFormat"] as? String else {
    throw PrayerCoreError.invalid("No location")
  }
  let alerts = obj["alerts"] as? [Any]
  func alert(_ i: Int) -> [String: Any]? { (alerts != nil && i < alerts!.count) ? alerts![i] as? [String: Any] : nil }
  let texts = obj["texts"] as? [String: Any]
  let kazaLabels = stringArray(texts?["kazaLabels"])
  let cuma = obj["cuma"] as? [String: Any]
  let kaza = obj["kaza"] as? [String: Any]
  let fasting = obj["fasting"] as? [String: Any]
  let fastingUntil = (obj["fastingUntil"] as? [String: Any]).map {
    PrayerFastingUntil(
      sahur: optString($0, "sahur"), iftar: optString($0, "iftar"), sahurShort: optString($0, "sahurShort"), iftarShort: optString($0, "iftarShort"))
  }
  let kerahat = obj["kerahat"] as? [String: Any]
  let reminders = ((obj["reminders"] as? [[String: Any]]) ?? []).compactMap { r -> PrayerReminder? in
    guard let at = r["at"] as? NSNumber, let title = r["title"] as? String else { return nil }
    return PrayerReminder(at: at.int64Value, title: title, text: optString(r, "text"))
  }
  return PrayerConfig(
    location: location,
    labels: labels,
    untilFormat: untilFormat,
    fastingUntil: fastingUntil,
    ongoing: optBool(obj, "ongoing", true),
    alertAt: (0..<PRAYER_COUNT).map { optBool(alert($0), "atTime") },
    alertBefore: (0..<PRAYER_COUNT).map { optInt(alert($0), "before") },
    alertSound: (0..<PRAYER_COUNT).map { let s = optString(alert($0), "sound"); return s.isEmpty ? "default" : s },
    cumaBefore: optBool(cuma, "enabled") ? optInt(cuma, "before") : 0,
    kaza: optBool(kaza, "enabled"),
    fastingRamadan: optBool(fasting, "ramadan"),
    fastingMode: optBool(fasting, "mode"),
    sahurBefore: optInt(fasting, "sahurBefore"),
    iftar: optBool(fasting, "iftar"),
    kerahatAfterSunrise: optInt(kerahat, "afterSunrise"),
    kerahatBeforeOgle: optInt(kerahat, "beforeOgle"),
    kerahatBeforeAksam: optInt(kerahat, "beforeAksam"),
    texts: PrayerTexts(
      alertAt: optString(texts, "alertAt", "%1"),
      alertBefore: optString(texts, "alertBefore", "%1 (%2)"),
      cuma: optString(texts, "cuma", "%2"),
      kaza: optString(texts, "kaza", "%1"),
      sahur: optString(texts, "sahur", "%2"),
      iftar: optString(texts, "iftar", "%1"),
      prayed: optString(texts, "prayed", "OK"),
      notPrayed: optString(texts, "notPrayed", "No"),
      madeUp: optString(texts, "madeUp", "OK"),
      fasted: optString(texts, "fasted"),
      notFasted: optString(texts, "notFasted"),
      kerahat: optString(texts, "kerahat"),
      kazaLabels: kazaLabels?.count == PRAYER_COUNT ? kazaLabels! : labels
    ),
    days: days,
    reminders: reminders
  )
}

// MARK: - Dates (local time, epoch millis like the Kotlin code)

enum PrayerTime {
  /// Gregorian in the current time zone, like the app's "yyyy-MM-dd" dates, whatever calendar the phone is set to (Hijri, Buddhist...)
  static var calendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    return calendar
  }

  static func nowMillis() -> Int64 { Int64((Date().timeIntervalSince1970 * 1000).rounded()) }

  static func date(_ millis: Int64) -> Date { Date(timeIntervalSince1970: Double(millis) / 1000) }

  static func millis(_ date: Date) -> Int64 { Int64((date.timeIntervalSince1970 * 1000).rounded()) }

  /// Local midnight of the day holding `millis`, moved by `offsetDays`.
  static func startOfDay(_ millis: Int64, _ offsetDays: Int = 0) -> Date {
    let start = calendar.startOfDay(for: date(millis))
    return offsetDays == 0 ? start : calendar.date(byAdding: .day, value: offsetDays, to: start)!
  }

  static func dateKey(_ day: Date) -> String {
    let c = calendar.dateComponents([.year, .month, .day], from: day)
    return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
  }

  /// Midnight of a "yyyy-MM-dd" date on the phone's clock
  static func parseDay(_ day: String) -> Date {
    let parts = day.split(separator: "-").map { Int($0) ?? 0 }
    guard parts.count == 3 else { return Date(timeIntervalSince1970: 0) }
    return calendar.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) ?? Date(timeIntervalSince1970: 0)
  }

  static func plusDays(_ day: String, _ days: Int) -> String {
    dateKey(calendar.date(byAdding: .day, value: days, to: parseDay(day))!)
  }

  /// Epoch millis of "HH:mm" on the day starting at `dayStart` (local midnight).
  static func timeOn(_ dayStart: Date, _ hhmm: String) -> Int64 {
    let parts = hhmm.split(separator: ":").map { Int($0.trimmingCharacters(in: .whitespaces)) ?? 0 }
    let h = parts.count > 0 ? parts[0] : 0
    let m = parts.count > 1 ? parts[1] : 0
    var components = calendar.dateComponents([.year, .month, .day], from: dayStart)
    components.hour = h
    components.minute = m
    components.second = 0
    return millis(calendar.date(from: components) ?? dayStart)
  }
}

/// Kerahat windows of a day as [start, end) pairs: after güneş, before öğle (istiva) and before akşam.
private func kerahatWindows(_ config: PrayerConfig, _ day: PrayerDay) -> [(Int64, Int64)] {
  if config.texts.kerahat.isEmpty { return [] }
  let gunes = day.at(PRAYER_GUNES)
  let ogle = day.at(PRAYER_OGLE)
  let aksam = day.at(PRAYER_AKSAM)
  return [
    (gunes, gunes + Int64(config.kerahatAfterSunrise) * MINUTE_MS),
    (ogle - Int64(config.kerahatBeforeOgle) * MINUTE_MS, ogle),
    (aksam - Int64(config.kerahatBeforeAksam) * MINUTE_MS, aksam),
  ].filter { $0.1 > $0.0 }
}

/// On a fasting day the countdown to imsak is the time left for sahur and the one to akşam the time to iftar: their
/// title (`short`: the short label), or nil when the countdown runs to another prayer or the day isn't one. The day
/// is the one the countdown runs to, so after yatsı tomorrow's imsak decides.
func prayerFastingUntil(_ config: PrayerConfig, _ state: PrayerState, short: Bool) -> String? {
  guard let labels = config.fastingUntil, state.nextDay.fasting else { return nil }
  let label: String
  switch state.nextIndex {
  case PRAYER_IMSAK: label = short ? labels.sahurShort : labels.sahur
  case PRAYER_AKSAM: label = short ? labels.iftarShort : labels.iftar
  default: return nil
  }
  return label.trimmingCharacters(in: .whitespaces).isEmpty ? nil : label
}

/// The countdown's title: "Akşam vaktine kalan", or "İftara kalan" on a fasting day
func prayerUntilTitle(_ config: PrayerConfig, _ state: PrayerState) -> String {
  prayerFastingUntil(config, state, short: false)
    ?? config.untilFormat.replacingOccurrences(of: "%s", with: config.labels[state.nextIndex])
}

/// The place's yesterday to the day after its tomorrow, in order; its date is at most one off the phone's
private func prayerDaysNear(_ config: PrayerConfig, _ now: Int64) -> [PrayerDay] {
  (-2...3).compactMap { config.days[PrayerTime.dateKey(PrayerTime.startOfDay(now, $0))] }
}

/// The countdown state at `now` (epoch millis); nil when there are no times for now. Same as computeState in PrayerDays.kt.
func computePrayerState(_ config: PrayerConfig, _ now: Int64) -> PrayerState? {
  guard let nextDay = prayerDaysNear(config, now).first(where: { $0.at(PRAYER_YATSI) > now }),
        let nextIndex = (0..<PRAYER_COUNT).first(where: { nextDay.at($0) > now }) else { return nil }
  let dateBefore = PrayerTime.plusDays(nextDay.date, -1)
  let dayBefore = config.days[dateBefore]
  let midnight = dayBefore?.end ?? nextDay.start
  guard let day = nextIndex > PRAYER_IMSAK || now >= midnight ? nextDay : dayBefore else { return nil }

  let kerahat = kerahatWindows(config, day)
  let edges: [Int64] = kerahat.flatMap { [$0.0, $0.1] }
  let changes: [Int64] = edges + [nextDay.at(nextIndex), midnight, PrayerTime.millis(PrayerTime.startOfDay(now, 1))]
  return PrayerState(
    day: day,
    currentDate: nextIndex == PRAYER_IMSAK ? dateBefore : nextDay.date,
    currentIndex: nextIndex == PRAYER_IMSAK ? PRAYER_YATSI : nextIndex - 1,
    nextDay: nextDay,
    nextIndex: nextIndex,
    inKerahat: kerahat.contains { now >= $0.0 && now < $0.1 },
    refreshAt: changes.filter { $0 > now }.min()!
  )
}

// MARK: - Widget verses

enum PrayerVerseMode {
  case prayer, tap, fixed
}

/// A verse as the widgets show it: `ref` ("Bakara, 255") and the translation come from JS, already translated.
struct PrayerWidgetVerse {
  let surah: Int
  let verse: Int
  let ref: String
  let arabic: String
  let meal: String
}

struct PrayerVerseData {
  let mode: PrayerVerseMode
  /// Changes when JS sends a new pool, which starts from its first verse
  let poolId: String
  /// "Tap for a new verse", shown in tap mode
  let hint: String
  /// The verse and combined widgets show the translation without the Arabic
  var mealOnly = false
  let verses: [PrayerWidgetVerse]
}

func parsePrayerVerses(_ json: String) throws -> PrayerVerseData {
  let obj = try parseJsonObject(json)
  guard let arr = obj["verses"] as? [[String: Any]], let modeName = obj["mode"] as? String else {
    throw PrayerCoreError.invalid("No verses")
  }
  let verses = try arr.map { v -> PrayerWidgetVerse in
    guard let surah = v["surah"] as? NSNumber, let verse = v["verse"] as? NSNumber,
          let ref = v["ref"] as? String, let arabic = v["arabic"] as? String, let meal = v["meal"] as? String else {
      throw PrayerCoreError.invalid("Bad verse")
    }
    return PrayerWidgetVerse(surah: surah.intValue, verse: verse.intValue, ref: ref, arabic: arabic, meal: meal)
  }
  let mode: PrayerVerseMode = modeName == "tap" ? .tap : (modeName == "fixed" ? .fixed : .prayer)
  return PrayerVerseData(mode: mode, poolId: optString(obj, "poolId"), hint: optString(obj, "hint"), mealOnly: (obj["mealOnly"] as? Bool) ?? false, verses: verses)
}

/// Index into the pool, wrapped like Math.floorMod.
func prayerFloorMod(_ a: Int, _ n: Int) -> Int {
  let r = a % n
  return r < 0 ? r + n : r
}

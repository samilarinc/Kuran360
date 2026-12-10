import AppIntents
import CoreText
import SwiftUI
import WidgetKit

// The home screen widgets on iOS: a SwiftUI port of PrayerWidgets.kt and its layouts. The times and
// verses come from the app through the App Group (see PrayerWidgetStore in modules/prayer-notification/ios);
// countdowns are timer texts the system ticks on its own, and the timeline has an entry at each prayer
// time, kerahat edge and midnight, which is also when the verse moves on.

// MARK: - Texts (the widget gallery and empty states; everything else comes translated from the app)

private enum WidgetText {
  static var turkish: Bool { Locale.preferredLanguages.first?.hasPrefix("tr") ?? false }

  static var noData: String { turkish ? "Vakitler için Kuran360'ı açın" : "Open Kuran360 to load the prayer times" }
  static var noVerse: String { turkish ? "Ayetler için Kuran360'ı açın" : "Open Kuran360 to load the verses" }
  static var countdownLabel: String { turkish ? "Vakit sayacı" : "Prayer countdown" }
  static var countdownDescription: String { turkish ? "Sıradaki vakit ve ona kalan süre" : "The next prayer and the time left until it" }
  static var timesLabel: String { turkish ? "Vakitler" : "Prayer times" }
  static var timesDescription: String { turkish ? "Bugünün altı vakti ve sıradakine kalan süre" : "Today's six prayer times and the time left until the next" }
  static var verseLabel: String { turkish ? "Ayet" : "Verse" }
  static var verseDescription: String {
    turkish ? "Arapçası ve mealiyle bir ayet; her vakitte, dokununca ya da sabit" : "A verse in Arabic with its translation; each prayer time, on tap or fixed"
  }
  static var combinedLabel: String { turkish ? "Vakitler ve ayet" : "Prayer times and verse" }
  static var combinedDescription: String { turkish ? "Üstte vakitler ve geri sayım, altta bir ayet" : "The prayer times and countdown on top, a verse below" }
  static var combinedMealLabel: String { turkish ? "Vakitler ve meal" : "Prayer times and translation" }
  static var combinedMealDescription: String {
    turkish ? "Üstte vakitler ve geri sayım, altta bir ayetin meali" : "The prayer times and countdown on top, a verse's translation below"
  }
  static var nextVerse: String { turkish ? "Yeni ayet" : "New verse" }

  /// Shown in the widget gallery before the app has sent anything
  static var previewLabels: [String] {
    turkish ? ["İmsak", "Güneş", "Öğle", "İkindi", "Akşam", "Yatsı"] : ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"]
  }
  static var previewUntil: String { turkish ? "%s vaktine kalan" : "%s in" }
  static var previewMeal: String { turkish ? "Rahmân ve Rahîm olan Allah'ın adıyla." : "In the name of Allah, the Most Gracious, the Most Merciful." }
  static var previewRef: String { turkish ? "Fatiha, 1" : "Al-Fatiha, 1" }
}

// MARK: - Colors (as in res/values/colors.xml and values-night: the app's paper or binding green-black, with gilding)

private struct WidgetColors {
  let background: Color
  let text: Color
  let secondary: Color
  let meal: Color
  let hint: Color
  let divider: Color
  /// Gilding: the countdown, the current prayer's rule and the verse reference
  let accent: Color

  private static func rgb(_ hex: UInt32, _ opacity: Double = 1) -> Color {
    Color(
      red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255,
      opacity: opacity)
  }

  static func of(_ scheme: ColorScheme) -> WidgetColors {
    scheme == .dark
      ? WidgetColors(
        background: rgb(0x0E1512),
        text: rgb(0xE6EAE5),
        secondary: rgb(0x9AA69F),
        meal: rgb(0xCBD3CD),
        hint: rgb(0x7F8B84),
        divider: rgb(0xD2A857, 0.25),
        accent: rgb(0xD2A857))
      : WidgetColors(
        background: rgb(0xFAFBF7),
        text: rgb(0x1B2420),
        secondary: rgb(0x5D6862),
        meal: rgb(0x2C3832),
        hint: rgb(0x8A948E),
        divider: rgb(0x966B22, 0.3),
        accent: rgb(0x966B22))
  }
}

// MARK: - Fonts (the same files as the Android widgets' res/font)

/// Scheherazade New for the Arabic and Lora for the translation. The .ttf files sit next to this file,
/// so they're in the extension's bundle; they're registered for the process here instead of in Info.plist,
/// which @bacons/apple-targets writes.
private enum WidgetFonts {
  private static let registered: Void = {
    for name in ["widget_arabic", "widget_meal"] {
      if let url = Bundle.main.url(forResource: name, withExtension: "ttf") {
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
      }
    }
  }()

  static func arabic(_ size: CGFloat) -> Font {
    _ = registered
    return .custom("ScheherazadeNew-Regular", fixedSize: size)
  }

  static func meal(_ size: CGFloat) -> Font {
    _ = registered
    return .custom("Lora-Regular", fixedSize: size)
  }
}

// MARK: - Data

private var sharedDefaults: UserDefaults { UserDefaults(suiteName: PRAYER_APP_GROUP) ?? .standard }

/// Today's times at an entry's moment; nil when the app hasn't sent them or the year's data ran out.
struct WidgetTimes {
  let config: PrayerConfig
  let state: PrayerState
}

struct PrayerEntry: TimelineEntry {
  let date: Date
  let times: WidgetTimes?
  let verseData: PrayerVerseData?
  let verse: PrayerWidgetVerse?
}

private func loadConfig() -> PrayerConfig? {
  sharedDefaults.string(forKey: PrayerWidgetKeys.data).flatMap { try? parsePrayerConfig($0) }
}

private func loadVerses() -> PrayerVerseData? {
  sharedDefaults.string(forKey: PrayerWidgetKeys.verses).flatMap { try? parsePrayerVerses($0) }
}

private func period(_ state: PrayerState) -> String { "\(state.currentDate):\(state.currentIndex)" }

/// Sample data for the widget gallery.
private func previewEntry() -> PrayerEntry {
  let today = PrayerTime.dateKey(PrayerTime.startOfDay(PrayerTime.nowMillis()))
  let times = ["05:30", "07:01", "13:05", "16:12", "18:44", "20:08"]
  let json: [String: Any] = [
    "location": "İstanbul",
    "labels": WidgetText.previewLabels,
    "untilFormat": WidgetText.previewUntil,
    "days": [["date": today, "times": times, "info": ""]],
  ]
  let data = (try? JSONSerialization.data(withJSONObject: json)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
  let now = Date()
  let config = try? parsePrayerConfig(data)
  let state = config.flatMap { computePrayerState($0, PrayerTime.millis(now)) }
  let verse = PrayerWidgetVerse(surah: 1, verse: 1, ref: WidgetText.previewRef, arabic: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", meal: WidgetText.previewMeal)
  return PrayerEntry(
    date: now,
    times: config.flatMap { c in state.map { WidgetTimes(config: c, state: $0) } },
    verseData: PrayerVerseData(mode: .fixed, poolId: "", hint: "", verses: [verse]),
    verse: verse)
}

struct PrayerProvider: TimelineProvider {
  func placeholder(in context: Context) -> PrayerEntry { previewEntry() }

  func getSnapshot(in context: Context, completion: @escaping (PrayerEntry) -> Void) {
    if context.isPreview {
      completion(previewEntry())
    } else {
      completion(buildEntries(save: false).first ?? previewEntry())
    }
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<PrayerEntry>) -> Void) {
    let entries = buildEntries(save: true)
    // Without times the app has to send new ones; it reloads the widgets when it does
    completion(Timeline(entries: entries, policy: entries.count > 1 ? .atEnd : .never))
  }

  /**
   * An entry now and at each later change (prayer time, kerahat edge, midnight) for about a day. In
   * prayer mode the verse moves on once each time a new prayer time comes in, counted from the last
   * stored check, so every reload continues where the shown entries left off.
   */
  private func buildEntries(save: Bool) -> [PrayerEntry] {
    let defaults = sharedDefaults
    let now = PrayerTime.nowMillis()
    let config = loadConfig()
    let verseData = loadVerses()
    var index = defaults.integer(forKey: PrayerWidgetKeys.verseIndex)
    var lastPeriod = defaults.string(forKey: PrayerWidgetKeys.versePeriod)

    if verseData?.mode == .prayer, let config {
      // Catch up on the prayer times passed since the last check
      let storedAt = defaults.object(forKey: PrayerWidgetKeys.versePeriodAt) as? NSNumber
      var t = min(storedAt?.int64Value ?? now, now)
      var steps = 0
      while steps < 500, let state = computePrayerState(config, t) {
        let p = period(state)
        if p != lastPeriod {
          // The first check after a new pool only notes the prayer time; the pool starts from its first verse
          if lastPeriod != nil { index += 1 }
          lastPeriod = p
        }
        if state.refreshAt > now { break }
        t = state.refreshAt
        steps += 1
      }
      if steps >= 500, let state = computePrayerState(config, now) { lastPeriod = period(state) }
      if save {
        defaults.set(index, forKey: PrayerWidgetKeys.verseIndex)
        defaults.set(lastPeriod, forKey: PrayerWidgetKeys.versePeriod)
        defaults.set(NSNumber(value: now), forKey: PrayerWidgetKeys.versePeriodAt)
      }
    }

    func verse(_ i: Int) -> PrayerWidgetVerse? {
      guard let verses = verseData?.verses, !verses.isEmpty else { return nil }
      return verses[prayerFloorMod(i, verses.count)]
    }

    var entries: [PrayerEntry] = []
    var t = now
    while entries.count < 40 {
      let state = config.flatMap { computePrayerState($0, t) }
      if verseData?.mode == .prayer, let state, period(state) != lastPeriod {
        if lastPeriod != nil { index += 1 }
        lastPeriod = period(state)
      }
      let times = config.flatMap { c in state.map { WidgetTimes(config: c, state: $0) } }
      entries.append(PrayerEntry(date: PrayerTime.date(t), times: times, verseData: verseData, verse: verse(index)))
      guard let state, t - now < 26 * 3_600_000 else { break }
      t = state.refreshAt
    }
    return entries
  }
}

/// The verse widgets' "new verse" button (tap mode): moves the pool on; WidgetKit reloads the widgets after it.
struct NextVerseIntent: AppIntent {
  static let title: LocalizedStringResource = "New verse"

  func perform() async throws -> some IntentResult {
    let defaults = sharedDefaults
    defaults.set(defaults.integer(forKey: PrayerWidgetKeys.verseIndex) + 1, forKey: PrayerWidgetKeys.verseIndex)
    return .result()
  }
}

// MARK: - Views

/// Opens the app at `path` ("prayer-times", "surah/2/verse/255"), which React Native hands to JS as a link.
private func appURL(_ path: String) -> URL { URL(string: "kuran360://\(path)")! }

private struct Countdown: View {
  let entry: PrayerEntry
  let state: PrayerState

  var body: some View {
    let end = max(PrayerTime.date(state.nextAt), entry.date)
    Text(timerInterval: entry.date...end, countsDown: true)
      .monospacedDigit()
  }
}

/// The countdown widget: the next prayer's name and the gilded countdown, both sized from the widget, so
/// they keep growing with it and stay readable for people with weak eyesight.
private struct CountdownView: View {
  let entry: PrayerEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let colors = WidgetColors.of(scheme)
    GeometryReader { geo in
      let size = min(geo.size.height, geo.size.width * 0.6)
      VStack(spacing: size * 0.04) {
        if let times = entry.times {
          Text(prayerFastingUntil(times.config, nextIndex: times.state.nextIndex, nextAt: times.state.nextAt, short: true)
            ?? times.config.labels[times.state.nextIndex])
            .font(.system(size: size * 0.16))
            .foregroundStyle(colors.secondary)
            .lineLimit(1)
            .minimumScaleFactor(0.4)
          Countdown(entry: entry, state: times.state)
            .font(.system(size: size * 0.3, weight: .medium))
            .foregroundStyle(colors.accent)
            .multilineTextAlignment(.center)
            .lineLimit(1)
            .minimumScaleFactor(0.2)
        } else {
          Text(WidgetText.noData).font(.caption).foregroundStyle(colors.text).multilineTextAlignment(.center)
        }
      }
      .frame(width: geo.size.width, height: geo.size.height)
    }
    .containerBackground(colors.background, for: .widget)
    .widgetURL(appURL("prayer-times"))
  }
}

/**
 * The times part's text sizes are set for a content area of this size, a 4x1-like widget (as in
 * PrayerWidgets.kt); they're all scaled by one factor from the real size so they keep these proportions.
 */
private let TIMES_BASE = CGSize(width: 274, height: 71)
/** The same for the two-row times (three a row): half the width, the height of two rows */
private let TIMES_GRID_BASE = CGSize(width: 137, height: 120)
/** "Yatsı vaktine kalan" grows less than the rest, so it still fits next to the countdown */
private let TIMES_LABEL_MAX_SCALE: CGFloat = 1.3

private func timesScale(_ size: CGSize, _ base: CGSize) -> CGFloat {
  guard size.width > 0, size.height > 0 else { return 1 }
  return min(max(min(size.width / base.width, size.height / base.height), 0.6), 3)
}

/**
 * The times part (widget_times_part.xml): the countdown to the next prayer and today's six times, the
 * current one marked with a gilded rule. Six in a row, or in two rows of three when that lets the text
 * grow larger (a tall widget).
 */
private struct TimesPart: View {
  let entry: PrayerEntry
  let colors: WidgetColors

  var body: some View {
    if let times = entry.times {
      GeometryReader { geo in
        let rowScale = timesScale(geo.size, TIMES_BASE)
        let gridScale = timesScale(geo.size, TIMES_GRID_BASE)
        let grid = gridScale > rowScale
        let scale = grid ? gridScale : rowScale
        VStack(spacing: 8 * scale) {
          header(times, scale)
          if grid {
            VStack(spacing: 8 * scale) {
              cells(times, 0..<3, scale)
              cells(times, 3..<PRAYER_COUNT, scale)
            }
          } else {
            cells(times, 0..<PRAYER_COUNT, scale)
          }
        }
        .frame(width: geo.size.width, height: geo.size.height)
      }
    } else {
      Text(WidgetText.noData).font(.caption).foregroundStyle(colors.text).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }

  private func header(_ times: WidgetTimes, _ scale: CGFloat) -> some View {
    let config = times.config
    return HStack(alignment: .firstTextBaseline) {
      Text(prayerUntilTitle(config, nextIndex: times.state.nextIndex, nextAt: times.state.nextAt))
        .font(.system(size: 13 * min(scale, TIMES_LABEL_MAX_SCALE)))
        .foregroundStyle(colors.secondary)
        .lineLimit(1)
        .truncationMode(.tail)
      Spacer(minLength: 8)
      Countdown(entry: entry, state: times.state)
        .font(.system(size: 22 * scale, weight: .medium))
        .foregroundStyle(colors.accent)
        .multilineTextAlignment(.trailing)
        .lineLimit(1)
        .fixedSize()
    }
    .padding(.horizontal, 2)
  }

  private func cells(_ times: WidgetTimes, _ range: Range<Int>, _ scale: CGFloat) -> some View {
    HStack(spacing: 0) {
      ForEach(range, id: \.self) { i in
        VStack(spacing: 0) {
          Text(times.config.labels[i])
            .font(.system(size: 11 * scale))
            .foregroundStyle(colors.secondary)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
          Text(times.state.day.times[i])
            .font(.system(size: 16 * scale, weight: .medium))
            .foregroundStyle(colors.text)
            .monospacedDigit()
            .lineLimit(1)
            .padding(.top, 2 * scale)
          RoundedRectangle(cornerRadius: 1)
            .fill(colors.accent)
            .frame(width: 22 * scale, height: 2 * scale)
            .padding(.top, 4 * scale)
            .opacity(i == times.state.currentIndex ? 1 : 0)
        }
        .frame(maxWidth: .infinity)
      }
    }
  }
}

/// The verse part (widget_verse_part.xml; widget_meal_part.xml with `showArabic` off). In tap mode the
/// verse is a button for a new one and the reference line opens it; otherwise the whole part opens the
/// verse in the app.
private struct VersePart: View {
  let entry: PrayerEntry
  let colors: WidgetColors
  var showArabic = true

  var body: some View {
    if let data = entry.verseData, let verse = entry.verse {
      let open = appURL("surah/\(verse.surah)/verse/\(verse.verse)")
      let withArabic = showArabic && !data.mealOnly
      let content = VStack(spacing: 6) {
        if withArabic {
          Text(verse.arabic)
            .font(WidgetFonts.arabic(28))
            .lineSpacing(2)
            .foregroundStyle(colors.text)
            .multilineTextAlignment(.center)
            .environment(\.layoutDirection, .rightToLeft)
            .minimumScaleFactor(0.3)
        }
        Text(verse.meal)
          .font(WidgetFonts.meal(withArabic ? 15 : 19))
          .lineSpacing(3)
          .foregroundStyle(colors.meal)
          .multilineTextAlignment(.center)
          .minimumScaleFactor(0.4)
        Spacer(minLength: 0)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)

      VStack(spacing: 4) {
        if data.mode == .tap {
          Button(intent: NextVerseIntent()) { content }.buttonStyle(.plain)
        } else {
          Link(destination: open) { content }
        }
        HStack {
          // In tap mode the reference is outlined with an arrow, so it reads as the button that opens the verse
          Link(destination: open) {
            Text(data.mode == .tap ? "\(verse.ref)  ›" : verse.ref)
              .font(.system(size: 12))
              .foregroundStyle(colors.accent)
              .lineLimit(1)
              .padding(.horizontal, data.mode == .tap ? 9 : 2)
              .padding(.vertical, 3)
              .overlay {
                if data.mode == .tap {
                  Capsule().stroke(colors.accent, lineWidth: 1)
                }
              }
          }
          Spacer(minLength: 4)
          if data.mode == .tap && !data.hint.isEmpty {
            Text(data.hint).font(.system(size: 11)).foregroundStyle(colors.hint).lineLimit(1)
          }
        }
      }
    } else {
      Link(destination: appURL("")) {
        Text(WidgetText.noVerse).font(.caption).foregroundStyle(colors.text).frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
  }
}

private struct TimesView: View {
  let entry: PrayerEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let colors = WidgetColors.of(scheme)
    TimesPart(entry: entry, colors: colors)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .containerBackground(colors.background, for: .widget)
      .widgetURL(appURL("prayer-times"))
  }
}

private struct VerseView: View {
  let entry: PrayerEntry
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let colors = WidgetColors.of(scheme)
    VersePart(entry: entry, colors: colors)
      .containerBackground(colors.background, for: .widget)
  }
}

/// The times on top and a verse below, in equal halves with a gilded divider; `showArabic` off for the
/// times and translation widget.
private struct CombinedView: View {
  let entry: PrayerEntry
  var showArabic = true
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    let colors = WidgetColors.of(scheme)
    VStack(spacing: 8) {
      Link(destination: appURL("prayer-times")) {
        TimesPart(entry: entry, colors: colors).frame(maxHeight: .infinity)
      }
      Rectangle().fill(colors.divider).frame(height: 1).padding(.horizontal, 24)
      VersePart(entry: entry, colors: colors, showArabic: showArabic).frame(maxHeight: .infinity)
    }
    .containerBackground(colors.background, for: .widget)
  }
}

// MARK: - Widgets

struct CountdownWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "CountdownWidget", provider: PrayerProvider()) { CountdownView(entry: $0) }
      .configurationDisplayName(WidgetText.countdownLabel)
      .description(WidgetText.countdownDescription)
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

struct TimesWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "TimesWidget", provider: PrayerProvider()) { TimesView(entry: $0) }
      .configurationDisplayName(WidgetText.timesLabel)
      .description(WidgetText.timesDescription)
      .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

struct VerseWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "VerseWidget", provider: PrayerProvider()) { VerseView(entry: $0) }
      .configurationDisplayName(WidgetText.verseLabel)
      .description(WidgetText.verseDescription)
      .supportedFamilies([.systemMedium, .systemLarge])
  }
}

struct CombinedWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "CombinedWidget", provider: PrayerProvider()) { CombinedView(entry: $0) }
      .configurationDisplayName(WidgetText.combinedLabel)
      .description(WidgetText.combinedDescription)
      .supportedFamilies([.systemLarge])
  }
}

struct CombinedMealWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "CombinedMealWidget", provider: PrayerProvider()) { CombinedView(entry: $0, showArabic: false) }
      .configurationDisplayName(WidgetText.combinedMealLabel)
      .description(WidgetText.combinedMealDescription)
      .supportedFamilies([.systemLarge])
  }
}

@main
struct PrayerWidgetsBundle: WidgetBundle {
  var body: some Widget {
    CountdownWidget()
    TimesWidget()
    VerseWidget()
    CombinedWidget()
    CombinedMealWidget()
    PrayerLiveActivityWidget()
  }
}

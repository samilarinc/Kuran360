import CoreLocation
import CoreMotion
import UIKit
import UserNotifications

/// Location updates with the background mode keep the app, and with it the motion updates and JS, running while the
/// screen is off. Started from the open app, "while using" permission is enough. Used on the main thread.
final class TawafTracker: NSObject, CLLocationManagerDelegate {
  private static let silentSound = "tawaf-silence.wav"
  /// The longest a tawaf may take, prayers in between included; a counter left on by mistake stops then.
  private static let maxDuration: TimeInterval = 4 * 60 * 60

  private let send: (String, [String: Any]) -> Void
  private let locations = CLLocationManager()
  private let motion = CMMotionManager()
  private var running = false
  private var timeUp: DispatchWorkItem?

  private var lastMotionTime: TimeInterval?
  private var turn = 0.0
  private var steps = 0
  private var seconds = 0.0
  private var lastStep = 0.0
  private var stepArmed = true

  init(send: @escaping (String, [String: Any]) -> Void) {
    self.send = send
    super.init()
    locations.delegate = self
    locations.desiredAccuracy = kCLLocationAccuracyBest
    locations.distanceFilter = kCLDistanceFilterNone
    locations.activityType = .fitness
    locations.pausesLocationUpdatesAutomatically = false
  }

  func start() {
    guard !running else { return }
    running = true
    writeSilentSound()
    locations.allowsBackgroundLocationUpdates = true
    locations.showsBackgroundLocationIndicator = true
    locations.startUpdatingLocation()

    let timeUp = DispatchWorkItem { [weak self] in self?.stopAndTell() }
    self.timeUp = timeUp
    DispatchQueue.main.asyncAfter(wallDeadline: .now() + Self.maxDuration, execute: timeUp)

    lastMotionTime = nil
    turn = 0
    steps = 0
    seconds = 0
    guard motion.isDeviceMotionAvailable else { return }
    motion.deviceMotionUpdateInterval = 1.0 / 50
    motion.startDeviceMotionUpdates(to: .main) { [weak self] data, _ in
      if let data { self?.add(data) }
    }
  }

  func stop() {
    guard running else { return }
    running = false
    timeUp?.cancel()
    timeUp = nil
    locations.stopUpdatingLocation()
    locations.allowsBackgroundLocationUpdates = false
    motion.stopDeviceMotionUpdates()
  }

  /// Ends counting from this side, so that the app doesn't go on showing it.
  private func stopAndTell() {
    guard running else { return }
    stop()
    send("onStopped", [:])
  }

  func announce(title: String, text: String, alert: String) {
    if UIApplication.shared.applicationState == .active {
      UINotificationFeedbackGenerator().notificationOccurred(alert == "uncertain" ? .warning : .success)
      return
    }
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = text
    // A notification without a sound doesn't vibrate; a silent one does, without disturbing anyone
    content.sound = UNNotificationSound(named: UNNotificationSoundName(Self.silentSound))
    UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "tawaf-lap", content: content, trigger: nil))
  }

  func locationManager(_ manager: CLLocationManager, didUpdateLocations updates: [CLLocation]) {
    guard running else { return }
    for location in updates where location.horizontalAccuracy >= 0 && -location.timestamp.timeIntervalSinceNow < 10 {
      send("onLocation", [
        "time": Self.now(),
        "latitude": location.coordinate.latitude,
        "longitude": location.coordinate.longitude,
        "accuracy": location.horizontalAccuracy,
      ])
    }
  }

  /// Without a location for now updates go on by themselves, but not after the permission was taken back.
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    if (error as? CLError)?.code == .denied { stopAndTell() }
  }

  /// Milliseconds of a clock that also runs while the phone sleeps and isn't changed by setting the time.
  private static func now() -> Double {
    Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1_000_000
  }

  private func add(_ data: CMDeviceMotion) {
    defer { lastMotionTime = data.timestamp }
    guard running, let previous = lastMotionTime else { return }
    let elapsed = data.timestamp - previous
    guard elapsed > 0, elapsed < 0.5 else { return }
    // Gravity points down, so the turn around it is clockwise seen from above
    let down = data.gravity
    let rate = data.rotationRate
    turn -= (rate.x * down.x + rate.y * down.y + rate.z * down.z) * elapsed * 180 / .pi
    seconds += elapsed

    let push = data.userAcceleration
    let vertical = -(push.x * down.x + push.y * down.y + push.z * down.z) * 9.81
    if vertical < 0.3 { stepArmed = true }
    if stepArmed, vertical > 1, data.timestamp - lastStep > 0.3 {
      stepArmed = false
      lastStep = data.timestamp
      steps += 1
    }

    guard seconds >= 1 else { return }
    send("onMotion", ["time": Self.now(), "turn": turn, "steps": steps, "seconds": seconds])
    turn = 0
    steps = 0
    seconds = 0
  }

  /// Half a second of silence in Library/Sounds, where notification sounds are looked up.
  private func writeSilentSound() {
    guard let library = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first else { return }
    let folder = library.appendingPathComponent("Sounds", isDirectory: true)
    let file = folder.appendingPathComponent(Self.silentSound)
    guard !FileManager.default.fileExists(atPath: file.path) else { return }
    let rate: UInt32 = 8000
    let size: UInt32 = rate // half a second of 16-bit samples
    var wav = Data()
    func add(_ text: String) { wav.append(contentsOf: Array(text.utf8)) }
    func add32(_ value: UInt32) { withUnsafeBytes(of: value.littleEndian) { wav.append(contentsOf: $0) } }
    func add16(_ value: UInt16) { withUnsafeBytes(of: value.littleEndian) { wav.append(contentsOf: $0) } }
    add("RIFF"); add32(36 + size); add("WAVE")
    add("fmt "); add32(16); add16(1); add16(1); add32(rate); add32(rate * 2); add16(2); add16(16)
    add("data"); add32(size)
    wav.append(Data(count: Int(size)))
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try? wav.write(to: file)
  }
}

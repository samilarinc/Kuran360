import CoreLocation
import ExpoModulesCore

/// Feeds src/services/tawafTracking.ts, where the laps are counted (see index.ts).
public class TawafTrackerModule: Module {
  private lazy var tracker = TawafTracker { [weak self] event, data in
    self?.sendEvent(event, data)
  }

  public func definition() -> ModuleDefinition {
    Name("TawafTracker")

    Events("onLocation", "onMotion", "onStopped")

    OnDestroy {
      let tracker = self.tracker
      DispatchQueue.main.async { tracker.stop() }
    }

    // iOS shows its own location indicator, so the ongoing notification's texts aren't needed
    AsyncFunction("start") { (_: String, _: String) in
      self.tracker.start()
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      self.tracker.stop()
    }.runOnQueue(.main)

    // Asks its own manager: the tracker's has to be created on the main thread to get its updates there
    Function("isPrecise") { () -> Bool in
      CLLocationManager().accuracyAuthorization == .fullAccuracy
    }

    Function("announce") { (title: String, text: String, alert: String) in
      let tracker = self.tracker
      DispatchQueue.main.async { tracker.announce(title: title, text: text, alert: alert) }
    }
  }
}

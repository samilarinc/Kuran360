import ExpoModulesCore
import UIKit
import UserNotifications

struct IhramContent: Record {
  @Field var title: String = ""
  @Field var text: String = ""
}

/// Driven by src/services/ihramNotification.ts (see index.ts). iOS has no ongoing notifications.
public class IhramNotificationModule: Module {
  private static let identifier = "ihram-step"

  public func definition() -> ModuleDefinition {
    Name("IhramNotification")

    Function("show") { (content: IhramContent) in
      let title = content.title
      let text = content.text
      DispatchQueue.main.async {
        // In the open app the screen itself shows the step; an older one would be out of date
        guard UIApplication.shared.applicationState == .background else {
          Self.remove()
          return
        }
        let notification = UNMutableNotificationContent()
        notification.title = title
        notification.body = text
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: Self.identifier, content: notification, trigger: nil))
      }
    }

    // On the main queue like `show`, so that one still waiting there can't come out after this
    Function("pause") {
      DispatchQueue.main.async { Self.remove() }
    }

    Function("hide") {
      DispatchQueue.main.async { Self.remove() }
    }
  }

  private static func remove() {
    UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [identifier])
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [identifier])
  }
}

import BackgroundTasks
import UserNotifications
import Expo
import React
import ReactAppDependencyProvider

@UIApplicationMain
public class AppDelegate: ExpoAppDelegate {
  private static let cleanupID = "com.beichen.petcompanion.reminder-cleanup"

  private func registerReminderCleanup() {
    BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.cleanupID, using: .main) { task in
      self.runReminderCleanup(task)
    }
    NotificationCenter.default.addObserver(self, selector: #selector(scheduleReminderCleanup),
      name: UIApplication.didEnterBackgroundNotification, object: nil)
  }

  @objc private func scheduleReminderCleanup() {
    let request = BGAppRefreshTaskRequest(identifier: Self.cleanupID)
    request.earliestBeginDate = Calendar.current.nextDate(after: Date(),
      matching: DateComponents(hour: 0, minute: 30), matchingPolicy: .nextTime)
    try? BGTaskScheduler.shared.submit(request)
  }

  private func runReminderCleanup(_ task: BGTask) {
    scheduleReminderCleanup()
    // Serialize expiration and completion on the main queue.
    var finished = false
    task.expirationHandler = {
      DispatchQueue.main.async {
        guard !finished else { return }
        finished = true
        task.setTaskCompleted(success: false)
      }
    }
    let center = UNUserNotificationCenter.current()
    center.getDeliveredNotifications { delivered in
      let calendar = Calendar(identifier: .gregorian)
      let today = calendar.startOfDay(for: Date())
      let formatter = DateFormatter()
      formatter.locale = Locale(identifier: "en_US_POSIX")
      formatter.calendar = calendar
      formatter.timeZone = calendar.timeZone
      formatter.dateFormat = "yyyy-MM-dd"
      let stale = delivered.compactMap { notification -> String? in
        let id = notification.request.identifier
        let parts = id.components(separatedBy: ":")
        guard parts.count == 3, ["deworm", "plan"].contains(parts[0]), !parts[1].isEmpty,
              let date = formatter.date(from: parts[2]), formatter.string(from: date) == parts[2],
              let cutoff = calendar.date(byAdding: .day, value: 7, to: date), cutoff <= today else { return nil }
        return id
      }
      DispatchQueue.main.async {
        guard !finished else { return }
        finished = true
        center.removeDeliveredNotifications(withIdentifiers: stale)
        task.setTaskCompleted(success: true)
      }
    }
  }

  var window: UIWindow?

  var reactNativeDelegate: ExpoReactNativeFactoryDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    registerReminderCleanup()
    let delegate = ReactNativeDelegate()
    let factory = ExpoReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory
    bindReactNativeFactory(factory)

#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif

    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  // Linking API
  public override func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return super.application(app, open: url, options: options) || RCTLinkingManager.application(app, open: url, options: options)
  }

  // Universal Links
  public override func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    let result = RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)
    return super.application(application, continue: userActivity, restorationHandler: restorationHandler) || result
  }
}

class ReactNativeDelegate: ExpoReactNativeFactoryDelegate {
  // Extension point for config-plugins

  override func sourceURL(for bridge: RCTBridge) -> URL? {
    // needed to return the correct URL for expo-dev-client.
    bridge.bundleURL ?? bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: ".expo/.virtual-metro-entry")
#else
    return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}

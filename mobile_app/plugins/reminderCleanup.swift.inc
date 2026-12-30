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


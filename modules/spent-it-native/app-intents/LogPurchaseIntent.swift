import AppIntents
import Foundation
#if canImport(UIKit)
import UIKit
#endif
#if canImport(WidgetKit)
import WidgetKit
#endif

/// Shared App Group inbox and widget snapshot used by the Siri App Intent, Expo app, and WidgetKit extension.
private enum IntentAppGroup {
  static let identifier = "group.com.joemcconnell.spentit"
  static let inboxFolderName = "pending_captures"
  static let widgetSnapshotFileName = "widget_state.json"

  static func containerURL() throws -> URL {
    guard
      let containerURL = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: identifier
      )
    else {
      throw NSError(
        domain: "SpentItAppGroup",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "App Group container unavailable."]
      )
    }
    return containerURL
  }

  static func inboxDirectoryURL() throws -> URL {
    let inboxURL = try containerURL().appendingPathComponent(inboxFolderName, isDirectory: true)
    if !FileManager.default.fileExists(atPath: inboxURL.path) {
      try FileManager.default.createDirectory(
        at: inboxURL,
        withIntermediateDirectories: true
      )
    }
    return inboxURL
  }

  static func widgetSnapshotURL() throws -> URL {
    return try containerURL().appendingPathComponent(widgetSnapshotFileName, isDirectory: false)
  }
}

private struct IntentCapturePayload: Codable {
  let id: String
  let rawText: String
  let capturedAt: String
}

private struct SharedWidgetSnapshot: Codable {
  var updatedAtIso: String
  var asOfDateLabel: String
  var monthKey: String
  var monthLabel: String
  var showWeeklyRun: Bool
  var showCaptureConfirmation: Bool?
  var currentRun: Int
  var bestRun: Int
  var passAvailableThisMonth: Bool?
  var currentWeekKey: String
  var currentWeekNoted: Bool
  var clearMonthPercent: Int
  var clearMonthTargetPercent: Int
  var clearMonthNoted: Int
  var clearMonthEligible: Int
  var clearMonthClosed: Bool
  var hidePercent: Bool
  var lastMatchLine: String?
}

private func localMondayWeekKey(for date: Date) -> String {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone.current
  let weekday = calendar.component(.weekday, from: date) // 1=Sun, 2=Mon, ..., 7=Sat
  let daysSinceMonday = weekday == 1 ? 6 : weekday - 2
  let monday = calendar.date(byAdding: .day, value: -daysSinceMonday, to: date) ?? date
  let formatter = DateFormatter()
  formatter.calendar = calendar
  formatter.timeZone = TimeZone.current
  formatter.dateFormat = "yyyy-MM-dd"
  return formatter.string(from: monday)
}

private func calendarDaysBetween(from fromKey: String, to toKey: String) -> Int? {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
  let formatter = DateFormatter()
  formatter.calendar = calendar
  formatter.timeZone = calendar.timeZone
  formatter.dateFormat = "yyyy-MM-dd"
  guard
    let fromDate = formatter.date(from: fromKey),
    let toDate = formatter.date(from: toKey)
  else {
    return nil
  }
  return calendar.dateComponents([.day], from: fromDate, to: toDate).day
}

private func updateWidgetSnapshotOnCapture(
  now: Date,
  nowIso: String
) -> (isFirstOfWeek: Bool, currentRun: Int, showWeeklyRun: Bool, showCaptureConfirmation: Bool) {
  let weekKey = localMondayWeekKey(for: now)
  let monthKeyFormatter = DateFormatter()
  monthKeyFormatter.dateFormat = "yyyy-MM"
  let monthNameFormatter = DateFormatter()
  monthNameFormatter.dateFormat = "MMMM"
  let shortDateFormatter = DateFormatter()
  shortDateFormatter.dateFormat = "MMM d"

  guard let snapshotURL = try? IntentAppGroup.widgetSnapshotURL() else {
    return (false, 1, true, true)
  }

  var snapshot: SharedWidgetSnapshot
  if let existingData = try? Data(contentsOf: snapshotURL),
     let decoded = try? JSONDecoder().decode(SharedWidgetSnapshot.self, from: existingData)
  {
    snapshot = decoded
  } else {
    snapshot = SharedWidgetSnapshot(
      updatedAtIso: nowIso,
      asOfDateLabel: shortDateFormatter.string(from: now),
      monthKey: monthKeyFormatter.string(from: now),
      monthLabel: monthNameFormatter.string(from: now),
      showWeeklyRun: true,
      showCaptureConfirmation: true,
      currentRun: 0,
      bestRun: 0,
      passAvailableThisMonth: true,
      currentWeekKey: weekKey,
      currentWeekNoted: false,
      clearMonthPercent: 0,
      clearMonthTargetPercent: 80,
      clearMonthNoted: 0,
      clearMonthEligible: 0,
      clearMonthClosed: false,
      hidePercent: true,
      lastMatchLine: nil
    )
  }

  let isFirstOfWeek = snapshot.currentWeekKey != weekKey || !snapshot.currentWeekNoted
  if isFirstOfWeek {
    let dayDiff = calendarDaysBetween(from: snapshot.currentWeekKey, to: weekKey) ?? 0
    let passAvailable = snapshot.passAvailableThisMonth ?? true
    if dayDiff == 14 {
      if passAvailable && snapshot.currentRun > 0 {
        snapshot.currentRun += 1
        snapshot.passAvailableThisMonth = false
      } else {
        snapshot.currentRun = 1
      }
    } else if dayDiff > 14 {
      // More than one quiet week elapsed since last recorded week; start fresh at 1.
      snapshot.currentRun = 1
    } else {
      snapshot.currentRun += 1
    }
    if snapshot.currentRun > snapshot.bestRun {
      snapshot.bestRun = snapshot.currentRun
    }
    snapshot.currentWeekKey = weekKey
    snapshot.currentWeekNoted = true
    snapshot.updatedAtIso = nowIso

    if let encoded = try? JSONEncoder().encode(snapshot) {
      try? encoded.write(to: snapshotURL, options: .atomic)
    }
    #if canImport(WidgetKit)
    if #available(iOS 14.0, *) {
      WidgetCenter.shared.reloadAllTimelines()
    }
    #endif
  }

  return (
    isFirstOfWeek,
    snapshot.currentRun,
    snapshot.showWeeklyRun,
    snapshot.showCaptureConfirmation ?? true
  )
}

/// Siri App Intent: "Hey Siri, log it in Spent It" / "Hey Siri, log a purchase in Spent It".
/// Saves raw spoken text immediately to the shared App Group inbox without
/// opening the app or requiring Face ID, updates the widget run immediately, and returns a calm confirmation.
@available(iOS 16.0, *)
struct LogPurchaseIntent: AppIntent {
  static let title: LocalizedStringResource = "Log a Purchase"
  static let description = IntentDescription(
    "Saves a spoken purchase note for Monarch Money without opening Spent It."
  )
  static let openAppWhenRun: Bool = false
  static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

  @Parameter(
    title: "Purchase Note",
    requestValueDialog: IntentDialog("What did you buy?")
  )
  var note: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else {
      return .result(dialog: "Nothing was saved.")
    }

    let now = Date()
    let id = UUID().uuidString.lowercased()
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let nowIso = formatter.string(from: now)

    let payload = IntentCapturePayload(
      id: id,
      rawText: trimmed,
      capturedAt: nowIso
    )

    let inboxURL = try IntentAppGroup.inboxDirectoryURL()
    let fileURL = inboxURL.appendingPathComponent("\(id).json")
    let data = try JSONEncoder().encode(payload)
    try data.write(to: fileURL, options: .atomic)

    let captureUpdate = updateWidgetSnapshotOnCapture(now: now, nowIso: nowIso)

    #if canImport(UIKit)
    await MainActor.run {
      let generator = UINotificationFeedbackGenerator()
      generator.prepare()
      generator.notificationOccurred(.success)
    }
    #endif

    if !captureUpdate.showCaptureConfirmation {
      return .result(dialog: "")
    }
    if captureUpdate.isFirstOfWeek && captureUpdate.showWeeklyRun && captureUpdate.currentRun > 0 {
      let unit = captureUpdate.currentRun == 1 ? "week" : "weeks"
      return .result(dialog: "Noted · \(captureUpdate.currentRun) \(unit) running")
    }
    return .result(dialog: "Noted")
  }
}

@available(iOS 16.0, *)
struct SpentItShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LogPurchaseIntent(),
      phrases: [
        "Log a purchase in \(.applicationName)",
        "Log it in \(.applicationName)",
        "Record a purchase in \(.applicationName)",
        "Add a note in \(.applicationName)"
      ],
      shortTitle: "Log Purchase",
      systemImageName: "cart.fill"
    )
  }
}

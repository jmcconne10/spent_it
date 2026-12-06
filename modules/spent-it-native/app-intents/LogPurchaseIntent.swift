import AppIntents
import Foundation

/// Shared App Group inbox used by the Siri App Intent and the Expo app.
private enum IntentAppGroup {
  static let identifier = "group.com.joemcconnell.spentit"
  static let inboxFolderName = "pending_captures"

  static func inboxDirectoryURL() throws -> URL {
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

    let inboxURL = containerURL.appendingPathComponent(inboxFolderName, isDirectory: true)
    if !FileManager.default.fileExists(atPath: inboxURL.path) {
      try FileManager.default.createDirectory(
        at: inboxURL,
        withIntermediateDirectories: true
      )
    }
    return inboxURL
  }
}

private struct IntentCapturePayload: Codable {
  let id: String
  let rawText: String
  let capturedAt: String
}

/// Siri App Intent: "Hey Siri, log it in Spent It" / "Hey Siri, log a purchase in Spent It".
/// Saves raw spoken text immediately to the shared App Group inbox without
/// opening the app or requiring Face ID, so Robin gets an instant "Saved."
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

    let id = UUID().uuidString.lowercased()
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]

    let payload = IntentCapturePayload(
      id: id,
      rawText: trimmed,
      capturedAt: formatter.string(from: Date())
    )

    let inboxURL = try IntentAppGroup.inboxDirectoryURL()
    let fileURL = inboxURL.appendingPathComponent("\(id).json")
    let data = try JSONEncoder().encode(payload)
    try data.write(to: fileURL, options: .atomic)

    return .result(dialog: "Saved.")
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

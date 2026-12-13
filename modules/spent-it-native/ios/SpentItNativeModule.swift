import ExpoModulesCore
import Foundation
#if canImport(UIKit)
import UIKit
#endif
#if canImport(WidgetKit)
import WidgetKit
#endif

private enum SpentItAppGroup {
  static let identifier = "group.com.joemcconnell.spentit"
  static let inboxFolderName = "pending_captures"
  static let widgetSnapshotFileName = "widget_state.json"

  static func containerURL() throws -> URL {
    guard
      let url = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: identifier
      )
    else {
      throw NSError(
        domain: "SpentItAppGroup",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "App Group container unavailable."]
      )
    }
    return url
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

private struct PendingCapturePayload: Codable {
  let id: String
  let rawText: String
  let capturedAt: String
}

#if canImport(FoundationModels)
import FoundationModels

@available(iOS 26.0, *)
@Generable
struct GeneratedPurchasePart: Codable {
  @Guide(description: "Exact Monarch category name copied from the Monarch Categories list, e.g. Groceries or Restaurants & Bars")
  var categoryName: String

  @Guide(description: "Optional positive dollar amount for this part, or nil if unstated or remainder")
  var amount: Double?

  @Guide(description: "Optional percentage (0-100) for this part (e.g. 50 for half), or nil if unstated or remainder")
  var percentage: Double?

  @Guide(description: "Short description of what was bought in this part")
  var description: String
}

@available(iOS 26.0, *)
@Generable
struct GeneratedPurchaseOutput: Codable {
  @Guide(description: "Store or merchant name")
  var store: String

  @Guide(description: "Approximate total dollar amount, or nil if omitted")
  var approximateAmount: Double?

  @Guide(description: "ISO date YYYY-MM-DD if the user mentioned a past date, else nil")
  var purchasedAt: String?

  @Guide(description: "One or more categorized parts; list primary category first")
  var parts: [GeneratedPurchasePart]

  @Guide(description: "Clean concise note for Monarch Money")
  var conciseNote: String
}
#endif

public final class SpentItNativeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SpentItNative")

    AsyncFunction("isAppleIntelligenceAvailable") { () -> Bool in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        return SystemLanguageModel.default.availability == .available
      }
      #endif
      return false
    }

    AsyncFunction("generatePurchaseJson") { (prompt: String) async throws -> String in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        guard SystemLanguageModel.default.availability == .available else {
          throw NSError(
            domain: "SpentItNative",
            code: 2,
            userInfo: [NSLocalizedDescriptionKey: "Apple Intelligence is not available on this device."]
          )
        }
        let session = LanguageModelSession()
        let response = try await session.respond(
          to: prompt,
          generating: GeneratedPurchaseOutput.self
        )
        let data = try JSONEncoder().encode(response.content)
        guard let json = String(data: data, encoding: .utf8) else {
          throw NSError(
            domain: "SpentItNative",
            code: 3,
            userInfo: [NSLocalizedDescriptionKey: "Failed to encode Apple Foundation Models output."]
          )
        }
        return json
      }
      #endif
      throw NSError(
        domain: "SpentItNative",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "FoundationModels requires iOS 26+."]
      )
    }

    AsyncFunction("listPendingCaptures") { () throws -> [[String: String]] in
      let inboxURL = try SpentItAppGroup.inboxDirectoryURL()
      let files = try FileManager.default.contentsOfDirectory(
        at: inboxURL,
        includingPropertiesForKeys: nil
      ).filter { $0.pathExtension == "json" }

      var results: [[String: String]] = []
      let decoder = JSONDecoder()

      for file in files {
        if let data = try? Data(contentsOf: file),
           let payload = try? decoder.decode(PendingCapturePayload.self, from: data)
        {
          results.append([
            "id": payload.id,
            "rawText": payload.rawText,
            "capturedAt": payload.capturedAt,
          ])
        }
      }

      return results.sorted { ($0["capturedAt"] ?? "") < ($1["capturedAt"] ?? "") }
    }

    AsyncFunction("acknowledgeCapture") { (id: String) throws in
      let inboxURL = try SpentItAppGroup.inboxDirectoryURL()
      let fileURL = inboxURL.appendingPathComponent("\(id).json")
      if FileManager.default.fileExists(atPath: fileURL.path) {
        try FileManager.default.removeItem(at: fileURL)
      }
    }

    AsyncFunction("triggerSuccessHaptic") { () async in
      #if canImport(UIKit)
      await MainActor.run {
        let generator = UINotificationFeedbackGenerator()
        generator.prepare()
        generator.notificationOccurred(.success)
      }
      #endif
    }

    AsyncFunction("writeWidgetSnapshot") { (json: String) throws in
      let fileURL = try SpentItAppGroup.widgetSnapshotURL()
      guard let data = json.data(using: .utf8) else {
        throw NSError(
          domain: "SpentItNative",
          code: 4,
          userInfo: [NSLocalizedDescriptionKey: "Invalid UTF-8 widget snapshot."]
        )
      }
      try data.write(to: fileURL, options: .atomic)
      #if canImport(WidgetKit)
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }
      #endif
    }
  }
}

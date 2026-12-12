import SwiftUI
import WidgetKit

private enum WidgetAppGroup {
  static let identifier = "group.com.joemcconnell.spentit"
  static let snapshotFileName = "widget_state.json"

  static func loadSnapshot() -> SpentItWidgetData {
    guard
      let containerURL = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: identifier
      )
    else {
      return .placeholder
    }
    let fileURL = containerURL.appendingPathComponent(snapshotFileName, isDirectory: false)
    guard
      let data = try? Data(contentsOf: fileURL),
      let decoded = try? JSONDecoder().decode(SpentItWidgetData.self, from: data)
    else {
      return .placeholder
    }
    return decoded
  }
}

struct SpentItWidgetData: Codable {
  let updatedAtIso: String
  let asOfDateLabel: String
  let monthKey: String
  let monthLabel: String
  let showWeeklyRun: Bool
  let currentRun: Int
  let bestRun: Int
  let currentWeekKey: String
  let currentWeekNoted: Bool
  let clearMonthPercent: Int
  let clearMonthTargetPercent: Int
  let clearMonthNoted: Int
  let clearMonthEligible: Int
  let clearMonthClosed: Bool
  let hidePercent: Bool
  let lastMatchLine: String?

  var isStale: Bool {
    guard !asOfDateLabel.isEmpty else { return false }
    let shortDateFormatter = DateFormatter()
    shortDateFormatter.dateFormat = "MMM d"
    return asOfDateLabel != shortDateFormatter.string(from: Date())
  }

  var ringProgress: Double {
    guard clearMonthTargetPercent > 0 else { return 0 }
    if hidePercent {
      guard clearMonthEligible > 0 else { return 0 }
      return min(1.0, Double(clearMonthNoted) / Double(clearMonthEligible))
    }
    return min(1.0, Double(clearMonthPercent) / Double(clearMonthTargetPercent))
  }

  static var placeholder: SpentItWidgetData {
    let monthFormatter = DateFormatter()
    monthFormatter.dateFormat = "MMMM"
    let shortDateFormatter = DateFormatter()
    shortDateFormatter.dateFormat = "MMM d"
    let now = Date()
    return SpentItWidgetData(
      updatedAtIso: "",
      asOfDateLabel: shortDateFormatter.string(from: now),
      monthKey: "",
      monthLabel: monthFormatter.string(from: now),
      showWeeklyRun: true,
      currentRun: 0,
      bestRun: 0,
      currentWeekKey: "",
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
}

struct SpentItEntry: TimelineEntry {
  let date: Date
  let data: SpentItWidgetData
}

struct SpentItProvider: TimelineProvider {
  func placeholder(in context: Context) -> SpentItEntry {
    SpentItEntry(date: Date(), data: .placeholder)
  }

  func getSnapshot(in context: Context, completion: @escaping (SpentItEntry) -> Void) {
    completion(SpentItEntry(date: Date(), data: WidgetAppGroup.loadSnapshot()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<SpentItEntry>) -> Void) {
    let entry = SpentItEntry(date: Date(), data: WidgetAppGroup.loadSnapshot())
    let nextRefresh = Calendar.current.date(byAdding: .hour, value: 1, to: Date()) ?? Date().addingTimeInterval(3600)
    completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
  }
}

private let emeraldAccent = Color(red: 0.08, green: 0.56, blue: 0.36)

struct RingView: View {
  let progress: Double
  let lineWidth: CGFloat
  let tint: Color

  var body: some View {
    ZStack {
      Circle()
        .stroke(tint.opacity(0.2), lineWidth: lineWidth)
      Circle()
        .trim(from: 0, to: CGFloat(max(0, min(1, progress))))
        .stroke(tint, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
        .rotationEffect(.degrees(-90))
    }
  }
}

struct ClearMonthLockWidgetView: View {
  let entry: SpentItEntry

  var body: some View {
    ZStack {
      RingView(progress: entry.data.ringProgress, lineWidth: 5, tint: .primary)
        .padding(3)
      if entry.data.showWeeklyRun {
        Text("\(entry.data.currentRun)")
          .font(.system(size: 20, weight: .bold, design: .rounded))
          .minimumScaleFactor(0.6)
      } else if entry.data.hidePercent {
        Text("\(entry.data.clearMonthNoted)/\(entry.data.clearMonthEligible)")
          .font(.system(size: 13, weight: .bold, design: .rounded))
          .minimumScaleFactor(0.6)
      } else {
        Text("\(entry.data.clearMonthPercent)%")
          .font(.system(size: 14, weight: .bold, design: .rounded))
          .minimumScaleFactor(0.6)
      }
    }
    .widgetAccentable()
  }
}

struct ClearMonthHomeWidgetView: View {
  @Environment(\.widgetFamily) private var family
  let entry: SpentItEntry

  var body: some View {
    let data = entry.data
    Group {
      if family == .systemMedium {
        HStack(spacing: 16) {
          ZStack {
            RingView(progress: data.ringProgress, lineWidth: 9, tint: emeraldAccent)
              .frame(width: 78, height: 78)
            VStack(spacing: 1) {
              if data.hidePercent {
                Text("\(data.clearMonthNoted)/\(data.clearMonthEligible)")
                  .font(.system(size: 16, weight: .bold, design: .rounded))
              } else {
                Text("\(data.clearMonthPercent)%")
                  .font(.system(size: 20, weight: .bold, design: .rounded))
              }
              Text("clear")
                .font(.system(size: 10, weight: .medium))
                .foregroundStyle(.secondary)
            }
          }

          VStack(alignment: .leading, spacing: 5) {
            Text(data.clearMonthClosed ? "\(data.monthLabel) is clear." : "\(data.monthLabel)")
              .font(.headline)
              .lineLimit(1)

            if data.showWeeklyRun {
              let unit = data.currentRun == 1 ? "week" : "weeks"
              Text("\(data.currentRun) \(unit) running")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(emeraldAccent)
                .lineLimit(1)
            } else if data.hidePercent {
              Text("\(data.clearMonthNoted) of \(data.clearMonthEligible) noted")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            } else {
              Text("\(data.clearMonthTargetPercent)% household goal")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }

            if let lastMatch = data.lastMatchLine, !lastMatch.isEmpty {
              Text(lastMatch)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            }
            if data.isStale || (data.lastMatchLine?.isEmpty ?? true), !data.asOfDateLabel.isEmpty {
              Text("as of \(data.asOfDateLabel)")
                .font(.caption2)
                .foregroundStyle(.tertiary)
                .lineLimit(1)
            }
          }
          Spacer(minLength: 0)
        }
        .padding(4)
      } else {
        VStack(alignment: .leading, spacing: 6) {
          HStack(spacing: 10) {
            ZStack {
              RingView(progress: data.ringProgress, lineWidth: 7, tint: emeraldAccent)
                .frame(width: 48, height: 48)
              if data.hidePercent {
                Text("\(data.clearMonthNoted)/\(data.clearMonthEligible)")
                  .font(.system(size: 11, weight: .bold, design: .rounded))
              } else {
                Text("\(data.clearMonthPercent)%")
                  .font(.system(size: 13, weight: .bold, design: .rounded))
              }
            }
            VStack(alignment: .leading, spacing: 1) {
              Text(data.monthLabel)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
                .lineLimit(1)
              if data.showWeeklyRun {
                let unit = data.currentRun == 1 ? "wk" : "wks"
                Text("\(data.currentRun) \(unit)")
                  .font(.headline.weight(.bold))
                  .foregroundStyle(emeraldAccent)
              } else if data.clearMonthClosed {
                Text("Clear ✓")
                  .font(.subheadline.weight(.bold))
                  .foregroundStyle(emeraldAccent)
              }
            }
          }

          Spacer(minLength: 0)

          if data.isStale && !data.asOfDateLabel.isEmpty {
            Text("as of \(data.asOfDateLabel)")
              .font(.caption2)
              .foregroundStyle(.tertiary)
              .lineLimit(1)
          } else if data.clearMonthClosed {
            Text("\(data.monthLabel) is clear.")
              .font(.caption.weight(.semibold))
              .foregroundStyle(emeraldAccent)
              .lineLimit(1)
          } else if let lastMatch = data.lastMatchLine, !lastMatch.isEmpty {
            Text(lastMatch)
              .font(.caption2)
              .foregroundStyle(.secondary)
              .lineLimit(2)
          } else {
            Text(data.hidePercent
              ? "\(data.clearMonthNoted) of \(data.clearMonthEligible) noted"
              : "\(data.clearMonthTargetPercent)% goal")
              .font(.caption2)
              .foregroundStyle(.secondary)
          }
        }
        .padding(2)
      }
    }
  }
}

struct SpentItLockWidget: Widget {
  let kind = "SpentItLockWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: SpentItProvider()) { entry in
      if #available(iOS 17.0, *) {
        ClearMonthLockWidgetView(entry: entry)
          .containerBackground(.fill.tertiary, for: .widget)
      } else {
        ClearMonthLockWidgetView(entry: entry)
      }
    }
    .configurationDisplayName("Clear Month Ring")
    .description("Shows your shared Clear Month ring and weekly run.")
    .supportedFamilies([.accessoryCircular])
  }
}

struct SpentItHomeWidget: Widget {
  let kind = "SpentItHomeWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: SpentItProvider()) { entry in
      if #available(iOS 17.0, *) {
        ClearMonthHomeWidgetView(entry: entry)
          .containerBackground(.background, for: .widget)
      } else {
        ClearMonthHomeWidgetView(entry: entry)
          .padding()
      }
    }
    .configurationDisplayName("Spent It — Clear Month")
    .description("Shared Clear Month progress, your weekly run, and latest match.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

@main
struct SpentItWidgetBundle: WidgetBundle {
  var body: some Widget {
    SpentItLockWidget()
    SpentItHomeWidget()
  }
}

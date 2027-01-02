import Foundation
import WidgetKit

enum AgentsWidgetSnapshot {
  static let kind = "AgentsWidget"
  private static let fileName = "agents-widget.json"

  struct AppGroupMissing: Error {}

  private static var file: URL? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "VespinAppGroup") as? String,
      let container = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    return container.appendingPathComponent(fileName)
  }

  static func read() -> AgentsActivityAttributes.ContentState? {
    guard let file, let data = try? Data(contentsOf: file) else { return nil }
    return try? JSONDecoder().decode(AgentsActivityAttributes.ContentState.self, from: data)
  }

  static func keep(_ state: AgentsActivityAttributes.ContentState?) throws {
    guard let file else { throw AppGroupMissing() }
    guard read() != state else { return }
    if let state {
      try JSONEncoder().encode(state).write(to: file, options: .atomic)
    } else {
      try FileManager.default.removeItem(at: file)
    }
    WidgetCenter.shared.reloadTimelines(ofKind: kind)
  }
}

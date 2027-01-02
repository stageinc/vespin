import ExpoModulesCore
import ExpoUI
import SwiftUI

internal struct ExpandRegionModifier: ViewModifier, Record {
  static let name = "vespinExpandRegion"

  static func register() {
    ViewModifierRegistry.register(name) { params, appContext, _ in
      try ExpandRegionModifier(from: params, appContext: appContext)
    }
  }

  static func unregister() {
    ViewModifierRegistry.unregister(name)
  }

  func body(content: Content) -> some View {
    content.background(ExpandRegion())
  }
}

private struct ExpandRegion: UIViewRepresentable {
  func makeUIView(context: Context) -> ExpandRegionView {
    ExpandRegionView()
  }

  func updateUIView(_ view: ExpandRegionView, context: Context) {}
}

final class ExpandRegionView: UIView {
  var onResize: (() -> Void)?

  private var laid: CGSize = .zero

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not used")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.size != laid else { return }
    laid = bounds.size
    onResize?()
  }

  static func find(in root: UIView) -> ExpandRegionView? {
    if let region = root as? ExpandRegionView { return region }
    return root.subviews.lazy.compactMap { find(in: $0) }.first
  }
}

import UIKit
import VespinKeyboardDock

private let standGap: CGFloat = 8
private let grabReach: CGFloat = 12
private let leastTravel: CGFloat = 44
private let flingTime: CGFloat = 0.15
private let overpull: CGFloat = 0.1

@MainActor
final class FieldExpansion: NSObject, UIGestureRecognizerDelegate {
  private unowned let field: PillFieldView
  private unowned let textView: UITextView
  private unowned let motion: HeightMotion
  private let onHold: (Bool) -> Void

  private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(panned))

  private weak var dock: (any RoomHoldingDock)?
  private weak var region: ExpandRegionView?

  private(set) var expanded = false
  private(set) var dragging = false
  private(set) var held = false
  private(set) var full: CGFloat = 0

  var compact: CGFloat = 0

  private var start: CGFloat = 0
  private var keepsCaret = false
  private var lift: CGFloat = 0

  var enabled = false {
    didSet {
      guard enabled != oldValue else { return }
      pan.isEnabled = enabled
      if !enabled { collapse() }
    }
  }

  init(field: PillFieldView, textView: UITextView, motion: HeightMotion, onHold: @escaping (Bool) -> Void) {
    self.field = field
    self.textView = textView
    self.motion = motion
    self.onHold = onHold
    super.init()
    pan.delegate = self
    pan.maximumNumberOfTouches = 1
    pan.isEnabled = false
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(keyboardWillMove), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    center.addObserver(self, selector: #selector(keyboardDidMove), name: UIResponder.keyboardDidChangeFrameNotification, object: nil)
  }

  func stand() {
    guard field.window != nil, let host = hostView() else { return letGo() }
    if pan.view !== host {
      pan.view?.removeGestureRecognizer(pan)
      host.addGestureRecognizer(pan)
    }
    dock = sequence(first: host as UIView, next: \.superview).lazy.compactMap { $0 as? any RoomHoldingDock }.first
  }

  func collapse() {
    guard expanded else { return }
    expanded = false
    readCaret()
    motion.move(to: compact)
  }

  func toggle() -> Bool {
    guard enabled, !dragging, ready() else { return false }
    hold(true)
    readCaret()
    expanded.toggle()
    motion.move(to: expanded ? full : compact)
    return true
  }

  func settled() {
    guard !dragging else { return }
    if expanded {
      refitSoon()
    } else {
      hold(false)
    }
  }

  func keepPlace() {
    guard held, textView.isScrollEnabled else { return }
    let height = textView.bounds.height
    var y = textView.contentOffset.y
    if keepsCaret, let caret = caretBottom() { y = max(y, caret - height) }
    y = max(0, min(y, textView.contentSize.height - height))
    if abs(y - textView.contentOffset.y) > 0.01 { textView.contentOffset.y = y }
  }

  private func letGo() {
    pan.view?.removeGestureRecognizer(pan)
    if held {
      expanded = false
      dragging = false
      motion.jump(to: compact)
    }
    dock = nil
    region = nil
  }

  private func hold(_ now: Bool) {
    guard held != now else { return }
    held = now
    dock?.holdRoom(now)
    onHold(now)
  }

  private func hostView() -> UIView? {
    var responder: UIResponder? = field
    while let current = responder {
      if let controller = current as? UIViewController { return controller.viewIfLoaded }
      responder = current.next
    }
    return nil
  }

  private func findRegion() -> ExpandRegionView? {
    if let region, region.window != nil { return region }
    region = pan.view.flatMap { ExpandRegionView.find(in: $0) }
    region?.onResize = { [weak self] in self?.refitSoon() }
    return region
  }

  private func ready() -> Bool {
    guard dock != nil, findRegion() != nil else { return false }
    if !motion.moving || full == 0 { full = fit() }
    lift = keyboardLift(KeyboardWatch.shared.frame)
    return full - compact >= leastTravel
  }

  private func fit() -> CGFloat {
    guard let dock, let host = pan.view else { return compact }
    let top = host.convert(host.bounds, to: dock).minY
    return max(compact, floor(field.bounds.height + top - dock.safeAreaInsets.top - standGap))
  }

  private func refitSoon() {
    guard expanded else { return }
    DispatchQueue.main.async { [weak self] in self?.refit() }
  }

  private func refit() {
    guard expanded, !dragging, !motion.moving else { return }
    let next = fit()
    guard abs(next - full) >= 1 else { return }
    full = next
    motion.move(to: full)
  }

  private func keyboardLift(_ frame: CGRect?) -> CGFloat {
    guard let frame, let window = field.window else { return 0 }
    let keyboard = window.convert(frame, from: window.screen.coordinateSpace)
    return max(0, window.bounds.maxY - window.safeAreaInsets.bottom - keyboard.minY)
  }

  @objc private func keyboardWillMove(_ note: Notification) {
    guard expanded, !dragging else { return }
    let next = keyboardLift(note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect)
    guard next != lift else { return }
    full = max(compact, full + lift - next)
    lift = next
    motion.move(to: full)
  }

  @objc private func keyboardDidMove() {
    refitSoon()
  }

  private func caretBottom() -> CGFloat? {
    guard let end = textView.selectedTextRange?.end else { return nil }
    let caret = textView.caretRect(for: end)
    return caret.isNull || caret.isInfinite ? nil : caret.maxY
  }

  private func readCaret() {
    guard textView.isFirstResponder, let caret = caretBottom() else {
      keepsCaret = false
      return
    }
    let offset = textView.contentOffset.y
    keepsCaret = caret > offset && caret <= offset + textView.bounds.height + 1
  }

  @objc private func panned() {
    switch pan.state {
    case .began:
      dragging = true
      start = motion.shown ?? field.bounds.height
      pan.setTranslation(.zero, in: nil)
      hold(true)
      readCaret()
      motion.follow(to: start)
    case .changed:
      guard dragging else { return }
      let wanted = start - pan.translation(in: nil).y
      motion.follow(to: wanted > full ? full + (wanted - full) * overpull : max(wanted, compact))
    case .possible:
      break
    default:
      guard dragging else { return }
      dragging = false
      let height = motion.shown ?? start
      let thrown = pan.state == .ended ? -pan.velocity(in: nil).y : 0
      let speed = height > full ? min(thrown, 0) : thrown
      let landing = height + speed * flingTime
      expanded = enabled && landing > (compact + full) / 2
      motion.move(to: expanded ? full : compact, speed: speed)
    }
  }

  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    guard !field.offerShown, let host = pan.view, let region = findRegion(),
      region.bounds.insetBy(dx: 0, dy: -standGap).contains(touch.location(in: region)),
      !scrollsApart(from: touch.view, in: host)
    else { return false }

    let point = touch.location(in: field)
    guard field.bounds.contains(point) else { return true }
    guard textView.isScrollEnabled else { return textView.selectedRange.length == 0 }
    return point.y < grabReach || (expanded && textView.contentOffset.y <= 0)
  }

  func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    let speed = pan.velocity(in: nil)
    guard abs(speed.y) > abs(speed.x), !textIsHeld(), ready() else { return false }
    return motion.moving || (speed.y > 0) == expanded
  }

  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
    guard other is UIPanGestureRecognizer, let host = pan.view, let view = other.view else { return false }
    return view === textView || (view !== host && host.isDescendant(of: view))
  }

  private func scrollsApart(from view: UIView?, in host: UIView) -> Bool {
    var above = view
    while let current = above, current !== host {
      if let scroller = current as? UIScrollView, scroller !== textView, scroller.isScrollEnabled,
        scroller.contentSize.height > scroller.bounds.height + 1
      {
        return true
      }
      above = current.superview
    }
    return false
  }

  private func textIsHeld() -> Bool {
    (textView.gestureRecognizers ?? []).contains { $0.state == .began || $0.state == .changed }
  }
}

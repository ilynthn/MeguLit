// SPDX-License-Identifier: GPL-3.0-or-later
// Clicks the top bar of a running MeguLit the way a person does, for tools/macos/test-top-bar.sh: real mouse events
// at the place where a button is drawn, then reads the screen (Vision) to see whether the page really changed.
// A dialog that is open but transparent reads as nothing, as it does to the person in front of it.
//   TopBarClicks <pid> <folder for screenshots of failures>
import AppKit
import ApplicationServices
import Vision

let pid = pid_t(CommandLine.arguments[1])!
let shots = URL(fileURLWithPath: CommandLine.arguments[2])
let app = AXUIElementCreateApplication(pid)
var failures = 0

func pause(_ seconds: Double) { usleep(useconds_t(seconds * 1_000_000)) }
func wait(_ seconds: Double, _ done: () -> Bool) -> Bool {
    let end = Date().addingTimeInterval(seconds)
    repeat { if done() { return true }; pause(0.25) } while Date() < end
    return false
}
func check(_ name: String, _ ok: Bool, _ detail: @autoclosure () -> String = "") {
    print(ok ? "ok      \(name)" : "not ok  \(name) \(detail())")
    fflush(stdout)
    if !ok { failures += 1; keep("failure-\(failures)") }
}

// The home window, and the status icon (layer 25), as the window server draws them.
func window(layer: Int) -> (id: CGWindowID, frame: CGRect)? {
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    for w in list where w[kCGWindowOwnerPID as String] as? pid_t == pid && w[kCGWindowLayer as String] as? Int == layer {
        guard let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b),
              (w[kCGWindowAlpha as String] as? Double ?? 0) > 0.5, layer != 0 || r.width >= 600 else { continue }
        return (w[kCGWindowNumber as String] as! CGWindowID, r)
    }
    return nil
}
func home() -> CGRect { window(layer: 0)?.frame ?? .zero }

func capture(_ url: URL) -> Bool {
    guard let id = window(layer: 0)?.id else { return false }
    let p = Process()
    p.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
    p.arguments = ["-x", "-o", "-l", String(id), url.path]
    try? p.run()
    p.waitUntilExit()
    return p.terminationStatus == 0
}
func keep(_ name: String) { _ = capture(shots.appendingPathComponent(name + ".png")) }
// All text that can be seen in the window, without spaces.
func seen() -> String {
    let url = shots.appendingPathComponent("now.png")
    guard capture(url) else { return "" }
    let request = VNRecognizeTextRequest()
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    try? VNImageRequestHandler(url: url).perform([request])
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
        .replacingOccurrences(of: " ", with: "")
}
func shows(_ words: [String]) -> Bool { let text = seen(); return words.contains { text.contains($0) } }

func post(_ type: CGEventType, _ p: CGPoint) {
    CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap)
    pause(0.08)
}
func click(_ p: CGPoint) { post(.mouseMoved, p); post(.leftMouseDown, p); post(.leftMouseUp, p) }
func escape() {
    for down in [true, false] { CGEvent(keyboardEventSource: nil, virtualKey: 53, keyDown: down)?.post(tap: .cghidEventTap); pause(0.05) }
    pause(0.5)
}

// The button's place comes from the accessibility tree, so the layout can change without changing this test.
func value(_ e: AXUIElement, _ key: String) -> AnyObject? {
    var v: AnyObject?
    return AXUIElementCopyAttributeValue(e, key as CFString, &v) == .success ? v : nil
}
func frame(_ e: AXUIElement) -> CGRect {
    var p = CGPoint.zero, s = CGSize.zero
    if let v = value(e, kAXPositionAttribute) { AXValueGetValue(v as! AXValue, .cgPoint, &p) }
    if let v = value(e, kAXSizeAttribute) { AXValueGetValue(v as! AXValue, .cgSize, &s) }
    return CGRect(origin: p, size: s)
}
func button(_ label: String, in e: AXUIElement? = nil, depth: Int = 0) -> CGRect? {
    let e = e ?? app
    if [kAXButtonRole, kAXPopUpButtonRole, kAXMenuButtonRole].contains(value(e, kAXRoleAttribute) as? String ?? "") {
        let names = [kAXTitleAttribute, kAXDescriptionAttribute].compactMap { value(e, $0) as? String }
        let r = frame(e), top = home()
        if names.contains(label), r.width > 0, r.midY < top.minY + 75 { return r }
    }
    guard depth < 30 else { return nil }
    for child in value(e, kAXChildrenAttribute) as? [AXUIElement] ?? [] {
        if let found = button(label, in: child, depth: depth + 1) { return found }
    }
    return nil
}
func center(_ r: CGRect) -> CGPoint { CGPoint(x: r.midX, y: r.midY) }

// Press one button; the words of its page must not be there before and must be there after.
func press(_ label: String, _ words: [String], _ name: String? = nil, settle: () -> Void = { escape(); escape() }) {
    settle()
    var r: CGRect?
    _ = wait(5) { r = button(label); return r != nil }
    guard let r else { return check(name ?? label, false, "no such button in the top bar") }
    guard !shows(words) else { return check(name ?? label, false, "\(words) was on screen before the click") }
    click(center(r))
    let ok = wait(12) { shows(words) }
    check(name ?? "click \(label)", ok, "at \(Int(r.midX)),\(Int(r.midY)); on screen: \(ok ? "" : String(seen().prefix(300)))")
}

guard wait(60, { window(layer: 0) != nil }) else { check("the window opens", false); exit(1) }
NSRunningApplication(processIdentifier: pid)?.activate()
check("the home page opens", wait(40) { shows(["还在开发中", "精选推荐"]) }, String(seen().prefix(300)))
for _ in 0..<3 { escape() }

press("库", ["库里还空着", "添加游戏"])
press("学习", ["日语水平", "未连接", "五十音"])
press("社区", ["阅读榜", "每周热词"])
press("日报", ["星期"])
press("首页", ["精选推荐"])
press("历史", ["今天还没有", "阅读会话"])
press("教程", ["使用教程", "带我做一遍"])
press("工具", ["修复游戏", "重新扫描"])
press("设置", ["界面与常规"])
press("关于", ["检查更新"])
press("MeguLit 菜单", ["数据与备份", "账号与登录"])
press("遇到问题？点这里反馈", ["遇到什么问题了", "发生了什么"])
press("个人主页", ["累计阅读", "最喜欢的游戏", "别人看到的", "读得最多"])
press("关闭到托盘", ["最小化到托盘"])

escape(); escape()
press("首页", ["精选推荐"], "back to the home page")
let finder = Process()
finder.executableURL = URL(fileURLWithPath: "/usr/bin/open")
finder.arguments = ["-a", "Finder"]
try? finder.run()
check("another app is in front", wait(8) { value(app, kAXFrontmostAttribute) as? Bool == false })
press("库", ["库里还空着", "添加游戏"], "first click after another app was in front", settle: {})

// The strip right of the page tabs is empty: a press there moves the window.
if let tab = button("日报") {
    let old = home(), from = CGPoint(x: old.midX + old.width * 0.2, y: tab.midY)
    post(.mouseMoved, from); post(.leftMouseDown, from); pause(0.4)
    for step in 1...10 { post(.leftMouseDragged, CGPoint(x: from.x + Double(step) * 6, y: from.y + Double(step) * 4)) }
    post(.leftMouseUp, CGPoint(x: from.x + 60, y: from.y + 40)); pause(1)
    let now = home()
    check("dragging the top bar moves the window", abs(now.minX - old.minX) > 20 || abs(now.minY - old.minY) > 15, "\(old) -> \(now)")
    press("设置", ["界面与常规"], "a click after dragging")
}

if let maximize = button("最大化 / 还原") {
    let old = home().size
    click(center(maximize))
    check("maximize", wait(5) { home().size != old }, "\(old)")
    press("历史", ["今天还没有", "阅读会话"], "a click while maximized")
}

// Hide to the status icon and come back: the page must wake up again.
press("关闭到托盘", ["最小化到托盘"], "close asks again")
for down in [true, false] { CGEvent(keyboardEventSource: nil, virtualKey: 36, keyDown: down)?.post(tap: .cghidEventTap) }
check("the window hides", wait(6) { window(layer: 0) == nil })
if let icon = window(layer: 25)?.frame {
    click(center(icon)); pause(1)
    click(CGPoint(x: icon.minX + 20, y: icon.maxY + 16))
    check("the status icon brings it back", wait(8) { window(layer: 0) != nil })
    press("教程", ["使用教程", "带我做一遍"], "教程 after coming back", settle: { pause(1) })
}

try? FileManager.default.removeItem(at: shots.appendingPathComponent("now.png"))
exit(failures == 0 ? 0 : 1)

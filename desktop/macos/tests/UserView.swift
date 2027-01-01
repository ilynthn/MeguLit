// SPDX-License-Identifier: GPL-3.0-or-later
// What a person sees of an app and does to it, for tools/macos/test-open-download.sh.
//   windows <owner>        one line "layer x y width height" per visible window of that process
//   click <x> <y>, escape  one real mouse click or press of Esc
import CoreGraphics
import Foundation

let args = Array(CommandLine.arguments.dropFirst())
func post(_ events: [CGEvent?]) {
    for event in events {
        event?.post(tap: .cghidEventTap)
        usleep(80_000)
    }
}
switch args.first {
case "windows":
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    for window in list where window[kCGWindowOwnerName as String] as? String == args[1] {
        guard let bounds = window[kCGWindowBounds as String] as? NSDictionary, let rect = CGRect(dictionaryRepresentation: bounds),
              (window[kCGWindowAlpha as String] as? Double ?? 0) > 0.5 else { continue }
        print(window[kCGWindowLayer as String] ?? 0, Int(rect.minX), Int(rect.minY), Int(rect.width), Int(rect.height))
    }
case "click":
    let point = CGPoint(x: Double(args[1])!, y: Double(args[2])!)
    post([.mouseMoved, .leftMouseDown, .leftMouseUp].map {
        CGEvent(mouseEventSource: nil, mouseType: $0, mouseCursorPosition: point, mouseButton: .left)
    })
case "escape":
    post([true, false].map { CGEvent(keyboardEventSource: nil, virtualKey: 53, keyDown: $0) })
default:
    exit(2)
}

// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit

_ = NSApplication.shared.setActivationPolicy(.prohibited)
let args = CommandLine.arguments
guard (2...4).contains(args.count), let owner = Int32(args[1]), owner > 0 else { exit(2) }
let reader = args.count > 2 ? Int32(args[2]) : nil
let previousOrigin = args.count == 4 ? args[3] : nil
let until = Date().addingTimeInterval(20)
repeat {
    let rows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String:Any]] ?? []
    let matches = rows.filter { ($0[kCGWindowOwnerPID as String] as? Int32) == owner &&
        ($0[kCGWindowLayer as String] as? Int) == 0 }
    if matches.count == 1, let id = matches[0][kCGWindowNumber as String] as? UInt32 {
        // CoreGraphics lists windows front to back. Check the shell owns a
        // visible window above the game with exactly the game's screen bounds.
        let above = rows.prefix { ($0[kCGWindowNumber as String] as? UInt32) != id }
        let bounds = matches[0][kCGWindowBounds as String] as? NSDictionary
        if reader == nil {
            print(id)
            exit(0)
        }
        if let x = bounds?["X"] as? NSNumber, let y = bounds?["Y"] as? NSNumber {
            let origin = "\(x),\(y)"
            if origin != previousOrigin && above.contains(where: { ($0[kCGWindowOwnerPID as String] as? Int32) == reader &&
                bounds == $0[kCGWindowBounds as String] as? NSDictionary }) {
                print(origin)
                exit(0)
            }
        }
    }
    Thread.sleep(forTimeInterval: 0.15)
} while Date() < until
exit(3)

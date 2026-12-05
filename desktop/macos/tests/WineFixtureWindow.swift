// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit

_ = NSApplication.shared.setActivationPolicy(.prohibited)
let args = CommandLine.arguments
guard (2...4).contains(args.count) else { exit(2) }
let owners = Set(args[1].split(separator: ",").compactMap { Int32($0) })
guard !owners.isEmpty, owners.allSatisfy({ $0 > 0 }) else { exit(2) }
let reader = args.count > 2 ? Int32(args[2]) : nil
let previousOrigin = args.count == 4 ? args[3] : nil
let until = Date().addingTimeInterval(20)

// The reader shows only over the frontmost application, as it does once a player
// clicks the game. Nobody clicks on a runner, and Wine does not activate itself.
func bringToFront(_ pid: Int32) -> Bool {
    guard let game = NSRunningApplication(processIdentifier: pid) else { return false }
    let started = Date()
    var scripted = false
    repeat {
        if NSWorkspace.shared.frontmostApplication?.processIdentifier == pid || game.isActive { return true }
        game.activate(options: [.activateAllWindows])
        // macOS 14 and later may decline activation requested by a background process.
        if !scripted && Date().timeIntervalSince(started) > 3 {
            scripted = true
            let events = Process()
            events.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
            events.arguments = ["-e", "tell application \"System Events\" to set frontmost of (first process whose unix id is \(pid)) to true"]
            try? events.run()
            events.waitUntilExit()
        }
        RunLoop.current.run(until: Date().addingTimeInterval(0.25))
    } while Date().timeIntervalSince(started) < 12
    let front = NSWorkspace.shared.frontmostApplication
    let name = front?.localizedName ?? ""
    FileHandle.standardError.write(Data("frontmost stayed \(front?.processIdentifier ?? 0) \(name)\n".utf8))
    return false
}
repeat {
    let rows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String:Any]] ?? []
    let matches = rows.filter { owners.contains($0[kCGWindowOwnerPID as String] as? Int32 ?? 0) &&
        ($0[kCGWindowLayer as String] as? Int) == 0 }
    if matches.count == 1, let id = matches[0][kCGWindowNumber as String] as? UInt32 {
        // CoreGraphics lists windows front to back. Check the shell owns a
        // visible window above the game with exactly the game's screen bounds.
        let above = rows.prefix { ($0[kCGWindowNumber as String] as? UInt32) != id }
        let bounds = matches[0][kCGWindowBounds as String] as? NSDictionary
        if reader == nil {
            guard let owner = matches[0][kCGWindowOwnerPID as String] as? Int32 else { exit(3) }
            guard bringToFront(owner) else { exit(4) }
            print(owner, id)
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

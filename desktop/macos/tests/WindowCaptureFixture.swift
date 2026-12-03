// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit
import CoreGraphics

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
app.finishLaunching()
let rect = NSRect(x: 80, y: 80, width: 320, height: 180)
func fixture(_ color: NSColor) -> NSWindow {
    let window = NSWindow(contentRect: rect, styleMask: .borderless, backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.backgroundColor = color
    window.orderFrontRegardless()
    return window
}
let game = fixture(.green)
let overlay = fixture(.magenta)
defer { overlay.close(); game.close() }
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.25))
let task = Process()
let output = Pipe(), errors = Pipe()
task.executableURL = URL(fileURLWithPath: CommandLine.arguments[1])
task.arguments = ["capture", String(ProcessInfo.processInfo.processIdentifier), String(game.windowNumber)]
task.standardOutput = output
task.standardError = errors
try task.run()
let data = output.fileHandleForReading.readDataToEndOfFile()
task.waitUntilExit()
if task.terminationStatus != 0 {
    let error = String(decoding: errors.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
    guard error.trimmingCharacters(in: .whitespacesAndNewlines) == "SCREEN_CAPTURE_PERMISSION", data.isEmpty else {
        fatalError("Unexpected capture failure: " + error)
    }
    print("UNVERIFIED single-window pixels: no screen recording permission; verified empty result")
} else {
    guard let frame = NSBitmapImageRep(data: data), frame.pixelsWide >= 320, frame.pixelsHigh >= 180,
          let pixel = frame.colorAt(x: frame.pixelsWide / 2, y: frame.pixelsHigh / 2)?.usingColorSpace(.sRGB),
          pixel.greenComponent > 0.7, pixel.redComponent < 0.3, pixel.blueComponent < 0.3 else {
        fatalError("Covered target did not yield its own green surface")
    }
    print("PASS single-window JPEG contains the green game, excluding the magenta overlay")
}

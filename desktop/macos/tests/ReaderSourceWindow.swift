// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit

let app = NSApplication.shared
app.setActivationPolicy(.regular)
app.finishLaunching()
let game = NSWindow(contentRect: NSRect(x: 160, y: 160, width: 700, height: 450),
                    styleMask: .borderless, backing: .buffered, defer: false)
game.isReleasedWhenClosed = false
game.backgroundColor = .darkGray
game.orderFrontRegardless()
app.activate(ignoringOtherApps: true)
let target = "\(ProcessInfo.processInfo.processIdentifier):\(game.windowNumber)\n"
FileHandle.standardOutput.write(Data(target.utf8))
app.run()

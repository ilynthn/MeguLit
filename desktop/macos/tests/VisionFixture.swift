// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit

// Coordinates here are bottom-left pixels. The OCR contract returns top-left pixels.
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 800, pixelsHigh: 360,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
    bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
NSColor.white.setFill()
NSBezierPath(rect: NSRect(x: 0, y: 0, width: 800, height: 360)).fill()
("日本語の勉強" as NSString).draw(at: NSPoint(x: 60, y: 220), withAttributes: [
    .font: NSFont.systemFont(ofSize: 55), .foregroundColor: NSColor.black
])
NSGraphicsContext.restoreGraphicsState()
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))

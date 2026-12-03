// SPDX-License-Identifier: GPL-3.0-or-later
import AppKit
import CoreGraphics
import Foundation
import ImageIO
import ScreenCaptureKit
import UniformTypeIdentifiers
import Vision

struct CaptureError: Error {
    let code: String
    init(_ code: String) { self.code = code }
}

@available(macOS 12, *)
func recognize(_ url: URL) throws -> Data {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw CaptureError("IMAGE_UNREADABLE")
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    guard try request.supportedRecognitionLanguages().contains("ja-JP") else {
        throw CaptureError("JAPANESE_OCR_UNAVAILABLE")
    }
    request.recognitionLanguages = ["ja-JP"]
    try VNImageRequestHandler(cgImage: image).perform([request])
    let rows: [[String: Any]] = (request.results ?? []).compactMap { observation in
        guard let best = observation.topCandidates(1).first else { return nil }
        let box = VNImageRectForNormalizedRect(observation.boundingBox, image.width, image.height).integral
        return ["text": best.string, "x": Int(box.minX), "y": image.height - Int(box.maxY),
                "w": Int(box.width), "h": Int(box.height), "confidence": best.confidence, "pass": "plain"]
    }
    return try JSONSerialization.data(withJSONObject: rows)
}

@available(macOS 14, *)
@MainActor
func snapshot(_ owner: pid_t, _ id: CGWindowID) async throws -> Data {
    // The Node-launched helper is a separate process from the WKWebView host.
    // Establish its own WindowServer connection before querying capture access.
    NSApplication.shared.setActivationPolicy(.prohibited)
    guard CGPreflightScreenCaptureAccess() else { throw CaptureError("SCREEN_CAPTURE_PERMISSION") }
    let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
    guard let window = content.windows.first(where: {
        $0.windowID == id && $0.owningApplication?.processID == owner
    }) else { throw CaptureError("WINDOW_GONE") }
    let filter = SCContentFilter(desktopIndependentWindow: window)
    let config = SCStreamConfiguration()
    let scale = CGFloat(filter.pointPixelScale)
    config.width = Int((filter.contentRect.width * scale).rounded())
    config.height = Int((filter.contentRect.height * scale).rounded())
    guard config.width > 0, config.height > 0 else { throw CaptureError("EMPTY_WINDOW") }
    config.showsCursor = false
    config.ignoreShadowsSingleWindow = true
    let image = try await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
    let output = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(output, UTType.jpeg.identifier as CFString, 1, nil) else {
        throw CaptureError("ENCODE_FAILED")
    }
    CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
    guard CGImageDestinationFinalize(dest) else { throw CaptureError("ENCODE_FAILED") }
    return output as Data
}

@main struct Capture {
    static func main() async {
        do {
            let args = Array(CommandLine.arguments.dropFirst())
            let output: Data
            if args.count == 2, args[0] == "ocr" {
                guard #available(macOS 12, *) else { throw CaptureError("JAPANESE_OCR_UNAVAILABLE") }
                output = try recognize(URL(fileURLWithPath: args[1]))
            } else if args.count == 3, args[0] == "capture",
                      let owner = Int32(args[1]), owner > 0, let window = UInt32(args[2]), window > 0 {
                guard #available(macOS 14, *) else { throw CaptureError("SCREEN_CAPTURE_UNAVAILABLE") }
                output = try await snapshot(owner, window)
            } else { throw CaptureError("INVALID_ARGUMENTS") }
            FileHandle.standardOutput.write(output)
        } catch {
            let code = (error as? CaptureError)?.code ?? "NATIVE_OPERATION_FAILED"
            FileHandle.standardError.write(Data((code + "\n").utf8))
            exit(1)
        }
    }
}

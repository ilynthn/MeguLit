// SPDX-License-Identifier: GPL-3.0-or-later
// Replay for validation/calibration-ocr-angle.test.cjs. The real native/GameStyleProbe.cs is compiled against this file instead of
// the Windows OCR metadata: the types below stand in for the system's OCR at the API boundary only, and its recognizer answers
// with what Windows OCR gave for one frame of the running game on 2026-12-03 (魔法少女ノ魔女裁判 1.1.2, 1600x900): TextAngle -5 and
// the word boxes of the two dialogue rows and of the Auto button. Everything from that answer on is the probe's own code, entered
// through its command line (`--image <picture> <source>`), as the app's measurement is. The game drew the first glyph of that line
// at (363,729); the picture drawn here has the line's ink in the same place.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

namespace Windows.Foundation {
 public enum AsyncStatus { Started, Completed }
 public interface IAsyncOperation<T> { AsyncStatus Status { get; } void Cancel(); void Close(); T GetResults(); }
 public sealed class Done<T> : IAsyncOperation<T> {
  readonly T value; public Done(T v) { value = v; }
  public AsyncStatus Status { get { return AsyncStatus.Completed; } }
  public void Cancel() { } public void Close() { } public T GetResults() { return value; }
 }
 public struct Rect { public double X, Y, Width, Height; public Rect(double x, double y, double w, double h) { X = x; Y = y; Width = w; Height = h; } }
}
namespace Windows.Globalization { public sealed class Language { public Language(string tag) { } } }
namespace Windows.Storage.Streams {
 using Windows.Foundation;
 public sealed class InMemoryRandomAccessStream : IDisposable { public object GetOutputStreamAt(ulong at) { return this; } public void Seek(ulong at) { } public void Dispose() { } }
 public sealed class DataWriter : IDisposable {
  public DataWriter(object stream) { } public void WriteBytes(byte[] bytes) { }
  public IAsyncOperation<uint> StoreAsync() { return new Done<uint>(0); } public IAsyncOperation<bool> FlushAsync() { return new Done<bool>(true); }
  public object DetachStream() { return null; } public void Dispose() { }
 }
}
namespace Windows.Graphics.Imaging {
 using Windows.Foundation;
 public enum BitmapPixelFormat { Bgra8 } public enum BitmapAlphaMode { Premultiplied }
 public sealed class SoftwareBitmap : IDisposable { public void Dispose() { } }
 public sealed class BitmapDecoder {
  public static IAsyncOperation<BitmapDecoder> CreateAsync(object stream) { return new Done<BitmapDecoder>(new BitmapDecoder()); }
  public IAsyncOperation<SoftwareBitmap> GetSoftwareBitmapAsync(BitmapPixelFormat format, BitmapAlphaMode alpha) { return new Done<SoftwareBitmap>(new SoftwareBitmap()); }
 }
}
namespace Windows.Media.Ocr {
 using Windows.Foundation;
 public sealed class OcrWord { public string Text { get; set; } public Rect BoundingRect { get; set; } }
 public sealed class OcrLine { public string Text { get; set; } public IReadOnlyList<OcrWord> Words { get; set; } }
 public sealed class OcrResult { public IReadOnlyList<OcrLine> Lines { get; set; } public double? TextAngle { get; set; } public string Text { get; set; } }
 public sealed class OcrEngine {
  public static OcrResult Recorded;
  public static OcrEngine TryCreateFromLanguage(Windows.Globalization.Language language) { return new OcrEngine(); }
  public IAsyncOperation<OcrResult> RecognizeAsync(Windows.Graphics.Imaging.SoftwareBitmap bitmap) { return new Done<OcrResult>(Recorded); }
 }
}

static class OcrAngleReplay {
 static Windows.Media.Ocr.OcrLine Line(string[] texts, int[][] boxes) {
  var words = new List<Windows.Media.Ocr.OcrWord>();
  for (int i = 0; i < texts.Length; i++) words.Add(new Windows.Media.Ocr.OcrWord { Text = texts[i], BoundingRect = new Windows.Foundation.Rect(boxes[i][0], boxes[i][1], boxes[i][2], boxes[i][3]) });
  return new Windows.Media.Ocr.OcrLine { Text = String.Join(" ", texts), Words = words };
 }
 // args: <angle the recognizer reports> <work folder>
 static int Main(string[] args) {
  bool single = args[0] == "single";
  double angle = single ? 0 : Double.Parse(args[0], System.Globalization.CultureInfo.InvariantCulture);
  string source = "桜羽エマは周囲の悪意に耳を塞ぎたかった。";
  var lines = new List<Windows.Media.Ocr.OcrLine> {
   Line(new[] { "桜", "羽", "=", "マ", "は", "周", "囲", "の", "悪", "意", "に" }, new[] { new[] { 335, 689, 29, 29 }, new[] { 365, 693, 27, 27 }, new[] { 395, 702, 25, 15 }, new[] { 425, 704, 25, 17 }, new[] { 455, 702, 24, 24 }, new[] { 481, 702, 28, 29 }, new[] { 511, 704, 28, 30 }, new[] { 542, 712, 24, 22 }, new[] { 569, 711, 28, 27 }, new[] { 598, 712, 30, 29 }, new[] { 631, 717, 23, 24 } }),
   Line(new[] { "耳", "を", "塞", "ぎ", "た", "か", "。", "た", "。" }, new[] { new[] { 331, 738, 28, 27 }, new[] { 364, 740, 22, 27 }, new[] { 390, 742, 28, 27 }, new[] { 425, 745, 22, 27 }, new[] { 451, 748, 23, 26 }, new[] { 479, 752, 26, 23 }, new[] { 511, 764, 19, 13 }, new[] { 539, 756, 23, 26 }, new[] { 565, 775, 9, 9 } }),
   Line(new[] { "を", "Auto" }, new[] { new[] { 5, 768, 32, 33 }, new[] { 49, 771, 51, 22 } }),
  };
  if (single) {
   // CLANNAD（克兰娜德）, 1243 x 933. OCR returns a word per glyph. The narrow comma was dropped.
   source = "岡崎、僕の背中はおまえに任せるぜ";
   lines.Clear();
   lines.Add(Line(new[] { "岡","崎","僕","の","背","中","は","お","ま","え","に","任","せ","る","ぜ" }, new[] {
    new[] {452,768,27,30}, new[] {484,767,33,31}, new[] {552,767,31,31}, new[] {588,771,27,24},
    new[] {621,766,29,33}, new[] {657,767,26,32}, new[] {691,769,27,27}, new[] {724,769,27,28},
    new[] {761,767,21,29}, new[] {794,768,25,29}, new[] {827,770,26,25}, new[] {858,767,32,31},
    new[] {892,767,31,27}, new[] {931,769,23,28}, new[] {960,766,33,29} }));
  }
  Windows.Media.Ocr.OcrEngine.Recorded = new Windows.Media.Ocr.OcrResult { Lines = lines, TextAngle = angle };
  // The frame: a dark picture with the line's ink where the game drew it (rows at y 729 and 777 from x 363), so the colours the probe
  // samples under its boxes are the text's.
  string file = Path.Combine(args[1], "frame.png");
  using (var frame = new Bitmap(single ? 1243 : 1600, single ? 933 : 900, PixelFormat.Format24bppRgb)) {
   using (var g = Graphics.FromImage(frame)) {
    g.Clear(Color.FromArgb(52, 46, 52));
    using (var ink = new SolidBrush(Color.FromArgb(248, 248, 248))) {
     if (single) {
      for (int i = 0; i < 16; i++) if (i != 2) g.FillRectangle(ink, 453 + i * 34, 768, 24, 29);
     } else {
      for (int i = 0; i < 11; i++) g.FillRectangle(ink, 363 + i * 28.5f + 4, 729, 18, 25);
      for (int i = 0; i < 8; i++) g.FillRectangle(ink, 363 + i * 28.5f + 4, 777, 18, 23);
     }
    }
   }
   frame.Save(file, ImageFormat.Png);
  }
  return GameStyleProbe.Main(new[] { "--image", file, source });
 }
}

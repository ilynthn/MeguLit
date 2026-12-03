// SPDX-License-Identifier: GPL-3.0-or-later
// Where a Windows OCR box is on the picture that was read.
// When OCR finds slanted writing it reports OcrResult.TextAngle and gives every word box in the picture turned upright by that
// angle about its centre, not in the picture's own coordinates. 2026-12-03 (owner, test pack combined-1203a, 魔法少女ノ魔女裁判,
// measured on the running game): on the classroom scene (chalk scrawls on the blackboard) the angle is -5 degrees; the first glyph
// of the dialogue, drawn at (363,729) of 1600x900, came back as a box at (335,689) and the boxes of one horizontal row climbed from
// y 689 to 717. Every reader of OCR boxes turns them back here: the style probe (GameStyleProbe.cs), the page locator
// (PageLocator.cs) and the text mask (GameTextMask.cs). What an angle too large to read means is each caller's own rule.
// C# 5 (the .NET Framework csc).
using System;
using System.Drawing;

static class OcrGeometry {
 // One point of the upright picture, in the coordinates of the picture that was read.
 public static void ToPicture(double x, double y, double angle, int imageWidth, int imageHeight, out double px, out double py) {
  double radians = angle * Math.PI / 180, cos = Math.Cos(radians), sin = Math.Sin(radians), cx = imageWidth / 2.0, cy = imageHeight / 2.0;
  px = (x - cx) * cos - (y - cy) * sin + cx; py = (x - cx) * sin + (y - cy) * cos + cy;
 }
 // For measuring (where a glyph is, how big): the box's centre turned back, its size kept. A word is one glyph or a few, so the
 // angle moves it and does not change its size; the bounds of the turned corners would be a few pixels larger on every side.
 public static RectangleF Upright(double x, double y, double width, double height, double angle, int imageWidth, int imageHeight) {
  if (angle == 0) return new RectangleF((float)x, (float)y, (float)width, (float)height);
  double px, py; ToPicture(x + width / 2, y + height / 2, angle, imageWidth, imageHeight, out px, out py);
  return new RectangleF((float)(px - width / 2), (float)(py - height / 2), (float)width, (float)height);
 }
 public static Rectangle Upright(Rectangle box, double angle, int imageWidth, int imageHeight) {
  if (angle == 0) return box;
  RectangleF r = Upright(box.Left, box.Top, box.Width, box.Height, angle, imageWidth, imageHeight);
  return new Rectangle((int)Math.Round(r.X), (int)Math.Round(r.Y), box.Width, box.Height);
 }
 // For covering (everything the word can touch): the bounds of the four turned corners, inside the picture.
 public static Rectangle Bounds(double x, double y, double width, double height, double angle, int imageWidth, int imageHeight) {
  double left = Double.MaxValue, top = Double.MaxValue, right = Double.MinValue, bottom = Double.MinValue;
  foreach (var corner in new[] { new[] { x, y }, new[] { x + width, y }, new[] { x, y + height }, new[] { x + width, y + height } }) {
   double px, py; ToPicture(corner[0], corner[1], angle, imageWidth, imageHeight, out px, out py);
   left = Math.Min(left, px); right = Math.Max(right, px); top = Math.Min(top, py); bottom = Math.Max(bottom, py);
  }
  return Rectangle.Intersect(new Rectangle(0, 0, imageWidth, imageHeight), Rectangle.FromLTRB((int)Math.Floor(left), (int)Math.Floor(top), (int)Math.Ceiling(right), (int)Math.Ceiling(bottom)));
 }
 // The word boxes OCR gave for the two dialogue rows of that 1600x900 frame (TextAngle -5), and where the game drew the rows:
 // first row ink left 363, top 729, right 677, bottom 754; second row top 777. The self-tests of the three readers use them.
 public const double SampleAngle = -5; public const int SampleWidth = 1600, SampleHeight = 900;
 public static readonly double[][] SampleFirstRow = { new double[]{335,689,29,29}, new double[]{365,693,27,27}, new double[]{395,702,25,15}, new double[]{425,704,25,17}, new double[]{455,702,24,24}, new double[]{481,702,28,29}, new double[]{511,704,28,30}, new double[]{542,712,24,22}, new double[]{569,711,28,27}, new double[]{598,712,30,29}, new double[]{631,717,23,24} };
 public static readonly double[][] SampleSecondRow = { new double[]{331,738,28,27}, new double[]{364,740,22,27}, new double[]{390,742,28,27}, new double[]{425,745,22,27}, new double[]{451,748,23,26}, new double[]{479,752,26,23}, new double[]{539,756,23,26} };
 public static readonly Rectangle SampleFirstInk = Rectangle.FromLTRB(363, 729, 677, 754);
 public const int SampleSecondTop = 777;
}

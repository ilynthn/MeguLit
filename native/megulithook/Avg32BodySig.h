// SPDX-License-Identifier: GPL-3.0-or-later
// AVG32 (Visual Art's before RealLive): the message window in the program's own code. Every build so far is one source, so the shape of
// the code finds it and says where everything is; nothing is measured per game. tools/engine-sigs/avg32-body.cjs reads the patterns from
// here and is the reference for the self-test.
#pragma once
#include "CodePattern.h"
namespace Avg32BodySig {
using namespace CodePattern;
enum { Columns = 80, Rows = 20, PutSmoothReturn = 0x29, EmitBytes = 0x300, SmoothSize = 24 };
// one character of the script's text goes into the message window: 【 and 】 are not drawn, they say that the name stands between them
static const char Emit[] = "55 8b ec a1 {plateMode} 53 85 c0 56 74 14 8b 45 0c 8b 4d 08 50 51 e8 ?? ?? ?? ?? 83 c4 08 5e 5b 5d c3 8b 75 08 8a 0e 80 f9 81 75 5c 80 7e 01 7a 75 2e a1 {column} 8b 0d ?? ?? ?? ?? 8b 15 ?? ?? ?? ?? 03 c1 03 d0 5e a3 {column} 89 15 {indent} c7 05 {naming} 00 00 00 00 5b 5d c3 80 f9 81 75 23 80 7e 01 79 75 1d b8 02 00 00 00 5e a3 {indent} a3 {column} c7 05 {naming} 01 00 00 00 5b 5d c3";
// the same routine hands it to the window
static const char EmitPut[] = "a1 {smooth} 85 c0 75 2e 8b 15 ?? ?? ?? ?? a1 ?? ?? ?? ?? 8b 1d ?? ?? ?? ?? 6a fc 8d 0c 42 8b 15 {row} a1 {column} 56 c1 e1 04 03 cb 51 6a 00 52 50 eb 31 8b 0d ?? ?? ?? ?? 8b 15 ?? ?? ?? ?? 8b 1d ?? ?? ?? ?? 6a 00 8d 04 51 8b 15 {column} 8b 0d {row} 56 c1 e0 04 03 c3 83 c2 fe 50 6a 00 51 52 6a 00 e8 {>put}";
// and moves on; half as far for a half-width one
static const char Advance[] = "8b 0d {advance} a1 {column} 03 c1 5e a3 {column} 5b 5d c3";
// a character into a window: its cell of the window's text (80 x 20 half-width cells) and its place on the canvas. Shift-JIS only: a build patched for another code page is another engine
static const char Put[] = "55 8b ec a1 {smooth} 85 c0 74 22 8b 45 1c 8b 4d 18 8b 55 14 50 8b 45 10 51 8b 4d 0c 52 8b 55 08 50 51 52 e8 {>putSmooth} 83 c4 18 5d c3 8b 45 08 8b 55 10 53 56 8d 0c c0 8d 34 92 57 8b 7d 0c 8d 04 48 8b 5d 1c c1 e0 02 c1 e6 04 8b 88 {colours} 03 f7 8d 3c 71 33 c9 8a 4d 14 8a 6d 18 66 89 0f 8a 0b 80 f9 81 72 05 80 f9 9f 76 0a 80 f9 e0 72 23 80 f9 fc 77 1e 66 8b 0b 8b 98 {chars} 66 89 4d 10 66 89 0c 33 66 8b 0f 66 89 4f 02 c6 45 12 00 eb 10 8b b8 {chars} 88 4d 10 88 0c 37 c6 45 11 00 8b 4d 18 8b b0 {y} 51 8d 4d 10 51 8b 88 {marginY} 8b b8 {x} 03 ce 8b 35 {rowStep} 0f af f2 8b 90 {marginX} a1 {cellWidth} 0f af 45 0c 03 ce 03 d7 51 8b 4d 20 03 ca 03 c1 50 e8 {>draw} 83 c4 10 5f 5e 5b 5d c3";
// the same with the game's own smoothed 24 px font
static const char PutSmooth[] = "55 8b ec 8b 45 08 8b 55 0c 53 56 57 8b 75 10 8d 3c c0 8d 0c b6 8d 04 78 8b 3d {cellWidth} 0f af fa c1 e1 04 c1 e0 02 03 ca 8b 90 {x} 8b 98 {chars} 03 d7 8b 3d {rowStep} 0f af fe 8b b0 {y} 03 f7 8b 7d 1c 66 8b 3f 66 89 7d 10 66 89 3c 0b 8b b8 {colours} 8b 45 18 50 66 89 04 4f 8d 45 10 50 56 52 c6 45 12 00 e8 {>drawSmooth}";
// the character onto the screen and into the copy the window is put back from
static const char Draw[] = "55 8b ec 8b 45 14 53 56 57 a8 10 8b f0 74 4d 8b 5d 10 8b 4d 0c 8b 55 08 8b f8 a1 ?? ?? ?? ?? 83 e6 20 83 e7 0f 50 a1 ?? ?? ?? ?? 56 57 53 51 52";
// a window's text drawn again from its cells
static const char Redraw[] = "55 8b ec 83 ec 24 a1 ?? ?? ?? ?? 53 33 db 3b c3 0f 85 ?? ?? ?? ?? 39 1d {smooth} 74 11 8b 45 08 50 e8 {>redrawSmooth}";
// every text is drawn grey while lines read before are shown
static const char Recall[] = "66 8b 32 a1 {recall} c1 ee 08 83 e6 0f 85 c0 74 05 be 0f 00 00 00";
// the size of the font
static const char Text[] = "55 8b ec 83 ec 0c 8b 4d 18 a1 {size} 53 8b 5d 10 85 c9 57 89 5d fc";
// the colours
static const char Ink[] = "8b 45 18 8b 0d {palette} 8b 14 81 52 56 ff 15 ?? ?? ?? ??";
// the canvas: a picture as wide and as high as it
static const char Canvas[] = "8b 15 {height} 56 a3 ?? ?? ?? ?? a1 {width} 6a 01 6a 01 52 50 ff 15 ?? ?? ?? ??";
// a window is up or not
static const char Close[] = "8d 0c db 8d 04 4b 8b 0c 85 {open} 85 c9 0f 84 ?? ?? ?? ?? 53 c7 04 85 {open} 00 00 00 00 e8 ?? ?? ?? ?? 83 c4 04 33 c0 5b";
struct Result { bool ok = false; std::string why; Fields f; };
inline Result FindAll(const Image &m) {
  Result r; unsigned emit = 0, from = 0, at = 0; auto no = [&](const char *why) { r.why = why; return r; };
  if (!Find(m, Emit, &r.f, &emit)) return no("no message window of this engine");
  if (!Find(m, EmitPut, &r.f, &from) || from <= emit || from - emit > EmitBytes || !Find(m, Advance, &r.f, &at) || at <= from || at - emit > EmitBytes) return no("another way of typing");
  if (!Find(m, Put, &r.f, &at) || !r.f.set("put", at) || !Find(m, PutSmooth, &r.f, &at) || !r.f.set("putSmooth", at) || !Find(m, Draw, &r.f, &at) || !r.f.set("draw", at)) return no("another way of drawing a character");
  if (!Find(m, Redraw, &r.f, &at) || !Find(m, Recall, &r.f, nullptr)) return no("no way to draw a window again");
  r.f.set("redraw", at);
  if (!Find(m, Text, &r.f, &at) || !Find(m, Ink, &r.f, nullptr) || !Find(m, Canvas, &r.f, &at) || !Find(m, Close, &r.f, &at)) return no("another window");
  unsigned bytes = 0; for (const char *p = EmitPut; *p;) { if (*p == ' ') { p++; continue; } if (*p == '{') { bytes += 4; p = std::strchr(p, '}') + 1; } else { bytes++; p += 2; } }
  r.f.set("emit", emit); r.f.set("typed", from + bytes); // typed: where the window's routine returns to for a character of the script
  r.ok = true; return r;
}
}

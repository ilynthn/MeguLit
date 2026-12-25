// SPDX-License-Identifier: GPL-3.0-or-later
// MED (docs/engine-med-embed.md): the table of characters the message window is drawn from each frame, and what stands in it. Rules only,
// without the game (selftest/medbody.cpp). The engine is built with register arguments (eax, edx, ecx) and its tables lie at fixed places.
#pragma once
#include <string>
#include <vector>
#include "BodyPage.h"
#include "CodePattern.h"
namespace MedText {
enum : int { Most = 2000 };
struct Hit {
  unsigned draw = 0, add = 0, sized = 0;                        // the frame's draw; one character added at the message's size, at another size
  unsigned count = 0, start = 0, x = 0, y = 0, rows = 0, color = 0, size = 0, kind = 0, fade = 0; // the table, a column each
  unsigned ox[3] = {}, oy[3] = {}, close = 0, pitch = 0, letter = 0, lower = 0, area = 0, message = 0;
};
inline Hit Find(const CodePattern::Image &m) {
  using CodePattern::Find; Hit h, none; CodePattern::Fields f;
  if (!Find(m, "55 8B EC 83 C4 ?? 89 45 FC 33 C0 89 45 DC 89 45 C8 83 3D {speed} 00 75 0A C7 05 {speed} 64 00 00 00 8B 15 {start} 89 55 E0 E9 ?? ?? ?? ?? 8B 4D E0 83 3C 8D {kind} 01 0F 85", &f, &h.draw)) return none;
  if (!Find(m, "55 8B EC 83 C4 ?? 89 4D F4 89 55 F8 89 45 FC 83 7D FC 20 0F 8C ?? ?? ?? ?? A1 {count} 8B 55 F4 89 14 85 {x} 8B 0D {count} 8B 45 0C 89 04 8D {y} 8B 15 {row} 42 8B 0D {count} 89 14 8D {rows} A1 {count} 8B 55 F8 89 14 85 {color} 8B 0D {count} 33 C0 89 04 8D {size}", &f, &h.add)) return none;
  if (!Find(m, "55 8B EC 83 C4 ?? 89 4D F4 89 55 F8 89 45 FC 83 7D FC 20 0F 8C ?? ?? ?? ?? 8B 45 08 83 C0 0C 89 45 E4 8B 55 08 83 C2 14 89 55 E0 8B 0D {count} 8B 45 F4 89 04 8D {x}", &f, &h.sized)) return none;
  for (const char *s : {"8B 45 E0 83 3C 85 {fade} 00 7E ?? 8B 55 E0 8B 0D {speed} 29 0C 95 {fade}",
      "A1 {ox0} 03 05 {ox1} 03 05 {ox2} 8B 55 E0 03 04 95 {x} 89 45 D8 83 3D {close} 00 74",
      "8B 0D {pitch} 83 C1 F8 0F AF D1 A1 {oy0} 03 05 {oy1} 03 05 {oy2} 03 D0 83 C2 04",
      "8B 15 {oy0} 03 15 {oy1} 03 15 {oy2} 8B 4D E0 03 14 8D {y}",
      "83 C1 0C 89 0D {wide} A1 {letter} 83 C0 16 A3 {high}", "83 C1 06 2B 0D {lower} 89 4D B4",
      "56 57 8D 7D F0 BE {area} B9 04 00 00 00 F3 A5 5F 5E 56 57 8D 7D E0 BE ?? ?? ?? ?? B9 04 00 00 00 F3 A5"}) if (!Find(m, s, &f, nullptr)) return none;
  // the text the engine keeps of the page, to put it back after a load (MedBody.h Kept); a build without it only leaves such a page to the game
  if (Find(m, "A1 {message} 8B 10 FF 52 14 85 C0 75 ?? 33 C9 89 0D", &f, nullptr)) h.message = f.get("message");
  struct { const char *name; unsigned *to; } all[] = {{"count", &h.count}, {"start", &h.start}, {"x", &h.x}, {"y", &h.y}, {"rows", &h.rows}, {"color", &h.color}, {"size", &h.size}, {"kind", &h.kind}, {"fade", &h.fade},
    {"ox0", h.ox}, {"ox1", h.ox + 1}, {"ox2", h.ox + 2}, {"oy0", h.oy}, {"oy1", h.oy + 1}, {"oy2", h.oy + 2}, {"close", &h.close}, {"pitch", &h.pitch}, {"letter", &h.letter}, {"lower", &h.lower}, {"area", &h.area}};
  for (auto &a : all) { *a.to = f.get(a.name); if (!m.has(*a.to, 4)) { /* data without contents ends the image early */ if (*a.to < m.va) return none; } }
  return h;
}
// one row of the table: kind 0 a picture of its own, 1 a wait or another order, 2 and up the kana from ぁ on
struct Entry { int kind, fade, x, y, row, color, size; unsigned short code; bool other; };
struct Window { int ox, oy, close, pitch, letter, lower; };
struct Char { unsigned short code; long x, y, size; unsigned rgb; };
struct Shown { std::vector<Char> line, ruby; bool known = true, other = false, whole = true; };
// the engine gives its sizes to the font as points
inline long Pixels(int points) { return (points * 8 + 3) / 6; }
inline Shown Read(const std::vector<Entry> &all, const Window &w) {
  Shown s;
  for (const Entry &e : all) {
    if (e.kind == 1) { if (e.fade > 0) break; continue; } // what comes after a wait is not drawn yet
    if (e.fade >= 200) { s.whole = false; continue; }
    const unsigned short code = e.kind ? (unsigned short)(0x829f + e.kind - 2) : e.code;
    if (!code) { s.known = false; continue; }
    const long y = w.close && e.row ? (e.row - 1) * (w.pitch - 8) + w.oy + 4 : e.y + w.oy;
    const Char c{code, e.x + w.ox, y + 6 - (e.size ? 0 : w.lower), Pixels(e.size ? e.size : w.letter), (unsigned)e.color & 0xffffff};
    if (e.size && e.size < w.letter) s.ruby.push_back(c); else { s.line.push_back(c); if (e.other) s.other = true; }
  }
  return s;
}
}

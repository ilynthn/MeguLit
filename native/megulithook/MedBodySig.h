// SPDX-License-Identifier: GPL-3.0-or-later
// MED (*.med data; a C++Builder program with DxLib linked in): a page of the message window is a list of letters, kept as one array for
// each property. One routine adds a letter, another a letter of its own size (a loud word, a reading), one lays a page out again from its
// lines, one draws the whole list every frame. Read out of the routines themselves; checked on one game (32-bit).
#pragma once
#include "CodePattern.h"
namespace MedBodySig {
using namespace CodePattern;
struct Hit {
  unsigned add = 0, big = 0, layout = 0, draw = 0;   // the four routines
  unsigned typed = 0, reading = 0;                   // where the script's text comes back to from add; where a reading comes back to from big
  unsigned lines = 0;                                // the list of the page's lines (a page laid out from another list is the history, a sample)
  unsigned count = 0, kind = 0, x = 0, y = 0, row = 0, color = 0, fade = 0, size = 0;    // the arrays: kind 1 = a command between the letters
  unsigned left[3] = {}, top[3] = {}, tight = 0, rowHeight = 0;                          // where the page stands; rows set closer together
  unsigned font = 0, step = 0, raise = 0, width = 0, height = 0;                         // letter height, its step, the screen
  int missing = 0;                                   // the first part that is not there (1 = this is no MED program)
};
inline Hit Find(const Image &m) {
  Hit h; Fields f; unsigned typed = 0, reading = 0;
  // `call` ends in the call itself: where it stands + its length = the address it comes back to
  const auto after = [](const char *pattern) { unsigned n = 0; for (const char *s = pattern; *s;) { if (*s == ' ') s++; else if (*s == '{') { n += 4; s = std::strchr(s, '}') + 1; } else { n++; s += 2; } } return n; };
  static const char *const Typed = "ff 75 88 8b 0d ?? ?? ?? ?? 0f af 0d {step} d1 f9 79 03 83 d1 00 03 0d ?? ?? ?? ?? 8b 15 ?? ?? ?? ?? 8b 45 b4 e8 {>add}";
  static const char *const Reading = "c1 e0 02 b9 05 00 00 00 99 f7 f9 50 8b 4d d4 0f af 0d {step} d1 f9 79 03 83 d1 00 03 0d ?? ?? ?? ?? 03 4d d0 8b 15 ?? ?? ?? ?? 8b 45 c4 e8 {>big}";
  const struct { const char *code; unsigned *where; } parts[] = {
    {"55 8b ec 83 c4 cc 89 4d f4 89 55 f8 89 45 fc 83 7d fc 20 0f 8c ?? ?? ?? ?? a1 {count} 8b 55 f4 89 14 85 {x} 8b 0d {count} 8b 45 0c 89 04 8d {y} 8b 15 ?? ?? ?? ?? 42 8b 0d {count} 89 14 8d {row} a1 {count} 8b 55 f8 89 14 85 {color}", &h.add},
    {"55 8b ec 83 c4 c4 89 4d f4 89 55 f8 89 45 fc 83 7d fc 20 0f 8c ?? ?? ?? ?? 8b 45 08 83 c0 0c 89 45 e4", &h.big},
    {"89 0c 95 {color} a1 {count} 8b 55 08 89 14 85 {size}", nullptr},
    {Typed, &typed},
    {Reading, &reading},
    {"55 8b ec 83 c4 9c 53 89 55 c4 89 45 c8 b8 ?? ?? ?? ?? e8 ?? ?? ?? ?? 8b 15 ?? ?? ?? ?? 89 55 a0", &h.layout},
    {"8b 15 ?? ?? ?? ?? a1 {lines} 8b 08 ff 51 38 66 c7 45 c8", nullptr},
    {"55 8b ec 83 c4 c8 89 45 fc 33 c0 89 45 dc 89 45 c8 83 3d ?? ?? ?? ?? 00 75 0a c7 05 ?? ?? ?? ?? 64 00 00 00 8b 15 ?? ?? ?? ?? 89 55 e0 e9 ?? ?? ?? ?? 8b 4d e0 83 3c 8d {kind} 01", &h.draw},
    {"8b 55 e0 8b 0d ?? ?? ?? ?? 29 0c 95 {fade}", nullptr},
    {"a1 {left0} 03 05 {left1} 03 05 {left2} 8b 55 e0 03 04 95 {x} 89 45 d8 83 3d {tight} 00 74 ?? 8b 4d e0 83 3c 8d {row} 00 74 ?? 8b 45 e0 8b 14 85 {row} 4a 8b 0d {rowHeight} 83 c1 f8 0f af d1 a1 {top0} 03 05 {top1} 03 05 {top2} 03 d0 83 c2 04", nullptr},
    {"a1 {font} b9 03 00 00 00 99 f7 f9 89 45 ac", nullptr},
    {"83 c1 06 2b 0d {raise} 89 4d b4", nullptr},
    {"83 c4 08 6a 00 ff 35 {height} ff 35 {width} e8 ?? ?? ?? ?? 83 c4 0c", nullptr},
  };
  for (const auto &part : parts) if (!Find(m, part.code, &f, part.where)) { h.draw = 0; h.missing = (int)(&part - parts) + 1; return h; }
  if (h.add != f.get("add") || h.big != f.get("big")) { h.draw = 0; return h; }
  h.typed = typed + after(Typed); h.reading = reading + after(Reading);
  for (const auto &to : {std::pair<const char *, unsigned *>{"lines", &h.lines}, {"count", &h.count}, {"kind", &h.kind}, {"x", &h.x}, {"y", &h.y}, {"row", &h.row}, {"color", &h.color}, {"fade", &h.fade}, {"size", &h.size},
      {"left0", h.left}, {"left1", h.left + 1}, {"left2", h.left + 2}, {"top0", h.top}, {"top1", h.top + 1}, {"top2", h.top + 2}, {"tight", &h.tight}, {"rowHeight", &h.rowHeight}, {"font", &h.font}, {"step", &h.step}, {"raise", &h.raise}, {"width", &h.width}, {"height", &h.height}})
    *to.second = f.get(to.first);
  return h;
}
}

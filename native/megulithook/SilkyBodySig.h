// SPDX-License-Identifier: GPL-3.0-or-later
// Silky's, the generation with Unicode scripts (LunaHook: EmbedSilkysX): where the program draws one character of the scenario text, and
// how that text gets into the message window (draw.engineBody, docs/engine-silky-embed.md). Read from the shape of the code, no address is
// written down; no Windows call in here (selftest/silkybody.cpp). Read on one program; a build that differs in any of this is left alone.
//   letter(font; ch, x, y, colour, edge, canvas, style)  one character onto a canvas; font: [1] is the height of the cell
//   text(...)                 a whole string, letter by letter. The scenario's is the one that comes from `said`; menus, the history and
//                             help texts have calls of their own
//   canvas->blit(x, y, w, h, from, fx, fy, mode), canvas->fill(x, y, w, h, argb, mode)   virtual, `blit` and `fill` are their slots
//   canvas->over(x, y, w, h, from, fx, fy)                    the same with blending: a letter's picture onto its canvas, an option onto its button
// The scenario text stands whole on a canvas nobody sees, and is copied into the window's own one, a letter at a time or all at once.
#pragma once
#include "CodePattern.h"
namespace SilkyBodySig {
using namespace CodePattern;
struct Hit {
  unsigned letter = 0, said = 0;    // the routine that draws a character; where the scenario's string call returns to
  unsigned surface = 0;             // where a layer keeps its canvas
  unsigned wiped = 0;               // where the window's own wipe before a new line returns to
  unsigned blit = 0, fill = 0, over = 0; // slots of a canvas's virtual table, in bytes
  const char *why = "";
};
inline Hit Find(const Image &m) {
  Hit h; Fields f; unsigned at = 0;
  // the scenario's string: its layout is on the stack, and a ruby is asked for after it
  h.why = "no scenario text";
  static const char said[] = "8d45?? 50 56 e8{>text} 837d0c00 75";
  if (!CodePattern::Find(m, said, &f, &at) || !m.code(f.get("text"))) return h;
  h.said = at + 10;
  h.why = "no letter";
  if (!CodePattern::Find(m, "ff764c 03c1 8b0d{font} ff7630 ff762c 52 50 53 e8{>letter}", &f, &at) || at < f.get("text") || at - f.get("text") > 0x400) return h;
  const unsigned letter = f.get("letter");
  if (!m.code(letter) || !m.has(letter, 64) || !CodePattern::At(m.at(letter), m.at(letter) + 64, "55 8bec 83ec?? 8b4520 53 56 8b751c 57 8bf9", &f)) return h;
  h.why = "no letter picture";
  if (!CodePattern::Find(m, "6a00 6a00 51 ff75fc 8bce 53 ff7510 ff750c ff90{over} 5f 5e 5b 8be5 5d c21c00", &f, &at) || at < letter || at - letter > 0x400) return h;
  h.over = f.get("over");
  // the whole text copied into the window, and the window wiped before a new one
  h.why = "no window copy";
  if (!CodePattern::Find(m, "6a01 6a00 8b500c 81c1{surface} 2b5004 6a00 53 8b31 52 68{width} 6a00 6a00 ff56", &f, &at)) return h;
  h.blit = *m.at(at + 33);
  h.why = "no window wipe";
  if (!CodePattern::Find(m, "6a01 6a00 8b500c 81c1{surface} 2b5004 52 68{width} 8b31 6a00 6a00 ff96{fill}", &f, &at)) return h;
  h.fill = f.get("fill"); h.wiped = at + 34; h.surface = f.get("surface");
  if (h.surface < 0x20 || h.surface > 0x1000 || h.blit & 3 || h.fill & 3 || h.over & 3 || !h.blit || !h.over || h.fill > 0x400 || h.over > 0x400) return h;
  h.letter = letter; h.why = ""; return h;
}
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Silky's (SilkyBody.h): the characters the game drew for its message -> the places the reader draws them at. No Windows window and no
// engine in here (selftest/silkybody.cpp).
#pragma once
#include <string>
#include <vector>
#include "BodyPage.h"
namespace SilkyText {
struct Ink { wchar_t ch; int x, y, size; unsigned argb, edge; int style; bool left; }; // left: the game did not draw it
inline std::string Utf8(wchar_t c) {
  std::string s; const unsigned u = c;
  if (u < 0x80) s += (char)u; else if (u < 0x800) { s += (char)(0xc0 | u >> 6); s += (char)(0x80 | (u & 63)); } else { s += (char)(0xe0 | u >> 12); s += (char)(0x80 | (u >> 6 & 63)); s += (char)(0x80 | (u & 63)); }
  return s;
}
// the reader has no picture for a character of the game's own font (private use), and half a pair is no character
inline bool Readable(wchar_t c) { return c < 0xd800 || c >= 0xf900; }
// the engine itself knows only these as half as wide as the others
inline int Wide(const Ink &i) { return i.ch < 0x100 || i.ch == 0x2014 ? (i.size + 1) / 2 : i.size; }
// x, y: where the window stands on the screen
inline void Place(const std::vector<Ink> &ink, int x, int y, BodyPage::Frame *f) {
  int main = 0; for (const Ink &i : ink) if (i.size > main) main = i.size;
  std::vector<const Ink *> base, ruby; for (const Ink &i : ink) (i.size * 10 <= main * 7 ? ruby : base).push_back(&i);
  for (size_t k = 0; k < base.size(); k++) {
    const Ink &i = *base[k]; int w = Wide(i);
    if (k + 1 < base.size() && base[k + 1]->y == i.y && base[k + 1]->x > i.x && base[k + 1]->x - i.x < w * 2) w = base[k + 1]->x - i.x; // letter spacing belongs to the letter
    f->glyphs.push_back({{x + i.x, y + i.y, w, Utf8(i.ch)}, i.size, i.argb & 0xffffff});
  }
  for (size_t k = 0; k < ruby.size();) {
    const int top = ruby[k]->y, left = ruby[k]->x; int right = left; std::string text;
    for (; k < ruby.size() && ruby[k]->y == top && ruby[k]->x >= left && ruby[k]->x <= right + ruby[k]->size; k++) { text += Utf8(ruby[k]->ch); right = ruby[k]->x + Wide(*ruby[k]); }
    size_t from = 0, n = 0;
    for (size_t b = 0; b < base.size(); b++) {
      const int middle = base[b]->x + Wide(*base[b]) / 2;
      if (base[b]->y > top && base[b]->y - top <= main && middle >= left - 2 && middle <= right + 2) { if (!n) from = b; n++; }
    }
    if (n) f->readings.push_back({from, n, text});
  }
}
}

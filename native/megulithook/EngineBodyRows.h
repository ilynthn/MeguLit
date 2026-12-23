// SPDX-License-Identifier: GPL-3.0-or-later
// The records of draw.engineBody (docs/engine-draw-protocol.md) for an engine whose laid out text is one list: every character of a
// message with its place, a reading's characters right after the ones they are set over (MalieBody.h, NexasBody.h).
#pragma once
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
namespace EngineBody {
struct Glyph { int x, y, w; bool reading; std::string ch; }; // the game's canvas; ch = one character, UTF-8
struct Reading { size_t at, n; std::string text; };
// The base of a reading: both are centred on each other, and the base ends right before it on one row. The number of characters whose
// middle is nearest to the reading's middle is the base (one more or one less moves it by half a character)
inline size_t BaseOf(const std::vector<Glyph> &base, size_t floor, int left, int right) {
  if (base.empty()) return 0;
  const Glyph &last = base.back(); size_t best = 0; long off = 0;
  for (size_t n = 1; floor + n <= base.size(); n++) {
    const Glyph &first = base[base.size() - n];
    if (first.y != last.y || first.x > last.x) break;
    const long d = std::labs((long)first.x + last.x + last.w - left - right);
    if (!best || d < off) { best = n; off = d; }
  }
  return best;
}
inline void Split(const std::vector<Glyph> &all, std::vector<Glyph> *base, std::vector<Reading> *readings) {
  size_t floor = 0;
  for (size_t i = 0; i < all.size();) {
    if (!all[i].reading) { base->push_back(all[i++]); continue; }
    const int left = all[i].x; int right = left; std::string text;
    for (; i < all.size() && all[i].reading && all[i].x >= right - all[i].w; i++) { text += all[i].ch; right = all[i].x + all[i].w; }
    const size_t n = BaseOf(*base, floor, left, right);
    if (n && n < 100 && text.size() <= 300) readings->push_back({base->size() - n, n, text});
    floor = base->size();
  }
}
struct Page { int w, h, size; unsigned color; };
template <class Out> void Rows(const char *engine, unsigned message, const Page &page, const std::vector<Glyph> &base, const std::vector<Reading> &readings, Out out) {
  char head[176];
  for (const Reading &r : readings) {
    sprintf_s(head, "ToMe_DRAWRUN engine=%s ruby=%u at=%u n=%u text=", engine, message, (unsigned)r.at, (unsigned)r.n); out(head + r.text);
  }
  for (size_t i = 0; i < base.size();) {
    sprintf_s(head, "ToMe_DRAWRUN engine=%s body=%u at=%u canvas=%d,%d size=%d color=%08x pen=", engine, message, (unsigned)i, page.w, page.h, page.size, page.color);
    std::string pens, text;
    for (int k = 0; k < 16 && i < base.size(); k++, i++) {
      char pen[48]; sprintf_s(pen, "%s%d,%d,%d", k ? ";" : "", base[i].x, base[i].y, base[i].w); pens += pen; text += base[i].ch;
    }
    out(head + pens + " text=" + text);
  }
}
inline std::string TextOf(const std::vector<Glyph> &base) { std::string s; for (const Glyph &g : base) s += g.ch; return s; }
}

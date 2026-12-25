// SPDX-License-Identifier: GPL-3.0-or-later
// HorkEye (docs/engine-horkeye-embed.md): the routine that draws a string object each frame, the two objects that are the message and
// its readings, and where their characters stand. Rules only, without the game (selftest/horkeyebody.cpp).
#pragma once
#include <algorithm>
#include <string>
#include <vector>
#include "BodyPage.h"
#include "CodePattern.h"
namespace HorkEyeText {
struct Hit { unsigned draw = 0, device = 0, count = 0, line = 0, ruby = 0; };
// a string object, from its count on: characters laid out, shown so far; before it the tables, one entry a character
enum : int { Codes = -0x64, Pictures = -0x50, Letter = -0x4c, Shadow = -0x44, Edge = -0x3c, Quads = -0x20, Shown = 4 };
inline Hit Find(const CodePattern::Image &m) {
  using namespace CodePattern; Hit h; Fields f; unsigned at = 0;
  if (!CodePattern::Find(m, "57 8B F9 83 BF {count} 00 0F 84 ?? ?? ?? ?? A1 {device} 56 6A 00 50 8B 10 FF 92 AC 01 00 00", &f, &at)) return h;
  const unsigned char *p = m.at(at), *end = (std::min)(p + 0x140, m.at(m.text) + m.textSize); int seen = 0;
  for (const unsigned char *q = p; q < end; q++)
    for (const char *s : {"39 B7 {shown} 7E", "8B 87 {pictures} 8B 0D {device} FF 34 B0", "8B 87 {quads} 8B 0D {device} 6A 1C FF 34 B0"}) { Fields g = f; if (At(q, end, s, &g)) { f = g; seen++; } }
  const unsigned count = f.get("count");
  if (seen != 3 || f.get("shown") != count + Shown || f.get("pictures") != count + Pictures || f.get("quads") != count + Quads) return h;
  // the message and its readings are drawn one after the other
  const unsigned char *b = m.at(m.text), *e = b + m.textSize; int pairs = 0;
  for (const unsigned char *q = b; q + 20 <= e; q++) {
    Fields g; if (*q != 0xb9 || !At(q, e, "B9 {line} E8 {>one} B9 {ruby} E8 {>two}", &g, m.text + (unsigned)(q - b)) || g.get("one") != at || g.get("two") != at || g.get("line") == g.get("ruby")) continue;
    h.line = g.get("line"); h.ruby = g.get("ruby"); pairs++;
  }
  if (pairs != 1) return h;
  h.device = f.get("device"); h.count = count; h.draw = at; return h;
}
// a character's picture (32 bits a pixel, `border` pixels of edge and shadow round the letter): the colour of the letter itself, on the row nearest to the
// middle that shows any of it. A letter can run from one colour to another downwards: the same row is the same colour in every character.
// off: how far from the middle that row is; false: strokes too thin to tell the letter from its edge
inline bool Ink(const unsigned char *bits, int pitch, int w, int h, int border, unsigned *rgb, int *off) {
  auto at = [&](int x, int y) { return *(const unsigned *)(bits + y * pitch + x * 4); };
  for (int r = border + 1; r >= (std::max)(border, 1); r--)
    for (int step = 0; step < h; step++) {
      const int y = h / 2 + (step & 1 ? -(step + 1) / 2 : step / 2); if (y < r || y >= h - r) continue;
      std::vector<unsigned> seen;
      for (int x = r; x < w - r; x++) {
        bool inside = true; for (int dy = -r; dy <= r && inside; dy++) for (int dx = -r; dx <= r; dx++) if (at(x + dx, y + dy) >> 24 < 250) { inside = false; break; }
        if (inside) seen.push_back(at(x, y) & 0xffffff);
      }
      if (seen.empty()) continue;
      auto light = [](unsigned c) { return (c >> 16 & 255) + (c >> 8 & 255) + (c & 255); };
      std::sort(seen.begin(), seen.end(), [&](unsigned a, unsigned b) { return light(a) < light(b); }); *rgb = seen[seen.size() / 2]; *off = std::abs(y - h / 2); return true;
    }
  return false;
}
inline bool Kanji(const std::string &s) { return s.size() == 3 && ((s >= "\xE3\x90\x80" && s < "\xEA\x80\x80") || s == "\xE3\x80\x85"); }
// a space is laid out but is no character of the object: it is what the gap says
inline void Add(std::vector<BodyPage::Glyph> *out, const BodyPage::Glyph &g) {
  if (!out->empty()) {
    const BodyPage::Glyph &a = out->back(); const long end = a.at.x + a.at.w, gap = g.at.x - end;
    if (a.at.y == g.at.y && gap * 10 >= g.size * 9 && gap <= g.size * 4) out->push_back({{end, a.at.y, gap, "\xE3\x80\x80"}, a.size, a.rgb});
  }
  out->push_back(g);
}
// the small letters over the page, as readings of the characters under them; false: some stand over nothing
inline bool Readings(const std::vector<BodyPage::Glyph> &tiny, const std::vector<BodyPage::Glyph> &page, std::vector<BodyPage::Reading> *out) {
  struct Group { size_t from, to; long left, right, y; std::string text; }; std::vector<Group> groups; bool all = true;
  for (const BodyPage::Glyph &t : tiny) {
    const long x = t.at.x + t.at.w / 2, foot = t.at.y + t.size; size_t under = page.size(); long best = 0;
    for (size_t i = 0; i < page.size(); i++) {
      const BodyPage::Glyph &g = page[i]; const long dx = std::labs(g.at.x + g.at.w / 2 - x);
      if (foot > g.at.y + g.size / 2 || foot < g.at.y - g.size || dx > g.size) continue;
      if (under == page.size() || dx < best) { under = i; best = dx; }
    }
    if (under == page.size()) { all = false; continue; }
    size_t from = under, to = under + 1; // the run of kanji it belongs to
    if (Kanji(page[under].at.text)) {
      while (from && Kanji(page[from - 1].at.text) && page[from - 1].at.y == page[under].at.y) from--;
      while (to < page.size() && Kanji(page[to].at.text) && page[to].at.y == page[under].at.y) to++;
    }
    if (!groups.empty() && groups.back().y == t.at.y && (groups.back().from == from || t.at.x - groups.back().right <= t.size / 2)) { Group &g = groups.back(); g.right = t.at.x + t.at.w; g.text += t.at.text; g.to = (std::max)(g.to, to); }
    else groups.push_back({from, to, t.at.x, t.at.x + t.at.w, t.at.y, t.at.text});
  }
  for (const Group &g : groups) out->push_back({g.from, g.to - g.from, g.text});
  return all;
}
}

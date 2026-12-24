// SPDX-License-Identifier: GPL-3.0-or-later
// Luca System (docs/engine-luca-embed.md): what the rows the message window draws are, as characters and places. Rules only, without the
// engine (selftest/lucabody.cpp).
//   row:   +4 characters (2), +8 height (2), +0eh x (2), +10h y (float), +14h y (4), +1dh/+1fh/+22h room for readings, +1eh y (1),
//          +24h height of a reading (1), +25h font set (1), +50h palette, +68h font
//   glyph: 1ch each: colour (bbggrr, then opacity: 0 is not typed yet), +4 character (2), +6 x (2), +0ch width (2), +12h picture (1, above
//          0), +16h size (1), +17h palette entry (1, low six bits), +19h part of a reading (1), which comes before what it is set over
#pragma once
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include "BodyPage.h"
namespace LucaText {
typedef unsigned char u8;
struct Ink { wchar_t ch; long x, y, w, size; unsigned rgb; bool reading, picture; int row; };
template <class T> T At(const u8 *p, size_t at) { T v; std::memcpy(&v, p + at, sizeof v); return v; }
enum : size_t { Glyph = 0x1c, Most = 400 };
// where the letter's cell begins below the row's y: the engine stands the font's cell on the row's lower edge and moves the letter by the
// font's own step for it; the em box lies in the middle of the cell
struct Cell { int height = 0, em = 0, step = 0; };
inline long Down(const Cell &c, long row, long size) { if (c.em <= 0) return row - size; return std::lround(row - (double)size * c.height / c.em + (double)size * c.step / c.em + ((double)size * c.height / c.em - size) / 2); }
// the characters of one row that are on the screen. cell: the font's measure of one letter. typing: some of the row is not shown yet
template <class F> bool Row(const u8 *row, const u8 *glyphs, int number, F cell, std::vector<Ink> *out, bool *typing) {
  const int n = At<short>(row, 4); if (n <= 0 || n > (int)Most) return false;
  bool readings = false; for (int i = 0; i < n; i++) if (glyphs[i * Glyph + 0x19]) readings = true;
  long y = At<int>(row, 0x14) + (signed char)row[0x1e] + (long)At<float>(row, 0x10);
  if (readings) { if (row[0x1d]) y += (signed char)row[0x24]; else if (row[0x1f] && !row[0x22]) y += (signed char)row[0x24] / 2; }
  const long room = At<short>(row, 8) - (signed char)row[0x1e];
  const u8 *palette = At<const u8 *>(row, 0x50);
  for (int i = 0; i < n; i++) {
    const u8 *g = glyphs + i * Glyph; Ink k; k.ch = At<wchar_t>(g, 4); k.size = g[0x16];
    if (!g[3]) { if (k.ch != 0x20 && k.ch != 0x3000) *typing = true; continue; }
    if (!k.ch || !k.size) continue;
    k.x = At<short>(row, 0xe) + At<short>(g, 6); k.w = At<short>(g, 0xc); k.y = y + Down(cell(g, k.ch), room, k.size);
    k.rgb = At<unsigned>(g, 0) & 0xffffff; if ((g[0x17] & 0x3f) && palette) k.rgb = At<unsigned>(palette, (g[0x17] & 0x3f) * 4) & 0xffffff;
    k.reading = g[0x19] != 0; k.picture = (signed char)g[0x12] > 0; k.row = number;
    out->push_back(k);
  }
  return true;
}
inline std::string Utf8(wchar_t c) {
  const unsigned u = c; std::string s;
  if (u < 0x80) s += (char)u; else if (u < 0x800) { s += (char)(0xc0 | u >> 6); s += (char)(0x80 | (u & 63)); } else { s += (char)(0xe0 | u >> 12); s += (char)(0x80 | (u >> 6 & 63)); s += (char)(0x80 | (u & 63)); }
  return s;
}
// a picture between the letters, or a letter the reader has no font for: the page stays the game's
inline bool Odd(const std::vector<Ink> &ink) { for (const Ink &k : ink) if (k.picture || (k.ch >= 0xd800 && k.ch < 0xf900)) return true; return false; }
// a reading and what it is set over are centred on each other: of the characters after it on its row, so many as bring the middles together
inline size_t Under(const std::vector<BodyPage::Glyph> &g, size_t from, size_t to, long left, long right) {
  size_t best = 0; long off = 0;
  for (size_t n = 1; from + n <= to; n++) { const long d = std::labs(g[from].at.x + g[from + n - 1].at.x + g[from + n - 1].at.w - left - right); if (!best || d < off) { best = n; off = d; } }
  return best;
}
inline void Place(const std::vector<Ink> &ink, BodyPage::Frame *f) {
  struct Over { size_t at; long left, right; std::string text; int row; }; std::vector<Over> over; std::vector<int> rows; bool open = false;
  for (const Ink &k : ink) {
    if (!k.reading) { open = false; f->glyphs.push_back({{k.x, k.y, k.w, Utf8(k.ch)}, k.size, k.rgb}); rows.push_back(k.row); continue; }
    if (!open) { over.push_back({f->glyphs.size(), k.x, k.x, "", k.row}); open = true; }
    over.back().text += Utf8(k.ch); over.back().right = k.x + k.w;
  }
  for (const Over &o : over) { size_t to = o.at; while (to < f->glyphs.size() && rows[to] == o.row) to++; if (const size_t n = Under(f->glyphs, o.at, to, o.left, o.right)) f->readings.push_back({o.at, n, o.text}); }
}
}

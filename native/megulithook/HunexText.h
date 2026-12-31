// SPDX-License-Identifier: GPL-3.0-or-later
// HuneX GGE (docs/engine-hunex-embed.md): what the characters build() laid out are, with their readings and places. Rules only, without the
// engine (selftest/hunexbody.cpp).
//   the line as given: <rREADING>BASE</r>, other commands in <...>, codes below 0eh before the text
//   item (what submit gets): +0 when it appears (double, ms), +8 how long it fades in (double), +10h x, +14h y (4 each), +20h its picture,
//   +160h (std::wstring) the characters under one reading, at the first of them; the reading itself is only in the line
#pragma once
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
#include "BodyPage.h"
#include "LucaText.h"
namespace HunexText {
typedef unsigned char u8;
struct Letter { wchar_t ch, low; double from; long x, y, w, h; std::wstring group; }; // low: the second half of a character outside the first plane
struct Page { long x = 0, y = 0, size = 0; int width = 0, height = 0; };                 // where the page lies on the game's picture, the size of the letters
template <class T> T At(const u8 *p, size_t at) { T v; std::memcpy(&v, p + at, sizeof v); return v; }
// a std::wstring of the program's own library: 16 bytes or a pointer, length, room
inline std::wstring Wide(const u8 *s, size_t most = 64) {
  const size_t n = (size_t)At<uint64_t>(s, 16), room = (size_t)At<uint64_t>(s, 24); if (!n || n > most || room < n) return L"";
  const wchar_t *p = room < 8 ? (const wchar_t *)s : At<const wchar_t *>(s, 0); return p ? std::wstring(p, n) : L"";
}
inline bool Low(wchar_t c) { return c >= 0xdc00 && c < 0xe000; }
inline bool Blank(wchar_t c) { return c == L' ' || c == 0x3000 || c < 0x20; }
// where the game puts a sprite on its picture: it keeps the four corners as x,y pairs (upper left, upper right, lower left, lower right).
// Told by their own shape, a box as large as the sprite; two such boxes, or none, and nothing is said. The game lets its arithmetic trap:
// what cannot be a place is left out before anything is worked out with it
inline bool Spot(const u8 *p, float *v) { const uint32_t bits = At<uint32_t>(p, 0), e = bits >> 23 & 0xff; std::memcpy(v, p, 4); return !(bits << 1) || (e >= 117 && e < 143); } // 0, or 2^-10 .. 2^16
struct Box { float x, y, right, bottom; };
inline bool BoxAt(const u8 *sprite, size_t at, Box *b) {
  float c[8]; for (int k = 0; k < 8; k++) if (!Spot(sprite + at + k * 4, c + k)) return false;
  if (c[3] != c[1] || c[4] != c[0] || c[6] != c[2] || c[7] != c[5]) return false;
  *b = {c[0], c[1], c[2], c[5]}; return true;
}
// where in the sprite the corners are, 0: not to be told
inline size_t Corners(const u8 *sprite, int width, int height, Box *box, size_t from = 0x40, size_t to = 0x1c0) {
  size_t found = 0; if (width <= 0 || height <= 0) return 0;
  for (size_t i = from; i + 32 <= to; i += 4) {
    Box b; if (!BoxAt(sprite, i, &b)) continue;
    const float w = b.right - b.x - width, h = b.bottom - b.y - height; if (w < -1.5f || w > 1.5f || h < -1.5f || h > 1.5f) continue;
    if (found) return 0; found = i; *box = b;
  }
  return found;
}
inline long Round(float v) { return (long)(v < 0 ? v - .5f : v + .5f); }
inline Box Within(const Box &b, int width, int height) { return {b.x < 0 ? 0 : b.x, b.y < 0 ? 0 : b.y, b.right > width ? (float)width : b.right, b.bottom > height ? (float)height : b.bottom}; }
inline bool Over(const Box &b, const Box &page) { return b.x <= page.x && b.y <= page.y && b.right >= page.right && b.bottom >= page.bottom; }
// <rREADING>BASE</r>, one after the other
struct Ruby { std::wstring reading, base; };
inline std::vector<Ruby> Rubies(const std::wstring &line) {
  std::vector<Ruby> out; bool in = false;
  for (size_t i = 0; i < line.size(); i++) {
    if (line[i] == L'<') if (const size_t e = line.find(L'>', i); e != std::wstring::npos) {
      const std::wstring tag = line.substr(i + 1, e - i - 1);
      if (tag == L"/r") in = false; else if (tag.size() > 1 && tag[0] == L'r') { in = true; out.push_back({tag.substr(1), L""}); }
      i = e; continue;
    }
    if (in && !Blank(line[i])) out.back().base += line[i];
  }
  return out;
}
// two layouts that begin on one row
inline bool SameRow(const std::vector<Letter> &a, const std::vector<Letter> &b) { return !a.empty() && !b.empty() && (a[0].y > b[0].y ? a[0].y - b[0].y : b[0].y - a[0].y) * 2 < b[0].h; }
// a character the reader cannot draw (the game's own area): the line stays the game's
inline bool Odd(const std::vector<Letter> &l) { for (const Letter &a : l) if ((a.ch >= 0xe000 && a.ch < 0xf900) || a.ch < 0x20) return true; return false; }
// the letters whose time has come, after `before` characters of the page
inline void Place(const std::vector<Letter> &l, const std::wstring &line, const Page &page, double now, bool all, BodyPage::Frame *out) {
  const std::vector<Ruby> rubies = Rubies(line); size_t group = 0;
  for (size_t i = 0; i < l.size(); i++) {
    const Letter &a = l[i];
    if (!a.group.empty() && group < rubies.size()) {
      const Ruby &r = rubies[group++]; size_t n = 0, k = 0; while (k < r.base.size() && i + n < l.size() && l[i + n].ch == r.base[k]) { k += l[i + n].low ? 2 : 1; n++; }
      if (n && k == r.base.size() && (all || l[i + n - 1].from <= now)) { std::string t; for (wchar_t c : r.reading) t += LucaText::Utf8(c); out->readings.push_back({out->glyphs.size(), n, t}); }
    }
    if (!all && a.from > now) continue;
    BodyPage::Glyph g; const bool next = i + 1 < l.size() && l[i + 1].y == a.y && l[i + 1].x > a.x;
    g.at.x = page.x + a.x; g.at.y = page.y + a.y; g.at.w = next && l[i + 1].x - a.x < page.size ? l[i + 1].x - a.x : a.w < page.size ? a.w : page.size;
    char u[8] = {}; const wchar_t w[2] = {a.ch, a.low}; WideCharToMultiByte(CP_UTF8, 0, w, a.low ? 2 : 1, u, 7, nullptr, nullptr); g.at.text = u;
    g.size = page.size; g.rgb = EngineBody::NoColor; out->glyphs.push_back(g);
  }
}
}

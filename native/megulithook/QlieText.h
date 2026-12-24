// SPDX-License-Identifier: GPL-3.0-or-later
// QLIE (docs/engine-qlie-embed.md): the engine is a Delphi program and carries the names of its classes, methods and fields. Which
// routines and fields these are, and where the letters of one message picture stand on the screen. Rules only, without the game
// (selftest/qliebody.cpp).
#pragma once
#include <algorithm>
#include <cstring>
#include <string>
#include <vector>
#include "BodyPage.h"
#include "CodePattern.h"
namespace QlieText {
struct Hit { unsigned add = 0, clear = 0, text = 0, quad = 0, screen = 0, picture = 0, state = 0, width = 0, height = 0; };
// a method in the names: its length, its address, its name; `holds`: a word of its parameters
inline unsigned Method(const CodePattern::Image &m, unsigned from, unsigned to, const char *name, const char *holds = nullptr, unsigned *entry = nullptr) {
  const size_t n = std::strlen(name); unsigned found = 0;
  if (from < m.va + 6) from = m.va + 6; if (to > m.va + m.size - 64) to = m.va + m.size - 64;
  for (unsigned a = from; a < to; a++) {
    const unsigned char *p = m.at(a); if (*p != n || std::memcmp(p + 1, name, n)) continue;
    const unsigned at = CodePattern::U32(p - 4), len = p[-6] | p[-5] << 8; if (!m.code(at) || len < n + 7 || len > 1024 || !m.has(a, len)) continue;
    if (holds) { bool in = false; const size_t h = std::strlen(holds); for (unsigned k = (unsigned)n + 1; k + h < len && !in; k++) in = !std::memcmp(p + k, holds, h); if (!in) continue; }
    if (found && found != at) return 0; found = at; if (entry) *entry = a;
  }
  return found;
}
inline unsigned Field(const CodePattern::Image &m, unsigned from, unsigned to, const char *name) {
  const size_t n = std::strlen(name); if (to > m.va + m.size - 64) to = m.va + m.size - 64;
  for (unsigned a = from + 4; a < to; a++) { const unsigned char *p = m.at(a); if (*p == n && !std::memcmp(p + 1, name, n) && CodePattern::U32(p - 4) < 0x4000) return CodePattern::U32(p - 4); }
  return 0;
}
inline Hit Find(const CodePattern::Image &m) {
  using namespace CodePattern; Hit h, none; unsigned table = 0; static const char name[] = "\x0bTMessageLib";
  for (unsigned a = m.text & ~3u; a + 92 < m.text + m.textSize && !table; a += 4) { // a class's table is 88 bytes behind the word that points at it
    const unsigned v = U32(m.at(a)); if (v != a + 88 || !m.has(v, 4)) continue;
    const unsigned s = U32(m.at(v - 56)); if (m.has(s, 12) && !std::memcmp(m.at(s), name, 12)) table = v;
  }
  if (!table) return none;
  h.add = Method(m, table, table + 0x3000, "AddText"); h.clear = Method(m, table, table + 0x3000, "BufferClear");
  h.picture = Field(m, table, table + 0x3000, "FMsg"); h.state = Field(m, table, table + 0x3000, "FPreState");
  unsigned beside = 0; h.text = Method(m, m.text, m.text + m.textSize, "TextOut", "FontNo", &beside);
  h.width = Method(m, beside, beside + 0x400, "Width"); h.height = Method(m, beside, beside + 0x400, "Height"); // of the same class: the picture
  h.quad = Method(m, m.text, m.text + m.textSize, "PolygonMatrix");
  Fields f; if (!h.add || !h.clear || !h.picture || !h.state || !h.text || !h.width || !h.height || !h.quad || !m.has(h.quad, 0x80) || !m.has(h.text, 0x80)) return none;
  // the arguments stand where they are read (QlieBody.h)
  if (!At(m.at(h.quad), m.at(h.quad) + 0x80, "55 8B EC 83 C4 F8 56 57 89 4D F8 8B F0 8B 7D 2C 85 FF 74 4E 33 C0 80 7D 08 00", &f) || m.at(h.quad)[0x67] != 0xc2 || m.at(h.quad)[0x68] != 0x34) return none;
  bool said = false; for (unsigned k = 0; k < 0x30; k++) said = said || At(m.at(h.text) + k, m.at(h.text) + 0x80, "8B 45 20 E8", &f);
  if (!said || !CodePattern::Find(m, "A1 {screen} 8B 00 F7 D8 89 45 BC DB 45 BC D8 35", &f, nullptr)) return none;
  h.screen = f.get("screen"); return h;
}
struct Letter { std::string text; int x, y, w, size; unsigned rgb; };
// the letters written into one message picture since it was emptied
struct Sheet {
  std::vector<Letter> all; size_t drawn = 0; bool typed = false, odd = false;
  void clear() { all.clear(); drawn = 0; typed = odd = false; }
  void add(const Letter &l) {
    for (const Letter &o : all) if (o.size == l.size && std::labs(o.x - l.x) * 2 < l.w && std::labs(o.y - l.y) * 2 < l.size) { clear(); break; } // written over: a new page
    all.push_back(l);
  }
  // the picture goes to the screen: letters that came after it was there before are typed
  void shown() { if (drawn && all.size() > drawn) typed = true; drawn = all.size(); }
};
struct Quad { double left, top, right, bottom; };
// the four corners of the picture, left to right along its top edge first, in the engine's own places: from the middle of the screen, y up.
// false: turned, upside down, or not flat
inline bool Corners(const float *v, int width, int height, Quad *q) {
  q->left = q->right = v[0]; q->top = q->bottom = v[1];
  for (int i = 0; i < 4; i++) { const double x = v[i * 4], y = v[i * 4 + 1]; q->left = (std::min)(q->left, x); q->right = (std::max)(q->right, x); q->top = (std::min)(q->top, y); q->bottom = (std::max)(q->bottom, y); }
  for (int i = 0; i < 4; i++) { const double x = v[i * 4], y = v[i * 4 + 1]; if ((x - q->left > .5 && q->right - x > .5) || (y - q->top > .5 && q->bottom - y > .5)) return false; }
  if (q->right - q->left < 1 || q->bottom - q->top < 1 || v[1] < v[13]) return false;
  const double low = q->top; q->left += width / 2.; q->right += width / 2.; q->top = height / 2. - q->bottom; q->bottom = height / 2. - low; return true;
}
// letters smaller than the line's are readings
inline void Place(const Sheet &s, const Quad &q, int width, int height, std::vector<BodyPage::Glyph> *line, std::vector<BodyPage::Glyph> *tiny) {
  const double sx = (q.right - q.left) / width, sy = (q.bottom - q.top) / height; int most = 0; for (const Letter &l : s.all) most = (std::max)(most, l.size);
  for (const Letter &l : s.all) {
    const BodyPage::Glyph g{{(long)(q.left + l.x * sx + .5), (long)(q.top + l.y * sy + .5), (long)(l.w * sx + .5), l.text}, (long)(l.size * sy + .5), l.rgb};
    (l.size * 10 < most * 7 ? tiny : line)->push_back(g);
  }
}
}

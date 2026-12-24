// SPDX-License-Identifier: GPL-3.0-or-later
// Luca System, 64-bit (Key / VisualArts on Steam): where the program draws a row of laid out text, and which of its texts is the message
// (draw.engineBody, docs/engine-luca-embed.md). Read from the shape of the code, no address is written down; bytes only, no Windows call
// (selftest/lucabody.cpp). Read on one program (LOOPERS); a build that differs in any of this is left alone.
//   row(row, alpha, flag)     draws one laid out row, glyph by glyph; 0 as alpha draws nothing
//   text(text, alpha[, flag]) draws the rows of one text that stand in its window
//   window                    the message window's own drawing: the only routine that calls both, `row` for the name and `text` for the
//                             message. The log, choices and menus call one or the other
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <set>
#include <utility>
#include <vector>
namespace LucaBodySig {
typedef unsigned char u8; typedef uint32_t u32;
struct Found { u32 row = 0, glyphs = 0, font = 0, text = 0, said = 0, height = 0, scene = 0, front = 0, nested = 0; };
// said: where the call with the message returns to; scene: the object the window belongs to; front: the pointer to the object that takes the
// player's input now, a menu over the scene while one is open; nested: a byte, 0: the scene stands inside another and `front` is not it
struct Image {
  const u8 *b; u32 size, lo = 0, hi = 0, table = 0, entries = 0; // lo..hi: the code section; table: the functions (RUNTIME_FUNCTION)
  template <class T> T at(u32 rva) const { T v{}; if (rva < size && size - rva >= sizeof v) std::memcpy(&v, b + rva, sizeof v); return v; }
  bool open() {
    const u32 pe = at<u32>(0x3c); if (at<u32>(pe) != 0x4550 || at<uint16_t>(pe + 4) != 0x8664) return false;
    table = at<u32>(pe + 24 + 112 + 3 * 8); entries = at<u32>(pe + 24 + 112 + 3 * 8 + 4) / 12;
    if (!table || table >= size || entries > (size - table) / 12) return false;
    const u32 sections = pe + 24 + at<uint16_t>(pe + 20);
    for (int i = 0; i < at<uint16_t>(pe + 6); i++) if (at<u32>(sections + i * 40 + 36) & 0x20000000) { lo = at<u32>(sections + i * 40 + 12); hi = lo + at<u32>(sections + i * 40 + 8); break; }
    return lo && hi <= size && lo < hi;
  }
  // the routine an address belongs to, 0: none (one without a frame of its own); a routine may lie in several pieces
  u32 routine(u32 rva) const {
    u32 a = 0, z = entries; while (a < z) { const u32 m = (a + z) / 2; if (at<u32>(table + m * 12) <= rva) a = m + 1; else z = m; }
    if (!a) return 0;
    u32 e = table + (a - 1) * 12; if (rva >= at<u32>(e + 4)) return 0;
    for (int i = 0; i < 16; i++) { const u32 u = at<u32>(e + 8); if (!(at<u8>(u) >> 3 & 4)) return at<u32>(e); e = u + 4 + 2 * ((at<u8>(u + 2) + 1) & ~1u); }
    return 0;
  }
};
// "48 8b ? 0f": where the pattern stands in from..to
inline std::vector<u32> All(const Image &m, u32 from, u32 to, const char *pattern) {
  std::vector<int> p; for (const char *s = pattern; *s;) { if (*s == ' ') { s++; continue; } if (*s == '?') { p.push_back(-1); s++; continue; }
    auto hex = [](char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }; p.push_back(hex(s[0]) << 4 | hex(s[1])); s += 2; }
  std::vector<u32> out;
  for (u32 i = from; i + p.size() <= to; i++) { size_t k = 0; while (k < p.size() && (p[k] < 0 || m.b[i + k] == p[k])) k++; if (k == p.size()) out.push_back(i); }
  return out;
}
inline std::vector<u32> In(const Image &m, u32 routine, const char *pattern) { // in all pieces of one routine; the pieces of one lie together
  std::vector<u32> out; for (u32 i : All(m, routine, routine + 0x8000 < m.hi ? routine + 0x8000 : m.hi, pattern)) if (m.routine(i) == routine) out.push_back(i); return out;
}
inline bool Marked(const Image &m) { // the layout's colour command, in the program's constants
  static const char mark[] = "$C(%d,%d,%d)"; u8 wide[2 * sizeof mark]; for (size_t i = 0; i < sizeof mark; i++) { wide[2 * i] = (u8)mark[i]; wide[2 * i + 1] = 0; }
  for (u32 i = m.hi; i + sizeof wide <= m.size; i += 2) if (m.b[i] == '$' && !std::memcmp(m.b + i, wide, sizeof wide)) return true;
  return false;
}
// what is missing, or nullptr: all found
inline const char *Find(const Image &m, Found *f) {
  // glyph(row, index): movsxd rax,edx; imul rax,rax,1ch; add rax,[rcx+glyphs]; ret
  const auto glyph = All(m, m.lo, m.hi, "48 63 c2 48 6b c0 1c 48 03 81 ? ? ? ? c3"); if (glyph.size() != 1) return "no glyph list";
  f->glyphs = m.at<u32>(glyph[0] + 10); if (f->glyphs < 0x70 || f->glyphs > 0x400) return "no glyph list";
  // the row is left at once when it has no glyphs, no width, no characters
  char head[80]; const u32 g = f->glyphs; std::snprintf(head, sizeof head, "48 83 b9 %02x %02x %02x %02x 00", g & 255, g >> 8 & 255, g >> 16 & 255, g >> 24);
  std::set<u32> rows; for (u32 i : All(m, m.lo, m.hi, head)) if (!All(m, i, i + 48, "66 83 79 06 00 0f 84").empty()) if (const u32 r = m.routine(i)) rows.insert(r);
  if (rows.size() != 1) return "no row"; f->row = *rows.begin();
  if (In(m, f->row, "80 7c ? 03 00 0f b7 ? ? 04").size() != 1) return "no opacity"; // cmp byte [glyph+3],0; movzx r,word [glyph+4]
  const auto font = In(m, f->row, "41 b8 ff ff ff ff ? 0f be ? 25 e8"); if (font.empty()) return "no font";
  f->font = font[0] + 16 + m.at<u32>(font[0] + 12); if (f->font < m.lo || f->font >= m.hi) return "no font";
  std::vector<std::pair<u32, u32>> calls; std::set<u32> callers; // calls and jumps out of a routine: site, target
  for (u32 i = m.lo; i + 5 <= m.hi; i++) if ((m.b[i] & 0xfe) == 0xe8) { const u32 to = i + 5 + m.at<u32>(i + 1); if (to == f->row && m.b[i] == 0xe8) if (const u32 r = m.routine(i)) callers.insert(r); }
  struct Pair { u32 text, call, said, window; }; std::vector<Pair> found;
  for (u32 text : callers) {
    std::set<u32> names{text}; // itself, and what ends in it
    for (u32 i = m.lo; i + 5 <= m.hi; i++) if (m.b[i] == 0xe9 && i + 5 + m.at<u32>(i + 1) == text) if (const u32 r = m.routine(i)) if (r != text) names.insert(r);
    for (u32 window : callers) if (window != text) {
      Pair p{text, 0, 0, window};
      for (u32 i : In(m, window, "e8")) { const u32 to = i + 5 + m.at<u32>(i + 1); if (names.count(to)) { p.call = to; p.said = i + 5; } } // the last one: a second language is drawn before
      if (p.call) found.push_back(p);
    }
  }
  if (found.size() != 1) return "no message window"; f->text = found[0].call; f->said = found[0].said;
  // the row is drawn if it begins above the picture's lower edge: movd xmm0,[height]; cvtdq2ps; comiss xmm0,y. The width stands before it
  const auto high = In(m, found[0].text, "66 0f 6e 05 ? ? ? ? 0f 5b c0 0f 2f c6"); if (high.size() != 1) return "no picture size";
  f->height = high[0] + 8 + m.at<u32>(high[0] + 4); if (f->height < 4 || f->height + 4 > m.size) return "no picture size";
  // the window blinks its waiting mark only while its scene is in front: cmp [nested],0; je; lea r,[scene]; cmp [front],r; sete al
  const auto front = In(m, found[0].window, "? 38 ? ? ? ? ? 74 ? 48 8d ? ? ? ? ? 48 39 ? ? ? ? ? 0f 94 c0"); if (front.size() != 1) return "no scene";
  f->nested = front[0] + 7 + m.at<u32>(front[0] + 3); f->scene = front[0] + 16 + m.at<u32>(front[0] + 12); f->front = front[0] + 23 + m.at<u32>(front[0] + 19);
  if (f->nested >= m.size || f->scene >= m.size || f->front + 8 > m.size) return "no scene";
  return nullptr;
}
}

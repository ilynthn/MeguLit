// SPDX-License-Identifier: GPL-3.0-or-later
// PONScripter (x86, SDL and FreeType inside the program): the calls that put the message on its own picture and take it away
// (draw.engineBody, docs/engine-nscripter-embed.md). The shape was read from the interpreter's public source (THIRD-PARTY.md) and checked on
// seven programs built by GCC 4.8 to 15. tools/engine-sigs/ponscripter-body.cjs reads the same bytes and says what each call takes.
#pragma once
#include <algorithm>
#include <map>
#include "CodePattern.h"
namespace PonscripterBodySig {
// addresses; charEnd: the function after drawChar. Offsets in the label: display_mode, refresh_shadow_text_mode, the page's text, and which
// language's it is (0: the build has one)
struct Hit { unsigned glyph, letter, letterEnd, blend, restore, fill, show, mode, shows, buffer, language; };
struct Program {
  const CodePattern::Image &m; const unsigned char *b; unsigned hi; std::map<unsigned, std::vector<unsigned>> calls; std::vector<unsigned> starts; // offsets
  explicit Program(const CodePattern::Image &image) : m(image), b(image.mem), hi(image.text - image.va + image.textSize) {
    for (const CodePattern::Call &c : CodePattern::Calls(m)) calls[c.to - m.va].push_back(c.at - m.va);
    for (const auto &c : calls) starts.push_back(c.first);
  }
  unsigned of(unsigned i) const { auto n = std::upper_bound(starts.begin(), starts.end(), i); return n == starts.begin() ? 0 : n[-1]; }
  unsigned end(unsigned s) const { auto n = std::upper_bound(starts.begin(), starts.end(), s); const unsigned e = n == starts.end() ? hi : *n; return e < s + 0x4000 ? e : s + 0x4000; }
  unsigned to(unsigned i) const { return i + 5 + CodePattern::U32(b + i + 1); }
  bool pops(unsigned s, unsigned char n) const { for (unsigned i = s, e = end(s); i + 3 <= e; i++) if (b[i] == 0xc2 && b[i + 1] == n && !b[i + 2]) return true; return false; }
};
inline bool Same(const unsigned char *p, std::initializer_list<int> bytes) { for (int x : bytes) if (*p++ != x) return false; return true; }
// restoreTextBuffer: its first call empties a picture with four zeros; then the page's text is taken: mov r,[label+d] (one language), or
// mov r,[label+l]; mov r,[label+r*4+d]; then its length (+10h) and characters (+14h)
inline bool Restore(const Program &p, unsigned s, Hit *hit) {
  const unsigned char *b = p.b; const unsigned end = p.end(s); unsigned i = s, stop = end < s + 0x80 ? end : s + 0x80;
  for (; i < stop; i++) if (b[i] == 0xe8 && p.calls.count(p.to(i))) break;
  if (i >= stop || !p.pops(p.to(i), 0x10)) return false;
  int zeros = 0;
  for (unsigned z = s; z < i; z++) if (Same(b + z, {0xc7, 0x04, 0x24, 0, 0, 0, 0}) || (Same(b + z, {0xc7, 0x44, 0x24}) && (b[z + 3] == 4 || b[z + 3] == 8 || b[z + 3] == 12) && !CodePattern::U32(b + z + 4))) zeros++;
  if (zeros != 4) return false;
  for (unsigned k = i + 5; k < i + 0x200 && k < end; k++) {
    if (b[k] != 0x8b || (b[k + 1] & 0xc0) != 0x40 || b[k + 2] != 0x14) continue;
    const int r = b[k + 1] & 7; bool length = false;
    for (unsigned q = k - 8; q < k + 12; q++) if (b[q] == 0x8b && (b[q + 1] & 0xc7) == (0x40 | r) && b[q + 2] == 0x10) length = true;
    if (r == 4 || !length) continue;
    for (unsigned q = k - 1; q > k - 16; q--) {
      if (b[q] != 0x8b || (b[q + 1] >> 3 & 7) != r) continue;
      if ((b[q + 1] & 0xc7) == 0x84 && (b[q + 2] & 0xc0) == 0x80) {
        const int index = b[q + 2] >> 3 & 7, base = b[q + 2] & 7;
        for (unsigned w = q - 1; w > q - 24; w--)
          if (b[w] == 0x8b && b[w + 1] == (0x80 | index << 3 | base)) { hit->language = CodePattern::U32(b + w + 2); hit->buffer = CodePattern::U32(b + q + 3); hit->fill = p.to(i); hit->restore = s; return true; }
        return false;
      }
      if ((b[q + 1] & 0xc0) == 0x80 && (b[q + 1] & 7) != 4) { hit->language = 0; hit->buffer = CodePattern::U32(b + q + 2); hit->fill = p.to(i); hit->restore = s; return true; }
    }
    return false;
  }
  return false;
}
// textshowCommand sets the mode to 13, then calls refreshMode() (display_mode == 1 ? refresh_shadow_text_mode : 1). No call names it: the command table does
inline bool Show(const Program &p, unsigned o, Hit *hit) {
  const unsigned char *b = p.b; const unsigned at = CodePattern::U32(b + o + 2); unsigned mode = 0;
  for (unsigned k = o + 10; k < o + 26 && !mode; k++) {
    if (b[k] != 0xe8 || !p.calls.count(p.to(k))) continue;
    const unsigned r = p.to(k); bool gets = false;
    for (unsigned q = r; q <= r + 0x20; q++) if (b[q] == 0x8b && b[q + 1] == 0x81 && CodePattern::U32(b + q + 2) == at && b[q + 6] == 0xc3) gets = true;
    for (unsigned q = r; gets && q <= r + 6; q++) if (b[q] == 0x83 && b[q + 1] == 0xb9 && b[q + 6] == 1) mode = CodePattern::U32(b + q + 2);
  }
  bool pop = false; for (unsigned k = o + 6; k < o + 0x66; k++) if (Same(b + k, {0xc2, 4, 0})) pop = true;
  if (!mode || !pop) return false;
  for (unsigned s = o & ~15u; s + 0x60 > o; s -= 16) {
    const unsigned va = p.m.va + s; const unsigned char *e = b + p.m.size - 4;
    for (const unsigned char *q = b; q < e && (q = (const unsigned char *)std::memchr(q, va & 0xff, e - q)); q++) if (CodePattern::U32(q) == va) { hit->show = s; hit->mode = mode; hit->shows = at; return true; }
  }
  return false;
}
inline bool Find(const CodePattern::Image &m, Hit *out) {
  if (!m.text || !CodePattern::String(m, "textshow")) return false; // the command's name; no other program is searched
  const Program p(m); Hit hit{}; int pairs = 0, blends = 0, backs = 0, shows = 0;
  for (unsigned g : p.starts) {
    if (!p.pops(g, 0x28)) continue;
    std::map<unsigned, int> n; for (unsigned i : p.calls.at(g)) n[p.of(i)]++;
    for (const auto &f : n) if (f.first != g && f.second >= 2 && p.pops(f.first, 0x1c)) { pairs++; hit.glyph = g; hit.letter = f.first; }
  }
  if (pairs != 1) return false;
  hit.letterEnd = p.end(hit.letter); const unsigned end = p.end(hit.glyph);
  for (unsigned s : p.starts) {
    int n = 0; for (unsigned i : p.calls.at(s)) if (i >= hit.glyph && i < end) n++;
    if (n == 2 && p.pops(s, 0x18)) { blends++; hit.blend = s; }
  }
  std::vector<unsigned> callers; for (unsigned f : {hit.glyph, hit.letter}) for (unsigned i : p.calls.at(f)) callers.push_back(p.of(i));
  std::sort(callers.begin(), callers.end()); callers.erase(std::unique(callers.begin(), callers.end()), callers.end());
  for (unsigned s : callers) if (Restore(p, s, &hit)) backs++;
  for (unsigned o = m.text - m.va; o + 0x80 < p.hi; o++) if (p.b[o] == 0xc7 && (p.b[o + 1] & 0xf8) == 0x80 && CodePattern::U32(p.b + o + 6) == 13 && Show(p, o, &hit)) shows++;
  if (blends != 1 || backs != 1 || shows != 1) return false;
  for (unsigned *a : {&hit.glyph, &hit.letter, &hit.letterEnd, &hit.blend, &hit.restore, &hit.fill, &hit.show}) *a += m.va;
  *out = hit; return true;
}
}

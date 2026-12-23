// SPDX-License-Identifier: GPL-3.0-or-later
// DxLib's string draw (the library is linked into the exe): every DrawString... function of it, with or without a font handle, ends in
// one routine that takes a "draw or only measure" flag first. It has the most arguments of anything called with 1 and 0 in that place,
// and its argument count tells the library version. Checked on seven Wolf RPG Editor builds (2.02a to 3.740) and a game on DxLib alone
// (validation: selftest/dxtext.cpp has the shapes).
#pragma once
#include <algorithm>
#include <cstring>
#include <vector>
#include "CodePattern.h"
namespace DxTextSig {
using CodePattern::Image; using CodePattern::U32;
struct Site { unsigned to, at; };
// the calls of the program, by target and then by place; a target has to look like the start of a function
inline std::vector<Site> Calls(const Image &m) {
  std::vector<Site> out; const unsigned char *b = m.at(m.text);
  for (unsigned i = 0; i + 5 <= m.textSize; i++) {
    if (b[i] != 0xe8) continue;
    const unsigned to = m.text + i + 5 + U32(b + i + 1); if (!m.code(to) || to - m.text < 3) continue;
    const unsigned char *p = m.at(to);
    if (p[-1] == 0xcc || p[-1] == 0xc3 || p[-1] == 0x90 || p[-1] == 0 || p[-3] == 0xc2 || *p == 0x55) out.push_back({to, m.text + i});
  }
  std::sort(out.begin(), out.end(), [](const Site &a, const Site &b) { return a.to != b.to ? a.to < b.to : a.at < b.at; });
  return out;
}
// places of the arguments, in dwords from the first one on the stack; -1: not there
struct Abi {
  unsigned clean;                                             // bytes the caller takes off the stack
  int flag, x, y, xf, yf, whole, str, color, clip, font, len, size;
  bool wide, regs;                                            // regs: the flag is in ecx, x in edx, its fraction form in xmm3
};
inline const Abi *AbiOf(unsigned clean) {
  static const Abi all[] = {
    {0x34, 0, 1, 2, -1, -1, -1, 3, 4, 6, 8, 10, 12, false, false},
    {0x48, 0, 1, 2, -1, -1, -1, 8, 9, 11, 13, 15, 17, false, false},
    {0x54, 0, 1, 2, 3, 4, 5, 11, 12, 14, 16, 18, 20, false, false},
    {0x68, 0, 1, 2, 3, 4, 5, 16, 17, 19, 21, 23, 25, true, false},
    {0x78, 0, 1, 2, 3, 4, 5, 16, 17, 19, 21, 23, 25, true, false},
    {0x7c, 0, 1, 2, 3, 4, 5, 16, 17, 19, 21, 23, 25, true, false},
    {0x80, 0, 1, 2, 3, 4, 5, 16, 17, 19, 21, 23, 25, true, false},
    {0x74, -1, -1, 0, -1, 1, 2, 7, 8, 10, 12, 14, 16, true, true},
  };
  for (const Abi &a : all) if (a.clean == clean) return &a;
  return nullptr;
}
// what the library is called in its own log, in the code page of its version
inline bool Library(const Image &m) {
  static const unsigned char sjis[] = {0x82, 0x63, 0x82, 0x77, 0x83, 0x89, 0x83, 0x43, 0x83, 0x75, 0x83, 0x89, 0x83, 0x8a};
  static const unsigned char wide[] = {0x24, 0xff, 0x38, 0xff, 0xe9, 0x30, 0xa4, 0x30, 0xd6, 0x30, 0xe9, 0x30, 0xea, 0x30};
  const unsigned char *b = m.mem, *e = m.mem + m.size - sizeof sjis;
  return std::search(b, e, sjis, sjis + sizeof sjis) != e || std::search(b, e, wide, wide + sizeof wide) != e;
}
inline unsigned Cleaned(const Image &m, unsigned at) {
  if (!m.has(at, 24)) return 0;
  const unsigned char *p = m.at(at);
  for (int k = 5; k < 17; k++) { if (p[k] == 0x83 && p[k + 1] == 0xc4) return p[k + 2]; if (p[k] == 0x81 && p[k + 1] == 0xc4) return U32(p + k + 2); }
  return 0;
}
inline bool Has(const unsigned char *b, const unsigned char *e, const char *s, size_t n) { return std::search(b, e, (const unsigned char *)s, (const unsigned char *)s + n) != e; }
struct Hit { unsigned at = 0; const Abi *abi = nullptr; };
inline Hit Find(const Image &m, const std::vector<Site> &calls) {
  Hit hit; int found = 0;
  for (size_t i = 0, n; i < calls.size(); i += n) {
    for (n = 1; i + n < calls.size() && calls[i + n].to == calls[i].to;) n++;
    if (n < 3) continue;
    unsigned best = 0; size_t most = 0;
    for (size_t k = i; k < i + n; k++) {
      const unsigned c = Cleaned(m, calls[k].at); // 0 (nothing taken off) counts too: a routine mostly called that way is not it
      if (most && c == best) continue;
      size_t same = 0; for (size_t j = i; j < i + n; j++) same += Cleaned(m, calls[j].at) == c;
      if (same > most) { most = same; best = c; }
    }
    const Abi *abi = AbiOf(best); if (!abi || most < 3) continue;
    bool draws = false, measures = false;
    for (size_t k = i; k < i + n; k++) {
      if (calls[k].at - m.text < 0x30) continue;
      const unsigned char *p = m.at(calls[k].at);
      if (abi->regs) { draws |= Has(p - 0x30, p, "\xb9\x01\0\0\0", 5); measures |= Has(p - 0x30, p, "\x33\xc9", 2); }
      else { draws |= p[-2] == 0x6a && p[-1] == 1; measures |= p[-2] == 0x6a && p[-1] == 0; }
    }
    if (draws && measures) { hit.at = calls[i].to; hit.abi = abi; found++; }
  }
  return found == 1 ? hit : Hit();
}
}

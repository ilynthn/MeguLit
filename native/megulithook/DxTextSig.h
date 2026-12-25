// SPDX-License-Identifier: GPL-3.0-or-later
// DxLib's string draw (the library is linked into the exe): every DrawString... function of it, with or without a font handle, ends in
// one routine that takes a "draw or only measure" flag first. It has the most arguments of anything called with 1 and 0 in that place,
// and its argument count tells the library version. Checked on seven Wolf RPG Editor builds (2.02a to 3.740) and a game on DxLib alone
// (validation: selftest/dxtext.cpp has the shapes). A game built with the library's MinGW package calls it the GCC way: the arguments
// are written with mov into room made once on the stack, and nothing is taken off after the call (Stored).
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
// a call made the GCC way: how far up from esp the stores since the call before reach without a gap, in bytes, the first argument
// when it is the constant 0 or 1 (-1: something else) and the dwords written from the x87 stack (floats: bit k = dword k). 0: the
// first argument was not written with mov, or the last thing before the call is a push (the MSVC way, Cleaned). The add esp after a
// GCC call, if any, frees the caller's own room, not the arguments. from: where the code after the call before begins
inline unsigned Stored(const Image &m, unsigned from, unsigned at, int *flag, unsigned long long *floats) {
  *flag = -1; *floats = 0; if (from + 0x200 < at) from = at - 0x200;
  if (from < m.text) from = m.text;
  if (from >= at || !m.has(from, at - from)) return 0;
  unsigned long long slots = 0; const unsigned char *b = m.at(from), *e = m.at(at);
  const auto put = [&](unsigned d, unsigned n) { for (unsigned k = d / 4; k < (d + n + 3) / 4 && k < 64; k++) slots |= 1ull << k; };
  const unsigned char *last = nullptr; // where the last of these stores ends
  for (const unsigned char *p = b; p + 3 <= e; p++) {
    const bool sib = p[2] == 0x24, d8 = (p[1] & 0xc7) == 0x44 && sib && p + 4 <= e, d0 = (p[1] & 0xc7) == 0x04 && sib;
    if (p[0] == 0xc7 && p[1] == 0x04 && sib && p + 7 <= e) { const unsigned v = U32(p + 3); put(0, 4); *flag = v <= 1 ? (int)v : -1; last = p + 7; } // mov dword ptr [esp], imm32
    else if (p[0] == 0xc7 && p[1] == 0x44 && sib && p + 8 <= e) { put(p[3], 4); last = p + 8; }                                          // mov dword ptr [esp+d], imm32
    else if (p[0] == 0x89 && d8) { put(p[3], 4); last = p + 4; }                                                                          // mov [esp+d], reg
    else if (p[0] == 0x89 && d0) { put(0, 4); *flag = -1; last = p + 3; }                                                                 // mov [esp], reg
    else if (p[0] == 0xd9 && (p[1] == 0x5c || p[1] == 0x54) && sib && p + 4 <= e) { put(p[3], 4); if (p[3] / 4 < 64) *floats |= 1ull << (p[3] / 4); last = p + 4; } // fst(p) dword
    else if (p[0] == 0xdb && (p[1] == 0x5c || p[1] == 0x54) && sib && p + 4 <= e) { put(p[3], 4); last = p + 4; }                         // fist(p) dword
    else if (p[0] == 0xdd && (p[1] == 0x5c || p[1] == 0x54) && sib && p + 4 <= e) { put(p[3], 8); last = p + 4; }                         // fst(p) qword
  }
  const unsigned char *q = e; // a push just before the call (and not the end of one of these stores): the arguments are pushed
  if (last != e && q - b >= 5 && (q[-2] == 0x6a || (q[-1] >= 0x50 && q[-1] <= 0x57) || q[-5] == 0x68 || (q[-3] == 0xff && (q[-2] & 0x38) == 0x30))) slots = 0;
  unsigned n = 0; while (n < 64 && (slots >> n & 1)) n++;
  return n * 4;
}
struct Hit { unsigned at = 0; const Abi *abi = nullptr; unsigned area = 0; }; // area: the RECT the library may draw in, 0: not found
// the area is what the library's own calls of the string draw give as clip: a fixed place among the data, pushed as it is
inline unsigned Area(const Image &m, const Site *calls, size_t n) {
  std::vector<unsigned> all;
  for (size_t i = 0; i < n; i++)
    for (unsigned k = 7; k < 0x48 && calls[i].at - m.text > k; k++) {
      const unsigned char *p = m.at(calls[i].at - k); if (*p != 0x68) continue;
      const unsigned v = U32(p + 1); if (m.has(v, 16) && !m.code(v) && !(v & 3)) all.push_back(v);
    }
  unsigned best = 0; size_t most = 0;
  for (unsigned v : all) { const size_t same = (size_t)std::count(all.begin(), all.end(), v); if (same > most) { most = same; best = v; } }
  return best;
}
inline Hit Find(const Image &m, const std::vector<Site> &calls) {
  Hit hit; int found = 0;
  std::vector<unsigned> order; order.reserve(calls.size()); for (const Site &c : calls) order.push_back(c.at); std::sort(order.begin(), order.end());
  std::vector<unsigned> args; std::vector<int> flags; std::vector<unsigned long long> floats;
  for (size_t i = 0, n; i < calls.size(); i += n) {
    for (n = 1; i + n < calls.size() && calls[i + n].to == calls[i].to;) n++;
    if (n < 3) continue;
    args.assign(n, 0); flags.assign(n, -1); floats.assign(n, 0);
    for (size_t k = 0; k < n; k++) { // written before the call (the GCC way), else taken off after it (the MSVC way)
      const unsigned at = calls[i + k].at; const auto before = std::lower_bound(order.begin(), order.end(), at);
      args[k] = Stored(m, before == order.begin() ? 0 : *(before - 1) + 5, at, &flags[k], &floats[k]);
      if (!args[k]) args[k] = Cleaned(m, at);
    }
    unsigned best = 0; size_t most = 0;
    for (size_t k = 0; k < n; k++) {
      const unsigned c = args[k]; // 0 (nothing taken off) counts too: a routine mostly called that way is not it
      if (most && c == best) continue;
      const size_t same = (size_t)std::count(args.begin(), args.end(), c);
      if (same > most) { most = same; best = c; }
    }
    const Abi *abi = AbiOf(best); if (!abi || most < 3) continue;
    bool draws = false, measures = false;
    for (size_t k = i; k < i + n; k++) {
      if (calls[k].at - m.text < 0x30) continue;
      const unsigned char *p = m.at(calls[k].at);
      if (abi->regs) { draws |= Has(p - 0x30, p, "\xb9\x01\0\0\0", 5); measures |= Has(p - 0x30, p, "\x33\xc9", 2); }
      else { draws |= p[-2] == 0x6a && p[-1] == 1; measures |= p[-2] == 0x6a && p[-1] == 0; }
      // the GCC way: also the place where the text goes, as two floats (a GCC build has small helpers of its own called with 0 and 1
      // first, a number printer of 13 arguments among them)
      const unsigned long long xy = abi->xf >= 0 ? 1ull << abi->xf | 1ull << abi->yf : 0;
      if (xy && (floats[k - i] & xy) == xy) { draws |= flags[k - i] == 1; measures |= flags[k - i] == 0; }
    }
    if (draws && measures) { hit.at = calls[i].to; hit.abi = abi; hit.area = Area(m, &calls[i], n); found++; }
  }
  return found == 1 ? hit : Hit();
}
}

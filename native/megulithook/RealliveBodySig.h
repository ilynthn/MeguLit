// SPDX-License-Identifier: GPL-3.0-or-later
// RealLive: the text window behind the character routine (docs/engine-reallive-embed.md), found by its structure in each build.
// RealliveDrawSig.h says who draws a character; this says where the window that owns it stands on the screen, so a game nobody
// calibrated needs no table of its own. Pure byte matching (tools/engine-sigs/reallive-body.cjs is the same in JavaScript).
//
//   window   (esi or edi at a caller): +14h the text surface, +360h/+364h where it sits in the window, +368h/+36Ch its size,
//            +1Ch/+20h/+24h the name window's surface and size, +78h its opacity (byte), +7Ch open
//   Compose  lays the text surface over the frame: x = [win+360h]+[win+WX], y = [win+364h]+[win+WX+4]; it starts from the
//            screen's height and width (two globals). WX is another number in another build (29B0h in both known ones)
//   Visible  the frame draws a window only while [win+7Ch] and byte [win+78h] are set and two globals are clear (hidden by the
//            player or the script)
//   Pen      after the typewriter's call the pen goes on by [win+PX]; the row step is the next field; the glyph size is [state+74h]
//   Repaint  the typewriter then tells the engine which part of the screen changed: cdecl(left, top, right, bottom). A character drawn
//            into the surface without it shows only where something else happens to be painted again
//   Name     x = [win+NX]+[win+WX-8]+[cfg+70h]+a, y = [win+NX+4]+[win+WX-4]+[cfg+74h]+b (a and b: the margin of this build);
//            cfg is the window's own Gameexe entry, a table at Cfg: +64h/+68h the name's size and gap
// Everything but Name is needed. A build where a part is missing or found twice: no body, nothing is hidden there.
#pragma once
#include "RealliveDrawSig.h"
namespace RealliveBodySig {
using RealliveDrawSig::Seg; using RealliveDrawSig::Match; using RealliveDrawSig::I32;
enum { Surface = 0x14, NameSurface = 0x1c, Opacity = 0x78, Open = 0x7c, TextX = 0x360, TextY = 0x364, TextW = 0x368, TextH = 0x36c,
       GlyphSize = 0x74, NameSize = 0x64, NameGap = 0x68, NameX = 0x70, NameY = 0x74, CfgSpan = 0x8000 };
struct Result {
  bool ok = false, name = false; const char *why = "";
  std::uint32_t winX = 0, penX = 0, height = 0, width = 0, hidden = 0, hiddenByte = 0, repaint = 0; // fields of the window; addresses of globals
  std::uint32_t nameX = 0, nameWinX = 0, cfg = 0; int marginX = 0, marginY = 0;
};
static const char COMPOSE[] = "83 ec 1c 53 55 56 8b 74 24 2c 57 8b 5c 24 38 8b be ?? ?? ?? ?? 8b 86 60 03 00 00 8b 8e 64 03 00 00 03 c7 89 44 24 28 89 44 24 10 8b 86 ?? ?? ?? ?? 8b 2d ?? ?? ?? ?? 89 6c 24 20 8d 14 08 8b 0d";
static const char VISIBLE[] = "8b 4e 7c 85 c9 0f 84 ?? ?? ?? ?? 8a 4e 78 84 c9 0f 84 ?? ?? ?? ?? 8a 0d ?? ?? ?? ?? 84 c9 0f 85";
static const char SIZE[] = "8b 4c 24 ?? 8b 54 24 ?? 8a 43 74";
static const char ADVANCE[] = "8b 8e ?? ?? ?? ?? 8b 83 90 00 00 00 03 c1 89 83 90 00 00 00";
static const char REPAINT[] = "52 51 50 e8 ?? ?? ?? ?? 8b 43 74";
static const char NAME[] = "8b 46 1c 85 c0 74 ?? 8a 56 78";
inline const unsigned char *At(const Seg *s, int ns, std::uint32_t va, size_t n) {
  for (int k = 0; k < ns; k++) if (va >= s[k].va && va - s[k].va <= s[k].n && s[k].n - (va - s[k].va) >= n) return s[k].b + (va - s[k].va);
  return nullptr;
}
inline int Count(const Seg *s, int ns, const char *p, const unsigned char **at) {
  int n = 0; const unsigned first = (unsigned)(RealliveDrawSig::Hex(p[0]) * 16 + RealliveDrawSig::Hex(p[1]));
  for (int k = 0; k < ns; k++) for (size_t i = 0; i < s[k].n; i++) if (s[k].b[i] == first && Match(s[k].b + i, s[k].n - i, p)) { if (!n) *at = s[k].b + i; n++; }
  return n;
}
inline bool Field(std::uint32_t v) { return v >= 0x100 && v < 0x10000 && !(v & 3); }
inline void FindName(const Seg *s, int ns, const RealliveDrawSig::Result &d, Result &r) {
  // the margin is in the last lea of each coordinate; the four window fields and [cfg+70h] / [cfg+74h] are loaded in any order
  int found = 0;
  for (int k = 0; k < ns; k++) for (size_t i = 0; i + 0x60 <= s[k].n; i++) {
    const unsigned char *b = s[k].b + i;
    if (b[0] != 0x8b || !Match(b, s[k].n - i, NAME)) continue;
    std::uint32_t f[4]; int nf = 0, mx = 0, my = 0, ff = 0; bool cx = false, cy = false;
    for (size_t j = 10; j + 6 <= 0x58 && b[j] != 0xe8; j++) {
      if (b[j] == 0x6a && b[j + 1] == 0xff) { ff++; j++; continue; }
      if (b[j] != 0x8b && b[j] != 0x8d) continue;
      const unsigned char m = b[j + 1];
      if (b[j] == 0x8b && (m & 0xc7) == 0x86) { const std::uint32_t v = (std::uint32_t)I32(b + j + 2); if (nf < 4) f[nf] = v; nf++; j += 5; continue; }
      if (b[j] == 0x8b && (m & 0xc7) == 0x47) { cx |= b[j + 2] == NameX; cy |= b[j + 2] == NameY; j += 2; continue; }
      if (b[j] == 0x8d && (m & 0xc7) == 0x44) { (cx ? mx : my) = (signed char)b[j + 3]; j += 3; continue; }
    }
    if (ff != 4 || nf != 4 || !cx || !cy) continue;
    std::uint32_t lo[2] = {0, 0}, hi[2] = {0, 0}; int nl = 0, nh = 0;
    for (std::uint32_t v : f) { if (v == r.winX - 8 || v == r.winX - 4) { if (nh < 2) hi[nh] = v; nh++; } else { if (nl < 2) lo[nl] = v; nl++; } }
    if (nl != 2 || nh != 2 || hi[0] == hi[1]) continue;
    const std::uint32_t x = lo[0] < lo[1] ? lo[0] : lo[1], y = lo[0] < lo[1] ? lo[1] : lo[0];
    if (y != x + 4 || !Field(x)) continue;
    found++; r.nameX = x; r.nameWinX = r.winX - 8; r.marginX = mx; r.marginY = my;
  }
  if (found != 1) return;
  // the Gameexe table: lea ebx,[index*4+Cfg] ahead of the live name's calls
  std::uint32_t first = 0;
  for (int i = 0; i < d.nSites; i++) if (d.siteKind[i] == RealliveDrawSig::K_NAME && (!first || d.site[i] < first)) first = d.site[i];
  for (std::uint32_t back = 0x40; first && back < 0x400; back++) {
    const unsigned char *b = At(s, ns, first - back, 7);
    if (!b) break;
    if (b[0] == 0x8d && b[1] == 0x1c && b[2] == 0x8d) { r.cfg = (std::uint32_t)I32(b + 3); break; }
  }
  r.name = r.cfg != 0;
}
inline Result Find(const Seg *s, int ns, const RealliveDrawSig::Result &d) {
  Result r; const unsigned char *b = nullptr;
  if (!d.ok) { r.why = d.why; return r; }
  if (Count(s, ns, COMPOSE, &b) != 1) { r.why = "no text window composition"; return r; }
  r.winX = (std::uint32_t)I32(b + 17); r.height = (std::uint32_t)I32(b + 51);
  if (!Field(r.winX) || (std::uint32_t)I32(b + 45) != r.winX + 4) { r.why = "text window place"; return r; }
  r.width = (std::uint32_t)I32(b + 64);
  if (Count(s, ns, VISIBLE, &b) != 1) { r.why = "no text window visibility"; return r; }
  r.hiddenByte = (std::uint32_t)I32(b + 24);
  for (int back = 14; back <= 0x30 && !r.hidden; back++) { // mov ecx,[hidden]; test ecx,ecx; jne
    bool in = false; for (int k = 0; k < ns; k++) in |= b - back >= s[k].b && b < s[k].b + s[k].n;
    if (in && Match(b - back, 12, "8b 0d ?? ?? ?? ?? 85 c9 0f 85")) r.hidden = (std::uint32_t)I32(b - back + 2);
  }
  if (!r.hidden) { r.why = "no window switch"; return r; }
  std::uint32_t type = 0;
  for (int i = 0; i < d.nSites; i++) if (d.siteKind[i] == RealliveDrawSig::K_TYPE) type = d.site[i];
  b = At(s, ns, type + 5, 0x100);
  if (!b || !Match(b, 0x100, SIZE)) { r.why = "no glyph size"; return r; }
  for (int i = 0; i + 20 <= 0x100 && !r.penX; i++) if (b[i] == 0x8b && Match(b + i, 0x100 - i, ADVANCE)) r.penX = (std::uint32_t)I32(b + i + 2);
  if (!Field(r.penX)) { r.why = "no pen advance"; return r; }
  for (std::uint32_t i = 0; i + 11 <= 0x100 && !r.repaint; i++) if (b[i] == 0x52 && Match(b + i, 0x100 - i, REPAINT)) r.repaint = type + 5 + i + 8 + (std::uint32_t)I32(b + i + 4);
  if (!r.repaint) { r.why = "no repaint"; return r; }
  FindName(s, ns, d, r);
  r.ok = true; return r;
}
}

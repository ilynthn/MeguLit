// SPDX-License-Identifier: GPL-3.0-or-later
// BGI / Ethornell: where the message window draws its dialogue (draw.engineBody, docs/engine-bgi-embed.md). Pure byte matching,
// no Windows calls; tools/engine-sigs/bgi-body.cjs is the same matcher in JavaScript and explains the shapes. Both must agree.
#pragma once
#include <cstdint>
#include <cstddef>
#include <cstring>
namespace BgiBodySig {
struct Hit { std::ptrdiff_t draw = -1; int layer = -1; std::uint32_t display = 0; std::ptrdiff_t update = -1; int plane = 0; std::ptrdiff_t clear[4] = {-1, -1, -1, -1}; int clears = 0; std::ptrdiff_t call[32] = {}; int calls = 0; }; // call: the typewriters' calls of Draw
struct Glyph { std::ptrdiff_t draw; std::uint32_t display; std::ptrdiff_t call[2]; std::ptrdiff_t update; int plane; };
inline std::uint32_t U32(const unsigned char *p) { std::uint32_t v; std::memcpy(&v, p, 4); return v; }
// the function a call at `at` goes to, or -1: a displacement byte can be E8 too, so the target has to begin with a frame
inline std::ptrdiff_t Called(const unsigned char *b, size_t n, size_t at) {
  if (at + 5 > n || b[at] != 0xe8) return -1;
  std::ptrdiff_t t = (std::ptrdiff_t)at + 5 + (std::int32_t)U32(b + at + 1);
  return t >= 0 && (size_t)t + 3 < n && b[t] == 0x55 && b[t + 1] == 0x8b && b[t + 2] == 0xec ? t : -1;
}
// how the typewriter reports the changed rectangle, `j` = its mov eax,[DISPLAY]: mov r,[vtable+PLANE] ; call r ; mov ecx,eax ;
// mov eax,[DISPLAY] ; push eax ; lea eax,[rect] ; call Update (ret 4)
inline bool UpdateAt(const unsigned char *b, size_t n, size_t j, Glyph *g) {
  if (b[j - 7] != 0x8b || (b[j - 6] >> 6) != 1 || (b[j - 5] & 3) || b[j - 4] != 0xff || (b[j - 3] & 0xf8) != 0xd0 || b[j - 2] != 0x8b || b[j - 1] != 0xc8) return false;
  if (b[j + 6] != 0x8d || b[j + 7] != 0x45 || (g->update = Called(b, n, j + 9)) < 0) return false;
  g->plane = b[j - 5];
  for (std::ptrdiff_t i = g->update; i < g->update + 0x20 && (size_t)i + 2 < n; i++) if (b[i] == 0xc2 && b[i + 1] == 4 && !b[i + 2]) return true;
  return false;
}
// the typewriter's two Draw calls, `i` = the 6a 01 6a 40 of the first one
inline bool GlyphAt(const unsigned char *b, size_t n, size_t i, Glyph *out) {
  if (b[i] != 0x6a || b[i + 1] != 1 || b[i + 2] != 0x6a || b[i + 3] != 0x40 || i + 0xb0 > n) return false;
  bool image = false; size_t at = i + 4; std::ptrdiff_t draw = -1;
  for (; at < i + 0x24 && (draw = Called(b, n, at)) < 0; at++)
    if (b[at] == 0x8d && (b[at + 1] >> 6) == 1 && (b[at + 1] & 7) != 4 && b[at + 2] == 0x20) image = true;
  if (!image || draw < 0) return false;
  bool mode = false;
  for (size_t k = at + 5; k < at + 0x48; k++) {
    if (b[k] == 0x6a && b[k + 1] == 1) { mode = true; k++; continue; }
    if (!mode || Called(b, n, k) != draw) continue;
    for (size_t j = k + 5; j < k + 0x28; j++) {
      if (b[j] == 0xa1 && b[j + 5] == 0x50) { *out = {draw, U32(b + j + 1), {(std::ptrdiff_t)at, (std::ptrdiff_t)k}, -1, 0}; return UpdateAt(b, n, j, out); }
    }
    return false;
  }
  return false;
}
// Draw's own shape: every argument on the stack (ret 1Ch), and the text layer's offset inside the window object; -1 = not it
inline int LayerOf(const unsigned char *b, size_t n, std::ptrdiff_t at) {
  if (at < 0 || (size_t)at + 0x200 > n) return -1;
  bool ret = false; for (size_t i = at; i < (size_t)at + 0x180; i++) if (b[i] == 0xc2 && b[i + 1] == 0x1c && !b[i + 2]) { ret = true; break; }
  if (!ret) return -1;
  for (size_t i = at + 3; i < (size_t)at + 0x20; i++) {
    if (b[i] != 0x8b || (b[i + 1] & 0xc7) != 0x45 || b[i + 2] != 8) continue;
    int window = b[i + 1] >> 3 & 7;
    for (size_t j = i + 3; j < i + 0x10; j++)
      if (b[j] == 0x8b && (b[j + 1] >> 6) == 2 && (b[j + 1] & 7) == window && window != 4) {
        std::int32_t layer = (std::int32_t)U32(b + j + 2);
        return layer >= 0x40 && layer < 0x1000 && !(layer & 3) ? layer : -1;
      }
  }
  return -1;
}
// offsets in b; false unless one Draw serves every typewriter
inline bool Find(const unsigned char *b, size_t n, Hit *out) {
  Hit h; bool any = false;
  for (size_t i = 0; i + 0xb0 < n; i++) {
    Glyph g; if (b[i] != 0x6a || !GlyphAt(b, n, i, &g)) continue;
    if (any && (h.draw != g.draw || h.display != g.display || h.update != g.update || h.plane != g.plane)) return false;
    any = true; h.draw = g.draw; h.display = g.display; h.update = g.update; h.plane = g.plane;
    for (std::ptrdiff_t c : g.call) if (h.calls < 32) h.call[h.calls++] = c;
  }
  if (!any || (h.layer = LayerOf(b, n, h.draw)) < 0) return false;
  for (size_t i = 0; i + 13 < n; i++) {
    if (b[i] != 0x8d || (b[i + 1] >> 6) != 2 || (b[i + 1] & 7) == 4 || (std::int32_t)U32(b + i + 2) != h.layer) continue;
    if ((b[i + 6] != 0x33 && b[i + 6] != 0x31) || b[i + 7] != 0xd2 || b[i + 8] != 0xe8) continue;
    if (h.clears < 4) h.clear[h.clears] = (std::ptrdiff_t)i;
    h.clears++;
  }
  *out = h; return true;
}
}

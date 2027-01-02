// SPDX-License-Identifier: GPL-3.0-or-later
// BGI / Ethornell: where the message window draws its dialogue (draw.engineBody, docs/engine-bgi-embed.md). Pure byte matching,
// no Windows calls; tools/engine-sigs/bgi-body.cjs is the same matcher in JavaScript and explains the shapes. Both must agree.
#pragma once
#include <cstdint>
#include <cstddef>
#include <cstring>
namespace BgiBodySig {
struct Hit { std::ptrdiff_t draw = -1; int layer = -1; std::uint32_t display = 0; std::ptrdiff_t update = -1; int plane = 0; std::ptrdiff_t clear[4] = {-1, -1, -1, -1}; int clears = 0; std::ptrdiff_t call[32] = {}; int calls = 0; std::ptrdiff_t shown = -1; int seen[5] = {}; int screen = 0x54; }; // call: the typewriters' calls of Draw; shown, seen: ShownAt; screen: ScreenAt
struct Glyph { std::ptrdiff_t draw; std::uint32_t display; std::ptrdiff_t call[2]; std::ptrdiff_t update; int plane; };
inline std::uint32_t U32(const unsigned char *p) { std::uint32_t v; std::memcpy(&v, p, 4); return v; }
// the function a call at `at` goes to, or -1: a displacement byte can be E8 too, so the target has to begin with a frame
inline std::ptrdiff_t Called(const unsigned char *b, size_t n, size_t at) {
  if (at + 5 > n || b[at] != 0xe8) return -1;
  std::ptrdiff_t t = (std::ptrdiff_t)at + 5 + (std::int32_t)U32(b + at + 1);
  return t >= 0 && (size_t)t + 3 < n && b[t] == 0x55 && b[t + 1] == 0x8b && b[t + 2] == 0xec ? t : -1;
}
// the page clear, `p` = its lea r,[window+LAYER]: the build of 2015 hands the colour over in ecx, 1.647 in edx
inline bool ColorInEcx(const unsigned char *p) { return p[6] == 0x33 && p[7] == 0xc9; }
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
/* Two other generations of the engine, told by whole pieces of their code (Early: 2007, frames on ESP; Late: 2019, text in UTF-16).
   The node, the picture in it and the screen are the ones above; the text drawing is a method (this, rect, x, y, picture, mode, fade ;
   ret 18h), the changed rectangle goes through the window's own method, and the link to the next node is `next`. */
struct Other { std::ptrdiff_t link = -1, free = -1; int next = 0, reading = 0, ch = 0, color = 0; bool late = false; std::ptrdiff_t link2 = -1; int ch2 = 0, color2 = 0; }; // link2: Early lays the text of its message window out in a function of its own
static const char EARLY_NODE[] = "6a 48 e8 ?? ?? ?? ?? 8b 54 24 ?? 8b f0 33 c0 57 89 56 04 89 06 89 46 08 8b 0d ?? ?? ?? ?? 8d 54 24 ?? 89 4e 0c 52 89 46 38 89 46 3c 89 46 44 e8"; // new node ; its character is read into the slot
static const char EARLY_INK[] = "8b 8c 24 ?? ?? ?? ?? 8b 94 24 ?? ?? ?? ?? 8b 44 24 ?? 51 52 8d 8c 24 ?? ?? ?? ?? 50"; // the glyph renderer's colour, face, character
static const char EARLY_LINK[] = "8b 54 24 ?? 89 74 24 ?? 89 72 44 a1";                              // last->next = node
static const char ROWS_NODE[] = "6a 48 e8 ?? ?? ?? ?? 8b 4c 24 ?? 8b e8 33 f6 8d 44 24 ?? 89 75 00 89 4d 04 89 75 08";       // the message window's: node in ebp
static const char ROWS_INK[] = "8b bc 24 ?? ?? ?? ?? 8b 4c 24 ?? 57 8b 42 30 8d 94 24 ?? ?? ?? ?? 50 51";
static const char ROWS_LINK[] = "89 ac 24 ?? ?? ?? ?? 89 6a 44 a1";
static const char EARLY_FREE[] = "56 57 8b 7c 24 0c 8b 77 44 85 f6 74 ?? 53 8b de 8b 76 44 8b 43 38";
static const char LATE_CHAR[] = "89 85 ?? ?? ff ff 89 8d ?? ?? ff ff 0f b7 00 83 f8 0e";            // where the character being laid out stands
static const char LATE_LINK[] = "8b 85 ?? ?? ff ff 89 bd ?? ?? ff ff 89 78 5c 8b 85";
static const char LATE_FREE[] = "53 8b d9 57 8b 7b 5c 85 ff 74 ?? 56";
static const char CLEAR_PUSH[] = "6a 00 8d ?? ?? ?? 00 00 ?? e8", CLEAR_EDX[] = "33 d2 8d ?? ?? ?? 00 00 e8"; // the whole layer is emptied
static const char SHOW[] = "50 8b ?? ff ?? ?? 8b 0d ?? ?? ?? ?? 50 e8";                             // window->method(rect) ; display->update(it)
inline int Hex(char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }
inline bool Like(const unsigned char *b, size_t n, size_t at, const char *p) {
  for (; *p; p += p[2] ? 3 : 2, at++) if (at >= n || (*p != '?' && b[at] != (Hex(p[0]) << 4 | Hex(p[1])))) return false;
  return true;
}
// the one place that looks like it, -1 when there is none or more than one
inline std::ptrdiff_t Only(const unsigned char *b, size_t n, const char *p) {
  const unsigned char first = (unsigned char)(Hex(p[0]) << 4 | Hex(p[1])); std::ptrdiff_t found = -1;
  for (size_t i = 0; i < n; i++) if (b[i] == first && Like(b, n, i, p)) { if (found >= 0) return -1; found = (std::ptrdiff_t)i; }
  return found;
}
/* the words the script gave a reading (<Rよみ>漢字</R>): one list for the whole engine, {word, .., reading at +0Ch, .., once at +1Ch, used at
   +20h, next at +24h}. A node keeps only the word (+38h, +50h in Late); the engine looks the reading up when it draws it and then drops the
   words meant for one place. The layout finds the word a character begins by walking the list; one caller of that function names the list
   itself (mov eax,LIST or push LIST), as an address in memory. 0: not found, or named in two ways */
static const char *const WORDS_WALK[] = {
  "8b 70 24 33 db 85 f6 74 1e 8b ff 8b 06 50 57 e8 ?? ?? ?? ?? 83 c4 08 3b c7 75 05 39 5e 20 74",            // 2015, 1.647
  "8b 76 24 85 f6 74 1e 8b 16 8b cf 53 e8 ?? ?? ?? ?? 83 c4 04 3b c7 75 06 83 7e 20 00 74",                  // Late
  "8b 70 24 57 85 f6 74 22 8b 7c 24 14 8b 0e 51 57 e8 ?? ?? ?? ?? 83 c4 08 3b c7 75 07 8b 46 20 85 c0 74"};  // Early
inline std::uint32_t WordsAt(const unsigned char *b, size_t n, std::uint32_t low, std::uint32_t high) {
  std::ptrdiff_t walk = -1;
  for (const char *p : WORDS_WALK) { const std::ptrdiff_t at = Only(b, n, p); if (at >= 0) { if (walk >= 0) return 0; walk = at; } }
  if (walk < 0) return 0;
  std::uint32_t list = 0;
  for (size_t i = 16; i + 5 <= n; i++) {
    if (b[i] != 0xe8) continue;
    const std::ptrdiff_t t = (std::ptrdiff_t)i + 5 + (std::int32_t)U32(b + i + 1); if (t > walk || t < walk - 0x28) continue;
    for (size_t k = i - 5; k >= i - 16; k--) {
      if (b[k] != 0xb8 && b[k] != 0x68) continue;
      const std::uint32_t v = U32(b + k + 1); if ((v & 3) || v < low || v >= high) continue;
      if (list && list != v) return 0;
      list = v; break;
    }
  }
  return list;
}
inline std::ptrdiff_t Target(const unsigned char *b, size_t n, size_t at) {
  if (at + 5 > n || b[at] != 0xe8) return -1;
  const std::ptrdiff_t t = (std::ptrdiff_t)at + 5 + (std::int32_t)U32(b + at + 1); return t >= 0 && (size_t)t + 0x200 < n ? t : -1;
}
inline int OtherLayer(const unsigned char *b, std::ptrdiff_t at) {
  bool ret = false; for (std::ptrdiff_t i = at; i < at + 0x180; i++) if (b[i] == 0xc2 && b[i + 1] == 0x18 && !b[i + 2]) ret = true;
  for (std::ptrdiff_t i = at; ret && i < at + 0x30; i++) {
    const unsigned char *p = b[i] == 0x0f && b[i + 1] == 0x10 ? b + i + 2 : b[i] == 0x8d ? b + i + 1 : nullptr; // movups xmm,[this+LAYER] or lea r,[this+LAYER]
    if (p && (*p >> 6) == 2 && (*p & 7) != 4) { const std::uint32_t layer = U32(p + 1); if (layer >= 0x40 && layer < 0x1000 && !(layer & 3)) return (int)layer; }
  }
  return -1;
}
/* the engine's own question whether a window is on the screen: linked, switched on, not held back, not fully transparent (100h), not scaled to
   nothing. The five fields it reads, in that order; the early generation asks for the first two and the transparency only (-1: not asked). A
   build that asks in another way leaves the window to the picture */
static const char SHOWN[] = "83 79 ?? 00 74 ?? 83 79 ?? 00 74 ?? 83 79 ?? 00 75 ?? 81 b9 ?? ?? 00 00 00 01 00 00 73 ?? 83 b9 ?? ?? 00 00 00 76 ?? b8 01 00 00 00 c3 33 c0 c3";
static const char EARLY_SHOWN[] = "8b 41 ?? 85 c0 74 ?? 8b 41 ?? 85 c0 74 ?? 81 b9 ?? ?? 00 00 00 01 00 00 73 ?? b8 01 00 00 00 c3 33 c0 c3";
inline void ShownAt(const unsigned char *b, size_t n, Hit *h) {
  if ((h->shown = Only(b, n, SHOWN)) >= 0) {
    const unsigned char *p = b + h->shown; const int seen[5] = {p[2], p[8], p[14], (int)U32(p + 20), (int)U32(p + 32)};
    std::memcpy(h->seen, seen, sizeof seen);
  } else if ((h->shown = Only(b, n, EARLY_SHOWN)) >= 0) {
    const unsigned char *p = b + h->shown; const int seen[5] = {p[2], p[9], -1, (int)U32(p + 16), -1};
    std::memcpy(h->seen, seen, sizeof seen);
  }
}
/* where the list of changed rectangles keeps the screen's picture: Update hands its rectangle to the list ([display+14h]), which cuts it at the
   screen's own, [[list+SCREEN]+18h]:  mov ecx,[list+SCREEN] ; ... ; add ecx,18h. 54h where it is not read this way */
inline int ScreenAt(const unsigned char *b, size_t n, std::ptrdiff_t update) {
  for (std::ptrdiff_t i = update; i < update + 0x18 && (size_t)i + 5 < n; i++) {
    if (b[i] != 0xe8 && b[i] != 0xe9) continue;
    const std::ptrdiff_t t = i + 5 + (std::int32_t)U32(b + i + 1); if (t < 0 || (size_t)t + 0x60 > n) continue;
    for (std::ptrdiff_t k = t; k < t + 0x50; k++) {
      if (b[k] != 0x83 || b[k + 1] != 0xc1 || b[k + 2] != 0x18) continue;
      for (std::ptrdiff_t j = k - 3; j >= k - 10 && j >= t; j--) if (b[j] == 0x8b && (b[j + 1] & 0xf8) == 0x48 && (b[j + 1] & 7) != 4 && !(b[j + 2] & 3)) return b[j + 2];
      break;
    }
    break;
  }
  return 0x54;
}
inline bool FindOther(const unsigned char *b, size_t n, Hit *out, Other *other) {
  Hit h; Other o;
  const std::ptrdiff_t late = Only(b, n, LATE_LINK), early = Only(b, n, EARLY_LINK);
  if ((late < 0) == (early < 0)) return false;
  if (late >= 0) {
    const std::ptrdiff_t ch = Only(b, n, LATE_CHAR);
    if (ch < 0 || U32(b + late + 2) != U32(b + late + 8)) return false;
    o.late = true; o.link = late + 12; o.next = 0x5c; o.reading = 0x50; o.ch = (int)U32(b + ch + 2); o.free = Only(b, n, LATE_FREE);
  } else {
    const std::ptrdiff_t node = Only(b, n, EARLY_NODE); std::ptrdiff_t ink = -1;
    if (node < 0 || node > early || early - node > 0x800) return false;
    o.ch = b[node + 33] - 8;                                                  // two pushes stand on the stack there, six before the renderer's
    for (std::ptrdiff_t i = node; i < node + 0x100; i++) if (Like(b, n, i, EARLY_INK) && b[i + 17] == o.ch + 0x18) { ink = i; break; }
    if (ink < 0) return false;
    const std::ptrdiff_t rows = Only(b, n, ROWS_NODE), last = Only(b, n, ROWS_LINK);
    if (rows >= 0 && last > rows && last - rows < 0x1000) for (std::ptrdiff_t i = rows; i < rows + 0x100; i++) if (Like(b, n, i, ROWS_INK) && b[i + 10] == b[rows + 18] + 0x10) { // one push there, five here
      o.link2 = last + 7; o.ch2 = b[rows + 18] - 4; o.color2 = (int)U32(b + i + 3) - 0x14; break;
    }
    o.link = early + 8; o.next = 0x44; o.reading = 0x38; o.color = (int)U32(b + ink + 3) - 0x18; o.free = Only(b, n, EARLY_FREE);
  }
  if (o.free < 0) return false;
  // the typewriter: the fade step of a node, counter * 256 / steps, and the text drawing around it
  for (size_t i = 0x40; i + 0xc0 < n; i++) {
    if (b[i] != 0xc1 || b[i + 1] != 0xe0 || b[i + 2] != 8) continue;
    bool div = false; for (size_t k = i + 3; k < i + 0x10; k++) div |= b[k] == 0xf7 && (b[k + 1] & 0xf8) == 0x70 && b[k + 2] == 0x0c;
    if (!div) continue;
    for (size_t k = i + 3; k < i + 0x40; k++) {
      const std::ptrdiff_t draw = Target(b, n, k); if (draw < 0 || OtherLayer(b, draw) < 0) continue;
      if (h.draw >= 0 && h.draw != draw) return false;
      h.draw = draw; break;
    }
    if (h.draw < 0) continue;
    for (size_t k = i - 0x40; k < i + 0xa8; k++) {
      if (Target(b, n, k) == h.draw) { bool have = false; for (int c = 0; c < h.calls; c++) have |= h.call[c] == (std::ptrdiff_t)k; if (!have && h.calls < 32) h.call[h.calls++] = (std::ptrdiff_t)k; }
      if (!Like(b, n, k, SHOW)) continue;
      const std::uint32_t display = U32(b + k + 8); const std::ptrdiff_t update = Target(b, n, k + 13);
      if (update < 0 || (h.display && (h.display != display || h.update != update || h.plane != b[k + 5]))) return false;
      h.display = display; h.update = update; h.plane = b[k + 5];
    }
  }
  if (h.draw < 0 || !h.display) return false;
  h.layer = OtherLayer(b, h.draw);
  for (size_t i = 0; i + 16 < n; i++) {
    if (!Like(b, n, i, CLEAR_PUSH) && !Like(b, n, i, CLEAR_EDX)) continue;
    if ((b[i + 3] >> 6) != 2 || (b[i + 3] & 7) == 4 || (int)U32(b + i + 4) != h.layer) continue;
    if (h.clears < 4) h.clear[h.clears] = (std::ptrdiff_t)i + 2;
    h.clears++;
  }
  if (h.clears != 1) return false;
  ShownAt(b, n, &h); h.screen = ScreenAt(b, n, h.update); *out = h; *other = o; return true;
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
  for (int colour = 0xd2; colour; colour = colour == 0xd2 && !h.clears ? 0xc9 : 0) for (size_t i = 0; i + 13 < n; i++) { // Fill's colour: edx, in the 2015 build ecx
    if (b[i] != 0x8d || (b[i + 1] >> 6) != 2 || (b[i + 1] & 7) == 4 || (std::int32_t)U32(b + i + 2) != h.layer) continue;
    if ((b[i + 6] != 0x33 && b[i + 6] != 0x31) || b[i + 7] != colour || b[i + 8] != 0xe8) continue;
    if (h.clears < 4) h.clear[h.clears] = (std::ptrdiff_t)i;
    h.clears++;
  }
  ShownAt(b, n, &h); h.screen = ScreenAt(b, n, h.update); *out = h; return true;
}
}

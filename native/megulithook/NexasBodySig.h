// SPDX-License-Identifier: GPL-3.0-or-later
// NeXAS (the UTF-8 builds, 2024 on), x86: the class every text on the screen is made of. The program keeps its C++ class names, so the
// class is found by its name and checked by what its code reads; the message window's current text is the global its own code asks for
// "already read". Six programs of 2024 and 2025 have the same layout (tools/engine-sigs/nexas-body.cjs reads the same bytes).
//   CString  [0] end  [1] update  [2] draw(graphics, dx, dy), thiscall
//     +4 picture  +28 x  +2c y  +9c what it is doing  +a0 +a4 characters (CChar *)  +10c +110 +118 +11c fade  +154 kind  +1bc +1c0 font  +1fd +206 not drawn
//   CChar    +28 x  +2c y  +40 w  +44 h  +a4 the character before it (0 = the first of a row of readings, or of the text)
//     +a8 the character (std::string)  +d0 colour  +f4 a picture of the game's own
#pragma once
#include <cstdint>
#include <cstring>
#include <cstddef>
namespace NexasBodySig {
struct Hit { std::uintptr_t update, draw, end, current, typing; }; // end = the deleting destructor; typing = the +9c of a text still typed
struct Image { const unsigned char *p; std::uintptr_t base; size_t size, lo, hi; }; // lo..hi = the code section, offsets
inline std::uint32_t U32(const unsigned char *p) { std::uint32_t v; std::memcpy(&v, p, 4); return v; }
inline size_t FindBytes(const Image &m, size_t from, const void *what, size_t n) {
  for (size_t i = from; i + n <= m.size; i++) if (m.p[i] == *(const unsigned char *)what && !std::memcmp(m.p + i, what, n)) return i;
  return 0;
}
inline bool Code(const Image &m, std::uint32_t at) { return at >= m.base + m.lo && at < m.base + m.hi; }
// the class's method table: name -> type descriptor -> complete object locator (of the whole object) -> table
inline size_t Table(const Image &m, const char *name) {
  const size_t at = FindBytes(m, 0, name, std::strlen(name) + 1);
  if (at < 8 || FindBytes(m, at + 1, name, std::strlen(name) + 1)) return 0;
  const std::uint32_t type = (std::uint32_t)(m.base + at - 8);
  for (size_t i = m.hi & ~(size_t)3; i + 16 <= m.size; i += 4) {
    if (U32(m.p + i) != type || U32(m.p + i - 12) || U32(m.p + i - 8)) continue;
    const std::uint32_t locator = (std::uint32_t)(m.base + i - 12);
    for (size_t k = m.hi & ~(size_t)3; k + 20 <= m.size; k += 4)
      if (U32(m.p + k) == locator && Code(m, U32(m.p + k + 4)) && Code(m, U32(m.p + k + 12))) return k + 4;
  }
  return 0;
}
// `cmp byte ptr [reg+disp],0`
inline bool Flag(const unsigned char *p, std::uint32_t disp) { return p[0] == 0x80 && (p[1] & 0xf8) == 0xb8 && U32(p + 2) == disp && !p[6]; }
inline bool Find(const Image &m, Hit *hit) {
  const size_t table = Table(m, ".?AVCString@@"); if (!table) return false;
  const std::uint32_t end = U32(m.p + table), update = U32(m.p + table + 4), draw = U32(m.p + table + 8);
  if (!Code(m, end) || !Code(m, update) || !Code(m, draw) || draw - m.base + 0x300 > m.hi) return false;
  const unsigned char *d = m.p + (draw - m.base); bool off = false, list = false, place = false; std::uint32_t typing = 0;
  for (size_t i = 0; i < 0x280; i++) {
    if (Flag(d + i, 0x1fd) && d[i + 7] == 0x0f && Flag(d + i + 13, 0x206)) off = true;
    if (d[i] == 0x8b && (d[i + 1] & 0xc0) == 0x80 && U32(d + i + 2) == 0xa0) list = true;
    if ((d[i] == 0x03 || d[i] == 0x8b) && (d[i + 1] & 0xc0) == 0x80 && U32(d + i + 2) == 0x1b0) place = true; // added from memory, or loaded first and added then
    if (d[i] == 0x81 && (d[i + 1] & 0xf8) == 0xb8 && U32(d + i + 2) == 0x9c && Code(m, U32(d + i + 6))) typing = U32(d + i + 6);
  }
  if (!off || !list || !place || !typing) return false;
  std::uint32_t current = 0; // mov eax,[current]; test eax,eax; je ..; cmp byte ptr [eax+1fah],0
  for (size_t i = m.lo; i + 24 <= m.hi; i++) {
    if (m.p[i] != 0xa1 || m.p[i + 5] != 0x85 || m.p[i + 6] != 0xc0) continue;
    const size_t next = m.p[i + 7] == 0x74 ? 9 : m.p[i + 7] == 0x0f && m.p[i + 8] == 0x84 ? 13 : 0;
    if (!next || !Flag(m.p + i + next, 0x1fa) || m.p[i + next + 1] != 0xb8) continue;
    const std::uint32_t at = U32(m.p + i + 1);
    if (at < m.base + m.hi || at + 4 > m.base + m.size || (current && current != at)) return false;
    current = at;
  }
  if (!current) return false;
  *hit = {update, draw, end, current, typing}; return true;
}
}

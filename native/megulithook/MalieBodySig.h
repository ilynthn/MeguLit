// SPDX-License-Identifier: GPL-3.0-or-later
// Malie, x86 (Direct3D 9): the scene node every laid out text is drawn by. Its class registers under the name "RICHTEXT3D" with its
// handlers; the message window (and the word balloons) say which part of the text is on show through one more function, that nothing
// else on the screen calls. tools/engine-sigs/malie-body.cjs reads the same bytes.
//   node +1c text:  +84 characters  +88 count  +8c their pictures  +90 +94 +98 offset  +a4 from  +a8 to
//   character (34h bytes):  +0 code  +4 cell l,t,r,b  +14 picture l,t,r,b  +24 r g b  +2a font size  +2c 1 = a reading
//   draw(node, place), cdecl: place +0 world matrix  +40 alpha
#pragma once
#include <cstdint>
#include <cstring>
#include <cstddef>
namespace MalieBodySig {
struct Hit { std::uintptr_t draw, range, destroy, scene, device; };
struct Image { const unsigned char *p; std::uintptr_t base; size_t size, lo, hi; };
inline std::uint32_t U32(const unsigned char *p) { std::uint32_t v; std::memcpy(&v, p, 4); return v; }
inline bool Code(const Image &m, std::uint32_t at) { return at >= m.base + m.lo && at < m.base + m.hi; }
inline bool Has(const unsigned char *p, size_t room, const unsigned char *what, size_t n) {
  for (size_t i = 0; i + n <= room; i++) if (p[i] == what[0] && !std::memcmp(p + i, what, n)) return true;
  return false;
}
inline bool Find(const Image &m, Hit *hit) {
  static const wchar_t name[] = L"RICHTEXT3D"; size_t text = 0;
  for (size_t i = m.hi & ~(size_t)1; i + sizeof name <= m.size; i += 2)
    if (m.p[i] == 'R' && !std::memcmp(m.p + i, name, sizeof name)) { if (text) return false; text = i; }
  if (!text) return false;
  // the registration: the name is copied to the front of a structure on the stack, the handlers follow it: mov dword ptr [ebp-NN],handler
  std::uint32_t destroy = 0, draw = 0;
  for (size_t i = m.lo; i + 4 <= m.hi; i++) {
    if (U32(m.p + i) != m.base + text) continue;
    std::uint32_t at[2] = {}; // by place: -3c destroy, -2c draw
    for (size_t k = i; k < i + 0x60 && k + 7 <= m.hi; k++) {
      if (m.p[k] != 0xc7 || m.p[k + 1] != 0x45 || !Code(m, U32(m.p + k + 3))) continue;
      if (m.p[k + 2] == 0xc4) at[0] = U32(m.p + k + 3); else if (m.p[k + 2] == 0xd4) at[1] = U32(m.p + k + 3);
    }
    if (!at[0] || !at[1]) continue;
    if (draw) return false;
    destroy = at[0]; draw = at[1];
  }
  if (!draw || draw - m.base + 0x500 > m.hi) return false;
  // the draw sets the world matrix (256) on the device and compares its characters, 34h bytes apart, with the long dash
  static const unsigned char world[] = {0x68, 0, 1, 0, 0, 0x50, 0x8b, 0x08, 0x8b, 0x81, 0xb0, 0, 0, 0}, dash[] = {0x34, 0x15, 0x20};
  const unsigned char *d = m.p + (draw - m.base);
  if (!Has(d, 0x480, world, sizeof world) || !Has(d, 0x480, dash, sizeof dash)) return false;
  std::uint32_t range = 0, scene = 0, device = 0;
  for (size_t i = m.lo; i + 32 <= m.hi; i++) {
    const unsigned char *p = m.p + i;
    if (p[0] == 0x55 && p[1] == 0x8b && p[2] == 0xec && p[3] == 0x8b && p[5] == 0x08 && p[6] == 0x85 && p[8] == 0x74 && p[10] == 0x8b && p[12] == 0x1c &&
        p[13] == 0x8b && p[15] == 0x0c && p[16] == 0x89 && U32(p + 18) == 0xa4) {
      if (range) return false;
      range = (std::uint32_t)(m.base + i);
    }
    // the end of a scene: mov eax,[device]; push eax; mov ecx,[eax]; mov eax,[ecx+0a8h]; call eax
    if (p[0] == 0xa1 && p[5] == 0x50 && p[6] == 0x8b && p[7] == 0x08 && p[8] == 0x8b && p[9] == 0x81 && U32(p + 10) == 0xa8 && p[14] == 0xff && p[15] == 0xd0) {
      if (scene) return false;
      scene = (std::uint32_t)(m.base + i); device = U32(p + 1);
    }
  }
  if (!range || !scene || device < m.base + m.hi || device + 4 > m.base + m.size) return false;
  *hit = {draw, range, destroy, scene, device}; return true;
}
}

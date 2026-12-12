// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS x64 uses image-relative jump targets. Only accept a dispatcher whose
// object commands agree on the slot, pen fields and immediate string draw.
#pragma once
#include "CmvsMessageSig.h"

namespace CmvsLog64
{
  using CmvsMessageSig::View;
  using Rva = std::uint32_t;
  struct Sites
  {
    Rva draw, caller, release, clear;
  };
  template <std::size_t N>
  inline bool At(const View &v, Rva p, const char (&bytes)[N])
  {
    return v.InCode(p) && N - 1 <= v.hi - p && !std::memcmp(v.image + p, bytes, N - 1);
  }
  inline Rva Handler(const View &v, Rva table, Rva count, Rva n)
  {
    const Rva at = v.Word(table + n * 4);
    if (!At(v, at, "\x48\x8b\xcb\x48\x83\xc4\x20\x5b\xe9") || v.hi - at < 13) return 0;
    const Rva dest = at + 13 + v.Word(at + 9);
    if (!v.InCode(dest) || v.hi - dest < 0x50) return 0;
    for (Rva i = 0; i < count; ++i)
    {
      if (i == n) continue;
      const Rva other = v.Word(table + i * 4);
      if (other == at || (v.InCode(other) && v.hi - other >= 13 && v.image[other + 8] == 0xe9 &&
                          other + 13 + v.Word(other + 9) == dest)) return 0;
    }
    return dest;
  }
  inline bool Commands(const View &v, Rva table, Rva count, Sites &out)
  {
    if (count <= 0x10b || count > CmvsMessageSig::MaxHandlers || !v.InCode(table) || count * 4 > v.hi - table)
      return false;
    const Rva release = Handler(v, table, count, 0x101), clear = Handler(v, table, count, 0x104);
    const Rva move = Handler(v, table, count, 0x102), rect = Handler(v, table, count, 0x103);
    const Rva font = Handler(v, table, count, 0x105), typed = Handler(v, table, count, 0x10a);
    const Rva write = Handler(v, table, count, 0x10b);
    if (!release || !clear || !move || !rect || !font || !typed || !write) return false;
    // Both lifecycle commands select one of twelve objects from the VM stack.
    if (!At(v, release + 6, "\x48\x63\x91\x98\x41\x01\x00\x48\x8b\x81\x90\x41\x01\x00\x48\x8b\xd9\x48\x63\x4c\x02\xfc\x83\xf9\x0c") ||
        !At(v, clear + 4, "\x48\x63\x91\x98\x41\x01\x00\x48\x8b\x81\x90\x41\x01\x00\x4c\x63\x44\x02\xfc\x41\x83\xf8\x0c"))
      return false;
    // The setters must put x/y, rect, size and pen where the reader expects.
    Rva xy = v.CallAt(move + 0x36), box = v.CallAt(rect + 0x44), size = v.CallAt(font + 0x3b);
    if (!v.InCode(xy) || !v.InCode(box) || !v.InCode(size) ||
        !At(v, xy + 17, "\x89\x51\x08\x41\x8b\xc1\x44\x89\x41\x0c") ||
        !At(v, box + 4, "\x89\x51\x10\x44\x89\x41\x14\x44\x89\x49\x18\x89\x91\x9c\x00\x00\x00\x44\x89\x81\xa0\x00\x00\x00\x89\x41\x1c") ||
        !At(v, size + 4, "\x89\x51\x20")) return false;

    // 0x210a (typed) and 0x210b (at once) share the slot lookup. Only the
    // latter's call, with rdi=slot, rcx=object, rdx=CP932, can be a log row.
    if (std::memcmp(v.image + typed, v.image + write, 0x24) ||
        !At(v, write + 0x1b, "\x48\x63\x7c\x02\xfc\x8b\x54\x02\xf8") ||
        !At(v, write + 0x29, "\x83\xff\x0c\x7d\x28\x48\x8b\x8c\xfb\x20\x10\x00\x00\x48\x85\xc9\x74\x1b\x45\x33\xc0\x48\x8b\xd0\xe8") ||
        std::memcmp(v.image + typed + 0x29, v.image + write + 0x29, 0x19) ||
        !v.InCode(v.CallAt(write + 0x24)) || v.CallAt(typed + 0x24) != v.CallAt(write + 0x24)) return false;
    Rva draw = v.CallAt(write + 0x41), type = v.CallAt(typed + 0x41);
    if (!v.InCode(draw) || !v.InCode(type) || draw == type || draw == release || draw == clear) return false;
    out = {draw, write + 0x46, release, clear};
    return true;
  }

  inline bool Find(const View &v, Sites &out)
  {
    out = {};
    if (!v.image || !v.lo || v.hi > v.size || v.lo >= v.hi || v.hi - v.lo < 38 || v.hi > 0x7fffffff) return false;
    Sites candidate{};
    for (Rva p = v.lo; p <= v.hi - 38; ++p)
    {
      if (v.image[p] != 0x40 || !At(v, p, "\x40\x53\x48\x83\xec\x20\x0f\xb7\xc2\x48\x8b\xd9\x3d") ||
          !At(v, p + 17, "\x77") || !At(v, p + 19, "\x48\x8d\x0d") || p + 26 + v.Word(p + 22) != 0 ||
          !At(v, p + 26, "\x8b\x94\x81") || !At(v, p + 33, "\x48\x03\xd1\xff\xe2")) continue;
      Sites sites{};
      if (Commands(v, v.Word(p + 29), v.Word(p + 13) + 1, sites))
      {
        if (candidate.draw) return false;
        candidate = sites;
      }
    }
    out = candidate;
    return out.draw != 0;
  }
}

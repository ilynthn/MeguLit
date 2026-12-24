// SPDX-License-Identifier: GPL-3.0-or-later
// DDSystem (window class DDWSystem..., bootup.dat beside the program; LunaHook calls it Bootup): the two routines its message goes
// through and the numbers of the screen, found by their shape. All in one pass over the code; one of them missing: nothing is touched.
#pragma once
#include "CodePattern.h"
namespace DDSystemBodySig {
using namespace CodePattern;
struct Hit {
  unsigned draw = 0, blit = 0;                  // a character of the text layout drawn into a picture; a part of a picture copied into a sprite
  unsigned list = 0, width = 0, height = 0;     // where the first sprite on the screen, the screen's size are kept
  const char *why = "";
};
inline Hit Find(const Image &m) {
  Hit h; Fields f, none; unsigned at = 0;
  h.why = "no text draw";
  if (!CodePattern::Find(m, "55 8bec 83ec14 a1???????? 33c5 8945fc 8b01 53 8b5d10 57 8b7d0c 83f807 75?? 56 8b7104 6aff 8b0e 68ff000000 ff35???????? 57 53 ff7508 e8", &none, &h.draw)) return h;
  h.why = "no sprite copy";
  if (!CodePattern::Find(m, "55 8bec 83ec1c a1???????? 33c5 8945fc 53 56 8bf1 57 8b1e 8b7d14 8955e8 85db 74?? 85ff 74?? 8b4d28 8b452c 84c9 75?? 85c0", &none, &h.blit)) return h;
  h.why = "no screen";
  if (!CodePattern::Find(m, "8b3d{list} 85ff 0f84???????? 84c9 74?? ff35{height} 8b1d???????? ff35{width}", &f, &at)) return h;
  // a sprite put into the list by its depth: the same list, the next one at +34
  h.why = "no sprite list";
  if (!CodePattern::Find(m, "a1{list} 8b5618 33c9 85c0 74?? 90 395018 7f?? 8bc8 8b4034", &f, &at)) return h;
  h.list = f.get("list"); h.width = f.get("width"); h.height = f.get("height"); h.why = ""; return h;
}
}

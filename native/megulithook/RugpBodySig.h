// SPDX-License-Identifier: GPL-3.0-or-later
// rUGP (age): the message box's two places that put one character on the picture, found by their shape in the module that holds the box
// (vm60.dll). Both work out the character's place from the same fields and call the picture's own routine:
//   width = picture->draw(x, y, clip, inked, character, style)      thiscall, 18h bytes of arguments; an empty clip draws nothing
// one for a character that is typed, one for the whole page drawn again. Read from one build (rUGP 5.7); any part missing: no hook.
#pragma once
#include "CodePattern.h"
namespace RugpBodySig {
using namespace CodePattern;
struct Hit {
  unsigned typed = 0, again = 0;                       // the call of the draw routine in either
  unsigned typedBox = 0, againBox = 0;                 // which register holds the box there (0 eax .. 7 edi)
  unsigned index = 0, log = 0, hidden = 0;             // in the box: characters laid out so far; it shows the game's log; its flags (2: not on the screen)
  unsigned next = 0, end = 0, stream = 0;              // the text not typed yet: from, up to, its ring buffer
  unsigned top = 0;                                    // where the box begins on the picture (y, 16 bits)
  unsigned rect = 0, invalidate = 0;                   // the part of the box to paint again, and the slot of the routine that does
  unsigned object = 0;                                 // the import that turns a reference (ecx) into its object
  unsigned draw = 0;                                   // the slot of the picture's routine
  unsigned picture = 0;                                // the drawing side starts here in the picture
  const char *why = "no message box";
};
inline unsigned Reg(const Image &m, unsigned modrm) { return *m.at(modrm) & 7; }
// the one place in from..to where the pattern stands; 0: none, or more than one
inline unsigned Only(const Image &m, unsigned from, unsigned to, const char *pattern, Fields *f) {
  unsigned one = 0;
  for (unsigned a = from; a < to && m.has(a, 1); a++) {
    Fields own; if (!At(m.at(a), m.at(m.text) + m.textSize, pattern, &own, a)) continue;
    if (one) return 0;
    one = a; *f = own;
  }
  return one;
}
inline Hit Find(const Image &m) {
  Hit h; Fields f; unsigned at = 0;
  // y = line + offset + box, x = offset + box + pen, draw, pen += width, one character more
  if (!CodePattern::Find(m, "668b??{y} 6603??{dy} 6603???? ?? 668b??{dx} 6603???? 6603??{x} ?? ff???? 6601??{x} 8b??{index}", &f, &at)) return h;
  h.again = at + 38; h.againBox = Reg(m, at + 43); h.index = f.get("index"); h.top = *m.at(at + 17);
  h.why = "no typed character";
  if (!CodePattern::Find(m, "668b??{y} 6603??{dy} 6603???? ff15{object} 8b?? 8b??{shown} ff15{object} 8b??24?? 8d???? ?? 8b??24?? 8b?? ?? 8d??24?? 83???? ?? ?? ?? ?? ff???? 0fbf????", &f, &at)) return h;
  h.typed = at + 0x40; h.typedBox = Reg(m, at + 0x45); h.object = f.get("object"); h.picture = *m.at(at + 0x2c);
  h.draw = *m.at(h.again + 2); if (*m.at(h.typed + 2) != h.draw) return h; // both ask the same routine of the picture
  h.why = "no letter size"; Fields none;
  if (!CodePattern::Find(m, (std::string("ff15") + [&] { char s[9]; const unsigned o = h.object; for (int i = 0; i < 4; i++) sprintf_s(s + i * 2, 3, "%02x", o >> i * 8 & 255); return std::string(s, 8); }() + "668b??60").c_str(), &none, nullptr)) return h;
  // the page drawn again stops at the end of a line, but not when the box shows its log
  h.why = "no log"; unsigned found = 0;
  for (unsigned a = m.text; a + 32 < m.text + m.textSize; a++) {
    Fields g; if (*m.at(a) != 0xe8 || !At(m.at(a), m.at(m.text) + m.textSize, "e8{>draw} 85c0 75?? 8a??{log} 84c0", &g, a)) continue;
    const unsigned to = g.get("draw"); if (to >= h.again || h.again - to > 0x400) continue;
    if (found++ && h.log != g.get("log")) return h;
    h.log = g.get("log");
  }
  if (!found) return h;
  // the typing routine: stops when the text is used up, and draws only while the box is on the screen
  h.why = "no typing"; Fields t; unsigned call = 0;
  for (unsigned a = m.text; a + 5 < m.text + m.textSize; a++) if (*m.at(a) == 0xe8) { const unsigned to = a + 5 + U32(m.at(a + 1)); if (to < h.typed && h.typed - to < 0x400 && to > h.typed - 0x400 && m.code(to) && !(to & 15) && m.at(to)[-1] == 0x90) { Fields g; if (Only(m, a - 0x240, a, "8b??{next} 8b??{end} 8d??{stream} 83??02 3b?? 0f8f", &g)) { t = g; call = a; } } }
  if (!call) return h;
  h.next = t.get("next"); h.end = t.get("end"); h.stream = t.get("stream");
  if (!CodePattern::Find(m, "8b??3c 8b??10 8b??04 23?? 83??02 668b", &none, nullptr)) return h; // the buffer: its bytes at +4, its mask at +10h
  const unsigned flags = Only(m, call - 0x500, call, "ff???? 8b???? a802 0f85???????? 8b??24?? ff", &none); if (!flags) return h;
  h.hidden = *m.at(flags + 5);
  // emptying the page asks for the box to be painted again
  h.why = "no repaint";
  for (unsigned a = h.typed - 0x250; a < h.typed; a++) {
    if (*m.at(a) != 0xe8) continue;
    const unsigned to = a + 5 + U32(m.at(a + 1)); if (!m.code(to) || (to & 15)) continue;
    const unsigned r = Only(m, to, to + 0x90, "8b?? 8d???? ?? 8b?? ff???? ?? c20400", &none); if (!r) continue;
    h.rect = *m.at(r + 4); h.invalidate = *m.at(r + 10); h.why = "";
  }
  return h;
}
}

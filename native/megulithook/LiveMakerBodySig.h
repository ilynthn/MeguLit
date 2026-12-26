// SPDX-License-Identifier: GPL-3.0-or-later
// LiveMaker (a Delphi program, so its classes are found by name): TLiveMes is the message component, TWdChar one character of its page.
// The numbers of the virtual functions differ between builds, so they are read out of the code that uses them. Checked on four games
// of four builds.
#pragma once
#include <cstring>
#include "CodePattern.h"
namespace LiveMakerBodySig {
using namespace CodePattern;
// a class table: it starts 76 bytes after a pointer to itself; the class name (a Pascal string) hangs 44 bytes before it
inline unsigned Class(const Image &m, const char *name) {
  const size_t n = std::strlen(name); unsigned one = 0;
  for (unsigned i = 0; i + 80 <= m.size; i += 4) {
    const unsigned table = m.va + i + 76; if (U32(m.mem + i) != table) continue;
    const unsigned text = U32(m.mem + i + 32);
    if (!m.has(text, (unsigned)n + 1) || *m.at(text) != n || std::memcmp(m.at(text) + 1, name, n)) continue;
    if (one) return 0;
    one = table;
  }
  return one;
}
struct Hit {
  unsigned page = 0, glyph = 0;                                    // the class tables of TLiveMes and TWdChar
  unsigned paint = 0, draw = 0, drawSlot = 0, invalidate = 0;      // TLiveMes paints itself; a character draws itself; TLiveMes asks to be painted
  unsigned pages = 0, at = 0;                                      // in TLiveMes: its list of pages, the number of the one shown
  unsigned opacity = 0, clip = 0;                                  // slot of a character's opacity; where its picture's rectangle is
  unsigned shown = 0, parent = 0;                                  // in every component: visible, the one it stands in
  unsigned decor = 0, ruby = 0, link = 0, linkText = 0;            // in a character: its style, the reading in it; its link, the text in that
  unsigned size = 0, border = 0, shadow = 0;                       // in a style: the letter's height, its outline, its shadow
  unsigned baseSize = 0, baseBorder = 0, baseShadow = 0;           // the same in what all characters share, for a style that says nothing
  unsigned baseEdge = 0;                                           // the outline's colour in what all characters share; 0: not known
  unsigned menu = 0, button = 0;                                   // the class tables of a menu of pictures and of a picture in it; 0: not known
  unsigned kids = 0, width = 0, height = 0;                        // in every component: what stands in it, its size
  unsigned bases = 0, front = 0;                                   // in what owns every component: its two screens, the number of the one shown
  const char *why = "no TLiveMes / TWdChar";
};
enum { Left = 0xdc, Top = 0xe0 };                                  // slots: where a component stands on the canvas (the same in every build seen)
inline unsigned Slot(const Image &m, unsigned table, unsigned slot) { return m.has(table + slot, 4) ? U32(m.at(table + slot)) : 0; }
inline bool Is(const Image &m, unsigned at, const char *pattern, Fields *f) { return m.code(at) && At(m.at(at), m.at(m.text) + m.textSize, pattern, f, at); }
inline unsigned Byte(const Image &m, unsigned at) { return *m.at(at); }
// a character's box: the letter, half of it more for a reading, the outline twice, the shadow. Which registers hold the style and what the
// characters share differs between builds
inline bool Measure(const Image &m, Hit *h) {
  Fields none; unsigned size = 0, border = 0, shadow = 0;
  if (!Find(m, "85?? 74?? 8b???? 89??04 eb?? 33c0 89??04 83??0400 75?? 8b??10 8b40?? 89??04", &none, &size)) return false;
  if (!Find(m, "83????00 7d?? 8b??10 8b80???????? 03c0 01??", &none, &border) || !Find(m, "83????00 7d?? 8b??10 8b80???????? 01??", &none, &shadow)) return false;
  h->size = Byte(m, size + 6); h->baseSize = Byte(m, size + 0x1c); h->border = Byte(m, border + 2); h->shadow = Byte(m, shadow + 2);
  h->baseBorder = U32(m.at(border + 11)); h->baseShadow = U32(m.at(shadow + 11)); return true;
}
// a menu of pictures (TLivePrevMenu) and its buttons. A build without them keeps everything else
inline void Pictures(const Image &m, Hit *h) {
  const unsigned menu = Class(m, "TLivePrevMenu"), button = Class(m, "TLivePrevImages"); Fields none; if (!menu || !button) return;
  const unsigned width = Slot(m, button, 0xbc), height = Slot(m, button, 0xc4), kids = Slot(m, menu, 0x34);
  if (!Is(m, width, "8b40??c3", &none) || !Is(m, height, "8b40??c3", &none) || !Is(m, kids, "8b50?? 85d2 74?? 8b4208 c3", &none)) return;
  for (unsigned s : {(unsigned)Left, (unsigned)Top}) if (!Is(m, Slot(m, button, s), "53 56 57 55 83c4dc 8bd8 8bc3 8b10", &none)) return;
  // the game builds the next scene on a second screen and turns to it: "the other one" is asked for by name
  unsigned other = 0; if (!Find(m, "8b43?? 83f001 8b4483?? 8945fc e9", &none, &other)) return;
  h->front = Byte(m, other + 2); h->bases = Byte(m, other + 9);
  h->width = Byte(m, width + 2); h->height = Byte(m, height + 2); h->kids = Byte(m, kids + 2); h->menu = menu; h->button = button;
}
inline Hit Find(const Image &m) {
  Hit h; h.page = Class(m, "TLiveMes"); h.glyph = Class(m, "TWdChar"); if (!h.page || !h.glyph) return h;
  // the character: its opacity, then its rectangle, then its place (slots 78 and 7c)
  h.why = "no character draw";
  int found = 0;
  for (unsigned s = 0x80; s < 0x200; s += 4) {
    const unsigned f = Slot(m, h.glyph, s); Fields v;
    if (!Is(m, f, "55 8bec 83c4cc 53 56 57 33d2 8955cc 8bf0 33c0 55 68???????? 64ff30 648920 8bc6 8b10 ff92{opacity} 85c0 0f84???????? 8d46?? 50 e8???????? 85c0 0f85???????? 8b46?? 2b46?? 50 8d45e0 50 8bc6 8b10 ff527c", &v)) continue;
    h.draw = f; h.drawSlot = s; h.opacity = v.get("opacity"); h.clip = Byte(m, f + 0x32); found++;
  }
  if (found != 1) return h;
  h.why = "no message paint"; found = 0;
  for (unsigned s = 0x200; s < 0x800; s += 4) {
    const unsigned f = Slot(m, h.page, s); Fields v;
    if (!Is(m, f, "55 8bec 83c4bc 53 56 57 8945fc 8b45fc 8b10 ff5218 84c0 0f84???????? 8b45fc 8b10 ff5238 85c0 0f84???????? 8b45fc 83b8{at}00", &v)) continue;
    Fields all; // the page is told to draw itself through the same slot the character has
    bool draws = false;
    for (unsigned a = f; a < f + 0x180 && m.has(a, 10); a++) { Fields d; if (At(m.at(a), m.at(a) + 10, "8bc3 8b10 ff92{slot}", &d) && d.get("slot") == h.drawSlot) draws = true; }
    if (!draws) continue;
    for (unsigned a = f; a < f + 0x80; a++) { Fields d; if (At(m.at(a), m.at(a) + 9, "8b92{pages} 3b42", &d)) h.pages = d.get("pages"); }
    h.paint = f; h.at = v.get("at"); h.invalidate = Slot(m, h.page, s - 4); found++;
  }
  if (found != 1 || !h.pages) return h;
  h.why = "no component layout"; Fields none;
  const unsigned shown = Slot(m, h.page, 0x18), parent = Slot(m, h.page, 0x20);
  if (!Is(m, shown, "8a40??c3", &none) || !Is(m, parent, "8b40??c3", &none) || !Is(m, h.invalidate, "53 83c4e0 8bd8 8bc3 8b10 ff5218 84c0", &none)) return h;
  h.shown = Byte(m, shown + 2); h.parent = Byte(m, parent + 2);
  h.why = "no character layout";
  const unsigned reading = Slot(m, h.glyph, 0x50), link = Slot(m, h.glyph, 0x88);
  if (!Is(m, reading, "53 56 8bf2 8bd8 8bc6 8b53?? 8b52?? e8", &none)) return h;
  h.decor = Byte(m, reading + 10); h.ruby = Byte(m, reading + 13);
  if (Is(m, link, "53 56 8bf2 8bd8 8bc6 8b53?? 8b52?? e8", &none)) { h.link = Byte(m, link + 10); h.linkText = Byte(m, link + 13); }
  else if (Is(m, link, "53 56 8bf2 8bd8 8bc6 8b53?? e8", &none)) { h.link = Byte(m, link + 10); h.linkText = 0; }
  else return h;
  h.why = "no character size"; if (!Measure(m, &h)) return h;
  // the colour of the outline (slot 38), as the character fills in what its style leaves out. A build without it keeps everything else
  unsigned edge = 0; if (Is(m, Slot(m, h.glyph, 0x38), "8b40?? 8b40?? c3", &none) && Find(m, "8b10 ff5238 40 75?? 8b??04 8b50?? 8b40?? 8b08 ff51", &none, &edge)) h.baseEdge = Byte(m, edge + 13);
  Pictures(m, &h);
  h.why = ""; return h;
}
}

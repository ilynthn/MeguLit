// SPDX-License-Identifier: GPL-3.0-or-later
// CatSystem2: the text plane, the task a message window keeps its text in (docs/engine-catsystem2-embed.md, CS2Plane.h).
// Found by the program's own type names (MSVC RTTI) and by the shape of its message routine, so no addresses per build. Checked on
// four programs from about 2012 to 2023 (selftest/cs2plane.cpp has their bytes).
//   vtable slot 2  the update of every frame:  int (this; a, b)
//   vtable slot 7  the message routine:        int (this; id, message, w, l, x, y), ret 18h
// The routine hands message numbers above 100h to a second jump table that starts at the plane's own first message. That number
// moves from build to build, the order behind it does not:
//   kcTaskStringPlane2:   +0 a new text object, +2 text (l), +3 clear, +5 show all of it at once,
//                         +7 draw it up to a pause (l): a page is given piece by piece with a mark after each, l counts the marks passed.
//                         "show all" stops there too, and a clear puts it back to the first one
//   kcTaskStringPlaneNv:  +0 a new text object, +2 text (l), +3 text of the second kind (l), +4 clear, +6 show all, +13 a new paragraph
// Below 100h are the messages of every task; the one that puts the plane on screen or takes it off is found the same way (Shown).
#pragma once
#include <cstdint>
#include <cstring>
#include <string>
namespace CS2PlaneSig {
struct Class { const char *name; bool wide; int more, clear, show, paragraph, draw; }; // wide: its text is UTF-8; more / paragraph / draw: -1 = none
static const Class Classes[] = {
  {"kcTaskStringPlane2", false, -1, 3, 5, -1, 7}, {"kcTaskStringPlaneNv", false, 3, 4, 6, 13, -1}, {"kcTaskStringPlaneNvUTF8", true, 3, 4, 6, 13, -1}};
enum { Count = 3, Setup = 0, Text = 2, UpdateSlot = 2, MessageSlot = 7 };
struct Image { const unsigned char *at; std::uint32_t va, size; // the loaded program, `at` = the byte at address `va`
  bool has(std::uint32_t p, std::uint32_t n) const { return p >= va && n <= size && p - va <= size - n; }
  const unsigned char *of(std::uint32_t p) const { return at + (p - va); }
  std::uint32_t word(std::uint32_t p) const { std::uint32_t v; memcpy(&v, of(p), 4); return v; } };
struct Hit { std::uint32_t vtable = 0, update = 0, message = 0, first = 0, shown = 0; }; // shown: the number of "on screen or not" (l), 0 = not found

// the vtable of exactly this class: its type descriptor (".?AV<name>@@" 8 bytes in), the locator that names it, the vtable after it
inline std::uint32_t Vtable(const Image &im, const char *name) {
  std::string want = std::string(".?AV") + name + "@@"; std::uint32_t found = 0;
  const size_t n = want.size() + 1;
  for (std::uint32_t i = 8; i + n <= im.size; i += 4) {
    if (im.at[i] != '.' || memcmp(im.at + i, want.c_str(), n)) continue;
    const std::uint32_t type = im.va + i - 8;
    for (std::uint32_t j = 12; j + 8 <= im.size; j += 4) {
      std::uint32_t v; memcpy(&v, im.at + j, 4);
      if (v != type) continue;
      const std::uint32_t locator = im.va + j - 12;
      if (im.word(locator) || im.word(locator + 4)) continue; // signature 0, the class's first vtable
      for (std::uint32_t k = 0; k + 4 * 9 <= im.size; k += 4) {
        memcpy(&v, im.at + k, 4);
        if (v != locator) continue;
        if (found) return 0;
        found = im.va + k + 4;
      }
    }
  }
  return found;
}
// one case of the table, up to its "ret 18h" or its "xor eax, eax; jmp" to the routine's one end (2023)
inline size_t CaseSize(const Image &im, std::uint32_t at) {
  if (!im.has(at, 0x108)) return 0;
  const unsigned char *c = im.of(at);
  for (size_t i = 0; i < 0x100; i++) {
    if (c[i] == 0xc2 && c[i + 1] == 0x18 && !c[i + 2]) return i;
    if (c[i] == 0x33 && c[i + 1] == 0xc0 && c[i + 2] == 0xe9 && !c[i + 5] && !c[i + 6]) return i;
  }
  return 0;
}
// fields of the plane the case sets to a plain value: mov dword [reg + disp32], imm 0 | mov [reg + disp32], reg
inline int Stores(const unsigned char *c, size_t n) {
  int count = 0;
  for (size_t i = 0; i + 6 <= n; i++) {
    if ((c[i + 1] & 0xc0) != 0x80 || (c[i + 1] & 7) == 4) continue;
    std::uint32_t disp; memcpy(&disp, c + i + 2, 4);
    if (disp < 0x300 || disp > 0x800) continue; // behind the text object: the counters of what is drawn
    if (c[i] == 0x89) { count++; i += 5; }
    else if (c[i] == 0xc7 && (c[i + 1] & 0x38) == 0 && i + 10 <= n && !memcmp(c + i + 6, "\0\0\0\0", 4)) { count++; i += 9; }
  }
  return count;
}
inline bool PushesAll(const unsigned char *c, size_t n) { for (size_t i = 0; i + 2 <= n; i++) if (c[i] == 0x6a && c[i + 1] == 0xff) return true; return false; }
// the first number of the second table: "lea r, [r' - first]" (or sub / add), "cmp r, n", "ja", "jmp [r * 4 + table]"
inline std::uint32_t First(const Image &im, std::uint32_t routine, const Class &k) {
  std::uint32_t found = 0;
  if (!im.has(routine, 0x200)) return 0;
  const unsigned char *c = im.of(routine);
  for (int j = 0x20; j < 0x180; j++) {
    if (c[j] != 0xff || c[j + 1] != 0x24 || (c[j + 2] & 0xc7) != 0x85) continue;
    const int r = (c[j + 2] >> 3) & 7, ja = c[j - 6] == 0x0f && c[j - 5] == 0x87 ? j - 6 : c[j - 2] == 0x77 ? j - 2 : 0;
    if (!ja || c[ja - 3] != 0x83 || c[ja - 2] != (0xf8 | r) || c[ja - 1] < 0x10 || c[ja - 1] > 0x20) continue;
    std::uint32_t first = 0, table; memcpy(&table, c + j + 3, 4);
    for (int q = ja - 8; q > ja - 24 && q > 0 && !first; q--) {
      std::uint32_t v; memcpy(&v, c + q + 2, 4);
      if (c[q] == 0x8d && (c[q + 1] & 0xc0) == 0x80 && ((c[q + 1] >> 3) & 7) == r && (c[q + 1] & 7) != 4) first = 0u - v;
      else if (c[q] == 0x81 && c[q + 1] == (0xe8 | r)) first = v;
      else if (c[q] == 0x81 && c[q + 1] == (0xc0 | r)) first = 0u - v;
      else if (!r && (c[q] == 0x2d || c[q] == 0x05)) { memcpy(&v, c + q + 1, 4); first = c[q] == 0x2d ? v : 0u - v; }
      if (first < 0x101 || first > 0xfff) first = 0;
    }
    if (!first || !im.has(table, 4 * 0x10)) continue;
    const std::uint32_t text = im.word(table + 4 * Text), clear = im.word(table + 4 * k.clear), show = im.word(table + 4 * k.show);
    const size_t nText = CaseSize(im, text), nClear = CaseSize(im, clear), nShow = CaseSize(im, show);
    if (!nText || nText > 0x60 || !nClear || !nShow) continue;
    // a clear forgets three counters, the text's case one, and "show all" asks for -1 characters
    if (Stores(im.of(clear), nClear) != 3 || Stores(im.of(text), nText) != 1 || !PushesAll(im.of(show), nShow)) continue;
    if (k.draw >= 0) { // it keeps the pause in one counter
      const std::uint32_t draw = im.word(table + 4 * k.draw); const size_t n = CaseSize(im, draw);
      if (!n || n > 0x60 || Stores(im.of(draw), n) != 1) continue;
    }
    if (found) return 0;
    found = first;
  }
  return found;
}
// "disp": the plane goes on screen or off it (l). A message of every task, so it is below 100h, and its number moves too (2Ch, 2Dh, 2Fh).
// The first table of the routine sends exactly one number to a case that begins with "is there a text object":
//   lea r, [r' - lo] | cmp r, n | ja | movzx r, byte [r + index] | jmp [r * 4 + table];  the case: cmp dword [self + disp32], 0 | je
inline std::uint32_t Shown(const Image &im, std::uint32_t routine) {
  if (!im.has(routine, 0x100)) return 0;
  const unsigned char *c = im.of(routine);
  for (int j = 0; j < 0xc0; j++) {
    if (c[j] != 0x8d || (c[j + 1] & 0xc0) != 0x40 || c[j + 3] != 0x83 || (c[j + 4] & 0xf8) != 0xf8 || c[j + 6] != 0x0f || c[j + 7] != 0x87) continue;
    if (c[j + 12] != 0x0f || c[j + 13] != 0xb6 || (c[j + 14] & 0xc0) != 0x80 || c[j + 19] != 0xff || c[j + 20] != 0x24 || (c[j + 21] & 0xc7) != 0x85) continue;
    const int lo = -(signed char)c[j + 2], n = c[j + 5]; std::uint32_t index, table, found = 0; memcpy(&index, c + j + 15, 4); memcpy(&table, c + j + 22, 4);
    if (lo < 0 || n > 0x7f || !im.has(index, n + 1)) return 0;
    for (int i = 0; i <= n; i++) {
      const std::uint32_t slot = table + 4 * *im.of(index + i);
      if (!im.has(slot, 4)) return 0;
      const std::uint32_t at = im.word(slot);
      if (!im.has(at, 9)) continue;
      const unsigned char *b = im.of(at); std::uint32_t field; memcpy(&field, b + 2, 4);
      if (b[0] != 0x83 || (b[1] & 0xf8) != 0xb8 || field < 0x300 || field > 0x800 || b[6] || b[7] != 0x0f || b[8] != 0x84) continue;
      if (found) return 0;
      found = lo + i;
    }
    return found;
  }
  return 0;
}
inline bool Find(const Image &im, const Class &k, Hit *hit) {
  Hit h; h.vtable = Vtable(im, k.name);
  if (!h.vtable || !im.has(h.vtable, 4 * (MessageSlot + 1))) return false;
  h.update = im.word(h.vtable + 4 * UpdateSlot); h.message = im.word(h.vtable + 4 * MessageSlot);
  if (!im.has(h.update, 0x20)) return false;
  h.first = First(im, h.message, k);
  if (!h.first) return false;
  h.shown = Shown(im, h.message);
  *hit = h;
  return true;
}
}

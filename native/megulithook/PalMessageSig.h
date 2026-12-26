// SPDX-License-Identifier: GPL-3.0-or-later
// Softpal ADV (the game's own program), x86: which call of the host text routine draws the speaker's name and which the line.
// SCRIPT.SRC calls engine functions by (category, index); a message is category 2, index 2 (or 0x0f-0x14), with the text and
// the name as arguments. The interpreter looks a category up in one directory of function tables. The handler of (2, 2)
// hands the name to one function and the text to the next, and each calls the host text routine (the one the Pal hook sits
// on: the text is arg2, in the later generation edx) once: the first function the handler calls that reaches the text routine is the name's, the second
// is the line's.
// Pure matcher on the mapped image (index = RVA), mirrored by tools/engine-sigs/softpal-message.cjs. No fixed image address.
#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>
namespace PalMessageSig {
enum { Category = 2, Index = 2 };
struct Map { bool ok; std::uint32_t dir, table, handler, nameFn, lineFn, name, line; };
struct View {
 const unsigned char *image; std::size_t size; std::uint32_t base, lo, hi;
 std::uint32_t Word(std::uint32_t p) const { std::uint32_t v; std::memcpy(&v, image + p, 4); return v; }
 bool InCode(std::uint32_t rva) const { return rva >= lo && rva < hi; }
 // a function starts on a 16-byte boundary after int3 padding, or right after `pop ebp; ret`. A single 0xcc there may be the end of an
 // instruction's operand: it is padding when what stands before it leaves the function (ret, ret n, jmp, a call that does not return)
 bool Padding(std::uint32_t a) const {
  auto b = [&](std::uint32_t n) { return a >= lo + n ? (int)image[a - n] : -1; };
  return b(1) == 0xcc && (b(2) == 0xcc || b(2) == 0xc3 || b(4) == 0xc2 || b(3) == 0xeb || b(6) == 0xe9 || b(6) == 0xe8 || (b(3) == 0xff && (b(2) & 0xf8) == 0xe0));
 }
 bool IsStart(std::uint32_t a) const { return a % 16 == 0 && a >= lo + 2 && a < hi && (Padding(a) || (image[a - 2] == 0x5d && image[a - 1] == 0xc3)); }
 std::uint32_t End(std::uint32_t f) const { std::uint32_t a = f + 16; for (int n = 0; a < hi && n < 0x100; a += 16, n++) if (IsStart(a)) return a; return hi < f + 0x1000 ? hi : f + 0x1000; }
 std::uint32_t CallAt(std::uint32_t p) const { return p + 5 <= hi && image[p] == 0xe8 ? p + 5 + Word(p + 1) : 0; }
};
// mov r,[r*4+directory] ... mov eax,[r+r*4]; call eax   (the later generation: ... pop ebp; jmp eax)
inline bool Directory(const View &v, std::uint32_t *dir) {
 int found = 0;
 for (std::uint32_t p = v.lo; p + 0x30 <= v.hi; p++) {
  if (v.image[p] != 0x8b || (v.image[p + 1] & 0xc7) != 0x04 || (v.image[p + 2] & 0xc7) != 0x85) continue;
  std::uint32_t d = v.Word(p + 3) - v.base; if (!(d > 0 && (std::uint64_t)d + (Category + 1) * 4 <= v.size)) continue;
  bool call = false; for (std::uint32_t q = p + 7; q < p + 0x2c && !call; q++) call = v.image[q] == 0x8b && v.image[q + 1] == 0x04 && ((v.image[q + 3] == 0xff && v.image[q + 4] == 0xd0) || (v.image[q + 3] == 0x5d && v.image[q + 4] == 0xff && v.image[q + 5] == 0xe0));
  if (call) { *dir = d; found++; }
 }
 return found == 1;
}
inline bool Build(const unsigned char *image, std::size_t size, std::uint32_t base, std::uint32_t lo, std::uint32_t hi, std::uint32_t text, Map *out) {
 std::memset(out, 0, sizeof *out);
 if (!image || hi > size || lo + 64 > hi) return false;
 View v{image, size, base, lo, hi};
 if (!Directory(v, &out->dir)) return false;
 out->table = v.Word(out->dir + Category * 4) - base;
 if (!(out->table > 0 && (std::uint64_t)out->table + (Index + 1) * 4 <= size)) return false;
 out->handler = v.Word(out->table + Index * 4) - base;
 if (!v.InCode(out->handler) || !v.IsStart(out->handler)) return false;
 // the functions the handler calls, in order, that call the text routine themselves
 std::uint32_t fn[8], site[8]; int sites[8], drawers = 0;
 for (std::uint32_t p = out->handler, e = v.End(out->handler); p + 5 <= e; p++) {
  std::uint32_t f = v.CallAt(p); if (!f || !v.InCode(f) || !v.IsStart(f)) continue;
  bool seen = false; for (int i = 0; i < drawers; i++) seen |= fn[i] == f; if (seen) continue;
  int n = 0; std::uint32_t at = 0;
  for (std::uint32_t q = f, fe = v.End(f); q + 5 <= fe; q++) if (v.CallAt(q) == text) { at = q; n++; }
  if (n && drawers < 8) { fn[drawers] = f; site[drawers] = at; sites[drawers] = n; drawers++; }
 }
 if (drawers < 2 || sites[0] != 1 || sites[1] != 1) return false;
 out->nameFn = fn[0]; out->lineFn = fn[1]; out->name = site[0] + 5; out->line = site[1] + 5;
 return out->ok = true;
}
// The size of the game's page, read by GetMinWindowSize of Pal.dll out of one object: a quarter of it is the smallest window, and the later
// generation adds the window's frame to that. -> where the object's address stands and the two fields in it.
// mov ecx,[object] ... mov eax,[ecx+width]; ... shr eax,2 ... mov eax,[ecx+height]; ... shr eax,2
struct PageSize { std::uint32_t object, width, height; };
inline bool FindPageSize(const unsigned char *code, std::size_t n, PageSize *out) {
 auto word = [&](std::size_t at) { std::uint32_t v; std::memcpy(&v, code + at, 4); return v; };
 for (std::size_t i = 0; i + 6 <= n; i++) {
  if (code[i] != 0x8b || (code[i + 1] & 0xc7) != 0x05) continue; // mov r32,[absolute]
  const int object = code[i + 1] >> 3 & 7; std::uint32_t field[2]; int found = 0;
  for (std::size_t p = i + 6; p + 6 <= n && found < 2; p++) {
   if (code[p] != 0x8b || (code[p + 1] & 0xc0) != 0x80 || (code[p + 1] & 7) != object || object == 4) continue; // mov r32,[object+disp32]
   const int into = code[p + 1] >> 3 & 7;
   for (std::size_t q = p + 6; q + 3 <= n && q < p + 14; q++) if (code[q] == 0xc1 && code[q + 1] == (0xe8 | into) && code[q + 2] == 2) { field[found++] = word(p + 2); p = q + 2; break; }
  }
  if (found == 2 && field[1] == field[0] + 4) { *out = {word(i + 2), field[0], field[1]}; return true; }
 }
 return false;
}
// What the engine draws for a name MeguLit hides: every character becomes a blank of the same width (CP932, same length).
// A name that carries the engine's markup (<...>, %X, \n) is left alone.
inline bool Blank(const char *text, char *out, std::size_t room) {
 std::size_t n = std::strlen(text); if (!n || n + 1 > room) return false;
 bool any = false;
 for (std::size_t i = 0; i < n;) {
  unsigned char c = (unsigned char)text[i];
  if (c == '<' || c == '>' || c == '%' || c == '\\' || c < 0x20) return false;
  if ((c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc)) { if (i + 1 >= n) return false; any |= c != 0x81 || (unsigned char)text[i + 1] != 0x40; out[i] = (char)0x81; out[i + 1] = (char)0x40; i += 2; }
  else { any |= c != ' '; out[i] = ' '; i++; }
 }
 out[n] = 0; return any;
}
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro (cdecl string draw, MajiroDrawSig.h), x86: where the script's message reaches the screen.
// The interpreter reads 16-bit opcodes: 0x840 text appends a fragment to the message buffer, 0x841 proc records the whole
// message in the backlog and then draws it one character at a time (speaker, bracket, line), 0x842 ctrl is page / wait /
// line break. The opcodes from 0x836 on go through one jump table; the entry of 0x841 is `push 2; call proc`, and inside
// proc the call of the string draw that follows the check for the opening bracket (push 0x8175) puts the message's
// characters on the page. Text the scripts draw themselves reaches the string draw from elsewhere and is not this call.
// Pure matcher on the mapped image (index = RVA), mirrored by tools/engine-sigs/majiro-message.cjs. No fixed image address.
#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>
namespace MajiroMessageSig {
enum { First = 0x836, TextOp = 0x840, ProcOp = 0x841, Reach = 0x2000 };
struct Map { bool ok; std::uint32_t table, proc, text, site, ret, slot; };
inline std::uint32_t Word(const unsigned char *image, std::uint32_t p) { std::uint32_t v; std::memcpy(&v, image + p, 4); return v; }
inline bool Build(const unsigned char *image, std::size_t size, std::uint32_t base, std::uint32_t lo, std::uint32_t hi, std::uint32_t draw, Map *out) {
 std::memset(out, 0, sizeof *out);
 if (!image || hi > size || lo + 64 > hi) return false;
 auto inCode = [&](std::uint32_t rva) { return rva >= lo && rva < hi; };
 auto callAt = [&](std::uint32_t p) -> std::uint32_t { return p + 5 <= hi && image[p] == 0xe8 ? p + 5 + Word(image, p + 1) : 0; };
 // lea r,[eax-0x836]; cmp r,N; ja ...; jmp [r*4+table]
 int tables = 0;
 for (std::uint32_t p = lo; p + 22 <= hi; p++) {
  if (image[p] != 0x8d || (image[p + 1] & 0xc7) != 0x80 || Word(image, p + 2) != (std::uint32_t)(0 - First)) continue;
  unsigned r = (image[p + 1] >> 3) & 7;
  if (image[p + 6] != 0x83 || image[p + 7] != (0xf8 | r) || image[p + 8] < ProcOp - First || image[p + 9] != 0x0f || image[p + 10] != 0x87) continue;
  if (image[p + 15] != 0xff || image[p + 16] != 0x24 || image[p + 17] != (0x85 | r << 3)) continue;
  std::uint32_t table = Word(image, p + 18) - base;
  if (table > 0 && (std::uint64_t)table + ((std::uint64_t)image[p + 8] + 1) * 4 <= size) { out->table = table; tables++; }
 }
 if (tables != 1) return false;
 std::uint32_t procCase = Word(image, out->table + (ProcOp - First) * 4) - base, textCase = Word(image, out->table + (TextOp - First) * 4) - base;
 if (!inCode(procCase) || !inCode(textCase) || image[procCase] != 0x6a || image[procCase + 1] != 2) return false;
 out->proc = callAt(procCase + 2); out->text = callAt(textCase);
 if (!inCode(out->proc) || !inCode(out->text)) return false;
 const unsigned char bracket[] = {0x68, 0x75, 0x81, 0x00, 0x00};
 int sites = 0;
 std::uint32_t end = hi < out->proc + Reach ? hi : out->proc + Reach;
 for (std::uint32_t p = out->proc; p + 5 <= end; p++) {
  if (callAt(p) != draw) continue;
  std::uint32_t from = p - out->proc > 0x80 ? p - 0x80 : out->proc; bool checked = false;
  for (std::uint32_t q = from; q + sizeof bracket <= p && !checked; q++) checked = !std::memcmp(image + q, bracket, sizeof bracket);
  if (checked) { out->site = p; sites++; }
 }
 if (sites != 1) return false;
 out->ret = out->site + 5;
 // the message slot: proc's first `mov esi,[abs]` in its head, which the text opcode's handler reads too
 std::uint32_t slot = 0; bool shared = false;
 for (std::uint32_t p = out->proc; p + 6 <= out->proc + 0x20 && !slot; p++) if (image[p] == 0x8b && image[p + 1] == 0x35) slot = Word(image, p + 2);
 for (std::uint32_t p = out->text; slot && p + 6 <= out->text + 0x80 && p + 6 <= hi && !shared; p++) shared = image[p] == 0x8b && image[p + 1] == 0x35 && Word(image, p + 2) == slot;
 if (!slot || !shared || slot - base >= size) return false;
 out->slot = slot - base;
 return out->ok = true;
}
/* The later builds (another compiler, no opcode table of the old shape: Closed GAME, 2015). The hooked function with the TextOutA calls only
   fills the mask of a string there; its one caller is the string draw with the arguments and the font object of the old engine. proc is the
   only function that looks for the opening bracket and calls that draw; it begins with the message slot, and it sends the script's
   「console cleared」 event by its hash, which names the event sender. */
struct Later { bool ok; std::uint32_t draw, proc, slot, ret, events; };
inline bool BuildLater(const unsigned char *image, std::size_t size, std::uint32_t base, std::uint32_t lo, std::uint32_t hi, std::uint32_t mask, Later *out) {
 std::memset(out, 0, sizeof *out);
 if (!image || hi > size || lo + 64 > hi) return false;
 auto target = [&](std::uint32_t p) -> std::uint32_t { return image[p] == 0xe8 ? p + 5 + Word(image, p + 1) : 0; };
 auto start = [&](std::uint32_t p) -> std::uint32_t {
  for (std::uint32_t q = p; q > lo && p - q < Reach; q--) if (image[q] == 0x55 && image[q + 1] == 0x8b && image[q + 2] == 0xec && (image[q - 1] == 0xcc || image[q - 1] == 0xc3 || image[q - 1] == 0x90)) return q;
  return 0; };
 for (std::uint32_t p = lo; p + 5 <= hi; p++) if (target(p) == mask) { const std::uint32_t f = start(p); if (!f || (out->draw && out->draw != f)) return false; out->draw = f; }
 if (!out->draw) return false;
 const unsigned char bracket[] = {0x68, 0x75, 0x81, 0x00, 0x00}, cleared[] = {0x68, 0x0b, 0x8a, 0xb3, 0x93};
 for (std::uint32_t p = lo; p + 5 <= hi; p++) {
  if (target(p) != out->draw) continue;
  const std::uint32_t f = start(p); if (!f) return false;
  bool looks = false; std::uint32_t events = 0;
  for (std::uint32_t q = f; q + 10 <= p; q++) {
   looks |= !std::memcmp(image + q, bracket, sizeof bracket);
   if (!std::memcmp(image + q, cleared, sizeof cleared)) events = target(q + 5);
  }
  if (!looks) continue;
  if (out->proc) return false;
  out->proc = f; out->ret = p + 5; out->events = events;
  for (std::uint32_t q = f; q < f + 0x40 && !out->slot; q++) if (image[q] == 0x8b && image[q + 1] == 0x0d && image[q + 6] == 0x85 && image[q + 7] == 0xc9) out->slot = Word(image, q + 2) - base;
 }
 return out->ok = out->proc && out->events >= lo && out->events < hi && out->slot && out->slot < size;
}
/* The string draw places every character by the width its font gives it, not by the font's size (Closed GAME: 30 high, 32 wide). The engine's
   function of (font, string, widths wanted, size), old build or later: the one function called with four arguments that goes to GetTextExtentPoint32A. */
inline std::uint32_t ImportSlot(const unsigned char *image, std::size_t size, const char *name) {
 const std::uint32_t pe = size > 0x40 ? Word(image, 0x3c) : 0; if (!pe || pe + 0x88 > size || std::memcmp(image + pe, "PE\0\0", 4)) return 0;
 for (std::uint32_t d = Word(image, pe + 0x80); d && d + 20 <= size && Word(image, d + 16); d += 20) {
  const std::uint32_t names = Word(image, d), slots = Word(image, d + 16);
  for (std::uint32_t i = 0; names && names + i + 4 <= size; i += 4) {
   const std::uint32_t at = Word(image, names + i); if (!at) break;
   if (!(at & 0x80000000) && at + 2 + std::strlen(name) < size && !std::strcmp((const char *)image + at + 2, name)) return slots + i;
  }
 }
 return 0;
}
inline std::uint32_t Measure(const unsigned char *image, std::size_t size, std::uint32_t base, std::uint32_t lo, std::uint32_t hi) {
 const std::uint32_t slot = ImportSlot(image, size, "GetTextExtentPoint32A"); std::uint32_t one = 0; if (!slot || hi > size) return 0;
 for (std::uint32_t p = lo; p + 8 <= hi; p++) {
  if (image[p] != 0xe8 || std::memcmp(image + p + 5, "\x83\xc4\x10", 3)) continue;
  const std::uint32_t f = p + 5 + Word(image, p + 1); if (f < lo || f + 6 > hi) continue;
  bool asks = false; for (std::uint32_t q = f; q < f + 0x200 && q + 6 <= hi && !(image[q] == 0xcc && image[q + 1] == 0xcc); q++) asks |= image[q] == 0xff && image[q + 1] == 0x15 && Word(image, q + 2) == base + slot;
  if (asks) { if (one && one != f) return 0; one = f; }
 }
 return one;
}
// What the engine draws for a piece MeguLit hides: every character becomes a blank of the same width (CP932, same length).
inline bool Blank(const char *piece, char *out, std::size_t room) {
 std::size_t n = std::strlen(piece); if (!n || n + 1 > room) return false;
 bool any = false;
 for (std::size_t i = 0; i < n;) {
  unsigned char c = (unsigned char)piece[i];
  if ((c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc)) { if (i + 1 >= n) return false; any |= c != 0x81 || (unsigned char)piece[i + 1] != 0x40; out[i] = (char)0x81; out[i + 1] = (char)0x40; i += 2; }
  else if (c < 0x20) { out[i] = (char)c; i++; }
  else { any |= c != ' '; out[i] = ' '; i++; }
 }
 out[n] = 0; return any;
}
}

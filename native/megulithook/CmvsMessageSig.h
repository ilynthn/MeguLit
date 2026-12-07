// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS (Purple software), x86: which script command hands a text to the engine's two text functions.
// The script VM calls its system commands through one jump table (command number - 0x2000):
//   0x2152  the line of a message window, typed out
//   0x2154  a row drawn at once into a message window: the speaker's name
//   0x210a / 0x210b  a row on a script text object (choice labels, system pages)
// A call of a text function gets the role of the commands whose handler reaches it, directly or through one wrapper.
// Pure matcher on the mapped image (index = RVA), mirrored by tools/engine-sigs/cmvs-message.cjs. No fixed image address.
#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>
namespace CmvsMessageSig {
enum Role : unsigned char { None = 0, Body = 1, Name = 2, Object = 3, Other = 4 };
enum { BodyCommand = 0x2152, NameCommand = 0x2154, ObjectTyped = 0x210a, ObjectAtOnce = 0x210b, MaxSites = 16, MaxHandlers = 2048 };
struct Site { std::uint32_t ret; unsigned char draw, role; signed char index; };
struct Map { bool ok; std::uint32_t table, count; int sites; Site site[MaxSites]; };
struct View {
 const unsigned char *image; std::size_t size; std::uint32_t base, lo, hi;
 std::uint32_t Word(std::uint32_t p) const { std::uint32_t v; std::memcpy(&v, image + p, 4); return v; }
 bool InCode(std::uint32_t rva) const { return rva >= lo && rva < hi; }
 // a function starts on a 16-byte boundary after padding or a return
 bool IsStart(std::uint32_t a) const { return a % 16 == 0 && a >= lo + 3 && a < hi && (image[a - 1] == 0xcc || image[a - 1] == 0xc3 || (image[a - 3] == 0xc2 && image[a - 1] == 0)); }
 std::uint32_t Enclosing(std::uint32_t x) const { std::uint32_t a = x - x % 16; for (int n = 0; a >= lo && n < 0x200; a -= 16, n++) { if (IsStart(a)) return a; if (a < 16) break; } return 0; }
 std::uint32_t End(std::uint32_t f) const { std::uint32_t a = f + 16; for (int n = 0; a < hi && n < 0x200; a += 16, n++) if (IsStart(a)) return a; return hi < f + 0x2000 ? hi : f + 0x2000; }
 std::uint32_t CallAt(std::uint32_t p) const { return p + 5 <= hi && image[p] == 0xe8 ? p + 5 + Word(p + 1) : 0; }
 bool Calls(std::uint32_t f, std::uint32_t target) const { for (std::uint32_t p = f, e = End(f); p + 5 <= e; p++) if (CallAt(p) == target) return true; return false; }
};
// movzx eax,word[ebp+8] ... cmp eax,N; ja ...; jmp [eax*4+table]
inline bool Dispatcher(const View &v, std::uint32_t *table, std::uint32_t *count) {
 int found = 0;
 for (std::uint32_t p = v.lo; p + 24 <= v.hi; p++) {
  if (v.image[p] != 0x0f || v.image[p + 1] != 0xb7 || v.image[p + 2] != 0x45 || v.image[p + 3] != 0x08) continue;
  for (std::uint32_t q = p + 4; q < p + 10; q++) {
   if (v.image[q] != 0x3d) continue;
   std::uint32_t last = v.Word(q + 1); if (last < 0x15c || last > 0x7ff) continue;
   std::uint32_t ja = v.image[q + 5] == 0x77 ? q + 7 : v.image[q + 5] == 0x0f && v.image[q + 6] == 0x87 ? q + 11 : 0;
   if (!ja || v.image[ja] != 0xff || v.image[ja + 1] != 0x24 || v.image[ja + 2] != 0x85) continue;
   std::uint32_t t = v.Word(ja + 3) - v.base;
   if (t > 0 && (std::uint64_t)t + ((std::uint64_t)last + 1) * 4 <= v.size) { *table = t; *count = last + 1; found++; }
  }
 }
 return found == 1;
}
// mov ecx,[base+index*4+disp32]; test ecx,ecx; je ...; push ...; call: the register that holds the object's index at the call
inline int IndexRegister(const View &v, std::uint32_t call) {
 for (std::uint32_t p = call - 7; p + 24 >= call && p >= v.lo; p--) {
  if (v.image[p] != 0x8b || v.image[p + 1] != 0x8c || (v.image[p + 2] >> 6) != 2) continue;
  int index = (v.image[p + 2] >> 3) & 7; if (index == 4) continue;
  std::uint32_t q = p + 7; bool plain = true;
  while (q < call && plain) { unsigned char b = v.image[q]; if (b == 0x85 && v.image[q + 1] == 0xc9) q += 2; else if (b == 0x74 || b == 0x6a) q += 2; else if (b >= 0x50 && b <= 0x57) q += 1; else plain = false; }
  if (plain && q == call) return index;
 }
 return -1;
}
inline bool Build(const unsigned char *image, std::size_t size, std::uint32_t base, std::uint32_t lo, std::uint32_t hi, std::uint32_t typed, std::uint32_t immediate, Map *out) {
 std::memset(out, 0, sizeof *out);
 if (!image || hi > size || lo + 64 > hi) return false;
 View v{image, size, base, lo, hi};
 if (!Dispatcher(v, &out->table, &out->count)) return false;
 // the table entry of a command is a stub: call handler; ...; ret 4
 static std::uint32_t handler[MaxHandlers];
 static bool reach[MaxHandlers];
 std::uint32_t count = out->count < MaxHandlers ? out->count : MaxHandlers;
 for (std::uint32_t i = 0; i < count; i++) {
  std::uint32_t stub = v.Word(out->table + i * 4) - base, h = v.InCode(stub) ? v.CallAt(stub) : 0;
  handler[i] = h && v.InCode(h) ? h : 0;
 }
 const std::uint32_t target[2] = {typed, immediate};
 for (int draw = 0; draw < 2; draw++)
  for (std::uint32_t p = lo; p + 5 <= hi; p++) {
   if (v.CallAt(p) != target[draw]) continue;
   std::uint32_t f = v.Enclosing(p);
   bool body = false, name = false, object = false, other = false;
   for (std::uint32_t i = 0; i < count; i++) {
    std::uint32_t h = handler[i]; if (!h) continue;
    // one handler may serve several commands: its reach is worked out once
    std::uint32_t first = i; for (std::uint32_t j = 0; j < i; j++) if (handler[j] == h) { first = j; break; }
    if (first == i) reach[i] = h == f || (f && v.Calls(h, f)); else reach[i] = reach[first];
    if (!reach[i]) continue;
    std::uint32_t command = 0x2000 + i;
    if (command == BodyCommand) body = true; else if (command == NameCommand) name = true; else if (command == ObjectTyped || command == ObjectAtOnce) object = true; else other = true;
   }
   unsigned char role = body ? Body : name && !object && !other ? Name : object && !name && !other ? Object : name || object || other ? Other : None;
   if (out->sites < MaxSites) out->site[out->sites] = Site{p + 5, (unsigned char)draw, role, (signed char)(role == Object ? IndexRegister(v, p) : -1)};
   out->sites++;
  }
 if (out->sites > MaxSites) return false;
 bool hasBody = false, hasName = false;
 for (int i = 0; i < out->sites; i++) { hasBody |= out->site[i].role == Body && out->site[i].draw == 0; hasName |= out->site[i].role == Name && out->site[i].draw == 1; }
 return out->ok = hasBody && hasName;
}
inline const Site *Find(const Map &m, std::uint32_t ret) { for (int i = 0; i < m.sites && i < MaxSites; i++) if (m.site[i].ret == ret) return &m.site[i]; return nullptr; }
// What the engine draws for a row MeguLit takes over: every visible character becomes a blank of the same width, the engine's
// own codes stay (\n \c ... two bytes, \wc \ws three; {base/reading} keeps its braces). CP932 in, CP932 out, same byte length.
inline bool Blank(const char *text, char *out, std::size_t room) {
 std::size_t n = std::strlen(text); if (!n || n + 1 > room) return false;
 bool any = false; int braces = 0;
 for (std::size_t i = 0; i < n;) {
  unsigned char c = (unsigned char)text[i];
  if (c == '\\' && i + 1 < n) { std::size_t k = text[i + 1] == 'w' && i + 2 < n ? 3 : 2; std::memcpy(out + i, text + i, k); i += k; continue; }
  if (c == '{') braces++; else if (c == '}' && braces) braces--;
  if (c == '{' || c == '}' || (c == '/' && braces) || c < 0x20) { out[i] = (char)c; i++; continue; }
  if ((c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc)) { if (i + 1 >= n) return false; any |= c != 0x81 || (unsigned char)text[i + 1] != 0x40; out[i] = (char)0x81; out[i + 1] = (char)0x40; i += 2; continue; }
  if (c != ' ') any = true;
  out[i] = ' '; i++;
 }
 out[n] = 0; return any;
}
}

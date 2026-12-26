// SPDX-License-Identifier: GPL-3.0-or-later
// Finding an engine's code by its shape: a pattern is bytes in hex, ?? for any byte, {name} for four bytes that are read out as a
// field and {>name} for the four bytes of a call or jump, read as the address it goes to. A name met twice must say the same.
#pragma once
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
namespace CodePattern {
struct Field { std::string name; unsigned value; };
struct Fields {
  std::vector<Field> all;
  bool set(const std::string &name, unsigned value) { for (const Field &f : all) if (f.name == name) return f.value == value; all.push_back({name, value}); return true; }
  unsigned get(const char *name) const { for (const Field &f : all) if (f.name == name) return f.value; return 0; }
};
inline unsigned U32(const unsigned char *p) { unsigned v; std::memcpy(&v, p, 4); return v; }
// -> the pattern stands at p (address va); its fields go into f (which then only counts when the call says true)
inline bool At(const unsigned char *p, const unsigned char *end, const char *s, Fields *f, unsigned va = 0) {
  const unsigned char *const from = p;
  for (; *s;) {
    if (*s == ' ') { s++; continue; }
    if (*s == '{') { const char *e = std::strchr(s, '}'); const bool call = s[1] == '>'; if (p + 4 > end || !f->set(std::string(s + (call ? 2 : 1), e), U32(p) + (call ? va + (unsigned)(p - from) + 4 : 0))) return false; p += 4; s = e + 1; continue; }
    if (p >= end) return false;
    if (*s != '?' && *p != (unsigned char)std::strtoul(std::string(s, 2).c_str(), nullptr, 16)) return false;
    p++; s += 2;
  }
  return true;
}
// a loaded program: mem is its first byte, va where the program believes it is
struct Image {
  const unsigned char *mem; unsigned va, size, text, textSize;
  const unsigned char *at(unsigned a) const { return mem + (a - va); }
  bool has(unsigned a, unsigned n) const { return a >= va && a - va < size && size - (a - va) >= n; }
  bool code(unsigned a) const { return a >= text && a - text < textSize; }
};
inline bool Find(const Image &m, const char *pattern, Fields *f, unsigned *where) {
  const unsigned char *b = m.at(m.text), *e = b + m.textSize; const unsigned char first = (unsigned char)std::strtoul(std::string(pattern, 2).c_str(), nullptr, 16);
  int n = 0;
  for (const unsigned char *p = b; p < e && (p = (const unsigned char *)std::memchr(p, first, e - p)); p++) {
    Fields own; if (!At(p, e, pattern, &own, m.text + (unsigned)(p - b))) continue;
    for (const Field &x : own.all) if (!f->set(x.name, x.value)) return false;
    n++; if (where) *where = m.text + (unsigned)(p - b);
  }
  return where ? n == 1 : n > 0;
}
inline std::vector<unsigned> Words(const Image &m, unsigned v) { std::vector<unsigned> out; for (unsigned i = 0; i + 4 <= m.size; i += 4) if (U32(m.mem + i) == v) out.push_back(m.va + i); return out; }
inline unsigned String(const Image &m, const char *s) {
  const size_t n = std::strlen(s) + 1; const unsigned char *b = m.mem, *e = b + m.size - n;
  for (const unsigned char *p = b + 1; p < e && (p = (const unsigned char *)std::memchr(p, s[0], e - p)); p++) if (!std::memcmp(p, s, n) && !p[-1]) return m.va + (unsigned)(p - b);
  return 0;
}
struct Call { unsigned at, to; };
inline std::vector<Call> Calls(const Image &m) {
  std::vector<Call> out; const unsigned char *b = m.at(m.text);
  for (unsigned i = 0; i + 5 <= m.textSize; i++) if (b[i] == 0xe8) { const unsigned to = m.text + i + 5 + U32(b + i + 1); if (m.code(to) && !(to & 15)) out.push_back({m.text + i, to}); }
  return out;
}
#ifdef _WINDOWS_
// the running program, or a module of it; text = 0: nothing to look at
inline Image Loaded(HMODULE module = nullptr) {
  const uintptr_t base = (uintptr_t)(module ? module : GetModuleHandleW(nullptr)); auto nt = (IMAGE_NT_HEADERS *)(base + ((IMAGE_DOS_HEADER *)base)->e_lfanew); auto s = IMAGE_FIRST_SECTION(nt);
  Image m{(const unsigned char *)base, (unsigned)base, 0, 0, 0};
  // up to the end of the last section with data in it: resources and relocations say nothing here
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++) { if (s[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) { if (!m.text) { m.text = m.va + s[i].VirtualAddress; m.textSize = s[i].Misc.VirtualSize; } } if (std::strncmp((const char *)s[i].Name, ".rsrc", 5) && std::strncmp((const char *)s[i].Name, ".reloc", 6) && s[i].VirtualAddress + s[i].Misc.VirtualSize > m.size) m.size = s[i].VirtualAddress + s[i].Misc.VirtualSize; }
  m.size &= ~3u; if (m.size < 0x10000) m.text = 0;
  return m;
}
#endif
inline unsigned Owner(const std::vector<Call> &calls, unsigned at) { unsigned f = 0; for (const Call &c : calls) if (c.to <= at && at - c.to < 0x1000 && c.to > f) f = c.to; return f; }
}

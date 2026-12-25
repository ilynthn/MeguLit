// SPDX-License-Identifier: GPL-3.0-or-later
// What a layer that knows no engine (GdiGlyphBody.h, KeptGlyphs.h) worked out about this program, kept from one start of the game to the
// next, so the first sentence of the second start is already hidden and drawn. The hook writes no file of its own: it says what it knows,
//     ToMe_DRAWRUN engine=<engine> learned v=1 key=value ...        (or `learned none`: what was kept does not hold any more)
// core/engine-learned.cjs keeps it on this PC beside the calibration of this very exe, and hands it back in the control file,
//     #learned <engine> v=1 key=value ...
// The exe's hash is the core's business: another build of the game gets nothing. All the rest is the layer's: an address is written as its
// distance from the exe (Offset) and only taken back where it still is one (Returns), a place goes with the size of the window it was read
// in, and what does not fit what the game does now is dropped and learned again (Forget). Until it fits, the game draws its own text.
#pragma once
#include <windows.h>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <string>
#include "EngineBodyControl.h"
namespace EngineLearned {
enum : size_t { Longest = 900 }; // the bridge passes 1000 characters on
inline std::map<std::string, std::string> &Told() { static std::map<std::string, std::string> t; return t; }
inline SRWLOCK Guard = SRWLOCK_INIT;
// text: "v=1 key=value ..." of letters, digits and -.,:;_ ; the same thing is said once
inline void Say(const char *engine, const std::string &text) {
  if (!host_connected || text.empty() || text.size() > Longest) return;
  AcquireSRWLockExclusive(&Guard); std::string &was = Told()[engine]; const bool same = was == text; if (!same) was = text; ReleaseSRWLockExclusive(&Guard);
  if (!same) Msg::Log("ToMe_DRAWRUN engine=%s learned %s", engine, text.c_str());
}
inline void Forget(const char *engine) { Say(engine, "none"); }
// of the control file as it is: what was kept for this engine, "" where nothing was
inline std::string In(const unsigned char *raw, size_t bytes, const char *engine) {
  if (bytes < 2 || raw[0] != 0xff || raw[1] != 0xfe) return "";
  const std::string head = std::string("#learned ") + engine + " v=1 "; std::string line;
  for (size_t at = 2; at + 2 <= bytes; at += 2) {
    if (raw[at] != '\r' && raw[at] != '\n') { line += raw[at + 1] ? '?' : (char)raw[at]; continue; }
    if (line.compare(0, head.size(), head) == 0) return line.substr(head.size() - 4) + ' ';
    line.clear();
  }
  return ""; // a line without its end is a file still being written
}
inline std::string Find(const char *engine) { static unsigned char raw[8192]; const size_t got = EngineBody::File(raw, sizeof raw); return In(raw, got, engine); }
// one value of what Find gave
inline std::string Word(const std::string &text, const char *key) {
  const std::string k = std::string(" ") + key + '='; size_t at = text.find(k); if (at == std::string::npos) return "";
  at += k.size(); return text.substr(at, text.find(' ', at) - at);
}
inline bool Number(const std::string &text, const char *key, double *v) { const std::string w = Word(text, key); char *end = nullptr; if (w.empty()) return false; *v = std::strtod(w.c_str(), &end); return !*end; }
inline bool Number(const std::string &text, const char *key, int *v) { double d; if (!Number(text, key, &d) || d < -2147483647.0 || d > 2147483647.0 || d != (double)(int)d) return false; *v = (int)d; return true; }

inline std::string Offset(uintptr_t address) { char b[24]; snprintf(b, sizeof b, "%llx", (unsigned long long)(address - (uintptr_t)GetModuleHandleW(nullptr))); return b; }
// the address again, where the exe has code there; 0 for anything else
inline uintptr_t Code(const std::string &offset) {
  char *end = nullptr; const unsigned long long by = std::strtoull(offset.c_str(), &end, 16); if (offset.empty() || *end) return 0;
  const BYTE *b = (const BYTE *)GetModuleHandleW(nullptr); const auto *nt = (const IMAGE_NT_HEADERS *)(b + ((const IMAGE_DOS_HEADER *)b)->e_lfanew); const auto *s = IMAGE_FIRST_SECTION(nt);
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++) if ((s[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) && by >= s[i].VirtualAddress + 8ull && by < (unsigned long long)s[i].VirtualAddress + s[i].Misc.VirtualSize) return (uintptr_t)b + (uintptr_t)by;
  return 0;
}
// the same for a place a call returns to: the call still stands before it
inline uintptr_t Returns(const std::string &offset) {
  const uintptr_t at = Code(offset); if (!at) return 0; const BYTE *p = (const BYTE *)at;
  __try {
    if (p[-5] == 0xe8) return at;
    for (int n = 2; n <= 7; n++) if (p[-n] == 0xff && (p[-n + 1] & 0x38) == 0x10) return at; // call r/m
  } __except (EXCEPTION_EXECUTE_HANDLER) {}
  return 0;
}
}

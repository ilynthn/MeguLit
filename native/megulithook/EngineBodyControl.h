// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody in the control file (core/engine-draw.cjs): "#cfg ... srcHide=<mask> body=1" with the mask's line bit asks an
// engine to leave its dialogue undrawn and to report where each character goes. Only the complete first line counts. The mask is 0
// while nothing is asked for.
#pragma once
#include <windows.h>
#include <cstring>
#include <cwchar>
#include <string>
#include "ControlWait.h"
namespace EngineBody {
// a CP932 character the reader can draw too: not a gaiji (private use area), not a code the table does not have. A message with
// one the reader cannot draw stays the game's as a whole
inline bool Readable(const char *sjis, int bytes) {
  wchar_t w[4]; const int n = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, sjis, bytes, w, 4);
  for (int i = 0; i < n; i++) if (w[i] >= 0xe000 && w[i] < 0xf900) return false;
  return n > 0;
}
// body=0: the engine's layer has the dialogue, but the hide stands aside just now (the skip key is held). A blank answer to a text
// stream is not written then either: the game draws the line itself until the hide is on again
inline volatile LONG Waits = 0;
// the complete first line of the file with a blank after it, "" for anything else
inline std::string FirstLine(const unsigned char *raw, size_t bytes) {
  if (bytes < 2 || raw[0] != 0xff || raw[1] != 0xfe) return "";
  std::string line; bool whole = false;
  for (size_t at = 2; at + 2 <= bytes && line.size() < 255; at += 2) {
    if (raw[at + 1]) return "";
    if (raw[at] == '\r' || raw[at] == '\n') { whole = true; break; }
    line += (char)raw[at];
  }
  return whole && line.compare(0, 5, "#cfg ") == 0 ? line + ' ' : "";
}
// draw.glyphWatch: a game nobody calibrated and no engine file knows, its program's hash known (core/hook-native.cjs engineDrawProfile). The two layers that
// know no engine (KeptGlyphs.h, GdiGlyphBody.h) change nothing in the game without it. line: FirstLine
inline bool GlyphWatch(const std::string &line) { return line.find(" glyphs=1 ") != std::string::npos; }
// first: the line itself, for an engine that reads more of it (MagesDraw.h)
inline int AskedMask(const unsigned char *raw, size_t bytes, std::string *first = nullptr) {
  const std::string line = FirstLine(raw, bytes);
  InterlockedExchange(&Waits, line.find(" body=0 ") != std::string::npos ? 1 : 0); // in one step: the game's thread reads it as it draws
  if (line.empty()) return 0;
  size_t at = line.find(" srcHide=");
  if (at == std::string::npos || line.find(" body=1 ") == std::string::npos) return 0;
  int mask = 0, digits = 0;
  for (at += 9; line[at] >= '0' && line[at] <= '9' && digits < 3; at++, digits++) mask = mask * 10 + (line[at] - '0');
  if (first) *first = line;
  return digits > 0 && line[at] == ' ' && mask <= 15 && (mask & 1) ? mask : 0;
}
inline bool Asked(const unsigned char *raw, size_t bytes, std::string *first = nullptr) { return AskedMask(raw, bytes, first) != 0; }
// `ToMe_DRAWRUN engine=<e> ready`: this build's text layout was found, so the reader measures nothing before the hide. Said once a
// connection: engine detection runs again for a new bridge and calls the engine's Arm(), which renews it. own: in this build the line comes
// from the observer's stream (BodyStream.h), while other builds of the engine keep the text hook they have
inline volatile LONG ReadySaid = 0;
inline void Renew() { InterlockedExchange(&ReadySaid, 0); }
// one game, one layer: the first that knows the dialogue has it for the game's life. The two that know no engine (KeptGlyphs.h,
// GdiGlyphBody.h) ask before they take anything off the game's picture, and stop where another layer was first
inline const char *volatile Owner = nullptr;
inline bool Take(const char *engine) { const char *was = (const char *)InterlockedCompareExchangePointer((void *volatile *)&Owner, (void *)engine, nullptr); return !was || !std::strcmp(was, engine); }
inline bool Others(const char *engine) { const char *is = Owner; return is && std::strcmp(is, engine) != 0; }
inline void Ready(const char *engine, bool found, bool own = false) {
  if (found) Take(engine);
  if (!host_connected) { Renew(); return; }
  if (found && !InterlockedExchange(&ReadySaid, 1)) Msg::Log("ToMe_DRAWRUN engine=%s ready%s", engine, own ? " stream=own" : "");
}
// a layer that was ready with what it knew from an earlier start (EngineLearned.h), and the game does not do that any more: the game's text is
// anybody's again, and the reader measures the game as before
inline void Lost(const char *engine) {
  if (InterlockedCompareExchangePointer((void *volatile *)&Owner, nullptr, (void *)engine) != (void *)engine) return;
  Renew(); if (host_connected) Msg::Log("ToMe_DRAWRUN engine=%s lost", engine);
}
inline size_t File(unsigned char *raw, DWORD size) {
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return 0;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr); if (h == INVALID_HANDLE_VALUE) return 0;
  DWORD got = 0; const BOOL ok = ReadFile(h, raw, size, &got, nullptr); CloseHandle(h); return ok ? got : 0;
}
// nobody listens (MeguLit was closed, or crashed and left its file behind): nothing is asked for, the game draws its own text
inline int Mask(std::string *first = nullptr) {
  unsigned char raw[512]; const size_t got = host_connected ? File(raw, sizeof raw) : 0;
  return AskedMask(raw, got, first);
}
inline bool Control(std::string *first = nullptr) { return Mask(first) != 0; }
// the text streams (their names start with this) whose write-back stands aside while the engine itself leaves the text undrawn: it needs
// the text as written to lay it out. One for the whole hook; set by the engine's layer, read by texthook.cc.
inline const char *volatile KeepText = nullptr;
inline bool Is(const char *stream, const char *start) { return start && stream && !std::strncmp(stream, start, std::strlen(start)); }
inline const char *volatile Kept = nullptr; // KeepText as it last was, for the time the hide stands aside
inline bool Keeps(const char *stream) { if (const char *now = KeepText) { Kept = now; return Is(stream, now); } return Waits && Is(stream, Kept); }
// what the string of a stream is whose name starts with KindOf (1 dialogue, 2 name, 3 anything else), for an engine whose one print
// call writes them all; routine: the hooked address, stack: its return address and arguments (32-bit). It stands from the moment the
// engine's layer is in, whether or not the text is hidden just now: the reader has chosen the marked stream, and goes on reading it in
// read mode and while the original is shown.
inline const char *volatile KindOf = nullptr;
inline uintptr_t (*volatile Kind)(uintptr_t routine, const char *, const uintptr_t *stack) = nullptr;
inline bool Marks(const char *stream) { return Kind && Is(stream, KindOf); }
}

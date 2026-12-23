// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody in the control file (core/engine-draw.cjs): "#cfg ... srcHide=<mask> body=1" with the mask's line bit asks an
// engine to leave its dialogue undrawn and to report where each character goes. Only the complete first line counts. The mask is 0
// while nothing is asked for.
#pragma once
#include <windows.h>
#include <cstring>
#include <cwchar>
#include <string>
namespace EngineBody {
// a CP932 character the reader can draw too: not a gaiji (private use area), not a code the table does not have. A message with
// one the reader cannot draw stays the game's as a whole
inline bool Readable(const char *sjis, int bytes) {
  wchar_t w[4]; const int n = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, sjis, bytes, w, 4);
  for (int i = 0; i < n; i++) if (w[i] >= 0xe000 && w[i] < 0xf900) return false;
  return n > 0;
}
// first: the line itself, for an engine that reads more of it (MagesDraw.h)
inline int AskedMask(const unsigned char *raw, size_t bytes, std::string *first = nullptr) {
  if (bytes < 2 || raw[0] != 0xff || raw[1] != 0xfe) return 0;
  std::string line; bool whole = false;
  for (size_t at = 2; at + 2 <= bytes && line.size() < 255; at += 2) {
    if (raw[at + 1]) return 0;
    if (raw[at] == '\r' || raw[at] == '\n') { whole = true; break; }
    line += (char)raw[at];
  }
  if (!whole || line.compare(0, 5, "#cfg ")) return 0;
  line += ' ';
  size_t at = line.find(" srcHide=");
  if (at == std::string::npos || line.find(" body=1 ") == std::string::npos) return 0;
  int mask = 0, digits = 0;
  for (at += 9; line[at] >= '0' && line[at] <= '9' && digits < 3; at++, digits++) mask = mask * 10 + (line[at] - '0');
  if (first) *first = line;
  return digits > 0 && line[at] == ' ' && mask <= 15 && (mask & 1) ? mask : 0;
}
inline bool Asked(const unsigned char *raw, size_t bytes, std::string *first = nullptr) { return AskedMask(raw, bytes, first) != 0; }
// `ToMe_DRAWRUN engine=<e> ready`: this build's text layout was found, so the reader measures nothing before the hide. Said once a
// connection: engine detection runs again for a new bridge and calls the engine's Arm(), which renews it
inline volatile LONG ReadySaid = 0;
inline void Renew() { InterlockedExchange(&ReadySaid, 0); }
inline void Ready(const char *engine, bool found) {
  if (!host_connected) { Renew(); return; }
  if (found && !InterlockedExchange(&ReadySaid, 1)) Msg::Log("ToMe_DRAWRUN engine=%s ready", engine);
}
// The hide was withdrawn (switched off, the reader closed, MeguLit gone): the page on the screen is the game's again at once. An engine
// that paints a page once keeps what it left out, and paints it here: `fn` runs on the thread that painted it, when that thread takes
// its next message. False: the thread did not come by, or takes no messages; ask again
static void (*volatile Errand)() = nullptr;
static LRESULT CALLBACK OnMessage(int code, WPARAM w, LPARAM l) {
  if (code >= 0) if (auto fn = (void (*)())InterlockedExchangePointer((void *volatile *)&Errand, nullptr)) fn();
  return CallNextHookEx(nullptr, code, w, l);
}
static BOOL CALLBACK Wake(HWND window, LPARAM) { PostMessageW(window, WM_NULL, 0, 0); return TRUE; }
inline bool OnThread(DWORD thread, void (*fn)()) {
  HHOOK hook = SetWindowsHookExW(WH_GETMESSAGE, OnMessage, nullptr, thread); if (!hook) return false;
  InterlockedExchangePointer((void *volatile *)&Errand, (void *)fn);
  EnumThreadWindows(thread, Wake, 0); PostThreadMessageW(thread, WM_NULL, 0, 0);
  for (int i = 0; i < 100 && Errand; i++) Sleep(10);
  const bool ran = !InterlockedExchangePointer((void *volatile *)&Errand, nullptr);
  UnhookWindowsHookEx(hook); return ran;
}
// nobody listens (MeguLit was closed, or crashed and left its file behind): nothing is asked for, the game draws its own text
inline int Mask(std::string *first = nullptr) {
  if (!host_connected) return 0;
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return 0;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (h == INVALID_HANDLE_VALUE) return 0;
  unsigned char raw[512]; DWORD got = 0; BOOL ok = ReadFile(h, raw, sizeof raw, &got, nullptr); CloseHandle(h);
  return ok ? AskedMask(raw, got, first) : 0;
}
inline bool Control(std::string *first = nullptr) { return Mask(first) != 0; }
// the text streams (their names start with this) whose write-back stands aside while the engine itself leaves the text undrawn: it needs
// the text as written to lay it out. One for the whole hook; set by the engine's layer, read by texthook.cc.
inline const char *volatile KeepText = nullptr;
inline bool Is(const char *stream, const char *start) { return start && stream && !std::strncmp(stream, start, std::strlen(start)); }
inline bool Keeps(const char *stream) { return Is(stream, KeepText); }
// what the string of a stream is whose name starts with KindOf (1 dialogue, 2 name, 3 anything else), for an engine whose one print
// call writes them all; routine: the hooked address, stack: its return address and arguments (32-bit). It stands from the moment the
// engine's layer is in, whether or not the text is hidden just now: the reader has chosen the marked stream, and goes on reading it in
// read mode and while the original is shown.
inline const char *volatile KindOf = nullptr;
inline uintptr_t (*volatile Kind)(uintptr_t routine, const char *, const uintptr_t *stack) = nullptr;
inline bool Marks(const char *stream) { return Kind && Is(stream, KindOf); }
}

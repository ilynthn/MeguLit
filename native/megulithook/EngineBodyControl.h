// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody in the control file (core/engine-draw.cjs): "#cfg ... srcHide=<mask> body=1" with the mask's line bit asks an
// engine to leave its dialogue undrawn and to report where each character goes. Only the complete first line counts.
#pragma once
#include <windows.h>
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
inline bool Asked(const unsigned char *raw, size_t bytes, std::string *first = nullptr) {
  if (bytes < 2 || raw[0] != 0xff || raw[1] != 0xfe) return false;
  std::string line; bool whole = false;
  for (size_t at = 2; at + 2 <= bytes && line.size() < 255; at += 2) {
    if (raw[at + 1]) return false;
    if (raw[at] == '\r' || raw[at] == '\n') { whole = true; break; }
    line += (char)raw[at];
  }
  if (!whole || line.compare(0, 5, "#cfg ")) return false;
  line += ' ';
  size_t at = line.find(" srcHide=");
  if (at == std::string::npos || line.find(" body=1 ") == std::string::npos) return false;
  int mask = 0, digits = 0;
  for (at += 9; line[at] >= '0' && line[at] <= '9' && digits < 3; at++, digits++) mask = mask * 10 + (line[at] - '0');
  if (first) *first = line;
  return digits > 0 && line[at] == ' ' && mask <= 15 && (mask & 1);
}
// `ToMe_DRAWRUN engine=<e> ready`: this build's text layout was found, so the reader measures nothing before the hide. Said once a
// connection: engine detection runs again for a new bridge and calls the engine's Arm(), which renews it
static volatile LONG ReadySaid = 0;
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
// nobody listens (MeguLit went away without taking its file along): the game draws its own text
inline bool Control(std::string *first = nullptr) {
  if (!host_connected) return false;
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (h == INVALID_HANDLE_VALUE) return false;
  unsigned char raw[512]; DWORD got = 0; BOOL ok = ReadFile(h, raw, sizeof raw, &got, nullptr); CloseHandle(h);
  return ok && Asked(raw, got, first);
}
}

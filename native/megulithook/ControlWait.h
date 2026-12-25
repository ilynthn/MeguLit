// SPDX-License-Identifier: GPL-3.0-or-later
// The control file (core/engine-draw.cjs) is read a few times a second. When a line leaves that the game drew itself (core/glyph-look.cjs), the next
// one has to be out of its picture from the first letter (2026-12-25, S24 and S34: half a line typed by the game, gone, typed again by the reader).
// The wait between two readings ends as soon as the file was written; what is asked then is only its time.
#ifndef MEGULIT_CONTROL_WAIT // the build copies it to several folders
#define MEGULIT_CONTROL_WAIT
#include <windows.h>
#include <cwchar>
namespace ControlWait {
inline ULONGLONG Written() {
  static wchar_t file[MAX_PATH + 64]; static volatile LONG named = 0;
  if (!named) {
    wchar_t tmp[MAX_PATH], path[MAX_PATH + 64]; const DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return 0;
    swprintf_s(path, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId()); wcscpy_s(file, path); InterlockedExchange(&named, 1);
  }
  WIN32_FILE_ATTRIBUTE_DATA data; if (!GetFileAttributesExW(file, GetFileExInfoStandard, &data)) return 0;
  return (ULONGLONG)data.ftLastWriteTime.dwHighDateTime << 32 | data.ftLastWriteTime.dwLowDateTime;
}
// `ms` at most; true: `stop` was set
inline bool Pause(DWORD ms, HANDLE stop = nullptr) {
  const DWORD from = GetTickCount(); const ULONGLONG was = Written();
  while (GetTickCount() - from < ms) {
    if (stop) { if (WaitForSingleObject(stop, 10) == WAIT_OBJECT_0) return true; } else Sleep(10);
    if (Written() != was) break;
  }
  return false;
}
// for a loop with other work, or the game's own thread: is it time to read the file again
struct Poll {
  DWORD at = 0; ULONGLONG was = 0; bool first = true;
  bool due(DWORD ms) {
    const DWORD now = GetTickCount(); const ULONGLONG is = Written(); if (!first && now - at < ms && is == was) return false;
    first = false; at = now; was = is; return true;
  }
};
}
#endif

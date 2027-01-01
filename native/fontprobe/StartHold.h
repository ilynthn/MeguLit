// SPDX-License-Identifier: GPL-3.0-or-later
// hide.startHold (2026-12-25, a game without a title screen): MeguLit joins a game about a second after its window opened, and a game
// that starts with its first sentence has drawn it by then. The game waits, once, at the moment its first window is on the screen,
// before anything is written in it, until MeguLit's hooks are in place.
//   - MeguLitLaunch<bit>.exe --hold (Launch.cpp) loads this DLL into the program that is just starting, however it was started, with the
//     event MeguLitHold-<pid> made beforehand. Without that event nothing here is installed.
//   - The thread that shows the window waits. A window that was up before the hooks were (the DLL came late): the thread waits at the
//     first text it draws through GDI instead.
//   - HookBridge sets the event once its layers are in and the reader's settings have arrived. Most: the wait ends by itself.
//   - Meanwhile the thread answers what other programs send its window, as a thread inside SendMessage does; its own queue stays as it is.
#pragma once
#include <windows.h>

namespace StartHold {
const DWORD Most = 4000; // under the 5 s after which Windows calls a window hung
static HANDLE Go;
static volatile LONG Taken;
static void (*Said)(DWORD ms, bool released);

// put together by hand: the text hooks listen to user32's formatting, and the name of the event was read as a line of the game
inline void Ask() { wchar_t name[48] = L"MeguLitHold-", digits[12]; int n = 0, at = 12; for (DWORD id = GetCurrentProcessId(); id; id /= 10) digits[n++] = (wchar_t)(L'0' + id % 10); while (n) name[at++] = digits[--n]; name[at] = 0; Go = OpenEventW(SYNCHRONIZE, FALSE, name); }
// this thread is inside the loader (a DLL of the game shows a window or writes while it is being loaded): nobody can load anything while
// it stands there, so MeguLit could not come in at all. It goes on, and waits at the next window or text
inline bool Loading() {
#ifdef _WIN64
 const RTL_CRITICAL_SECTION *lock = *(RTL_CRITICAL_SECTION **)(__readgsqword(0x60) + 0x110);
#else
 const RTL_CRITICAL_SECTION *lock = *(RTL_CRITICAL_SECTION **)(__readfsdword(0x30) + 0xA0);
#endif
 return lock->OwningThread == (HANDLE)(ULONG_PTR)GetCurrentThreadId();
}
inline bool Open() { return Go && !InterlockedCompareExchange(&Taken, 0, 0) && !Loading(); }
inline BOOL CALLBACK IsButton(HWND w, LPARAM found) {
 wchar_t name[64] = {}; if (!GetClassNameW(w, name, 64)) return TRUE; CharUpperW(name); // BUTTON, TButton, WindowsForms10.BUTTON.app...
 if (!wcsstr(name, L"BUTTON")) return TRUE; *(bool *)found = true; return FALSE;
}
// a window the player looks at: a dialog, a small picture and a settings window (one with buttons of Windows, shown before the game's own)
// are not the game's stage yet
inline bool Stage(HWND w) {
 if (!w || !IsWindowVisible(w) || IsIconic(w) || GetAncestor(w, GA_ROOT) != w || (GetWindowLongW(w, GWL_EXSTYLE) & WS_EX_TOOLWINDOW)) return false;
 wchar_t name[16] = {}; RECT r; if (GetClassNameW(w, name, 16) && !wcscmp(name, L"#32770")) return false;
 if (!GetClientRect(w, &r) || r.right < 320 || r.bottom < 200) return false;
 bool settings = false; EnumChildWindows(w, IsButton, (LPARAM)&settings); return !settings;
}
inline void Wait() {
 if (InterlockedExchange(&Taken, 1)) return;
 const DWORD from = GetTickCount(); bool released = false;
 for (;;) {
  const DWORD gone = GetTickCount() - from; if (gone >= Most) break;
  const DWORD got = MsgWaitForMultipleObjects(1, &Go, FALSE, Most - gone, QS_SENDMESSAGE);
  if (got == WAIT_OBJECT_0) { released = true; break; }
  if (got != WAIT_OBJECT_0 + 1) break;
  MSG m; PeekMessageW(&m, NULL, 0, 0, PM_NOREMOVE | PM_QS_SENDMESSAGE);
 }
 CloseHandle(Go); if (Said) Said(GetTickCount() - from, released);
}
inline void Shown(HWND w) { if (!Open()) return; const DWORD e = GetLastError(); if (GetWindowThreadProcessId(w, NULL) == GetCurrentThreadId() && Stage(w)) Wait(); SetLastError(e); }
inline BOOL CALLBACK Find(HWND w, LPARAM found) { if (!Stage(w)) return TRUE; *(bool *)found = true; return FALSE; }
inline void Text() { if (!Open()) return; const DWORD e = GetLastError(); bool found = false; EnumThreadWindows(GetCurrentThreadId(), Find, (LPARAM)&found); if (found) Wait(); SetLastError(e); }

static BOOL(WINAPI *OShow)(HWND, int); static BOOL(WINAPI *OPos)(HWND, HWND, int, int, int, int, UINT);
static HWND(WINAPI *OCreateA)(DWORD, LPCSTR, LPCSTR, DWORD, int, int, int, int, HWND, HMENU, HINSTANCE, LPVOID);
static HWND(WINAPI *OCreateW)(DWORD, LPCWSTR, LPCWSTR, DWORD, int, int, int, int, HWND, HMENU, HINSTANCE, LPVOID);
static BOOL WINAPI HShow(HWND w, int how) { const BOOL r = OShow(w, how); Shown(w); return r; }
static BOOL WINAPI HPos(HWND w, HWND after, int x, int y, int cx, int cy, UINT flags) { const BOOL r = OPos(w, after, x, y, cx, cy, flags); if (flags & SWP_SHOWWINDOW) Shown(w); return r; }
static HWND WINAPI HCreateA(DWORD ex, LPCSTR c, LPCSTR t, DWORD s, int x, int y, int w, int h, HWND p, HMENU m, HINSTANCE i, LPVOID v) { const HWND r = OCreateA(ex, c, t, s, x, y, w, h, p, m, i, v); if (s & WS_VISIBLE) Shown(r); return r; }
static HWND WINAPI HCreateW(DWORD ex, LPCWSTR c, LPCWSTR t, DWORD s, int x, int y, int w, int h, HWND p, HMENU m, HINSTANCE i, LPVOID v) { const HWND r = OCreateW(ex, c, t, s, x, y, w, h, p, m, i, v); if (s & WS_VISIBLE) Shown(r); return r; }
// hook(module, name, detour, original) queues one hook; the caller applies them
template <class H> void Install(H hook) {
 HMODULE user = GetModuleHandleW(L"user32.dll"); if (!Go || !user) return;
 hook(user, "ShowWindow", (void *)&HShow, (void **)&OShow); hook(user, "SetWindowPos", (void *)&HPos, (void **)&OPos);
 hook(user, "CreateWindowExA", (void *)&HCreateA, (void **)&OCreateA); hook(user, "CreateWindowExW", (void *)&HCreateW, (void **)&OCreateW);
}
} // namespace StartHold

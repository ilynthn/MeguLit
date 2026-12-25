// SPDX-License-Identifier: GPL-3.0-or-later
// A game without a title screen: opens its window and writes its first sentence at once.
// Usage: holdhost.exe <result file> [create|show|small|settings|again]   how the window comes up; small: a splash picture first, then the
// window; settings: a window with a button first; again: this process only starts another one of the program
// Writes: when the sentence was written and when its window was about to open (ms from the start), and how many messages from outside it answered.
#include <windows.h>
#include <stdio.h>
#include <string.h>
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
#pragma comment(linker, "/subsystem:windows")
static int Answered;
static LRESULT CALLBACK Proc(HWND w, UINT m, WPARAM a, LPARAM b) { if (m == WM_APP) { Answered++; return 77; } return DefWindowProcW(w, m, a, b); }
int WINAPI wWinMain(HINSTANCE h, HINSTANCE, PWSTR, int) {
 const wchar_t *how = __argc > 2 ? __wargv[2] : L"show";
 if (!wcscmp(how, L"again")) { wchar_t cmd[1024]; swprintf_s(cmd, L"\"%s\" \"%s\" show", __wargv[0], __wargv[1]); STARTUPINFOW s = {sizeof s}; PROCESS_INFORMATION p; Sleep(100); return !CreateProcessW(NULL, cmd, NULL, NULL, FALSE, 0, NULL, NULL, &s, &p); }
 WNDCLASSW c = {}; c.lpfnWndProc = Proc; c.hInstance = h; c.lpszClassName = L"MeguLitHoldHost"; RegisterClassW(&c);
 const DWORD from = GetTickCount(); Sleep(150); // a game reads its archives first
 if (!wcscmp(how, L"small")) { HWND s = CreateWindowExW(0, c.lpszClassName, L"splash", WS_POPUP | WS_VISIBLE, 0, 0, 120, 60, NULL, NULL, h, NULL); Sleep(20); DestroyWindow(s); }
 if (!wcscmp(how, L"settings")) {
  HWND s = CreateWindowExW(WS_EX_NOACTIVATE, c.lpszClassName, L"settings", WS_OVERLAPPEDWINDOW, 0, 0, 640, 480, NULL, NULL, h, NULL); CreateWindowExW(0, L"BUTTON", L"start", WS_CHILD | WS_VISIBLE, 10, 10, 80, 24, s, NULL, h, NULL);
  ShowWindow(s, SW_SHOWNOACTIVATE); Sleep(20); DestroyWindow(s);
 }
 const DWORD splash = GetTickCount() - from; const bool create = !wcscmp(how, L"create");
 HWND w = CreateWindowExW(WS_EX_NOACTIVATE, c.lpszClassName, L"MeguLit hold host", WS_OVERLAPPEDWINDOW | (create ? WS_VISIBLE : 0), 0, 0, 640, 480, NULL, NULL, h, NULL);
 if (!create) ShowWindow(w, SW_SHOWNOACTIVATE);
 HDC dc = GetDC(w); TextOutW(dc, 10, 10, L"朝の駅には", 5); const DWORD wrote = GetTickCount() - from; ReleaseDC(w, dc);
 FILE *f; if (!_wfopen_s(&f, __wargv[1], L"w") && f) { fprintf(f, "wrote=%lu answered=%d opens=%lu\n", wrote, Answered, splash); fclose(f); }
 for (DWORD t = GetTickCount(); GetTickCount() - t < 300;) { MSG m; while (PeekMessageW(&m, NULL, 0, 0, PM_REMOVE)) DispatchMessageW(&m); Sleep(5); }
 return 0;
}

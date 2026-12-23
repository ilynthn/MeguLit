// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody: the hide goes off while a line stands on the screen, and the game has to draw that line again. Its drawing is not
// made for two threads at once, so the work is done between two of the game's own messages, on the thread that draws its text.
#pragma once
#include <windows.h>
namespace EngineBody {
inline void (*volatile Work)() = nullptr;
inline void TakeWork() { if (auto work = (void (*)())InterlockedExchangePointer((void *volatile *)&Work, nullptr)) work(); }
inline LRESULT CALLBACK OnMessage(int code, WPARAM w, LPARAM l) { if (code >= 0) TakeWork(); return CallNextHookEx(nullptr, code, w, l); }
// a game that asks for its own window's messages only never takes one posted to the thread
inline BOOL CALLBACK Wake(HWND window, LPARAM) { PostMessageW(window, WM_NULL, 0, 0); return TRUE; }
// called by an observer's own thread; false: the game took no message for a while (it is busy or stopped), nothing was done
inline bool OnGameThread(DWORD thread, void (*work)()) {
  if (!thread || thread == GetCurrentThreadId()) return false;
  const HHOOK hook = SetWindowsHookExW(WH_GETMESSAGE, OnMessage, nullptr, thread); if (!hook) return false;
  InterlockedExchangePointer((void *volatile *)&Work, (void *)work);
  EnumThreadWindows(thread, Wake, 0);
  for (int i = 0; i < 100 && Work; i++) { PostThreadMessageW(thread, WM_NULL, 0, 0); Sleep(10); }
  const bool done = !InterlockedExchangePointer((void *volatile *)&Work, nullptr);
  UnhookWindowsHookEx(hook); return done;
}
}

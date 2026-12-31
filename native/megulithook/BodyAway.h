// SPDX-License-Identifier: GPL-3.0-or-later
// When has a message window really gone (draw.engineBody)? An engine that paints its message every frame tells it by no longer painting it:
// a menu, another screen, the window put away. A game that stands still for a moment paints nothing at all, and its line has to stay (a
// QLIE game stood still for 177 ms, and the page was taken away and said again). So only the time the game goes on without the message
// counts: from one sign of life to the next, and never more than Step for one of them.
//   - the sign of life is whatever the observer sees once a frame: any picture or layer drawn (AdvHD, FVP, QLIE), or the main loop (InstallPump);
//   - a game that gave no sign yet is judged by the clock alone; and no line stays longer than Still.
// Used by AdvhdBody.h, FvpBody.h, HorkEyeBody.h, HunexBody.h, LucaBody.h, MedBody.h, N2Text.h, QlieBody.h; the pump also by DxText.h.
#pragma once
#include <windows.h>
#include "MinHook.h"
namespace BodyAway {
enum : DWORD { Step = 50, Still = 1000 }; // ms
struct Absence {
  DWORD drawn = 0, turned = 0, without = 0; bool alive = false;
  void here(DWORD now) { drawn = now; without = 0; }                                                                // the message was painted
  void turn(DWORD now) { const DWORD d = now - turned; without += d < Step ? d : Step; turned = now; alive = true; } // the game goes on
  bool gone(DWORD now, DWORD away) const { return without > away || now - drawn > (alive ? Still : away); }
};

// the main loop of a game looks for window messages once a frame
static void (*Pump)() = nullptr; static decltype(&PeekMessageA) PeekA = nullptr; static decltype(&PeekMessageW) PeekW = nullptr;
static BOOL WINAPI OnPeekA(LPMSG m, HWND w, UINT a, UINT b, UINT f) { if (Pump) Pump(); return PeekA(m, w, a, b, f); }
static BOOL WINAPI OnPeekW(LPMSG m, HWND w, UINT a, UINT b, UINT f) { if (Pump) Pump(); return PeekW(m, w, a, b, f); }
static bool InstallPump(void (*pump)()) {
  Pump = pump;
  return MH_CreateHook((void *)&PeekMessageA, (void *)OnPeekA, (void **)&PeekA) == MH_OK && MH_CreateHook((void *)&PeekMessageW, (void *)OnPeekW, (void **)&PeekW) == MH_OK &&
    MH_EnableHook((void *)&PeekMessageA) == MH_OK && MH_EnableHook((void *)&PeekMessageW) == MH_OK;
}
}

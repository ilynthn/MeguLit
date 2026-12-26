// SPDX-License-Identifier: GPL-3.0-or-later
// A click on an option MeguLit drew over, for a game that asks Windows for the button's state (DirectMouse.h): the real hooks on
// GetKeyboardState and GetKeyState, with the pointer, the button and the reader's window answered by this program. What is checked is
// what the game is told: pressed or not. Exit code = failures.
#include <windows.h>
#include <cstdio>
#include <initializer_list>
static bool LeftDown = false, RightDown = false, OverPassed = false; // the hardware button; the pointer over a place handed to the game
static BOOL WINAPI FakeCursor(LPPOINT p) { p->x = p->y = 10; return TRUE; }
static HWND WINAPI FakeWindow(POINT) { return (HWND)5; }
static HWND WINAPI FakeRoot(HWND w, UINT) { return w; }
static HANDLE WINAPI FakeProp(HWND, LPCWSTR) { return OverPassed ? (HANDLE)1 : nullptr; }
static SHORT WINAPI FakeAsync(int key) { return (key == VK_LBUTTON ? LeftDown : RightDown) ? (SHORT)0x8000 : 0; }
#define GetCursorPos FakeCursor
#define WindowFromPoint FakeWindow
#define GetAncestor FakeRoot
#undef GetProp
#define GetPropW FakeProp
#define GetAsyncKeyState FakeAsync
static bool host_connected = true;
#include "../../shared/minhook/include/MinHook.h"
#define DIRECT_MOUSE_HOOK
#include "../DirectMouse.h"
static int Failures = 0;
static void Check(bool ok, const char *s) { printf("%s %s\n", ok ? "PASS" : "FAIL", s); if (!ok) Failures++; }
// as a game asks (DxLib and RealLive the first way)
static bool Table(int key) { BYTE k[256] = {}; GetKeyboardState(k); return (k[key] & 0x80) != 0; }
static bool Single(int key) { return GetKeyState(key) < 0; }
int main() {
  MH_Initialize(); DirectMouse::ArmKeys(); DirectMouse::ArmKeys();
  for (bool (*ask)(int) : {Table, Single}) {
    printf("%s\n", ask == Table ? "GetKeyboardState" : "GetKeyState");
    Check(!ask(VK_LBUTTON), "no press");
    OverPassed = true; LeftDown = true; Check(ask(VK_LBUTTON) && ask(VK_LBUTTON) && !ask(VK_RBUTTON) && !ask(VK_SPACE), "a press on the readings over an option");
    LeftDown = false; Check(!ask(VK_LBUTTON), "its release");
    RightDown = true; Check(ask(VK_RBUTTON) && !ask(VK_LBUTTON), "the right button"); RightDown = false; ask(VK_RBUTTON);
    OverPassed = false; LeftDown = true; Check(!ask(VK_LBUTTON), "a press on a word MeguLit looks up is not the game's");
    OverPassed = true; Check(!ask(VK_LBUTTON), "nor when it is dragged onto an option"); LeftDown = false; ask(VK_LBUTTON); OverPassed = false;
  }
  printf("%d failed\n", Failures); return Failures;
}

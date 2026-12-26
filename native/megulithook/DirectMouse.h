// SPDX-License-Identifier: GPL-3.0-or-later
// A game that reads its mouse through DirectInput sees a press on MeguLit's window too: DirectInput reads raw input, which Windows
// delivers before the mouse hook that keeps the press from the game (native/ReaderPointerGate.cs) can take it. A click on a word opened
// its card and turned the page as well. Whose a press is, is decided where it starts: over another program's window it is not the game's,
// until that button is up again. The one exception is told by the reader's window itself: a place where MeguLit draws over something of
// the game's (an option) and hands the press on (GalWindowBridge.cs, the window property below).
#pragma once
#include <windows.h>
#include <cstring>
namespace DirectMouse {
static const wchar_t *const Passed = L"MeguLitPassed";
struct Presses {
  bool down[8] = {}, kept[8] = {};
  // the button bytes of a mouse state (80h = down); covered: another program's window is under the pointer
  void Apply(unsigned char *button, int count, bool covered) {
    for (int i = 0; i < count && i < 8; i++) {
      const bool now = (button[i] & 0x80) != 0;
      if (now && !down[i]) kept[i] = covered;
      down[i] = now;
      if (now && kept[i]) button[i] = 0;
    }
  }
};
static bool Covered() {
  POINT at; if (!GetCursorPos(&at)) return false;
  const HWND window = GetAncestor(WindowFromPoint(at), GA_ROOT); DWORD owner = 0;
  return window && GetWindowThreadProcessId(window, &owner) && owner != GetCurrentProcessId() && !GetPropW(window, Passed);
}
// The other way round (2026-12-26, a click on an option MeguLit drew over in 智代アフター（智代后日谈） (RealLive) only lit it; one on the
// readings over an option of a MED game, whose library DxLib asks the same way, did nothing): a game that asks GetKeyboardState or
// GetKeyState for its buttons. Windows keeps that state from the messages it delivered to the game itself, so a press on such a place
// never shows in it, posted or not. Any game can ask that way: armed for every one (enginecontrol.cpp checkengine). It says nothing
// different unless a button is down over a place whose presses are handed on.
struct Handed { // whose a press is, is decided where it starts here too: one dragged onto the place from elsewhere is not handed on
  bool down[2] = {}, passed[2] = {};
  bool Now(int button, bool now, bool on) { if (now && !down[button]) passed[button] = on; down[button] = now; return now && passed[button]; }
};
#ifdef DIRECT_MOUSE_HOOK
static bool OnPassed() { POINT at; return GetCursorPos(&at) && GetPropW(GetAncestor(WindowFromPoint(at), GA_ROOT), Passed) != nullptr; }
typedef BOOL(WINAPI *KeysFn)(PBYTE state);
static KeysFn OriginalKeys = nullptr;
static Handed Buttons;
static bool HandedNow(int button) {
  const bool now = GetAsyncKeyState(button ? VK_RBUTTON : VK_LBUTTON) < 0;
  return Buttons.Now(button, now, now && !Buttons.down[button] && OnPassed());
}
static BOOL WINAPI KeyboardState(PBYTE state) {
  const BOOL result = OriginalKeys(state); const bool left = HandedNow(0), right = HandedNow(1);
  if (result && state && left) state[VK_LBUTTON] |= 0x80;
  if (result && state && right) state[VK_RBUTTON] |= 0x80;
  return result;
}
typedef SHORT(WINAPI *KeyFn)(int key);
static KeyFn OriginalKey = nullptr;
static SHORT WINAPI KeyState(int key) {
  const SHORT state = OriginalKey(key);
  return (key == VK_LBUTTON || key == VK_RBUTTON) && HandedNow(key == VK_RBUTTON) ? (SHORT)(state | 0x8000) : state;
}
static void ArmKeys() {
  static bool armed = false; if (armed) return; armed = true;
  const HMODULE user = GetModuleHandleW(L"user32.dll"); if (!user) return;
  void *const all = (void *)GetProcAddress(user, "GetKeyboardState"), *const one = (void *)GetProcAddress(user, "GetKeyState");
  if (all && MH_CreateHook(all, (void *)&KeyboardState, (void **)&OriginalKeys) == MH_OK) MH_EnableHook(all);
  if (one && MH_CreateHook(one, (void *)&KeyState, (void **)&OriginalKey) == MH_OK) MH_EnableHook(one);
}
typedef HRESULT(WINAPI *StateFn)(void *device, DWORD bytes, void *state);
enum { Eight, Seven, Versions }; // dinput8.dll; dinput.dll, the DirectInput of the years before it
static StateFn Original[Versions] = {}; static Presses Now[Versions]; static bool Armed[Versions] = {};
template <int V> static HRESULT WINAPI State(void *device, DWORD bytes, void *state) {
  const HRESULT result = Original[V](device, bytes, state);
  // DIMOUSESTATE and DIMOUSESTATE2: three axes, then four or eight buttons; a keyboard is 256 bytes, a pad 80 or more
  if (SUCCEEDED(result) && state && (bytes == 16 || bytes == 20)) Now[V].Apply((unsigned char *)state + 12, (int)bytes - 12, host_connected && Covered());
  return result;
}
template <int V> static void Watch(const wchar_t *library, const char *entry, DWORD version, const GUID &interfaceId) {
  if (Armed[V]) return;
  const HMODULE module = GetModuleHandleW(library); if (!module) return;
  Armed[V] = true;
  static const GUID mouse = {0x6f1d2b60, 0xd5a0, 0x11cf, {0xbf, 0xc7, 0x44, 0x45, 0x53, 0x54, 0x00, 0x00}};
  typedef HRESULT(WINAPI *CreateFn)(HINSTANCE, DWORD, REFIID, void **, IUnknown *);
  typedef HRESULT(WINAPI *DeviceFn)(void *, REFGUID, void **, IUnknown *);
  const auto create = (CreateFn)GetProcAddress(module, entry); IUnknown *input = nullptr, *device = nullptr;
  if (!create || FAILED(create(GetModuleHandleW(nullptr), version, interfaceId, (void **)&input, nullptr)) || !input) return;
  if (SUCCEEDED((*(DeviceFn **)input)[3](input, mouse, (void **)&device, nullptr)) && device) {
    void *state = (*(void ***)device)[9]; // GetDeviceState, one for every device
    if (MH_CreateHook(state, (void *)&State<V>, (void **)&Original[V]) == MH_OK) MH_EnableHook(state);
    device->Release();
  }
  input->Release();
}
// from the engine's own watching thread, again until the game has loaded DirectInput
static void Arm() {
  static const GUID input8 = {0xbf798031, 0x483a, 0x4da2, {0xaa, 0x99, 0x5d, 0x64, 0xed, 0x36, 0x97, 0x00}}; // IDirectInput8W
  static const GUID input7 = {0x9a4cb684, 0x236d, 0x11d3, {0x8e, 0x9d, 0x00, 0xc0, 0x4f, 0x68, 0x44, 0xae}}; // IDirectInput7A
  Watch<Eight>(L"dinput8.dll", "DirectInput8Create", 0x0800, input8);
  Watch<Seven>(L"dinput.dll", "DirectInputCreateEx", 0x0700, input7);
}
#endif
}

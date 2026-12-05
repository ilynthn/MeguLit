// SPDX-License-Identifier: GPL-3.0-or-later
// KiriKiri's system mouse format is one relative LONG (Z), not a DIMOUSESTATE.
// This game window uses that public DirectInput API. Only the tagged test wheel is synthesized.
#define DIRECTINPUT_VERSION 0x0700
#include <windows.h>
#include <dinput.h>
#include <stdio.h>
#include <thread>

namespace {
const ULONG_PTR Mark = 0x4d474b57;
int swallowed;
LRESULT CALLBACK Gate(int code, WPARAM message, LPARAM data) {
 if (code == HC_ACTION && message == WM_MOUSEWHEEL && ((MSLLHOOKSTRUCT*)data)->dwExtraInfo == Mark) {
  ++swallowed; return 1;
 }
 return CallNextHookEx(NULL, code, message, data);
}
void Pump(DWORD ms) {
 DWORD start = GetTickCount();
 do {
  MSG msg;
  while (PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE)) { TranslateMessage(&msg); DispatchMessageW(&msg); }
  Sleep(2);
 } while (GetTickCount() - start < ms);
}
bool Wheel(IDirectInputDevice2A *mouse, LONG delta, LONG expected) {
 LONG value = 0;
 if (FAILED(mouse->GetDeviceState(sizeof(value), &value))) return false;
 INPUT input = {};
 input.type = INPUT_MOUSE; input.mi.mouseData = delta; input.mi.dwFlags = MOUSEEVENTF_WHEEL; input.mi.dwExtraInfo = Mark;
 swallowed = 0;
 // The low-level hook runs on this thread. Keep dispatching it while SendInput waits on the sender.
 UINT sent = 0;
 std::thread sender([&]{ sent = SendInput(1, &input, sizeof(input)); });
 while (WaitForSingleObject(sender.native_handle(), 0) == WAIT_TIMEOUT) Pump(4);
 sender.join();
 if (sent != 1) return false;
 Pump(100);
 if (FAILED(mouse->GetDeviceState(sizeof(value), &value))) return false;
 printf("game read %ld (expected %ld), gate swallowed %d\n", value, expected, swallowed);
 return swallowed == 1 && value == expected;
}
}
int TestKrkrWheel(const wchar_t *pluginPath) {
 wchar_t enabled[2] = {};
 if (GetEnvironmentVariableW(L"MEGULIT_NATIVE_INPUT_TESTS", enabled, 2) != 1 || enabled[0] != L'1') return 2;
 HWND window = CreateWindowExW(WS_EX_TOOLWINDOW, L"STATIC", L"Wheel test", WS_POPUP, 0,0,32,32,NULL,NULL,GetModuleHandleW(NULL),NULL);
 IDirectInputA *di = NULL; IDirectInputDeviceA *base = NULL; IDirectInputDevice2A *mouse = NULL;
 // The reader can be running before the game acquires its mouse. Installing this gate after
 // Acquire masks the regression: on that path the baseline game already reads zero.
 if (!SetWindowsHookExW(WH_MOUSE_LL, Gate, GetModuleHandleW(NULL), 0)) return 2;
 HMODULE library = LoadLibraryExW(L"dinput.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
 auto create = library ? (decltype(&DirectInputCreateA))GetProcAddress(library, "DirectInputCreateA") : NULL;
 if (!window || !create || FAILED(create(GetModuleHandleW(NULL), DIRECTINPUT_VERSION, &di, NULL)) ||
     FAILED(di->CreateDevice(GUID_SysMouse, &base, NULL)) ||
     FAILED(base->QueryInterface(IID_IDirectInputDevice2A, (void**)&mouse))) return 2;
 DIOBJECTDATAFORMAT axis = { &GUID_ZAxis, 0, DIDFT_AXIS | DIDFT_ANYINSTANCE, 0 };
 DIDATAFORMAT format = { sizeof(format), sizeof(axis), DIDF_RELAXIS, sizeof(LONG), 1, &axis };
 if (FAILED(mouse->SetDataFormat(&format)) || FAILED(mouse->SetCooperativeLevel(window, DISCL_BACKGROUND | DISCL_NONEXCLUSIVE)) ||
     FAILED(mouse->Acquire())) return 2;
 wchar_t name[64]; swprintf_s(name, L"Local\\MeguLitKrkrWheel-%lu", GetCurrentProcessId());
 HANDLE map = CreateFileMappingW(INVALID_HANDLE_VALUE, NULL, PAGE_READWRITE, 0, sizeof(LONG), name);
 volatile LONG *mode = (volatile LONG*)MapViewOfFile(map, FILE_MAP_WRITE, 0,0,sizeof(LONG));
 if (!mode || !LoadLibraryW(pluginPath)) return 2;
 Pump(1000);
 if (!Wheel(mouse, -120, -120)) return 3;
 InterlockedExchange(mode, 1);
 if (!Wheel(mouse, -120, 0) || !Wheel(mouse, 120, 0)) return 1;
 InterlockedExchange(mode, 2);
 if (!Wheel(mouse, -120, -120) || !Wheel(mouse, 120, 0)) return 1;
 UnmapViewOfFile((const void*)mode); CloseHandle(map);
 return Wheel(mouse, 120, 120) ? 0 : 1;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// KiriKiri 2 and stock KiriKiri Z poll a legacy DirectInput system mouse in a custom
// format consisting of just the relative Z axis at offset zero (DInputMgn.cpp).
#define DIRECTINPUT_VERSION 0x0700
#include <windows.h>
#include <dinput.h>
#include <stdio.h>
#include "../shared/minhook/include/MinHook.h"

namespace {
typedef HRESULT (STDMETHODCALLTYPE *ReadState)(IDirectInputDevice2A*, DWORD, void*);
ReadState originalRead;
wchar_t modeName[64];

int ReaderMode() {
 // Do not retain a handle. If the reader exits, its per-game mapping must disappear.
 HANDLE map = OpenFileMappingW(FILE_MAP_READ, FALSE, modeName);
 if (!map) return 0;
 const volatile LONG *view = (const volatile LONG*)MapViewOfFile(map, FILE_MAP_READ, 0, 0, sizeof(LONG));
 int mode = view ? *view : 0;
 if (view) UnmapViewOfFile((const void*)view);
 CloseHandle(map);
 return mode;
}
HRESULT STDMETHODCALLTYPE ReadWheel(IDirectInputDevice2A *device, DWORD size, void *data) {
 HRESULT hr = originalRead(device, size, data);
 if (FAILED(hr) || size != sizeof(LONG) || !data) return hr;
 LONG &delta = *(LONG*)data;
 if (!delta) return hr;
 int mode = ReaderMode();
 if (mode != 1 && !(mode == 2 && delta > 0)) return hr;
 DIDEVCAPS caps = {}; caps.dwSize = sizeof(caps);
 DIDEVICEOBJECTINSTANCEA axis = {}; axis.dwSize = sizeof(axis);
 if (SUCCEEDED(device->GetCapabilities(&caps)) && GET_DIDEVICE_TYPE(caps.dwDevType) == DIDEVTYPE_MOUSE &&
     SUCCEEDED(device->GetObjectInfo(&axis, 0, DIPH_BYOFFSET)) && IsEqualGUID(axis.guidType, GUID_ZAxis))
  delta = 0;
 return hr;
}
}

// Called by the KiriKiri plugin's worker only. Do not load DirectInput on behalf of a game.
bool InstallKrkrWheel() {
 swprintf_s(modeName, L"Local\\MeguLitKrkrWheel-%lu", GetCurrentProcessId());
 HANDLE control = OpenFileMappingW(FILE_MAP_READ, FALSE, modeName);
 if (!control) return true;
 CloseHandle(control);
 HMODULE library = GetModuleHandleW(L"dinput.dll");
 if (!library) return false;
 typedef HRESULT (WINAPI *CreateInput)(HINSTANCE, DWORD, IDirectInputA**, IUnknown*);
 auto create = (CreateInput)GetProcAddress(library, "DirectInputCreateA");
 IDirectInputA *input = NULL;
 if (!create || FAILED(create(GetModuleHandleW(NULL), DIRECTINPUT_VERSION, &input, NULL))) return true;
 IDirectInputDeviceA *base = NULL;
 if (SUCCEEDED(input->CreateDevice(GUID_SysMouse, &base, NULL))) {
  IDirectInputDevice2A *mouse = NULL;
  if (SUCCEEDED(base->QueryInterface(IID_IDirectInputDevice2A, (void**)&mouse))) {
   // IDirectInputDevice2A::GetDeviceState is slot 9 in the public dinput.h interface.
   void *readState = (*(void***)mouse)[9];
   if (MH_Initialize() == MH_OK && MH_CreateHook(readState, (void*)&ReadWheel, (void**)&originalRead) == MH_OK) {
    if (MH_EnableHook(readState) != MH_OK) MH_RemoveHook(readState);
   }
   mouse->Release();
  }
  base->Release();
 }
 input->Release();
 return true;
}

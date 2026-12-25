/* SPDX-License-Identifier: GPL-3.0-or-later
   A native layer for freeze-turn.c: a DLL with a MinHook of its own that switches one hook on and off. Loaded twice, under two names. */
#include <windows.h>
#include "MinHook.h"
__declspec(noinline) static int Hooked(int a) { volatile int b = a; return b * 3 + 1; }
static int(__cdecl *Original)(int);
static int __cdecl Detour(int a) { return Original(a) + 1; }
__declspec(dllexport) DWORD WINAPI Rounds(void *count)
{
    INT_PTR i;
    if (MH_Initialize() != MH_OK || MH_CreateHook((void *)Hooked, (void *)Detour, (void **)&Original) != MH_OK) return 1;
    for (i = 0; i < (INT_PTR)count; i++)
        if (MH_EnableHook((void *)Hooked) != MH_OK || MH_DisableHook((void *)Hooked) != MH_OK) return 1;
    return Hooked(2) == 7 ? 0 : 1;
}

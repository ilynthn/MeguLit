/* SPDX-License-Identifier: GPL-3.0-or-later
   One freeze at a time in a process (MeguLit, 2026-12-25).
   Every native layer (MeguLitHook, MeguLitGpu, MeguLitFont, ...) is its own DLL with its own MinHook. Two of them that change a hook at the
   same moment suspended each other: each stood inside SuspendThread on the other one, and nobody was left to resume the game (black window,
   "not responding", at the start of a game, when the layers go in together). MinHook's own lock is a variable of one DLL and does not see the
   other. So whoever suspends threads of its own process takes this turn first: a mutex named after the process, the same one for every DLL.
   A thread waiting here holds up nobody: it is not suspending anything, and a lock it holds is not one a freeze needs (a freeze takes its
   memory and its handles before the first thread stops). */
#pragma once
#include <windows.h>
#ifdef __cplusplus
extern "C" {
#endif
static __inline HANDLE MeguLitFreezeTurn(void)
{
    static HANDLE volatile turn = NULL;
    if (turn == NULL)
    {
        WCHAR name[48];
        HANDLE made, had;
        static const WCHAR prefix[] = L"Local\\MeguLitFreezeTurn-";
        DWORD pid = GetCurrentProcessId();
        int at = sizeof(prefix) / sizeof(WCHAR) - 1, i;
        for (i = 0; i < at; i++) name[i] = prefix[i];
        for (; pid != 0; pid /= 10) name[at++] = (WCHAR)(L'0' + pid % 10); /* any one spelling of the number will do */
        name[at] = 0;
        made = CreateMutexW(NULL, FALSE, name);
        had = InterlockedCompareExchangePointer((PVOID volatile *)&turn, made, NULL);
        if (had != NULL && made != NULL)
            CloseHandle(made);
    }
    return turn;
}
static __inline void MeguLitFreezeEnter(void) { HANDLE turn = MeguLitFreezeTurn(); if (turn != NULL) WaitForSingleObject(turn, INFINITE); }
static __inline void MeguLitFreezeLeave(void) { HANDLE turn = MeguLitFreezeTurn(); if (turn != NULL) ReleaseMutex(turn); }
#ifdef __cplusplus
}
#endif

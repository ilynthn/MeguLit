/* SPDX-License-Identifier: GPL-3.0-or-later
   Two native layers change their hooks at the same moment (native/shared/minhook/include/MeguLitFreezeTurn.h). Three games of 2026-12-25 stood
   still at their start: MeguLitHook and MeguLitGpu had suspended each other, and with them every thread of the game. The two layers run here
   in a process of its own, for no thread of it is left to tell when it happens. Exit code 0 = passed. */
#include <windows.h>
#include <stdio.h>
#include <string.h>
#pragma comment(lib, "user32.lib")
static int Game(void)
{
    WCHAR path[MAX_PATH], *name; HANDLE t[2]; DWORD code[2] = {1, 1}; int i;
    GetModuleFileNameW(NULL, path, MAX_PATH); name = wcsrchr(path, L'\\') + 1;
    for (i = 0; i < 2; i++)
    {
        HMODULE layer; LPTHREAD_START_ROUTINE rounds;
        wsprintfW(name, L"layer%c%d.dll", L'A' + i, (int)sizeof(void *) * 8);
        layer = LoadLibraryW(path); rounds = layer ? (LPTHREAD_START_ROUTINE)GetProcAddress(layer, sizeof(void *) == 8 ? "Rounds" : "_Rounds@4") : NULL;
        if (!rounds) return 2;
        t[i] = CreateThread(NULL, 0, rounds, (void *)(INT_PTR)3000, CREATE_SUSPENDED, NULL);
    }
    ResumeThread(t[0]); ResumeThread(t[1]);
    WaitForMultipleObjects(2, t, TRUE, INFINITE);
    GetExitCodeThread(t[0], &code[0]); GetExitCodeThread(t[1], &code[1]);
    return code[0] || code[1] ? 3 : 0;
}
int main(int argc, char **argv)
{
    WCHAR command[MAX_PATH + 16]; STARTUPINFOW si; PROCESS_INFORMATION pi; DWORD code = 1; const DWORD start = GetTickCount();
    if (argc > 1 && !strcmp(argv[1], "game")) return Game();
    command[0] = L'"'; GetModuleFileNameW(NULL, command + 1, MAX_PATH); lstrcatW(command, L"\" game");
    memset(&si, 0, sizeof si); si.cb = sizeof si;
    if (!CreateProcessW(NULL, command, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, NULL, &si, &pi)) return 1;
    if (WaitForSingleObject(pi.hProcess, 60000) != WAIT_OBJECT_0)
    {
        TerminateProcess(pi.hProcess, 9); printf("FAIL two layers that change hooks at once stopped the whole process\n"); return 1;
    }
    GetExitCodeProcess(pi.hProcess, &code);
    printf(code ? "FAIL freeze turn: exit %lu\n" : "ok   two layers change 3000 hooks each at once, %lu ms\n", code ? code : GetTickCount() - start);
    return code != 0;
}

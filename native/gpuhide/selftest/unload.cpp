// SPDX-License-Identifier: GPL-3.0-or-later
// 戦国ランス（战国兰斯）, seen once in four starts: the game loads d3d9.dll to try it and lets it go while the DLL is at work in it
// on its own thread; the call went to memory that was no longer there and the game closed. Usage: unload <the DLL>
#include <windows.h>
#include <stdio.h>
int wmain(int argc, wchar_t **argv) {
 HMODULE d3d9 = LoadLibraryW(L"d3d9.dll"); if (argc < 2 || !d3d9 || !LoadLibraryW(argv[1])) { printf("FAIL cannot load the DLL\n"); return 1; }
 // long enough for its devices to come and go; then only what is kept for good counts
 Sleep(3000); FreeLibrary(d3d9); const bool kept = GetModuleHandleW(L"d3d9.dll") != NULL;
 printf("%s a graphics DLL the game lets go stays loaded while it is hooked\n", kept ? "ok  " : "FAIL"); return kept ? 0 : 1;
}

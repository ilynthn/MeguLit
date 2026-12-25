// SPDX-License-Identifier: GPL-3.0-or-later
// LateModules.h: a game held at its first window loads the DLLs of its engine only afterwards. This program is the game: its folder holds
// first.dll and second.dll (copies of any DLL), the engine is known with the first and whole with both.
#include "../LateModules.h"
#include <stdio.h>
static int Failed = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); if (!ok) Failed++; }
static volatile LONG Looks = 0, Known = 0, Whole = 0;
static bool Again()
{
	InterlockedIncrement(&Looks);
	Known = GetModuleHandleW(L"first.dll") != nullptr;
	Whole = Known && GetModuleHandleW(L"second.dll");
	return Whole != 0;
}
static bool Until(volatile LONG *what, DWORD ms) { for (DWORD t = GetTickCount(); GetTickCount() - t < ms; Sleep(10)) if (*what) return true; return *what != 0; }
int main()
{
	const std::wstring folder = LateModules::Folder();
	LateModules::Before(); LateModules::Start(Again);
	LoadLibraryW((folder + L"early.dll").c_str());
	Sleep(500);
	Check(!Looks && !LateModules::Watching, "a game that was not held is left as it was");

	wchar_t name[48]; wsprintfW(name, L"MeguLitHold-%lu", GetCurrentProcessId());
	HANDLE hold = CreateEventW(nullptr, TRUE, FALSE, name);
	LateModules::Before(); LateModules::Start(Again);
	LoadLibraryW(L"version.dll");
	Sleep(500);
	Check(!Looks, "a DLL of Windows, and one that was there from the start, are no reason to look again");
	SetEvent(hold); CloseHandle(hold);
	LoadLibraryW((folder + L"first.dll").c_str());
	Check(Until(&Known, 2000), "the engine's DLL came after the window: detection finds it");
	Check(!Whole && LateModules::Watching, "half an engine: it goes on looking");
	LoadLibraryW((folder + L"second.dll").c_str());
	Check(Until(&Whole, 2000), "the engine's other DLL is found as well");
	Sleep(200);
	Check(!LateModules::Watching && Looks <= 3, "with the engine whole nothing looks any more");
	return Failed ? 1 : 0;
}

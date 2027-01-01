// SPDX-License-Identifier: GPL-3.0-or-later
// hide.startHold (native/fontprobe/StartHold.h) lets MeguLit in at the game's first window. A game whose engine sits in DLLs of its own
// (AliceSoft System4, Light.vn, Luca System) often loads them only after that window: engine detection has then looked at a program
// without its engine, and found none or half of it. So for a held game the DLLs of the game's own folder are watched while it starts,
// and once the ones that came have been in for a moment, detection looks again. A game that was not held is left as it was.
#pragma once
#include <windows.h>
#include <tlhelp32.h>
#include <set>
#include <string>

namespace LateModules
{
	const DWORD Every = 50, Settled = 150, Most = 30000; // ms: how often it looks, how long nothing new came, how long a game starts
	static bool (*Again)();                              // detection once more; true: nothing is left to find
	static volatile LONG Watching = 0;

	inline bool Held()
	{
		// not through user32's formatting: the text hooks listen to it, and the name was read as a line of the game
		const std::wstring name = L"MeguLitHold-" + std::to_wstring(GetCurrentProcessId());
		HANDLE hold = OpenEventW(SYNCHRONIZE, FALSE, name.c_str());
		if (hold)
			CloseHandle(hold);
		return hold != nullptr;
	}
	inline std::wstring Folder()
	{
		wchar_t path[MAX_PATH] = {};
		GetModuleFileNameW(nullptr, path, MAX_PATH - 1);
		std::wstring f(path);
		return f.substr(0, f.rfind(L'\\') + 1);
	}
	// adds the loaded DLLs of the game's folder and of the folders in it; true: one of them was not there before
	inline bool Look(const std::wstring &folder, std::set<HMODULE> &seen)
	{
		bool more = false;
		HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, GetCurrentProcessId());
		if (snap == INVALID_HANDLE_VALUE)
			return false;
		MODULEENTRY32W m = {sizeof m};
		for (BOOL ok = Module32FirstW(snap, &m); ok; ok = Module32NextW(snap, &m))
			if (!_wcsnicmp(m.szExePath, folder.c_str(), folder.size()))
				more |= seen.insert(m.hModule).second;
		CloseHandle(snap);
		return more;
	}
	static std::set<HMODULE> Seen;
	static DWORD WINAPI Watch(void *)
	{
		const std::wstring folder = Folder();
		const DWORD from = GetTickCount();
		DWORD last = 0;
		bool more = false;
		for (; GetTickCount() - from < Most; Sleep(Every))
		{
			if (Look(folder, Seen))
				more = true, last = GetTickCount();
			if (!more || GetTickCount() - last < Settled)
				continue;
			more = false;
			if (Again())
				break;
		}
		InterlockedExchange(&Watching, 0);
		return 0;
	}
	// before detection looks for the first time: what is loaded now is what it sees
	inline void Before()
	{
		if (Held() && !Watching)
			Look(Folder(), Seen);
	}
	// after it, with something left to find
	inline void Start(bool (*again)())
	{
		if (!Held() || InterlockedExchange(&Watching, 1))
			return;
		Again = again;
		if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr))
			CloseHandle(t);
		else
			InterlockedExchange(&Watching, 0);
	}
}

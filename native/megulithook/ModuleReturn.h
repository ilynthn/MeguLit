// SPDX-License-Identifier: GPL-3.0-or-later
// A game may take a DLL of its own out and load it once more while it runs (an engine that starts over for its title screen). The jumps
// written into it are gone then, and nothing of the game was read or hidden any more until it was closed. Windows tells when a module
// comes and goes (LdrRegisterDllNotification); a module that comes back, at the same address or at another one, gets the hooks it had
// (MH_ModuleOut, MH_ModuleIn) before any code of it runs, and the functions of it that an engine's layer calls are found in it again
// (Follow). What a hook is and does stays as it was: nothing is hooked that was not. Breakpoint hooks are not covered.
#pragma once
#include <windows.h>
#include <cwctype>
#include "MinHook.h"

namespace ModuleReturn
{
	// told under the loader's lock: a thread of its own says it (Report)
	struct Said { LONG set; UINT back, failed; uintptr_t base; wchar_t name[64]; };
	const LONG Room = 32, MostFollowed = 64;
	static Said Ring[Room];
	static volatile LONG Put = 0, Running = 0;
	static HANDLE Wake = nullptr;
	struct Followed { void **at; volatile LONG *returned; UINT64 module; SIZE_T rva; };
	static Followed List[MostFollowed];
	static volatile LONG Follows = 0;

	struct Name { USHORT length, most; PWSTR text; };
	struct Data { ULONG flags; const Name *full, *base; void *at; ULONG size; };
	typedef VOID(CALLBACK *Listener)(ULONG, const Data *, void *);

	// a pointer to a function of a module: it goes where the module goes. `returned` is set when that happened (before the module runs)
	inline void Follow(void **at, volatile LONG *returned)
	{
		for (LONG i = 0; i < Follows; i++)
			if (List[i].at == at)
				return;
		if (Follows >= MostFollowed)
			return;
		List[Follows] = Followed{at, returned, 0, 0};
		InterlockedIncrement(&Follows);
	}
	// the module's name, its size and the time its linker wrote into it; 0: its header cannot be read
	static UINT64 Which(const Data &d)
	{
		UINT64 h = 14695981039346656037ull;
		for (size_t i = 0; i < d.base->length / sizeof(wchar_t); i++)
			h = (h ^ towlower(d.base->text[i])) * 1099511628211ull;
		__try
		{
			const IMAGE_NT_HEADERS *nt = (const IMAGE_NT_HEADERS *)((const BYTE *)d.at + ((const IMAGE_DOS_HEADER *)d.at)->e_lfanew);
			h = (h ^ nt->FileHeader.TimeDateStamp) * 1099511628211ull;
			h = (h ^ nt->OptionalHeader.AddressOfEntryPoint) * 1099511628211ull;
		}
		__except (EXCEPTION_EXECUTE_HANDLER)
		{
			return 0;
		}
		h = (h ^ d.size) * 1099511628211ull;
		return h ? h : 1;
	}
	static VOID CALLBACK Heard(ULONG reason, const Data *d, void *)
	{
		if (!d || !d->base || !d->at || (reason != 1 && reason != 2))
			return;
		const LONG n = Follows;
		if (reason == 2)
		{
			const UINT64 which = Which(*d);
			MH_ModuleOut(d->at, d->size, which);
			for (LONG i = 0; i < n; i++)
			{
				const SIZE_T rva = (SIZE_T)((BYTE *)*List[i].at - (BYTE *)d->at);
				if (*List[i].at >= d->at && rva < d->size)
					List[i].module = which, List[i].rva = rva;
			}
			return;
		}
		UINT failed = 0;
		const UINT64 which = Which(*d);
		const UINT back = MH_ModuleIn(d->at, d->size, which, &failed);
		for (LONG i = 0; i < n; i++)
			if (which && List[i].module == which)
			{
				*List[i].at = (BYTE *)d->at + List[i].rva;
				List[i].module = 0;
				if (List[i].returned)
					InterlockedExchange(List[i].returned, 1);
			}
		if (!back && !failed)
			return;
		Said &s = Ring[(InterlockedIncrement(&Put) - 1) % Room];
		s.back = back;
		s.failed = failed;
		s.base = (uintptr_t)d->at;
		size_t len = d->base->length / sizeof(wchar_t);
		len = len < 63 ? len : 63;
		memcpy(s.name, d->base->text, len * sizeof(wchar_t));
		s.name[len] = 0;
		InterlockedExchange(&s.set, 1);
		SetEvent(Wake);
	}
	static DWORD WINAPI Report(void *tell)
	{
		for (LONG next = 0;; next++)
		{
			Said &s = Ring[next % Room];
			while (!InterlockedExchange(&s.set, 0))
				WaitForSingleObject(Wake, INFINITE);
			((void (*)(const Said &))tell)(s);
		}
	}
	// once in a process, after MH_Initialize and before the first hook
	inline void Start(void (*tell)(const Said &))
	{
		if (InterlockedExchange(&Running, 1))
			return;
		typedef LONG(NTAPI * Register)(ULONG, Listener, void *, void **);
		auto reg = (Register)GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "LdrRegisterDllNotification");
		void *cookie = nullptr;
		Wake = CreateEventW(nullptr, FALSE, FALSE, nullptr);
		if (!reg || !Wake || reg(0, Heard, nullptr, &cookie))
			return;
		if (HANDLE t = CreateThread(nullptr, 0, Report, (void *)tell, 0, nullptr))
			CloseHandle(t);
	}
}


#include <climits>
#include "MinHook.h"
#include "MeguLitSafeUnhook.h"
#include "MeguLitCrashWitness.h"
#include "lunarpc.h"
#include "../../fileversion.hpp"
void HIJACK();
extern bool MeguLitRehijack;
bool detachall();
void veh_release_late();
/* MeguLit: set once every hook was removed safely and MinHook uninitialized, right before the DLL unloads itself */
static bool SafelyDetached = false;
#if EMUADD_MAP_MULTI
std::unordered_map<uint32_t, std::pair<JITTYPE, std::set<uintptr_t>>> emuaddr2jitaddr;
#else
std::unordered_map<uint32_t, std::pair<JITTYPE, uintptr_t>> emuaddr2jitaddr;
#endif
std::unordered_map<uintptr_t, std::pair<JITTYPE, uint32_t>> jitaddr2emuaddr;
std::mutex maplock;
std::vector<HookParam> JIT_HP_Records;
std::mutex JIT_HP_Records_lock;
HMODULE hLUNAHOOKDLL;
WinMutex viewMutex;
CommonSharedMem *commonsharedmem;
std::vector<std::wstring> checkFileHelperVector;
Synchronized<std::map<uint32_t, std::pair<std::string, HookParam>>> delayinserthook;
AutoHandle<> hookPipe = INVALID_HANDLE_VALUE;
namespace
{
	AutoHandle<> mappedFile = INVALID_HANDLE_VALUE,
				 mappedFile3 = INVALID_HANDLE_VALUE;
	TextHook (*hooks)[MAX_HOOK];
	volatile LONG currentHook = 0;
}

namespace Msg
{
#define vhostinfoA(_type, cp)                                                        \
	{                                                                                \
		va_list args;                                                                \
		va_start(args, text);                                                        \
		char buf[MESSAGE_SIZE];                                                      \
		vsnprintf(buf, MESSAGE_SIZE, text, args);                                    \
		va_end(args);                                                                \
		rpc::call<rpc::Id::NotifyText>(hookPipe, _type, (UINT)cp, std::string(buf)); \
	}

#define vhostinfoW(_type)                                                    \
	{                                                                        \
		va_list args;                                                        \
		va_start(args, text);                                                \
		wchar_t buf[MESSAGE_SIZE];                                           \
		_vsnwprintf_s(buf, MESSAGE_SIZE, _TRUNCATE, text, args);             \
		va_end(args);                                                        \
		rpc::call<rpc::Id::NotifyTextW>(hookPipe, _type, std::wstring(buf)); \
	}

#define definefunction(funcname, type)             \
	template <>                                    \
	void funcname<char>(LPCSTR text, ...)          \
		vhostinfoA(type, CP_UTF8);                 \
	template <>                                    \
	void funcname<wchar_t>(LPCWSTR text, ...)      \
		vhostinfoW(type);                          \
	void funcname(UINT codepage, LPCSTR text, ...) \
		vhostinfoA(type, codepage);

	definefunction(Log, HOSTINFO::Console);
	definefunction(Warning, HOSTINFO::Warning);
	definefunction(EmuConnected, HOSTINFO::EmuConnected);
	definefunction(EmuWarning, HOSTINFO::EmuWarning);
	definefunction(EngineType, HOSTINFO::EngineType);
	void EmuGameInfo(const char *id, const char *title, const char *version)
	{
		rpc::call<rpc::Id::NotifyEmuGameInfo>(hookPipe, std::string(id), std::string(title), std::string(version ? version : ""));
	}

#undef definefunction
#undef vhostinfoW
#undef vhostinfoA
}

void Send_I18N_Keys()
{
	for (auto &[_en, data] : TR.get_hook())
	{
		rpc::call<rpc::Id::RequestI18N>(hookPipe, _en, std::string(data.raw()));
	}
}
void registerHookRpcHandlers()
{
	rpc::on<rpc::Id::RespondI18N>([](LANG_STRINGS_HOOK enum_, std::string result)
								  { TR.get_hook()[enum_].set(std::move(result)); });
	auto insertnewhook = [](std::wstring hcode)
	{
		static int userHooks = 0;
		if (auto hp = HookCode::Parse(hcode))
			NewHook(hp.value(), ("UserHook" + std::to_string(userHooks += 1)).c_str());
		else
			Msg::Warning(TR[INVALIDHOOKCODE]);
	};
	rpc::on<rpc::Id::InsertHook>(insertnewhook);
	rpc::on<rpc::Id::InsertPCHooks>([](int which)
									{
		if (which == 0)
			PcHooks::hookGdiGdiplusD3dxFunctions();
		else if (which == 1)
			PcHooks::hookOtherPcFunctions(); });
	rpc::on<rpc::Id::QueryI18N>(Send_I18N_Keys);
	rpc::on<rpc::Id::RemoveHook>([](uint64_t address)
								 { RemoveHook(address, 0); });
	rpc::on<rpc::Id::FindHook>([](SearchParam sp)
							   {
		if (*sp.text)
			SearchForText(sp.text, sp.codepage);
		else
			SearchForHooks(sp); });
	rpc::on<rpc::Id::SetDetectedCodepage>([](DWORD codepage, uint64_t hpaddress)
										  {
		for (auto &hook : *hooks)
			if (abs((long long)(hook.address - hpaddress)) <= 0)
			{
				if (!hook.hp.detectedCodepage)
					hook.hp.detectedCodepage = codepage;
				break;
			} });
}
static void ParseCommand(HANDLE hostPipe, bool &running)
{
	DWORD count = 0;
	static BYTE buffer[PIPE_BUFFER_SIZE] = {};
	if (!running)
		return;
	if (!ReadFile(hostPipe, buffer, PIPE_BUFFER_SIZE, &count, nullptr))
	{
		running = false;
		return;
	}
	if (rpc::dispatch(buffer, count) == (uint32_t)rpc::Id::Detach)
		running = false;
}
void CommunicationInitialize(HANDLE hostPipe, HANDLE hookPipe, bool &running)
{
	// 1. hook->host
	// WORD[4] version
	// GUID
	DWORD count;
	WriteFile(hookPipe, LUNA_VERSION, sizeof(LUNA_VERSION), &count, nullptr);
	WriteFile(hookPipe, &compatible_sig, sizeof(compatible_sig), &count, nullptr);
	// 2. checkFile
	// host->currentpath
	// hook->list files
	auto currpath = std::filesystem::current_path().wstring();
	int size = currpath.size();
	WriteFile(hookPipe, &size, 4, &count, nullptr);
	WriteFile(hookPipe, currpath.c_str(), 2 * currpath.size(), &count, nullptr);
	// A broken pipe leaves the old length in size. Only publish a complete
	// directory listing, and replace the previous host's list on reconnect.
	std::vector<std::wstring> files;
	auto readExact = [&](void *data, DWORD bytes)
	{
		running = ReadFile(hostPipe, data, bytes, &count, nullptr) && count == bytes;
		return running;
	};
	while (true)
	{
		if (!readExact(&size, sizeof(size)))
			return;
		if (size == -1)
			break;
		/* 2026-12-26 (Unity games started from MeguLit's own folder, data/unity-shadow, their data folder a junction to the game's; also any
		   game folder with such a link to another drive): the host names a file by its way from the game's folder, and from one drive to
		   another there is none. It says so with a length of 0 and an empty message, and the hook left at every connection */
		if (size == 0)
		{
			wchar_t none;
			running = ReadFile(hostPipe, &none, sizeof(none), &count, nullptr) && count == 0;
			if (!running)
				return;
			continue;
		}
		// A Windows path's UTF-16 byte length must fit in a USHORT.
		if (size < 0 || size > USHRT_MAX / sizeof(wchar_t))
		{
			running = false;
			return;
		}
		std::wstring fname(size, L'\0');
		if (!readExact(fname.data(), static_cast<DWORD>(fname.size() * sizeof(wchar_t))))
			return;
		files.push_back(std::move(fname));
	}
	// 3. hook->host && host->hook
	// i18n key & result
	for (auto &[_en, data] : TR.get_hook())
	{
		rpc::call<rpc::Id::RequestI18N>(hookPipe, _en, std::string(data.raw()));
		ParseCommand(hostPipe, running);
		if (!running)
			return;
	}
	checkFileHelperVector.swap(files);
	rpc::call<rpc::Id::NotifyPreparedOK>(hookPipe);
}
/* MeguLit 2026-11-19: the hook DLL may unload only when no thread runs in it, in a hook stub (they live in the hooks
   array) or in a trampoline that was kept; checked with every other thread suspended at once (MeguLitSafeUnhook.h) */
static bool SafeToUnload()
{
	/* #468 (寒蝉 rig dump 2026-11-20): the all-at-once check suspended every game thread and then waited in GetThreadContext for one that
	   could not reach suspension (a thread in the kernel, waiting on a lock a suspended thread held); the game stayed frozen and no
	   later host could connect. The DLL no longer unloads after its host goes: it stays with every hook off and waits for the next
	   host (which runs engine detection again, MeguLitRehijack). No thread is ever suspended on this path. */
	return false;
}
void MeguLitArtemisBeforeDetach();
void MeguLitUiHideBeforeDetach();
void MeguLitUiHideAttached();
#ifdef _WIN64
void MeguLitYuzuBeforeDetach();
void MeguLitVita3kBeforeDetach(); /* Vita3kEngine.cpp */
void MeguLitPcsx2BeforeDetach();  /* Pcsx2Engine.cpp */
#endif
void MeguLitPpssppBeforeDetach(); /* PpssppEngine.cpp (32-bit and 64-bit) */
#ifndef _WIN64
void MeguLitYurisBeforeDetach(); /* Yuris.cpp */
void MeguLitCatSystemBeforeDetach(); /* CatSystem.cpp */
#endif
DWORD WINAPI Pipe(LPVOID)
{
	MeguLitCrash::Arm(); /* MeguLitCrashWitness.h: a crash in the game leaves its place and a dump (not from DllMain) */
	registerHookRpcHandlers();
	for (bool running = true; running; hookPipe = INVALID_HANDLE_VALUE)
	{
		AutoHandle<> hostPipe = INVALID_HANDLE_VALUE;

		while (!hostPipe || !hookPipe)
		{
			// WinMutex connectionMutex(CONNECTING_MUTEX, &allAccess);
			// std::scoped_lock lock(connectionMutex);
			WaitForSingleObject(AutoHandle<>(CreateEventW(&allAccess, FALSE, FALSE, (std::wstring(PIPE_AVAILABLE_EVENT) + std::to_wstring(GetCurrentProcessId())).c_str())), INFINITE);
			hostPipe = CreateFileW((std::wstring(HOST_PIPE) + std::to_wstring(GetCurrentProcessId())).c_str(), GENERIC_READ | FILE_WRITE_ATTRIBUTES, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
			hookPipe = CreateFileW((std::wstring(HOOK_PIPE) + std::to_wstring(GetCurrentProcessId())).c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
		}
		DWORD mode = PIPE_READMODE_MESSAGE;
		SetNamedPipeHandleState(hostPipe, &mode, NULL, NULL);

		bool ready = true;
		CommunicationInitialize(hostPipe, hookPipe, ready);
		if (!ready)
			continue;
		HIJACK();
		MeguLitUiHideAttached();
		host_connected = true;
		while (running)
			ParseCommand(hostPipe, running);
		MeguLitArtemisBeforeDetach(); /* ArtemisBody.h: the hidden dialogue layer gets its alpha back first */
		MeguLitUiHideBeforeDetach(); /* Il2cppUiHide.h (UnityEngine.cpp): renderers hidden at alpha 0 get their alpha back first */
#ifdef _WIN64
		MeguLitYuzuBeforeDetach(); /* YuzuGuestText.h (YuzuEngine.cpp): guest strings blanked by the yuzu hook get their text back */
		MeguLitVita3kBeforeDetach();
		MeguLitPcsx2BeforeDetach();
#endif
		MeguLitPpssppBeforeDetach();
#ifndef _WIN64
		MeguLitYurisBeforeDetach(); /* YurisRedraw.h: the message drawn blank is drawn again as the game wrote it */
		MeguLitCatSystemBeforeDetach(); /* CS2Plane.h: the same for a line the text plane holds as blanks */
#endif
		/* nobody listens from here on: every engine's layer (EngineBodyControl.h) gives its line back at its next look. It used to be said
		   only when all hooks were out, each of which may wait two seconds for the game's threads */
		host_connected = false;
	}

	if (dont_detach)
	{
		return Pipe(0);
	}
	else
	{
		/* MeguLit 2026-11-19: MH_Uninitialize used to run first and free every trampoline under the game's threads,
		   then the DLL unloaded while they could still be in its code (the host detaches whenever MeguLit's bridge
		   stops). Every hook is now removed through the safe flow first; the DLL unloads only when no thread is inside
		   it, otherwise it stays loaded with its hooks off and waits for the next host, like dont_detach above. */
		isDetachClear = true;
		for (auto &hook : *hooks)
			hook.Clear();
		detachall();
		/* the witness goes first (a filter set after it keeps the DLL loaded), then the check sees no thread in it;
		   staying loaded, Pipe(0) arms it again */
		bool witnessOff = MeguLitCrash::Release();
		if (witnessOff && SafeToUnload())
		{
			SafelyDetached = true;
			MH_Uninitialize();
			veh_release_late();
			FreeLibraryAndExitThread((HMODULE)&__ImageBase, 0);
		}
		isDetachClear = false;
		/* every hook was removed above: the next host gets the engine hooks again (enginecontrol.cpp HIJACK) */
		MeguLitRehijack = true;
		return Pipe(0);
	}
}

void TextOutput(const ThreadParam &tp, const HookParam &hp, TextOutput_T *buffer, int len)
{
	if (!len)
		return;
	buffer->tp = tp;
	buffer->hp = hp;
	rpc::call<rpc::Id::OutputText>(hookPipe, rpc::RpcBlob{(BYTE *)buffer, (uint32_t)(sizeof(TextOutput_T) + len)});
}

void NotifyHookRemove(uint64_t addr, LPCSTR name)
{
	if (name)
		Msg::Log(TR[REMOVING_HOOK], name);
	rpc::call<rpc::Id::NotifyHookRemoved>(hookPipe, addr);
}
void NotifyHookInserting(uint64_t addr, wchar_t hookcode[])
{
	rpc::call<rpc::Id::NotifyHookInserting>(hookPipe, addr, std::wstring(hookcode));
}
BOOL WINAPI DllMain(HINSTANCE hModule, DWORD fdwReason, LPVOID lpReserved)
{
	switch (fdwReason)
	{
	case DLL_PROCESS_ATTACH:
	{
		hLUNAHOOKDLL = hModule;
		viewMutex = WinMutex(ITH_HOOKMAN_MUTEX_ + std::to_wstring(GetCurrentProcessId()), &allAccess);
		if (GetLastError() == ERROR_ALREADY_EXISTS)
			return FALSE;
		DisableThreadLibraryCalls(hModule);

		auto createfm = [](AutoHandle<> &handle, void **ptr, DWORD sz, const std::wstring &name)
		{
			handle = CreateFileMappingW(INVALID_HANDLE_VALUE, &allAccess, PAGE_EXECUTE_READWRITE, 0, sz, name.c_str());
			*ptr = MapViewOfFile(handle, FILE_MAP_ALL_ACCESS | FILE_MAP_EXECUTE, 0, 0, sz);
			memset(*ptr, 0, sz);
		};
		hooks = (decltype(hooks))new TextHook[MAX_HOOK];
		VirtualProtect((LPVOID)hooks, sizeof(TextHook) * MAX_HOOK, PAGE_EXECUTE_READWRITE, DUMMY);
		createfm(mappedFile3, (void **)&commonsharedmem, sizeof(CommonSharedMem), EMBED_SHARED_MEM + std::to_wstring(GetCurrentProcessId()));

		MH_Initialize();

		// https://stackoverflow.com/questions/331536/windows-threading-beginthread-vs-beginthreadex-vs-createthread-c
		// CreateThread is part of kernel32.dll (a DLL that all processes have already loaded into memory by the time any user DLLs are brought in), it is among a very small set of functions that are safe to call from DllMain (...). _beginthreadex offers no guarantee of safety and I would imagine the fact that it implicitly requires the Visual C++ runtime to be initialized will be the source of deadlocks if you attempt to do this from DllMain.
		CloseHandle(CreateThread(nullptr, 0, Pipe, nullptr, 0, nullptr)); // Using std::thread here = deadlock
	}
	break;
	case DLL_PROCESS_DETACH:
	{
		/* MeguLit 2026-11-19: no hook work here. The loader lock is held, so nothing may suspend threads or wait
		   (MinHook's disable suspends every thread). At process exit (lpReserved set) the other threads are already
		   gone and nothing needs freeing. The unload from Pipe comes after every hook was removed safely and MinHook
		   was uninitialized; any other unload with hooks still on cannot be made safe here, and freeing their stubs
		   would only add to it. */
		if (lpReserved) /* process exit: the crash witness notes it, so an exception from here on is part of the exit */
			MeguLitCrash::NoteExit();
		if (lpReserved || !SafelyDetached)
			break;
		delete[] hooks;
		UnmapViewOfFile(commonsharedmem);
	}
	break;
	}
	return TRUE;
}
int HookStrLen(HookParam *hp, BYTE *data)
{
	if (data == 0)
		return 0;

	if (hp->type & CODEC_UTF16)
		return wcsnlen((wchar_t *)data, TEXT_BUFFER_SIZE) * 2;
	else if (hp->type & CODEC_UTF32)
		return strnlenEx((char32_t *)data, TEXT_BUFFER_SIZE) * 4;
	else
		return strnlen((char *)data, TEXT_BUFFER_SIZE);
}
void jitaddrclear()
{
	{
		std::lock_guard _(maplock);
		emuaddr2jitaddr.clear();
		jitaddr2emuaddr.clear();
	}
	{
		std::lock_guard __(JIT_HP_Records_lock);
		JIT_HP_Records.clear();
	}
}
void jitaddraddr(uint32_t em_addr, uintptr_t jitaddr, JITTYPE jittype)
{
	std::lock_guard _(maplock);
#if EMUADD_MAP_MULTI
	if (emuaddr2jitaddr.find(em_addr) == emuaddr2jitaddr.end())
		emuaddr2jitaddr[em_addr] = {jittype, {}};
	emuaddr2jitaddr[em_addr].second.insert(jitaddr);
#else
	emuaddr2jitaddr[em_addr] = {jittype, jitaddr};
#endif
	jitaddr2emuaddr[jitaddr] = {jittype, em_addr};
}
bool NewHook_1(HookParam &hp, LPCSTR lpname, bool silentlyfail = false)
{
	/* MeguLit 2026-12-25: hooks are inserted from several threads at once (the engine's own, the pipe's, a hide's watcher). The slot is
	   this call's alone: with the shared counter read again below, two inserts took one slot, one of them freed the text buffer the
	   other's live hook went on writing to, and the game ended with a corrupted heap (0xc0000374) */
	const LONG slot = InterlockedIncrement(&currentHook);
	if (slot >= MAX_HOOK)
	{
		Msg::Log(TR[TOO_MANY_HOOKS]);
		return false;
	}
	if (lpname && *lpname)
		strncpy_s(hp.name, lpname, HOOK_NAME_SIZE - 1);

	wcscpy_s(hp.hookcode, HOOKCODE_LEN, HookCode::Generate(hp, GetCurrentProcessId()).c_str());
	if (!(*hooks)[slot].Insert(hp))
	{
		if (!silentlyfail)
			Msg::Log(TR[InsertHookFailed], WideStringToString(hp.hookcode).c_str());
		(*hooks)[slot].Clear();
		return false;
	}
	else
	{
		if (hp.emu_addr)
		{
			Msg::Log("%08X => %p", hp.emu_addr, (uintptr_t)hp.address);
			std::lock_guard __(JIT_HP_Records_lock);
			JIT_HP_Records.push_back(hp);
		}
		NotifyHookInserting(hp.address, hp.hookcode);
		return true;
	}
}
void delayinsertadd(HookParam hp, std::string name)
{
	delayinserthook->insert(std::make_pair(hp.emu_addr, std::make_pair(name, hp)));
	Msg::Log(TR[INSERTING_HOOK], name.c_str(), hp.emu_addr);
}
void delayinsertNewHook(uint32_t em_address)
{
	auto &&_delayinserthook = delayinserthook.Acquire();
	if (_delayinserthook->find(em_address) == _delayinserthook->end())
		return;
	auto h = _delayinserthook->at(em_address);
	_delayinserthook->erase(em_address);
	NewHook(h.second, h.first.c_str());
}
#ifdef _WIN64
bool PCSX2_UserHook_delayinsert(uint32_t);
bool RPCS3_UserHook_insert(HookParam hp, LPCSTR name, std::function<bool(HookParam hp, LPCSTR)>);
#endif
bool NewHook_2(HookParam hp, LPCSTR name, bool silentlyfail = false)
{
	if (hp.address || hp.jittype == JITTYPE::PC)
		return NewHook_1(hp, name, silentlyfail);
	if (hp.jittype == JITTYPE::UNITY)
	{
		auto spls = strSplit(hp.function, ":");
		if (spls.size() != 5)
		{
			Msg::Log("invalid");
			return false;
		}
		int argcount;
		try
		{
			argcount = std::stoi(spls[4]);
		}
		catch (...)
		{
			argcount = -1;
		}
		hp.address = (decltype(hp.address))(g_monoil2cpp ? g_monoil2cpp->get_method_pointer(spls[0].c_str(), spls[1].c_str(), spls[2].c_str(), spls[3].c_str(), argcount, false) : 0);

		if (!hp.address)
		{
			Msg::Log("not find");
			return false;
		}
		return NewHook_1(hp, name, silentlyfail);
	}
	std::lock_guard _(maplock);
// 下面的是手动插入
#ifdef _WIN64
	if (hp.jittype == JITTYPE::PCSX2)
	{
		if (hp.type & DIRECT_READ)
		{
			hp.address = PCSX2Types::emu_addr(hp.emu_addr);
			return NewHook_1(hp, name, silentlyfail);
		}
		else if (PCSX2_UserHook_delayinsert(hp.emu_addr))
			return true;
		else if (!emuaddr2jitaddr.count(hp.emu_addr))
		{
			delayinsertadd(hp, name);
			return true;
		}
	}
	else if (hp.jittype == JITTYPE::RPCS3)
	{
		if (hp.type & DIRECT_READ)
		{
			hp.address = RPCS3::emu_addr(hp.emu_addr);
			return NewHook_1(hp, name, silentlyfail);
		}
		else
		{
			return RPCS3_UserHook_insert(hp, name, [=](auto _, auto _2)
										 { return NewHook_1(_, _2, silentlyfail); });
		}
	}
	else
#endif
	{
		if (!emuaddr2jitaddr.count(hp.emu_addr))
		{
			delayinsertadd(hp, name);
			return true;
		}
	}
	strcpy_s(hp.function, ARRAYSIZE(hp.function), "");
	wcscpy_s(hp.module, ARRAYSIZE(hp.module), L"");
	hp.type &= ~MODULE_OFFSET;

	hp.jittype = emuaddr2jitaddr[hp.emu_addr].first;
#if EMUADD_MAP_MULTI
	bool succ = false;
	for (auto addr : emuaddr2jitaddr[hp.emu_addr].second)
	{
		hp.address = addr;
		succ |= NewHook_1(hp, name, silentlyfail);
	}
	return succ;
#else
	hp.address = emuaddr2jitaddr[hp.emu_addr].second;
	return NewHook_1(hp, name, silentlyfail);
#endif
}

bool NewHook(HookParam hp, LPCSTR name)
{
	auto retry = (!(hp.type & BREAK_POINT)) && (!(hp.type & INLINE_HOOK)) && commonsharedmem->tryvehhook;
	if (NewHook_2(hp, name, retry))
		return true;
	if (!retry)
		return false;
	hp.type |= BREAK_POINT;
	return NewHook_2(hp, name);
}
/* enginecontrol.cpp: the hooks put in between two moments, taken out again once the game's engine is known after all */
LONG MeguLitHookSlot() { return currentHook; }
void MeguLitDropHooks(LONG after, LONG last)
{
	for (LONG slot = after + 1; slot <= last && slot < MAX_HOOK; slot++)
		(*hooks)[slot].Clear();
}
/* Leaf.cpp: a line the game sets without going past the hook that reads it (a loaded save) */
extern void (*MeguLitSend)(TextHook *hook, hook_context *context); /* texthook.cc */
void MeguLitSendTo(uint64_t address, hook_context *context)
{
	for (auto &hook : *hooks)
		if (address && hook.address == address)
			return MeguLitSend ? MeguLitSend(&hook, context) : void();
}
void RemoveHook(uint64_t addr, int maxOffset)
{
	for (auto &hook : *hooks)
		if (abs((long long)(hook.address - addr)) <= maxOffset)
			return hook.Clear();
}
std::wstring LoadResCharSet(LPCWSTR pszResID)
{
	return strReplace(strReplace(StringToWideString(LoadResData(pszResID, L"CHARSET")), L"\r"), L"\n");
}
std::string LoadResData(LPCWSTR pszResID, LPCWSTR _type)
{
	HMODULE hModule = hLUNAHOOKDLL;
	HRSRC hRsrc = ::FindResourceW(hModule, pszResID, _type);
	if (!hRsrc)
		return "";
	DWORD len = SizeofResource(hModule, hRsrc);
	BYTE *lpRsrc = (BYTE *)LoadResource(hModule, hRsrc);
	if (!lpRsrc)
		return "";
	HGLOBAL m_hMem = GlobalAlloc(GMEM_FIXED, len);
	BYTE *pmem = (BYTE *)GlobalLock(m_hMem);
	memcpy(pmem, lpRsrc, len);
	auto data = std::string((char *)pmem, len);
	GlobalUnlock(m_hMem);
	GlobalFree(m_hMem);
	FreeResource(lpRsrc);
	return data;
}
bool is_memory_readable_ex(void *ptr, size_t size)
{
	if (!ptr)
		return false;

	MEMORY_BASIC_INFORMATION mbi = {};
	SIZE_T result = VirtualQuery(ptr, &mbi, sizeof(mbi));

	if (result == 0)
	{
		return false;
	}
	if (mbi.State != MEM_COMMIT)
	{
		return false;
	}
	DWORD readable_protections = PAGE_READONLY | PAGE_READWRITE |
								 PAGE_EXECUTE_READ | PAGE_EXECUTE_READWRITE |
								 PAGE_WRITECOPY | PAGE_EXECUTE_WRITECOPY;
	if (mbi.Protect & PAGE_NOACCESS)
	{
		return false;
	}
	return (mbi.Protect & readable_protections) != 0 &&
		   mbi.RegionSize >= size;
}

std::optional<version_t> queryversion()
{
	wchar_t fileName[MAX_PATH];
	GetModuleFileNameW(NULL, fileName, MAX_PATH);
	DWORD dwHandle;
	DWORD dwSize = GetFileVersionInfoSizeW(fileName, &dwHandle);
	if (dwSize == 0)
	{
		return {};
	}
	return QueryVersion(fileName);
}

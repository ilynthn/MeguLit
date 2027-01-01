// SPDX-License-Identifier: GPL-3.0-or-later
// ModuleReturn.h: a game unloads a DLL of its own and loads it again. The hooks in it stand again, at the same address and at another
// one, and what was asked of them meanwhile holds. `--before`: without the notification, as it was (must fail).
#include "../ModuleReturn.h"
#include <stdio.h>
#include <string.h>
#include <string>
static int Failed = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "ok  " : "FAIL", what); if (!ok) Failed++; }
typedef int(__cdecl *Say)(int);
typedef int(__cdecl *Plain)();
static Say SayNext; static Plain BeginNext, Counted;
static volatile LONG Heard = 0, Begun = 0, Returned = 0, Told = 0;
static int __cdecl OnSay(int v) { Heard++; return SayNext(v) + 1000; }
static int __cdecl OnBegin() { Begun++; return BeginNext(); }
static std::wstring Folder;
static HMODULE Load(const wchar_t *name) { return LoadLibraryW((Folder + name).c_str()); }
static void *At(HMODULE m, const char *name) { return (void *)GetProcAddress(m, name); }
int main(int argc, char **argv)
{
	wchar_t self[MAX_PATH]; GetModuleFileNameW(nullptr, self, MAX_PATH); Folder = self; Folder.resize(Folder.rfind(L'\\') + 1);
	MH_Initialize();
	if (argc < 2 || strcmp(argv[1], "--before")) ModuleReturn::Start([](const ModuleReturn::Said &s) { Told += s.back; });
	HMODULE game = Load(L"game.dll");
	void *const say = At(game, "Say"), *const begin = At(game, "Begin");
	Counted = (Plain)At(game, "Counted"); ModuleReturn::Follow((void **)&Counted, &Returned);
	MH_CreateHook(say, (void *)&OnSay, (void **)&SayNext); MH_EnableHook(say);
	MH_CreateHook(begin, (void *)&OnBegin, (void **)&BeginNext); MH_EnableHook(begin);
	Check(((Say)say)(1) == 1002 && ((Plain)begin)() == 101 && Heard == 1 && Begun == 1, "the hooks stand");
	void *keep[4] = {};
	for (int round = 0; round < 3; round++)
	{
		const HMODULE was = game;
		FreeLibrary(game);
		if (round) keep[round] = VirtualAlloc((void *)was, 0x1000, MEM_RESERVE, PAGE_NOACCESS);
		game = Load(L"game.dll"); Heard = Begun = 0;
		Check(round ? game != was : game != nullptr, round ? "the DLL is loaded again at another address" : "the DLL is loaded again");
		Say s = (Say)At(game, "Say"); Plain b = (Plain)At(game, "Begin");
		if (!game || s(1) != 1002 || Heard != 1) { Check(false, "its hook stands again, the game's own function behind it"); return 1; }
		Check(b() == 101 && Begun == 1, "so does one whose first instruction goes by distance");
		Check(Returned && Counted() == 1, "what MeguLit calls in it is found in the new one");
		Returned = 0;
	}
	// taken off while it is away, by the address the caller has
	FreeLibrary(game); Check(MH_DisableHook(say) == MH_OK, "a hook is switched off while its DLL is away");
	game = Load(L"game.dll"); Heard = 0;
	Check(((Say)At(game, "Say"))(1) == 2 && !Heard, "and stays off when the DLL is back");
	Check(MH_EnableHook(say) == MH_OK && ((Say)At(game, "Say"))(1) == 1002, "switched on again it stands where the DLL is now");
	Check(MH_CreateHook(At(game, "Say"), (void *)&OnSay, nullptr) == MH_ERROR_ALREADY_CREATED, "a second hook on the same function is not made");
	FreeLibrary(game); Check(MH_RemoveHook(begin) == MH_OK && MH_RemoveHook(say) == MH_OK, "a hook is taken away while its DLL is away");
	// another DLL of the same name is another program
	HMODULE other = Load(L"other\\game.dll"); Heard = 0;
	Check(other && ((Say)At(other, "Say"))(1) == 2 && !Heard, "nothing of it is left");
	void *at = At(other, "Say"); MH_CreateHook(at, (void *)&OnSay, (void **)&SayNext); MH_EnableHook(at);
	FreeLibrary(other); game = Load(L"game.dll");
	Check(((Say)At(game, "Say"))(1) == 2 && !Heard, "another build of a DLL does not get the hooks of this one");
	Sleep(100); Check(Told >= 6, "what came back is told");
	printf(Failed ? "%d failed\n" : "MODULE RETURN SELFTEST PASSED\n", Failed);
	return Failed ? 1 : 0;
}

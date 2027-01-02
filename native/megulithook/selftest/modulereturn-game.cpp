// SPDX-License-Identifier: GPL-3.0-or-later
// A DLL of a game, for modulereturn.cpp. Calls is its own memory: a function that runs in the wrong copy does not count in this one.
#define API extern "C" __declspec(dllexport)
static volatile int Calls = 0;
#ifdef OTHER_BUILD
API const char Build[] = "2";
#else
API const char Build[] = "1";
#endif
API int Counted() { return Calls; }
API __declspec(noinline) int Say(int v) { Calls++; return v + 1; }
#ifdef _M_IX86
// its first instruction is a call, whose distance is another one wherever the DLL or the trampoline stands
API __declspec(naked) int Begin() { __asm { call Counted } __asm { add eax, 100 } __asm { ret } }
#else
// its first instruction reads the DLL's memory by its distance from it
API int Begin() { return Calls + 100; }
#endif

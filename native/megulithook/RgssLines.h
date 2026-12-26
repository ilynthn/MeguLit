// SPDX-License-Identifier: GPL-3.0-or-later
// draw.rgssLines (docs/engine-rgss.md): RPG Maker XP, VX and VX Ace. The game's scripts draw their text through the built-in
// Bitmap#draw_text of RGSS1xx/2xx/3xx.dll, so the characters, the bitmap and its window are known to the interpreter and to nobody
// else. The DLL exports RGSSEval, which runs a script in that interpreter; RgssPage.rb.h is the script.
// RGSSEval belongs to the game's own Ruby thread. The way onto it is the C function behind Bitmap#draw_text: the DLL registers it with
//   push -1 / push <function> / push offset "draw_text" / push <class> / call rb_define_method
// so the literal and the two pushes before it name the function. It is hooked, the first call after the game's Window_Message exists
// runs the script, the hook goes away again. Module, literal or registration not found, or two of them: nothing is touched.
// Opt-in: nothing is looked for until MeguLit's control file %TEMP%\MeguLit\draw\<pid>.txt says rgssLines=1. x86 only, as RGSS is.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include <string>
#include <tlhelp32.h>
#include "MinHook.h"
#include "RgssPage.rb.h"
namespace RgssLines {
typedef int(__cdecl *DrawText_t)(int argc, void *argv, void *self);
static DrawText_t Orig = nullptr;
static void *Eval = nullptr, *Hooked = nullptr;
static volatile LONG Armed = 0, Wanted = 0, Busy = 0;
static DWORD Last = 0; static int Tries = 0;
static const char Ready[] = "MEGULIT_RGSS_LINES"; // the script sets it in the environment once it is in place
static bool InPlace() { char v[4]; return GetEnvironmentVariableA(Ready, v, sizeof v) == 1 && v[0] == '1'; }
struct Part { const unsigned char *b; size_t n; bool code; };
static int Parts(HMODULE m, Part *out, int max) {
  auto base = (const unsigned char *)m; auto nt = (const IMAGE_NT_HEADERS *)(base + ((const IMAGE_DOS_HEADER *)base)->e_lfanew);
  auto sec = IMAGE_FIRST_SECTION(nt); int n = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections && n < max; i++, sec++)
    if ((sec->Characteristics & IMAGE_SCN_MEM_READ) && sec->Misc.VirtualSize > 32)
      out[n++] = {base + sec->VirtualAddress, sec->Misc.VirtualSize, (sec->Characteristics & IMAGE_SCN_MEM_EXECUTE) != 0};
  return n;
}
static unsigned Word(const unsigned char *p) { unsigned v; memcpy(&v, p, 4); return v; }
static bool InCode(const Part *parts, int n, unsigned at) {
  for (int i = 0; i < n; i++) if (parts[i].code && at - (unsigned)(uintptr_t)parts[i].b < parts[i].n) return true;
  return false;
}
// the function registered as "draw_text" with any number of arguments; 0 = none, or more than one
static unsigned FindDraw(const Part *parts, int n) {
  static const char name[] = "\0draw_text"; // its own terminator ends the pattern
  unsigned found = 0;
  for (int i = 0; i < n; i++) for (size_t k = 0; k + sizeof name <= parts[i].n; k++) {
    if (memcmp(parts[i].b + k, name, sizeof name)) continue;
    const unsigned text = (unsigned)(uintptr_t)(parts[i].b + k + 1);
    for (int c = 0; c < n; c++) for (size_t at = 24; parts[c].code && at + 5 <= parts[c].n; at++) {
      const unsigned char *p = parts[c].b + at;
      if (*p != 0x68 || Word(p + 1) != text) continue;
      unsigned fn = 0;
      for (int back = 5; back <= 12 && !fn; back++) {
        if (p[-back] != 0x68 || !InCode(parts, n, Word(p - back + 1))) continue;
        for (int more = 2; more <= 8; more++) if (p[-back - more] == 0x6a && p[-back - more + 1] == 0xff) { fn = Word(p - back + 1); break; }
      }
      if (!fn || (found && found != fn)) return 0;
      found = fn;
    }
  }
  return found;
}
// RGSSEval as either calling convention: the stack is put back by hand
static __declspec(noinline) void Call(void *fn, const char *script) {
  __asm {
    push esi
    mov esi, esp
    push script
    call fn
    mov esp, esi
    pop esi
  }
}
static void RunUnsafe() { __try { Call(Eval, RgssPage::Script); } __except (EXCEPTION_EXECUTE_HANDLER) { InterlockedExchange(&Wanted, 0); } }
static int __cdecl Gate(int argc, void *argv, void *self) {
  if (Wanted && !InterlockedExchange(&Busy, 1)) {
    const DWORD now = GetTickCount();
    // a game without Window_Message has no place for it: three times is enough, and MeguLit reads the streams
    if (now - Last >= 1000) { Last = now; RunUnsafe(); if (InPlace() || ++Tries >= 3) InterlockedExchange(&Wanted, 0); }
    InterlockedExchange(&Busy, 0);
  }
  return Orig(argc, argv, self);
}
// 0 not loaded yet, 1 hooked, -1 never
static int Install() {
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE, GetCurrentProcessId());
  if (snap == INVALID_HANDLE_VALUE) return 0;
  MODULEENTRY32W e = {}; e.dwSize = sizeof e; HMODULE module = nullptr;
  for (BOOL more = Module32FirstW(snap, &e); more && !module; more = Module32NextW(snap, &e))
    if (void *f = (void *)GetProcAddress(e.hModule, "RGSSEval")) { module = e.hModule; Eval = f; }
  CloseHandle(snap);
  if (!module) return 0;
  Part parts[16]; const int n = Parts(module, parts, 16);
  const unsigned draw = FindDraw(parts, n);
  if (!draw) { return -1; }
  Hooked = (void *)(uintptr_t)draw;
  if (MH_CreateHook(Hooked, (void *)Gate, (void **)&Orig) != MH_OK) return -1;
  InterlockedExchange(&Wanted, 1);
  if (MH_EnableHook(Hooked) != MH_OK) { InterlockedExchange(&Wanted, 0); return -1; }
  Msg::Log("ToMe_RGSSLINE waiting for the game's first text");
  return 1;
}
static bool Asked() {
  if (!host_connected) return false;
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (h == INVALID_HANDLE_VALUE) return false;
  unsigned char b[1024]; DWORD got = 0; const BOOL ok = ReadFile(h, b, sizeof b, &got, nullptr); CloseHandle(h);
  if (!ok || got < 2 || b[0] != 0xff || b[1] != 0xfe) return false;
  std::string line;
  for (DWORD p = 2; p + 1 < got && !b[p + 1] && b[p] != '\r' && b[p] != '\n'; p += 2) line += (char)b[p];
  return !line.compare(0, 5, "#cfg ") && (line + " ").find(" rgssLines=1 ") != std::string::npos;
}
static DWORD WINAPI Watch(void *) {
  while (!Asked()) Sleep(500);
  int hooked = 0;
  for (int looks = 0; !hooked && looks < 120; looks++) { __try { hooked = Install(); } __except (EXCEPTION_EXECUTE_HANDLER) { hooked = -1; } if (!hooked) Sleep(500); }
  if (hooked < 1) { Msg::Log("ToMe_RGSSLINE off: not in this game"); return 0; }
  while (Wanted) Sleep(200);
  MH_DisableHook(Hooked); // its trampoline stays: the game's thread may still be in it
  Msg::Log(InPlace() ? "ToMe_RGSSLINE on" : "ToMe_RGSSLINE off: the script did not run");
  return 0;
}
static void Arm() {
  if (InterlockedExchange(&Armed, 1)) return;
  SetEnvironmentVariableA(Ready, nullptr); // a game started by another game would inherit it
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace RgssLines { static void Arm() {} }
#endif

// SPDX-License-Identifier: GPL-3.0-or-later
// A MED game nobody calibrated (draw.engineBody; docs/engine-med-embed.md): the message is a table of characters the engine draws again
// every frame. It is drawn fully transparent, so waits and typing go on as they are, and each character's place goes to the reader; the
// hide goes off and the next frame has it back. MedText.h finds the table and reads it.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include "MinHook.h"
#include "MedText.h"
#include "HorkEyeText.h"
#include "BodyStream.h"
#include "BodyAway.h"
#include "EngineBodyControl.h"
namespace MedBody {
static MedText::Hit Hit; static void *Draw = nullptr, *Add = nullptr, *Sized = nullptr;
static WORD Codes[MedText::Most] = {}; static bool Other[MedText::Most] = {}; // of each entry: its character; not written by the scenario
static bool Installed = false, Known = false; static volatile LONG Hide = 0, Named = 0; static BodyAway::Absence Gone;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("med", BodyStream::Speak);
enum : DWORD { Away = 150 }; // ms the game goes on without the message being drawn: another screen, or the window was put away
template <class F> static int Alone(F f, int otherwise) { AcquireSRWLockExclusive(&Lock); int r = otherwise; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
static int At(unsigned a, int i = 0) { return ((const int *)(uintptr_t)a)[i]; }
static bool Glyphs(const std::vector<MedText::Char> &from, bool spaced, std::vector<BodyPage::Glyph> *out) {
  for (const MedText::Char &c : from) {
    const char raw[2] = {(char)(c.code > 0xff ? c.code >> 8 : c.code), (char)c.code}; const int bytes = c.code > 0xff ? 2 : 1; wchar_t w[2]; char u[8];
    if (!EngineBody::Readable(raw, bytes) || MultiByteToWideChar(932, 0, raw, bytes, w, 2) != 1) return false;
    const int k = WideCharToMultiByte(CP_UTF8, 0, w, 1, u, sizeof u, nullptr, nullptr);
    const BodyPage::Glyph g{{c.x, c.y, bytes == 2 ? c.size : c.size / 2, std::string(u, k)}, c.size, c.rgb};
    if (spaced) HorkEyeText::Add(out, g); else out->push_back(g);
  }
  return true;
}
// true: not to be seen
static int Frame() {
  const DWORD now = GetTickCount(); Gone.here(now); const int count = At(Hit.count), start = At(Hit.start);
  std::vector<MedText::Entry> all;
  if (count >= 0 && count <= MedText::Most && start >= 0)
    for (int i = start; i < count; i++) all.push_back({At(Hit.kind, i), At(Hit.fade, i), At(Hit.x, i), At(Hit.y, i), At(Hit.rows, i), At(Hit.color, i), At(Hit.size, i), Codes[i], Other[i]});
  const MedText::Window w{At(Hit.ox[0]) + At(Hit.ox[1]) + At(Hit.ox[2]), At(Hit.oy[0]) + At(Hit.oy[1]) + At(Hit.oy[2]), At(Hit.close), At(Hit.pitch), At(Hit.letter), At(Hit.lower)};
  const MedText::Shown s = MedText::Read(all, w); BodyPage::Frame f; std::vector<BodyPage::Glyph> tiny;
  f.width = At(Hit.area, 2); f.height = At(Hit.area, 3);
  const bool mine = s.known && !s.other && w.letter >= 8 && w.letter < 256 && !At(Hit.area) && !At(Hit.area, 1) && f.width >= 320 && f.height >= 240 && f.width <= 8192 && f.height <= 8192 &&
    Glyphs(s.line, true, &f.glyphs) && Glyphs(s.ruby, false, &tiny) && HorkEyeText::Readings(tiny, f.glyphs, &f.readings);
  const bool leave = mine && Hide && host_connected; Page.setHide(leave);
  if (!mine || f.glyphs.empty()) { Page.leave(); return leave; }
  Known = true; f.rest = s.whole ? 80 : 600; Page.show(f, now); return leave;
}
static int __cdecl Seen(int alpha, const BYTE *back) {
  if (back[-10] == 0xb8 && back[-9] == 0xff && !back[-8] && !back[-7] && !back[-6]) return alpha; // the sample line of the settings
  return Alone([] { return Frame(); }, 0) ? 0 : alpha;
}
// the page put back whole from the message the engine keeps (a save loaded, a menu closed): the call of the routine that fills the table
// from a text has that message in edx, `mov edx, [message]`. Other screens give it a text of their own
static bool Kept(const DWORD *frame) {
  if (!Hit.message) return false;
  const BYTE *back = (const BYTE *)(uintptr_t)frame[1] - 5;
  for (int i = 6; i <= 14; i++) if (back[-i] == 0x8b && back[1 - i] == 0x15 && *(const unsigned *)(back + 2 - i) == Hit.message) return true;
  return false;
}
static void __cdecl Note(int code, const BYTE *back, const DWORD *frame) {
  Alone([&] {
    const int i = At(Hit.count); if (i < 0 || i >= MedText::Most || code < 0x20) return 0;
    Codes[i] = (WORD)code; Other[i] = !(back[-14] == 0x8b && back[-13] == 0x15) && !Kept(frame); // the scenario's text takes the colour set for the message, other text brings its own
    return 0;
  }, 0);
}
static __declspec(naked) void DrawGate() { __asm {
  pushad
  push [esp + 32]
  push eax
  call Seen
  add esp, 8
  mov [esp + 28], eax
  popad
  jmp dword ptr [Draw]
} }
static __declspec(naked) void AddGate() { __asm {
  pushad
  push [esp + 8]
  push [esp + 36]
  push eax
  call Note
  add esp, 12
  popad
  jmp dword ptr [Add]
} }
static __declspec(naked) void SizedGate() { __asm {
  pushad
  push [esp + 8]
  push [esp + 36]
  push eax
  call Note
  add esp, 12
  popad
  jmp dword ptr [Sized]
} }
static bool Hook(unsigned at, void *gate, void **real) { void *p = (void *)(uintptr_t)at; return MH_CreateHook(p, gate, real) == MH_OK && MH_EnableHook(p) == MH_OK; }
static void Turn() { Alone([] { Gone.turn(GetTickCount()); return 0; }, 0); }
static bool Install() { BodyAway::InstallPump(Turn); return Hook(Hit.add, (void *)AddGate, &Add) && Hook(Hit.sized, (void *)SizedGate, &Sized) && Hook(Hit.draw, (void *)DrawGate, &Draw); }
static void Tick(DWORD now) { Alone([&] { if (Page.size() && Gone.gone(now, Away)) Page.gone(); else Page.tick(now); return 0; }, 0); }
static bool Locate() { __try { Hit = MedText::Find(CodePattern::Loaded()); } __except (EXCEPTION_EXECUTE_HANDLER) { Hit.draw = 0; } return Hit.draw != 0; }
static DWORD WINAPI Watch(void *) {
  for (;; Sleep(Installed ? 30 : 100)) {
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=med found");
    static DWORD looked = 0; const DWORD now = GetTickCount(); static bool asked = false; if (now - looked >= 100) { looked = now; asked = EngineBody::Control(); }
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=med body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=med body on: draw %x add %x table %x", Hit.draw, Hit.add, Hit.count);
    }
    if (!Installed) continue;
    if (Known) EngineBody::Ready("med", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("med");
    Tick(now);
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { InterlockedExchange(&Named, 0); EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (!Locate()) return;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace MedBody { static void Arm() {} }
#endif

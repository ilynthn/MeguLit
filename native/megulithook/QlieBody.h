// SPDX-License-Identifier: GPL-3.0-or-later
// A QLIE game nobody calibrated (draw.engineBody; docs/engine-qlie-embed.md): each message object writes its letters into a picture once
// and lays the picture on the screen every frame. The picture of the dialogue is not laid on the screen, and each letter's place goes to
// the reader; the hide goes off and the next frame has it back. QlieText.h finds the routines by the names the program carries.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <map>
#include "MinHook.h"
#include "QlieText.h"
#include "HorkEyeText.h"
#include "LightVnText.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
namespace QlieBody {
static QlieText::Hit Hit; static void *RealAdd = nullptr, *RealClear = nullptr, *RealText = nullptr, *RealQuad = nullptr;
struct Message { const BYTE *object; QlieText::Sheet sheet; };
static std::map<const BYTE *, Message> All; // by the picture
static LightVnText::Boxes Boxes; static bool Installed = false; static volatile LONG Hide = 0, Named = 0; static DWORD Drawn = 0; static int Told = 0;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("qlie", BodyStream::Speak);
// ms the game went on drawing without the dialogue: another screen, or the window was put away. A game that stands still for a moment
// draws nothing at all, and its line stays (a stall of 177 ms had the page taken away and said again); not for longer than Still, though
enum : DWORD { Away = 150, Step = 50, Still = 1000 };
static DWORD Quad = 0, Without = 0;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
static const BYTE *Picture(const BYTE *object) { return *(const BYTE *const *)(object + Hit.picture); }

static void __cdecl OnAdd(const BYTE *object) { Alone([&] { const BYTE *p = Picture(object); if (!p) return 0; if (All.size() > 512) All.clear(); All[p].object = object; return 0; }); }
// every message starts with its window emptied: this alone names the pictures, when another hook already sits on the add routine
static void __cdecl OnClear(const BYTE *object) { Alone([&] { const BYTE *p = Picture(object); if (!p) return 0; if (All.size() > 512) All.clear(); All[p].object = object; All[p].sheet.clear(); return 0; }); }
// upright, font, style, colour, height, width, text
static void __cdecl OnText(const BYTE *picture, int x, int y, const DWORD *a) {
  Alone([&] {
    const auto m = All.find(picture); const wchar_t *s = (const wchar_t *)(uintptr_t)a[6]; if (m == All.end() || !s) return 0;
    const int n = ((const int *)s)[-1], high = (int)a[4], wide = (int)a[5] > 0 ? (int)a[5] : high; if (n <= 0 || n > 200 || high <= 0 || high > 512) return 0;
    QlieText::Sheet &t = m->second.sheet; if ((BYTE)a[0]) t.odd = true; // upright writing stays the game's
    for (int i = 0; i < n; i++) {
      const int k = s[i] >= 0xd800 && s[i] < 0xdc00 && i + 1 < n ? 2 : 1; char u[8]; const bool half = s[i] < 0x80 || (s[i] >= 0xff61 && s[i] < 0xffa0);
      if (s[i] < 0x20 || (s[i] >= 0xe000 && s[i] < 0xf900)) t.odd = true;
      const int w = half ? wide / 2 : wide, b = WideCharToMultiByte(CP_UTF8, 0, s + i, k, u, sizeof u, nullptr, nullptr); i += k - 1;
      t.add({std::string(u, b > 0 ? b : 0), x, y, w, high, (unsigned)a[3] & 0xffffff}); x += w;
    }
    return 0;
  });
}
static __declspec(naked) int __cdecl Ask(unsigned, const BYTE *) { __asm { // a method of the engine without arguments: the object in eax
  push ebx
  push esi
  push edi
  mov eax, [esp + 20]
  call dword ptr [esp + 16]
  pop edi
  pop esi
  pop ebx
  ret
} }
static bool Size(const BYTE *picture, int *w, int *h) { *w = Ask(Hit.width, picture); *h = Ask(Hit.height, picture); return *w > 0 && *h > 0 && *w <= 8192 && *h <= 8192; }
// the picture is about to be laid on the screen. true: it is not
static int Laid(const float *corner, const BYTE *texture, bool camera) {
  auto m = All.find(texture); if (m == All.end()) return 0;
  QlieText::Sheet &t = m->second.sheet; const DWORD now = GetTickCount(); const bool typing = m->second.object[Hit.state] == 1;
  t.shown(); Boxes.drawn(texture, t.all.size(), t.typed, now); if (texture != Boxes.dialogue) return 0;
  Drawn = now; Without = 0; BodyPage::Frame f; std::vector<BodyPage::Glyph> tiny; QlieText::Quad q; int w = 0, h = 0; const int *screen = *(const int *const *)(uintptr_t)Hit.screen;
  f.width = screen[0]; f.height = screen[1];
  const bool flat = QlieText::Corners(corner, f.width, f.height, &q), known = Size(texture, &w, &h);
  if (Told < 6 && t.all.size() > 3) { Told++; Msg::Log("ToMe_DRAWRUN engine=qlie picture=%d,%d on=%d,%d,%d,%d camera=%d screen=%d,%d first=%d,%d,%d", w, h, (int)corner[0], (int)corner[1], (int)corner[12], (int)corner[13], camera, f.width, f.height, t.all[0].x, t.all[0].y, t.all[0].size); }
  bool mine = flat && known && !camera && !t.odd && f.width >= 320 && f.width <= 8192 && f.height >= 240 && f.height <= 8192;
  if (mine) { std::vector<BodyPage::Glyph> line; QlieText::Place(t, q, w, h, &line, &tiny); for (const BodyPage::Glyph &g : line) HorkEyeText::Add(&f.glyphs, g); mine = HorkEyeText::Readings(tiny, f.glyphs, &f.readings); }
  const bool leave = mine && Hide && host_connected; Page.setHide(leave);
  if (!mine || f.glyphs.empty()) { Page.leave(); return leave; }
  f.rest = typing ? 600 : 80; Page.show(f, now); return leave;
}
static int __cdecl OnQuad(const float *corner, const DWORD *a) { return Alone([&] { const DWORD now = GetTickCount(); Without += (std::min)(now - Quad, (DWORD)Step); Quad = now; return Laid(corner, (const BYTE *)(uintptr_t)a[10], (BYTE)a[0] != 0); }); }

static __declspec(naked) void AddGate() { __asm {
  pushad
  push eax
  call OnAdd
  add esp, 4
  popad
  jmp dword ptr [RealAdd]
} }
static __declspec(naked) void ClearGate() { __asm {
  pushad
  push eax
  call OnClear
  add esp, 4
  popad
  jmp dword ptr [RealClear]
} }
static __declspec(naked) void TextGate() { __asm {
  pushad
  lea ebx, [esp + 36]
  push ebx
  push ecx
  push edx
  push eax
  call OnText
  add esp, 16
  popad
  jmp dword ptr [RealText]
} }
static __declspec(naked) void QuadGate() { __asm {
  pushad
  lea ebx, [esp + 36]
  push ebx
  push ecx
  call OnQuad
  add esp, 8
  test eax, eax
  popad
  jnz left
  jmp dword ptr [RealQuad]
left:
  ret 34h
} }
static bool Hook(unsigned at, void *gate, void **real) { void *p = (void *)(uintptr_t)at; return MH_CreateHook(p, gate, real) == MH_OK && MH_EnableHook(p) == MH_OK; }
static bool Install() { Hook(Hit.add, (void *)AddGate, &RealAdd); return Hook(Hit.clear, (void *)ClearGate, &RealClear) && Hook(Hit.text, (void *)TextGate, &RealText) && Hook(Hit.quad, (void *)QuadGate, &RealQuad); }
static void Tick(DWORD now) { Alone([&] { if (Page.size() && (Without > Away || now - Drawn > Still)) Page.gone(); else Page.tick(now); return 0; }); }
static bool Locate() { __try { Hit = QlieText::Find(CodePattern::Loaded()); } __except (EXCEPTION_EXECUTE_HANDLER) { Hit.add = 0; } return Hit.add != 0; }
static DWORD WINAPI Watch(void *) {
  for (;; Sleep(Installed ? 30 : 100)) {
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=qlie found");
    static DWORD looked = 0; const DWORD now = GetTickCount(); static bool asked = false; if (now - looked >= 100) { looked = now; asked = EngineBody::Control(); }
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=qlie body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=qlie body on: add %x text %x picture %x", Hit.add, Hit.text, Hit.quad);
    }
    if (!Installed) continue;
    EngineBody::Ready("qlie", Boxes.dialogue != nullptr); // text shown at once is never typed: nothing to go by, nothing is left out
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("qlie");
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
namespace QlieBody { static void Arm() {} }
#endif

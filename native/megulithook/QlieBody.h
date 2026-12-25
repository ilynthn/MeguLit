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
#include "BodyAway.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "EngineLearned.h"
namespace QlieBody {
static QlieText::Hit Hit; static void *RealAdd = nullptr, *RealClear = nullptr, *RealText = nullptr, *RealQuad = nullptr;
struct Message { const BYTE *object; QlieText::Sheet sheet; bool counted; DWORD seen, last; }; // laid on the screen: the last time, and the time before
static std::map<const BYTE *, Message> All; // by the picture
static LightVnText::Boxes Boxes; static bool Installed = false; static volatile LONG Hide = 0, Named = 0; static BodyAway::Absence Gone; static int Told = 0;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("qlie", BodyStream::Speak);
enum : DWORD { Away = 150 }; // ms the game goes on without the dialogue being drawn: another screen, or the window was put away
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
static const BYTE *Picture(const BYTE *object) { return *(const BYTE *const *)(object + Hit.picture); }

static void __cdecl OnAdd(const BYTE *object) { Alone([&] { const BYTE *p = Picture(object); if (!p) return 0; if (All.size() > 512) All.clear(); All[p].object = object; return 0; }); }
// every message starts with its window emptied: this alone names the pictures, when another hook already sits on the add routine
static void __cdecl OnClear(const BYTE *object) { Alone([&] { const BYTE *p = Picture(object); if (!p) return 0; if (All.size() > 512) All.clear(); Message &m = All[p]; m.object = object; m.sheet.clear(); m.counted = false; return 0; }); }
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
// Where sentences begin. A load puts the message back whole, in an object of its own: nothing is typed, and nothing says that it is the dialogue
// but the place and the size of its first letter. A place two sentences were typed at is kept, for the next start of the game too
// (EngineLearned.h): there the loaded message is the first one of all.
struct Start { long x, y, size; int w, h, seen; };
static std::vector<Start> Starts, Given; static volatile LONG Arrived = 0, Knows = 0; static std::string Learnt;
static Start *At(const BodyPage::Glyph &g, const BodyPage::Frame &f) { for (Start &s : Starts) if (s.x == g.at.x && s.y == g.at.y && s.size == g.size && s.w == f.width && s.h == f.height) return &s; return nullptr; }
static void Begins(const BodyPage::Glyph &g, const BodyPage::Frame &f) {
  Start *s = At(g, f); if (!s) { if (Starts.size() >= 8) Starts.erase(std::min_element(Starts.begin(), Starts.end(), [](const Start &a, const Start &b) { return a.seen < b.seen; })); Starts.push_back({g.at.x, g.at.y, g.size, f.width, f.height, 1}); return; }
  if (++s->seen != 2) return;
  Learnt.clear(); for (const Start &k : Starts) if (k.seen > 1) { char b[80]; sprintf_s(b, "%s%ld,%ld,%ld,%d,%d", Learnt.empty() ? "" : ";", k.x, k.y, k.size, k.w, k.h); Learnt += b; }
}
static void Recall() { if (InterlockedExchange(&Arrived, 0)) for (const Start &g : Given) { bool have = false; for (const Start &s : Starts) have |= s.x == g.x && s.y == g.y && s.size == g.size && s.w == g.w && s.h == g.h; if (!have) Starts.push_back(g); } }
static std::string (*Remembered)() = [] { return EngineLearned::Find("qlie"); }; // the self-test brings its own
static void Recollect() { // on the thread that reads the control file
  if (Knows || !host_connected) return; const std::string at = EngineLearned::Word(Remembered(), "at"); if (at.empty()) return; InterlockedExchange(&Knows, 1); std::vector<Start> all;
  for (size_t i = 0; i < at.size() && all.size() < 8;) { size_t end = at.find(';', i); if (end == std::string::npos) end = at.size(); Start s = {}; if (sscanf_s(at.substr(i, end - i).c_str(), "%ld,%ld,%ld,%d,%d", &s.x, &s.y, &s.size, &s.w, &s.h) == 5) { s.seen = 2; all.push_back(s); } i = end + 1; }
  Given.swap(all); InterlockedExchange(&Arrived, 1);
}
// the picture is about to be laid on the screen. true: it is not
static int Laid(const float *corner, const BYTE *texture, bool camera) {
  auto m = All.find(texture); if (m == All.end()) return 0;
  QlieText::Sheet &t = m->second.sheet; const DWORD now = GetTickCount(); const bool typing = m->second.object[Hit.state] == 1;
  Recall(); t.shown(); Boxes.drawn(texture, t.all.size(), t.typed, now); m->second.last = m->second.seen; m->second.seen = now;
  bool loaded = false; if (texture != Boxes.dialogue) { // whole at once, and no dialogue was laid since this one was before
    if (Starts.empty() || t.typed || t.all.empty()) return 0; const auto held = Boxes.all.find(Boxes.dialogue); loaded = !Boxes.dialogue || held == Boxes.all.end() || (m->second.last && held->second.drawn < m->second.last); if (!loaded) return 0;
  }
  BodyPage::Frame f; std::vector<BodyPage::Glyph> tiny; QlieText::Quad q; int w = 0, h = 0; const int *screen = *(const int *const *)(uintptr_t)Hit.screen;
  f.width = screen[0]; f.height = screen[1];
  const bool flat = QlieText::Corners(corner, f.width, f.height, &q), known = Size(texture, &w, &h);
  if (Told < 6 && t.all.size() > 3) { Told++; Msg::Log("ToMe_DRAWRUN engine=qlie picture=%d,%d on=%d,%d,%d,%d camera=%d screen=%d,%d first=%d,%d,%d", w, h, (int)corner[0], (int)corner[1], (int)corner[12], (int)corner[13], camera, f.width, f.height, t.all[0].x, t.all[0].y, t.all[0].size); }
  bool mine = flat && known && !camera && !t.odd && f.width >= 320 && f.width <= 8192 && f.height >= 240 && f.height <= 8192;
  if (mine) { std::vector<BodyPage::Glyph> line; QlieText::Place(t, q, w, h, &line, &tiny); for (const BodyPage::Glyph &g : line) HorkEyeText::Add(&f.glyphs, g); mine = HorkEyeText::Readings(tiny, f.glyphs, &f.readings); }
  if (loaded) { const Start *s = mine && !f.glyphs.empty() ? At(f.glyphs.front(), f) : nullptr; if (!s || s->seen < 2) return 0; Boxes.take(texture, t.all.size(), now); }
  else if (mine && t.typed && !typing && !m->second.counted && !f.glyphs.empty()) { m->second.counted = true; Begins(f.glyphs.front(), f); }
  Gone.here(now); const bool leave = mine && Hide && host_connected; Page.setHide(leave);
  if (!mine || f.glyphs.empty()) { Page.leave(); return leave; }
  f.rest = typing ? 600 : 80; Page.show(f, now); return leave;
}
static int __cdecl OnQuad(const float *corner, const DWORD *a) { return Alone([&] { Gone.turn(GetTickCount()); return Laid(corner, (const BYTE *)(uintptr_t)a[10], (BYTE)a[0] != 0); }); }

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
static void Tick(DWORD now) { std::string learnt; Alone([&] { learnt.swap(Learnt); if (Page.size() && Gone.gone(now, Away)) Page.gone(); else Page.tick(now); return 0; }); if (!learnt.empty()) { InterlockedExchange(&Knows, 1); EngineLearned::Say("qlie", "v=1 at=" + learnt); } }
static bool Locate() { __try { Hit = QlieText::Find(CodePattern::Loaded()); } __except (EXCEPTION_EXECUTE_HANDLER) { Hit.add = 0; } return Hit.add != 0; }
static DWORD WINAPI Watch(void *) {
  for (;; Sleep(Installed ? 30 : 100)) {
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=qlie found");
    static DWORD looked = 0; const DWORD now = GetTickCount(); static bool asked = false; if (now - looked >= 100) { looked = now; asked = EngineBody::Control(); if (asked) Recollect(); }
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

// SPDX-License-Identifier: GPL-3.0-or-later
// MED, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-med-embed.md): the page of the
// message window is not drawn, and each letter's place goes to the reader (MedBodySig.h, BodyPage.h).
//
// The game draws the page's list of letters again every frame, with one opacity for the whole page. The hide is that opacity at 0: the
// typing, the waits and the commands between the letters go on as they are, and the next frame draws the text again when the hide goes
// off. An emptied list (the next page, a choice) is an emptied page. The name plate and the choices are drawn elsewhere and stay the
// game's, so does a page laid out from another list than the message's own (the history, the sample line of the settings).
#pragma once
#ifndef _WIN64
#include "DxText.h"
#include "MedBodySig.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
namespace MedBody {
enum { Most = 2000 };                                                  // the arrays' room
static MedBodySig::Hit Hit; static void *Put = nullptr, *Big = nullptr, *Layout = nullptr, *Draw = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT;
static BodyPage::Page Page("med", BodyStream::Speak);
static volatile LONG Hide = 0; static bool Installed = false;
static WORD Code[Most]; static bool Read[Most];                        // the letters' characters; which of them belong to a reading
static bool Ours = false; static DWORD Painted = 0;                    // the page is the message; when it was last drawn
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
static int Of(unsigned at, int i = 0) { return ((const int *)(uintptr_t)at)[i]; }

static std::string Utf8(WORD code) {
  const char raw[2] = {(char)(code > 255 ? code >> 8 : code), (char)code}; const int n = code > 255 ? 2 : 1;
  if (!code || !EngineBody::Readable(raw, n)) return "";
  wchar_t w[4]; char u[16]; const int k = MultiByteToWideChar(932, 0, raw, n, w, 4), m = WideCharToMultiByte(CP_UTF8, 0, w, k, u, sizeof u, nullptr, nullptr);
  return std::string(u, m > 0 ? m : 0);
}
static bool Kanji(WORD c) { return c == 0x8158 || (c >= 0x889f && c < 0xf000); }
// the letters that have begun to appear. false: their places are not known; odd: one of them the reader does not have
static bool PageOf(BodyPage::Frame *f, bool *odd) {
  const int count = Of(Hit.count), font = Of(Hit.font), step = Of(Hit.step), drop = 6 - Of(Hit.raise);
  f->width = Of(Hit.width); f->height = Of(Hit.height); f->rest = 100;
  if (count < 0 || count > Most || font < 8 || font > 200 || step < 1 || step > 400 || f->width < 320 || f->width > 8192 || f->height < 240 || f->height > 8192) return false;
  long left = 0, top = 0; for (int i = 0; i < 3; i++) { left += Of(Hit.left[i]); top += Of(Hit.top[i]); }
  std::string reading; int said = 0;
  for (int i = 0; i < count; i++) {
    if (Of(Hit.kind, i) == 1) continue; // a command between the letters
    const std::string ch = Utf8(Code[i]); if (ch.empty()) { *odd = true; continue; }
    if (Read[i]) { reading += ch; said++; continue; } // set before the letters it stands over
    if (Of(Hit.fade, i) >= 255) { f->rest = 600; break; } // the rest is still to come
    const int own = Of(Hit.size, i), row = Of(Hit.row, i); const long size = own ? own : font;
    const long y = Of(Hit.tight) && row ? (row - 1) * (Of(Hit.rowHeight) - 8) + 4 : Of(Hit.y, i);
    if (said) { // over the word that starts here: its kanji, as many as the reading (10 pixels a letter) is wide
      size_t n = 1; for (int k = i + 1; k < count && Kanji(Code[i]) && Kanji(Code[k]) && Of(Hit.kind, k) != 1 && !Read[k] && (int)n * step < said * 10; k++) n++;
      f->readings.push_back({f->glyphs.size(), n, reading}); reading.clear(); said = 0;
    }
    f->glyphs.push_back({{left + Of(Hit.x, i) + (own ? 2 : 0), top + y + drop, Code[i] > 255 ? size : size / 2, ch}, size, (unsigned)Of(Hit.color, i) & 0xffffff});
  }
  return true;
}
// one frame of the message window at this opacity -> the page is left out
static int Frame(int alpha) {
  Painted = GetTickCount();
  if (!Ours) { Page.gone(); return 0; }
  BodyPage::Frame f; bool odd = false; const bool known = PageOf(&f, &odd), hide = Hide && host_connected && known && !odd;
  Page.setHide(hide);
  if (alpha < 128) Page.gone(); else if (known) Page.show(f, Painted); else Page.leave(); // the window fades in or out
  return hide;
}
static int __cdecl OnDraw(int alpha) { return Alone([&] { return Frame(alpha); }) ? 0 : alpha; }
static void Letter(WORD code, bool reading, bool typed) { const int i = Of(Hit.count); if (i >= 0 && i < Most) { Code[i] = code; Read[i] = reading; } if (typed) Ours = true; }
// regs: edi esi ebp esp ebx edx ecx eax flags, the address the routine comes back to
static void __cdecl OnPut(DWORD *regs) { Alone([&] { Letter((WORD)regs[7], false, regs[9] == Hit.typed); return 0; }); }
static void __cdecl OnBig(DWORD *regs) { Alone([&] { Letter((WORD)regs[7], regs[9] == Hit.reading, false); return 0; }); }
static void __cdecl OnLayout(DWORD *regs) { Alone([&] { Ours = regs[5] == (DWORD)Of(Hit.lines); return 0; }); }
#define MED_GATE(name, on, next) static __declspec(naked) void name() { __asm { __asm pushfd __asm pushad __asm push esp __asm call on __asm add esp, 4 __asm popad __asm popfd __asm jmp dword ptr [next] } }
MED_GATE(PutGate, OnPut, Put) MED_GATE(BigGate, OnBig, Big) MED_GATE(LayoutGate, OnLayout, Layout)
#undef MED_GATE
// the opacity comes in eax
static __declspec(naked) void DrawGate() {
  __asm {
    push eax
    call OnDraw
    add esp, 4
    jmp dword ptr [Draw]
  }
}

static bool Locate() {
  const CodePattern::Image m = CodePattern::Loaded(); if (!m.text) return false;
  Hit = MedBodySig::Find(m);
  if (!Hit.draw && Hit.missing > 1) Msg::Log("ToMe_DRAWRUN engine=med body off: part %d", Hit.missing);
  return Hit.draw != 0;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  const struct { unsigned at; void (*gate)(); void **was; } hooks[] = {{Hit.add, PutGate, &Put}, {Hit.big, BigGate, &Big}, {Hit.layout, LayoutGate, &Layout}, {Hit.draw, DrawGate, &Draw}};
  for (const auto &h : hooks) if (MH_CreateHook((void *)(uintptr_t)h.at, (void *)h.gate, h.was) != MH_OK) return false;
  for (const auto &h : hooks) if (MH_EnableHook((void *)(uintptr_t)h.at) != MH_OK) return false;
  return true;
}
static DWORD WINAPI Watch(void *) {
  for (;; Sleep(100)) {
    const bool asked = EngineBody::Control();
    // the library has no engine for a game like this until it runs (native/HookBridge.cs hookEnginePackage)
    static bool named = false; if (!host_connected) named = false; else if (!named) { named = true; Msg::Log("ToMe_DRAWRUN engine=med found"); }
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=med body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=med body on: page %x letter %x", Hit.draw, Hit.add);
    }
    if (!Installed) continue;
    EngineBody::Ready("med", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("med");
    // a menu, or a window put away: the game goes on without drawing the page
    Alone([] { if (!Hide) Page.setHide(false); if (Page.size() && GetTickCount() - Painted > 250 && DxText::Foreground()) Page.gone(); Page.tick(GetTickCount()); return 0; });
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (!LocateSafe()) return;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace MedBody { static void Arm() {} }
#endif

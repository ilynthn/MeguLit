// SPDX-License-Identifier: GPL-3.0-or-later
// Wolf RPG Editor, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-wolf-embed.md): the text
// of the message window is not drawn, and each character's place goes to the reader (WolfBodySig.h, DxTextSig.h, BodyPage.h).
//
// The game draws the whole screen again every frame. What the message window draws with the library's string draw, between its routine's
// entry and return, is the dialogue; the options, the pictures and the menus come from other calls of the same routine and stay the
// game's. So the hide needs nothing put back: the next frame draws the text again. A page with a character the reader does not have
// stays the game's as a whole.
//
// A game can leave the message window empty and write its dialogue as pictures of text instead, through the same routine. As long as the
// window said nothing, those are watched the way the texts of a game on DxLib alone are (DxTextLane.h): the row that is typed is the dialogue.
#pragma once
#ifndef _WIN64
#include "DxText.h"
#include "WolfBodySig.h"
#include "PaintedText.h"
#include "DxTextLane.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
namespace WolfBody {
using PaintedText::Letter;
static WolfBodySig::Hit Hit; static void *Draw = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT; static const DWORD PlainMxcsr = 0x1f80;
static BodyPage::Page Page("wolf", BodyStream::Speak);
static DxTextLane::Lane Lane(Page); static bool Talks = false;           // Talks: the message window is where this game speaks
static volatile LONG Hide = 0; static bool Installed = false;
static bool Inside = false, Odd = false, OddNow = false; static DWORD Back = 0, Object = 0;
static std::vector<Letter> Letters; static int Width = 0, Height = 0;
static DWORD Painted = 0; static unsigned Loops = 0;                   // when the window was last drawn; frames of the game since
// the lock is let go of here also after a fault inside
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }

static bool TakePiece(const DxText::Piece &p) {
  if (!Inside) {
    if (Talks) return false;
    DxTextLane::Piece q{p.font, p.x, p.y, p.size, p.rgb, p.width, p.height, false, DxText::Cells(p)}; for (const DxText::Char &c : p.chars) q.odd |= c.odd;
    return Lane.draw(q, Hide && host_connected && DxText::OnScreen(p.width, p.height), GetTickCount());
  }
  Width = p.width; Height = p.height;
  for (const DxText::Char &c : p.chars) if (c.odd) OddNow = true;
  for (const EngineBody::Cell &c : DxText::Cells(p)) PaintedText::Add(Letters, c, p.size, p.rgb);
  return Hide && host_connected && !Odd;
}
static bool Take(const DxText::Piece &p) { return Alone([&] { return (int)TakePiece(p); }) != 0; }

// the text the window's object holds, control codes included, says how many characters are still to come: its longest string
static int Wanted(const BYTE *o) {
  int most = 0; size_t longest = 0;
  for (int at = 0; at <= 0x40; at += 4)
    for (int old = 0; old < 2; old++) { // since VC10 the characters stand first, before it one pointer later
      const BYTE *body = o + at + old * 4; const DWORD len = *(const DWORD *)(body + 16), cap = *(const DWORD *)(body + 20);
      if (len < 2 || len > 4000 || cap < len || cap < 15 || cap > 100000) continue;
      const BYTE *s = cap > 15 ? *(const BYTE *const *)body : body;
      if (len <= longest || IsBadReadPtr(s, len + 1) || s[len] || strnlen((const char *)s, len) != len) continue;
      longest = len; most = 0;
      const bool utf8 = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (const char *)s, (int)len, nullptr, 0) > 0;
      for (DWORD i = 0; i < len; i++) if (s[i] >= 0x80) { most++; if (utf8) while (i + 1 < len && (s[i + 1] & 0xc0) == 0x80) i++; else i++; }
    }
  return most;
}
static int WantedSafe() { __try { return Wanted((const BYTE *)(uintptr_t)Object); } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; } }
static void Finished() {
  Inside = false; Odd = OddNow; Painted = GetTickCount(); Loops = 0; DxText::Area();
  if (Letters.empty() && !Talks) { Lane.settle(Hide && host_connected, Painted); Lane.lost.clear(); return; } // the game draws all of it again itself
  if (!Lane.known) for (const Letter &l : Letters) Talks |= DxTextLane::Kana(l.at.text);
  Lane.now.clear();
  BodyPage::Frame f = PaintedText::Frame(Letters, Width, Height);
  int drawn = 0; for (const Letter &l : Letters) if ((BYTE)l.at.text[0] >= 0x80) drawn++;
  const int wanted = WantedSafe(); f.rest = wanted && drawn >= wanted ? 100 : 600;
  Page.setHide(Hide && host_connected && !Odd);
  Page.show(f, Painted);
}
static void Entered(DWORD *regs) {
  if (regs[9] != Hit.render || Inside) return;
  Inside = true; OddNow = false; Letters.clear(); Object = regs[6]; Back = regs[9];
}
static void __cdecl OnReturn() { Alone([] { Finished(); return 0; }); }
static __declspec(naked) void Return() {
  __asm {
    push eax
    pushfd
    pushad
    mov ebx, esp
    sub esp, 527
    and esp, 0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr PlainMxcsr
    cld
    call OnReturn
    fxrstor [esp]
    mov esp, ebx
    mov eax, Back
    mov [esp + 36], eax
    popad
    popfd
    ret
  }
}
static void __cdecl OnDraw(DWORD *regs) { if (Alone([&] { Entered(regs); return (int)(Inside && regs[9] == Hit.render); })) regs[9] = (DWORD)(uintptr_t)&Return; }
static __declspec(naked) void DrawGate() {
  __asm {
    pushfd
    pushad
    mov ebx, esp
    sub esp, 527
    and esp, 0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr PlainMxcsr
    cld
    push ebx
    call OnDraw
    add esp, 4
    fxrstor [esp]
    mov esp, ebx
    popad
    popfd
    jmp dword ptr [Draw]
  }
}
// a frame of the game: the window is gone when the game goes on without drawing it. In the background the game may stand still, then
// its last picture (without the text) stays on the screen, and so does the reader's line
static void Frame() { if (Page.size() && ++Loops >= 10 && GetTickCount() - Painted > 200 && DxText::Foreground()) Page.gone(); }
static void OnFrame() { Alone([] { Frame(); return 0; }); }

static bool Locate(bool *wolf) {
  const CodePattern::Image m = CodePattern::Loaded(); unsigned say = 0; *wolf = false;
  if (!m.text || !WolfBodySig::Wolf(m, &say)) return false;
  *wolf = true;
  const auto calls = DxTextSig::Calls(m);
  Hit = WolfBodySig::Find(m, calls, say); DxText::Hit = DxTextSig::Find(m, calls);
  return Hit.draw && DxText::Hit.at;
}
static bool LocateSafe(bool *wolf) { __try { return Locate(wolf); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  void *draw = (void *)(uintptr_t)Hit.draw;
  return MH_CreateHook(draw, (void *)DrawGate, &Draw) == MH_OK && MH_EnableHook(draw) == MH_OK && DxText::Install(Take) && DxText::InstallPump(OnFrame);
}
static DWORD WINAPI Watch(void *) {
  for (;; ControlWait::Pause(100)) {
    const bool asked = EngineBody::Control();
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=wolf body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=wolf body on: window %x string %x arguments %x", Hit.draw, DxText::Hit.at, DxText::Hit.abi->clean);
    }
    if (!Installed) continue;
    EngineBody::Ready("wolf", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("wolf");
    Alone([] { if (!Hide) Page.setHide(false); Page.tick(GetTickCount()); return 0; });
  }
}
// engine detection runs again for the next MeguLit that comes to the same game: the hooks stand, only the stream has to be made again
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  bool wolf = false;
  if (!LocateSafe(&wolf)) { if (wolf) Msg::Log("ToMe_DRAWRUN engine=wolf body off: window %x string %x", Hit.draw, DxText::Hit.at); return; }
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace WolfBody { static void Arm() {} }
#endif

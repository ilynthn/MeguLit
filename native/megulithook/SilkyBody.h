// SPDX-License-Identifier: GPL-3.0-or-later
// Silky's with Unicode scripts, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-silky-embed.md):
// the characters of the scenario text are not drawn, and each one's place goes to the reader (SilkyBodySig.h, SilkyText.h, BodyPage.h).
//
// The engine draws a message once, onto a canvas nobody sees, and copies it from there into the message window; nothing is drawn again as
// long as the line stands. So every character is kept with its place: when the hide goes off the ones left out are drawn after all, by the
// game's own routine on the game's own thread, and when it goes on the line that stands is wiped with the engine's own fill.
// The window is a layer with a place and a switch of its own, which menus, the history and "hide the window" turn off.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <vector>
#include "MinHook.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
#include "SilkyBodySig.h"
#include "SilkyText.h"
namespace SilkyBody {
using SilkyText::Ink;
typedef void(__fastcall *DrawLetter)(int *font, void *, int ch, int x, int y, unsigned argb, unsigned edge, void *canvas, int style);
typedef void(__fastcall *CopyPart)(void *canvas, void *, int x, int y, int w, int h, void *from, int fx, int fy, int mode);
typedef void(__fastcall *FillPart)(void *canvas, void *, int x, int y, int w, int h, unsigned argb, int mode);
// what a layer begins with; opacity: 0..255
struct Layer { void *table; int serial, visible, x, y, width, height; float opacity; };
static SilkyBodySig::Hit Hit; static DrawLetter Letter = nullptr; static CopyPart Copy = nullptr; static FillPart Fill = nullptr;
static uintptr_t Said = 0; static void *LetterAs = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("silky", BodyStream::Speak);
static volatile LONG Hide = 0; static bool Installed = false, Followed = false, Failed = false; static DWORD Thread = 0;
struct Area { int x = 0, y = 0, w = 0, h = 0; };
static void *Canvas = nullptr, *Source = nullptr; static int *Font = nullptr; // the unseen canvas, the object that holds it, the font
static std::vector<Ink> Drawn, Shown; static Area DrawnArea, ShownArea;        // on the unseen canvas; in the window
static Layer *Box = nullptr; static void *BoxTable = nullptr; static bool Skip = false, On = false;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }

static void *Window() { return (char *)Box + Hit.surface; }
// a layer's canvas is an object of its own that points to the one the letters go to
static bool Holds(void *canvas) {
  if (!canvas || !Canvas) return false;
  if (canvas == Canvas || canvas == Source) return true;
  if (Source) return false;
  __try { for (int i = 1; i < 32; i++) if (((void **)canvas)[i] == Canvas) { Source = canvas; return true; } } __except (EXCEPTION_EXECUTE_HANDLER) {}
  return false;
}
static bool IsLayer(const Layer *l) {
  __try { return (l->visible == 0 || l->visible == 1) && l->width >= 320 && l->width <= 8192 && l->height >= 240 && l->height <= 8192 && l->x > -8192 && l->x < 8192 && l->y > -8192 && l->y < 8192; }
  __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
// fading in or out counts from the middle on
static bool OnScreen() { return Box && Box->table == BoxTable && Box->visible == 1 && !(Box->opacity < 128.f); }
static void Tell(DWORD now) {
  if (!On || Shown.empty()) return;
  BodyPage::Frame f; f.width = Box->width; f.height = Box->height; f.rest = 80;
  SilkyText::Place(Shown, Box->x, Box->y, &f); Page.show(f, now);
}
static void Put(const std::vector<Ink> &ink, void *canvas) { // the ones left out, by the game's own routine
  if (!Font || !canvas) return;
  const int size = Font[1];
  for (const Ink &i : ink) if (i.left) { Font[1] = i.size; ((DrawLetter)LetterAs)(Font, nullptr, i.ch, i.x, i.y, i.argb, i.edge, canvas, i.style); }
  Font[1] = size;
}
static void Whole() {
  Put(Drawn, Canvas); if (Box && Box->table == BoxTable) Put(Shown, Window());
  for (Ink &i : Drawn) i.left = false;
  for (Ink &i : Shown) i.left = false;
  Skip = false; Page.setHide(false);
}
static bool Odd(const std::vector<Ink> &ink) { for (const Ink &i : ink) if (!SilkyText::Readable(i.ch)) return true; return false; }
// a line that stands when the hide comes on. Without the sizes of both canvases it waits for the next one
static void Away() {
  if (Skip || Odd(Drawn) || Odd(Shown) || !DrawnArea.w || !ShownArea.w || !Box || Box->table != BoxTable) return;
  if (!Drawn.empty()) Fill(Source ? Source : Canvas, nullptr, DrawnArea.x, DrawnArea.y, DrawnArea.w, DrawnArea.h, 0, 1);
  if (!Shown.empty()) Fill(Window(), nullptr, ShownArea.x, ShownArea.y, ShownArea.w, ShownArea.h, 0, 1);
  for (Ink &i : Drawn) i.left = true;
  for (Ink &i : Shown) i.left = true;
  Skip = true; Page.setHide(true);
}
static void __fastcall CopyGate(void *canvas, void *edx, int x, int y, int w, int h, void *from, int fx, int fy, int mode) {
  Copy(canvas, edx, x, y, w, h, from, fx, fy, mode);
  if (Drawn.empty() || GetCurrentThreadId() != Thread || !Holds(from)) return;
  Alone([&] {
    Layer *l = (Layer *)((char *)canvas - Hit.surface); if (!IsLayer(l)) return 0;
    if (l != Box) { Box = l; BoxTable = l->table; Shown.clear(); ShownArea = Area(); On = OnScreen(); }
    if (Shown.size() == Drawn.size()) return 0;
    // the whole of what is written so far: the reader has no use for one letter at a time
    if (Page.hide != Skip) { Page.leave(); Page.setHide(Skip); }
    Shown = Drawn; Tell(GetTickCount()); return 1;
  });
}
static void __fastcall FillGate(void *canvas, void *edx, int x, int y, int w, int h, unsigned argb, int mode) {
  Fill(canvas, edx, x, y, w, h, argb, mode);
  if (GetCurrentThreadId() != Thread) return;
  if (Box && canvas == Window()) Alone([&] { ShownArea = {x, y, w, h}; Shown.clear(); Page.leave(); return 0; });
  else if (Holds(canvas)) Alone([&] { DrawnArea = {x, y, w, h}; Drawn.clear(); return 0; });
}
// the canvas is there: its copy and its fill are known now
static bool Follow(void *canvas) {
  void **table = *(void ***)canvas; void *copy = table[Hit.blit / 4], *fill = table[Hit.fill / 4];
  if (MH_CreateHook(copy, (void *)CopyGate, (void **)&Copy) != MH_OK) return false;
  if (MH_CreateHook(fill, (void *)FillGate, (void **)&Fill) != MH_OK) { MH_RemoveHook(copy); return false; }
  if (MH_EnableHook(copy) == MH_OK && MH_EnableHook(fill) == MH_OK) { Msg::Log("ToMe_DRAWRUN engine=silky window copy=%x fill=%x", (unsigned)(uintptr_t)copy, (unsigned)(uintptr_t)fill); return true; }
  MH_RemoveHook(copy); MH_RemoveHook(fill); return false;
}
// args: ch, x, y, argb, edge, canvas, style; 1: not drawn
static int __cdecl Taken(int *font, const int *args) {
  return Alone([&] {
    if (Failed) return 0;
    void *canvas = (void *)(uintptr_t)args[5]; Thread = GetCurrentThreadId(); Font = font;
    if (!Followed) { if (!Follow(canvas)) { Failed = true; Msg::Log("ToMe_DRAWRUN engine=silky body off: no window"); return 0; } Followed = true; }
    if (canvas != Canvas) { Canvas = canvas; Source = nullptr; Drawn.clear(); }
    if (Drawn.empty()) Skip = Hide && host_connected; // the reader hears of it with the line, the window may still have the last one
    const Ink i{(wchar_t)args[0], args[1], args[2], font[1], (unsigned)args[3], (unsigned)args[4], args[6], false};
    if (Skip && !SilkyText::Readable(i.ch)) Whole(); // the reader cannot draw this one: the whole page is the game's
    if (Drawn.size() < 2048) { Drawn.push_back(i); Drawn.back().left = Skip; return (int)Skip; }
    return 0;
  });
}
static __declspec(naked) void LetterGate() {
  __asm {
    mov eax, [ebp + 4]
    cmp eax, Said
    jne game
    push ecx
    push edx
    lea eax, [esp + 12]
    push eax
    push ecx
    call Taken
    add esp, 8
    pop edx
    pop ecx
    test eax, eax
    jz game
    ret 28
    game:
    jmp dword ptr [LetterAs]
  }
}
static bool Locate() {
  const CodePattern::Image m = CodePattern::Loaded(); if (!m.text) return false;
  Hit = SilkyBodySig::Find(m); if (*Hit.why) { if (Hit.said) Msg::Log("ToMe_DRAWRUN engine=silky body off: %s", Hit.why); return false; }
  Said = Hit.said; return true;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  void *letter = (void *)(uintptr_t)Hit.letter;
  return MH_CreateHook(letter, (void *)LetterGate, &LetterAs) == MH_OK && MH_EnableHook(letter) == MH_OK;
}
// the window went away, or came back as it was: the engine draws nothing again for that
static void Look() {
  const bool on = OnScreen(); if (on == On) return;
  On = on; if (on) Tell(GetTickCount()); else Page.gone();
}
static void Turn() { Alone([] { if (Hide) Away(); else if (Skip) Whole(); return 0; }); } // on the game's thread
static DWORD WINAPI Watch(void *) {
  bool owed = false;
  for (int n = 0;; n++, Sleep(25)) {
    if (n % 4 == 0) {
      const bool asked = EngineBody::Control();
      if (asked && !Installed) {
        if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=silky body off: hook failed"); return 0; }
        Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=silky body on: letter=%x said=%x", Hit.letter, Hit.said);
      }
      if (!Installed) continue;
      if (Failed) return 0;
      EngineBody::Ready("silky", true);
      if (InterlockedExchange(&Hide, asked) != (LONG)asked) { owed = true; if (asked) BodyStream::Undrawn("silky"); }
      if (owed && (!Thread || EngineBody::OnGameThread(Thread, Turn))) owed = false;
    }
    if (Installed) Alone([] { Look(); Page.tick(GetTickCount()); return 0; });
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (!LocateSafe()) return;
  Msg::Log("ToMe_DRAWRUN engine=silky found");
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace SilkyBody { static void Arm() {} }
#endif

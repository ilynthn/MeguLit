// SPDX-License-Identifier: GPL-3.0-or-later
// Silky's with Unicode scripts, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-silky-embed.md):
// the characters of the scenario text are not drawn, and each one's place goes to the reader (SilkyBodySig.h, SilkyText.h, BodyPage.h).
//
// The engine draws a message once, onto a canvas nobody sees, and copies it from there into the message window; nothing is drawn again as
// long as the line stands. So every character is kept with its place: when the hide goes off the ones left out are drawn after all, by the
// game's own routine on the game's own thread, and when it goes on the line that stands is wiped with the engine's own fill.
// The window is a layer with a place and a switch of its own, which menus, the history and "hide the window" turn off. The history and
// the options are written with the same routine onto canvases of their own: letters left out there are drawn before that canvas is copied on.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <intrin.h>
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
typedef void(__fastcall *LayPart)(void *canvas, void *, int x, int y, int w, int h, void *from, int fx, int fy);
typedef void(__fastcall *FillPart)(void *canvas, void *, int x, int y, int w, int h, unsigned argb, int mode);
// what a layer begins with; opacity: 0..255
struct Layer { void *table; int serial, visible, x, y, width, height; float opacity; };
static SilkyBodySig::Hit Hit; static DrawLetter Letter = nullptr; static CopyPart Copy = nullptr; static LayPart Lay = nullptr; static FillPart Fill = nullptr;
static uintptr_t Said = 0; static void *LetterAs = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("silky", BodyStream::Speak);
static volatile LONG Hide = 0; static bool Installed = false, Followed = false, Failed = false; static DWORD Thread = 0;
struct Area { int x = 0, y = 0, w = 0, h = 0; };
// a canvas nobody sees: the message has one, the history another. holder: the object that points to it; fresh: its letters were left out and
// not copied anywhere yet; shown: they are what the window has
struct Paper { void *canvas = nullptr, *holder = nullptr; std::vector<Ink> ink; Area area; bool skip = false, fresh = false, shown = false; };
static std::vector<Paper> Papers; static int *Font = nullptr;
static std::vector<Ink> Shown; static Area ShownArea;                         // in the window
static Layer *Box = nullptr; static void *BoxTable = nullptr; static bool On = false;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }

static bool Stands() { return Box && Box->table == BoxTable; }
static void *Window() { return (char *)Box + Hit.surface; }
static int Link = 0; // the word of a holder that points to its canvas, the same in all of them
static bool Points(void *object, void *canvas) {
  __try { for (int i = Link ? Link : 1; i < (Link ? Link + 1 : 32); i++) if (((void **)object)[i] == canvas) { Link = i; return true; } } __except (EXCEPTION_EXECUTE_HANDLER) {}
  return false;
}
// a layer's canvas is an object of its own that points to the one the letters go to
static Paper *Held(void *canvas) {
  if (!canvas) return nullptr;
  for (Paper &p : Papers) if (canvas == p.canvas) return &p;
  for (Paper &p : Papers) if (Points(canvas, p.canvas)) { p.holder = canvas; return &p; }
  return nullptr;
}
static bool IsLayer(const Layer *l) {
  __try { return (l->visible == 0 || l->visible == 1) && l->width >= 320 && l->width <= 8192 && l->height >= 240 && l->height <= 8192 && l->x > -8192 && l->x < 8192 && l->y > -8192 && l->y < 8192; }
  __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
// fading in or out counts from the middle on
static bool OnScreen() { return Stands() && Box->visible == 1 && !(Box->opacity < 128.f); }
static void Tell(DWORD now) {
  if (!On || Shown.empty()) return;
  BodyPage::Frame f; f.width = Box->width; f.height = Box->height; f.rest = 80;
  SilkyText::Place(Shown, Box->x, Box->y, &f); Page.show(f, now);
}
static bool Put(std::vector<Ink> &ink, void *canvas) { // the ones left out, by the game's own routine
  if (!Font || !canvas) return false;
  const int size = Font[1]; bool any = false;
  for (Ink &i : ink) if (i.left) { any = true; i.left = false; Font[1] = i.size; ((DrawLetter)LetterAs)(Font, nullptr, i.ch, i.x, i.y, i.argb, i.edge, canvas, i.style); }
  Font[1] = size; return any;
}
static void Back(Paper &p) { Put(p.ink, p.canvas); p.skip = p.fresh = false; }
static void WindowBack() { if (Stands() && Put(Shown, Window())) Page.setHide(false); }
static void Whole() { for (Paper &p : Papers) Back(p); WindowBack(); }
static bool Odd(const std::vector<Ink> &ink) { for (const Ink &i : ink) if (!SilkyText::Readable(i.ch)) return true; return false; }
// a line that stands when the hide comes on. Without the sizes of both canvases it waits for the next one
static void Away() {
  if (Shown.empty() || Shown[0].left || !ShownArea.w || !Stands()) return;
  Paper *p = nullptr; for (Paper &q : Papers) if (q.shown) p = &q;
  if (Odd(Shown) || (p && (Odd(p->ink) || !p->area.w))) return;
  if (p) { Fill(p->holder ? p->holder : p->canvas, nullptr, p->area.x, p->area.y, p->area.w, p->area.h, 0, 1); for (Ink &i : p->ink) i.left = true; p->skip = true; }
  Fill(Window(), nullptr, ShownArea.x, ShownArea.y, ShownArea.w, ShownArea.h, 0, 1);
  for (Ink &i : Shown) i.left = true;
  Page.setHide(true);
}
// the history, the options, whatever else is written with the scenario's routine: it goes elsewhere than into the message window, so it is the game's
static void Elsewhere(Paper *p) { if (p && p->fresh) Alone([&] { Back(*p); return 0; }); }
static void __fastcall LayGate(void *canvas, void *edx, int x, int y, int w, int h, void *from, int fx, int fy) {
  if (GetCurrentThreadId() == Thread) Elsewhere(Held(from));
  Lay(canvas, edx, x, y, w, h, from, fx, fy);
}
static void __fastcall CopyGate(void *canvas, void *edx, int x, int y, int w, int h, void *from, int fx, int fy, int mode) {
  Paper *p = GetCurrentThreadId() == Thread ? Held(from) : nullptr; const bool window = p && Stands() && canvas == Window();
  if (!window) Elsewhere(p);
  Copy(canvas, edx, x, y, w, h, from, fx, fy, mode);
  if (window) Alone([&] {
    p->fresh = false; if (p->ink.empty() || (p->shown && Shown.size() == p->ink.size())) return 0;
    // the whole of what is written so far: the reader has no use for one letter at a time
    if (Page.hide != p->skip) { Page.leave(); Page.setHide(p->skip); }
    for (Paper &q : Papers) q.shown = &q == p;
    Shown = p->ink; Tell(GetTickCount()); return 1;
  });
}
static void __fastcall FillGate(void *canvas, void *edx, int x, int y, int w, int h, unsigned argb, int mode) {
  const bool begins = (uintptr_t)_ReturnAddress() == Hit.wiped; // the message window's own code: which layer it is, is known from here
  Fill(canvas, edx, x, y, w, h, argb, mode);
  if (GetCurrentThreadId() != Thread) return;
  Layer *l = (Layer *)((char *)canvas - Hit.surface);
  if ((begins && IsLayer(l)) || (Stands() && canvas == Window())) Alone([&] {
    if (l != Box || !Stands()) { Box = l; BoxTable = l->table; On = OnScreen(); }
    ShownArea = {x, y, w, h}; Shown.clear(); Page.leave(); return 0;
  });
  else if (Paper *p = Held(canvas)) Alone([&] { p->area = {x, y, w, h}; p->ink.clear(); p->fresh = p->shown = false; return 0; });
}
// the canvas is there: its copy and its fill are known now
static bool Follow(void *canvas) {
  void **table = *(void ***)canvas; void *copy = table[Hit.blit / 4], *fill = table[Hit.fill / 4], *lay = table[Hit.over / 4];
  if (MH_CreateHook(copy, (void *)CopyGate, (void **)&Copy) != MH_OK) return false;
  if (MH_CreateHook(fill, (void *)FillGate, (void **)&Fill) != MH_OK) { MH_RemoveHook(copy); return false; }
  if (MH_CreateHook(lay, (void *)LayGate, (void **)&Lay) != MH_OK) { MH_RemoveHook(copy); MH_RemoveHook(fill); return false; }
  if (MH_EnableHook(copy) == MH_OK && MH_EnableHook(fill) == MH_OK && MH_EnableHook(lay) == MH_OK) { Msg::Log("ToMe_DRAWRUN engine=silky window copy=%x fill=%x", (unsigned)(uintptr_t)copy, (unsigned)(uintptr_t)fill); return true; }
  MH_RemoveHook(copy); MH_RemoveHook(fill); MH_RemoveHook(lay); return false;
}
// args: ch, x, y, argb, edge, canvas, style; 1: not drawn
static int __cdecl Taken(int *font, const int *args) {
  return Alone([&] {
    if (Failed) return 0;
    void *canvas = (void *)(uintptr_t)args[5]; Thread = GetCurrentThreadId(); Font = font;
    if (!Followed) { if (!Follow(canvas)) { Failed = true; Msg::Log("ToMe_DRAWRUN engine=silky body off: no window"); return 0; } Followed = true; }
    Paper *p = nullptr; for (Paper &q : Papers) if (q.canvas == canvas) p = &q;
    if (!p) { if (Papers.size() == 8) Papers.erase(Papers.begin()); Papers.emplace_back(); p = &Papers.back(); p->canvas = canvas; }
    if (p->ink.empty()) p->skip = Hide && host_connected; // the reader hears of it with the line, the window may still have the last one
    const Ink i{(wchar_t)args[0], args[1], args[2], font[1], (unsigned)args[3], (unsigned)args[4], args[6], false};
    if (p->skip && !SilkyText::Readable(i.ch)) { Back(*p); if (p->shown) WindowBack(); } // the reader cannot draw this one: the whole page is the game's
    if (p->ink.size() >= 2048) return 0;
    p->ink.push_back(i); p->ink.back().left = p->skip; if (p->skip) p->fresh = true;
    return (int)p->skip;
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
  On = on; if (!on) Page.gone();
  Msg::Log("ToMe_DRAWRUN engine=silky window=%d", (int)on); // the reader need not work it out from the picture
  if (on) Tell(GetTickCount());
}
static void Turn() { Alone([] { if (Hide) Away(); else Whole(); return 0; }); } // on the game's thread
static DWORD WINAPI Watch(void *) {
  bool owed = false;
  ControlWait::Poll file;
  for (;; Sleep(25)) {
    if (file.due(100)) {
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

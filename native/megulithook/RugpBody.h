// SPDX-License-Identifier: GPL-3.0-or-later
// rUGP (age), a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-rugp-embed.md): the characters
// of the message box are not drawn, and each one's place goes to the reader (RugpBodySig.h, BodyPage.h).
//
// The box puts its text on the game's picture character by character: once when it is typed, and all of the page again whenever that part
// of the picture is painted anew. Both places ask the picture to draw one character within a clip and go on by the width it answers, so an
// empty clip leaves the character out and everything else as it was. The box that types is the dialogue. While it shows the log of the
// game, the text stays the game's. When the hide goes on or off the box is asked to be painted again.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <string>
#include "MinHook.h"
#include "RugpBodySig.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
namespace RugpBody {
static RugpBodySig::Hit Hit; static void *Typed = nullptr, *Again = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT;
static BodyPage::Page Page("rugp", BodyStream::Speak);
static volatile LONG Hide = 0, Owed = 0; static bool Installed = false;
static BYTE *Box = nullptr; static DWORD Class = 0;  // the box that types, and its class table: it is that box as long as this stands there
static BodyPage::Frame Pass; static DWORD Last = 0;  // the characters since the box began its page; the number of the last one
static bool Odd = false;                             // a character the reader cannot draw: the page stays the game's
static int Empty = 0;                                // ticks in a row that found nothing laid out in the box
static DWORD Thread = 0;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
static DWORD U32(const BYTE *p) { return *(const DWORD *)p; }
static long S16(const BYTE *p) { return *(const short *)p; }
typedef int(__fastcall *DrawFn)(void *side, void *, int x, int y, const short *clip, short *inked, unsigned ch, const DWORD *style);
typedef const BYTE *(__fastcall *ObjectFn)(DWORD reference, void *);
static const short Nowhere[4] = {-32000, -32000, 0, 0}; // x, y, width, height

static std::string Utf8(unsigned ch) {
  const char raw[2] = {(char)(ch > 255 ? ch >> 8 : ch), (char)ch}; const int n = ch > 255 ? 2 : 1; if (!EngineBody::Readable(raw, n)) return "";
  wchar_t w[4]; char u[16]; const int k = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, raw, n, w, 4), m = k > 0 ? WideCharToMultiByte(CP_UTF8, 0, w, k, u, sizeof u, nullptr, nullptr) : 0;
  return std::string(u, m > 0 ? m : 0);
}
// does the text rest after the character that is being drawn? What comes next in the box's buffer says so: another character, or a wait
static bool Rests(const BYTE *box) {
  const BYTE *stream = box + Hit.stream, *bytes = (const BYTE *)(uintptr_t)U32(stream + 4); const DWORD mask = U32(stream + 0x10);
  DWORD at = U32(box + Hit.next); const DWORD end = U32(box + Hit.end);
  for (int i = 0; i < 16 && (int)(end - at) >= 2; i++) {
    const unsigned code = *(const WORD *)(bytes + (at & mask)); at += 2;
    if (code >= 0x1f || code == 12 || code == 13) return false;                                // a character (12, 13: a quotation mark)
    if (code == 0 || code == 2 || code == 3 || code == 4 || code == 8 || code == 9 || code == 14) return true; // a click, a new page
    at += code == 6 || code == 11 ? 2 : code == 10 || code == 15 ? 4 : 0;                       // 1: a new row, 5: a pause, others: with their argument
  }
  return true;
}
static void Apply() { Page.setHide(Hide && host_connected && !Odd); }
static void Fresh() { Pass = BodyPage::Frame(); Last = 0; Odd = false; }
// how far the page as it is drawn now is from the page as it was said
static bool Moved(long *dx, long *dy) {
  if (Pass.glyphs.empty() || !Page.size()) return false;
  *dx = Pass.glyphs[0].at.x - Page.page.glyphs[0].at.x; *dy = Pass.glyphs[0].at.y - Page.page.glyphs[0].at.y; return *dx || *dy;
}
// one character is about to be drawn -> leave it out
static int Glyph(BYTE *box, bool typed, void *side, DrawFn draw, const int *args) {
  const unsigned ch = (unsigned)args[4]; const DWORD *style = (const DWORD *)(uintptr_t)args[5];
  if (box[Hit.log]) { if (box == Box) { Page.gone(); Fresh(); } return 0; }
  if (box != Box) { if (!typed) return 0; Page.leave(); Fresh(); Box = box; Class = U32(box); }
  const DWORD index = U32(box + Hit.index); Empty = 0;
  if (Pass.glyphs.empty() || index <= Last) {
    if (typed) { Page.leave(); Odd = false; if (index > 2) InterlockedExchange(&Owed, 1); } // typed from here: a new page. Its beginning was not seen: once more, all of it
    Pass.glyphs.clear();
  }
  Last = index;
  const BYTE *font = ((ObjectFn)(uintptr_t)U32((const BYTE *)(uintptr_t)Hit.object))(style[0], nullptr); const long size = *(const WORD *)(font + 0x60);
  short inked[4]; const int width = (short)draw(side, nullptr, args[0], args[1], Nowhere, inked, ch, style);
  const BYTE *picture = (const BYTE *)side - Hit.picture; const std::string text = Utf8(ch);
  Pass.width = S16(picture + 0x48); Pass.height = S16(picture + 0x4a); Pass.rest = Rests(box) ? 60 : 1500;
  if (Pass.width < 320 || Pass.height < 200 || size <= 0 || size > 400) return 0;
  if (text.empty() && !Odd) { Odd = true; InterlockedExchange(&Owed, 1); }
  Pass.glyphs.push_back({{(short)args[0], (short)args[1], width > 0 ? width : size, text.empty() ? "?" : text}, size, style[1] & 0xffffff});
  const size_t k = Pass.glyphs.size() - 1; long dx = 0, dy = 0; const bool moved = Moved(&dx, &dy);
  if (k < Page.size()) {
    const EngineBody::Cell &a = Page.page.glyphs[k].at, &b = Pass.glyphs[k].at;
    if (a.text == b.text && b.x - a.x == dx && b.y - a.y == dy) return Page.hide && host_connected;
  } else if (moved && k && k == Page.size()) Page.move(dx, dy, S16(box + Hit.top));
  Apply(); Page.show(Pass, GetTickCount());
  return Page.hide && host_connected;
}
// regs: as pushad leaves them, the call's arguments right behind
static void __cdecl Site(DWORD *regs, int typed) {
  Thread = GetCurrentThreadId(); int *args = (int *)(regs + 8); void *side = (void *)(uintptr_t)regs[6];
  BYTE *box = (BYTE *)(uintptr_t)regs[7 - (typed ? Hit.typedBox : Hit.againBox)];
  if (Alone([&] { return Glyph(box, typed != 0, side, (DrawFn)(uintptr_t)U32((const BYTE *)(uintptr_t)U32((const BYTE *)side) + Hit.draw), args); })) args[2] = (int)(uintptr_t)Nowhere;
}
static __declspec(naked) void TypedGate() {
  __asm {
    pushad
    mov eax, esp
    push 1
    push eax
    call Site
    add esp, 8
    popad
    jmp dword ptr [Typed]
  }
}
static __declspec(naked) void AgainGate() {
  __asm {
    pushad
    mov eax, esp
    push 0
    push eax
    call Site
    add esp, 8
    popad
    jmp dword ptr [Again]
  }
}
static bool Alive() { return Box && U32(Box) == Class; }
static bool OnScreen() { return Alive() && !(Box[Hit.hidden] & 2); }
// on the game's thread: from now on the page is hidden or not, and the box is painted again
static void Repaint() {
  BYTE *box = nullptr; Alone([&] { if (Alive()) box = Box; Apply(); return 0; });
  __try { if (box) ((void(__fastcall *)(BYTE *, void *, BYTE *))(uintptr_t)U32((const BYTE *)(uintptr_t)U32(box) + Hit.invalidate))(box, nullptr, box + Hit.rect); } __except (EXCEPTION_EXECUTE_HANDLER) {}
}
static void Tick() {
  static long lastX = 0, lastY = 0; long dx = 0, dy = 0;
  if (!Alive()) { if (Box) { Page.gone(); Fresh(); Box = nullptr; } return; }
  if (Page.size() && !OnScreen()) { Page.gone(); Fresh(); return; }
  // the box was emptied. While it is painted the count begins at 0 too, so once is not enough
  if (Page.size() && !U32(Box + Hit.index)) { if (++Empty >= 2) { Page.leave(); Fresh(); Empty = 0; } } else Empty = 0;
  if (Pass.glyphs.size() == Page.size() && Moved(&dx, &dy) && dx == lastX && dy == lastY) { Page.move(dx, dy, S16(Box + Hit.top)); dx = dy = 0; }
  lastX = dx; lastY = dy;
  Page.tick(GetTickCount());
}
static bool Locate() {
  for (const wchar_t *name : {L"vm60.dll", L"rvmm.dll"}) {
    const HMODULE module = GetModuleHandleW(name); if (!module) continue;
    const CodePattern::Image m = CodePattern::Loaded(module); if (!m.text) continue;
    Hit = RugpBodySig::Find(m); if (!*Hit.why) return true;
    Msg::Log("ToMe_DRAWRUN engine=rugp body off: %s", Hit.why);
  }
  return false;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  void *typed = (void *)(uintptr_t)Hit.typed, *again = (void *)(uintptr_t)Hit.again;
  return MH_CreateHook(typed, (void *)TypedGate, &Typed) == MH_OK && MH_CreateHook(again, (void *)AgainGate, &Again) == MH_OK && MH_EnableHook(again) == MH_OK && MH_EnableHook(typed) == MH_OK;
}
// the box's module comes after the engine's own: a game that asks something first (it was not closed the last time) loads it when that is answered
static bool Waits() { return GetModuleHandleW(L"rvmm.dll") && !GetModuleHandleW(L"vm60.dll"); }
static DWORD WINAPI Watch(void *) {
  while (Waits()) Sleep(100);
  if (!LocateSafe()) return 0;
  for (;; Sleep(50)) {
    EngineBody::Ready("rugp", true); // said before anything is asked for: a game known by another build of it is asked only then (core/profiles/index.cjs)
    const bool asked = EngineBody::Control();
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=rugp body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=rugp body on: typed %x again %x", Hit.typed, Hit.again);
    }
    if (!Installed) continue;
    if (InterlockedExchange(&Hide, asked) != (LONG)asked) { InterlockedExchange(&Owed, 1); if (asked) BodyStream::Undrawn("rugp"); }
    if (InterlockedExchange(&Owed, 0) && Box && !EngineBody::OnGameThread(Thread, Repaint)) InterlockedExchange(&Owed, 1);
    Alone([] { Tick(); return 0; });
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (once) { EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (!GetModuleHandleW(L"rvmm.dll") || InterlockedExchange(&once, 1)) return;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace RugpBody { static void Arm() {} }
#endif

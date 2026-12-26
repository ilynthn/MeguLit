// SPDX-License-Identifier: GPL-3.0-or-later
// Luca System, 64-bit, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-luca-embed.md): the rows
// of the message are not drawn, and each character's place goes to the reader (LucaBodySig.h, LucaText.h, BodyPage.h). The engine draws every
// row again each frame, so nothing is kept back: the frame after the hide went off, or MeguLit is gone, has the line whole.
#pragma once
#ifdef _WIN64
#include <windows.h>
#include <intrin.h>
#include "MinHook.h"
#include "BodyAway.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "LucaBodySig.h"
#include "LucaText.h"
namespace LucaBody {
typedef unsigned char u8;
typedef void *(*DrawRow)(const u8 *row, int alpha, int flag, void *); typedef void *(*DrawText)(void *text, int alpha, int flag, void *);
typedef const u8 *(*FontOf)(int set, int size, int, int);
static LucaBodySig::Found At; static u8 *Base = nullptr;
static DrawRow RowAs = nullptr; static DrawText TextAs = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("luca", BodyStream::Speak);
static volatile LONG Hide = 0, Named = 0; static bool Installed = false;
// the message being drawn now, on the game's thread
static bool Now = false, Leave = false, Typing = false, OddPage = false; static int Rows = 0, Told = 0; static BodyAway::Absence Gone; static std::vector<LucaText::Ink> Ink;
enum : DWORD { Away = 200 }; // ms the game goes on without the message window: a menu or the log lies over it, or the scene is over

// a menu lies over the window and the game goes on drawing the line under it, darker: the line is the game's as long
static bool Covered() { return Base[At.nested] && *(u8 **)(Base + At.front) != Base + At.scene; }
static LucaText::Cell Measure(const u8 *row, const u8 *glyph, wchar_t ch) {
  const u8 *font = LucaText::At<const u8 *>(row, 0x68); const signed char set = (signed char)glyph[0x12];
  if (!font) font = ((FontOf)(Base + At.font))(set < 0 ? -set : 0, glyph[0x16], -1, (signed char)row[0x25]);
  if (!font) return {};
  return {LucaText::At<int>(font, 4), LucaText::At<int>(font, 8), (signed char)font[0x4001e + LucaText::At<unsigned short>(font, 0x1e + 2 * (size_t)ch)]};
}
static void Take(const u8 *row) {
  const u8 *glyphs = LucaText::At<const u8 *>(row, At.glyphs); if (!glyphs) return;
  const size_t from = Ink.size(); LucaText::Row(row, glyphs, Rows++, [&](const u8 *g, wchar_t ch) { return Measure(row, g, ch); }, &Ink, &Typing);
  if (Told < 6 && Ink.size() > from) { Told++; const LucaText::Ink &k = Ink[from]; Msg::Log("ToMe_DRAWRUN engine=luca letter=%x at=%d,%d w=%d size=%d row=%d,%d,%d picture=%dx%d", k.ch, k.x, k.y, k.w, k.size, (int)LucaText::At<short>(row, 8), (int)(signed char)row[0x1e], (int)row[0x24], *(int *)(Base + At.height - 4), *(int *)(Base + At.height)); }
}
static void End() {
  const DWORD now = GetTickCount(); Gone.here(now); const bool odd = LucaText::Odd(Ink); OddPage = odd; Page.setHide(Leave && !odd);
  if (Ink.empty()) { if (Page.size()) Page.leave(); return; }
  BodyPage::Frame f; f.width = *(int *)(Base + At.height - 4); f.height = *(int *)(Base + At.height); f.rest = Typing ? 600 : 80;
  LucaText::Place(Ink, &f); Page.show(f, now);
}
template <class F> static void Alone(F f) { AcquireSRWLockExclusive(&Lock); __try { f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); }
static void *TextGate(void *text, int alpha, int flag, void *more) {
  bool message = (u8 *)_ReturnAddress() == Base + At.said && alpha;
  if (message && Covered()) { Alone([] { Page.gone(); }); message = false; }
  if (message) Alone([] { Now = true; Leave = Hide && host_connected && !OddPage; Typing = false; Rows = 0; Ink.clear(); });
  void *r = TextAs(text, alpha, flag, more);
  if (message) { Alone([] { End(); }); Now = false; }
  return r;
}
static void *RowGate(const u8 *row, int alpha, int flag, void *more) {
  if (!Now) return RowAs(row, alpha, flag, more);
  Alone([&] { Take(row); });
  return Leave ? nullptr : RowAs(row, alpha, flag, more);
}
static bool LocateSafe(const char **why) {
  __try {
    Base = (u8 *)GetModuleHandleW(nullptr); LucaBodySig::Image m{Base, ((IMAGE_NT_HEADERS *)(Base + ((IMAGE_DOS_HEADER *)Base)->e_lfanew))->OptionalHeader.SizeOfImage};
    if (!m.open() || !LucaBodySig::Marked(m)) return *why = nullptr, false; // another engine
    return !(*why = LucaBodySig::Find(m, &At));
  } __except (EXCEPTION_EXECUTE_HANDLER) { *why = "unreadable"; return false; }
}
static void Turn() { Alone([] { Gone.turn(GetTickCount()); }); }
static void Tick(DWORD now) { Alone([&] { if (Page.size() && !Now && Gone.gone(now, Away)) Page.gone(); else Page.tick(now); }); }
static bool Install() {
  BodyAway::InstallPump(Turn);
  void *row = Base + At.row, *text = Base + At.text;
  if (MH_CreateHook(row, (void *)RowGate, (void **)&RowAs) != MH_OK) return false;
  if (MH_CreateHook(text, (void *)TextGate, (void **)&TextAs) != MH_OK) { MH_RemoveHook(row); return false; }
  if (MH_EnableHook(row) == MH_OK && MH_EnableHook(text) == MH_OK) return true;
  MH_RemoveHook(text); MH_RemoveHook(row); return false;
}
static DWORD WINAPI Watch(void *) {
  // Steam's wrapper puts the code in place only once the program begins
  const char *why; for (int i = 0; !LocateSafe(&why); i++) { if (!why) return 0; if (i > 20) { Msg::Log("ToMe_DRAWRUN engine=luca body off: %s", why); return 0; } Sleep(500); }
  for (;; ControlWait::Pause(100)) {
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=luca found");
    const bool asked = EngineBody::Control();
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=luca body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=luca body on: row=%x text=%x said=%x", At.row, At.text, At.said);
    }
    if (!Installed) continue;
    EngineBody::Ready("luca", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("luca");
    Tick(GetTickCount());
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { InterlockedExchange(&Named, 0); EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace LucaBody { static void Arm() {} }
#endif

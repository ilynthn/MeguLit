// SPDX-License-Identifier: GPL-3.0-or-later
// A game on DxLib alone, nobody calibrated (draw.engineBody; docs/engine-dxlib-embed.md): the dialogue is not drawn, and each
// character's place goes to the reader. DxTextLane.h tells the dialogue from everything else the game writes; DxText.h is the one
// routine it is all written with. The game draws its screen again every frame, so nothing has to be put back when the hide goes off.
#pragma once
#ifndef _WIN64
#include "DxText.h"
#include "WolfBodySig.h"
#include "DxTextLane.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
namespace DxLibBody {
static SRWLOCK Lock = SRWLOCK_INIT;
static BodyPage::Page Page("dxlib", BodyStream::Speak); static DxTextLane::Lane Lane(Page);
static volatile LONG Hide = 0; static bool Installed = false; static volatile LONG Named = 0;
static std::map<unsigned, DxText::Later> Kept; static unsigned Serial = 0; static DWORD Drawer = 0; // held calls by the piece's id; the thread the game draws on
static HWND Window = nullptr; static bool Odd = false;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }

static BOOL CALLBACK Biggest(HWND w, LPARAM best) {
  RECT a, b; if (!IsWindowVisible(w) || !GetClientRect(w, &a)) return TRUE;
  HWND *to = (HWND *)best; if (!*to || (GetClientRect(*to, &b) && a.right * a.bottom > b.right * b.bottom)) *to = w;
  return TRUE;
}
// drawn on a surface of another shape than the window, the text goes to the screen some other way: its place there is not known
static bool OnScreen(int width, int height) {
  RECT r; if (!IsWindow(Window)) { Window = nullptr; EnumThreadWindows(GetCurrentThreadId(), Biggest, (LPARAM)&Window); }
  if (!Window || !GetClientRect(Window, &r) || !r.right || !r.bottom) return false;
  const double a = (double)width / height, b = (double)r.right / r.bottom; return a / b < 1.03 && b / a < 1.03;
}
static bool TakePiece(const DxText::Piece &p) {
  DxTextLane::Piece q{p.font, p.x, p.y, p.size, p.rgb, p.width, p.height, false, DxText::Cells(p), ++Serial}; Drawer = GetCurrentThreadId();
  for (const DxText::Char &c : p.chars) q.odd |= c.odd;
  const bool taken = Lane.draw(q, Hide && host_connected && OnScreen(p.width, p.height), GetTickCount());
  if (taken && !Lane.known) Kept[q.id] = DxText::Keep(p);
  return taken;
}
static bool Take(const DxText::Piece &p) { return Alone([&] { return (int)TakePiece(p); }) != 0; }
static void OnFrame() {
  if (GetCurrentThreadId() != Drawer) return;
  Alone([] {
    if (!Lane.now.empty() || Lane.known || !Lane.held.empty()) Lane.settle(Hide && host_connected, GetTickCount());
    for (const DxTextLane::Piece &p : Lane.lost) { const auto k = Kept.find(p.id); if (k != Kept.end()) DxText::Draw(k->second); }
    Lane.lost.clear(); if (Lane.held.empty()) Kept.clear();
    return 0;
  });
}

static bool Locate() {
  const CodePattern::Image m = CodePattern::Loaded(); unsigned say;
  if (!m.text || !DxTextSig::Library(m) || WolfBodySig::Wolf(m, &say)) return false; // a Wolf game has its own observer (WolfBody.h)
  DxText::Hit = DxTextSig::Find(m, DxTextSig::Calls(m));
  if (!DxText::Hit.at) Msg::Log("ToMe_DRAWRUN engine=dxlib body off: no string draw");
  return DxText::Hit.at != 0;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static DWORD WINAPI Watch(void *) {
  for (;; Sleep(100)) {
    const bool asked = EngineBody::Control();
    // the library has no engine for a game like this until it runs (native/HookBridge.cs hookEnginePackage)
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=dxlib found");
    if (asked && !Installed) {
      if (!DxText::Install(Take) || !DxText::InstallPump(OnFrame)) { Msg::Log("ToMe_DRAWRUN engine=dxlib body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=dxlib body on: string %x arguments %x", DxText::Hit.at, DxText::Hit.abi->clean);
    }
    if (!Installed) continue;
    if (Lane.known) EngineBody::Ready("dxlib", true); // until a typed message was seen the game is read like any other
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("dxlib");
    Alone([] { if (!Hide) Page.setHide(false); Page.tick(GetTickCount()); return 0; });
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { EngineBody::Renew(); InterlockedExchange(&Named, 0); if (Installed) BodyStream::Open(); return; }
  if (!LocateSafe()) return;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace DxLibBody { static void Arm() {} }
#endif

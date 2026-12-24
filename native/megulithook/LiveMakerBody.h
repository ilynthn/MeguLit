// SPDX-License-Identifier: GPL-3.0-or-later
// LiveMaker, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-livemaker-embed.md): the
// characters of the message box are not drawn, and each one's place goes to the reader (LiveMakerBodySig.h, BodyPage.h).
//
// The message component (TLiveMes) lays a page out as a whole and then lets the characters appear one after the other. When it paints
// itself, the page is read from it: every character with its place, its opacity, its reading and its link. A page whose characters
// appear that way is the dialogue, in this component from then on; a component that never types (a name plate, a list) is left alone.
// Characters with a link are the player's choices: they stay the game's. The game only paints what changed, so when the hide goes on
// or off the component is asked to paint itself again.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <string>
#include <vector>
#include "MinHook.h"
#include "LiveMakerBodySig.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
namespace LiveMakerBody {
static LiveMakerBodySig::Hit Hit; static void *Paint = nullptr, *Draw = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT;
static BodyPage::Page Page("livemaker", BodyStream::Speak);
static volatile LONG Hide = 0; static bool Installed = false;
static BYTE *Box = nullptr;             // the component whose pages are typed
static BYTE *Journal = nullptr;         // the component that shows the game's log: the box of the dialogue, or one of its own
static BYTE *Painting = nullptr; static bool Read = false, Skip = false;
static DWORD Thread = 0;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
static DWORD U32(const BYTE *p) { return *(const DWORD *)p; }

// a virtual function of a Delphi object: the object in eax, one argument in edx
static __declspec(naked) int __cdecl Virtual(const BYTE *, unsigned, int) {
  __asm {
    push ebp
    mov ebp, esp
    push ebx
    push esi
    push edi
    mov eax, [ebp + 8]
    mov ecx, [eax]
    add ecx, [ebp + 12]
    mov edx, [ebp + 16]
    call dword ptr [ecx]
    pop edi
    pop esi
    pop ebx
    pop ebp
    ret
  }
}
static bool IsGlyph(const BYTE *item) { return U32((const BYTE *)(uintptr_t)U32(item) + Hit.drawSlot) == Hit.draw; }
static bool Linked(const BYTE *g) {
  const BYTE *link = g + Hit.link; if (!Hit.linkText) return U32(link) != 0;
  const BYTE *object = (const BYTE *)(uintptr_t)U32(link); return object && U32(object + Hit.linkText);
}
static std::string Utf8(const char *sjis, int n) {
  wchar_t w[128]; char u[400]; const int k = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, sjis, n, w, 128); if (k <= 0) return "";
  for (int i = 0; i < k; i++) if (w[i] < 0x20 || (w[i] >= 0xe000 && w[i] < 0xf900)) return "";
  const int m = WideCharToMultiByte(CP_UTF8, 0, w, k, u, sizeof u, nullptr, nullptr); return std::string(u, m > 0 ? m : 0);
}
struct Text { BodyPage::Frame frame; bool typing = false, odd = false; };
// the page the component shows. Its characters say where they stand on the canvas only while it paints itself
static bool PageOf(const BYTE *box, Text *t) {
  const BYTE *pages = (const BYTE *)(uintptr_t)U32(box + Hit.pages); const int at = (int)U32(box + Hit.at);
  if (!pages || at < 0 || at >= (int)U32(pages + 8)) return true; // no page: nothing stands there
  const BYTE *page = (const BYTE *)(uintptr_t)U32((const BYTE *)(uintptr_t)U32(pages + 4) + at * 4);
  const BYTE *shared = nullptr; const int rows = Virtual(page, 8, 0); int hiddenLeft = 0;
  if (rows < 0 || rows > 1000) return false;
  std::string reading; const BYTE *style = nullptr;
  for (int r = 0; r < rows; r++) {
    const BYTE *row = (const BYTE *)(uintptr_t)Virtual(page, 12, r); const int n = Virtual(row, 8, 0); if (n < 0 || n > 4000) return false;
    for (int i = 0; i < n; i++) {
      const BYTE *g = (const BYTE *)(uintptr_t)Virtual(row, 12, i); if (!g || !IsGlyph(g) || Linked(g)) { style = nullptr; continue; }
      const RECT *clip = (const RECT *)(g + Hit.clip); const unsigned code = Virtual(g, 0x58, 0) & 0xffff;
      if (!Virtual(g, Hit.opacity, 0)) { if (clip->right > clip->left) hiddenLeft++; continue; }
      if (hiddenLeft) { t->odd = true; continue; } // out of order: not a line that is being typed
      const char raw[2] = {(char)(code > 255 ? code >> 8 : code), (char)code}; const std::string ch = Utf8(raw, code > 255 ? 2 : 1); if (ch.empty()) { t->odd = true; continue; }
      if (!shared) shared = (const BYTE *)(uintptr_t)U32(g + 4);
      const long w = Virtual(g, 0x10, 0), h = Virtual(g, 0x14, 0), x = Virtual(g, 0x78, 0), y = Virtual(g, 0x7c, 0);
      if (w < 0 || w > 1000 || h <= 0 || h > 1000) return false;
      int ink = Virtual(g, 0x30, 0); if (ink == -1) ink = (int)U32(shared + 0xc);
      const BYTE *own = (const BYTE *)(uintptr_t)U32(g + Hit.decor); const char *ruby = own ? (const char *)(uintptr_t)U32(own + Hit.ruby) : nullptr;
      const auto styled = [&](unsigned at, unsigned base, int least) { const int v = own ? (int)U32(own + at) : -1; return v < least ? (long)U32(shared + base) : (long)v; };
      const long size = styled(Hit.size, Hit.baseSize, 1), border = styled(Hit.border, Hit.baseBorder, 0), shadow = styled(Hit.shadow, Hit.baseShadow, 0);
      if (size <= 0 || size > h || border < 0 || border > 64 || shadow < 0 || shadow > 64) return false;
      const size_t now = t->frame.glyphs.size();
      if (ruby && *ruby) {
        if (own == style && !t->frame.readings.empty()) t->frame.readings.back().n++;
        else t->frame.readings.push_back({now, 1, Utf8(ruby, (int)strnlen(ruby, 120))});
      }
      style = own;
      // the letter stands at the bottom of its box, inside its outline: over it is room for its reading
      t->frame.glyphs.push_back({{x + border, y + h - size - border - shadow, w > border * 2 + shadow ? w - border * 2 - shadow : w, ch}, size, ink < 0 ? (unsigned)EngineBody::NoColor : (unsigned)((ink & 255) << 16 | (ink & 0xff00) | (ink >> 16 & 255))});
    }
  }
  t->typing = hiddenLeft > 0; t->frame.rest = hiddenLeft ? 600 : 100;
  if (!shared) return true;
  const BYTE *canvas = (const BYTE *)(uintptr_t)U32(shared + 0x34); if (!canvas) return false;
  t->frame.width = Virtual(canvas, 0x34, 0); t->frame.height = Virtual(canvas, 0x30, 0);
  return t->frame.width >= 320 && t->frame.width <= 8192 && t->frame.height >= 240 && t->frame.height <= 8192;
}
// the component is painting and has told its page where it stands: once a painting, before its first character
static void ReadPage() {
  Read = true; Text t; Skip = false;
  if (!PageOf(Painting, &t)) { if (Painting == Box) Page.setHide(false); return; }
  if (Painting != Box && !t.typing) return;
  if (Page.replays(t.frame)) { Journal = Painting; return; } // it holds characters that are not shown yet, as a line being typed does
  Box = Painting;
  Skip = Hide && host_connected && !t.odd;
  Page.setHide(Skip); Page.show(t.frame, GetTickCount());
}
static int __cdecl Undrawn(const BYTE *glyph) { return Alone([&] { if (!Painting) return 0; if (!Read) ReadPage(); return (int)(Skip && !Linked(glyph)); }); }
static void __cdecl PaintBegins(BYTE *box) { Thread = GetCurrentThreadId(); Alone([&] { Painting = box; Read = Skip = false; return 0; }); }
// painted without a single character: its page is empty (a part of the box where no row stands says nothing)
static void __cdecl PaintDone(BYTE *box) {
  Alone([&] {
    if (!Read && box == Box && Page.size()) {
      const BYTE *pages = (const BYTE *)(uintptr_t)U32(box + Hit.pages); const int at = (int)U32(box + Hit.at);
      if (!pages || at < 0 || at >= (int)U32(pages + 8) || !Virtual((const BYTE *)(uintptr_t)U32((const BYTE *)(uintptr_t)U32(pages + 4) + at * 4), 8, 0)) Page.leave();
    }
    Painting = nullptr; return 0;
  });
}
static __declspec(naked) void PaintGate() {
  __asm {
    push eax
    push eax
    call PaintBegins
    add esp, 4
    mov eax, [esp]
    call dword ptr [Paint]
    call PaintDone
    pop eax
    ret
  }
}
static __declspec(naked) void DrawGate() {
  __asm {
    push edx
    push ecx
    push eax
    call Undrawn
    test eax, eax
    pop eax
    pop ecx
    pop edx
    jnz leave_out
    jmp dword ptr [Draw]
    leave_out:
    ret
  }
}
// is the box on the screen: it and everything it stands in is visible
static bool OnScreen(const BYTE *box) {
  if (U32(box) != Hit.page) return false;
  for (int i = 0; box && i < 16; i++, box = (const BYTE *)(uintptr_t)U32(box + Hit.parent)) if (!box[Hit.shown]) return false;
  return true;
}
static __declspec(naked) void __cdecl Repaint(DWORD, const BYTE *) { __asm { mov eax, [esp + 8]
  jmp dword ptr [esp + 4] } }
static void Again() { __try { if (Box && U32(Box) == Hit.page) Repaint(Hit.invalidate, Box); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
// The thread of the game's window: it always takes messages. An animated picture has a thread of its own; when its frame lies under the
// text it paints the box as well and then waits, for seconds, where no message reaches it. Asked there, the line stood nowhere
static BOOL CALLBACK Widest(HWND window, LPARAM best) {
  DWORD pid = 0; const DWORD thread = GetWindowThreadProcessId(window, &pid); RECT r; DWORD *b = (DWORD *)best;
  if (pid != GetCurrentProcessId() || !IsWindowVisible(window) || !GetClientRect(window, &r) || r.right < 320 || (DWORD)r.right <= b[1]) return TRUE;
  b[0] = thread; b[1] = r.right; return TRUE;
}
static DWORD WindowThread() { DWORD best[2] = {Thread, 0}; EnumWindows(Widest, (LPARAM)best); return best[0]; }
static bool AskAgain() { return EngineBody::OnGameThread(WindowThread(), Again); }

static bool Locate() {
  const CodePattern::Image m = CodePattern::Loaded(); if (!m.text) return false;
  Hit = LiveMakerBodySig::Find(m);
  if (Hit.page && *Hit.why) Msg::Log("ToMe_DRAWRUN engine=livemaker body off: %s", Hit.why);
  return !*Hit.why;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  void *paint = (void *)(uintptr_t)Hit.paint, *draw = (void *)(uintptr_t)Hit.draw;
  return MH_CreateHook(paint, (void *)PaintGate, &Paint) == MH_OK && MH_CreateHook(draw, (void *)DrawGate, &Draw) == MH_OK && MH_EnableHook(draw) == MH_OK && MH_EnableHook(paint) == MH_OK;
}
static DWORD WINAPI Watch(void *) {
  for (bool owed = false;; Sleep(100)) {
    const bool asked = EngineBody::Control();
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=livemaker body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=livemaker body on: paint %x draw %x slot %x", Hit.paint, Hit.draw, Hit.drawSlot);
    }
    if (!Installed) continue;
    EngineBody::Ready("livemaker", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked) { owed = true; if (asked) BodyStream::Undrawn("livemaker"); }
    Alone([&] { if (Journal && !OnScreen(Journal)) { Journal = nullptr; owed = true; } return 0; }); // the log is closed: the line under it is painted again
    if (owed && (!Box || AskAgain())) owed = false;
    Alone([] { if (!Hide) Page.setHide(false); if (Page.size() && !OnScreen(Box)) Page.gone(); Page.tick(GetTickCount()); return 0; });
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
namespace LiveMakerBody { static void Arm() {} }
#endif

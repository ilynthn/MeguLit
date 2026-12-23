// SPDX-License-Identifier: GPL-3.0-or-later
// AVG32, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"): the characters the script types into the
// message window are not drawn, and each one's place goes to the reader (Avg32BodySig.h). The records are RealLive's: the two engines
// share one profile (core/profiles/engines/reallive.cjs).
//
// The window keeps its text in cells, with or without a picture of them. They stay as the game wrote them: the page is the reader's as
// long as its cells hold it, and gone when the game empties them. Drawn again, the window finds those cells empty for that moment. A
// character that cannot be said, options, menus and lines read before are drawn by the game.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include "Avg32BodySig.h"
#include "EngineBodyRows.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
#ifndef AVG32_BODY_NO_HOOK
#include "MinHook.h"
#endif
namespace Avg32Body {
using namespace Avg32BodySig;
enum { ClickWait = 400, TypeRest = 48, SlowestRest = 300 };
template <class T> static T Read(uintptr_t at) { return *(const T *)at; }
static bool Wide(BYTE c) { return (c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc); }
static std::string Utf8(const BYTE *s) {
  const int n = Wide(s[0]) ? 2 : 1; wchar_t w[4]; char out[16]; const int k = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, (const char *)s, n, w, 4); if (k <= 0 || w[0] < 0x20) return "";
  if (w[0] == L' ') w[0] = 0x3000;
  const int u = WideCharToMultiByte(CP_UTF8, 0, w, k, out, sizeof out, nullptr, nullptr); return std::string(out, u > 0 ? u : 0);
}
struct Globals { uintptr_t colours, chars, cellWidth, plateMode, naming, advance, recall, width, height, open, size, palette, emit, typed, smoothReturn; };
struct Glyph { int cell; BYTE raw[2]; };
struct Page {
  Globals g{}; int mask = 0;
  std::vector<Glyph> drawn, name;          // the window's cells left undrawn
  std::vector<EngineBody::Cell> cells;     // the current message: the last of drawn
  std::string nameText; int nameX = 0, nameY = 0, size = 0; bool namePending = false, nameSaid = false; DWORD nameTick = 0;
  unsigned rgb = 0, message = 0; size_t typed = 0, told = 0; DWORD tick = 0, pace = 0;
  bool said = false, shut = false, away = false, taken = false;

  BYTE *grid() const { return Read<BYTE *>(g.chars); }
  bool holds(const std::vector<Glyph> &v) const { const BYTE *at = grid(); if (!at) return false; for (const Glyph &c : v) if (at[c.cell] != c.raw[0] || (Wide(c.raw[0]) && at[c.cell + 1] != c.raw[1])) return false; return true; }
  bool recalling() const { return Read<int>(g.recall) != 0; }
  void dialog(bool visible) { if (shut == !visible) return; shut = !visible; Msg::Log("ToMe_DIALOG engine=reallive visible=%d", visible ? 1 : 0); }
  void backlog(bool open) { if (away == open) return; away = open; Msg::Log("ToMe_ENGINE_LOG engine=reallive ev=%s", open ? "open" : "close"); }
  void dropName() { if (nameSaid) Msg::Log("ToMe_ENGINE_TEXT engine=reallive ev=gone id=name"); nameSaid = namePending = false; name.clear(); nameText.clear(); }
  void newPage(bool restored = false) { if (said) (restored ? EngineBody::Restored : EngineBody::Cleared)("reallive", message); said = false; drawn.clear(); cells.clear(); typed = told = 0; }
  void flushName() {
    if (!namePending) return; namePending = false; nameSaid = true;
    Msg::Log("ToMe_ENGINE_TEXT engine=reallive ev=text role=name id=name x=%d y=%d size=%d canvas=%dx%d hidden=1 text=%s", nameX, nameY, size, Read<int>(g.width), Read<int>(g.height), nameText.c_str());
  }
  void flushBody() { if (told >= cells.size()) return; EngineBody::Say("reallive", "body", message, cells, told, Read<int>(g.width), Read<int>(g.height), size, rgb); told = typed = cells.size(); said = true; }
  // -> the hide went off with text undrawn on the screen: the game has to draw its window again
  bool configure(int now) {
    if (now == mask) return false; mask = now; if (now & 1) return false;
    const bool owed = (!drawn.empty() || !name.empty()) && holds(drawn) && holds(name) && Read<int>(g.open);
    dialog(true); backlog(false); newPage(true); dropName(); return owed;
  }
  // what the text stream of the typing routine carries: 1 the dialogue, 2 the name, 3 anything else
  // the stream sits on that routine or, in some builds, on the one it hands each character to (esp: its return address and the window)
  int kind(uintptr_t routine, const BYTE *s, const uintptr_t *esp) const {
    if (recalling()) return 3; if (routine != g.emit) return !esp || esp[0] != g.typed || esp[1] ? 3 : Read<int>(g.naming) ? 2 : 1;
    return Read<int>(g.plateMode) || Read<int>(g.naming) || (s[0] == 0x81 && s[1] == 0x79) ? 2 : 1;
  }
  // a character on its way to the screen: esp = its return address and (x, y, text, colour), frame = the caller's -> not to be drawn
  bool draw(const DWORD *esp, uintptr_t frame, bool smooth, DWORD now) {
    if (!(mask & 1)) return false;
    if (smooth) { if (Read<DWORD>(frame + 4) != g.smoothReturn) return false; frame = Read<DWORD>(frame); }
    if (Read<DWORD>(frame + 4) != g.typed || Read<int>(frame + 8) || recalling()) return false;
    const int column = Read<int>(frame + 0xc), row = Read<int>(frame + 0x10), x = (int)esp[1], y = (int)esp[2]; const BYTE *s = Read<const BYTE *>(frame + 0x1c); const unsigned colour = esp[4];
    if (column < 0 || column >= Columns - 1 || row < 0 || row >= Rows) return false;
    if ((!drawn.empty() && !holds(drawn)) || (!name.empty() && !holds(name))) { newPage(); dropName(); }
    const std::string text = Utf8(s); if (text.empty()) return false;
    const Glyph c{row * Columns + column, {s[0], Wide(s[0]) ? s[1] : (BYTE)0}};
    const int big = !smooth && colour & 0x10 ? 2 : 1; const long pen = (long)Read<int>(g.advance) * Read<int>(g.cellWidth);
    const int height = smooth ? SmoothSize : Read<int>(g.size) * big;
    if (Read<int>(g.naming)) {
      if (!(mask & 2)) return false;
      if (!name.empty() && nameSaid) dropName(); // the next speaker on the same page
      if (name.empty()) { nameX = x; nameY = y; } size = height;
      name.push_back(c); nameText += text; namePending = true; nameTick = now; return true;
    }
    flushName();
    if (!cells.empty() && now - tick >= ClickWait) { flushBody(); cells.clear(); typed = told = 0; message++; }
    else if (drawn.empty()) message++;
    if (cells.empty()) { pace = 0; const uintptr_t inks = Read<DWORD>(g.palette); const DWORD ink = inks ? Read<DWORD>(inks + 4 * (colour & 0xf)) : 0xff000000; rgb = ink >> 24 ? (unsigned)EngineBody::NoColor : (ink & 0xff) << 16 | (ink & 0xff00) | (ink >> 16 & 0xff); }
    else if (now - tick > pace) pace = now - tick;
    tick = now; size = height; drawn.push_back(c); cells.push_back({x, y, Wide(s[0]) ? pen : pen / 2, text}); dialog(true);
    return true;
  }
  // the window's text is drawn again from its cells: ours are taken out for that moment -> how to put them back
  std::vector<Glyph> take(int window) {
    std::vector<Glyph> all; if (window || !(mask & 1) || recalling() || !holds(drawn) || !holds(name)) return all;
    taken = true; all = drawn; all.insert(all.end(), name.begin(), name.end()); BYTE *at = grid();
    for (const Glyph &c : all) { at[c.cell] = 0; if (Wide(c.raw[0])) at[c.cell + 1] = 0; }
    return all;
  }
  void give(const std::vector<Glyph> &all) { taken = false; BYTE *at = grid(); for (const Glyph &c : all) { at[c.cell] = c.raw[0]; if (Wide(c.raw[0])) at[c.cell + 1] = c.raw[1]; } }
  void flush(DWORD now) {
    if (!(mask & 1) || taken) return;
    backlog(recalling()); if (away) return;
    if ((!drawn.empty() && !holds(drawn)) || (!name.empty() && !holds(name))) { newPage(); dropName(); dialog(true); return; }
    if (namePending && (!Read<int>(g.naming) || now - nameTick >= SlowestRest)) flushName();
    if (told < cells.size()) {
      const DWORD rest = TypeRest + 2 * pace; // a line typed slowly is not said to be whole at every character
      if (now - tick >= (rest < SlowestRest ? rest : SlowestRest)) flushBody();
      else if (typed < cells.size()) { EngineBody::Say("reallive", "typing", message, cells, typed, Read<int>(g.width), Read<int>(g.height), size, rgb); typed = cells.size(); }
    }
    if (!drawn.empty()) dialog(Read<int>(g.open) != 0);
  }
};
#ifndef AVG32_BODY_NO_HOOK
static Page State; static Result Sig; static SRWLOCK Lock = SRWLOCK_INIT;
typedef void(__cdecl *Redrawer)(int, int);
static DWORD Thread = 0; // the one that draws the text
static void *Draw_ = nullptr, *DrawSmooth_ = nullptr; static Redrawer Redraw_ = nullptr;
// the lock is let go of here also after a fault inside
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
static int __cdecl Seen(const DWORD *esp, uintptr_t frame, int smooth) { Thread = GetCurrentThreadId(); return Alone([&] { return (int)State.draw(esp, frame, smooth != 0, GetTickCount()); }); }
static __declspec(naked) void OnDraw() { __asm { pushad
  lea eax, [esp + 32]
  push 0
  push ebp
  push eax
  call Seen
  add esp, 12
  test eax, eax
  popad
  jnz skip
  jmp dword ptr [Draw_]
  skip: ret } }
static __declspec(naked) void OnDrawSmooth() { __asm { pushad
  lea eax, [esp + 32]
  push 1
  push ebp
  push eax
  call Seen
  add esp, 12
  test eax, eax
  popad
  jnz skip
  jmp dword ptr [DrawSmooth_]
  skip: ret } }
static void __cdecl OnRedraw(int window, int to) {
  std::vector<Glyph> ours; Alone([&] { ours = State.take(window); return 0; });
  Redraw_(window, to);
  if (!ours.empty()) Alone([&] { State.give(ours); return 0; });
}
static uintptr_t Kind(uintptr_t routine, const char *s, const uintptr_t *esp) { __try { return State.kind(routine, (const BYTE *)s, esp); } __except (EXCEPTION_EXECUTE_HANDLER) { return 3; } }
static bool Locate() {
  Image m = Loaded(); if (!m.text) return false;
  Sig = FindAll(m); if (!Sig.ok && Sig.f.get("naming")) Msg::Log("ToMe_DRAWRUN engine=reallive avg32 body off: %s", Sig.why.c_str());
  return Sig.ok;
}
static bool LocateSeh() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static void Fill() {
  auto f = [&](const char *n) { return (uintptr_t)Sig.f.get(n); };
  State.g = {f("colours"), f("chars"), f("cellWidth"), f("plateMode"), f("naming"), f("advance"), f("recall"), f("width"), f("height"), f("open"), f("size"), f("palette"), f("emit"), f("typed"), f("put") + PutSmoothReturn};
}
static bool Install() {
  Fill(); const struct { const char *at; void *to; void **was; } hooks[] = {{"draw", (void *)&OnDraw, &Draw_}, {"drawSmooth", (void *)&OnDrawSmooth, &DrawSmooth_}, {"redraw", (void *)&OnRedraw, (void **)&Redraw_}};
  for (const auto &h : hooks) if (MH_CreateHook((void *)(uintptr_t)Sig.f.get(h.at), h.to, h.was) != MH_OK) return false;
  for (const auto &h : hooks) if (MH_EnableHook((void *)(uintptr_t)Sig.f.get(h.at)) != MH_OK) { for (const auto &u : hooks) MH_DisableHook((void *)(uintptr_t)Sig.f.get(u.at)); return false; }
  EngineBody::Kind = Kind; EngineBody::KindOf = "avg321"; return true;
}
static bool Tick(int mask) { return Alone([&] { const bool owed = State.configure(mask); State.flush(GetTickCount()); return (int)owed; }) != 0; }
static void Owed() { __try { Redraw_(0, 0); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static DWORD WINAPI Watch(void *) {
  bool installed = false, owed = false; int mask = 0; DWORD asked = 0;
  for (;; Sleep(installed && mask ? 12 : 250)) {
    if (!asked || GetTickCount() - asked >= 250) { EngineBody::Ready("reallive", true); mask = EngineBody::Mask() & 3; asked = GetTickCount(); }
    if (mask && !installed) { if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=reallive avg32 body off: no hook"); return 0; } installed = true; }
    if (!installed) continue;
    EngineBody::KeepText = mask ? "avg321" : nullptr; if (Tick(mask)) owed = true; if (mask) owed = false;
    if (owed && EngineBody::OnGameThread(Thread, Owed)) owed = false;
  }
}
// engine detection runs again when the next MeguLit comes to the same game: the hooks and the watcher are still there, only it has to be told
static void Arm() { static volatile LONG once = 0; static bool found = false; const bool again = InterlockedExchange(&once, 1) != 0; if (!again) found = LocateSeh(); if (!found) return; EngineBody::Renew(); if (again) return; if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t); }
#endif
}
#else
namespace Avg32Body { static void Arm() {} }
#endif

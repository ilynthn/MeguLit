// SPDX-License-Identifier: GPL-3.0-or-later
// HuneX GGE, 64-bit, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-hunex-embed.md): the page the
// messages are written on is left out of each frame, and each character's place goes to the reader (HunexBodySig.h, HunexText.h, BodyPage.h).
// The game goes on writing its page, so nothing is kept back: the frame after the hide went off, or MeguLit is gone, has the page whole.
#pragma once
#ifdef _WIN64
#include <windows.h>
#include <intrin.h>
#include "MinHook.h"
#include "BodyAway.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "HunexBodySig.h"
#include "HunexText.h"
namespace HunexBody {
typedef unsigned char u8; using HunexBodySig::u32; using HunexText::Letter;
typedef void *(*Call)(void *, void *, void *, void *);
static HunexBodySig::Found At; static u8 *Base = nullptr; static Call SubmitAs = nullptr, LayoutAs = nullptr, TypeAs = nullptr, RenderAs = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("hunex", BodyStream::Speak); static BodyAway::Absence Gone;
static volatile LONG Hide = 0, Named = 0; static bool Installed = false;
// one message as laid out. `message` names it only: the game frees it when the line is done
struct Line { const void *message = nullptr; std::wstring text; std::vector<Letter> letters; double now = 0; bool begun = false, whole = false, odd = false, placed = false; HunexText::Page page; };
static std::vector<Line> Lines;        // of the page that stands
static std::vector<Letter> Laid;       // what the layout running now has handed over
static const u8 *Laying = nullptr;     // the list of the message being laid out, on the game's thread
static bool Lost = false;              // a message of this page could not be taken down: the page stays the game's
static bool Below = false;             // a menu or the log lies over the page; the game goes on typing under it
static int Still = 0;                 // frames the game has drawn since a character came
static size_t Corners = 0;             // where a sprite keeps its four corners
static u8 *Scene = nullptr; static uint64_t Number = 0; static int Told = 0;
template <class T> static T &In(void *p, size_t at) { return *(T *)((u8 *)p + at); }
template <class F> static void Alone(F f) { AcquireSRWLockExclusive(&Lock); __try { f(); } __except (EXCEPTION_EXECUTE_HANDLER) { } ReleaseSRWLockExclusive(&Lock); }

// the page of the messages, as the game itself looks it up; nullptr: there is none now
static u8 *Paper(u8 *scene) {
  if (!scene || !Number) return nullptr;
  alignas(8) u8 message[0x70] = {}; In<u8 *>(message, 0x20) = scene; In<uint64_t>(message, 0x68) = Number;
  return ((u8 * (*)(void *))(Base + At.pageOf))(message);
}
static int SizeOf(u8 *text) {
  u8 *begin = In<u8 *>(Base, At.styles), *end = In<u8 *>(Base, At.styles + 8); const size_t k = In<unsigned>(text, At.styleOf);
  return begin && k < (size_t)(end - begin) / 0x58 ? In<int>(begin, k * 0x58 + 0x20) : 0;
}
static void Take(u8 *item, const u8 *stack) {
  const wchar_t *c = *(const wchar_t *const *)(stack + At.letter); if (!c) return;
  Letter l{c[0], HunexText::Low(c[1]) ? c[1] : (wchar_t)0, In<double>(item, 0), In<int>(item, 0x10), In<int>(item, 0x14), 0, 0, HunexText::Wide(item + 0x160)};
  int picture[8] = {}; void *p = item + 0x20; (*(void (***)(void *, void *))p)[2](p, picture); l.w = picture[1]; l.h = picture[2]; // what the game asks before it pastes one
  Laid.push_back(l);
}
static void *SubmitGate(void *list, void *item, void *c, void *d) {
  if (list == Laying) { const u8 *stack = (const u8 *)_AddressOfReturnAddress() + 8; Alone([&] { Take((u8 *)item, stack); }); }
  return SubmitAs(list, item, c, d);
}
static void Place(u8 *paper, u8 *message, Line *l) {
  u8 *layers = In<u8 *>(paper, At.layers); const unsigned k = In<unsigned>(message, At.layer);
  l->page.width = In<int>(Scene, 0x50); l->page.height = In<int>(Scene, 0x54); l->page.size = SizeOf(message + At.text);
  if (!layers || k >= 16) return;
  u8 *own = layers + k * 72; HunexText::Box box; // the layer in its page, the page on the picture
  if (const size_t at = HunexText::Corners(paper, In<int>(own, 0x14), In<int>(own, 0x18), &box)) { Corners = at; l->page.x = HunexText::Round(box.x) + In<int>(own, 0x0c); l->page.y = HunexText::Round(box.y) + In<int>(own, 0x10); l->placed = true; }
}
static void *LayoutGate(void *message, void *chars, void *flag, void *d) {
  Alone([&] { Lost = true; Laying = (u8 *)message + At.text + At.list; Laid.clear(); Scene = In<u8 *>(message, 0x20); Number = In<uint64_t>(message, 0x68); });
  void *r = LayoutAs(message, chars, flag, d);
  Alone([&] {
    Laying = nullptr; u8 *paper = Paper(Scene); if (!paper || !chars) return;
    // the same message again: the player changed the font. The next one often has the memory of the one before, but another text or a lower
    // row. A page that begins at its corner is a new one
    if (!Lines.empty() && Lines.back().message == message && Lines.back().text == (const wchar_t *)chars && HunexText::SameRow(Lines.back().letters, Laid)) Lines.pop_back(); else if (!In<uint64_t>(paper, At.origin)) { Page.leave(); Lines.clear(); }
    Line l; l.message = message; l.text = (const wchar_t *)chars; l.letters.swap(Laid); Place(paper, (u8 *)message, &l); l.odd = !l.placed || HunexText::Odd(l.letters);
    if (Told < 6 && !l.letters.empty()) { Told++; const Letter &a = l.letters[0]; Msg::Log("ToMe_DRAWRUN engine=hunex letter=%x at=%d,%d w=%d h=%d size=%d page=%d,%d picture=%dx%d", a.ch, a.x, a.y, a.w, a.h, l.page.size, l.page.x, l.page.y, l.page.width, l.page.height); }
    Lines.push_back(std::move(l)); Lost = false;
  });
  return r;
}
static bool OddPage() { if (Lost) return true; for (const Line &l : Lines) if (l.odd) return true; return false; }
enum : long { Waits = 8, Never = 0x7fffffff };
static void Show() {
  if (Below) return;
  BodyPage::Frame f; bool whole = true;
  for (const Line &l : Lines) if (l.begun) { if (l.page.width <= 0 || l.page.height <= 0 || l.page.size <= 0) return; HunexText::Place(l.letters, l.text, l.page, l.now, l.whole, &f); f.width = l.page.width; f.height = l.page.height; whole = l.whole; }
  // a wait inside the message is told by the frames as well: on a slow machine one frame alone may take longer than the rest
  if (f.glyphs.size() > Page.size()) Still = 0;
  f.rest = whole ? 0 : Still < Waits ? (unsigned long)Never : 600; Page.show(f, GetTickCount());
}
static void *TypeGate(void *message, void *b, void *c, void *d) {
  void *r = TypeAs(message, b, c, d); // 0: every character is on the page
  Alone([&] { if (Lines.empty() || Lines.back().message != message) return; Line &l = Lines.back(); l.begun = true; l.whole = !(unsigned)(uintptr_t)r; const uint64_t ms = In<uint64_t>(message, At.elapsed); l.now = (double)ms; Show(); });
  return r;
}
// a menu, the log or a fade lies over the whole page: a sprite that comes after it and is as large. The list is the program's std::map
static u8 *Next(u8 *n) {
  auto none = [](u8 *x) { return x[0x19] != 0; }; u8 *r = In<u8 *>(n, 0x10);
  if (!none(r)) { while (!none(In<u8 *>(r, 0))) r = In<u8 *>(r, 0); return r; }
  u8 *up = In<u8 *>(n, 8); while (!none(up) && n == In<u8 *>(up, 0x10)) { n = up; up = In<u8 *>(up, 8); } return up;
}
static bool Under(u8 *scene, u8 *paper) {
  HunexText::Box page, b; if (!Corners || !HunexText::BoxAt(paper, Corners, &page)) return false;
  page = HunexText::Within(page, In<int>(scene, 0x50), In<int>(scene, 0x54)); // the page is longer than the picture, a menu is not
  u8 *head = In<u8 *>(scene, At.sprites); bool after = false; int i = 0;
  for (u8 *n = In<u8 *>(head, 0); n != head && i < 1000; n = Next(n), i++) {
    u8 *sprite = In<u8 *>(n, 0x28); if (!sprite) continue; if (sprite == paper) { after = true; continue; }
    if (after && In<int>(sprite, At.shown) && !In<int>(sprite, At.covered) && HunexText::BoxAt(sprite, Corners, &b) && HunexText::Over(b, page)) return true;
  }
  return false;
}
// once a frame, on the thread that draws: the page is a sprite like any other, and a covered sprite is passed over
static void *RenderGate(void *scene, void *b, void *c, void *d) {
  u8 *paper = nullptr; int was = 0;
  Alone([&] {
    Gone.turn(GetTickCount()); if (scene != Scene) return; u8 *p = Paper(Scene);
    Below = p && Under(Scene, p); const bool stands = p && !Below && In<int>(p, At.shown) && !In<int>(p, At.covered);
    if (Below && Page.size()) Page.gone(); if (stands) Gone.here(GetTickCount());
    if (p && Page.size() && !In<uint64_t>(p, At.origin)) { Page.leave(); Lines.clear(); } // the game wiped its page
    if (stands && !Page.size() && !Lines.empty()) Show(); // back again
    if (++Still == Waits && Page.open && Page.page.rest == (unsigned long)Never) Page.page.rest = 600;
    const bool leave = Hide && host_connected && !OddPage(); Page.setHide(leave); if (leave && stands) { paper = p; was = In<int>(p, At.covered); In<int>(p, At.covered) = 1; }
  });
  void *r = RenderAs(scene, b, c, d);
  if (paper) Alone([&] { In<int>(paper, At.covered) = was; });
  return r;
}
static bool LocateSafe(const char **why) {
  __try {
    Base = (u8 *)GetModuleHandleW(nullptr); HunexBodySig::Image m{Base, ((IMAGE_NT_HEADERS *)(Base + ((IMAGE_DOS_HEADER *)Base)->e_lfanew))->OptionalHeader.SizeOfImage};
    if (!m.open() || !HunexBodySig::Marked(m)) return *why = nullptr, false; // another engine
    return !(*why = HunexBodySig::Find(m, &At));
  } __except (EXCEPTION_EXECUTE_HANDLER) { *why = "unreadable"; return false; }
}
enum : DWORD { Away = 200 }; // ms the game goes on without its page: a menu or the log lies over it, or the scene is over
static void Tick(DWORD now) { Alone([&] { if (Page.size() && Gone.gone(now, Away)) Page.gone(); else Page.tick(now); }); }
static bool Install() {
  struct { u32 at; Call gate, *as; } const all[] = {{At.submit, SubmitGate, &SubmitAs}, {At.layout, LayoutGate, &LayoutAs}, {At.type, TypeGate, &TypeAs}, {At.render, RenderGate, &RenderAs}};
  bool ok = true; for (auto &h : all) ok = ok && MH_CreateHook(Base + h.at, (void *)h.gate, (void **)h.as) == MH_OK;
  for (auto &h : all) ok = ok && MH_EnableHook(Base + h.at) == MH_OK;
  if (!ok) for (auto &h : all) MH_RemoveHook(Base + h.at);
  return ok;
}
static DWORD WINAPI Watch(void *) {
  // a wrapper puts the code in place only once the program begins
  const char *why; for (int i = 0; !LocateSafe(&why); i++) { if (!why) return 0; if (i > 20) { Msg::Log("ToMe_DRAWRUN engine=hunex body off: %s", why); return 0; } Sleep(500); }
  for (;; ControlWait::Pause(100)) {
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=hunex found");
    const bool asked = EngineBody::Control();
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=hunex body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=hunex body on: layout=%x type=%x render=%x", At.layout, At.type, At.render);
    }
    if (!Installed) continue;
    EngineBody::Ready("hunex", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("hunex");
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
namespace HunexBody { static void Arm() {} }
#endif

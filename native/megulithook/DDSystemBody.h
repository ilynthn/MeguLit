// SPDX-License-Identifier: GPL-3.0-or-later
// DDSystem, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-ddsystem-embed.md): the message
// is not copied into the message window, and each character's place goes to the reader (DDSystemBodySig.h, BodyPage.h).
//
// The engine rasterises a character once and keeps it, so a character left out there is missing from every later line. Nothing is
// touched before the picture of a row is done: the engine draws each row of the message into a picture of its own, puts the outline
// round it, and copies it into the sprite of the message window a few pixels at a time. Only that copy is left out. What was left out is
// kept, and copied when the hide goes off, so the line on the screen is whole again. The sprite whose text is typed that way is the
// message window; choices, the name plate and the history go to it whole or to other sprites and stay the game's.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <map>
#include <string>
#include <vector>
#include "MinHook.h"
#include "DDSystemBodySig.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
namespace DDSystemBody {
static DDSystemBodySig::Hit Hit; static void *Draw = nullptr, *Copy = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT;
static BodyPage::Page Page("ddsystem", BodyStream::Speak);
static volatile LONG Hide = 0; static bool Installed = false; static DWORD Thread = 0;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
// a picture: its bits, its size, the bytes of a row; what follows is the part that changed
struct Picture { BYTE *bits; int width, height, stride; DWORD rest[12]; };
struct Sprite { Picture *picture; BYTE visible, pad[3]; int x, y; DWORD more[9]; Sprite *next; };
static_assert(offsetof(Sprite, next) == 0x34, "the sprite's next one");
struct Part { int dy, dw, dh; Picture *from; int sx, sy, sw, sh; DWORD flag, alpha; }; // the arguments of the copy after sprite and dx
struct Ink { int x, y, size, wide; wchar_t ch; unsigned rgb; };                        // one character as drawn into a row's picture
struct Row { std::vector<Ink> ink; bool copied = false; DWORD at = 0; unsigned serial = 0; };
struct Shown { unsigned serial; Picture *from; int x, y, right; std::vector<Ink> ink; std::vector<BYTE> bits; Picture own; }; // a row in the window
struct Left { size_t row; int dx; Part part; };                                        // a copy that was left out
static std::map<Picture *, Row> Rows; static std::vector<Shown> Window; static std::vector<Left> Out;
static Sprite *Box = nullptr; static unsigned Serial = 0; static bool Decided = false, Skip = false, Seen = true;

static bool Fresh(const Row &r, DWORD now) { return !r.copied && now - r.at < 3000; }
static bool OnScreen(const Sprite *s) {
  int n = 0; for (const Sprite *p = *(Sprite **)(uintptr_t)Hit.list; p && n < 4096; p = p->next, n++) if (p == s) return s->visible != 0;
  return false;
}
static int __cdecl Original(Sprite *sprite, int left, const Part *part) {
  int result; void *copy = Copy;
  __asm {
    push esi
    mov esi, [part]
    push dword ptr [esi + 36]
    push dword ptr [esi + 32]
    push dword ptr [esi + 28]
    push dword ptr [esi + 24]
    push dword ptr [esi + 20]
    push dword ptr [esi + 16]
    push dword ptr [esi + 12]
    push dword ptr [esi + 8]
    push dword ptr [esi + 4]
    push dword ptr [esi]
    mov ecx, [sprite]
    mov edx, [left]
    call dword ptr [copy]
    add esp, 40
    pop esi
    mov [result], eax
  }
  return result;
}
// the game's own line again: every copy that was left out, from the rows as they were
static void Restore() {
  if (!Skip) return;
  for (Left &l : Out) { Part p = l.part; p.from = &Window[l.row].own; Original(Box, l.dx, &p); }
  Out.clear(); Skip = false; Page.setHide(false);
}
static void NewPage() { Window.clear(); Out.clear(); Decided = Skip = false; Page.leave(); }
static std::string Utf8(wchar_t c) { char u[8]; const int n = WideCharToMultiByte(CP_UTF8, 0, &c, 1, u, sizeof u, nullptr, nullptr); return std::string(u, n > 0 ? n : 0); }
static bool Readable(const Row &r) { for (const Ink &i : r.ink) if (i.ch >= 0xd800 && i.ch < 0xf900) return false; return true; }
// a font's cell is a little higher than its letters are wide: the letter stands in the middle of it
static int Letter(const Ink &i) { return i.wide <= i.size && i.wide * 10 >= i.size * 7 ? i.wide : i.size; }
static void Tell(DWORD now) {
  BodyPage::Frame f; f.width = *(int *)(uintptr_t)Hit.width; f.height = *(int *)(uintptr_t)Hit.height;
  if (f.width < 320 || f.width > 8192 || f.height < 240 || f.height > 8192) return;
  bool more = false;
  for (const Shown &row : Window) {
    int main = 0; for (const Ink &i : row.ink) if (i.size > main) main = i.size;
    std::vector<const Ink *> base, ruby; for (const Ink &i : row.ink) (i.size * 10 <= main * 7 ? ruby : base).push_back(&i);
    const size_t first = f.glyphs.size(); const int x = Box->x + row.x, y = Box->y + row.y;
    std::vector<int> middle;
    for (size_t k = 0; k < base.size(); k++) {
      const Ink &i = *base[k]; const int letter = Letter(i); int w = i.ch < 0x80 || (i.ch >= 0xff61 && i.ch < 0xffa0) ? (i.wide + 1) / 2 : i.wide;
      if (k + 1 < base.size() && base[k + 1]->y == i.y && base[k + 1]->x > i.x && base[k + 1]->x - i.x < w) w = base[k + 1]->x - i.x;
      if (i.x + w / 2 >= row.right) { more = true; break; }
      middle.push_back(i.x + w / 2);
      f.glyphs.push_back({{x + i.x, y + i.y + (i.size - letter) / 2, w, Utf8(i.ch)}, letter, i.rgb});
    }
    if (middle.size() < base.size()) continue; // a reading is told with its whole row
    for (size_t k = 0; k < ruby.size();) {
      const int left = ruby[k]->x; int right = left; std::string text;
      for (; k < ruby.size() && ruby[k]->x >= left && ruby[k]->x <= right + ruby[k]->wide; k++) { text += Utf8(ruby[k]->ch); right = ruby[k]->x + ruby[k]->wide; }
      size_t from = 0, n = 0; for (size_t b = 0; b < middle.size(); b++) if (middle[b] >= left - 2 && middle[b] <= right + 2) { if (!n) from = b; n++; }
      if (n && from + n <= middle.size()) f.readings.push_back({first + from, n, text});
    }
  }
  for (const auto &r : Rows) if (Fresh(r.second, now)) more = true;
  f.rest = more ? 600 : 120; Page.show(f, now);
}
static bool Over(const Part &p, int dx) {
  for (const Shown &row : Window) for (const Ink &i : row.ink) {
    const int x = row.x + i.x + i.wide / 2, y = row.y + i.y + i.size / 2;
    if (i.x < row.right && x >= dx && x < dx + p.dw && y >= p.dy && y < p.dy + p.dh) return true;
  }
  return false;
}
static int Copied(Sprite *sprite, int dx, const Part &p) {
  const DWORD now = GetTickCount(); auto found = Rows.find(p.from);
  if (found == Rows.end() || found->second.ink.empty()) { if (sprite == Box && !Window.empty() && Over(p, dx)) NewPage(); return 0; }
  Row &row = found->second; int end = 0; for (const Ink &i : row.ink) if (i.x + i.wide > end) end = i.x + i.wide;
  const bool part = p.sx == 0 && p.sw * 2 < end && p.dw == p.sw; row.copied = true;
  if (part && sprite != Box) { NewPage(); Box = sprite; Thread = GetCurrentThreadId(); }
  if (sprite != Box) return 0;
  Thread = GetCurrentThreadId();
  const int x = dx - p.sx, y = p.dy - p.sy; size_t at = 0;
  while (at < Window.size() && !(Window[at].serial == row.serial && Window[at].x == x && Window[at].y == y)) at++;
  if (at == Window.size()) {
    if (Over(p, dx)) { NewPage(); at = 0; }
    if (Window.size() >= 64 || p.from->width <= 0 || p.from->height <= 0 || p.from->width > 8192 || p.from->height > 1024 || p.from->stride < p.from->width * 4 || p.from->stride > 65536) { Restore(); return 0; }
    const Picture &from = *p.from; Shown s{row.serial, p.from, x, y, 0, row.ink, std::vector<BYTE>(from.bits, from.bits + (size_t)from.stride * from.height), from};
    Window.push_back(s); Window.back().own.bits = nullptr;
    for (Shown &w : Window) w.own.bits = w.bits.data();
    if (!Decided) { Decided = true; Skip = Hide && host_connected; Page.setHide(Skip); }
    // a character the reader does not have: the whole page is the game's
    if (Skip && !Readable(row)) Restore();
  }
  if (p.sx + p.sw > Window[at].right) Window[at].right = p.sx + p.sw;
  if (Skip) Out.push_back({at, dx, p});
  Seen = true; Tell(now);
  return Skip;
}
static int __cdecl LeaveOut(Sprite *sprite, int dx, const Part *part) { return Alone([&] { return Copied(sprite, dx, *part); }); }
// object: what the script draws into (2: a picture); font: its cell is [1] high, a full-width letter [6] wide
static void __cdecl Drawn(const int *object, int x, int y, const int *font, const wchar_t *text, const BYTE *const *color) {
  Alone([&] {
    if (object[0] != 2 || !text || !text[0]) return 0;
    Row &row = Rows[(Picture *)(uintptr_t)object[1]]; const DWORD now = GetTickCount();
    if (row.copied || row.ink.empty() || now - row.at > 200) { row = Row(); row.serial = ++Serial; }
    row.at = now; const BYTE *c = *color; const int size = font[1], wide = font[6];
    if (size <= 0 || size > 400 || wide <= 0 || wide > 400) return 0;
    for (int i = 0; text[i] && i < 256; i++) if (text[i] >= 0x20) row.ink.push_back({x + i * wide, y, size, wide, text[i], c ? (unsigned)(c[0] << 16 | c[1] << 8 | c[2]) : (unsigned)EngineBody::NoColor});
    if (Rows.size() > 256) for (auto r = Rows.begin(); r != Rows.end();) r = now - r->second.at > 60000 ? Rows.erase(r) : std::next(r);
    return 0;
  });
}
static const BYTE *const *Color = nullptr;
static __declspec(naked) void DrawGate() {
  __asm {
    push ecx
    push edx
    mov eax, esp
    push Color
    push dword ptr [eax + 20]
    push dword ptr [eax + 16]
    push dword ptr [eax + 12]
    push edx
    push ecx
    call Drawn
    add esp, 24
    pop edx
    pop ecx
    jmp dword ptr [Draw]
  }
}
static __declspec(naked) void CopyGate() {
  __asm {
    push ecx
    push edx
    lea eax, [esp + 12]
    push eax
    push edx
    push ecx
    call LeaveOut
    add esp, 12
    pop edx
    pop ecx
    test eax, eax
    jnz leave_out
    jmp dword ptr [Copy]
    leave_out:
    mov eax, 1
    ret
  }
}
static bool Locate() {
  const CodePattern::Image m = CodePattern::Loaded(); if (!m.text) return false;
  Hit = DDSystemBodySig::Find(m); if (*Hit.why) { if (Hit.draw) Msg::Log("ToMe_DRAWRUN engine=ddsystem body off: %s", Hit.why); return false; }
  return true;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Install() {
  void *draw = (void *)(uintptr_t)Hit.draw, *copy = (void *)(uintptr_t)Hit.blit;
  Color = *(const BYTE *const **)((BYTE *)draw + 0x2e); // push dword ptr [color]
  return MH_CreateHook(draw, (void *)DrawGate, &Draw) == MH_OK && MH_CreateHook(copy, (void *)CopyGate, &Copy) == MH_OK && MH_EnableHook(draw) == MH_OK && MH_EnableHook(copy) == MH_OK;
}
// on the game's thread. While the window is put away (a menu, the history) its line waits for it to come back
static bool Whole = false;
static void GiveBack() { Alone([] { if (!Skip || Hide) Whole = true; else if (OnScreen(Box)) { Restore(); Whole = true; } return 0; }); }
// the window went away, or came back as it was: the engine draws nothing again for that
static void Look() {
  if (!Box || Window.empty()) return;
  const bool on = OnScreen(Box); if (on == Seen) return;
  Seen = on; if (on) Tell(GetTickCount()); else Page.gone();
}
static DWORD WINAPI Watch(void *) {
  for (bool owed = false;; ControlWait::Pause(100)) {
    const bool asked = EngineBody::Control();
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=ddsystem body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=ddsystem body on: draw %x copy %x", Hit.draw, Hit.blit);
    }
    if (!Installed) continue;
    EngineBody::Ready("ddsystem", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked) { owed = !asked; if (asked) BodyStream::Undrawn("ddsystem"); }
    if (owed) { Whole = false; if (!Thread || (EngineBody::OnGameThread(Thread, GiveBack) && Whole)) owed = false; }
    Alone([] { Look(); Page.tick(GetTickCount()); return 0; });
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
namespace DDSystemBody { static void Arm() {} }
#endif

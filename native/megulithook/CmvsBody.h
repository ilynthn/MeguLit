// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS, x86, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; CmvsBodySig.h, BodyPage.h,
// docs/engine-cmvs-embed.md): after a text object's turn in the frame its characters are read, and the sprites of those the reader has
// are not painted. Once the hide is off the next frame paints them.
//
//   - the dialogue is the object the script's line command wrote into last; its name row, by the name command, goes out apart;
//   - the page of a loaded game is made again without a command: it is the dialogue once a message window is given its object;
//   - the options are rows on a script's own object, drawn at the level of the script the lines come from; each goes out with its place.
//     The backlog and the system pages are drawn a level deeper and stay the game's;
//   - an object with a character of another command, or one the reader does not have, stays the game's as a whole;
//   - the reader reads the line from here (BodyStream.h).
#pragma once
#ifndef _WIN64
#include <vector>
#include "MinHook.h"
#include "CmvsBodySig.h"
#include "PaintedText.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
namespace CmvsBody {
using namespace CmvsBodySig; using CmvsMessageSig::Role; using PaintedText::Letter;
enum : int { Restored = 0x0e, Option = 0x10, MaxOptions = 12, ObjectSize = 0x1c, RowSpace = 0x24 }; // roles beside the ones of the commands
enum : int { PlaceX = 4, PlaceY = 8, Handle = 4, Character = 0xa, X = 0x14, Y = 0x18, Size = 0x1c, Colour = 0x20, Appearing = 0x30, Wait = 0x38, MaxText = 1500, MaxObjects = 16 };
static Result Found; static int CanvasW = 0, CanvasH = 0;
static SRWLOCK Lock = SRWLOCK_INIT; static const DWORD PlainMxcsr = 0x1f80;
static BodyPage::Page Page("cmvs", BodyStream::Speak);
static volatile LONG Mask = 0; static bool Installed = false;
struct Object { BYTE *at = nullptr; std::vector<BYTE> roles; bool taken = false, window = false; int rows = 0, last = 0; DWORD used = 0; std::vector<std::string> said; }; // roles: of the characters of its chain; said: its options; last: the string its last character came with
static Object Objects[MaxObjects]; static BYTE *Current = nullptr;
static std::string NameSaid;
static int LineLevel = -1, Drawn = 0, Choosing = 0; static DWORD Turned = 0; // Choosing: the number of the string being drawn as an option
typedef BYTE *(__fastcall *SpriteOf)(BYTE *parent, void *, DWORD handle);
static SpriteOf Sprite = nullptr;
template <class T> static T Read(const BYTE *p, int at) { return *(const T *)(p + at); }
// the lock is let go of here also after a fault inside
template <class F> static void Alone(F f) { AcquireSRWLockExclusive(&Lock); __try { f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); }
template <class F> static size_t Chain(BYTE *object, F f) {
  size_t n = 0; for (BYTE *c = Read<BYTE *>(object, (int)Found.f.get("list")); c && n < MaxText; c = Read<BYTE *>(c, 0)) f(c, n++);
  return n;
}
static std::string Letter_(unsigned ch, bool *known) {
  if (ch == 0x20 || ch == 0x8140) return "\xE3\x80\x80";
  const char s[2] = {(char)(ch > 0xff ? ch >> 8 : ch), (char)ch}; const int n = ch > 0xff ? 2 : 1;
  if (!EngineBody::Readable(s, n)) { *known = false; return "\xE3\x80\x93"; }
  wchar_t w[4]; const int k = MultiByteToWideChar(932, 0, s, n, w, 4); char u[16]; const int m = WideCharToMultiByte(CP_UTF8, 0, w, k, u, sizeof u, nullptr, nullptr);
  return std::string(u, m > 0 ? m : 0);
}
static void Unsay(Object &o) {
  for (size_t i = 0; i < o.said.size(); i++) if (!o.said[i].empty()) Msg::Log("ToMe_ENGINE_TEXT engine=cmvs ev=gone id=o%d.%u", (int)(&o - Objects), (unsigned)i);
  o.said.clear();
}
// objects pushed out of their slot while characters of theirs were left unpainted: painted again at their own next turn (the engine
// gives a turn only to an object that is there, so it is not touched before)
static BYTE *Owed[MaxObjects]; static int OwedNext = 0;
static bool Owes(BYTE *at) { for (BYTE *&o : Owed) if (o == at) { o = nullptr; return true; } return false; }
static Object *Slot(BYTE *at, bool make) {
  Object *old = Objects;
  for (Object &o : Objects) { if (o.at == at) return &o; if (o.used < old->used) old = &o; }
  if (!make) return nullptr;
  if (old->taken && old->at) { Owed[OwedNext] = old->at; OwedNext = (OwedNext + 1) % MaxObjects; }
  Unsay(*old); *old = Object(); old->at = at; old->taken = Owes(at); return old;
}
static void NameGone() { if (!NameSaid.empty()) Msg::Log("ToMe_ENGINE_TEXT engine=cmvs ev=gone id=name"); NameSaid.clear(); }
static void SayName(const Letter &first, const std::string &text) {
  char head[200]; sprintf_s(head, "ToMe_ENGINE_TEXT engine=cmvs ev=text role=name id=name x=%ld y=%ld size=%ld canvas=%dx%d hidden=1 text=", first.at.x, first.at.y, first.size, CanvasW, CanvasH);
  const std::string line = head + text; if (line == NameSaid) return;
  NameSaid = line; Msg::Log("%s", line.c_str());
}
// a character goes on the end of an object's chain, written for a command of the script
static void Added(BYTE *object, int role) {
  if (role != Role::Body && role != Role::Name && role != Restored && !(role == Role::Object && Choosing) && !Slot(object, false)) return;
  Object &o = *Slot(object, true); o.used = GetTickCount() | 1;
  const size_t n = Chain(object, [](BYTE *, size_t) {});
  if (!n) { Unsay(o); o.window = false; o.rows = o.last = 0; }
  if (role == Role::Object && Choosing) { if (o.last != Choosing) { o.last = Choosing; o.rows++; } role = Option + (o.rows < MaxOptions ? o.rows : MaxOptions) - 1; }
  o.roles.resize(n < MaxText ? n : 0, Role::None); o.roles.push_back((BYTE)role);
  if (role == Role::Body && Current != object) { Page.leave(); NameGone(); Current = object; }
}
// an object with options: all of its rows go out, or it stays the game's
template <class F> static bool Options(BYTE *object, Object &o, F paint) {
  if (!host_connected || !(Mask & 1) || !Read<int>(object, (int)Found.f.get("shown"))) return false;
  struct Row { Letter first; std::string text; }; std::vector<Row> rows; bool ours = true;
  const size_t n = Chain(object, [&](BYTE *c, size_t i) {
    const int row = i < o.roles.size() ? o.roles[i] - Option : -1; if (row < 0) { ours = false; return; }
    const unsigned ch = Read<WORD>(c, Character); const int size = Read<int>(c, Size);
    const Letter l{{Read<int>(object, PlaceX) + Read<int>(c, X), Read<int>(object, PlaceY) + Read<int>(c, Y), 0, Letter_(ch, &ours)}, size, 0};
    if ((size_t)row >= rows.size()) rows.resize(row + 1); Row &r = rows[row];
    if (r.text.empty()) r.first = l; else if (r.first.at.y != l.at.y || r.first.size != size) ours = false; // one row each, and no readings
    r.text += l.at.text;
  });
  if (!n || !ours) return false;
  o.said.resize(rows.size());
  for (size_t i = 0; i < rows.size(); i++) if (!rows[i].text.empty()) {
    char head[200]; sprintf_s(head, "ToMe_ENGINE_TEXT engine=cmvs ev=text role=choice id=o%d.%u x=%ld y=%ld size=%ld canvas=%dx%d hidden=1 text=", (int)(&o - Objects), (unsigned)i, rows[i].first.at.x, rows[i].first.at.y, rows[i].first.size, CanvasW, CanvasH);
    const std::string line = head + rows[i].text; if (line != o.said[i]) Msg::Log("%s", line.c_str()); o.said[i] = line;
  }
  Chain(object, [&](BYTE *c, size_t) { paint(c, false); }); o.taken = true; return true;
}
// a message window is given its text object. With the characters of a saved game in it, the windows from before are gone
static void Attached(BYTE *object) {
  Object *o = Slot(object, false); if (!o || o->roles.empty() || o->roles[0] != Restored) return;
  o->window = true; Page.leave(); NameGone(); Current = nullptr;
}
// the page of a saved game: the line, and before it the name, where the first row is followed by something else than the next row
static void Adopt(BYTE *object, Object &o) {
  struct Place { int y, size; size_t i; }; std::vector<Place> p; int size = 0;
  Chain(object, [&](BYTE *c, size_t i) { p.push_back({Read<int>(c, Y), Read<int>(c, Size), i}); if (p.back().size > size) size = p.back().size; });
  size_t name = 0; const int pitch = Read<int>(object, ObjectSize) + Read<int>(object, RowSpace);
  for (const Place &c : p) if (c.size * 3 > size * 2 && c.y != p[0].y) { if (c.y - p[0].y != pitch) name = c.i; break; }
  while (name && p[name - 1].size * 3 <= size * 2) name--; // the readings over the line come before it
  for (size_t i = 0; i < o.roles.size(); i++) if (o.roles[i] == Restored) o.roles[i] = i < name ? Role::Name : Role::Body;
}
// the object's turn is over
static void Look_(BYTE *object) {
  Turned = GetTickCount(); Object *o = Slot(object, false);
  auto paint = [&](BYTE *c, bool on) { if (Read<int>(c, Appearing) && Read<int>(c, Wait)) return; if (BYTE *s = Sprite(Read<BYTE *>(object, 0), nullptr, Read<DWORD>(c, Handle))) *(int *)(s + Found.f.get("flag")) = on; };
  if (!o) { if (Owes(object)) Chain(object, [&](BYTE *c, size_t) { paint(c, true); }); return; }
  o->used = Turned | 1;
  auto game = [&] { if (o->taken) Chain(object, [&](BYTE *c, size_t) { paint(c, true); }); o->taken = false; };
  if (!o->roles.empty() && o->roles[0] >= Option) { if (!Options(object, *o, paint)) { Unsay(*o); game(); } return; }
  if (!Current && o->window && Read<BYTE *>(object, (int)Found.f.get("list")) && Read<int>(object, (int)Found.f.get("shown"))) { Adopt(object, *o); Current = object; }
  if (object != Current) { Unsay(*o); game(); return; }
  if (!Read<int>(object, (int)Found.f.get("shown"))) { Page.gone(); NameGone(); game(); return; }
  const int mask = host_connected ? Mask : 0;
  std::vector<Letter> line, name; bool ours = true, due = false; std::string who;
  const size_t n = Chain(object, [&](BYTE *c, size_t i) {
    const int role = i < o->roles.size() ? o->roles[i] : Role::None; if (role != Role::Body && role != Role::Name) ours = false;
    if (Read<int>(c, Appearing) && Read<int>(c, Wait)) { due = true; return; }
    const unsigned ch = Read<WORD>(c, Character); const int size = Read<int>(c, Size);
    const Letter l{{Read<int>(object, PlaceX) + Read<int>(c, X), Read<int>(object, PlaceY) + Read<int>(c, Y), ch > 0xff ? size : size / 2, Letter_(ch, &ours)}, size, Read<unsigned>(c, Colour) & 0xffffff};
    if (role == Role::Name) { name.push_back(l); who += l.at.text; } else line.push_back(l);
  });
  if (n >= MaxText) ours = false;
  o->roles.resize(n, Role::None);
  if (ours && (mask & 2) && !name.empty()) SayName(name[0], who); else NameGone();
  BodyPage::Frame f = PaintedText::Frame(line, CanvasW, CanvasH); f.rest = due ? 1000 : 0; // the engine knows when the line is whole
  Page.setHide(ours && (mask & 1)); Page.show(f, GetTickCount());
  if (!Page.hide) { game(); return; }
  Chain(object, [&](BYTE *c, size_t i) { const bool plate = o->roles[i] == Role::Name; if (!plate || (mask & 2)) paint(c, false); else if (o->taken) paint(c, true); });
  o->taken = true;
}
typedef int(__fastcall *Turn)(BYTE *, void *);
static Turn TheTurn = nullptr; static void *TheAppend = nullptr;
static int __fastcall OnTurn(BYTE *object, void *) { const int r = TheTurn(object, nullptr); Alone([&] { Look_(object); }); return r; }
// at the first instruction of append: ecx = the object, ebp = the frame of the function that writes the string
static void __cdecl OnAppend(const DWORD *regs) {
  Alone([&] {
    const CmvsMessageSig::Site *site = nullptr; const DWORD ret = regs[9]; const unsigned base = Found.va;
    if (const DWORD f = Found.f.get("restored"); f && ret > f && ret - f < 0x200) { Added((BYTE *)(uintptr_t)regs[6], Restored); return; }
    for (const char *writer : {"typed", "atOnce"}) if (const DWORD f = Found.f.get(writer); ret > f && ret - f < 0x1400) site = CmvsMessageSig::Find(Found.roles, *(const DWORD *)(uintptr_t)(regs[2] + 4) - base);
    Added((BYTE *)(uintptr_t)regs[6], site ? site->role : Role::None);
  });
}
// the script commands, by their handlers: no arguments but the script machine
typedef int(__fastcall *Command)(BYTE *, void *);
static Command TheLine = nullptr, TheOption = nullptr, TheRelease = nullptr;
static int LevelOf(BYTE *machine) { return Read<int>(machine, (int)Found.f.get("level")); }
static int __fastcall OnLine(BYTE *machine, void *) { LineLevel = LevelOf(machine); return TheLine(machine, nullptr); }
static int __fastcall OnOption(BYTE *machine, void *) {
  Choosing = LevelOf(machine) == LineLevel ? ++Drawn : 0;
  const int r = TheOption(machine, nullptr); Choosing = 0; return r;
}
// which object goes is not looked at: an object that stays says its options again in its next turn
static int __fastcall OnRelease(BYTE *machine, void *) {
  const int r = TheRelease(machine, nullptr);
  if (LevelOf(machine) == LineLevel) Alone([] { for (Object &o : Objects) Unsay(o); });
  return r;
}
typedef void *(__fastcall *Window_)(void *, void *, int, BYTE *, const void *);
static Window_ TheWindow = nullptr;
static void *__fastcall OnWindow(void *window, void *, int index, BYTE *object, const void *look) { void *r = TheWindow(window, nullptr, index, object, look); Alone([&] { Attached(object); }); return r; }
static __declspec(naked) void AppendGate() {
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
    call OnAppend
    add esp, 4
    fxrstor [esp]
    mov esp, ebx
    popad
    popfd
    jmp dword ptr [TheAppend]
  }
}
static bool Locate() {
  const Image m = Loaded(); if (!m.text) return false;
  Found = FindAll(m); Sprite = (SpriteOf)(uintptr_t)Found.f.get("sprite"); return Found.ok;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { Found.why = "not readable"; return false; } }
static bool Hook(const char *at, void *to, void **old) { void *p = (void *)(uintptr_t)Found.f.get(at); return MH_CreateHook(p, to, old) == MH_OK && MH_EnableHook(p) == MH_OK; }
static DWORD WINAPI Watch(void *) {
  for (;; ControlWait::Pause(100)) {
    const int mask = EngineBody::Mask();
    if (mask && !Installed) {
      if (!Hook("append", (void *)AppendGate, &TheAppend) || !Hook("tick", (void *)OnTurn, (void **)&TheTurn)) { Msg::Log("ToMe_DRAWRUN engine=cmvs body off: hook failed"); return 0; }
      if (Found.f.get("level")) Hook("line", (void *)OnLine, (void **)&TheLine) && Hook("release", (void *)OnRelease, (void **)&TheRelease) && Hook("option", (void *)OnOption, (void **)&TheOption);
      if (Found.f.get("restored")) Hook("window", (void *)OnWindow, (void **)&TheWindow);
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=cmvs body on: tick %x append %x level %x restored %x", Found.f.get("tick"), Found.f.get("append"), Found.f.get("level"), Found.f.get("restored"));
    }
    EngineBody::Ready("cmvs", true, true);
    if (InterlockedExchange(&Mask, mask) != mask && mask) BodyStream::Undrawn("cmvs");
    Alone([] { for (Object &o : Objects) if (!o.said.empty() && Turned - o.used + 1 > 500 && Turned > o.used) Unsay(o); }); // its object went another way
  }
}
// w, h: the canvas (CmvsMessage.h ReadCanvas). For the next MeguLit that comes to the same game the hooks stand, only the stream has to
// be made again
static void Arm(int w, int h) {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (w <= 0 || h <= 0) { Msg::Log("ToMe_DRAWRUN engine=cmvs body off: no canvas"); return; }
  if (!LocateSafe()) { Msg::Log("ToMe_DRAWRUN engine=cmvs body off: %s", Found.why); return; }
  CanvasW = w; CanvasH = h;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#endif

// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS, x86, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; CmvsBodySig.h, BodyPage.h,
// docs/engine-cmvs-embed.md): after a text object's turn in the frame its characters are read, and the sprites of those the reader has
// are not painted. Once the hide is off the next frame paints them.
//
//   - the dialogue is the object the script's line command wrote into last; its name row, by the name command, goes out apart;
//   - an object with a character of another command, of a loaded page, or one the reader does not have stays the game's as a whole; so do
//     options, the backlog and system pages, which are other objects;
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
enum : int { PlaceX = 4, PlaceY = 8, Handle = 4, Character = 0xa, X = 0x14, Y = 0x18, Size = 0x1c, Colour = 0x20, Appearing = 0x30, Wait = 0x38, MaxText = 1500, MaxObjects = 16 };
static Result Found; static int CanvasW = 0, CanvasH = 0;
static SRWLOCK Lock = SRWLOCK_INIT; static const DWORD PlainMxcsr = 0x1f80;
static BodyPage::Page Page("cmvs", BodyStream::Speak);
static volatile LONG Mask = 0; static bool Installed = false;
struct Object { BYTE *at = nullptr; std::vector<BYTE> roles; bool taken = false; DWORD used = 0; }; // roles: of the characters of its chain
static Object Objects[MaxObjects]; static BYTE *Current = nullptr;
static std::string NameSaid;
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
static Object *Slot(BYTE *at, bool make) {
  Object *old = Objects;
  for (Object &o : Objects) { if (o.at == at) return &o; if (o.used < old->used) old = &o; }
  if (!make) return nullptr;
  *old = Object(); old->at = at; return old;
}
static void NameGone() { if (!NameSaid.empty()) Msg::Log("ToMe_ENGINE_TEXT engine=cmvs ev=gone id=name"); NameSaid.clear(); }
static void SayName(const Letter &first, const std::string &text) {
  char head[200]; sprintf_s(head, "ToMe_ENGINE_TEXT engine=cmvs ev=text role=name id=name x=%ld y=%ld size=%ld canvas=%dx%d hidden=1 text=", first.at.x, first.at.y, first.size, CanvasW, CanvasH);
  const std::string line = head + text; if (line == NameSaid) return;
  NameSaid = line; Msg::Log("%s", line.c_str());
}
// a character goes on the end of an object's chain, written for a command of the script
static void Added(BYTE *object, Role role) {
  if (role != Role::Body && role != Role::Name && !Slot(object, false)) return;
  Object &o = *Slot(object, true); o.used = GetTickCount() | 1;
  const size_t n = Chain(object, [](BYTE *, size_t) {});
  o.roles.resize(n < MaxText ? n : 0, Role::None); o.roles.push_back(role);
  if (role == Role::Body && Current != object) { Page.leave(); NameGone(); Current = object; }
}
// the object's turn is over
static void Look_(BYTE *object) {
  Object *o = Slot(object, false); if (!o) return;
  o->used = GetTickCount() | 1;
  auto paint = [&](BYTE *c, bool on) { if (Read<int>(c, Appearing) && Read<int>(c, Wait)) return; if (BYTE *s = Sprite(Read<BYTE *>(object, 0), nullptr, Read<DWORD>(c, Handle))) *(int *)(s + Found.f.get("flag")) = on; };
  auto game = [&] { if (o->taken) Chain(object, [&](BYTE *c, size_t) { paint(c, true); }); o->taken = false; };
  if (object != Current) { game(); return; }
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
    for (const char *writer : {"typed", "atOnce"}) if (const DWORD f = Found.f.get(writer); ret > f && ret - f < 0x1400) site = CmvsMessageSig::Find(Found.roles, *(const DWORD *)(uintptr_t)(regs[2] + 4) - base);
    Added((BYTE *)(uintptr_t)regs[6], site ? (Role)site->role : Role::None);
  });
}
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
  for (;; Sleep(100)) {
    const int mask = EngineBody::Mask();
    if (mask && !Installed) {
      if (!Hook("append", (void *)AppendGate, &TheAppend) || !Hook("tick", (void *)OnTurn, (void **)&TheTurn)) { Msg::Log("ToMe_DRAWRUN engine=cmvs body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=cmvs body on: tick %x append %x", Found.f.get("tick"), Found.f.get("append"));
    }
    EngineBody::Ready("cmvs", true, true);
    if (InterlockedExchange(&Mask, mask) != mask && mask) BodyStream::Undrawn("cmvs");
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

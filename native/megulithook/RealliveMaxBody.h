// SPDX-License-Identifier: GPL-3.0-or-later
// RealLive's last generation, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; RealliveMaxBodySig.h,
// BodyPage.h, docs/engine-reallive-embed.md): after a window's turn in the frame its page is read, and the characters the reader has get
// no opacity, so the engine itself takes them off the screen and, once the hide is off, puts them back with the next frame.
//
//   - the dialogue is the window whose page grew last. A page with a picture or with a character the reader does not have, one with the
//     options of a choice, and a page of the backlog stay the game's;
//   - the name goes out apart: from the name window, or, where the engine types it in front of the line, from the page's first characters;
//   - the reader reads the finished line from here (BodyStream.h): the text hook on the character routine sees every page again each time
//     the engine lays it out.
#pragma once
#ifndef _WIN64
#include <intrin.h>
#include "RealliveMaxBodySig.h"
#include "PaintedText.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
namespace RealliveMaxBody {
using namespace RealliveMaxBodySig; using PaintedText::Letter;
struct Program { unsigned records, count, name, open, opacity; const BYTE *colours; const int *hidden, *covered, *width, *height; const BYTE *away; const BYTE *windows; unsigned windowBytes; };
enum : int { TextList = 0x20, NameList = 0x48, RecordBytes = 0x20, NameModeAt = 0x48, MaxText = 1500, SlideStep = 8 };
static Program G{}; static Result Found;
static SRWLOCK Lock = SRWLOCK_INIT; static const DWORD PlainMxcsr = 0x1f80;
static BodyPage::Page Page("reallive", BodyStream::Speak);
static volatile LONG Mask = 0; static bool Installed = false;
struct Window { int count = 0; bool log = false, asks = false, typed = false, taken = false, plate = false; }; // asks: options were printed into its page
static Window Windows[MaxWindows]; static int Current = -1; static bool Backlog = false;
static size_t Before = 0; static DWORD Grown = 0, Pace = 0;
static std::vector<unsigned> Seen; static long SeenX = 0, SeenY = 0; static int Rests = 0; // the page of the frame before; frames it stood still
static bool Sliding = false; // the window is carried in or out with its page: nothing to read there until it stands
static std::string NameSaid;
template <class T> static T Read(const BYTE *p, int at) { return *(const T *)(p + at); }
// the lock is let go of here also after a fault inside
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }

static std::string Utf8(const char *sjis, int bytes) {
  wchar_t w[200]; const int n = MultiByteToWideChar(932, 0, sjis, bytes, w, 200); char u[600]; const int k = n > 0 ? WideCharToMultiByte(CP_UTF8, 0, w, n, u, sizeof u, nullptr, nullptr) : 0;
  return std::string(u, k > 0 ? k : 0);
}
static std::string Character_(unsigned ch, bool *known) {
  if (ch == 0x20 || ch == 0x8140) return "\xE3\x80\x80";
  const char s[2] = {(char)(ch > 0xff ? ch >> 8 : ch), (char)ch}; const int n = ch > 0xff ? 2 : 1;
  if (!EngineBody::Readable(s, n)) { *known = false; return "\xE3\x80\x93"; }
  return Utf8(s, n);
}
// f(node, index) for the nodes of a window's list
template <class F> static void Nodes(BYTE *window, int list, F f) {
  BYTE *node = Read<BYTE *>(window, list + 0xc); const int n = Read<int>(window, list + 0x10);
  for (int i = 0; node && i < n && i < MaxText; i++, node += *(const int *)node) f(node, i);
}
struct Text { std::vector<Letter> letters; std::vector<unsigned> codes; std::vector<int> nodes; bool whole = true; };
// the page's characters where the screen has them: each node is the next record at its place in the window
static Text Letters(BYTE *window) {
  Text t; const BYTE *records = Read<const BYTE *>(window, G.records); const int count = Read<int>(window, G.count); int r = 0;
  if (!records) return t;
  Nodes(window, TextList, [&](BYTE *node, int i) {
    const int x = Read<int>(node, 0xc), y = Read<int>(node, 0x10);
    while (r < count && (records[r * RecordBytes + 4] > 2 || Read<short>(records, r * RecordBytes) != x || Read<short>(records, r * RecordBytes + 2) != y)) r++;
    if (r >= count) { t.whole = false; return; }
    const BYTE *record = records + r++ * RecordBytes; const int size = record[5] ? record[5] : Read<int>(node, 4) - 2, colour = Read<short>(record, 0xa);
    if (record[4]) { t.whole = false; return; }
    const unsigned ch = Read<WORD>(record, 6); const BYTE *c = G.colours + 4 * (colour >= 0 && colour < 256 ? colour : 0);
    t.letters.push_back({{Read<int>(node, 0x24), Read<int>(node, 0x28), ch > 0xff ? size : size / 2, Character_(ch, &t.whole)}, size, (unsigned)(c[0] << 16 | c[1] << 8 | c[2])});
    t.codes.push_back(ch); t.nodes.push_back(i);
  });
  return t;
}
static std::vector<unsigned> Codes(const char *s) {
  std::vector<unsigned> v; if (!s) return v;
  for (int i = 0; s[i] && v.size() < 60; i++) { const BYTE a = s[i]; if (((a >= 0x81 && a <= 0x9f) || (a >= 0xe0 && a <= 0xfc)) && s[i + 1]) v.push_back(a << 8 | (BYTE)s[++i]); else v.push_back(a); }
  return v;
}
static void NameGone() { if (!NameSaid.empty()) Msg::Log("ToMe_ENGINE_TEXT engine=reallive ev=gone id=name"); NameSaid.clear(); }
static void SayName(long x, long y, long size, const std::string &text) {
  char head[200]; sprintf_s(head, "ToMe_ENGINE_TEXT engine=reallive ev=text role=name id=name x=%ld y=%ld size=%ld canvas=%dx%d hidden=1 text=", x, y, size, *G.width, *G.height);
  const std::string line = head + text; if (line == NameSaid) return;
  NameSaid = line; Msg::Log("%s", line.c_str());
}
static void LogOpen(bool open) { if (Backlog != open) Msg::Log("ToMe_ENGINE_LOG engine=reallive ev=%s", open ? "open" : "close"); Backlog = open; }
static bool Shown(const BYTE *window) { return Read<int>(window, G.open) && window[G.opacity] && !*G.hidden && !*G.covered && !*G.away; }
static void Leave() { Page.leave(); NameGone(); Before = 0; Pace = 0; Sliding = false; Seen.clear(); }
// the same characters somewhere else than the frame before, further than a window trembles; over once they stand, on the screen, for some frames
static bool Slides(const Text &t) {
  const long x = t.letters[0].at.x, y = t.letters[0].at.y; const bool same = t.codes == Seen, moved = same && (x != SeenX || y != SeenY);
  if (!same) Sliding = false;
  else if (moved && (std::labs(x - SeenX) > SlideStep || std::labs(y - SeenY) > SlideStep)) Sliding = true;
  Rests = moved ? 0 : Rests + 1; Seen = t.codes; SeenX = x; SeenY = y;
  if (Sliding && Rests >= 3) Sliding = false;
  for (const Letter &l : t.letters) if (l.at.x + l.size > 0 && l.at.x < *G.width && l.at.y + l.size > 0 && l.at.y < *G.height) return Sliding;
  return true;
}

// a window's turn is over: its nodes have this frame's place and opacity
static void Look(int index, BYTE *window, const BYTE *settings) {
  Window &w = Windows[index]; const int count = Read<int>(window, G.count);
  // a turn that did not write them (the window stands still): what was taken is given back first
  auto opacity = [&](int list, bool taken, auto ours) { Nodes(window, list, [&](BYTE *node, int i) { if (ours(i)) node[0x30] = 0; else if (taken) node[0x30] = window[G.opacity]; }); };
  auto game = [&] { auto none = [](int) { return false; }; if (w.taken) opacity(TextList, true, none); if (w.plate) opacity(NameList, true, none); w.taken = w.plate = false; };
  if (count < w.count) w.asks = false;
  if ((count > w.count || (w.typed && count)) && index != Current) { if (Current >= 0) Leave(); Current = index; LogOpen(false); }
  w.count = count; w.typed = false;
  if (index != Current) { game(); return; }
  const int mask = host_connected ? Mask : 0;
  LogOpen(w.log);
  if (w.log || !Shown(window)) { Page.gone(); NameGone(); Before = 0; game(); return; }
  Text t = Letters(window); const bool ours = t.whole && !w.asks && *G.width > 0 && *G.height > 0;
  if (!t.letters.empty() && *G.width > 0 && Slides(t)) {
    Page.gone(); NameGone(); Before = 0;
    if (!ours || !(mask & 1)) { game(); return; }
    opacity(TextList, w.taken, [](int) { return true; }); w.taken = true; return;
  }
  // the name: of the name window, or in front of the line
  const std::vector<unsigned> name = Codes(Read<const char *>(window, G.name)); const bool plate = Read<int>(window, NameList + 0x10) > 0;
  size_t front = 0;
  if (!plate && !name.empty() && Read<int>(settings, NameModeAt) == 0) {
    while (front < name.size() && front < t.codes.size() && t.codes[front] == name[front]) front++;
    if (front < name.size() && front < t.codes.size()) front = 0; // the line itself
  }
  const bool named = ours && (mask & 2); const int from = front < t.nodes.size() ? t.nodes[front] : MaxText;
  std::string text; const char *s = Read<const char *>(window, G.name); if (s) text = Utf8(s, (int)strnlen(s, 100));
  if (plate && named) Nodes(window, NameList, [&](BYTE *node, int i) { if (!i) SayName(Read<int>(node, 0x24), Read<int>(node, 0x28), Read<int>(node, 4) - 2, text); });
  else if (front && front == name.size() && named) SayName(t.letters[0].at.x, t.letters[0].at.y, t.letters[0].size, text);
  else NameGone();
  t.letters.erase(t.letters.begin(), t.letters.begin() + front);
  // typed: the line is whole after a few of its own steps
  const DWORD now = GetTickCount(); const size_t n = t.letters.size();
  if (n < Before) Pace = 0; else if (n > Before && Before && now - Grown > Pace) Pace = now - Grown;
  if (n != Before) Grown = now; Before = n;
  BodyPage::Frame f = PaintedText::Frame(t.letters, *G.width, *G.height);
  f.rest = Pace ? (3 * Pace < 80 ? 80 : 3 * Pace > 400 ? 400 : 3 * Pace) : 200;
  const bool hide = ours && (mask & 1);
  Page.setHide(hide); Page.show(f, now);
  if (!hide) { game(); return; }
  opacity(TextList, w.taken, [&](int i) { return i >= from || (mask & 2); }); w.taken = true;
  if (plate || w.plate) opacity(NameList, w.plate, [&](int) { return named; }); w.plate = plate && named;
}
typedef void(__cdecl *Turn)(int, void *, BYTE *, const BYTE *);
typedef void(__cdecl *Print)(int, int, int, int, int, int, int, int);
static Turn TheTurn = nullptr; static Print ThePrint = nullptr; static void *TheLayout = nullptr;
static bool Mine(int index, const BYTE *window) { return index >= 0 && index < (int)MaxWindows && window == G.windows + index * G.windowBytes; }
static void __cdecl OnTurn(int index, void *state, BYTE *window, const BYTE *settings) {
  TheTurn(index, state, window, settings);
  Alone([&] { if (Mine(index, window)) Look(index, window, settings); return 0; });
}
static void Printing(int window, bool script) {
  Window &w = Windows[window]; if (!Read<int>(G.windows + window * G.windowBytes, G.count)) w.asks = false;
  if (script) w.typed = true; else w.asks = true;
}
static void __cdecl OnPrint(int window, int ch, int b, int c, int d, int e, int f, int g) {
  const bool script = (unsigned)(uintptr_t)_ReturnAddress() == Found.f.get("typed");
  Alone([&] { if (window >= 0 && window < (int)MaxWindows) Printing(window, script); return 0; });
  ThePrint(window, ch, b, c, d, e, f, g);
}
// a window is laid out from its own records or from a page of the history. In the backlog's colours it is a page of the backlog, its own
// page there too; without them it is the live page, also when the records are the history's: the engine leaves the backlog that way, with the
// newest page, and does not lay the window out again for the lines typed after it
static void LaidOut(bool log, const BYTE *window) {
  const size_t index = (window - G.windows) / G.windowBytes;
  if (index < MaxWindows && Mine((int)index, window)) Windows[index].log = log;
}
static void __cdecl OnLayout(const DWORD *regs) { Alone([&] { LaidOut(regs[10] != 0, (const BYTE *)(uintptr_t)regs[14]); return 0; }); }
static __declspec(naked) void LayoutGate() {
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
    call OnLayout
    add esp, 4
    fxrstor [esp]
    mov esp, ebx
    popad
    popfd
    jmp dword ptr [TheLayout]
  }
}
static bool Locate() {
  const CodePattern::Image m = CodePattern::Loaded(); if (!m.text) return false;
  Found = FindAll(m); if (!Found.ok) return false;
  auto f = [](const char *k) { return Found.f.get(k); }; auto p = [&](const char *k) { return (const int *)(uintptr_t)f(k); };
  G = {f("records"), f("count"), f("name"), f("open"), f("opacity"), (const BYTE *)p("colours"), p("hidden"), p("covered"), p("screenWidth"), p("screenHeight"), (const BYTE *)p("away"), (const BYTE *)p("windows"), f("windowBytes")};
  return G.windowBytes >= 0x1000 && G.windowBytes <= 0x10000;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Hook(const char *at, void *to, void **old) { void *p = (void *)(uintptr_t)Found.f.get(at); return MH_CreateHook(p, to, old) == MH_OK && MH_EnableHook(p) == MH_OK; }
static bool Install() { return Hook("layout", (void *)LayoutGate, &TheLayout) && Hook("type", (void *)OnPrint, (void **)&ThePrint) && Hook("update", (void *)OnTurn, (void **)&TheTurn); }
static DWORD WINAPI Watch(void *) {
  for (;; ControlWait::Pause(100)) {
    const int mask = EngineBody::Mask();
    if (mask && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=reallive body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open();
      Msg::Log("ToMe_DRAWRUN engine=reallive body on: windows %x turn %x layout %x", Found.f.get("windows"), Found.f.get("update"), Found.f.get("layout"));
    }
    EngineBody::Ready("reallive", true, true);
    if (InterlockedExchange(&Mask, mask) != mask && mask) BodyStream::Undrawn("reallive");
    Alone([] { Page.tick(GetTickCount()); return 0; });
  }
}
// called where the routine of the older builds is not in the program; for the next MeguLit that comes to the same game the hooks stand,
// only the stream has to be made again
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { if (Installed) BodyStream::Open(); return; }
  if (!LocateSafe()) { Msg::Log("ToMe_DRAWRUN engine=reallive body off: %s", Found.why.c_str()); return; }
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#endif

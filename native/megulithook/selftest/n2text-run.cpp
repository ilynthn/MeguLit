// SPDX-License-Identifier: GPL-3.0-or-later
// N2Text.h on a text block made here, laid out with the offsets the signature reads from the fixture windows (装甲悪鬼村正 1.0):
// the draw's blit routine always comes back, a place read while the engine moves the sprite is not reported, the engine is asked
// to compose the block again on its own thread only, a sentence runs on over the script's line break, only text that waits for a
// click is dialogue, a block the script has stopped or the player has erased says so (one of a game in the background does not), a
// screen full of captions does not push the dialogue out, and MeguLit gone gives the game its text back. x86 only, like the hooks.
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include "MinHook.h"
#pragma comment(lib, "user32.lib")
extern "C" { MH_STATUS WINAPI MH_CreateHook(LPVOID, LPVOID, LPVOID *) { return MH_OK; } MH_STATUS WINAPI MH_EnableHook(LPVOID) { return MH_OK; } }
static std::vector<std::string> Lines;
namespace Msg { static void Log(const char *f, ...) { char b[1024]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Lines.push_back(b + strlen("ToMe_DRAWRUN engine=n2system ")); } }
namespace Util { static bool CheckFile(const wchar_t *) { return false; } }
static uintptr_t processStartAddress = 0;
static bool host_connected = true;
#include "../N2Text.h"
#include "n2text-snippets.h"
using namespace N2Text;
static int Failures;
static void Check(bool ok, const char *why) { printf("%s %s\n", ok ? "PASS" : "FAIL", why); if (!ok) Failures++; }
static size_t Count(const char *head) { size_t n = 0; for (auto &l : Lines) if (!l.compare(0, strlen(head), head)) n++; return n; }
static std::string Last(const char *head) { for (size_t i = Lines.size(); i--;) if (!Lines[i].compare(0, strlen(head), head)) return Lines[i]; return ""; }
// the offsets, out of the fixture windows
static N2TextSig::Result Offsets(const N2TextBuild &build = N2TextBuilds[0]) {
  std::vector<std::vector<unsigned char>> data; std::vector<N2TextSig::Seg> segs; unsigned lo = 0xffffffff, hi = 0;
  auto bytes = [](const char *hex) { std::vector<unsigned char> b; for (; hex && hex[0] && hex[1]; hex += 2) { unsigned x; sscanf(hex, "%2x", &x); b.push_back((unsigned char)x); } return b; };
  for (const auto &w : build.windows) data.push_back(bytes(w.hex));
  for (const auto &w : build.caller) if (w.hex) { unsigned n = (unsigned)strlen(w.hex) / 2; if (w.va < lo) lo = w.va; if (w.va + n > hi) hi = w.va + n; }
  std::vector<unsigned char> caller(hi - lo, 0x90); for (const auto &w : build.caller) if (w.hex) { auto b = bytes(w.hex); memcpy(caller.data() + (w.va - lo), b.data(), b.size()); }
  data.push_back(caller); size_t i = 0;
  for (const auto &w : build.windows) { segs.push_back({w.va, data[i].data(), data[i].size()}); i++; }
  segs.push_back({lo, data[i].data(), data[i].size()});
  return N2TextSig::Find(segs.data(), (int)segs.size());
}
struct Fake {
  std::vector<unsigned char> object, layout, sprite, xform, image; std::vector<std::vector<unsigned char>> glyphs;
  static uintptr_t P(std::vector<unsigned char> &v) { return (uintptr_t)v.data(); }
  template <class T> static void W(uintptr_t at, T v) { *(T *)at = v; }
  Fake() : object(0x1400), layout(0x73000), sprite(0x100), xform(0x100), image(0x40) {
    W(P(object) + S.objLayout, P(layout)); W(P(object) + S.objSprite, P(sprite)); W(P(sprite) + S.xform, P(xform)); W(P(layout) + S.image, P(image));
    W<long>(P(image) + S.imageW, 504); W<long>(P(image) + S.imageH, 127); W<unsigned char>(P(sprite) + S.alpha, 255); W<long>(P(object) + S.objShown, 1); W<long>(P(object) + S.objWindow, 1); if (S.flat) W<long>(P(layout) + S.asked, -1); else W<long>(P(layout) + S.vertical, 1);
    for (unsigned k = 0; k < S.capacity; k++) W<long>(P(layout) + S.rubyStart + 4 * k, -1);
    Corners(575, 55);
  }
  void Corners(short x, short y) { short xs[4] = {x, x, (short)(x - 127), (short)(x - 127)}, ys[4] = {y, (short)(y + 504), (short)(y + 504), y}; for (int i = 0; i < 4; i++) { W<short>(P(xform) + S.cornerX + 2 * i, xs[i]); W<short>(P(xform) + S.cornerY + 2 * i, ys[i]); } }
  // code 0: an empty record, where the script breaks the line
  void Char(int k, DWORD code, long x, long y) {
    glyphs.emplace_back(0x100); const uintptr_t g = P(glyphs.back()), r = P(layout) + S.chars + k * S.stride;
    W<long>(g + S.spriteX, x); W<long>(g + S.spriteY, y); W<DWORD>(r, code); W<long>(r + 20, 20); W<long>(r + 28, 20); W<uintptr_t>(r + S.recSprite, code ? g : 0);
  }
  void Wait(int k, long v) { W<long>(P(layout) + S.wait + 4 * k, v); }
  void Free() { uintptr_t slot = P(layout); OnDestroy((uintptr_t)&slot); }
  void Erase(bool on) { W<long>(S.erased, on); }
  void At(long k) { W<long>(P(layout) + S.cur, k); }
};
static long Erased, Mode, Blitted, Box[4] = {-1, -1, -1, -1};
static __declspec(naked) void EngineFrame() { __asm { ret } }
// a frame over a part of the screen goes to the screen
static void Frame(long l, long t, long r, long b) { Box[0] = l; Box[1] = t; Box[2] = r; Box[3] = b; Blitted = 1; __asm { call FrameGate } Box[0] = Box[1] = Box[2] = Box[3] = -1; Blitted = 0; }
static HWND Mine; static bool Away;
static HWND WINAPI InFront() { return Away ? GetDesktopWindow() : Mine; }
static Fake *Now;
static void (*Paint)(); static uintptr_t SlotSeen; static bool Throw, Move;
static int __cdecl EngineBlit(void *, void *, void *, void *) { return 1; }
static int __cdecl Compose(uintptr_t object) {
  SlotSeen = Rd<uintptr_t>(object + S.objBlit);
  if (Move) { Now->Corners(577, 57); Transform(Blocks[0]); Now->Corners(575, 55); } // the outline copies, and a look at the place meanwhile
  if (Paint) Paint();
  if (Throw) RaiseException(0xE0001234, 0, 0, nullptr);
  return 7;
}
static __declspec(naked) void EngineBlock() { __asm { push eax } __asm { call Compose } __asm { add esp,4 } __asm { ret } }
static int Draw(Fake &f) { const uintptr_t object = Fake::P(f.object); int r; __asm { mov eax,object } __asm { call BlockGate } __asm { mov r,eax } return r; }
static bool Throws(Fake &f) { __try { Draw(f); return false; } __except (GetExceptionCode() == 0xE0001234 ? EXCEPTION_EXECUTE_HANDLER : EXCEPTION_CONTINUE_SEARCH) { return true; } }
static int Dirtied; static DWORD DirtyThread; static bool DirtyHeld;
static void __cdecl NoteDirty() { Dirtied++; DirtyThread = GetCurrentThreadId(); DirtyHeld = Lock.RecursionCount > 0; }
static __declspec(naked) void EngineDirty() { __asm { jmp NoteDirty } }
// the engine of 2008: reveal takes the object in eax, every object goes through one cdecl draw, a page clear is only the layout's marks
static int __cdecl EngineObject(uintptr_t object) { return Compose(object); }
static int DrawObject(uintptr_t object) { return ((int(__cdecl *)(uintptr_t))(void *)ObjectGate)(object); }
static uintptr_t Reveal(uintptr_t object);
// the picture the scene is composed in: a ground, the row's letters where its draw puts them, and what lies over it
static std::vector<DWORD> Screen; static int Wide, High; static uintptr_t Struct[16], StructAt;
static void Fill(int l, int t, int r, int b, DWORD c, int veil = 255) { for (int y = t; y < b; y++) for (int x = l; x < r; x++) { DWORD &p = Screen[y * Wide + x]; DWORD o = 0; for (int s = 0; s < 24; s += 8) o |= ((p >> s & 0xff) * (255 - veil) + (c >> s & 0xff) * veil) / 255 << s; p = o; } }
static void Page() { for (int y = 0; y < High; y++) for (int x = 0; x < Wide; x++) Screen[y * Wide + x] = (x * 7 ^ y * 13) & 31 ? 0xe8ecf0 : 0x405060; } // a page with print of its own
static void Letters() { for (int y = 70; y < 170; y += 20) for (int x = 460; x < 570; x += 6) Fill(x, y, x + 2, y + 12, 0xffffff); }
// 2026-12-25 (CHAOS;HEAD, the maintainer's picture): the chat log's translations stood on the web page that had come over it
static void Over(int (*draw)(Fake &), const char *engine) {
  Wide = S.screenW; High = S.screenH; Screen.assign((size_t)Wide * High, 0); Struct[1] = Wide; Struct[2] = High; Struct[8] = (uintptr_t)Screen.data(); StructAt = (uintptr_t)Struct; S.surface = (std::uint32_t)(uintptr_t)&StructAt;
  Fake c, *was = Now; c.Char(0, 0x82a0, 0, 0); Fake::W<long>(Fake::P(c.object) + S.objWindow, 0); Fake::W(Fake::P(c.object) + S.objBlit, (uintptr_t)EngineBlit); Now = &c;
  if (S.flat) Reveal(Fake::P(c.object)); else OnReveal(Fake::P(c.object));
  const std::string xf = "xf id=" + std::to_string(NextId) + " "; const auto shown = [&] { return Last(xf.c_str()).find(" a=1 ") != std::string::npos; }; const auto check = [&](bool ok, const char *what) { Check(ok, (std::string(engine) + what).c_str()); };
  // drawn: the engine draws the row; it leaves out what lies under a picture that covers the whole dirty box
  const auto frame = [&](bool drawn, void (*over)(), long l = 0, long t = 0, long r = 0, long b = 0) { Box[0] = l; Box[1] = t; Box[2] = r ? r : Wide; Box[3] = b ? b : High; Fill(Box[0], Box[1], Box[2], Box[3], 0x203040); if (drawn) { Paint = Letters; draw(c); Paint = nullptr; } if (over) over(); Frame(Box[0], Box[1], Box[2], Box[3]); };
  frame(true, nullptr); check(shown(), "a row of the chat log stands on the screen");
  const size_t n = Count(xf.c_str()); frame(true, nullptr); frame(true, [] { Fill(440, 60, 500, 100, 0x808080); }); check(Count(xf.c_str()) == n, "drawn again, a small picture on a corner of it: nothing changes");
  frame(true, Page); check(!shown(), "a page comes over it: gone with that frame"); { const size_t k = Count(xf.c_str()); frame(false, Page); check(Count(xf.c_str()) == k, "and stays gone while the engine leaves it out"); }
  frame(true, nullptr); check(shown(), "the page is taken away: back with that frame");
  frame(false, Page); check(!shown(), "a page the engine draws alone: gone with that frame"); frame(true, nullptr); check(shown(), "and back");
  frame(true, [] { Fill(0, 0, Wide, High, 0, 120); }); check(shown(), "a scene half dark still shows it"); frame(true, [] { Fill(0, 0, Wide, High, 0, 230); }); check(!shown(), "a scene gone dark does not"); frame(true, nullptr);
  // the row of the log that had moved under the black bar: the engine cuts the dirty box to what the bar leaves, for what is below it
  { const auto bar = [&](long left) { Box[0] = Box[1] = 0; Box[2] = Wide; Box[3] = left; Fill(0, 0, Wide, High, 0x203040); Paint = left > 60 ? Letters : nullptr; draw(c); Paint = nullptr; Fill(0, left, Wide, High, 0); Frame(0, 0, Wide, left); };
    c.Corners(577, 57); bar(40); check(!shown(), "it moves under a bar the engine has cut the frame to: gone"); bar(120); check(shown(), "half of it out of the bar: back"); c.Corners(575, 55); frame(true, nullptr); check(shown(), "in its place again"); }
  frame(true, nullptr, 0, 300, 40, 340); check(shown(), "a frame somewhere else leaves it on the screen");
  S.surface = 0; frame(true, Page); check(shown(), "a build whose picture is not known works as before"); c.Free(); Now = was; Lines.clear();
}
static int Typed; static void __cdecl NoteTyped() { Typed++; }
static __declspec(naked) void EngineReveal() { __asm { push eax } __asm { call NoteTyped } __asm { pop eax } __asm { ret } }
static uintptr_t Reveal(uintptr_t object) { uintptr_t r; __asm { mov eax,object } __asm { call FlatRevealGate } __asm { mov r,eax } return r; }
static void Flat() {
  S = Offsets(N2TextFlatBuilds[0]); Check(S.ok && S.flat, "the engine of 2008"); if (!S.ok) return;
  BlitSlot = S.objBlit; OrigBlock = (void *)EngineObject; OrigReveal = (void *)EngineReveal; S.dirty = (std::uint32_t)(uintptr_t)EngineDirty; S.erased = (std::uint32_t)(uintptr_t)&Erased; S.mode = (std::uint32_t)(uintptr_t)&Mode; S.box = (std::uint32_t)(uintptr_t)Box; S.blitted = (std::uint32_t)(uintptr_t)&Blitted; Erased = 0;
  On = 1; Hide = 1; Leaving = false; Move = Throw = false; Lines.clear();
  const uintptr_t own = (uintptr_t)EngineBlit; Fake f; Now = &f; Fake::W(Fake::P(f.object) + S.objBlit, own); const uintptr_t o = Fake::P(f.object), L = Fake::P(f.layout);
  for (int k = 0; k < 4; k++) f.Char(k, 0x82a0 + 2 * k, 20 * k, 10); f.Wait(2, 1); Fake::W<long>(L + S.pageBreak + 4 * 2, 1);
  Check(Reveal(o) == o && Typed == 1, "2008: the typewriter gets its object and goes on");
  Check(Count("par ") == 1 && Last("par ").find(" n=2 ") != std::string::npos && Last("xf ").find(" v=0 ") != std::string::npos && Last("xf ").find(" talk=1 ") != std::string::npos && Last("xf ").find("scr=800x600") != std::string::npos, "2008: the sentence up to the click wait, horizontal, on its own screen");
  Check(DrawObject(o) == 7 && SlotSeen == (uintptr_t)NoBlit && Rd<uintptr_t>(o + S.objBlit) == own, "2008: a hidden block is drawn through the empty routine and gets its own back");
  { Fake pic; Fake::W(Fake::P(pic.object) + S.objBlit, own); Check(DrawObject(Fake::P(pic.object)) == 7 && SlotSeen == own, "2008: an object that is not a reported block is drawn as ever"); }
  // CHAOS;HEAD, the end of every sentence: the objects are switched off, the scene is composed for the save slot's picture, and they are on again.
  // MeguLit took its text off the screen and typed the sentence a second time (the maintainer, 2026-12-24: it twitches with every line)
  { const size_t n = Count("xf "); Fake::W<long>(o + S.objShown, 0); OnStep(o); DrawObject(o); OnStep(o); Check(Count("xf ") == n, "2008: switched off for a picture of the scene: the text stands");
    Frame(0, 0, 40, 40); Check(Count("xf ") == n, "2008: a frame somewhere else leaves it on the screen");
    Fake::W<long>(o + S.objShown, 1); OnStep(o); DrawObject(o); Frame(0, 0, 800, 600); Check(Count("xf ") == n, "2008: and nothing is said when it is on again");
    Fake::W<long>(o + S.objShown, 0); Frame(0, 0, 800, 600); Check(Last("xf ").find(" a=0 ") != std::string::npos, "2008: a frame over its place without it: gone");
    Fake::W<long>(o + S.objShown, 1); OnStep(o); Check(Last("xf ").find(" a=1 ") != std::string::npos, "2008: and it is back"); }
  // the click: the step wipes the image and takes the page break's mark back
  f.At(2); OnStep(o); OnStep(o); Check(!Count("clear "), "2008: the page stands while the script waits for the click");
  f.Wait(2, 0); Fake::W<long>(L + S.pageBreak + 4 * 2, 0); OnStep(o); Check(Count("clear ") == 1, "2008: the page is gone after the click");
  Reveal(o); f.At(3); Reveal(o); Check(Count("clear ") == 1 && Count("par ") == 2, "2008: the next page is one sentence, cleared once");
  // skipping: the wipe and the next character in one turn, the mark stays
  Fake::W<long>(L + S.pageBreak + 4 * 3, 1); f.At(3); Reveal(o); f.At(4); OnStep(o); OnStep(o); Check(Count("clear ") == 2, "2008: a page break passed in the middle of a turn clears once");
  // the script asks for the clear itself
  Fake::W<long>(L + S.pageBreak + 4 * 3, 0); f.At(0); Reveal(o); Fake::W<long>(L + S.asked, 4); OnStep(o); const size_t n = Count("clear "); Fake::W<long>(L + S.asked, -1); OnStep(o); Check(Count("clear ") == n + 1, "2008: a clear the layout asked for");
  f.Free(); Check(Last("gone ") != "", "2008: the block is freed");
  Over([](Fake &c) { return DrawObject(Fake::P(c.object)); }, "2008: ");
  // a voiced prologue: no click wait, the engine's turn ends with the text; then the player opens the backlog or the quit dialog
  { Fake g; const uintptr_t po = Fake::P(g.object); Fake::W(po + S.objBlit, own); Fake::W<long>(Fake::P(g.layout) + S.log, 1); g.Char(0, 0x82a0, 0, 10);
    Reveal(po); const std::string xf = "xf id=" + std::to_string(NextId) + " "; auto stopped = [&] { return Last(xf.c_str()).find(" run=0 ") != std::string::npos; };
    g.At(1); OnStep(po); Sleep(StoppedMs + 60); Refresh(false); Check(Last(xf.c_str()).find(" talk=1 ") != std::string::npos && !stopped(), "2008: a voiced text without a click wait stands");
    Mode = MenuMode; Refresh(false); Check(stopped(), "2008: a dialog of the game in front of it: stopped");
    Mode = WM_KEYDOWN; Refresh(false); Check(!stopped(), "2008: the dialog is closed: the text is back");
    Mode = MenuMode; OnStep(po); Refresh(false); Check(!stopped(), "2008: a text the menu itself types is not behind it"); Mode = 0; g.Free(); }
}
int main() {
  S = Offsets(); if (!S.ok) { printf("FAIL offsets: %s\n", S.why); return 1; }
  InitializeCriticalSection(&Lock); BlitSlot = S.objBlit; OrigBlock = (void *)EngineBlock; S.dirty = (std::uint32_t)(uintptr_t)EngineDirty; Installed = On = 1;
  S.erased = (std::uint32_t)(uintptr_t)&Erased; S.mode = (std::uint32_t)(uintptr_t)&Mode; S.box = (std::uint32_t)(uintptr_t)Box; S.blitted = (std::uint32_t)(uintptr_t)&Blitted; OrigFrame = (void *)EngineFrame; Mine = CreateWindowExW(0, L"STATIC", L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, nullptr, nullptr); Front = InFront;
  const uintptr_t own = (uintptr_t)EngineBlit;
  Fake f; Now = &f; Fake::W(Fake::P(f.object) + S.objBlit, own);
  f.Char(0, 0x82a0, 0, 10); f.Char(1, 0x82a2, 20, 10); f.Wait(2, 1);
#ifndef N2TEXT_MOVE_ONLY
  Fake::W<long>(Fake::P(f.layout) + S.log, 1); { const uintptr_t font = Fake::P(f.layout) + S.sides; Fake::W<DWORD>(font, 0x110); Fake::W<DWORD>(font + 4, 0xfff0e0); Fake::W<DWORD>(font + 8, 0x222222); }
#endif
  OnReveal(Fake::P(f.object));
#ifndef N2TEXT_MOVE_ONLY
  Check(Count("look ") == 1 && Last("look ").find("line=1 sides=0110 fill=fff0e0 side=222222") != std::string::npos, "the font's colours and the copies under its glyphs");
#endif
  Check(Count("xf ") == 1 && Count("par ") == 1 && Count("end ") == 1, "a paragraph and its block's place are reported once");
  // 2026-12-23: the outline copies are drawn with the sprite moved by up to 2 px; the page jumped with them
  { const size_t before = Count("xf "); Move = true; Draw(f); Move = false; Draw(f);
    Check(Count("xf ") == before && Last("xf ").find("q=575,55,575,559,") != std::string::npos, "the place is not read while the engine draws the outline copies"); }
#ifndef N2TEXT_MOVE_ONLY
  // hide: the blit routine is out for the draw and back after it, also when the draw raises an exception
  Hide = 1; const int drawn = Draw(f);
  Check(drawn == 7 && SlotSeen == (uintptr_t)NoBlit && Rd<uintptr_t>(Fake::P(f.object) + S.objBlit) == own, "a hidden block is drawn through the empty routine and gets its own back");
  Check(Last("par ").find("hid=1") != std::string::npos, "the paragraph is reported hidden once a frame was composed without it");
  Throw = true; const bool out = Throws(f); Throw = false;
  Check(out && Rd<uintptr_t>(Fake::P(f.object) + S.objBlit) == own, "an exception in the draw goes on to the engine and the blit routine is back");
  Check(!(Drawing[0] & 1), "the block does not stay marked as being drawn after the exception");
  // the switch turned on a still screen: only the engine's own turn asks for the frame, with no lock of ours held
  Hide = 0; f.At(2); Dirtied = 0;
  HANDLE t = CreateThread(nullptr, 0, [](void *) -> DWORD { for (int i = 0; i < 5; i++) Refresh(false); return 0; }, nullptr, 0, nullptr); WaitForSingleObject(t, INFINITE); CloseHandle(t);
  Check(!Dirtied, "the observer's own thread never calls the engine");
  OnStep(Fake::P(f.object)); Check(Dirtied == 1 && DirtyThread == GetCurrentThreadId() && !DirtyHeld, "the typewriter's turn asks for the frame, on the engine's thread");
  Draw(f); OnStep(Fake::P(f.object)); Check(Dirtied == 1 && Last("par ").find("hid=0") != std::string::npos, "composed again: reported shown, nothing more asked for");
  // the script has stopped the block at its click wait: the backlog or a menu is open
  Sleep(StoppedMs + 60); Refresh(false); Check(Last("xf ").find(" run=0 ") != std::string::npos, "no turn for a while at a click wait: the block is stopped");
  OnStep(Fake::P(f.object)); Check(Last("xf ").find(" run=1 ") != std::string::npos, "its turn comes again: it runs");
  // the game stands still for a moment (it loads): nothing of it goes on, and the sentence stays
  { const size_t n = Count("xf "); GameThread = GetCurrentThreadId(); Goes(); OnStep(Fake::P(f.object)); Sleep(StoppedMs + 60); Refresh(false); Goes(); Refresh(false); Check(Count("xf ") == n, "the game stands still for a moment: its sentence stays");
    for (int i = 0; i < StoppedMs / 20 + 6; i++) { Sleep(20); Goes(); } Refresh(false); Check(Last("xf ").find(" run=0 ") != std::string::npos, "the game goes on and gives the block no turn: stopped"); OnStep(Fake::P(f.object)); }
  // a line break by hand in the middle of a sentence, then one before an indented paragraph
  { Fake g; Fake::W<long>(Fake::P(g.layout) + S.log, 1);
    g.Char(0, 0x8140, 0, 10); g.Char(1, 0x9286, 20, 10); g.Char(2, 0, 0, 0); g.Char(3, 0x82c5, 0, 39); g.Char(4, 0x8142, 20, 39); g.Char(5, 0, 0, 0); g.Char(6, 0x82a0, 0, 68); g.Char(7, 0, 0, 0); g.Char(8, 0x8140, 0, 97); g.Char(9, 0x82a2, 20, 97); g.Wait(10, 1);
    g.At(0); OnReveal(Fake::P(g.object)); const std::string a = Last("par ");
    Check(a.find(" n=4 ") != std::string::npos && a.find("raw=0081400092860082c5008142") != std::string::npos, "a sentence goes on over the line break and ends with its full stop");
    const size_t n = Count("par "); g.At(3); OnReveal(Fake::P(g.object)); Check(Count("par ") == n, "its second line is not a paragraph of its own");
    g.At(6); OnReveal(Fake::P(g.object)); Check(Last("par ").find(" n=1 ") != std::string::npos, "the next paragraph starts at the indent"); g.Free(); }
  // the options of a choice: text the engine does not log
  { Fake c; c.Char(0, 0x82a0, 0, 0); Fake::W(Fake::P(c.object) + S.objBlit, own); Hide = 1; OnReveal(Fake::P(c.object)); Draw(c);
    Check(Last("xf ").find(" log=0 talk=0 ") != std::string::npos && Last("par ").find("hid=0") != std::string::npos && SlotSeen == own, "an option is reported and stays the game's own"); c.Free(); }
  // 2026-12-23 (its script says @text NoLog for some sixty paragraphs): body text the backlog does not keep still waits for the click
  { Fake c; c.Char(0, 0x82a0, 0, 0); c.Wait(1, 1); Fake::W(Fake::P(c.object) + S.objBlit, own); OnReveal(Fake::P(c.object)); Draw(c);
    Check(Last("xf ").find(" log=0 talk=1 ") != std::string::npos && Last("par ").find("hid=1") != std::string::npos && SlotSeen == (uintptr_t)NoBlit, "a paragraph the engine does not log is dialogue all the same"); c.Free(); }
  // 2026-12-25: a row of a chat log on the screen, a click wait after it, no backlog, no text window: it was hidden and took the line's place
  { Fake c; c.Char(0, 0x82a0, 0, 0); c.Wait(1, 1); Fake::W<long>(Fake::P(c.object) + S.objWindow, 0); Fake::W(Fake::P(c.object) + S.objBlit, own); OnReveal(Fake::P(c.object)); Draw(c);
    Check(Last("xf ").find(" log=0 talk=0 ") != std::string::npos && Last("par ").find("hid=0") != std::string::npos && SlotSeen == own, "a chat row with a click wait stays the game's own"); c.Free(); }
  { const auto lines = Lines; Over(Draw, ""); Lines = lines; }
  // 2026-12-23: a voiced prologue that goes on by itself was left to the game
  { Fake c; c.Char(0, 0x82a0, 0, 0); Fake::W<long>(Fake::P(c.layout) + S.log, 1); Fake::W(Fake::P(c.object) + S.objBlit, own); OnReveal(Fake::P(c.object)); Draw(c);
    Check(Last("xf ").find(" log=1 talk=1 ") != std::string::npos && Last("par ").find("hid=1") != std::string::npos && SlotSeen == (uintptr_t)NoBlit, "logged text of the text window is dialogue without a click wait"); c.Free(); }
  // the captions of the save screen are logged text without a click wait and outside the text window
  { Fake c; c.Char(0, 0x82a0, 0, 0); Fake::W<long>(Fake::P(c.object) + S.objWindow, 0); Fake::W<long>(Fake::P(c.layout) + S.log, 1); Fake::W(Fake::P(c.object) + S.objBlit, own); OnReveal(Fake::P(c.object)); Draw(c);
    Check(Last("xf ").find(" log=1 talk=0 ") != std::string::npos && Last("par ").find("hid=0") != std::string::npos && SlotSeen == own, "a caption of the save screen stays the game's own"); c.Free(); }
  // the player erases the text window (space) and brings it back
  { OnStep(Fake::P(f.object)); f.Erase(true); OnStep(Fake::P(f.object)); Frame(0, 0, 1024, 576); Check(Last("xf ").find(" a=0 ") != std::string::npos, "the text window erased by the player: the block is not on the screen");
    f.Erase(false); OnStep(Fake::P(f.object)); Check(Last("xf ").find(" a=1 ") != std::string::npos, "and it is back"); }
  // the game in the background may pause its loop
  { Away = true; Refresh(false); Sleep(StoppedMs + 60); const size_t n = Count("xf "); Refresh(false); Away = false; Refresh(false); Check(Count("xf ") == n, "a game in the background keeps its page");
    for (int i = 0; i < StoppedMs / 20 + 6; i++) { Sleep(20); Goes(); } Refresh(false); Check(Last("xf ").find(" run=0 ") != std::string::npos, "in front again and still no turn: stopped"); OnStep(Fake::P(f.object)); }
  // a screen of captions, more than the save screen has
  { std::vector<Fake *> many; const std::string id = Last("xf ").substr(0, Last("xf ").find(" v=")), gone = "gone" + id.substr(2); bool lost = false;
    for (int i = 0; i < 280; i++) { many.push_back(new Fake); many.back()->Char(0, 0x82a0, 0, 0); OnReveal(Fake::P(many.back()->object)); }
    for (auto &l : Lines) if (l == gone) lost = true;
    Hide = 1; Draw(f); Check(!lost && SlotSeen == (uintptr_t)NoBlit, "three hundred captions do not push the dialogue out");
    for (Fake *m : many) { m->Free(); delete m; } }
  // the control file's own switches: MeguLit there, then its pipe closed (it ended, or was killed) with the file still there
  { wchar_t dir[MAX_PATH], sub[MAX_PATH], file[MAX_PATH]; GetTempPathW(MAX_PATH, dir); swprintf_s(sub, L"%sn2text-run-%lu", dir, GetCurrentProcessId()); CreateDirectoryW(sub, nullptr); SetEnvironmentVariableW(L"TMP", sub);
    swprintf_s(file, L"%s\\MeguLit", sub); CreateDirectoryW(file, nullptr); swprintf_s(file, L"%s\\MeguLit\\draw", sub); CreateDirectoryW(file, nullptr); swprintf_s(file, L"%s\\MeguLit\\draw\\%lu.txt", sub, GetCurrentProcessId());
    { FILE *o = nullptr; _wfopen_s(&o, file, L"wb"); if (o) { fputs("#cfg roles=0 n2systemText=1 n2systemHide=1\n", o); fclose(o); } }
    Hide = 0; Draw(f); Lines.clear(); Refresh(true); Draw(f); Check(Hide && SlotSeen == own && Last("par ").find("hid=1") != std::string::npos, "the control file asks for the hide: the reader is told first, the game's sentence still stands");
    { const size_t n = Count("par "); OnStep(Fake::P(f.object)); Draw(f); Check(SlotSeen == own && Count("par ") == n, "and it stands until the reader has had the time to draw it"); }
    Sleep(Lead + 30); Dirtied = 0; OnStep(Fake::P(f.object)); Check(Dirtied == 1, "then the engine is asked for the frame"); { const size_t n = Count("par "); Draw(f); Check(SlotSeen == (uintptr_t)NoBlit && Count("par ") == n, "without its sentence, and nothing is said twice"); }
    host_connected = false; Refresh(true); Dirtied = 0; OnStep(Fake::P(f.object)); Check(!Hide && On && Dirtied == 1, "MeguLit gone: the engine is asked for the frame with its text");
    Draw(f); Check(SlotSeen == own, "and draws it"); Refresh(true); Check(!On && Last("gone ") != "", "then the observer lets go");
    host_connected = true; Refresh(true); f.At(0); OnReveal(Fake::P(f.object)); Draw(f); Check(On && Hide && SlotSeen == (uintptr_t)NoBlit, "MeguLit back: hidden again");
    // off and on again before the block was composed: the listener hears of it from the start
    host_connected = false; Refresh(true); host_connected = true; const size_t xf = Count("xf "), par = Count("par "); Refresh(true); OnStep(Fake::P(f.object)); Draw(f);
    Check(Count("xf ") > xf && Count("par ") > par && SlotSeen == (uintptr_t)NoBlit, "off and on again: the block and its paragraph are reported again");
    // learning mode off and on again with the page standing at its click wait: nothing is typed, and the new session still gets the page
    { host_connected = false; Refresh(true); Draw(f); Refresh(true); Check(!On && SlotSeen == own, "off: the game has its page"); Lines.clear(); OnStep(Fake::P(f.object)); Draw(f); Check(Lines.empty(), "nobody listens: nothing is said");
      host_connected = true; Refresh(true); Dirtied = 0; OnStep(Fake::P(f.object)); Check(Dirtied == 1, "on again: the engine is asked for the frame"); Draw(f);
      Check(Count("xf ") && Count("end ") && Last("par ").find("hid=1") != std::string::npos && SlotSeen == (uintptr_t)NoBlit, "on again: the standing page is reported and hidden");
      const auto put = [&](const char *line) { FILE *o = nullptr; _wfopen_s(&o, file, L"wb"); if (o) { fputs(line, o); fclose(o); } };
      put("#cfg roles=0 n2systemReader=7 n2systemText=1 n2systemHide=1\n"); Lines.clear(); Refresh(true); OnStep(Fake::P(f.object)); Draw(f); Check(Count("gone ") && Count("end "), "another session without a pause: the page is told from the start");
      Lines.clear(); Refresh(true); OnStep(Fake::P(f.object)); Draw(f); Check(Lines.empty(), "the same session is told once"); }
    DeleteFileW(file); Refresh(true); Draw(f); Refresh(true); Check(!On && SlotSeen == own, "the control file taken away: the game's text is back"); }
  Flat();
#endif
  printf(Failures ? "N2TEXT RUN SELFTEST FAILED (%d)\n" : "N2TEXT RUN SELFTEST OK\n", Failures);
  return Failures ? 1 : 0;
}

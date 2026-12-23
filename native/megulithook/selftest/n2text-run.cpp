// SPDX-License-Identifier: GPL-3.0-or-later
// N2Text.h on a text block made here, laid out with the offsets the signature reads from the fixture windows (装甲悪鬼村正 1.0):
// the draw's blit routine always comes back, a place read while the engine moves the sprite is not reported, the engine is asked
// to compose the block again on its own thread only, a sentence runs on over the script's line break, text the engine does not
// log is never hidden, and a block the script has stopped says so. x86 only, like the hooks.
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include "MinHook.h"
extern "C" { MH_STATUS WINAPI MH_CreateHook(LPVOID, LPVOID, LPVOID *) { return MH_OK; } MH_STATUS WINAPI MH_EnableHook(LPVOID) { return MH_OK; } }
static std::vector<std::string> Lines;
namespace Msg { static void Log(const char *f, ...) { char b[1024]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Lines.push_back(b + strlen("ToMe_DRAWRUN engine=n2system ")); } }
namespace Util { static bool CheckFile(const wchar_t *) { return false; } }
static uintptr_t processStartAddress = 0;
#include "../N2Text.h"
#include "n2text-snippets.h"
using namespace N2Text;
static int Failures;
static void Check(bool ok, const char *why) { printf("%s %s\n", ok ? "PASS" : "FAIL", why); if (!ok) Failures++; }
static size_t Count(const char *head) { size_t n = 0; for (auto &l : Lines) if (!l.compare(0, strlen(head), head)) n++; return n; }
static std::string Last(const char *head) { for (size_t i = Lines.size(); i--;) if (!Lines[i].compare(0, strlen(head), head)) return Lines[i]; return ""; }
// the offsets, out of the fixture windows
static N2TextSig::Result Offsets() {
  const auto &build = N2TextBuilds[0]; std::vector<std::vector<unsigned char>> data; std::vector<N2TextSig::Seg> segs; unsigned lo = 0xffffffff, hi = 0;
  auto bytes = [](const char *hex) { std::vector<unsigned char> b; for (; hex[0] && hex[1]; hex += 2) { unsigned x; sscanf(hex, "%2x", &x); b.push_back((unsigned char)x); } return b; };
  for (const auto &w : build.windows) data.push_back(bytes(w.hex));
  for (const auto &w : build.caller) { unsigned n = (unsigned)strlen(w.hex) / 2; if (w.va < lo) lo = w.va; if (w.va + n > hi) hi = w.va + n; }
  std::vector<unsigned char> caller(hi - lo, 0x90); for (const auto &w : build.caller) { auto b = bytes(w.hex); memcpy(caller.data() + (w.va - lo), b.data(), b.size()); }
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
    W<long>(P(image) + S.imageW, 504); W<long>(P(image) + S.imageH, 127); W<unsigned char>(P(sprite) + S.alpha, 255); W<long>(P(layout) + S.vertical, 1);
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
  void At(long k) { W<long>(P(layout) + S.cur, k); }
};
static Fake *Now;
static uintptr_t SlotSeen; static bool Throw, Move;
static int __cdecl EngineBlit(void *, void *, void *, void *) { return 1; }
static int __cdecl Compose(uintptr_t object) {
  SlotSeen = Rd<uintptr_t>(object + S.objBlit);
  if (Move) { Now->Corners(577, 57); Transform(Blocks[0]); Now->Corners(575, 55); } // the outline copies, and a look at the place meanwhile
  if (Throw) RaiseException(0xE0001234, 0, 0, nullptr);
  return 7;
}
static __declspec(naked) void EngineBlock() { __asm { push eax } __asm { call Compose } __asm { add esp,4 } __asm { ret } }
static int Draw(Fake &f) { const uintptr_t object = Fake::P(f.object); int r; __asm { mov eax,object } __asm { call BlockGate } __asm { mov r,eax } return r; }
static bool Throws(Fake &f) { __try { Draw(f); return false; } __except (GetExceptionCode() == 0xE0001234 ? EXCEPTION_EXECUTE_HANDLER : EXCEPTION_CONTINUE_SEARCH) { return true; } }
static int Dirtied; static DWORD DirtyThread; static bool DirtyHeld;
static void __cdecl NoteDirty() { Dirtied++; DirtyThread = GetCurrentThreadId(); DirtyHeld = Lock.RecursionCount > 0; }
static __declspec(naked) void EngineDirty() { __asm { jmp NoteDirty } }
int main() {
  S = Offsets(); if (!S.ok) { printf("FAIL offsets: %s\n", S.why); return 1; }
  InitializeCriticalSection(&Lock); BlitSlot = S.objBlit; OrigBlock = (void *)EngineBlock; S.dirty = (std::uint32_t)(uintptr_t)EngineDirty; Installed = On = 1;
  const uintptr_t own = (uintptr_t)EngineBlit;
  Fake f; Now = &f; Fake::W(Fake::P(f.object) + S.objBlit, own);
  f.Char(0, 0x82a0, 0, 10); f.Char(1, 0x82a2, 20, 10); f.Wait(2, 1);
#ifndef N2TEXT_MOVE_ONLY
  Fake::W<long>(Fake::P(f.layout) + S.log, 1);
#endif
  OnReveal(Fake::P(f.object));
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
  // a line break by hand in the middle of a sentence, then one before an indented paragraph
  { Fake g; Fake::W<long>(Fake::P(g.layout) + S.log, 1);
    g.Char(0, 0x8140, 0, 10); g.Char(1, 0x9286, 20, 10); g.Char(2, 0, 0, 0); g.Char(3, 0x82c5, 0, 39); g.Char(4, 0x8142, 20, 39); g.Char(5, 0, 0, 0); g.Char(6, 0x82a0, 0, 68); g.Char(7, 0, 0, 0); g.Char(8, 0x8140, 0, 97); g.Char(9, 0x82a2, 20, 97); g.Wait(10, 1);
    g.At(0); OnReveal(Fake::P(g.object)); const std::string a = Last("par ");
    Check(a.find(" n=4 ") != std::string::npos && a.find("raw=0081400092860082c5008142") != std::string::npos, "a sentence goes on over the line break and ends with its full stop");
    const size_t n = Count("par "); g.At(3); OnReveal(Fake::P(g.object)); Check(Count("par ") == n, "its second line is not a paragraph of its own");
    g.At(6); OnReveal(Fake::P(g.object)); Check(Last("par ").find(" n=1 ") != std::string::npos, "the next paragraph starts at the indent"); }
  // the options of a choice: text the engine does not log
  { Fake c; c.Char(0, 0x82a0, 0, 0); Fake::W(Fake::P(c.object) + S.objBlit, own); Hide = 1; OnReveal(Fake::P(c.object)); Draw(c);
    Check(Last("xf ").find(" log=0 ") != std::string::npos && Last("par ").find("hid=0") != std::string::npos && SlotSeen == own, "an option is reported and stays the game's own"); }
#endif
  printf(Failures ? "N2TEXT RUN SELFTEST FAILED (%d)\n" : "N2TEXT RUN SELFTEST OK\n", Failures);
  return Failures ? 1 : 0;
}

// SPDX-License-Identifier: GPL-3.0-or-later
/* FVP, a game nobody calibrated (FvpBodySig.h, FvpBody.h), 32-bit, no game:
   1. the slot's fields and the routines in the fixture's sparse copy of a program; one byte changed in any part that decides, and
      nothing is found (no hook);
   2. a text slot and a scene node built at those fields, driven the way the hooks drive them: what is left undrawn, what is said and
      where, pages, the backlog, and what stays the game's.
   Exit code = failures. */
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
static bool host_connected = true;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#define FVP_BODY_NO_HOOK
#include "../FvpBody.h"
#include "fvpbody-snippets.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *what) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", what); for (auto &l : Logs) printf("  %s\n", l.c_str()); } }
static bool Tells(const char *end) { const std::string e = end; for (auto &l : Logs) if (l.size() > e.size() && !l.compare(l.size() - e.size(), e.size(), e)) return true; return false; }
static bool Said(const char *line) { for (auto &l : Logs) if (l == line) return true; return false; }
static int Digit(char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }
using namespace FvpBodySig;
struct Copy {
  std::vector<unsigned char> mem; Image m;
  explicit Copy(const FvpBodyGame &g) : mem(g.size) {
    for (int i = 0; i < g.n; i++) for (size_t k = 0; g.w[i].hex[2 * k]; k++) mem[g.w[i].va - g.va + k] = (unsigned char)(Digit(g.w[i].hex[2 * k]) * 16 + Digit(g.w[i].hex[2 * k + 1]));
    m = {mem.data(), g.va, g.size, g.text, g.textSize};
  }
};

static FvpBody::Page P;
static DWORD Now = 1000;
static std::string Sjis(const wchar_t *s) { char b[400]; WideCharToMultiByte(932, 0, s, -1, b, sizeof b, nullptr, nullptr); return b; }
// the program's own object and the pointer to it
static BYTE App[0x400]; static DWORD AppAt = (DWORD)(uintptr_t)App;
struct Slot {
  FvpBody::Offsets o; std::vector<BYTE> mem, style, node; std::vector<WORD> words; bool drawn = false, short_ = false, stuck = false; int again = 0;
  Slot(const FvpBody::Offsets &at, int x, int y) : o(at), mem(0x700), style(StyleBytes), node(0x34) {
    style[2] = 27; style[4] = 13; style[0x14] = 1; style[0x15] = 2; style[0x16] = 2; const DWORD ink = 0xffffeedd; memcpy(&style[8], &ink, 4); half(style, 0x18, 1);
    node[4] = 5; node[7] = 255; half(node, 0x14, x); half(node, 0x16, y); half(node, 0x26, 1000); half(node, 0x28, 1000); sync();
  }
  static void half(std::vector<BYTE> &m, unsigned at, int v) { const short s = (short)v; memcpy(&m[at], &s, 2); }
  uintptr_t at() { return (uintptr_t)mem.data(); }
  void put(unsigned at, DWORD v) { memcpy(&mem[at], &v, 4); }
  void sync() { put(o.words, (DWORD)(uintptr_t)words.data()); put(o.wordsEnd, (DWORD)(uintptr_t)(words.data() + words.size())); put(o.styles, (DWORD)(uintptr_t)style.data()); put(o.stylesEnd, (DWORD)(uintptr_t)(style.data() + style.size())); }
  // the engine lays the slot out: rows of 27 px characters one pixel apart, 31 px from row to row -> drawn: with points
  void layout() {
    int x = 0, y = 0; const bool ours = P.begin(at()); drawn = false;
    auto one = [&](WORD c, bool above) { half(mem, o.penX, x); half(mem, o.penY, y); if (ours) P.before(at(), (uintptr_t)style.data(), above); else drawn = true; const int w = above ? 13 : c > 0xff ? 27 : 14; x += w + 1; half(mem, o.penX, x); if (ours) P.after(at(), w); };
    for (size_t i = 1; i + (short_ ? 2 : 0) < words.size(); i++) {
      if (words[i] == 0x7e) { x = 0; y += 31; continue; }
      if (words[i] == '{') { while (words[i] != '}') i++; continue; }
      if (words[i] == '[') { for (i++; words[i] != '|'; i++) if (style[0x14] == 2) one(words[i], true); x = 0; for (i++; words[i] != ']'; i++) one(words[i], false); continue; }
      one(words[i], false);
    }
    if (ours) P.end(at());
  }
  void print(const std::string &s) { words = {1}; for (WORD c : FvpBody::Split(s.c_str())) words.push_back(c); words.push_back(0x7e); sync(); layout(); }
  void clear() { P.clear(at()); words.clear(); sync(); }
  // the script prints and waits: rows to be typed, which a click (skip) has shown in the typewriter's next turn, and only that lets it go on
  void type() { put(o.queueEnd, 12); mem[o.waiting] = 1; mem[o.skip] = 0; }
  void redraw() { again++; if (mem[o.waiting]) stuck = true; mem[o.waiting] = mem[o.skip] = 0; put(o.queueEnd, 0); layout(); }
  void frame() { Now += 16; if (mem[o.waiting] && mem[o.skip]) { put(o.queueEnd, 0); mem[o.waiting] = 0; } P.alive(Now); if (P.node(at(), 0, 0, (uintptr_t)node.data(), Now)) redraw(); }
};
#define ROW "canvas=800,600 size=27 color=ffffeedd pen="

int main() {
  FvpBody::Offsets o{};
  for (const FvpBodyGame &g : FvpBodyGames) {
    Copy c(g); const Result r = FindAll(c.m); Check(r.ok, r.why.c_str());
    bool same = r.ok; for (int i = 0; same && i < (int)(sizeof g.f / 4); i++) same = r.f.get(FvpFields[i]) == g.f[i];
    Check(same, "the fields and the routines are the reference tool's"); Check(r.logLoad == g.logLoad, "and the way a save reads its backlog back");
    auto f = [&](const char *n) { return r.f.get(n); };
    o = {0, f("slots"), f("words"), f("wordsEnd"), f("styles"), f("stylesEnd"), f("queue"), f("queueEnd"), f("width"), f("height"), f("penX"), f("penY"), f("originX"), f("originY"), f("waiting"), f("skip")};
    for (const char *part : {LogSet, LogGet, AppendEnd, WordList, Reading, Pause, Picture, Row, PutReading, Put, Point, Step, Again, ClearOf, Clear, Queue, Tick, Skip, Node, Sprite, Scale, Middle, Place, Screen, Charset}) {
      Fields own; unsigned at = 0; Copy broken(g); for (unsigned i = 0; !at && i < g.textSize; i++) if (At(broken.m.at(g.text + i), broken.m.at(g.text) + g.textSize, part, &own, g.text + i)) at = g.text + i;
      if (!at) { Check(false, part); continue; }
      broken.mem[at - g.va + 1] ^= 1; Check(!FindAll(broken.m).ok, "a part changed: nothing is found");
    }
  }
  o.app = (unsigned)(uintptr_t)&AppAt; const int canvas[2] = {800, 600}; memcpy(App + 0x60, canvas, 8); P.o = o;
  Slot box(o, 172, 496), name(o, 90, 460), menu(o, 100, 200), page(o, 60, 60);
  const std::string night = Sjis(L"夜。"), morning = Sjis(L"朝。"), sky = Sjis(L"[そら|宇宙]の{5}声");
  P.put(night.c_str()); box.print(night); for (int i = 0; i < 4; i++) box.frame();
  Check(box.drawn && Logs.empty() && !box.again, "the hide is off: the game draws");
  P.configure(1); box.frame();
  Check(!box.drawn && box.again == 1 && Logs.size() == 1 && Said("ToMe_DRAWRUN engine=fvp body=1 at=0 " ROW "172,496,28;200,496,28 text=夜。"), "the hide goes on: the line on screen is drawn again without a point and said at the engine's places");
  Logs.clear(); for (int i = 0; i < 4; i++) box.frame(); Check(Logs.empty() && box.again == 1, "drawn on, it is not said again");
  // the next line; the name, an option and a sample text are printed too
  P.put(sky.c_str()); Check(P.kind(sky.c_str()) == 1 && P.kind(morning.c_str()) == 3, "the text stream: the line put into the backlog is the dialogue");
  name.print(Sjis(L"真紅")); Check(name.drawn, "the name stays the game's");
  box.clear(); box.print(sky);
  Check(!box.drawn && Said("ToMe_DRAWRUN engine=fvp cleared=1") && Said("ToMe_DRAWRUN engine=fvp ruby=2 at=0 n=2 text=そら") && Said("ToMe_DRAWRUN engine=fvp body=2 at=0 " ROW "172,496,28;200,496,28;228,496,28;256,496,28 text=宇宙の声"), "the next page: reading, pause marks left out, every character in its place");
  Logs.clear(); menu.print(Sjis(L"はい")); menu.print(sky); Check(menu.drawn && Logs.empty(), "options stay the game's, also when one says the same as the line on screen");
  // the backlog's page
  P.read(night.c_str()); page.print(night); Check(page.drawn, "a line of the backlog stays the game's");
  page.frame(); Check(Said("ToMe_ENGINE_LOG engine=fvp ev=open"), "and says that the backlog is open"); Logs.clear();
  for (int i = 0; i < 12; i++) box.frame(); Check(Logs.size() == 1 && Said("ToMe_ENGINE_LOG engine=fvp ev=close"), "closed again");
  // a game that draws a picture every 200 ms: the backlog and the window it stood over are told all the same
  { auto slow = [](Slot &s, int n) { for (int i = 0; i < n; i++) { Now += 184; s.frame(); } };
    Logs.clear(); slow(page, 8); Check(Logs.size() == 2 && Said("ToMe_ENGINE_LOG engine=fvp ev=open") && Said("ToMe_DIALOG engine=fvp visible=0"), "a slow game: the backlog opens over the window");
    Logs.clear(); slow(box, 8); Check(Logs.size() == 2 && Said("ToMe_ENGINE_LOG engine=fvp ev=close") && Said("ToMe_DIALOG engine=fvp visible=1") && !box.drawn, "a slow game: the backlog is closed, the line is back"); }
  // the window goes and comes back, and moves
  Logs.clear(); for (int i = 0; i < 12; i++) menu.frame(); Check(Logs.size() == 1 && Said("ToMe_DIALOG engine=fvp visible=0"), "not shown for a while: the window is away");
  box.frame(); Check(Said("ToMe_DIALOG engine=fvp visible=1"), "and back");
  Logs.clear(); Now += 5000; menu.frame(); Check(Logs.empty(), "a game that stood still did not take its window away"); box.frame();
  Slot::half(box.node, 0x14, 180); box.frame(); Check(Logs.empty(), "a window on the move is not followed step by step");
  for (int i = 0; i < 4; i++) box.frame(); Check(Logs.size() == 3 && Said("ToMe_DRAWRUN engine=fvp cleared=2") && Said("ToMe_DRAWRUN engine=fvp body=3 at=0 " ROW "180,496,28;208,496,28;236,496,28;264,496,28 text=宇宙の声"), "where it comes to rest the line is said again");
  // readings above their characters take a pen of their own and are not characters of the line
  Logs.clear(); box.style[0x14] = 2; Slot::half(box.style, 0x24, 2); P.put(sky.c_str()); box.clear(); box.print(sky);
  Check(!box.drawn && Said("ToMe_DRAWRUN engine=fvp body=4 at=0 " ROW "180,511,28;208,511,28;236,511,28;264,511,28 text=宇宙の声"), "readings set above: the characters stand under them"); box.style[0x14] = 1;
  // what cannot be said is drawn by the game
  const std::string heart = Sjis(L"夜<heart>。"); box.again = 0; Logs.clear(); P.put(heart.c_str()); box.clear(); box.print(heart); for (int i = 0; i < 4; i++) box.frame();
  Check(box.drawn && !box.again && Logs.size() == 1 && Said("ToMe_DRAWRUN engine=fvp cleared=4"), "a line with a picture in it stays the game's");
  Logs.clear(); box.short_ = true; P.put(morning.c_str()); box.clear(); box.print(morning); for (int i = 0; i < 4; i++) box.frame(); box.short_ = false;
  Check(box.drawn && box.again == 1 && Logs.empty(), "a line that did not fit its slot is drawn again by the game, nothing is said"); box.again = 0;
  P.put(morning.c_str()); box.clear(); Slot::half(box.node, 0x24, 30); box.frame(); box.print(morning); for (int i = 0; i < 4; i++) box.frame(); Check(box.drawn && Logs.empty(), "turned text stays the game's");
  Slot::half(box.node, 0x24, 0); box.put(o.queueEnd, 12); for (int i = 0; i < 4; i++) box.frame(); Check(box.drawn && !box.again, "still typing: not taken over halfway");
  box.put(o.queueEnd, 0); box.frame(); Check(!box.drawn && box.again == 1 && Logs.size() == 1, "typed out and upright: the reader's");
  Slot::half(box.node, 0x28, 500); Logs.clear(); box.frame(); Check(box.drawn && Said("ToMe_DRAWRUN engine=fvp cleared=5"), "scaled down: back to the game at once"); Slot::half(box.node, 0x28, 1000); for (int i = 0; i < 3; i++) box.frame();
  Logs.clear(); P.configure(0); box.frame(); Check(box.drawn && Said("ToMe_DRAWRUN engine=fvp restored=6"), "the hide goes off: the page goes, the game draws the line on screen again");
  // the original is asked for while the line is still being typed
  P.configure(1); P.put(night.c_str()); box.clear(); box.print(night); box.type(); for (int i = 0; i < 3; i++) box.frame(); Check(!box.drawn && box.mem[o.waiting], "typed without a point: the game goes on typing"); Logs.clear();
  P.configure(0); for (int i = 0; i < 3; i++) box.frame(); Check(box.drawn && !box.stuck && !box.mem[o.waiting] && Said("ToMe_DRAWRUN engine=fvp restored=7"), "the hide goes off halfway: the rest is shown as by a click, then drawn by the game, and the script goes on");
  P.configure(1); box.short_ = true; P.put(morning.c_str()); box.clear(); box.print(morning); box.type(); for (int i = 0; i < 4; i++) box.frame(); box.short_ = false;
  Check(box.drawn && !box.stuck, "a line that did not fit its slot while it is typed: the script goes on too");
  Logs.clear(); P.configure(1); box.clear(); box.print(Sjis(L"はじめから")); Check(box.drawn && Logs.empty(), "the same slot with a text that is no dialogue: the game's");
  // the original is shown and hidden again while a menu stands over the line
  P.put(morning.c_str()); box.clear(); box.print(morning); for (int i = 0; i < 4; i++) box.frame(); Check(!box.drawn && Said("ToMe_DRAWRUN engine=fvp body=8 at=0 " ROW "180,496,28;208,496,28 text=朝。"), "a line before the menu"); Logs.clear();
  box.node[7] = 0; for (int i = 0; i < 12; i++) box.frame(); Check(Logs.size() == 1 && Said("ToMe_DIALOG engine=fvp visible=0"), "the menu is open: the line is not shown"); Logs.clear();
  P.configure(0); for (int i = 0; i < 3; i++) box.frame(); P.configure(1); for (int i = 0; i < 12; i++) box.frame();
  Check(Logs.size() == 3 && Said("ToMe_DIALOG engine=fvp visible=1") && Said("ToMe_DRAWRUN engine=fvp restored=8") && Logs.back() == "ToMe_DIALOG engine=fvp visible=0", "the hide off and on under the menu: nothing is said over it"); Logs.clear();
  box.node[7] = 255; for (int i = 0; i < 4; i++) box.frame(); Check(!box.drawn && Said("ToMe_DIALOG engine=fvp visible=1") && Said("ToMe_DRAWRUN engine=fvp body=9 at=0 " ROW "180,496,28;208,496,28 text=朝。"), "the menu closes: the line is the reader's again");
  // a save is loaded: nothing is printed, the backlog of the save is read back and the slots are filled and drawn again
  { auto load = [&](Slot &s, const std::string &t) { s.words = {1}; for (WORD c : FvpBody::Split(t.c_str())) s.words.push_back(c); s.words.push_back(0x7e); s.sync(); s.layout(); };
    box.clear(); Logs.clear(); P.restored(night.c_str()); P.restored(sky.c_str()); load(name, Sjis(L"真紅")); load(box, sky);
    Check(name.drawn && !box.drawn && Logs.size() == 2 && Tells("text=宇宙の声"), "a loaded save: the line that stands there is left out at once, the name is not");
    box.frame(); load(page, night); Check(page.drawn && !box.drawn, "after the first picture nothing is taken for a loaded line");
    FvpBody::Page fresh; fresh.o = o; std::swap(P, fresh); P.configure(1); Logs.clear(); P.restored(sky.c_str()); load(box, sky); for (int i = 0; i < 4; i++) box.frame();
    Check(!box.drawn && Tells("text=宇宙の声"), "loaded right after the game was started: the reader's too"); std::swap(P, fresh); }
  { static uintptr_t (*marks)(uintptr_t, const char *, const uintptr_t *) = [](uintptr_t, const char *, const uintptr_t *) -> uintptr_t { return 1; }; EngineBody::KindOf = "EmbedFVP"; EngineBody::Kind = marks; EngineBody::KeepText = nullptr;
    Check(EngineBody::Marks("EmbedFVP") && !EngineBody::Marks("FVP") && !EngineBody::Keeps("EmbedFVP"), "read mode, the original shown: the dialogue's stream stays marked, its text is not held back"); }
  EngineBody::KeepText = "EmbedFVP"; Check(EngineBody::Keeps("EmbedFVP") && !EngineBody::Keeps("FVP"), "only this engine's own stream keeps its text");
  printf("fvp body: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}

// SPDX-License-Identifier: GPL-3.0-or-later
/* CMVS, a game nobody calibrated (CmvsBodySig.h, CmvsBody.h), 32-bit, no game:
   1. the text object and its functions in the fixture's sparse copy of a program; one byte changed in any part that decides, and nothing
      is found (no hook);
   2. text objects as the program keeps them, written into and given their turn each frame: which sprites are not painted, what is said
      and where, the name, a reading, options, a loaded page, the window put away, the hide going off.
   Exit code = failures. */
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <deque>
#include <string>
#include <vector>
struct hook_context { uintptr_t *stack; };
struct TextBuffer { void from(const std::string &) {} };
struct HookParam { uintptr_t address; int type; void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *); };
enum { USING_STRING = 1, CODEC_UTF8 = 2, NO_CONTEXT = 4 };
static bool NewHook(HookParam, const char *) { return true; }
static std::vector<std::string> Logs; static bool host_connected = true;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#include "../CmvsBody.h"
#include "cmvsbody-snippets.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *what) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", what); for (auto &l : Logs) printf("  %s\n", l.c_str()); } }
static bool Said(const char *part) { for (auto &l : Logs) if (l.find(part) != std::string::npos) return true; return false; }
static int Digit(char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }
using namespace CmvsBody;
struct Copy {
  std::vector<unsigned char> mem; Image m;
  explicit Copy(const CmvsBodyGame &g) : mem(g.size) {
    for (int i = 0; i < g.n; i++) for (size_t k = 0; g.w[i].hex[2 * k]; k++) mem[g.w[i].va - g.va + k] = (unsigned char)(Digit(g.w[i].hex[2 * k]) * 16 + Digit(g.w[i].hex[2 * k + 1]));
    m = {mem.data(), g.va, g.size, g.text, g.textSize};
  }
};
// objects of the program: 1280 x 720, the text at 200,560; a character's sprite is its handle
struct Sprite_ { BYTE field[0x1100]; };
struct Text_ { BYTE object[0x240]; std::deque<std::vector<BYTE>> chars; std::deque<Sprite_> sprites; };
static Text_ Box, Other;
static int &Int(BYTE *p, int at) { return *(int *)(p + at); }
static BYTE *__fastcall SpriteOf_(BYTE *parent, void *, DWORD handle) { return ((Text_ *)parent)->sprites[handle].field; }
static std::string Line; static BYTE Machine[0x4000]; static const wchar_t *Options_[] = {L"はい", L"いいえ"}; static int At_ = 0;
static void Setup(Text_ &t) { memset(t.object, 0, sizeof t.object); *(Text_ **)t.object = &t; Int(t.object, PlaceX) = 200; Int(t.object, PlaceY) = 560; Int(t.object, 0x90) = 1; }
static int &Flag(Text_ &t, size_t i) { return Int(t.sprites[i].field, 0x102c); }
// the engine writes a string: every character goes through append, and appears `step` after the one before
static void Write(Text_ &t, const wchar_t *s, int role, int x, int y, int size = 26, int step = 0) {
  int wait = 0;
  for (; *s; s++) {
    char b[4] = {}; const int n = WideCharToMultiByte(932, 0, s, 1, b, 4, nullptr, nullptr);
    Added(t.object, role);
    t.chars.emplace_back(0x44); t.sprites.emplace_back(); BYTE *c = t.chars.back().data();
    Int(c, Handle) = (int)t.sprites.size() - 1; *(WORD *)(c + Character) = (WORD)(n > 1 ? (BYTE)b[0] << 8 | (BYTE)b[1] : (BYTE)b[0]); Int(c, X) = x; Int(c, Y) = y; Int(c, Size) = size; Int(c, Colour) = 0x336677;
    Int(c, Appearing) = step ? 1 : 0; Int(c, Wait) = wait; Flag(t, t.sprites.size() - 1) = step ? 0 : 1; wait += step; x += n > 1 ? size : size / 2;
    if (t.chars.size() == 1) *(BYTE **)(t.object + 0xa0) = c; else *(BYTE **)t.chars[t.chars.size() - 2].data() = c;
  }
}
// an object's turn in the engine's frame, then ours
static void Frame_(Text_ &t = Box, int ms = 16) {
  for (size_t i = 0; i < t.chars.size(); i++) { BYTE *c = t.chars[i].data(); if (!Int(c, Appearing)) continue; if (Int(c, Wait) > ms) { Int(c, Wait) -= ms; continue; } Int(c, Wait) = 0; Int(c, Appearing) = 0; Flag(t, i) = 1; }
  Look_(t.object);
}
static void Clear(Text_ &t = Box) { t.chars.clear(); t.sprites.clear(); *(BYTE **)(t.object + 0xa0) = nullptr; Frame_(t); }
static int Painted(Text_ &t = Box) { int n = 0; for (size_t i = 0; i < t.sprites.size(); i++) n += Flag(t, i); return n; }
#define ROW "canvas=1280,720 size=26 color=ff336677 pen="

int main() {
  for (const CmvsBodyGame &g : CmvsBodyGames) {
    Copy c(g); const Result r = FindAll(c.m); Check(r.ok, r.why);
    bool same = r.ok; for (int i = 0; same && i < (int)(sizeof g.f / 4); i++) same = r.f.get(CmvsBodyFields[i]) == g.f[i];
    Check(same, "the text object and its functions are the reference tool's"); Found = r;
    for (const char *part : {Level, Window}) {
      Copy other(g); for (unsigned i = 0; i < g.textSize; i++) if (Fields own; At(other.m.at(g.text + i), other.m.at(g.text) + g.textSize, part, &own, g.text + i)) other.mem[g.text + i - g.va] ^= 1;
      const Result o = FindAll(other.m); Check(o.ok && !o.f.get(part == Level ? "level" : "restored"), "another script machine or window: the line all the same, without the options or the loaded page");
    }
    for (const char *part : {Tick, Due, Show, Append, Fields_, Look, Pen, Code}) {
      Copy broken(g); int n = 0; for (unsigned i = 0; i < g.textSize; i++) if (Fields own; At(broken.m.at(g.text + i), broken.m.at(g.text) + g.textSize, part, &own, g.text + i)) { broken.mem[g.text + i - g.va] ^= 1; n++; }
      Check(n && !FindAll(broken.m).ok, "a part changed: nothing is found");
    }
  }
  CanvasW = 1280; CanvasH = 720; CmvsBody::Sprite = SpriteOf_; CmvsBody::Page.speak = [](const char *text) { Line = text; };
  Setup(Box); Setup(Other);
  Write(Box, L"夜。", Role::Body, 0, 40); Frame_(); Check(Painted() == 2 && Said("shown=1 at=0 " ROW "200,600,26;226,600,26 text=夜。"), "the hide is off: the game draws the line"); Clear(); Logs.clear();
  Mask = 3; Write(Box, L"少女", Role::Name, 0, 0); Write(Box, L"朝だ", Role::Body, 0, 40, 26, 32); Write(Box, L"よ", Role::Body, 0, 70, 26, 90); Int(Box.chars.back().data(), Wait) = 90; Frame_();
  Check(Painted() == 0 && Said("typing=2 at=0 " ROW "200,600,26 text=朝") && Line == "夜。", "typed: what is due is said, nothing is painted, the line is not whole yet");
  Check(Said("ToMe_ENGINE_TEXT engine=cmvs ev=text role=name id=name x=200 y=560 size=26 canvas=1280x720 hidden=1 text=少女"), "the name goes out apart");
  for (int i = 0; i < 10; i++) { Frame_(); Check(Painted() == 0, "no frame paints a character"); }
  Check(Said("body=2 at=0 " ROW "200,600,26;226,600,26;200,630,26 text=朝だよ") && Line == "朝だ\nよ", "the last one is there: the line at once, and its text");
  Logs.clear(); Mask = 0; Frame_(); Check(Painted() == 5 && Said("ev=gone id=name"), "the hide goes off: the next frame paints all of it"); Mask = 3; Frame_(); Check(Painted() == 0, "and on again");
  Mask = 1; Frame_(); Check(Painted() == 2, "names are not hidden: the name is the game's, the line is not"); Mask = 3; Frame_();
  Logs.clear(); Write(Box, L"うん", Role::Body, 0, 100); Frame_(); Check(Painted() == 0 && Line == "うん" && !Said("cleared="), "after a click wait the line goes on: the next message of the page");
  Clear(); Logs.clear(); Write(Box, L"にほ", Role::Body, 16, 28, 10); Write(Box, L"日本", Role::Body, 0, 40); Frame_(); Check(Painted() == 0 && Said("n=2 text=にほ") && Line == "日本", "small characters over a row are its reading");
  Logs.clear(); Int(Box.object, 0x90) = 0; Frame_(); Check(Said("cleared="), "the window is put away: the reader's page goes with it"); Line.clear(); Int(Box.object, 0x90) = 1; Frame_(); Check(Painted() == 0 && Line.empty() && Said("text=日本"), "and comes back with it, read only once");
  Write(Other, L"保存", Role::Object, 0, 0); Frame_(Other); Check(Painted(Other) == 2 && Painted() == 0, "a row of a system page is the game's"); Clear(Other);
  // the options: strings a script draws on its own object, at the level the lines come from
  Logs.clear(); Mask = 3; Machine[Found.f.get("level")] = 0; TheLine = TheRelease = [](BYTE *, void *) -> int { return 7; }; OnLine(Machine, nullptr);
  TheOption = [](BYTE *, void *) -> int { Write(Other, Options_[At_], Role::Object, 100, 60 * At_, 24); At_++; return 9; };
  Machine[Found.f.get("level")] = 1; Check(OnOption(Machine, nullptr) == 9, "the command goes on"); Frame_(Other); Check(Painted(Other) == 2 && Logs.empty(), "a script called over the story: its rows are the game's");
  Clear(Other); At_ = 0; Machine[Found.f.get("level")] = 0; OnOption(Machine, nullptr); OnOption(Machine, nullptr); Frame_(Other);
  Check(Painted(Other) == 0 && Said("role=choice id=o1.0 x=300 y=560 size=24 canvas=1280x720 hidden=1 text=はい") && Said("role=choice id=o1.1 x=300 y=620 size=24 canvas=1280x720 hidden=1 text=いいえ"), "the options: not painted, each said with its place");
  { const size_t n = Logs.size(); Frame_(Other); Check(Logs.size() == n, "said once"); }
  Mask = 0; Frame_(Other); Check(Painted(Other) == 5 && Said("ev=gone id=o1.0") && Said("ev=gone id=o1.1"), "the hide goes off: the game paints them in the next frame"); Mask = 3; Frame_(Other); Check(Painted(Other) == 0, "and on again");
  Logs.clear(); Check(OnRelease(Machine, nullptr) == 7 && Said("ev=gone id=o1.1"), "chosen: the options go at once"); Clear(Other);
  Write(Other, L"\uE000", Role::Object, 0, 0); Clear(Other); Options_[0] = L"は\uE000"; At_ = 0; Logs.clear(); OnOption(Machine, nullptr); Frame_(Other); Check(Painted(Other) == 2 && Logs.empty(), "an option the reader cannot draw stays the game's"); Clear(Other); Mask = 3;
  // a saved game is loaded: every object's characters are made again, then the message window gets its object
  auto loaded = [](const wchar_t *name, const wchar_t *line, const wchar_t *more) { Clear(); Line.clear(); if (*name) Write(Box, name, Restored, 0, 0); Write(Box, line, Restored, 0, *name ? 40 : 0); if (*more) Write(Box, more, Restored, 0, (*name ? 40 : 0) + 30); };
  Int(Box.object, ObjectSize) = 26; Int(Box.object, RowSpace) = 4;
  Write(Other, L"前の", Role::Body, 0, 0); Frame_(Other); loaded(L"少女", L"続き", L"だ"); Frame_(); Check(Painted() == 5, "no window has it yet: the game's"); Logs.clear(); Attached(Box.object); Frame_();
  Check(Painted() == 0 && Line == "続き\nだ" && Said("role=name id=name x=200 y=560") && Said("200,600,26;226,600,26;200,630,26 text=続きだ"), "the window has it: the loaded page is read and drawn at once, its name apart");
  loaded(L"", L"二行", L"目"); Attached(Box.object); Frame_(); Check(Painted() == 0 && Line == "二行\n目", "a page without a name: both rows are the line");
  Write(Box, L"次", Role::Body, 0, 60); Frame_(); Check(Painted() == 0 && Line == "次", "and the story goes on from there"); Clear(Other);
  Clear(); Write(Box, L"設定", Role::Other, 0, 0); Frame_(); Check(Painted() == 2, "so is what another command writes into the window");
  Clear(); Write(Box, L"一", Role::Body, 0, 0); Frame_(); Check(Painted() == 0, "the next line is ours again"); Write(Box, L"\uE000", Role::Body, 26, 0); Frame_(); Check(Painted() == 2, "a character the reader does not have: the whole page is the game's");
  Clear(); Write(Box, L"二", Role::Body, 0, 0); Frame_(); Clear(Other); Write(Other, L"三", Role::Body, 0, 0); Frame_(); Frame_(Other); Check(Painted() == 1 && Painted(Other) == 0, "another window speaks: the first is given back");
  // more objects than slots: the one pushed out had its character left unpainted; at its next turn the game paints it again
  { static Text_ More[MaxObjects]; for (Text_ &t : More) Setup(t);
    for (int i = 0; i < MaxObjects - 2; i++) Write(More[i], L"名", Role::Name, 0, 0);
    Slot(Other.object, false)->used = 1; Write(More[MaxObjects - 2], L"名", Role::Name, 0, 0); Check(!Slot(Other.object, false), "a window not heard from for longest loses its slot");
    Frame_(Other); Check(Painted(Other) == 1, "pushed out with its character unpainted: the game paints it at its next turn");
    for (Text_ &t : More) { Clear(t); } }
  Logs.clear(); host_connected = false; Frame_(Other); Check(Painted(Other) == 1, "MeguLit is gone: the game draws");
  printf("%d checks, %d failures\n", Checks, Failures);
  return Failures;
}

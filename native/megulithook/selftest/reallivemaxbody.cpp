// SPDX-License-Identifier: GPL-3.0-or-later
/* RealLive's last generation, a game nobody calibrated (RealliveMaxBodySig.h, RealliveMaxBody.h), 32-bit, no game:
   1. the windows and the routines in the fixture's sparse copy of a program; one byte changed in any part that decides, and nothing is
      found (no hook);
   2. windows as the program keeps them, typed into and given their turn each frame: what gets no opacity, what is said and where, the
      name, readings, options, the backlog, the hide going off.
   Exit code = failures. */
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <string>
#include <vector>
struct hook_context { uintptr_t *stack; };
struct TextBuffer { void from(const std::string &) {} };
struct HookParam { uintptr_t address; int type; void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *); };
enum { USING_STRING = 1, CODEC_UTF8 = 2, NO_CONTEXT = 4 };
static bool NewHook(HookParam, const char *) { return true; }
static std::vector<std::string> Logs; static bool host_connected = true;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
static DWORD Now = 1000; static DWORD Clock() { return Now; }
#include "../../shared/minhook/include/MinHook.h"
#define GetTickCount Clock
#include "../RealliveMaxBody.h"
#include "reallivemaxbody-snippets.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *what) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", what); for (auto &l : Logs) printf("  %s\n", l.c_str()); } }
static bool Said(const char *line) { for (auto &l : Logs) if (l == line) return true; return false; }
static int Digit(char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }
using namespace RealliveMaxBody;
struct Copy {
  std::vector<unsigned char> mem; Image m;
  explicit Copy(const RealliveMaxGame &g) : mem(g.size) {
    for (int i = 0; i < g.n; i++) for (size_t k = 0; g.w[i].hex[2 * k]; k++) mem[g.w[i].va - g.va + k] = (unsigned char)(Digit(g.w[i].hex[2 * k]) * 16 + Digit(g.w[i].hex[2 * k + 1]));
    m = {mem.data(), g.va, g.size, g.text, g.textSize};
  }
};

// two windows of the program, 24 px characters, the text at 135,470 of an 800 x 600 screen
enum : int { WindowBytes = 0x3920, Records_ = 0x3864, Count_ = 0x3868, Name_ = 0x3874, Open_ = 0xa8, Opacity_ = 0xa4, NodeBytes = 0x64 };
static BYTE Memory[MaxWindows * WindowBytes], Records[2][100 * 0x20], Body[2][100 * NodeBytes], Plate[2][20 * NodeBytes], Palette_[256 * 4], Settings[0x1d4], AwayByte = 0;
static int Carried = 0, Hidden = 0, Covered = 0, Width = 800, Height = 600;
static BYTE *Window_(int i) { return Memory + i * WindowBytes; }
static int &Int(BYTE *p, int at) { return *(int *)(p + at); }
static std::string Sjis(const wchar_t *s) { char b[400]; WideCharToMultiByte(932, 0, s, -1, b, sizeof b, nullptr, nullptr); return b; }
static void NodeAt(BYTE *node, int x, int y, int size) { Int(node, 0) = NodeBytes; Int(node, 4) = Int(node, 8) = size + 2; Int(node, 0xc) = x; Int(node, 0x10) = y; }
static std::string Line; // what goes to the text stream
static void Setup() {
  RealliveMaxBody::Page.speak = [](const char *text) { Line = text; };
  G = {Records_, Count_, Name_, Open_, Opacity_, Palette_, &Hidden, &Covered, &Width, &Height, &AwayByte, Memory, WindowBytes};
  for (int i = 0; i < 2; i++) { BYTE *w = Window_(i); *(BYTE **)(w + TextList + 0xc) = Body[i]; *(BYTE **)(w + NameList + 0xc) = Plate[i]; *(BYTE **)(w + Records_) = Records[i]; Int(w, Open_) = 1; w[Opacity_] = 255; }
  Palette_[5 * 4] = 0xdd; Palette_[5 * 4 + 1] = 0xee; Palette_[5 * 4 + 2] = 0xff;
}
static void Put(int i, int x, int y, unsigned ch, int size = 24, int kind = 0) {
  BYTE *w = Window_(i), *r = Records[i] + 0x20 * Int(w, Count_)++; memset(r, 0, 0x20);
  *(short *)r = (short)x; *(short *)(r + 2) = (short)y; r[4] = (BYTE)kind; r[5] = (BYTE)size; *(WORD *)(r + 6) = (WORD)ch; *(short *)(r + 0xa) = 5;
  if (kind < 3) NodeAt(Body[i] + NodeBytes * Int(w, TextList + 0x10)++, x, y, size);
}
// the program's turn of a window: place and opacity of its nodes; then ours
static void Frame_(int i = 0) {
  BYTE *w = Window_(i);
  for (int list : {(int)TextList, (int)NameList}) for (int k = 0; k < Int(w, list + 0x10); k++) { BYTE *n = *(BYTE **)(w + list + 0xc) + k * NodeBytes; Int(n, 0x24) = Carried + 135 + Int(n, 0xc); Int(n, 0x28) = (list == TextList ? 470 : 430) + Int(n, 0x10); n[0x30] = w[Opacity_]; }
  Look(i, w, Settings); Page.tick(Now); Now += 16;
}
static void Type_(int i, const wchar_t *s, int x = 0, int y = 0, bool script = true) {
  const std::string b = Sjis(s);
  for (unsigned c : Codes(b.c_str())) { if (c == '\n') { x = 0; y += 30; continue; } Printing(i, script); Put(i, x, y, c); x += c > 0xff ? 24 : 12; Frame_(i); }
}
static void Rest(int i = 0) { for (int k = 0; k < 30; k++) Frame_(i); }
static void Clear(int i = 0) { Int(Window_(i), Count_) = Int(Window_(i), TextList + 0x10) = 0; Frame_(i); }
static int Painted(int i, int list = TextList) { int n = 0; for (int k = 0; k < Int(Window_(i), list + 0x10); k++) n += (*(BYTE **)(Window_(i) + list + 0xc))[k * NodeBytes + 0x30] != 0; return n; }
#define ROW "canvas=800,600 size=24 color=ffddeeff pen="

int main() {
  for (const RealliveMaxGame &g : RealliveMaxGames) {
    Copy c(g); const Result r = FindAll(c.m); Check(r.ok, r.why.c_str());
    bool same = r.ok; for (int i = 0; same && i < (int)(sizeof g.f / 4); i++) same = r.f.get(RealliveMaxFields[i]) == g.f[i];
    Check(same, "the windows and the routines are the reference tool's");
    for (const char *part : {Loop, Update, PlaceText, PlaceName, Place, Changed, Same, Paint, Blit, Screen, Live, PageText, Layout, Colour, Palette, Kind, Character, Next, Node, Typed, Type, Visible, NameMode}) {
      unsigned at = 0; Copy broken(g); for (unsigned i = 0; !at && i < g.textSize; i++) if (Fields own; At(broken.m.at(g.text + i), broken.m.at(g.text) + g.textSize, part, &own, g.text + i)) at = g.text + i;
      if (!at) { Check(false, part); continue; }
      broken.mem[at - g.va] ^= 1; Check(!FindAll(broken.m).ok, "a part changed: nothing is found");
    }
  }
  Setup();
  Type_(0, L"夜。"); Rest(); Check(Painted(0) == 2 && Said("ToMe_DRAWRUN engine=reallive shown=1 at=0 " ROW "135,470,24;159,470,24 text=夜。"), "the hide is off: the game draws the line"); Clear(); Logs.clear();
  Mask = 3; Type_(0, L"朝だ\nよ");
  Check(Painted(0) == 0 && Said("ToMe_DRAWRUN engine=reallive typing=2 at=0 " ROW "135,470,24 text=朝"), "the hide is on: no character is painted, each is said as it is typed");
  Rest(); Check(Said("ToMe_DRAWRUN engine=reallive body=2 at=0 " ROW "135,470,24;159,470,24;135,500,24 text=朝だよ") && Line == "朝だ\nよ", "typed out: the line, at the places the window gives, and its text");
  Logs.clear(); Mask = 0; Frame_(); Check(Painted(0) == 3, "the hide goes off: the next frame paints the line"); Mask = 3; Frame_(); Check(Painted(0) == 0, "and on again");
  Logs.clear(); Put(0, 0, 60, 0x9379); Put(0, 24, 60, 0x967b); Put(0, 4, 48, 0x82c9, 10); Put(0, 26, 48, 0x82d9, 10); Printing(0, true); Rest();
  bool ruby = false; for (auto &l : Logs) ruby |= l.find(" at=0 n=2 text=にほ") != std::string::npos; Check(ruby && Painted(0) == 0, "small characters over a row are its reading");

  static char Girl[20]; strcpy_s(Girl, Sjis(L"少女").c_str()); Clear(); *(char **)(Window_(0) + Name_) = Girl; Logs.clear(); Type_(0, L"少"); 
  Check(Painted(0) == 0 && Logs.empty(), "a name being typed in front of the line is not the line"); Type_(0, L"女「え", 24); Rest();
  Check(Painted(0) == 0 && Said("ToMe_ENGINE_TEXT engine=reallive ev=text role=name id=name x=135 y=470 size=24 canvas=800x600 hidden=1 text=少女") && Line == "「え", "the name goes out apart, the line without it");
  Mask = 1; Frame_(); Check(Painted(0) == 2 && Said("ToMe_ENGINE_TEXT engine=reallive ev=gone id=name"), "names are not hidden: the name is the game's, the line is not"); Mask = 3;
  Clear(); Int(Settings, NameModeAt) = 1; NodeAt(Plate[0], 6, 6, 24); NodeAt(Plate[0] + NodeBytes, 30, 6, 24); Int(Window_(0), NameList + 0x10) = 2; Logs.clear(); Type_(0, L"少女は"); Rest();
  Check(Painted(0) + Painted(0, NameList) == 0 && Said("ToMe_ENGINE_TEXT engine=reallive ev=text role=name id=name x=141 y=436 size=24 canvas=800x600 hidden=1 text=少女") && Line == "少女は", "a name window: its name, and the line may begin with the same word");

  // the engine lays every page of the backlog out from the history in the backlog's colours; it leaves the backlog with the newest page of the
  // history, in the page's own colours, and types the next line without laying the window out again
  auto laid = [&](const void *records, bool log) { DWORD regs[15] = {}; regs[5] = (DWORD)(uintptr_t)records; regs[10] = log; regs[14] = (DWORD)(uintptr_t)Window_(0); OnLayout(regs); };
  Logs.clear(); laid(Records[1], true); Frame_(); Check(Painted(0) == 3 && Said("ToMe_ENGINE_LOG engine=reallive ev=open"), "a page of the backlog is the game's");
  laid(Records[0], true); Frame_(); Check(Painted(0) == 3, "so is the own page in the backlog's colours");
  Line.clear(); laid(Records[1], false); Frame_(); Rest(); Check(Painted(0) == 0 && Said("ToMe_ENGINE_LOG engine=reallive ev=close") && Line.empty(), "back: hidden again, and nothing is read twice");
  Clear(); Logs.clear(); Type_(0, L"少女も"); Rest(); Check(Painted(0) == 0 && Line == "少女も", "the lines after the backlog are ours");
  Hidden = 1; Frame_(); Check(Said("ToMe_ENGINE_TEXT engine=reallive ev=gone id=name"), "the window is put away: the reader's page goes with it"); Hidden = 0; Frame_();

  *(char **)(Window_(0) + Name_) = nullptr; Clear(); Printing(0, false); Put(0, 0, 0, 0x82cd); Frame_(); Check(Painted(0) == 1, "options printed into the window stay the game's");
  Clear(); Type_(0, L"次"); Check(Painted(0) == 0, "the next page is ours again");
  Put(0, 24, 0, 0xf040); Printing(0, true); Frame_(); Check(Painted(0) == 2, "a character the reader does not have: the whole page is the game's");
  Clear(); Type_(0, L"絵"); Put(0, 24, 0, 1, 24, 1); Frame_(); Check(Painted(0) == 2, "so with a picture in the line");
  Clear(); Type_(0, L"一"); Type_(1, L"二"); Frame_(0); Check(Painted(0) == 1 && Painted(1) == 0, "another window speaks: the first is given back");
  Clear(1); Line.clear(); Type_(1, L"行く"); Rest(1); Logs.clear(); const std::string read = Line; Line.clear();
  for (int k = 0; k < 12; k++) { Carried -= 56; Frame_(1); Check(Painted(1) == 0, "the window is carried off with its line: the line does not come up again"); }
  Rest(1); int pages = 0; for (auto &l : Logs) pages += l.find(" body=") != std::string::npos || l.find(" typing=") != std::string::npos || l.find(" shown=") != std::string::npos;
  Check(read == "行く" && pages == 0 && Line.empty() && Logs.size() == 1 && Logs[0].find(" cleared=") != std::string::npos, "and is no new line in each place it passes");
  Carried = 0; Frame_(1); Rest(1); Check(Painted(1) == 0 && Line.empty() && Said(("ToMe_DRAWRUN engine=reallive body=" + std::to_string(RealliveMaxBody::Page.serial) + " at=0 " ROW "135,470,24;159,470,24 text=行く").c_str()), "brought back it stands where it was, read already");
  Width = 0; Clear(1); Type_(1, L"無"); Check(Painted(1) == 1, "a screen without a size: nowhere to draw, so the game does"); Width = 800; Clear(1); Type_(1, L"二");
  host_connected = false; Frame_(1); Check(Painted(1) == 1, "MeguLit is gone: the game draws");
  printf("%d checks, %d failures\n", Checks, Failures);
  return Failures;
}

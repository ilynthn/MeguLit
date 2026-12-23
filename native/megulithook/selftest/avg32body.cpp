// SPDX-License-Identifier: GPL-3.0-or-later
/* AVG32, a game nobody calibrated (Avg32BodySig.h, Avg32Body.h), 32-bit, no game:
   1. the window's globals and the routines in the fixture's sparse copy of a program; one byte changed in any part that decides, and
      nothing is found (no hook);
   2. a window with those globals, typed into and drawn again the way the program does it: what is left undrawn, what is said and where,
      pages, the name, lines read before, and what stays the game's.
   Exit code = failures. */
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
static bool host_connected = true;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#define AVG32_BODY_NO_HOOK
#include "../Avg32Body.h"
#include "avg32body-snippets.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *what) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", what); for (auto &l : Logs) printf("  %s\n", l.c_str()); } }
static bool Said(const char *line) { for (auto &l : Logs) if (l == line) return true; return false; }
static int Digit(char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }
using namespace Avg32BodySig;
struct Copy {
  std::vector<unsigned char> mem; Image m;
  explicit Copy(const Avg32BodyGame &g) : mem(g.size) {
    for (int i = 0; i < g.n; i++) for (size_t k = 0; g.w[i].hex[2 * k]; k++) mem[g.w[i].va - g.va + k] = (unsigned char)(Digit(g.w[i].hex[2 * k]) * 16 + Digit(g.w[i].hex[2 * k + 1]));
    m = {mem.data(), g.va, g.size, g.text, g.textSize};
  }
};

// the program's globals and its window: 24 px characters, 12 px a cell, 32 px a row, at 40,360
static BYTE Cells[Columns * Rows + 2], *CellsAt = Cells; static WORD Colours[Columns * Rows + 2], *ColoursAt = Colours;
static int CellWidth = 12, PlateMode = 0, Naming = 0, Advance_ = 2, Recalled = 0, Width = 640, Height = 480, Open = 1, Size = 24; static DWORD Inks[16], *InksAt = Inks;
enum : DWORD { Typed = 0x1111, SmoothReturn = 0x2222, Elsewhere = 0x3333, Emitter = 0x4444 };
static Avg32Body::Page P; static DWORD Now = 1000; static int Row_ = 0, Column = 2;
static std::string Sjis(const wchar_t *s) { char b[400]; WideCharToMultiByte(932, 0, s, -1, b, sizeof b, nullptr, nullptr); return b; }
// one character into a window -> the game draws it
static bool Typing(int window, int column, int row, const char *s, DWORD from, bool smooth = false, DWORD colour = 1) {
  if (!window) { Cells[row * Columns + column] = s[0]; if (Avg32Body::Wide(s[0])) Cells[row * Columns + column + 1] = s[1]; }
  DWORD outer[9] = {0, from, (DWORD)window, (DWORD)column, (DWORD)row, 0, colour, (DWORD)(uintptr_t)s, 0}, inner[2] = {(DWORD)(uintptr_t)outer, SmoothReturn};
  DWORD esp[5] = {0, (DWORD)(40 + CellWidth * column), (DWORD)(360 + 32 * row), (DWORD)(uintptr_t)s, colour};
  return !P.draw(esp, (uintptr_t)(smooth ? inner : outer), smooth, Now);
}
// the script's typing routine -> how many characters the game draws
static int Type(const std::string &text, bool smooth = false, int pace = 30) {
  int drawn = 0;
  for (size_t i = 0; i < text.size();) {
    const char *s = text.c_str() + i; const bool wide = Avg32Body::Wide(s[0]); i += wide ? 2 : 1;
    if (*s == '\n') { Column = 4; Row_++; continue; }
    if (wide && !memcmp(s, "\x81\x79", 2)) { Naming = 1; continue; } if (wide && !memcmp(s, "\x81\x7a", 2)) { Naming = 0; Column += 1; continue; }
    char one[3] = {s[0], wide ? s[1] : (char)0, 0}; drawn += Typing(0, Column, Row_, one, Typed, smooth); Column += wide ? 2 : 1; P.flush(Now); Now += pace;
  }
  return drawn;
}
static void Rest(int ms = 400) { for (int t = 0; t < ms; t += 12) { Now += 12; P.flush(Now); } }
static void NewPage() { memset(Cells, 0, sizeof Cells); Row_ = 0; Column = 2; }
// the window drawn again -> the characters it shows
static std::string Shown() { const auto ours = P.take(0); std::string s; for (int i = 0; i < Columns * Rows; i++) if (Cells[i]) s += (char)Cells[i]; if (!ours.empty()) P.give(ours); return s; }
#define ROW "canvas=640,480 size=24 color=ffffeedd pen="

int main() {
  for (const Avg32BodyGame &g : Avg32BodyGames) {
    Copy c(g); const Result r = FindAll(c.m); Check(r.ok, r.why.c_str());
    bool same = r.ok; for (int i = 0; same && i < (int)(sizeof g.f / 4); i++) same = r.f.get(Avg32Fields[i]) == g.f[i];
    Check(same, "the globals and the routines are the reference tool's");
    for (const char *part : {Emit, EmitPut, Advance, Put, PutSmooth, Draw, Redraw, Recall, Text, Canvas, Close}) {
      unsigned at = 0; Copy broken(g); for (unsigned i = 0; !at && i < g.textSize; i++) if (Fields own; At(broken.m.at(g.text + i), broken.m.at(g.text) + g.textSize, part, &own, g.text + i)) at = g.text + i;
      if (!at) { Check(false, part); continue; }
      broken.mem[at - g.va + 1] ^= 1; Check(!FindAll(broken.m).ok, "a part changed: nothing is found");
    }
    Copy gbk(g); const unsigned put = r.f.get("put"); for (unsigned i = 0; i < 0x80; i++) if (gbk.mem[put - g.va + i] == 0xfc) gbk.mem[put - g.va + i] = 0xfe; Check(!FindAll(gbk.m).ok, "a build patched for another code page is left alone");
  }
  auto a = [](const void *p) { return (uintptr_t)p; };
  P.g = {a(&ColoursAt), a(&CellsAt), a(&CellWidth), a(&PlateMode), a(&Naming), a(&Advance_), a(&Recalled), a(&Width), a(&Height), a(&Open), a(&Size), a(&InksAt), Emitter, Typed, SmoothReturn}; Inks[1] = 0xddeeff;
  Check(Type(Sjis(L"夜。")) == 2 && Logs.empty(), "the hide is off: the game draws"); NewPage();
  P.configure(3); P.flush(Now);
  Check(Type(Sjis(L"【睦月】「はい\nえ")) == 0, "the hide is on: nothing of the name or the dialogue is drawn");
  Check(Said("ToMe_ENGINE_TEXT engine=reallive ev=text role=name id=name x=64 y=360 size=24 canvas=640x480 hidden=1 text=睦月") && Said("ToMe_DRAWRUN engine=reallive typing=1 at=0 " ROW "124,360,24 text=「"), "the name goes out apart, the dialogue as it is typed");
  Logs.clear(); Rest(); Check(Said("ToMe_DRAWRUN engine=reallive body=1 at=0 " ROW "124,360,24;148,360,24;172,360,24;88,392,24 text=「はいえ"), "typed out: the line, each character at the window's own place");
  Check(Shown().empty(), "drawn again, the window stays empty"); Check(Cells[2] && Cells[Columns + 4], "and its cells keep the text");
  Logs.clear(); Type(Sjis(L"。」")); Rest(); Check(Said("ToMe_DRAWRUN engine=reallive body=2 at=0 " ROW "112,392,24;136,392,24 text=。」") && !Said("ToMe_DRAWRUN engine=reallive cleared=1"), "after a click the next line on the same page");
  Logs.clear(); NewPage(); Rest(24); Check(Said("ToMe_DRAWRUN engine=reallive cleared=2") && Said("ToMe_ENGINE_TEXT engine=reallive ev=gone id=name"), "the game empties the page: nothing of it is left");
  // options and other windows
  Logs.clear(); Check(Typing(3, 2, 0, Sjis(L"名").c_str(), Elsewhere) && Typing(0, 2, 5, Sjis(L"選").c_str(), Elsewhere) && Typing(1, 2, 5, Sjis(L"選").c_str(), Typed), "options, plates and other windows are drawn by the game"); NewPage();
  const std::string line = Sjis(L"夜。"); Check(P.kind(Emitter, (const BYTE *)line.c_str(), nullptr) == 1 && P.kind(0x5555, (const BYTE *)line.c_str(), nullptr) == 3 && P.kind(Emitter, (const BYTE *)"\x81\x79", nullptr) == 2, "the text stream: only the typing routine's is the dialogue");
  Naming = 1; Check(P.kind(Emitter, (const BYTE *)line.c_str(), nullptr) == 2, "and the name is told apart"); Naming = 0;
  { const uintptr_t typed[2] = {Typed, 0}, other[2] = {Typed, 1}, menu[2] = {Elsewhere, 0}; const BYTE *none = nullptr; // a stream of single characters hands over no string
    Check(P.kind(0x5555, none, typed) == 1 && P.kind(0x5555, none, other) == 3 && P.kind(0x5555, none, menu) == 3, "a stream on the routine that draws one character: what the script types is the dialogue there too"); Naming = 1; Check(P.kind(0x5555, none, typed) == 2, "and its name"); Naming = 0; }
  // lines read before
  Type(line); Rest(); Logs.clear(); Recalled = 1; Rest(24); Check(Logs.size() == 1 && Said("ToMe_ENGINE_LOG engine=reallive ev=open") && Shown() == line, "lines read before: said to be open, the game draws them");
  Check(P.kind(Emitter, (const BYTE *)line.c_str(), nullptr) == 3, "and they are no dialogue"); Recalled = 0; Rest(24); Check(Said("ToMe_ENGINE_LOG engine=reallive ev=close") && Shown().empty(), "back at the page, it is the reader's again");
  Logs.clear(); Open = 0; Rest(24); Check(Logs.size() == 1 && Said("ToMe_DIALOG engine=reallive visible=0"), "the window is put away"); Open = 1; Rest(24); Check(Said("ToMe_DIALOG engine=reallive visible=1"), "and comes back");
  // a character nobody can say
  NewPage(); Rest(24); Logs.clear(); char odd[] = "\x85\x81"; Check(Typing(0, 2, 0, odd, Typed), "a picture the game draws as a character stays the game's"); NewPage();
  // the game's own smoothed font
  Rest(24); Logs.clear(); Size = 16; Check(Type(line, true) == 0, "the smoothed font too"); Rest(); Check(Said("ToMe_DRAWRUN engine=reallive body=4 at=0 " ROW "64,360,24;88,360,24 text=夜。"), "said with its own size"); Size = 24;
  Check(P.configure(0) && Shown() == line, "the hide goes off: the game has to draw the page again, and finds its text"); Check(!P.configure(0), "once");
  NewPage(); P.configure(1); Logs.clear(); Check(Type(Sjis(L"【睦月】夜")) == 2, "names not asked for: the game draws them"); Rest(); Check(Said("ToMe_DRAWRUN engine=reallive body=5 at=0 " ROW "124,360,24 text=夜"), "the dialogue is hidden alone");
  printf("avg32 body: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}

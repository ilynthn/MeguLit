// SPDX-License-Identifier: GPL-3.0-or-later
// Luca System, 64-bit: the routines found by their shape in a program made up here (LucaBodySig.h), the characters and places of rows
// (LucaText.h), and the gates on stand-in routines (LucaBody.h). Exit code = failures.
#include "stub/BodyObserver.h"
#include "../LucaBody.h"
#include <functional>
using std::vector;
struct Program {
  vector<unsigned char> b = vector<unsigned char>(0x6000);
  void put(uint32_t at, std::initializer_list<int> v) { for (int x : v) b[at++] = (unsigned char)x; }
  void u32(uint32_t at, uint32_t v) { memcpy(&b[at], &v, 4); }
  void u16(uint32_t at, uint16_t v) { memcpy(&b[at], &v, 2); }
  void go(uint32_t at, int op, uint32_t to) { b[at] = (unsigned char)op; u32(at + 1, to - at - 5); }
  void height(uint32_t at) { put(at, {0x66, 0x0f, 0x6e, 0x05, 0, 0, 0, 0, 0x0f, 0x5b, 0xc0, 0x0f, 0x2f, 0xc6}); u32(at + 4, 0x3f04 - at - 8); }
  Program() {
    u32(0x3c, 0x80); u32(0x80, 0x4550); u16(0x84, 0x8664); u16(0x86, 2); u16(0x94, 0xf0);
    u32(0x80 + 24 + 112 + 24, 0x4000);
    const uint32_t s = 0x80 + 24 + 0xf0; u32(s + 8, 0x2000); u32(s + 12, 0x1000); u32(s + 36, 0x60000020); u32(s + 40 + 8, 0x2000); u32(s + 40 + 12, 0x3000);
    const uint32_t f[][2] = {{0x1080, 0x10a0}, {0x1100, 0x1200}, {0x1300, 0x1400}, {0x1500, 0x1600}, {0x1700, 0x1710}, {0x1800, 0x1880}}; int n = 0;
    for (auto &r : f) { u32(0x4000 + 12 * n, r[0]); u32(0x4004 + 12 * n, r[1]); u32(0x4008 + 12 * n++, 0x4800); } u32(0x80 + 24 + 112 + 28, 12 * n); b[0x4800] = 1;
    put(0x1000, {0x48, 0x63, 0xc2, 0x48, 0x6b, 0xc0, 0x1c, 0x48, 0x03, 0x81, 0xd0, 0, 0, 0, 0xc3});
    put(0x1100, {0x48, 0x83, 0xb9, 0xd0, 0, 0, 0, 0, 0x0f, 0x84, 0, 0, 0, 0, 0x66, 0x83, 0x79, 0x06, 0, 0x0f, 0x84, 0, 0, 0, 0});
    put(0x1130, {0x80, 0x7c, 0x08, 0x03, 0, 0x0f, 0xb7, 0x54, 0x08, 0x04}); // drawn only with an opacity
    put(0x1150, {0x41, 0xb8, 0xff, 0xff, 0xff, 0xff, 0x44, 0x0f, 0xbe, 0x4f, 0x25}); go(0x115b, 0xe8, 0x1080);
    height(0x1310); go(0x1340, 0xe8, 0x1100);
    go(0x1510, 0xe8, 0x1100); go(0x1530, 0xe8, 0x1700); go(0x1550, 0xe8, 0x1700); // the name, a second language, the message
    go(0x1704, 0xe9, 0x1300); go(0x1810, 0xe8, 0x1300);                            // the log draws texts and no row of its own
    put(0x1570, {0x44, 0x38, 0x25, 0, 0, 0, 0, 0x74, 0x13, 0x48, 0x8d, 0x0d, 0, 0, 0, 0, 0x48, 0x39, 0x0d, 0, 0, 0, 0, 0x0f, 0x94, 0xc0});
    u32(0x1573, 0x3f10 - 0x1577); u32(0x157c, 0x3f20 - 0x1580); u32(0x1583, 0x3f30 - 0x1587);
    const char mark[] = "$C(%d,%d,%d)"; for (size_t i = 0; i < sizeof mark; i++) b[0x3100 + 2 * i] = (unsigned char)mark[i];
  }
  const char *find(LucaBodySig::Found *f) { LucaBodySig::Image m{b.data(), (uint32_t)b.size()}; if (!m.open()) return "not opened"; if (!LucaBodySig::Marked(m)) return "another engine"; return LucaBodySig::Find(m, f); }
};
static void Shapes() {
  LucaBodySig::Found f; Program ok; const char *why = ok.find(&f); if (why) printf("%s\n", why);
  Check(!why && f.row == 0x1100 && f.glyphs == 0xd0 && f.font == 0x1080, "the row, its glyphs and the font are found by shape");
  Check(!why && f.text == 0x1700 && f.said == 0x1555 && f.height == 0x3f04, "the message is the last text the window with a name draws");
  Check(!why && f.nested == 0x3f10 && f.scene == 0x3f20 && f.front == 0x3f30, "the scene, and what stands in front of it");
  auto refused = [](const char *want, std::function<void(Program &)> change) { Program p; change(p); LucaBodySig::Found x; const char *w = p.find(&x); return w && !strcmp(w, want); };
  Check(refused("another engine", [](Program &p) { p.b[0x3100] = 'X'; }), "a program without the colour command is another engine");
  Check(refused("no glyph list", [](Program &p) { p.put(0x1020, {0x48, 0x63, 0xc2, 0x48, 0x6b, 0xc0, 0x1c, 0x48, 0x03, 0x81, 0xd0, 0, 0, 0, 0xc3}); }), "two glyph lists: left alone");
  Check(refused("no opacity", [](Program &p) { p.b[0x1133] = 7; }), "another glyph layout: left alone");
  Check(refused("no message window", [](Program &p) { p.go(0x1820, 0xe8, 0x1100); }), "two windows with a name: left alone");
  Check(refused("no picture size", [](Program &p) { p.b[0x1310] = 0x90; }), "no picture size: left alone");
  Check(refused("no scene", [](Program &p) { p.b[0x1577] = 0x90; }), "no telling whether a menu is open: left alone");
  Program x86; x86.u16(0x84, 0x14c); Check(!strcmp(x86.find(&f), "not opened"), "a 32-bit program is not read");
}
// a row in the engine's layout
struct Line {
  unsigned char row[0x100] = {}; vector<unsigned char> g;
  template <class T> void set(size_t at, T v) { memcpy(row + at, &v, sizeof v); }
  Line(short x, int y, short height = 60) { set<short>(0xe, x); set<int>(0x14, y); set<short>(8, height); }
  Line &add(wchar_t c, short x, short w, int size = 40, int alpha = 255, bool reading = false, unsigned rgb = 0xffffff) {
    g.resize(g.size() + 0x1c); unsigned char *p = &g[g.size() - 0x1c]; const unsigned color = rgb | (unsigned)alpha << 24;
    memcpy(p, &color, 4); memcpy(p + 4, &c, 2); memcpy(p + 6, &x, 2); memcpy(p + 12, &w, 2); p[0x16] = (unsigned char)size; p[0x19] = reading; set<short>(4, (short)(g.size() / 0x1c)); return *this;
  }
};
static vector<LucaText::Ink> Read(Line &l, bool *typing) { vector<LucaText::Ink> ink; *typing = false; LucaText::Row(l.row, l.g.data(), 0, [](const unsigned char *, wchar_t) { return LucaText::Cell{48, 40, 0}; }, &ink, typing); return ink; }
static void Rows() {
  bool typing; Line a(100, 500); a.add(0x4eca, 0, 40).add(0x65e5, 40, 40).add(0x3002, 80, 40, 40, 0);
  auto ink = Read(a, &typing);
  Check(ink.size() == 2 && typing, "a letter without opacity is not typed yet");
  Check(ink.size() == 2 && ink[1].x == 140 && ink[1].y == 500 + 60 - 48 + 4 && ink[1].w == 40 && ink[1].size == 40, "the letter stands on the row's lower edge, in the middle of its cell");
  Line space(0, 0); space.add(0x3042, 0, 40).add(0x3000, 40, 40, 40, 0); Read(space, &typing); Check(!typing, "a space without opacity holds nothing up");
  const unsigned palette[] = {0, 0x112233}; Line c(0, 0); c.add(0x3042, 0, 40); c.g[0x17] = 1; c.set<const void *>(0x50, palette); ink = Read(c, &typing);
  Check(ink.size() == 1 && ink[0].rgb == 0x112233, "a palette entry is the letter's colour");
  Line empty(0, 0); vector<LucaText::Ink> none; Check(!LucaText::Row(empty.row, nullptr, 0, [](const unsigned char *, wchar_t) { return LucaText::Cell{}; }, &none, &typing), "an empty row is nothing");
  // 昼田 with ひるだ over it, after one letter
  Line r(100, 500); r.set<unsigned char>(0x1d, 1); r.set<unsigned char>(0x24, 14); r.add(0x3001, 0, 40).add(0x3072, 50, 20, 14, 255, true).add(0x308b, 70, 20, 14, 255, true).add(0x3060, 90, 20, 14, 255, true).add(0x663c, 40, 40).add(0x7530, 80, 40).add(0x304b, 120, 40);
  BodyPage::Frame f; LucaText::Place(Read(r, &typing), &f);
  Check(f.glyphs.size() == 4 && f.readings.size() == 1 && f.readings[0].at == 1 && f.readings[0].n == 2 && f.readings[0].text == LucaText::Utf8(0x3072) + LucaText::Utf8(0x308b) + LucaText::Utf8(0x3060), "a reading is told with the characters it is centred over");
  Line p(0, 0); p.add(0x3042, 0, 40); p.g[0x12] = 2; Check(LucaText::Odd(Read(p, &typing)), "a picture between the letters: the page stays the game's");
  Line e(0, 0); e.add(0xe001, 0, 40); Check(LucaText::Odd(Read(e, &typing)), "a letter of the game's own: the page stays the game's");
}
// the gates, on stand-ins: one call site for the message, as in the window's routine
static int Drew = 0; static Line *Shown = nullptr; static int Screen[2] = {1920, 1080}; static unsigned char Scene = 1, *Front = &Scene, Font[0x60000];
static void *FakeRow(const unsigned char *, int, int, void *) { Drew++; return nullptr; }
static void *FakeText(void *, int, int, void *) { return LucaBody::RowGate(Shown->row, 255, 1, nullptr); }
static const unsigned char *FakeFont(int, int, int, int) { return Font; }
static __declspec(noinline) void *Where(void *, int, int, void *) { return _ReturnAddress(); }
static __declspec(noinline) void *Message(LucaBody::DrawText volatile draw) { void *r = draw(nullptr, 255, 1, nullptr); Sleep(0); return r; }
static int Frame() { Drew = 0; Message(LucaBody::TextGate); return Drew; }
static void Gates() {
  Line l(100, 500); l.add(0x4eca, 0, 40).add(0x65e5, 40, 40); unsigned char *glyphs = l.g.data(); l.set(0xd0, glyphs); Shown = &l;
  const int cell[2] = {48, 40}; memcpy(Font + 4, cell, 8);
  LucaBody::Base = (unsigned char *)GetModuleHandleW(nullptr); auto rva = [](const void *p) { return (uint32_t)((unsigned char *)p - LucaBody::Base); };
  LucaBody::At.glyphs = 0xd0; LucaBody::At.font = rva((void *)FakeFont); LucaBody::At.height = rva(&Screen[1]); LucaBody::At.said = rva(Message(Where));
  LucaBody::At.nested = LucaBody::At.scene = rva(&Scene); LucaBody::At.front = rva(&Front);
  LucaBody::RowAs = FakeRow; LucaBody::TextAs = FakeText;
  Check(Frame() == 1, "nobody asked: the game draws its line");
  LucaBody::Hide = 1; Check(Frame() == 0, "asked: from the first frame the line is not drawn"); Sleep(120); Frame();
  Check(Logged("engine=luca body=", "canvas=1920,1080") && Logged("pen=100,516,40;140,516,40"), "and its characters are told with their places");
  LucaBody::RowGate(l.row, 255, 1, nullptr); Check(Drew == 1, "a row outside the message (a name, the log) is drawn");
  Drew = 0; LucaBody::TextGate(nullptr, 255, 1, nullptr); Check(Drew == 1, "a text of another caller is drawn");
  Logs.clear(); Front = Font; Check(Frame() == 1 && Logged("engine=luca cleared="), "a menu over the window: the line under it is the game's, and the reader's goes");
  Front = &Scene; Check(Frame() == 0, "the menu closed: hidden again"); Sleep(120); Frame(); Check(Logged("engine=luca body="), "and told again");
  LucaBody::Hide = 0; Check(Frame() == 1, "hide off: the next frame has the line");
  LucaBody::Hide = 1; Check(Frame() == 0, "hide on again"); host_connected = false; Check(Frame() == 1, "MeguLit gone: the next frame has the line"); host_connected = true;
  Check(BodyAway::InstallPump(LucaBody::Turn), "the main loop is followed");
  auto pump = [] { MSG m; PeekMessageW(&m, nullptr, 0, 0, PM_NOREMOVE); };
  pump(); Frame(); Logs.clear(); Sleep(300); LucaBody::Tick(GetTickCount()); pump(); Frame(); Check(!Logged("cleared="), "the game stands still for a moment, its main loop too: the line stays");
  for (int i = 0; i < 16; i++) { pump(); Sleep(20); } LucaBody::Tick(GetTickCount()); Check(Logged("cleared="), "the main loop goes on without the message: the line goes");
  Frame(); l.g[0x12] = 2; Frame(); Check(Frame() == 1, "a page with a picture in it is the game's");
}
int main() { MH_Initialize(); Shapes(); Rows(); Gates(); return Result(); }

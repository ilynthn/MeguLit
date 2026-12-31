// SPDX-License-Identifier: GPL-3.0-or-later
// HuneX GGE, 64-bit: the routines found by their shape in a program made up here (HunexBodySig.h), the characters, readings and places of a
// message (HunexText.h), and the gates on stand-in routines (HunexBody.h). Exit code = failures.
#include "stub/BodyObserver.h"
#include "../HunexBody.h"
#include <functional>
#include <map>
using std::vector; using std::wstring;
struct Program {
  vector<unsigned char> b = vector<unsigned char>(0x6000);
  void put(uint32_t at, std::initializer_list<int> v) { for (int x : v) b[at++] = (unsigned char)x; }
  void u32(uint32_t at, uint32_t v) { memcpy(&b[at], &v, 4); }
  void u16(uint32_t at, uint16_t v) { memcpy(&b[at], &v, 2); }
  void call(uint32_t at, uint32_t to) { b[at] = 0xe8; u32(at + 1, to - at - 5); }
  Program() {
    u32(0x3c, 0x80); u32(0x80, 0x4550); u16(0x84, 0x8664); u16(0x86, 2); u16(0x94, 0xf0); u32(0x80 + 24 + 112 + 24, 0x4000);
    const uint32_t s = 0x80 + 24 + 0xf0; u32(s + 8, 0x2000); u32(s + 12, 0x1000); u32(s + 36, 0x60000020); u32(s + 40 + 8, 0x2000); u32(s + 40 + 12, 0x3000);
    const uint32_t f[][2] = {{0x1100, 0x1300}, {0x1400, 0x1480}, {0x1500, 0x1580}, {0x1600, 0x1800}, {0x1900, 0x1a00}, {0x1b00, 0x1c00}, {0x1d00, 0x1e00}, {0x1f00, 0x1f80}}; int n = 0;
    for (auto &r : f) { u32(0x4000 + 12 * n, r[0]); u32(0x4004 + 12 * n, r[1]); u32(0x4008 + 12 * n++, 0x4800); } u32(0x80 + 24 + 112 + 28, 12 * n); b[0x4800] = 1;
    // build
    put(0x1110, {0x48, 0x8d, 0xac, 0x24, 0, 0, 0, 0, 0xb8, 0, 0, 0, 0}); u32(0x1114, (uint32_t)-0x200); u32(0x1119, 0x300); call(0x111d, 0x1f00); put(0x1122, {0x48, 0x2b, 0xe0});
    put(0x1140, {0x45, 0x8b, 0x87, 0x0c, 0, 0, 0, 0x48, 0x8b, 0x0d, 0, 0, 0, 0, 0x4c, 0x8b, 0x0d, 0, 0, 0, 0, 0x49, 0x6b, 0xd0, 0x58}); u32(0x1151, 0x3f00 - 0x1155);
    put(0x1200, {0x49, 0x8d, 0x8f, 0x40, 1, 0, 0}); call(0x1207, 0x1400); put(0x1210, {0x49, 0x8d, 0x8f, 0x40, 1, 0, 0}); call(0x1217, 0x1f00);
    put(0x1230, {0x48, 0x8b, 0x45, 0x90, 0x0f, 0xb7, 0x08, 0x66, 0x41, 0x89, 0x8f});
    // the page of a message
    put(0x1500, {0x57, 0x48, 0x83, 0xec, 0x20, 0x48, 0x8b, 0x41, 0x20, 0x33, 0xff, 0x48, 0x8b, 0x51, 0x68, 0x4c, 0x8b, 0x80, 0x50, 1, 0, 0});
    // the message's layout
    call(0x1610, 0x1500); put(0x1620, {0x48, 0x8b, 0x9b, 0x98, 2, 0, 0, 0x48, 0x8b, 0x4f, 0x20});
    put(0x1640, {0x8b, 0x47, 0x74, 0x83, 0xf8, 0x10, 0x73, 0x10, 0x48, 0x8d, 0x0c, 0xc0, 0x48, 0x8b, 0x83, 0xc0, 0, 0, 0, 0x48, 0x8b, 0x14, 0xc8});
    put(0x1670, {0x48, 0x8d, 0x8f, 0xa8, 1, 0, 0}); call(0x1680, 0x1100);
    // the typing
    call(0x1910, 0x1500); put(0x1920, {0x48, 0x8b, 0x86, 0x98, 5, 0, 0, 0x0f, 0x57, 0xc0, 0xf2, 0x48, 0x0f, 0x2a, 0xc0}); put(0x1940, {0x66, 0x0f, 0x2f, 0x43, 0x10});
    // the sprites drawn, and the frame
    put(0x1b10, {0x41, 0x8b, 0x44, 0x24, 0x3c, 0x85, 0xc0, 0x0f, 0x84, 0, 0, 0, 0, 0x49, 0x8b, 0x04, 0x24, 0x48, 0x8b, 0x50, 0x40}); put(0x1b30, {0x41, 0x8b, 0x44, 0x24, 0x40, 0x85, 0xc0, 0x0f, 0x85});
    put(0x1d10, {0x49, 0x8b, 0xbf, 0x70, 1, 0, 0, 0x41, 0xbd, 1, 0, 0, 0, 0x48, 0x8b, 0x1f, 0x48, 0x3b, 0xdf}); call(0x1d40, 0x1b00);
    call(0x1f10, 0x1100); // a menu lays out texts and has no page
    const char mark[] = "HGGE - Main window"; for (size_t i = 0; i < sizeof mark; i++) b[0x3100 + 2 * i] = (unsigned char)mark[i];
  }
  const char *find(HunexBodySig::Found *f) { HunexBodySig::Image m{b.data(), (uint32_t)b.size()}; if (!m.open()) return "not opened"; if (!HunexBodySig::Marked(m)) return "another engine"; return HunexBodySig::Find(m, f); }
};
static void Shapes() {
  HunexBodySig::Found f; Program ok; const char *why = ok.find(&f); if (why) printf("%s\n", why);
  Check(!why && f.build == 0x1100 && f.submit == 0x1400 && f.layout == 0x1600 && f.type == 0x1900 && f.render == 0x1d00 && f.pageOf == 0x1500, "the routines are found by shape");
  Check(!why && f.list == 0x140 && f.styleOf == 0xc && f.styles == 0x3f00 && f.letter == 0x90 && f.text == 0x1a8, "the text, its characters and its style");
  Check(!why && f.elapsed == 0x598 && f.layer == 0x74 && f.layers == 0xc0 && f.origin == 0x298 && f.sprites == 0x170 && f.shown == 0x3c && f.covered == 0x40, "the message, its page and the sprites");
  auto refused = [](const char *want, std::function<void(Program &)> change) { Program p; change(p); HunexBodySig::Found x; const char *w = p.find(&x); if (!w || strcmp(w, want)) printf("  %s\n", w ? w : "found"); return w && !strcmp(w, want); };
  Check(refused("another engine", [](Program &p) { p.b[0x3100] = 'X'; }), "a program without the window class is another engine");
  Check(refused("no characters", [](Program &p) { p.b[0x1213] = 0x44; }), "another list of characters: left alone");
  Check(refused("no message", [](Program &p) { p.call(0x1f20, 0x1500); }), "two messages with a page: left alone");
  Check(refused("no typing", [](Program &p) { p.b[0x1944] = 0x18; }), "another time of a character: left alone");
  Check(refused("no frame of sprites", [](Program &p) { p.call(0x1f20, 0x1b00); }), "the sprites are drawn from two places: left alone");
  Check(refused("no list of sprites", [](Program &p) { p.b[0x1d18] = 2; }), "no telling what lies over the page: left alone");
  Program x86; x86.u16(0x84, 0x14c); Check(!strcmp(x86.find(&f), "not opened"), "a 32-bit program is not read");
}
static HunexText::Letter L(wchar_t c, double from, long x, long y = 10, const wchar_t *group = L"", wchar_t low = 0) { return {c, low, from, x, y, 50, 56, group}; }
static void Rules() {
  const HunexText::Page page{251, 136, 56, 1920, 1080};
  // 触れる, with ふ over the first
  const vector<HunexText::Letter> l{L(0x89e6, 0, 24, 10, L"\x89e6"), L(0x308c, 40, 74), L(0x308b, 80, 123)}; const wstring line = L"<r\x3075>\x89e6</r>\x308c\x308b";
  BodyPage::Frame f; HunexText::Place(l, line, page, 45, false, &f);
  Check(f.glyphs.size() == 2 && f.glyphs[0].at.x == 275 && f.glyphs[0].at.y == 146 && f.glyphs[0].at.w == 50 && f.glyphs[0].size == 56, "characters whose time has come, on the game's picture");
  Check(f.readings.size() == 1 && f.readings[0].at == 0 && f.readings[0].n == 1 && f.readings[0].text == LucaText::Utf8(0x3075), "a reading is told with the characters the script sets it over");
  f = BodyPage::Frame(); HunexText::Place(l, line, page, 0, true, &f); Check(f.glyphs.size() == 3, "all of them once the game says so");
  const vector<HunexText::Letter> two{L(0x4e2d, 0, 24, 10, L"\x4e2d\x8179"), L(0x8179, 40, 74)}; f = BodyPage::Frame(); HunexText::Place(two, L"<r\x3061>\x4e2d\x8179</r>", page, 10, false, &f);
  Check(f.glyphs.size() == 1 && f.readings.empty(), "a reading waits until every character under it stands");
  f = BodyPage::Frame(); HunexText::Place(two, L"<r\x3061>\x6c34</r>", page, 0, true, &f); Check(f.glyphs.size() == 2 && f.readings.empty(), "a reading over other characters than the script says is not told");
  f = BodyPage::Frame(); HunexText::Place({L(0xd842, 0, 0, 0, L"", 0xdfb7)}, L"", page, 0, true, &f); Check(f.glyphs.size() == 1 && f.glyphs[0].at.text == "\xf0\xa0\xae\xb7", "a character outside the first plane is one character");
  Check(HunexText::Odd({L(0xe001, 0, 0)}) && !HunexText::Odd(l), "a letter of the game's own: the page stays the game's");
  unsigned char s[0x200]; memset(s, 0xff, sizeof s); HunexText::Box b; const float at[8] = {251, 136, 1786, 136, 251, 1108, 1786, 1108};
  Check(!HunexText::Corners(s, 1535, 972, &b), "no place in bytes that are none");
  memcpy(s + 0x148, at, 32); Check(HunexText::Corners(s, 1535, 972, &b) == 0x148 && b.x == 251 && b.y == 136 && b.right == 1786, "the place of a sprite is told by its shape");
  memcpy(s + 0x80, at, 32); Check(!HunexText::Corners(s, 1535, 972, &b), "two of them: not to be told");
  Check(HunexText::Over({0, 0, 1920, 1080}, {251, 136, 1786, 1080}) && !HunexText::Over({1220, 0, 1920, 1080}, {251, 136, 1786, 1080}), "a sprite as large as the page lies over it");
}
// the gates, on stand-ins in the engine's layout
struct Sprite {
  unsigned char b[0x300] = {}, layers[72 * 16] = {};
  template <class T> void set(size_t at, T v) { memcpy(b + at, &v, sizeof v); }
  Sprite(float x, float y, float r, float d, int shown = 1) { const float c[8] = {x, y, r, y, x, d, r, d}; memcpy(b + 0x148, c, 32); set<int>(0x3c, shown); set<void *>(0xc0, layers); layer(0x14, (int)(r - x)); layer(0x18, (int)(d - y)); }
  void layer(size_t at, int v) { memcpy(layers + at, &v, 4); }
  int covered() const { int v; memcpy(&v, b + 0x40, 4); return v; }
};
struct Picture { virtual void a() {} virtual void b() {} virtual void size(int *p) { p[1] = 50; p[2] = 56; } };
static Sprite PageOne(251, 136, 1786, 1108), Menu(0, 0, 1920, 1080), Mark(34, 961, 124, 1051);
static std::map<uint64_t, unsigned char *> Sprites{{1, Mark.b}, {5, PageOne.b}, {7, Mark.b}};
static unsigned char Stage[0x200], Message[0x600], Styles[0x58]; static void *StyleList[2] = {Styles, Styles + 0x58};
static void *PageOf(void *) { return PageOne.b; }
static int Covered = -1; static uintptr_t Typing = 1; static vector<HunexText::Letter> Coming;
static void *FakeRender(void *, void *, void *, void *) { Covered = PageOne.covered(); return nullptr; }
static void *FakeType(void *, void *, void *, void *) { return (void *)Typing; }
static void *FakeSubmit(void *, void *, void *, void *) { return nullptr; }
static __declspec(noinline) uintptr_t Stack() { return (uintptr_t)_AddressOfReturnAddress() + 8; }
static __declspec(noinline) void *FakeLayout(void *message, void *, void *, void *) { // one frame for all: where the character lies does not change
  const wchar_t *volatile at = nullptr; wchar_t c[3] = {}; HunexBody::At.letter = (int)((uintptr_t)&at - Stack());
  void *(*volatile submit)(void *, void *, void *, void *) = HunexBody::SubmitGate; // called, not taken in: it looks into this frame
  for (const HunexText::Letter &l : Coming) {
    alignas(8) unsigned char item[0x200] = {}; memcpy(item, &l.from, 8); const int xy[2] = {(int)l.x, (int)l.y}; memcpy(item + 0x10, xy, 8); new (item + 0x20) Picture; new (item + 0x160) wstring(l.group);
    c[0] = l.ch; at = c; submit((unsigned char *)message + 0x1a8 + 0x140, item, nullptr, nullptr); ((wstring *)(item + 0x160))->~wstring();
  }
  PageOne.set<uint64_t>(0x298, 1); return nullptr; // where the next message begins
}
static int Frame() { Covered = -1; HunexBody::RenderGate(Stage, nullptr, nullptr, nullptr); return Covered; }
static void Type(uint64_t ms, bool all) { memcpy(Message + 0x598, &ms, 8); Typing = !all; HunexBody::TypeGate(Message, nullptr, nullptr, nullptr); HunexBody::Tick(GetTickCount()); }
static void Lay(const wchar_t *text, vector<HunexText::Letter> l) { PageOne.set<uint64_t>(0x298, 0); HunexBody::RenderGate(Stage, nullptr, nullptr, nullptr); Coming = std::move(l); HunexBody::LayoutGate(Message, (void *)text, nullptr, nullptr); }
static void Gates() {
  using namespace HunexBody; Base = (unsigned char *)GetModuleHandleW(nullptr); auto rva = [](const void *p) { return (uint32_t)((unsigned char *)p - Base); };
  At.pageOf = rva((void *)PageOf); At.styles = rva(StyleList); At.styleOf = 0xc; At.list = 0x140; At.text = 0x1a8; At.elapsed = 0x598; At.layer = 0x74; At.layers = 0xc0; At.origin = 0x298; At.sprites = 0x170; At.shown = 0x3c; At.covered = 0x40;
  SubmitAs = FakeSubmit; LayoutAs = FakeLayout; TypeAs = FakeType; RenderAs = FakeRender;
  const int size = 56, canvas[2] = {1920, 1080}; memcpy(Styles + 0x20, &size, 4); memcpy(Stage + 0x50, canvas, 8); memcpy(Stage + 0x170, &Sprites, 8);
  void *scene = Stage; memcpy(Message + 0x20, &scene, 8); const uint64_t number = 1; memcpy(Message + 0x68, &number, 8);
  const vector<HunexText::Letter> line{L(0x4eca, 0, 24), L(0x65e5, 40, 74, 10, L"\x65e5")};
  Lay(L"\x4eca<r\x3073>\x65e5</r>", line); Type(0, false); Check(Frame() == 0, "nobody asked: the game draws its page");
  Hide = 1; Check(Frame() == 1 && PageOne.covered() == 0, "asked: the page is left out of the frame, and is itself again after it");
  Type(40, true); Check(Logged("engine=hunex body=", "canvas=1920,1080 size=56") && Logged("pen=275,146,50;325,146,50"), "the characters are told with their places");
  Check(Logged("engine=hunex ruby=", ("at=1 n=1 text=" + LucaText::Utf8(0x3073)).c_str()), "and the reading of the game");
  Logs.clear(); Sprites[6] = Menu.b; Check(Frame() == 0 && Logged("engine=hunex cleared="), "a menu over the page: the page under it is the game's, and the reader's goes");
  Logs.clear(); Type(60, true); Check(!Logged("engine=hunex body="), "the game goes on typing under the menu: nothing comes back over it");
  Sprites.erase(6); const int left = Frame(); HunexBody::Tick(GetTickCount()); Check(left == 1 && Logged("engine=hunex body="), "the menu closed: hidden and told again");
  Hide = 0; Check(Frame() == 0, "hide off: the next frame has the page"); Hide = 1; host_connected = false; Check(Frame() == 0, "MeguLit gone: the next frame has the page"); host_connected = true; Frame();
  auto next = [](const wchar_t *text, vector<HunexText::Letter> l) { Logs.clear(); Coming = std::move(l); LayoutGate(Message, (void *)text, nullptr, nullptr); Type(0, true); };
  next(L"\x4eca", {L(0x4eca, 0, 24, 90)}); Check(Logged("pen=275,226,50") && !Logged("cleared="), "the next message, in the memory of the first, goes on under it: the first stays on the page");
  next(L"\x4eca", {L(0x4eca, 0, 24, 170)}); Check(Logged("pen=275,306,50") && !Logged("cleared=") && Lines.size() == 3, "the same words once more are a message of their own");
  next(L"\x4eca", {L(0x4eca, 0, 30, 172)}); Check(Lines.size() == 3, "the last one laid out again in another font takes its own place");
  Logs.clear(); PageOne.set<uint64_t>(0x298, 0); Frame(); Check(Logged("cleared="), "the game wiped its page: the reader's goes");
  Lay(L"\x4eca\x65e5\x65e5", {L(0x4eca, 0, 24), L(0x65e5, 40, 74, 10), L(0x65e5, 5000, 124)}); Logs.clear(); Type(0, false); Frame(); Sleep(650); HunexBody::Tick(GetTickCount());
  Check(!Logged("engine=hunex body="), "a frame that takes long is no wait: the message is not cut in two"); Type(50, false); Check(!Logged("engine=hunex body=") && Logged("engine=hunex typing="), "it goes on");
  for (int i = 0; i < 10; i++) { Frame(); Type(60, false); } Sleep(650); HunexBody::Tick(GetTickCount()); Check(Logged("engine=hunex body="), "a wait inside a message: what stands is told");
  Lay(L"\xe001", {L(0xe001, 0, 24)}); Type(0, true); Check(Frame() == 0, "a page with a letter of the game's own is the game's");
  Lay(L"\x4eca", {L(0x4eca, 0, 24)}); Type(0, true); Check(Frame() == 1, "the page after it is not");
  PageOne.set<int>(0x3c, 0); Frame(); Logs.clear(); for (int i = 0; i < 16; i++) { Frame(); Sleep(20); } HunexBody::Tick(GetTickCount()); Check(Logged("cleared="), "the page is no longer shown: the reader's goes");
}
int main() { MH_Initialize(); Shapes(); Rules(); Gates(); return Result(); }

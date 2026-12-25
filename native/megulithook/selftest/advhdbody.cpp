// SPDX-License-Identifier: GPL-3.0-or-later
/* AdvHD, a game nobody calibrated (AdvhdBodySig.h, AdvhdBody.h), 32-bit, no game:
   1. the class, the fields and the callers of the line writer in the fixture's sparse copy of a program; one byte changed in any part
      that decides, and nothing is found (no hook);
   2. a text layer built at those fields: what is left undrawn, what is said and where, pages, the name, what stays the game's.
   Exit code = failures. */
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
static bool host_connected = true;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#define ADVHD_BODY_NO_HOOK
#include "../AdvhdBody.h"
#include "advhdbody-snippets.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *what) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", what); for (auto &l : Logs) printf("  %s\n", l.c_str()); } }
static bool Said(const char *line) { for (auto &l : Logs) if (l == line) return true; return false; }
// the same record from a program that says its outline too
static bool SaidIn(bool edged, std::string line) { const size_t at = line.find("color=ffffffff "); if (edged && at != std::string::npos) line.insert(at + 14, " edge=ffffff"); return Said(line.c_str()); }
static int Digit(char c) { return c <= '9' ? c - '0' : c - 'a' + 10; }

struct Copy {
  std::vector<unsigned char> mem; AdvhdBodySig::Image m;
  explicit Copy(const AdvhdBodyGame &g) : mem(g.size) {
    for (int i = 0; i < g.n; i++) for (size_t k = 0; g.w[i].hex[2 * k]; k++) mem[g.w[i].va - g.va + k] = (unsigned char)(Digit(g.w[i].hex[2 * k]) * 16 + Digit(g.w[i].hex[2 * k + 1]));
    m = {mem.data(), g.va, g.size, g.text, g.textSize};
  }
};

// one text layer and its lines, laid out by hand: 24 px characters, 26 px a step, rows 40 px apart, 2 px of room for the outline; the
// later builds draw it 1.5 times as large
static float Larger = 1.5f;
static bool Dark = false; // the characters' own colour, inside the white outline of the later builds
struct Vec { DWORD a, b; };
struct Scene {
  AdvhdBody::Offsets o; std::vector<std::vector<unsigned char>> keep; std::vector<unsigned char> layer; std::vector<DWORD> lines;
  explicit Scene(const AdvhdBody::Offsets &at) : o(at), layer(0x400) {
    put(4, 1); real(8, 100); real(0xc, 500); real(0x20, 1); real(0x24, 1);
    for (unsigned m : {(unsigned)o.view(), o.projection}) for (int i = 0; i < 4; i++) real(m + 20 * i, 1);
    sync();
  }
  uintptr_t at() { return (uintptr_t)layer.data(); }
  void put(unsigned at, DWORD v) { memcpy(&layer[at], &v, 4); }
  void real(unsigned at, float v) { memcpy(&layer[at], &v, 4); }
  void sync() { put(o.lines, (DWORD)(uintptr_t)lines.data()); put(o.linesEnd, (DWORD)(uintptr_t)(lines.data() + lines.size())); }
  unsigned char *room(size_t n) { keep.push_back(std::vector<unsigned char>(n + 16)); return keep.back().data(); }
  void string(unsigned char *s, const std::wstring &t) { const DWORD n = (DWORD)t.size(), cap = n < 8 ? 7 : n; s += o.chars(); if (cap < 8) memcpy(s, t.c_str(), 2 * n + 2); else { unsigned char *b = room(2 * n + 2); memcpy(b, t.c_str(), 2 * n + 2); memcpy(s, &b, 4); } memcpy(s + 0x10, &n, 4); memcpy(s + 0x14, &cap, 4); }
  void line(const std::wstring &t, float y, const wchar_t *reading = nullptr, int first = 0, int count = 0) {
    unsigned char *l = room(0x400); string(l, t); const int n = (int)t.size(), pad = 2, step = 24; memcpy(l + o.pad, &pad, 4);
    const float ink[4] = {1, 1, 1, 1}; memcpy(l + o.ink, ink, 16);
    unsigned char *c = room(28 * n), *b = room(16 * n);
    for (int i = 0; i < n; i++) { memcpy(c + 28 * i + 0x10, &step, 4); const float box[4] = {26.f * i - pad, y - pad, 26, 40}; memcpy(b + 16 * i, box, 16); }
    if (o.late()) later(l, c, b, n, y, reading != nullptr);
    vec(l + o.cells, c, 28 * n); vec(l + o.boxes, b, 16 * n);
    if (reading) { unsigned char *r = room(0x40); memcpy(r, &first, 4); memcpy(r + 4, &count, 4); string(r + 8, reading); unsigned char *p = room(4); memcpy(p, &r, 4); vec(l + o.readings(), p, 4); }
    lines.push_back((DWORD)(uintptr_t)l); sync();
  }
  // one row in the drawn size: the ink's box says nothing of the row, the row's own numbers do; the gap over a row with readings is 10
  void later(unsigned char *l, unsigned char *c, unsigned char *b, int n, float y, bool ruby) {
    const int one = 1, gap = 6, high = 20, below = 8, tall = 40; const float times = .5f, all = 1, top = (y + 24 * .88f) * Larger - (ruby ? 10 : 6) - tall + below;
    memcpy(l + AdvhdBody::LineRows, &one, 4); memcpy(l + o.gap, &gap, 4); memcpy(l + o.rubyHigh, &high, 4); memcpy(l + o.rubyTimes, &times, 4); memcpy(l + o.rowTimes, &all, 4); memcpy(l + o.top, &top, 4);
    unsigned char *h = room(8), *d = room(8); memcpy(h, &tall, 4); memcpy(d, &below, 4); vec(l + o.rowHigh, h, 4); vec(l + o.below, d, 4);
    const float brown[4] = {.2f, .1f, 0, 1}, white[4] = {1, 1, 1, 1}; memcpy(l + o.edge, white, 16); if (Dark) memcpy(l + o.ink, brown, 16);
    const short size = 18; for (int i = 0; i < n; i++) { memcpy(c + 28 * i + 8, &size, 2); const float box[4] = {26 * i * Larger - 3, y * Larger + 7, 26 * Larger, 11}; memcpy(b + 16 * i, box, 16); }
    unsigned char *list = room(8); memcpy(list, &list, 4); memcpy(list + 4, &list, 4); memcpy(l + o.fade, &list, 4);
  }
  void retext(int i, const std::wstring &t, float y) { const DWORD was = lines[i]; line(t, y); lines[i] = lines.back(); lines.pop_back(); sync(); (void)was; }
  static void vec(unsigned char *at, unsigned char *data, int bytes) { const Vec v = {(DWORD)(uintptr_t)data, (DWORD)(uintptr_t)data + bytes}; memcpy(at, &v, 8); }
  void points(int i, short size) { const DWORD l = lines[i], c = *(DWORD *)(uintptr_t)(l + o.cells), e = *(DWORD *)(uintptr_t)(l + o.cellsEnd); for (DWORD at = c; at < e; at += 28) *(short *)(uintptr_t)(at + 8) = size; }
  int typing(int i) { return *(int *)(uintptr_t)(lines[i] + o.typing); }
  void empty() { lines.clear(); sync(); }
};
using namespace AdvhdBodySig;
static AdvhdBody::Page *P;
static DWORD Now = 1000;
// other layers go on being drawn, ours is not
static void Away(int frames = 13, DWORD each = 16) { for (int i = 0; i < frames; i++) { Now += each; P->alive(Now); } }
// what the draw detour does -> the layer was ours to leave undrawn
static bool Frame(Scene &s) {
  std::vector<AdvhdBody::Saved> was; const int role = P->wanted(s.at()); bool blank = true;
  if (!role || !P->hide(s.at(), &was)) return false;
  const float size = s.o.late() ? Larger : 1; std::vector<DWORD> lists;
  for (const auto &l : was) lists.push_back(l.fade);
  for (size_t i = 0; i < s.lines.size(); i++) { blank = blank && s.typing((int)i) == 1 && *(int *)(uintptr_t)(s.lines[i] + s.o.shown) == 0; if (s.o.late()) { const DWORD list = *(DWORD *)(uintptr_t)(s.lines[i] + s.o.fade); blank = blank && list != lists[i] && *(DWORD *)(uintptr_t)list == list; } }
  P->restore(was); for (size_t i = 0; s.o.late() && i < s.lines.size(); i++) blank = blank && *(DWORD *)(uintptr_t)(s.lines[i] + s.o.fade) == lists[i];
  P->drawn(s.at(), role, (int)(1280 * size), (int)(720 * size), Now); return blank;
}

static void Run(AdvhdBody::Offsets o);
int main() {
  bool late = false, first = false;
  for (const AdvhdBodyGame &g : AdvhdBodyGames) {
    Copy c(g); const Result r = FindAll(c.m);
    Check(r.ok && r.vtable == g.vtable && r.draw == g.draw && r.base == g.base && r.add == g.add && (int)r.sites.size() == g.ns, g.name);
    bool same = r.ok; for (int i = 0; same && i < (int)(sizeof g.f / 4); i++) same = r.f.get(AdvhdFields[i]) == g.f[i];
    for (int i = 0; same && i < g.ns; i++) same = r.sites[i].ret == g.sites[i][0] && r.sites[i].role == (int)g.sites[i][1];
    Check(same, "the fields and the callers are the reference tool's");
    AdvhdBody::Offsets o{}; static_assert(sizeof o == sizeof g.f, "the same fields"); memcpy(&o, g.f, sizeof o); (o.late() ? late : first) = true; Check(r.late == o.late(), "which generation it is");
    for (const char *part : r.late ? std::vector<const char *>{LateTyping, LateBlock, LateRuby, LateFade, LateFirst, LateWorld, LateAdd, LateKey} : std::vector<const char *>{Typing, Ruby, World, Camera, Add, Key}) {
      Fields f; unsigned at = 0; Copy broken(g); if (!Find(broken.m, part, &f, &at)) { Check(false, "a part stands once"); continue; }
      broken.mem[at - g.va + 1] ^= 1; Check(!FindAll(broken.m).ok, "a part changed: nothing is found");
    }
    { Copy broken(g); const char key[] = "getSelectTextKey"; int hit = 0; for (size_t i = 0; i + sizeof key <= broken.mem.size(); i++) if (!memcmp(&broken.mem[i], key, sizeof key)) { broken.mem[i] = 'G'; hit++; }
      const Result off = FindAll(broken.m); Check(hit == 1 && !off.ok && off.why == "no option layer key", "a build whose options cannot be told apart is left alone as a whole"); }
    Run(o);
  }
  Check(late && first, "both generations of the program");
  printf("advhd body: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}
static void Run(AdvhdBody::Offsets o) {
  if (o.late()) o.scale = (unsigned)(uintptr_t)&Larger;
  Logs.clear();
  AdvhdBody::Page p; P = &p; p.o = o; p.vtable = 0;
  Scene box(o), name(o), menu(o);
  p.writes(box.at(), Body); box.line(L"夜。", 0);
  Check(!Frame(box) && Logs.empty(), "the hide is off: the game draws");
  p.configure(3);
  Check(Frame(box) && Logs.size() == 1 && SaidIn(o.late(), "ToMe_DRAWRUN engine=advhd body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=100,500,26;126,500,26 text=夜。"), "the message goes undrawn and is said at the engine's places");
  Check(box.typing(0) == 0, "the typewriter's own state is put back");
  Logs.clear(); Frame(box); Check(Logs.empty(), "drawn again it is not said again");
  p.writes(box.at(), Body); box.line(L"宇宙の声", 40, L"そら", 0, 2); Frame(box);
  Check(Logs.size() == 2 && Said("ToMe_DRAWRUN engine=advhd ruby=2 at=0 n=2 text=そら") && SaidIn(o.late(), "ToMe_DRAWRUN engine=advhd body=2 at=0 canvas=1280,720 size=24 color=ffffffff pen=100,540,26;126,540,26;152,540,26;178,540,26 text=宇宙の声"), "the next line of the page is the next message, with its reading");
  // the name and what is neither
  Logs.clear(); p.writes(name.at(), Name); name.line(L"沙希", -60); Check(Frame(name) && Said("ToMe_ENGINE_TEXT engine=advhd ev=text role=name id=name x=100 y=440 size=24 canvas=1280x720 hidden=1 text=沙希"), "the name goes out as a name");
  Logs.clear(); p.writes(menu.at(), None); menu.line(L"はい", 0); Check(!Frame(menu) && Logs.empty(), "an option or a menu stays the game's");
  p.configure(1); Check(Said("ToMe_ENGINE_TEXT engine=advhd ev=gone id=name") && !Frame(name) && Frame(box), "names not hidden: the game draws the name, the dialogue stays the reader's"); p.configure(3);
  // the window goes away and comes back; the page ends
  Logs.clear(); Away(); Check(Said("ToMe_DIALOG engine=advhd visible=0"), "not drawn for a while: the window is away");
  Frame(box); Check(Said("ToMe_DIALOG engine=advhd visible=1"), "and back");
  Logs.clear(); for (int i = 0; i < 6; i++) { Away(1, 200); Frame(box); } Check(Logs.empty(), "a game that draws a picture every 200 ms: the window is there");
  Away(6, 200); Check(Logs.size() == 1 && Said("ToMe_DIALOG engine=advhd visible=0"), "and away when it draws on without it"); Frame(box);
  Logs.clear(); box.empty(); p.writes(box.at(), Body); box.line(L"朝。", 0); Frame(box);
  Check(Logs.size() == 2 && Said("ToMe_DRAWRUN engine=advhd cleared=2") && SaidIn(o.late(), "ToMe_DRAWRUN engine=advhd body=3 at=0 canvas=1280,720 size=24 color=ffffffff pen=100,500,26;126,500,26 text=朝。"), "a new page takes the last one off");
  Logs.clear(); box.empty(); Away(); Check(Said("ToMe_DRAWRUN engine=advhd cleared=3"), "an emptied window ends the page");
  // the engine writes on in a line it has, or fills the same line anew
  Logs.clear(); p.writes(box.at(), Body); box.line(L"夜", 0); Frame(box); box.retext(0, L"夜の海", 0); Frame(box);
  Check(Logs.size() == 2 && SaidIn(o.late(), "ToMe_DRAWRUN engine=advhd body=5 at=0 canvas=1280,720 size=24 color=ffffffff pen=126,500,26;152,500,26 text=の海"), "a line written on: what was added is the next message");
  Logs.clear(); box.retext(0, L"別の夜", 0); Frame(box); Check(Logs.size() == 2 && Said("ToMe_DRAWRUN engine=advhd cleared=5") && SaidIn(o.late(), "ToMe_DRAWRUN engine=advhd body=6 at=0 canvas=1280,720 size=24 color=ffffffff pen=100,500,26;126,500,26;152,500,26 text=別の夜"), "another text in as many lines: a new page");
  Logs.clear(); box.empty(); Away();
  p.writes(box.at(), Body); box.line(L"夜。", o.late() ? -4 * .88f : 0); box.points(0, 15); Frame(box);
  Check(SaidIn(o.late(), "ToMe_DRAWRUN engine=advhd body=7 at=0 canvas=1280,720 size=20 color=ffffffff pen=100,500,26;126,500,26 text=夜。"), "characters set wider apart than their font is tall: the size is the font's");
  Logs.clear(); box.empty(); Away();
  // what cannot be said is drawn by the game
  Logs.clear(); p.writes(box.at(), Body); box.line(L"夜。", 0); box.real(0xc, 90000); Frame(box);
  Check(Logs.empty() && !Frame(box), "a page whose places cannot be read is left to the game from then on");
  box.real(0xc, 500); box.empty(); p.writes(box.at(), Body); box.line(L"夜。", 0); Check(Frame(box) && Logs.size() == 1, "the next page is the reader's again");
  box.real(0x1c, .5f); Check(!Frame(box), "turned text stays the game's"); box.real(0x1c, 0);
  *(DWORD *)(uintptr_t)(box.lines[0] + o.cellsEnd) -= 28; Check(!Frame(box), "a line that is not laid out as expected stays the game's");
  Scene other(o); p.writes(other.at(), Body); other.line(L"別の窓", 0); *(DWORD *)(uintptr_t)(box.lines[0] + o.cellsEnd) += 28;
  Check(Frame(other) && !Frame(box), "two message windows: only the one written last is the reader's");
  Logs.clear(); p.configure(0); Check(Said("ToMe_DRAWRUN engine=advhd restored=9") && !Frame(other), "the hide goes off: the page goes, the game draws");
  if (o.late()) {
    AdvhdBody::Page q; P = &q; q.o = o; q.configure(3); Scene two(o); q.writes(two.at(), Body); two.line(L"宇宙の声", 0, L"そら", 2, 2); Logs.clear();
    // the second half in a row of its own, under its reading: 40 of the first row, 10 of room for the reading
    unsigned char *l = (unsigned char *)(uintptr_t)two.lines[0], *c = *(unsigned char **)(l + o.cells), *b = *(unsigned char **)(l + o.boxes); const int rows = 2, tall[2] = {40, 40}, below[2] = {8, 8}; const float top = 40 - 6 - 40 + 8;
    for (int i = 2; i < 4; i++) { const short row = 1; memcpy(c + 28 * i, &row, 2); memcpy(b + 16 * i, b + 16 * (i - 2), 4); } memcpy(l + AdvhdBody::LineRows, &rows, 4); memcpy(l + o.top, &top, 4);
    unsigned char *h = two.room(8), *d = two.room(8); memcpy(h, tall, 8); memcpy(d, below, 8); Scene::vec(l + o.rowHigh, h, 8); Scene::vec(l + o.below, d, 8);
    Frame(two); Check(SaidIn(o.late(), "ToMe_DRAWRUN engine=advhd body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=100,506,26;126,506,26;100,539,26;126,539,26 text=宇宙の声"), "two rows: the second stands lower by the first and by the room its reading takes");
    Dark = true; two.empty(); q.writes(two.at(), Body); two.line(L"夜。", 0); Logs.clear(); Frame(two); Dark = false;
    Check(Said("ToMe_DRAWRUN engine=advhd body=2 at=0 canvas=1280,720 size=24 color=ff331a00 edge=ffffff pen=100,500,26;126,500,26 text=夜。"), "dark characters in a white outline: both colours are said"); l = (unsigned char *)(uintptr_t)two.lines[0];
    two.put(o.first, 1); Check(!Frame(two), "a layer that scrolled stays the game's"); two.put(o.first, 0);
    *(int *)(l + o.vertical) = 1; Check(!Frame(two), "vertical text stays the game's"); *(int *)(l + o.vertical) = 0; Check(Frame(two), "and the same layer is the reader's without them"); P = nullptr;
  }
  EngineBody::KeepText = "EmbedWillplus"; Check(EngineBody::Keeps("EmbedWillplusW1") && EngineBody::Keeps("EmbedWillplus3") && !EngineBody::Keeps("EmbedKrkrZ") && !EngineBody::Keeps(nullptr), "only this engine's own streams keep their text"); EngineBody::KeepText = nullptr; Check(!EngineBody::Keeps("EmbedWillplusW1"), "and only while it is asked for");
}

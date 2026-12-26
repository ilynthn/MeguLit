// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on Malie (MalieBody.h) and NeXAS (NexasBody.h): the matchers on the bytes of real programs, then the hooks called
// the way LunaHook calls them, on stand-in scene nodes and text objects laid out like the engines'. What the checks look at is what the
// player would see: which draws the game still makes, and which characters the reader is told where. Exit code = failures.
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <map>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
namespace Msg { static void Log(const char *f, ...) { char b[1600]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
static bool host_connected = true;
// LunaHook's side of a hook, as far as these two use it
struct TextBuffer { std::string line; void from(const std::string &s) { line = s; } void from(const std::wstring &s) { char u[4000]; const int n = WideCharToMultiByte(CP_UTF8, 0, s.data(), (int)s.size(), u, sizeof u, nullptr, nullptr); line.assign(u, n); } };
enum { CODEC_UTF16 = 1, CODEC_UTF8 = 2, USING_STRING = 4, NO_CONTEXT = 8 };
struct hook_context { std::uintptr_t ecx, stack[8]; };
struct HookParam { std::uintptr_t address; int type; void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *); };
static std::map<std::string, HookParam> Hooks;
static bool NewHook(HookParam hp, const char *name) { Hooks[name] = hp; return true; }
#include "../MalieBody.h"
#include "../NexasBody.h"
#include "enginebody-snippets.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *s) { Checks++; printf("%s %s\n", ok ? "PASS" : "FAIL", s); if (!ok) { Failures++; for (auto &l : Logs) printf("     %s\n", l.c_str()); } }
static int Count(const std::string &what) { int n = 0; for (auto &l : Logs) if (l.find(what) != std::string::npos) n++; return n; }
static std::string Line; // what the hook gave the text stream last
static std::uintptr_t Call(const char *hook, hook_context c, int arg) { TextBuffer b; std::uintptr_t split = 0; Hooks[hook].text_fun(&c, &Hooks[hook], &b, &split); if (!b.line.empty()) Line = b.line; return c.stack[arg]; }

static std::vector<unsigned char> Load(const Program &p) {
  std::vector<unsigned char> m(p.size);
  for (const Piece &k : p.pieces) if (k.hex) for (size_t i = 0; k.hex[i * 2]; i++) { char h[3] = {k.hex[i * 2], k.hex[i * 2 + 1], 0}; m[k.va - p.base + i] = (unsigned char)strtoul(h, nullptr, 16); }
  return m;
}
static void Matchers() {
  static const MalieBodySig::Hit malie[] = {{0x65a740, 0x65abc0, 0x65a700, 0x50841e, 0x7e0608}, {0x6502a0, 0x650720, 0x650260, 0x5039f5, 0x7ce208}};
  static const NexasBodySig::Hit nexas[] = {{0x698af0, 0x698ed0, 0x6a03b0, 0x9d66d0, 0x69e9d0}, {0x6c2f30, 0x6c3310, 0x6caa90, 0xa90f90, 0x6c8e10}, {0x6e8120, 0x6e8500, 0x6efc10, 0xac9d88, 0x6edfb0}};
  int i = 0;
  for (const Program &p : MaliePrograms) {
    auto m = Load(p); MalieBodySig::Hit h{}; NexasBodySig::Hit x{}; const MalieBodySig::Image im = {m.data(), p.base, m.size(), p.lo, p.hi};
    Check(MalieBodySig::Find(im, &h) && !memcmp(&h, &malie[i], sizeof h), p.name);
    Check(!NexasBodySig::Find({m.data(), p.base, m.size(), p.lo, p.hi}, &x), "it is not a NeXAS program");
    memset(m.data() + malie[i].range - p.base, 0xcc, 0x20); Check(!MalieBodySig::Find(im, &h), "without the message window's function nothing is taken"); i++;
  }
  i = 0;
  for (const Program &p : NexasPrograms) {
    auto m = Load(p); NexasBodySig::Hit h{}; MalieBodySig::Hit x{}; const NexasBodySig::Image im = {m.data(), p.base, m.size(), p.lo, p.hi};
    Check(NexasBodySig::Find(im, &h) && !memcmp(&h, &nexas[i], sizeof h), p.name);
    Check(!MalieBodySig::Find({m.data(), p.base, m.size(), p.lo, p.hi}, &x), "it is not a Malie program");
    memset(m.data() + p.pieces[4].va - p.base, 0xcc, 0x20); Check(!NexasBodySig::Find(im, &h), "without the message window's global nothing is taken"); i++;
  }
}

// ---- Malie ----
static float View[16] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1}, Projection[16] = {2 / 1280.f, 0, 0, 0, 0, -2 / 720.f, 0, 0, 0, 0, 1, 0, -1, 1, 0, 1};
static HRESULT __stdcall GetTransform(void *, DWORD kind, float *m) { memcpy(m, kind == 2 ? View : Projection, 64); return 0; }
static HRESULT __stdcall GetViewport(void *, DWORD *p) { const DWORD v[6] = {0, 0, 1280, 720, 0, 0}; memcpy(p, v, sizeof v); return 0; }
struct Scene { // a node, its text and its place in the scene
  unsigned char node[0x40], text[0x100], place[0x50]; std::vector<MalieBody::Item> items;
  template <class T> T &T_(int o) { return *(T *)(text + o); }
  Scene() { memset(node, 0, sizeof node); memset(text, 0, sizeof text); memset(place, 0, sizeof place); *(void **)(node + 0x1c) = text; float *m = (float *)place; m[0] = m[5] = m[10] = m[15] = 1; m[12] = 100; m[13] = 500; *(float *)(place + 0x40) = 1; }
  void Put(const wchar_t *s, int x, int y, int size = 24, bool reading = false) { for (; *s; s++, x += size) { MalieBody::Item i = {}; i.code = *s; i.cell[0] = x; i.cell[1] = y; i.cell[2] = x + size; i.cell[3] = y + size; i.color[0] = 0x11; i.color[1] = 0x22; i.color[2] = 0x33; i.reading = reading; items.push_back(i); } }
  void Shows(int from, int to) { T_<void *>(0x84) = items.data(); T_<int>(0x88) = (int)items.size(); T_<int>(0xa4) = from; T_<int>(0xa8) = to; T_<float>(0xa0) = 1; }
  void Say(int from, int to) { Shows(from, to); Call("MalieBodyRange", {0, {0, (std::uintptr_t)node, (std::uintptr_t)from, (std::uintptr_t)to}}, 1); }
  bool Seen() { const std::uintptr_t p = Call("MeguLitBody", {0, {0, (std::uintptr_t)node, (std::uintptr_t)place}}, 2); return *(const float *)(p + 0x40) > 0; } // one draw; true = the player sees the game's own text
};
static void MalieChecks() {
  static void *table[0x40]; table[0xb4 / 4] = (void *)&GetTransform; table[0xc0 / 4] = (void *)&GetViewport; static void **device = table; static void *global = &device;
  MalieBody::Found = MalieBody::Watching = true; MalieBody::Sig = {1, 2, 3, 4, (std::uintptr_t)&global};
  Check(MalieBody::Attach(0) && Hooks.count("MeguLitBody") && Hooks.count("MalieBodyRange") && Hooks.count("MalieBodyEnd") && Hooks.count("MalieBodyScene"), "Malie: the hooks go in");
  Scene page; page.Put(L"朝だ。", 0, 0); page.Put(L"空", 0, 40); page.Put(L"そら", 0, 28, 12, true); page.Put(L"が青い。", 24, 40);
  Logs.clear(); page.Say(0, 3); Check(page.Seen() && Logs.empty() && Line == "朝だ。", "a page MeguLit does not hide stays the game's, and its words are read");
  InterlockedExchange(&MalieBody::Hide, 1);
  Check(!page.Seen(), "hidden in the first draw after MeguLit asks");
  Check(Count("engine=malie body=1 at=0 canvas=1280,720 size=24 color=ff112233 pen=100,500,24;124,500,24;148,500,24 text=朝だ。") == 1, "each character where the game would have drawn it");
  page.Say(3, 10); Line.clear(); Logs.clear();
  Check(!page.Seen() && Line == "空が青い。" && Count(" body=2 at=0 ") == 1 && Count(" ruby=2 at=0 n=1 text=そら") == 1 && !Count("cleared") && !Count(" body=1 "), "the next click adds a message; its reading sits on its base; the first one stays");
  Logs.clear(); for (int i = 0; i < 5; i++) { page.Seen(); Call("MalieBodyScene", {}, 0); } Check(Logs.empty(), "a page that stands is not said again");
  Scene name; name.Put(L"名前", 0, 0); name.Shows(0, 2); Check(name.Seen() && Logs.empty(), "a text the message window says nothing of (a name, an option, the backlog) stays the game's");
  InterlockedExchange(&MalieBody::Hide, 0); Check(page.Seen(), "turned off: the game's text is back in the next draw");
  InterlockedExchange(&MalieBody::Hide, 1); Logs.clear(); Check(!page.Seen() && Count(" body=1 ") == 1 && Count(" body=2 ") == 1, "turned on again: the whole page is said again");
  host_connected = false; Check(page.Seen(), "MeguLit gone: the game's text is back in the next draw"); host_connected = true; page.Seen();
  Logs.clear(); for (int i = 0; i < 6; i++) Call("MalieBodyScene", {}, 0); Check(Count("cleared=") == 1, "a page nobody draws any more leaves the reader");
  Logs.clear(); Check(!page.Seen() && Count(" body=1 ") == 1 && Count(" body=2 ") == 1, "and comes back with the game's window");
  ((float *)page.place)[12] = 300; Logs.clear(); Check(!page.Seen() && Count("cleared=") == 1 && !Count("body="), "a moving window: the old places go"); Check(!page.Seen() && Count("pen=300,500,24;") == 1, "and the new ones are said once it stands");
  *(float *)(page.place + 0x40) = 0; Check(!page.Seen(), "a page faded out is left as it is"); *(float *)(page.place + 0x40) = 1;
  page.items.clear(); page.Put(L"夜。", 0, 0); page.Say(0, 2); Logs.clear(); Check(!page.Seen() && Count("cleared=2") == 1 && Count(" body=3 at=0 ") == 1, "a new page: the old one goes, the new one is said");
  page.items.clear(); page.Put(L"星。雨。", 0, 0); page.Shows(0, 4); page.T_<float>(0xa0) = 0; Logs.clear(); Line.clear(); page.Seen(); page.Seen(); Check(!Count("body=") && Line.empty(), "a page laid out whole, nothing of it on the screen yet: not said");
  page.Say(0, 2); Check(!page.Seen() && Count(" body=4 at=0 ") == 1 && Count(" text=星。") == 1 && Line == "星。", "only the stretch the window brings up is the line");
  Call("MalieBodyEnd", {0, {0, (std::uintptr_t)page.node}}, 1); Check(Count("cleared=4") == 1, "the node is gone, so is its page"); Check(page.Seen(), "its memory used for another text: not taken");
  Scene odd; odd.Put(L"\xe001絵", 0, 0); odd.Say(0, 2); Logs.clear(); Check(odd.Seen() && !Count("body="), "a page with one of the game's own characters stays the game's");
}

// ---- NeXAS ----
struct Letter { unsigned char raw[0x100]; };
struct Words { // a CString with its characters
  unsigned char raw[0x240]; std::vector<Letter *> list;
  template <class T> T &At(int o) { return *(T *)(raw + o); }
  Words(int kind) { memset(raw, 0, sizeof raw); At<int>(4) = 1; At<int>(0x154) = kind; }
  Letter *Put(const char *utf8, int x, int y, int size = 27, Letter *before = nullptr) {
    Letter *c = new Letter; memset(c, 0, sizeof *c); *(int *)(c->raw + 0x28) = x; *(int *)(c->raw + 0x2c) = y; *(int *)(c->raw + 0x40) = size; *(int *)(c->raw + 0x44) = size; *(Letter **)(c->raw + 0xa4) = before;
    strcpy_s((char *)c->raw + 0xa8, 16, utf8); *(unsigned *)(c->raw + 0xb8) = (unsigned)strlen(utf8); *(unsigned *)(c->raw + 0xbc) = 15; *(unsigned *)(c->raw + 0xd0) = 0xffffffff;
    list.push_back(c); At<void *>(0xa0) = list.data(); At<void *>(0xa4) = list.data() + list.size(); return c;
  }
  bool Drawn() { return Seen(0, 0, false); }
  bool Seen(int dx = 0, int dy = 0, bool updates = true) { static float graphics[0x20 + 4]; graphics[0x5c / 4 + 2] = 1280; graphics[0x5c / 4 + 3] = 720; if (updates) Call("NexasBodyUpdate", {(std::uintptr_t)raw, {}}, 0);
    return (int)Call("MeguLitBody", {(std::uintptr_t)raw, {0, (std::uintptr_t)graphics, (std::uintptr_t)dx, (std::uintptr_t)dy}}, 2) == dx; }
  void Delete() { Call("NexasBodyEnd", {(std::uintptr_t)raw, {}}, 0); }
};
static void NexasChecks() {
  static std::uintptr_t current = 0;
  NexasBody::Found = NexasBody::Watching = true; NexasBody::Sig = {1, 2, 3, (std::uintptr_t)&current, 77}; Hooks.clear();
  Check(NexasBody::Attach(0) && Hooks.count("MeguLitBody") && Hooks.count("NexasBodyUpdate") && Hooks.count("NexasBodyEnd"), "NeXAS: the hooks go in");
  Words a(1); Letter *p = a.Put("空", 200, 560); a.Put("そ", 200, 548, 13); a.Put("ら", 213, 548, 13, a.list.back()); a.Put("。", 227, 560, 27, p); current = (std::uintptr_t)a.raw;
  Logs.clear(); Line.clear(); Check(a.Seen() && Logs.empty() && Line == "空。", "a line MeguLit does not hide stays the game's, and its words are read");
  InterlockedExchange(&NexasBody::Hide, 1); Check(!a.Seen() && Count("engine=nexas body=1 at=0 canvas=1280,720 size=27 color=ffffffff pen=200,560,27;227,560,27 text=空。") == 1 && Count(" ruby=1 at=0 n=1 text=そら") == 1, "hidden in the next draw, each character and the reading said");
  Logs.clear(); Check(!a.Seen() && Logs.empty(), "a line that stands is not said again");
  Words name(8), option(16), sample(1); name.Put("名", 0, 0); option.Put("選", 0, 0); sample.Put("例", 0, 0);
  Check(name.Seen() && option.Seen() && sample.Seen() && Logs.empty(), "names, options and the sample of the settings page stay the game's");
  InterlockedExchange(&NexasBody::Hide, 0); Check(a.Seen(), "turned off: the game's text is back in the next draw"); InterlockedExchange(&NexasBody::Hide, 1);
  host_connected = false; Check(a.Seen(), "MeguLit gone: the game's text is back in the next draw"); host_connected = true; Logs.clear(); Check(!a.Seen() && Count(" body=1 ") == 1, "back again: the line is said again");
  Words b(1); b.Put("夜", 200, 560); current = (std::uintptr_t)b.raw; Logs.clear(); Line.clear(); Check(!b.Seen() && Count("cleared=1") == 1 && Count(" body=2 ") == 1 && Line == "夜", "the next line in the same place: the old one goes");
  Logs.clear(); Check(!a.Seen() && !b.Seen() && Logs.empty(), "the old one fading out is neither seen nor said again"); a.Delete(); Check(Logs.empty(), "and its end does not take the new line away");
  Words c(1); c.Put("朝", 200, 600); current = (std::uintptr_t)c.raw; Logs.clear(); Check(!c.Seen() && !b.Seen() && !Count("cleared") && Count(" body=3 ") == 1, "a paragraph under it (a full screen page): both stay");
  // the hide comes back on between the two draws of one frame (2026-12-24: the last paragraph was said before the first and lost its place)
  const auto update = [&] { Sleep(8); Call("NexasBodyUpdate", {(std::uintptr_t)b.raw, {}}, 0); Call("NexasBodyUpdate", {(std::uintptr_t)c.raw, {}}, 0); };
  InterlockedExchange(&NexasBody::Hide, 0); b.Drawn(); c.Drawn(); update(); b.Drawn(); InterlockedExchange(&NexasBody::Hide, 1); Logs.clear();
  Check(c.Drawn() && Logs.empty(), "hidden again halfway through a frame: the rest of that frame stays the game's");
  update(); Check(!b.Drawn() && !c.Drawn() && Logs.size() == 2 && Logs[0].find(" body=2 ") != std::string::npos && Logs[1].find(" body=3 ") != std::string::npos, "the next frame says the page from its first paragraph on");
  LARGE_INTEGER start; QueryPerformanceCounter(&start); LONGLONG clock = start.QuadPart + 1000000000; // ms
  const auto frames = [&](int n, int wait) { for (int i = 0; i < n; i++) { clock += wait; NexasBody::Update((std::uintptr_t)b.raw, clock, 1000); NexasBody::Update((std::uintptr_t)c.raw, clock, 1000); } };
  frames(1, 0); b.Seen(); c.Seen(); Logs.clear(); frames(60, 0); Check(Logs.empty() && !b.Seen() && !c.Seen() && Logs.empty(), "a late game updates many times in a row before it draws: the page stays");
  frames(6, 8); Check(Count("cleared=") == 1, "updated and not drawn (the window is off): the page leaves the reader");
  Logs.clear(); Check(!b.Seen() && !c.Seen() && Count(" body=2 ") == 1 && Count(" body=3 ") == 1, "and comes back with it");
  // 2026-12-25: the window shakes (a cry, a blow), another place every other frame; the page was taken away and said again at each of them
  b.Delete(); c.Delete(); Words s(1); s.Put("い", 227, 560, 27, s.Put("痛", 200, 560)); current = (std::uintptr_t)s.raw; s.Seen(9, -4); Logs.clear();
  bool hid = true; for (int i = 0; i < 30; i++) { hid = !s.Seen(i * 7 % 23 - 11, i * 5 % 19 - 9) && hid; Sleep(8); } Check(hid && Logs.empty(), "the window shakes: the line stays on the reader's page, hidden in the game, and is not said again");
  for (int i = 0; i < 50; i++) { s.Seen(); Sleep(8); } Check(!Count("cleared=") && Count(" at=0 canvas=1280,720 size=27 color=ffffffff pen=200,560,27;227,560,27 text=痛い") == 1, "it rests: the line is said once more where it stands now, without being taken away");
  // 2026-12-25 (この青空に約束を― Refine): the script sets the rest of a sentence a pause later, into the text that stands there already
  s.Delete(); Words w(1); w.Put("…", 200, 560); current = (std::uintptr_t)w.raw; Logs.clear(); Line.clear(); Check(!w.Seen() && Count(" text=…") == 1 && Line == "…", "the first half of a sentence");
  w.Put("空", 227, 560, 27, w.list.back()); w.Put("そ", 227, 548, 13); w.Put("ら", 240, 548, 13, w.list.back()); w.Put("だ", 254, 560, 27, w.list[1]); Logs.clear(); Line.clear();
  Check(!w.Seen() && !Count("cleared=") && Count(" at=1 canvas=1280,720 size=27 color=ffffffff pen=227,560,27;254,560,27 text=空だ") == 1 && Count(" at=1 n=1 text=そら") == 1 && Line == "…空だ", "the rest of it, a pause later: it goes on the same line, and the whole sentence is read");
  Logs.clear(); Line.clear(); Check(!w.Seen() && Logs.empty() && Line.empty(), "once");
  w.list.clear(); w.Put("別", 200, 560); w.Put("だ", 227, 560, 27, w.list.back()); Logs.clear(); Line.clear(); Check(!w.Seen() && Count("cleared=") == 1 && Count(" at=0 canvas=1280,720 size=27 color=ffffffff pen=200,560,27;227,560,27 text=別だ") == 1 && Line == "別だ", "other words in the same text: a new line");
  Words t(1); t.Put("昼", 200, 560); t.At<int>(0x10c) = 6; t.At<int>(0x11c) = 0x100; current = (std::uintptr_t)t.raw; Logs.clear(); t.Seen(); Check(Logs.empty(), "a text not faded in yet is left as it is");
  t.At<int>(0x9c) = 77; Check(!t.Seen() && Count(" text=昼") == 1, "a line being typed (its characters fade in one by one) is hidden from its first draw");
  Words odd(1); odd.Put("絵", 200, 680)->raw[0xf4] = 1; current = (std::uintptr_t)odd.raw; Check(odd.Seen(), "a line with one of the game's own pictures stays the game's");
}
// ---- a press on MeguLit's window, for a game that reads the mouse through DirectInput ----
static void MouseChecks() {
  DirectMouse::Presses p; const auto poll = [&](bool down, bool covered) { unsigned char b[4] = {(unsigned char)(down ? 0x80 : 0)}; p.Apply(b, 4, covered); return b[0] != 0; };
  Check(!poll(false, true) && !poll(true, true) && !poll(true, true) && !poll(false, true), "a press that starts on MeguLit's window never reaches the game");
  Check(poll(true, false) && poll(true, true) && !poll(false, true), "a press that started on the game goes on over MeguLit's window");
  Check(!poll(true, true) && !poll(true, false) && !poll(false, false) && poll(true, false), "one that started on MeguLit's window stays kept until it is up, the next is the game's");
  unsigned char key[256] = {}; const auto left = [&](bool passed, bool down) { key[VK_LBUTTON] = 0; DirectMouse::Keys(key, passed, down, false); return key[VK_LBUTTON] == 0x80; };
  Check(left(true, true), "a press on an option MeguLit drew over shows in the keyboard state the game asks for");
  Check(!left(true, false) && !left(false, true) && !key[VK_RBUTTON], "no press, or one on MeguLit's own words, does not");
}
int main() { SetConsoleOutputCP(CP_UTF8); Matchers(); MalieChecks(); NexasChecks(); MouseChecks(); printf("%d checks, %d failed\n", Checks, Failures); return Failures; }

// SPDX-License-Identifier: GPL-3.0-or-later
/* CatSystem2's text plane (CS2PlaneSig.h, CS2Plane.h).
   1. The signature on the bytes of four programs from about 2012 to 2023 (cs2plane-snippets.h): the class's vtable, its message
      routine and the number of the plane's first message; bytes that differ in what the layer relies on are not taken.
   2. The layer, 32-bit only: a plane that takes messages the way the engine sends them. A line of the script goes on screen as
      blanks and is read whole; anything else is left; the original comes back when the hide goes, the host refuses or MeguLit leaves.
   Exit code = failures. */
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <cstring>
#include <string>
#include <vector>
static int Failures = 0;
static void Check(bool ok, const std::string &what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); if (!ok) Failures++; }
static std::vector<std::string> Logs;
namespace Msg { static void Log(const char *f, ...) { char b[600]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
// the parts of the hook runtime CS2Plane.h uses
struct hook_context { uintptr_t ecx; uintptr_t stack[8]; };
struct TextBuffer { unsigned char *data; size_t size; void from(const char *text, size_t n) { memcpy(data, text, n); size = n; } };
struct HookParam {
  uintptr_t address = 0; unsigned type = 0; UINT codepage = 0; unsigned long long embed_hook_font = 0;
  void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *) = nullptr;
  void (*embed_fun)(hook_context *, TextBuffer, HookParam *) = nullptr;
};
enum { USING_STRING = 1, NO_CONTEXT = 2, EMBED_ABLE = 4, EMBED_DYNA_SJIS = 8, CODEC_UTF8 = 16, F_GetGlyphOutlineA = 32 };
static bool NewHook(HookParam, const char *) { return true; }
static void (*MeguLitEmbedRefused)(HookParam *, bool late) = nullptr;
#include "../CS2Plane.h"
#include "cs2plane-snippets.h"

static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> v; for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned b; sscanf(hex + i, "%2x", &b); v.push_back((unsigned char)b); }
  return v;
}
// the routine at its own address with the table it names; the cases, the type, the locator and the vtable behind it
struct Program { std::vector<unsigned char> at; unsigned va, vtable, table; std::vector<std::pair<int, unsigned>> cases;
  void put(unsigned p, const void *b, size_t n) { memcpy(at.data() + (p - va), b, n); }
  void word(unsigned p, unsigned v) { put(p, &v, 4); }
  CS2PlaneSig::Image image() const { return {at.data(), va, (unsigned)at.size()}; } };
static Program Build(const CS2PlaneSnippet &s) {
  Program m; auto head = Bytes(s.head); m.va = (s.routine - 0x100) & ~0xfffu; memcpy(&m.table, head.data() + head.size() - 4, 4);
  unsigned next = ((m.table > s.routine ? m.table : s.routine) + 0x400) & ~0xffu; const unsigned end = next + 0x100 * 24;
  m.at.assign(end - m.va, 0); m.put(s.routine, head.data(), head.size());
  for (const auto &c : s.cases) {
    auto b = Bytes(c.hex); m.put(next, b.data(), b.size()); m.word(m.table + 4 * c.message, next); m.cases.push_back({c.message, next}); next += 0x200;
  }
  const unsigned type = next, locator = next + 0x80, table = next + 0x100; std::string name = std::string(".?AV") + CS2PlaneSig::Classes[s.cls].name + "@@";
  m.put(type + 8, name.c_str(), name.size() + 1); m.word(locator + 12, type); m.word(table - 4, locator); m.vtable = table;
  m.word(table + 4 * CS2PlaneSig::UpdateSlot, s.routine); m.word(table + 4 * CS2PlaneSig::MessageSlot, s.routine);
  return m;
}
static void Signature(const CS2PlaneSnippet &s) {
  const auto &k = CS2PlaneSig::Classes[s.cls]; std::string n = std::string(s.build) + " " + k.name; Program m = Build(s); CS2PlaneSig::Hit h, none;
  Check(CS2PlaneSig::Find(m.image(), k, &h) && h.vtable == m.vtable && h.message == s.routine && h.first == s.first, n + ": vtable, message routine and first message");
  for (int i = 0; i < CS2PlaneSig::Count; i++) if (i != s.cls) Check(!CS2PlaneSig::Find(m.image(), CS2PlaneSig::Classes[i], &none), n + ": is not taken for " + CS2PlaneSig::Classes[i].name);
  for (const auto &c : m.cases) if (c.first == k.clear || c.first == CS2PlaneSig::Text || c.first == k.show || c.first == k.draw) {
    Program other = m; unsigned char ret[] = {0x33, 0xc0, 0xc2, 0x18, 0}; other.put(c.second, ret, sizeof ret);
    Check(!CS2PlaneSig::Find(other.image(), k, &none), n + ": message +" + std::to_string(c.first) + " that does something else is not taken");
  }
  Check(CS2PlaneSig::Find(m.image(), k, &h) && !h.shown, n + ": without its first table the plane is taken, shown or not is not known");
  for (const auto &t : CS2PlaneTables) if (t.routine == s.routine) {
    auto index = Bytes(t.hex); Program full = m; full.put(t.index, index.data(), index.size());
    for (size_t i = 0; i < t.cases.size(); i++) full.word(t.table + 4 * (unsigned)i, t.cases[i]);
    Check(CS2PlaneSig::Find(full.image(), k, &h) && h.shown == t.shown && h.first == s.first, n + ": the message that shows and hides it");
    full.put(t.index + 1, &index[t.shown - 3], 1); // two numbers for the same case
    Check(CS2PlaneSig::Find(full.image(), k, &h) && !h.shown, n + ": two messages like it, neither is taken");
  }
  Program two = m; two.word(m.vtable + 0x40 - 4, m.vtable - 0x80); // the same locator again
  Check(!CS2PlaneSig::Find(two.image(), k, &none), n + ": two vtables, neither is taken");
}

// ---- text ----
#define KAGI "\x81\x75"    /* 「 */
#define KAGIE "\x81\x76"   /* 」 */
#define A "\x82\xa0"       /* あ */
#define I "\x82\xa2"       /* い */
#define MARU "\x81\x42"    /* 。 */
#define SP "\x81\x40"
static void Text() {
  using namespace CS2Plane;
  Check(Blank(KAGI A "\\n" I MARU KAGIE, false) == SP SP "\\n" SP SP SP, "blank: every character as wide as before, the line break stays");
  Check(Blank("[" A I "/" I "]" A, false) == "[" SP SP "/" SP "]" SP, "blank: the reading over a word goes with it");
  Check(Blank("\\fs28;" A "\\pc500;", false) == "\\fs28;" SP "\\pc500;", "blank: codes with a number are left");
  Check(Blank("\xe3\x81\x82" "ab", true) == "\xe3\x80\x80  ", "blank: UTF-8");
  Check(Clean("[" A I "/" I "]" A "\\n" I "\\@", false) == A I A "\n" I, "read: the word without its reading, no codes");
  Check(Blank(A "\xff", false) == SP "\xff" && Clean(A "\xff" I, false) == A I && Clean("\xff", false).empty() && OnlyBlank(SP "\xff", false), "0xff is a mark: kept for the engine, no character of the line");
  Check(Blank("\xff\xe3\x81\x82", true) == "\xff\xe3\x80\x80" && Clean("\xff\xe3\x81\x82", true) == "\xe3\x81\x82", "in UTF-8 it does not take the character after it");
  Check(Sentence(A MARU, false) && !Sentence(A I, false), "a name is not a sentence");
  Check(LatinSentence("\"Welcome!\"") && !LatinSentence("Chocola") && !LatinSentence("mpl 2 amove1 40 @-70 @") && !LatinSentence(A MARU), "a line in Latin letters is a sentence, a name or a command is not");
  Check(Recoded(A MARU, false) == "\xe3\x81\x82\xe3\x80\x82" && Recoded(Recoded(A MARU, false), true) == A MARU, "from one encoding to the other and back");
  Check(OnlyBlank(SP " \n" SP, false) && !OnlyBlank(SP A, false), "a blank answer is told from text");
  auto line = [](const char *t) { std::vector<unsigned char> r; for (; *t; t++) { r.push_back((unsigned char)*t); r.push_back(0); } r.push_back('\n'); r.push_back(0); return r; };
  bool keep = false; auto on = line("#cfg faceExact=0 cs2Plane=1"), kept = line("#cfg cs2Plane=1 cs2Keep=1"), other = line("#cfg cs2Plane=10"), row = line("cs2Plane=1");
  Check(Control(on.data(), on.size(), &keep) && !keep, "control: on");
  Check(Control(kept.data(), kept.size(), &keep) && keep, "control: on, the text left on screen");
  Check(!Control(other.data(), other.size(), &keep) && !Control(row.data(), row.size(), &keep), "control: not asked");
}

#ifdef _M_IX86
// ---- a plane of the first kind, as the engine drives it ----
enum { First = 0x1b0, Setup = First, AddText = First + 2, Clear = First + 3, ShowAll = First + 5, Draw = First + 7, Disp = 0x2c };
enum Answer { Hides, Silent, Rejects, Late }; // the host: writes blanks, has not taken the stream, does not take the line, answers too late
struct Window { uintptr_t *vtable; std::string shown; int all; uintptr_t pause; };
static DWORD Slow = 0; // a replay takes the engine this long to set
static Answer Host = Silent; static std::string Heard; static HookParam Hook; static int Heards = 0;
static int __fastcall Take(Window *w, void *, uintptr_t id, unsigned message, uintptr_t width, uintptr_t l, uintptr_t x, uintptr_t y) {
  unsigned char room[0x2000]; TextBuffer b = {room, 0}; hook_context c = {(uintptr_t)w, {0, id, message, width, l, x, y, 0}};
  CS2Plane::Message(&c, &Hook, &b, nullptr); // the hook at the routine's first instruction
  if (b.size) {
    Heard.assign((char *)room, b.size); Heards++;
    if (Host == Hides) { std::string blank = CS2Plane::Blank(Heard, false); TextBuffer r = {room, 0}; r.from(blank.c_str(), blank.size()); Hook.embed_fun(&c, r, &Hook); }
    if (Host == Rejects || Host == Late) MeguLitEmbedRefused(&Hook, Host == Late);
  }
  l = c.stack[4];
  if (Slow && CS2Plane::Replaying) Sleep(Slow);
  if (message == Setup || message == Clear) { w->shown.clear(); w->all = 0; w->pause = 0; }
  if (message == Draw) w->pause = l;
  if (message == AddText) { w->shown += (const char *)l; w->all = 0; }
  if (message == ShowAll) w->all++;
  return 0;
}
static int __fastcall Every(Window *, void *, uintptr_t a, uintptr_t b) { return (int)(a + b); }
static uintptr_t Table[9];
static int Send(Window &w, unsigned message, const char *text = nullptr) { return Take(&w, nullptr, 7, message, 0, (uintptr_t)text, 0, 0); }
// what the player sees of it: the engine stops at the pause it was told, each piece ends with a mark
static std::string Seen(const Window &w) {
  std::string out; uintptr_t marks = 0;
  for (char c : w.shown) if (c != '\xff') out += c; else if (++marks > w.pause) break;
  return out;
}
static int DrawTo(Window &w, uintptr_t pause) { return Take(&w, nullptr, 7, Draw, 0, pause, 0, 0); }
static int Shows(Window &w, int on) { return Take(&w, nullptr, 7, Disp, 0, on, 1, 0); }
static int Draws(Window &w) { return ((int(__fastcall *)(Window *, void *, uintptr_t, uintptr_t))w.vtable[2])(&w, nullptr, 2, 3); }
static bool Logged(const char *what) { for (const auto &l : Logs) if (l == what) return true; return false; }
static void Fresh() {
  CS2Plane::Arm(0); // a new bridge: Armed was set below, so no thread is started
  CS2Plane::On = 1; CS2Plane::Keep = 0; Host = Silent; Heard.clear(); Heards = 0; Logs.clear(); CS2Plane::Speaker = 0;
  Table[2] = (uintptr_t)Every; Table[7] = (uintptr_t)Take;
  CS2Plane::Hits[0].vtable = (unsigned)(uintptr_t)Table; CS2Plane::Hits[0].message = (unsigned)(uintptr_t)Take; CS2Plane::Hits[0].update = (unsigned)(uintptr_t)Every; CS2Plane::Hits[0].first = First; CS2Plane::Hits[0].shown = Disp;
  CS2Plane::Install();
  Hook.address = (uintptr_t)Take; Hook.text_fun = CS2Plane::Message; Hook.embed_fun = CS2Plane::Embed;
}
#define LINE1 KAGI A I MARU KAGIE
#define LINE2 I I A MARU
#define BLANK1 SP SP SP SP SP
#define BLANK2 SP SP SP SP
static DWORD WINAPI Frames(void *w) {
  __try { for (int i = 0; i < 60; i++) { Draws(*(Window *)w); Sleep(5); } } __except (EXCEPTION_EXECUTE_HANDLER) { CS2Plane::Inside = 0; return 1; } // the game is gone: BeforeDetach is not to wait for it
  return 0;
}
static void Layer() {
  using namespace CS2Plane;
  Armed = 1; Window w = {Table, "", 0, 0}, name = {Table, "", 0, 0};
  Fresh();
  Check(Table[2] != (uintptr_t)Every && Draws(w) == 5, "the frame routine still answers what the engine's did");
  Check(Scenario(LINE1, true, false) && Scenario(LINE2, false, false), "the script's lines are this layer's, in either role");
  Check(!Scenario(A I, false, false), "a string in the other role that is no sentence stays with the script stream");
  Send(w, Setup); Send(name, Setup); Send(name, AddText, A I); Send(w, AddText, LINE1);
  Check(w.shown == BLANK1, "the first line is never on screen, before the host has answered anything");
  Check(Heard == LINE1 && Heards == 1, "it is read as it goes on screen");
  Check(Logged("ToMe_DIALOG engine=cs2 visible=1"), "and the reader knows from the first line on that the window is the engine's to tell");
  Check(name.shown == A I, "the name's plane is left");
  Host = Hides; Send(w, Clear); Send(w, AddText, LINE2); Send(w, AddText, LINE1);
  Check(w.shown == BLANK2 BLANK1 && Heard == LINE2 LINE1, "a page in two pieces is hidden and read as one");
  { int heards = Heards; Send(w, AddText, "\xff"); Send(w, AddText, "\xff"); // as the engine ends every line
    Check(Heards == heards, "the marks after a line do not give the page again");
    Check(w.shown == BLANK2 BLANK1 "\xff\xff", "and the engine gets them"); Draws(w); Check(w.shown == BLANK2 BLANK1 "\xff\xff" && w.all == 0, "the line stays hidden"); }
  Send(w, Clear); Send(w, AddText, LINE2); Send(w, AddText, LINE1);
  Keep = 1; Draws(w);
  Check(w.shown == LINE2 LINE1 && w.all == 1, "hide switched off: the page is back at the next frame, all of it");
  { int all = w.all; Draws(w); Check(w.all == all, "and is drawn again once"); }
  Keep = 0; Send(w, Clear); Send(w, AddText, LINE2); Send(w, AddText, "\xff"); DrawTo(w, 0); Send(w, AddText, "\\n" LINE1); Send(w, AddText, "\xff"); DrawTo(w, 1);
  Keep = 1; Draws(w); Check(Seen(w) == LINE2 "\\n" LINE1 && w.all == 1, "a page given line by line comes back whole, not only its first line");
  Send(w, Clear); Send(w, AddText, LINE2); Send(w, AddText, "\xff"); DrawTo(w, 0); Send(w, AddText, LINE1); Send(w, AddText, "\xff"); Keep = 0; Draws(w); Keep = 1; Draws(w);
  Check(Seen(w) == LINE2, "a line the game has not drawn yet does not come ahead of it");
  Send(w, Clear); Send(w, AddText, LINE1); Check(w.shown == LINE1 && Heard == LINE1, "hide off: the next line is read and stays");
  Keep = 0; Draws(w); Check(w.shown == BLANK1, "hide switched on: the line on screen goes at the next frame");
  On = 0; Draws(w); Check(w.shown == LINE1, "the layer switched off: back at the next frame"); On = 1; Draws(w);
  Host = Rejects; Send(w, Clear); Send(w, AddText, LINE2); Draws(w);
  Check(w.shown == LINE2, "a line the host does not take is the game's own");
  Host = Late; Send(w, Clear); Send(w, AddText, LINE2); Draws(w); Check(w.shown == BLANK2, "a line the host is only late for stays hidden: the reader draws it");
  Host = Hides; Send(w, Clear); Send(w, AddText, LINE1); Check(w.shown == BLANK1, "only that one");
  Host = Rejects; Send(w, AddText, LINE2); Check(w.shown == BLANK1 LINE2, "a second piece the host does not take"); Draws(w);
  Check(w.shown == LINE1 LINE2, "brings the first one back too");
  Host = Hides; Send(w, Setup); Send(w, AddText, LINE2); Check(w.shown == BLANK2, "a window made again is known by its text");
  { Window log = {Table, "", 0, 0}; const int heards = Heards; // the backlog: planes of the same class, with what the window has said
    Send(log, Setup); Send(log, AddText, LINE1); Check(log.shown == LINE1 && Heards == heards, "the backlog's lines are the game's own, and are not read");
    Scenario(LINE1, true, false); Send(log, Setup); Send(log, AddText, LINE1); Check(log.shown == LINE1, "also when the script passes the line a second time");
    { std::vector<Window> rows(40, log); for (auto &row : rows) { Send(row, Setup); Send(row, AddText, LINE1); }
      Check(rows.back().shown == LINE1 && Of((uintptr_t)&w), "however many rows it has, and the window is not forgotten"); }
    Send(w, Setup); Send(w, AddText, LINE1); Check(w.shown == BLANK1, "the window made again with the same line is still hidden");
    Window next = {Table, "", 0, 0}; w.vtable = nullptr; Send(next, Setup); Send(next, AddText, LINE1); Check(next.shown == BLANK1, "and so is one that takes the place of a window that is gone");
    w.vtable = Table; Draws(next); Send(w, Setup); Scenario("\x82\xa0\x82\xa0\x82\xa0" MARU, true, false); Send(w, AddText, "\x82\xa0\x82\xa0\x82\xa0" MARU); Check(Speaker == (uintptr_t)&w, "a line no window has had makes a plane the window"); }
  Send(w, Clear); Draws(w); Check(!Logged("ToMe_DIALOG engine=cs2 visible=0"), "between two lines the window is not gone");
  Logs.clear(); Sleep(320); Draws(w); Check(Logged("ToMe_DIALOG engine=cs2 visible=0"), "a window that stays empty is told");
  Send(w, AddText, LINE1); Check(Logged("ToMe_DIALOG engine=cs2 visible=1"), "and told again when a line comes");
  { HANDLE t = CreateThread(nullptr, 0, Frames, &w, 0, nullptr); BeforeDetach(); std::string left = w.shown; WaitForSingleObject(t, INFINITE); CloseHandle(t);
    Check(left == LINE1 && Table[2] == (uintptr_t)Every, "MeguLit leaves: the line is the game's again and so is its frame routine"); }
  Send(w, Clear); Send(w, AddText, LINE2); Check(w.shown == LINE2, "nothing is hidden while it leaves");
  Fresh(); Host = Hides; Scenario(LINE1, true, false); Send(w, Setup); Send(w, AddText, LINE1);
  { Slow = 40; HANDLE t = CreateThread(nullptr, 0, Frames, &w, 0, nullptr); BeforeDetach(); std::string left = w.shown; DWORD code = 1; WaitForSingleObject(t, INFINITE); GetExitCodeThread(t, &code); CloseHandle(t); Slow = 0;
    Check(left == LINE1 && !code, "the line takes the engine a while to set again: MeguLit waits for it and the game goes on"); }

  Fresh(); Window title = {Table, "", 0, 0}; Scenario(LINE1, true, false); Scenario(LINE2, true, false); Host = Hides;
  Send(title, Setup); Shows(title, 0); Send(title, AddText, LINE1); Shows(title, 1);
  Check(Heards == 1 && Heard == LINE1, "a line given before its window opens in the same frame is read");
  Send(title, Clear); Shows(title, 0); Send(title, AddText, LINE2); Send(title, AddText, "\xff");
  Check(title.shown == BLANK2 "\xff" && Heards == 1, "a line given while the window is closed (a chapter title) is hidden and not read yet");
  Sleep(320); Draws(title); Check(Logged("ToMe_DIALOG engine=cs2 visible=0"), "and the reader leaves the title alone");
  Shows(title, 1); Check(Heards == 2 && Heard == LINE2 && Logged("ToMe_DIALOG engine=cs2 visible=1"), "it is read when the window opens");
  Shows(title, 1); Check(Heards == 2, "once");
  Logs.clear(); Shows(title, 0); Sleep(320); Draws(title); Shows(title, 1);
  Check(Logged("ToMe_DIALOG engine=cs2 visible=0") && Logged("ToMe_DIALOG engine=cs2 visible=1") && Heards == 2, "a window the player closes and opens takes the reader with it");
  Host = Rejects; Send(title, Clear); Shows(title, 0); Send(title, AddText, LINE1); Shows(title, 1); Draws(title);
  Check(title.shown == LINE1, "a line refused when its window opens is the game's own at the next frame");
  BeforeDetach();

  // a game in several languages: one window, a plane for each language, both given their line every time
  Fresh(); Window ja = {Table, "", 0, 0}, en = {Table, "", 0, 0}; Host = Hides;
  Scenario("\xe3\x81\x82\xe3\x81\x84\xe3\x80\x82", true, true); Scenario("Oh, yes.", false, false);
  Send(ja, Setup); Send(en, Setup); Send(ja, AddText, A I MARU); Send(en, AddText, "Oh, yes."); Shows(en, 0); Shows(ja, 1);
  Check(ja.shown == SP SP SP && Heards == 1 && Heard == A I MARU, "the script in the other encoding is known for the window's line");
  Check(en.shown == "        " && Speaker == (uintptr_t)&ja, "the second language beside it goes with it, is not read and does not take the window over");
  { Window row = {Table, "", 0, 0}; Draws(ja); Send(row, Setup); Send(row, AddText, "Oh, yes."); Check(row.shown == "Oh, yes." && Heards == 1, "its line in the backlog is the game's own"); }
  Keep = 1; Draws(ja); Draws(en); Check(en.shown == "Oh, yes." && ja.shown == A I MARU, "hide switched off: both are back"); Keep = 0; Draws(ja); Draws(en);
  Logs.clear(); Draws(ja); Draws(en); Sleep(320); Draws(ja); Draws(en); Check(!Logged("ToMe_DIALOG engine=cs2 visible=0"), "nor closes it for the reader");
  BeforeDetach();
  Fresh(); en.shown.clear(); Host = Silent; Scenario("Oh, yes.", false, false); Send(en, Setup); Send(en, AddText, "Oh, yes.");
  Check(en.shown == "        " && Heard == "Oh, yes.", "a game set to English: its window is read, not the script's Japanese");
  BeforeDetach();

  Fresh(); Window later = {Table, "", 0, 0};
  Scenario(LINE2, true, false); Host = Hides; Send(later, Setup); Send(later, AddText, LINE1);
  Check(later.shown == LINE1 && !Heards, "a sentence the script has not given is left (a tutorial, the backlog)");
  bool left = false; for (int i = 0; i < 40 && !left; i++) left = !Scenario(LINE1, true, false);
  Check(left && Logged("ToMe_DRAWRUN engine=cs2 plane=off") && !Owns(), "a script whose lines reach no plane: the layer goes and says so");
  Check(!Scenario(LINE1, true, false), "the script stream has its lines again");
  Table[2] = (uintptr_t)Every;
}
#endif

int main() {
  for (const auto &s : CS2PlaneSnippets) Signature(s);
  Check(CS2PlaneSnippets.size() == 10 && CS2PlaneTables.size() == 8, "five programs, ten planes; the first table of eight");
  Text();
#ifdef _M_IX86
  Layer();
#endif
  printf("%d failure(s)\n", Failures);
  return Failures;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// The old Majiro hook (SpecialHookMajiro in Majiro.cpp) calls MajiroMessage::Piece after it has handed the piece to the host.
// While the switch is off (not armed, or armed with majiroMessage=0) Piece must change nothing the engine reads: the same
// stack (the piece pointer is the engine's own) and no log line. Switched on, a piece is still left alone while the host is
// not hiding this game, and a piece that is no part of the current message is never blanked.
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <share.h>
#include <cstring>
#include <initializer_list>
#include <string>
#include <algorithm>
#include <vector>
// ---- the LunaHook pieces MajiroMessage.h uses ----
struct hook_context { uintptr_t _eflags, edi, esi, ebp, esp, ebx, edx, ecx, eax, eflags; union { uintptr_t stack[16]; uintptr_t retaddr; }; };
struct TextBuffer { BYTE *const data; size_t size; };
struct HookParam { uint64_t address; uint64_t type; void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *); };
enum : uint64_t { USING_STRING = 1, NO_CONTEXT = 2 };
static int Hooked = 0;
static std::string Names;
bool NewHook(HookParam, const char *name) { Hooked++; Names += name; Names += ' '; return true; }
struct ThreadParam { uint64_t addr; };
struct CommonSharedMem { bool fastskipignore; struct { bool use; ThreadParam tp; } embedtps[32]; };
static CommonSharedMem Shared{};
CommonSharedMem *commonsharedmem = &Shared;
bool host_connected = true;
bool isPauseKeyPressed() { return false; }
static int Logged = 0;
static char Last[1024]{};
static std::vector<std::string> *Keep = nullptr;
namespace Msg { inline void Log(const char *fmt, ...) {
 va_list ap;va_start(ap,fmt);vsnprintf(Last,sizeof(Last),fmt,ap);va_end(ap);Logged++;if(Keep)Keep->push_back(Last);
} }
uintptr_t processStartAddress = 0x400000;
#include "../MajiroMessage.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); } }
static void Same(const char *what, const char *piece, uintptr_t ret) {
 hook_context c{}; c.stack[0] = ret; c.stack[1] = 0x4c3640; c.stack[2] = 0x1234; c.stack[3] = (uintptr_t)piece; c.stack[4] = 0x99;
 hook_context before = c; int logged = Logged;
 MajiroMessage::Piece(&c);
 char why[160];
 snprintf(why, sizeof why, "%s: the engine's stack untouched", what); Check(!memcmp(&c, &before, sizeof c), why);
 snprintf(why, sizeof why, "%s: nothing logged", what); Check(Logged == logged, why);
}
static void All(const char *state) {
 const uintptr_t proc = processStartAddress + 0x1f559, syscall = processStartAddress + 0x1a2a0;
 const char *pieces[] = {"\x96\x6c\x82\xcd\x83\x5e\x83\x4e\x83\x56\x81\x5b", "\x82\xdc\x82\xb3\x82\xa8", "ASCII", "", nullptr};
 for (const char *p : pieces) for (uintptr_t ret : {proc, syscall}) { char what[120]; snprintf(what, sizeof what, "%s, %s call", state, ret == proc ? "proc's" : "syscall"); Same(what, p, ret); }
}
static void SurfaceRows() {
 using namespace MajiroRows;
 const wchar_t cfg[]=L"#cfg roles=0 majiroRows=14 majiroHide=1\r\n"
   L"#table majiro canvas=1024,768 nameRect=3,612,188,35,24 choiceRect=0,167,1024,50,22,2 choiceInks=16777215,3120124 logRect=147,34,832,720,24,35\r\n#names\r\n";
 auto parse=[&](size_t n){return Parse((const unsigned char*)cfg,n);};
 auto mode=parse(sizeof(cfg)-2);
 Check(mode.roles==14 && mode.hide,"independent grants");
 Check(!parse(sizeof(cfg)-4).roles,"incomplete control cannot hide");
 Check(parse(sizeof(cfg)-18).roles==12,"the user's name switch is independent");
 const wchar_t bad[]=L"#cfg majiroRows=8 majiroRows=8\r\n#table majiro canvas=1024,768 logRect=147,34,832,720,24,35\r\n";
 Check(!Parse((const unsigned char*)bad,sizeof(bad)-2).roles,"reject ambiguous grants");
 const char *word="\x82\xa0\x82\xa2";
 hook_context ctx{};ctx.stack[2]=1;ctx.stack[3]=(uintptr_t)word;
 Apply(mode);
 Pen player{70,5,24,12,0xffffff,0x1000000};
 Check(!Place(&ctx,player,word,0),"a centered string without a speaker command is not a name");
 OnEvent(NameDisplay);
 Check(Place(&ctx,player,word,0) && named && ctx.stack[3]!=(uintptr_t)word && strstr(Last,"role=name id=1 x=73 y=617"),"name uses plate origin");
 OnEvent(ConsoleClear);
 Check(!named && strstr(Last,"ev=gone id=1"),"narration removes the plate");
 Pen button{490,14,22,11,0xffffff,0x2000000};
 for (int i=0;i<2;i++){
   for (int face=0;face<2;face++){
     ctx.stack[2]=i*2+face+1;ctx.stack[3]=(uintptr_t)word;button.ink=mode.page.inks[face];
     Check(Place(&ctx,button,word,0x35a89417) && ctx.stack[3]!=(uintptr_t)word,"both button faces are blank");
   }
   Check(buttons==i+1 && !highlighted,"two equal labels keep separate hit areas");
 }
 Check(strstr(Last,"role=choice id=11 x=490 y=231")!=nullptr,"second button starts on the second band");
 OnEvent(ConsoleClear);
 Check(buttons==2,"clearing the background message leaves both active buttons");
 OnEvent(SelectOn,1);Check(strstr(Last,"focus id=11 color=fc9b2f")!=nullptr,"the active button has its own color");
 OnEvent(SelectOff,1);Check(buttons==2 && strstr(Last,"focus id=11 color=off"),"moving the cursor never dismisses a menu");
 OnEvent(HistoryClear);
 Check(history && !buttons,"a new log page takes over");
 Pen log{147,34,24,12,0xffffff,0x2000000};
 Check(Place(&ctx,log,word,0) && used==1 && !shown,"keep local draw until the entry moves");
 OnEvent(Move,0,680);
 Check(!used && shown==1 && strstr(Last,"role=log id=100 x=147 y=714"),"first entry is anchored at the bottom");
 Place(&ctx,log,word,0);log.y=69;Place(&ctx,log,word,0);
 OnEvent(Move,0,-54);
 Check(shown==2 && strstr(Last,"role=log id=101 x=147 y=15") && strstr(Last,"crop=19"),"drop invisible row, crop partial row");
 Apply({});
 Check(shown==2,"revocation cannot remove text before the blank surface is released");
 OnEvent(HistoryClear);
 Check(!shown && !history,"native redraw replaces all pending and visible rows");
 mode.hide=false;
 Apply(mode);OnEvent(HistoryClear);ctx.stack[3]=(uintptr_t)word;
 Check(Place(&ctx,log,word,0) && ctx.stack[3]==(uintptr_t)word && !used,"read mode leaves the game text intact");
 OnEvent(Recover);Apply({});
}
// draw.engineBody (MajiroBody.h): the message's pieces are drawn as blanks and each character's place is told
static std::vector<std::string> Lines;
static int Screen[17] = {1024, 768}, Small[17] = {600, 40}, Font[32]{};
static bool Draw(const char *piece, int x, int y, int *dest = Screen, uintptr_t ret = 0) {
 Font[18] = x; Font[19] = y; Font[10] = 24; Font[11] = 12; Font[13] = 0xffeedd;
 hook_context c{}; c.stack[0] = ret ? ret : processStartAddress + 0x1a2a0; c.stack[1] = (uintptr_t)Font; c.stack[2] = (uintptr_t)dest; c.stack[3] = (uintptr_t)piece; c.stack[5] = 1;
 MajiroMessage::Piece(&c); return c.stack[3] != (uintptr_t)piece;
}
static std::string Painted;
static int __cdecl StringDraw(void *font, void *, const char *piece, void *, uintptr_t) { char at[32]; sprintf_s(at, "@%d,%d", ((int *)font)[18], ((int *)font)[19]); Painted += piece; Painted += at; return 0; }
// the engine's own 「this page changed」, and a sprite of its list
static std::string Composed;
static void __cdecl Invalidate(uintptr_t page, int *rect) { char at[64]; sprintf_s(at, "%dx%d(%d,%d,%d,%d)", ((int *)page)[0], ((int *)page)[1], rect[0], rect[1], rect[2], rect[3]); Composed += at; }
// The scripts draw a line on a page nothing shows and copy it (with its outline) onto one that is shown. Closed GAME, Strawberry Feels
static int __cdecl FitsBoth(uintptr_t, int *, uintptr_t, int *) { return 0; }
static int __cdecl PixelDraw(void *font, void *page, const char *piece, void *, uintptr_t) {
 const int *f = (const int *)font, *p = (const int *)page; unsigned *bits = *(unsigned **)((char *)page + 0x28);
 for (int y = 0; y < f[10]; y++) for (int x = 0; x < (int)strlen(piece) * f[11]; x++) bits[(f[19] + y) * p[0] + f[18] + x] = 2; return 0; }
static int Asked; static void __cdecl WideFont(const void *, const char *one, int widths, int *size) { Asked += widths + 1; size[0] = strlen(one) == 2 ? 40 : 20; size[1] = 24; }
static void Fresh() { MajiroBody::Said.clear(); MajiroBody::LogAt = 0; }
static void Copying(int *sprite, int *shownBy) {
 static std::vector<unsigned> ink(400 * 100), window(400 * 100, 7u); static int hidden[17] = {400, 100, 1600}, shown[17] = {400, 100, 1600};
 *(unsigned **)((char *)hidden + 0x28) = ink.data(); *(unsigned **)((char *)shown + 0x28) = window.data();
 sprite[0] = (int)shown; sprite[1] = sprite[2] = 0; sprite[3] = 400; sprite[4] = 100; sprite[0x3ac / 4] = sprite[0x3c / 4] = 0; sprite[6] = 200; sprite[7] = 600;
 MajiroLayers::ClipOriginal = FitsBoth; MajiroLayers::ChangeOriginal = Invalidate; MajiroLayers::OnCopy = MajiroBody::OnCopy; MajiroLayers::OnChange = MajiroBody::OnChange;
 // what a copy of the scripts is: both pages fitted, the picture blended, the change told
 auto copy = [&](int sx, int sy, int w, int h, int dx, int dy, unsigned color) {
  int from[4] = {sx, sy, w, h}, to[4] = {dx, dy, w, h}; if (MajiroLayers::ClipHook((uintptr_t)hidden, from, (uintptr_t)shown, to)) return;
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) window[(dy + y) * 400 + dx + x] = color;
  MajiroLayers::ChangeHook((uintptr_t)shown, to); };
 auto count = [&](unsigned color) { int n = 0; for (unsigned p : window) n += p == color; return n; };
 const char *line = "\x89\xc4\x81\x42"; InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::Clear(); Lines.clear();
 (Fresh(), MajiroBody::Message(line)); Check(!Draw(line, 20, 10, hidden) && MajiroBody::Page.empty(), "a page that was never copied has no known place: the game's");
 copy(0, 0, 400, 60, 0, 30, 9); Check(count(9) == 400 * 60, "a line the reader does not have is copied as ever");
 std::fill(window.begin(), window.end(), 7u); MajiroBody::Clear(); Lines.clear();
 (Fresh(), MajiroBody::Message(line)); Check(!Draw(line, 20, 10, hidden) && Lines.size() == 1 && Lines[0].find("body=") != std::string::npos && Lines[0].find("canvas=1024,768 size=24 color=ffddeeff pen=220,640,24;244,640,24") != std::string::npos, "its place is where the copy ends up; the engine keeps its real glyphs");
 copy(10, 0, 40, 60, 10, 30, 8); copy(10, 0, 80, 60, 10, 30, 9);
 Check(count(7) == 400 * 100 && MajiroBody::Copied.size() == 1, "the copy is left out as it is typed, the window keeps its own picture");
 copy(300, 70, 20, 20, 300, 80, 5); Check(count(5) == 400, "a copy of a part without the line goes through");
 InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack();
 Check(count(9) == 80 * 60 && Lines.back().find("restored=") != std::string::npos, "the hide off: the line is back as the scripts made it");
 // the hide on again with the line still there (the learning mode off and on): out at once, and the reader is told it again
 auto body = [&] { int n = 0; for (auto &l : Lines) n += l.find(" body=") != std::string::npos; return n; };
 for (int i = 0; i < 2; i++) {
  Lines.clear(); InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::TakeBack();
  Check(count(7) == 400 * 100 - 400 && body() == 1 && Lines[0].find("at=0 canvas=1024,768 size=24 color=ffddeeff pen=220,640,24;244,640,24") != std::string::npos, "the hide on again: the line on the page is taken back at once and said again");
  InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(count(9) == 80 * 60 && count(7) == 400 * 100 - 400 - 80 * 60, "and given back again, as often as the player wants");
 }
 // a line the game drew itself while the hide was off, typed in two steps, the speaker on the same page
 MajiroBody::Clear(); copy(0, 0, 400, 60, 0, 30, 7); std::fill(window.begin(), window.end(), 7u); Lines.clear(); Fresh(); const char *named = "\x94\xfc\x97\xa2\x81\x40\x81\x75\x89\xc4\x81\x42";
 MajiroBody::Message(named); Draw("\x94\xfc\x97\xa2", 200, 10, hidden, processStartAddress + 0x1f559); Check(!Draw("\x81\x75\x89\xc4\x81\x42", 20, 10, hidden) && Lines.empty(), "off: the game draws, nobody is told");
 copy(0, 0, 60, 60, 0, 30, 6); copy(0, 0, 300, 60, 0, 30, 9); Check(count(9) == 300 * 60, "off: the copies are the game's");
 InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::TakeBack(); Check(count(9) > 40 * 20 && count(9) < 60 * 30 && window[42 * 400 + 210] == 9 && window[42 * 400 + 30] == 7 && body() == 1, "the hide on: the line the game had drawn is taken over, its speaker stays");
 InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(count(9) == 300 * 60, "and is whole again when it goes off");
 std::fill(window.begin(), window.end(), 3u); Lines.clear(); InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::TakeBack(); Check(count(3) == 400 * 100 && Lines.empty(), "something else stands on the page now: it is not touched, nothing is said");
 InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::Clear(); std::fill(window.begin(), window.end(), 7u);
 // drawn on the shown page itself
 MajiroBody::Draw = (uintptr_t)&PixelDraw; for (int off = 0; off < 2; off++) {
  Lines.clear(); Fresh(); InterlockedExchange(&MajiroBody::Hide, off ? 0 : 1); MajiroBody::Message(line);
  if (Draw(line, 20, 10, shown) == !!off) Check(false, "drawn as blanks only while it is hidden"); if (off) PixelDraw(Font, shown, line, nullptr, 0);
  if (!off) { Check(count(7) == 400 * 100, "hidden: blanks"); InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); }
  Check(count(2) == 48 * 24, "the game's line"); Lines.clear(); InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::TakeBack();
  Check(count(7) == 400 * 100 && body() == 1, "a line drawn on the shown page is taken back at once too"); InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(count(2) == 48 * 24, "and given back");
  // MeguLit is started again: a new bridge knows nothing of the page
  InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::TakeBack(); Lines.clear(); MajiroBody::Renew(); MajiroBody::Return(); Check(body() == 1 && count(7) == 400 * 100, "a new bridge is told the page that is left out");
  InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); MajiroBody::Clear(); std::fill(window.begin(), window.end(), 7u);
 }
 MajiroBody::Draw = (uintptr_t)&StringDraw;
 // a message drawn before its page stands in its place: the line drawn anew when the player leaves the backlog (S42), the first of a scene
 {
  static std::vector<unsigned> late(1024 * 100); static int page[17] = {1024, 100, 4096}; *(unsigned **)((char *)page + 0x28) = late.data(); std::fill(late.begin(), late.end(), 7u);
  const uintptr_t proc = processStartAddress + 0x1f559; const char *full = "\x81\x79\x94\xfc\x81\x7a\x81\x75\x89\xc4\x81\x42", *part = "\x81\x75\x89\xc4\x81\x42", *old = "\x90\xc2\x81\x42";
  auto lines = [&](unsigned color) { int n = 0; for (unsigned p : late) n += p == color; return n; };
  auto place = [&](int *of, int x, int y) { sprite[0] = (int)of; sprite[3] = 1024; sprite[6] = x; sprite[7] = y; };
  auto game = [&](const char *text, int x, int y) { const bool out = Draw(text, x, y, page, proc); if (!out) PixelDraw(Font, page, text, nullptr, 0); return out; };
  auto look = [] { if (MajiroBody::Due) MajiroBody::Settle(); if (MajiroBody::Shows) MajiroBody::TakeBack(); }; // Return, without a game thread
  MajiroBody::Draw = (uintptr_t)&PixelDraw; MajiroBody::ByRow = true; MajiroBody::Clear(); Fresh(); Lines.clear(); InterlockedExchange(&MajiroBody::Hide, 1);
  place(nullptr, 0, 600); MajiroBody::Message(full); MajiroBody::Message(part); Check(!game(part, 30, 10) && lines(2) == 72 * 24 && !body(), "its page is not shown yet: the game draws it, nothing is said");
  look(); Check(lines(2) == 72 * 24 && !body(), "still not shown: the game's"); place(page, 0, 600); look(); Check(!body(), "seen there once: it may be sliding in");
  look(); Check(body() == 1 && lines(7) == 1024 * 100 && Lines.back().find("pen=30,610,24") != std::string::npos, "the first line of a scene is taken over once its page stays");
  // the backlog on the same page, then the line again: a pass on a page nothing shows, the whole message once more, the page not in its place
  MajiroBody::Clear(); std::fill(late.begin(), late.end(), 7u); Lines.clear(); place(page, 40, 200);
  MajiroBody::Message(full); MajiroBody::Message(part); Check(!game(part, 30, 10), "the last line's row"); MajiroBody::Message(old); Check(!game(old, 30, 40), "and the one above"); for (int i = 0; i < 3; i++) look(); Check(!body() && !MajiroBody::Due, "the backlog is open: its rows stay the game's");
  std::fill(late.begin(), late.end(), 7u); place(nullptr, 0, 0); MajiroBody::Message(full); MajiroBody::Message(part); game(part, 30, 10);
  std::fill(late.begin(), late.end(), 7u); place(page, 0, 0); MajiroBody::Message(full); MajiroBody::Message(part); game(part, 30, 10); Check(!body(), "back from it, the page not in its place yet");
  place(page, 0, 600); look(); Check(body() == 1 && lines(7) == 1024 * 100 && Lines.back().find("pen=30,610,24") != std::string::npos, "back in the dialogue the line is taken back where it stands");
  InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(lines(2) == 72 * 24, "and given back when the hide goes off");
  // a page of two messages: the first is drawn before the page shows, the second as it does (back from the backlog of an older game), or both before
  MajiroBody::ByRow = false; const char *one = "\x8f\x48\x82\xcc\x8a\x43", *two = "\x82\xf0\x8c\xa9\x82\xe9\x81\x42";
  MajiroBody::LogAt = 0;
  for (int pass = 0; pass < 3; pass++) {
   MajiroBody::Clear(); std::fill(late.begin(), late.end(), 7u); InterlockedExchange(&MajiroBody::Hide, 1); Lines.clear(); place(pass ? nullptr : page, 0, 600);
   MajiroBody::Message(one); const bool first = game(one, 30, 10); if (pass == 1) place(page, 0, 600);
   MajiroBody::Message(two); const bool second = game(two, 30, 40); if (!pass) { Check(first && second && body() == 2, "both left out as they are drawn"); continue; }
   place(page, 0, 600); look(); look(); size_t a = 0, b = 0;
   for (size_t i = 0; i < Lines.size(); i++) { if (Lines[i].find("body=") == std::string::npos) continue; if (Lines[i].find("pen=30,610,") != std::string::npos) a = i + 1; if (Lines[i].find("pen=30,640,") != std::string::npos) b = i + 1; }
   Check(a && b > a && body() == 2 && lines(7) == 1024 * 100, pass == 1 ? "the second comes as the page shows: both are taken over, in order" : "both wait for the page and are taken over together");
   InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(lines(2) == (72 + 96) * 24, "and both are given back");
  }
  MajiroBody::ByRow = true;
  // the same with a page that is copied onto the shown one (Closed GAME): drawn before any copy, typed in two copies, drawn twice
  MajiroBody::Clear(); Fresh(); Lines.clear(); InterlockedExchange(&MajiroBody::Hide, 1); sprite[0] = (int)shown; sprite[3] = 400; sprite[6] = 200; sprite[7] = 600;
  for (auto &c : MajiroLayers::Copies) c = {};
  for (int pass = 0; pass < 2; pass++) {
   std::fill(window.begin(), window.end(), 7u); MajiroBody::Message(full); MajiroBody::Message(part); if (pass) for (auto &c : MajiroLayers::Copies) c = {};
   Check(!Draw(part, 20, 10, hidden, proc), "never copied yet: the game's"); copy(10, 0, 40, 60, 10, 30, 9); copy(10, 0, 120, 60, 10, 30, 9);
  }
  look(); look(); Check(body() == 1 && count(7) == 400 * 100 && Lines.back().find("pen=220,640,24") != std::string::npos, "taken over from the page it was copied to");
  copy(10, 0, 120, 60, 10, 30, 9); Check(count(7) == 400 * 100, "and a later copy of it is left out");
  InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(count(9) == 120 * 60, "and given back as the scripts made it"); std::fill(window.begin(), window.end(), 7u);
  // the same while it is typed: only its first character was copied when the page is found
  MajiroBody::Clear(); Fresh(); Lines.clear(); InterlockedExchange(&MajiroBody::Hide, 1); for (auto &c : MajiroLayers::Copies) c = {};
  MajiroBody::Message(full); MajiroBody::Message(part); Draw(part, 20, 10, hidden, proc); copy(10, 0, 34, 60, 10, 30, 9); look(); look();
  Check(body() == 1 && count(7) == 400 * 100, "a line taken over while it is typed: what stands there is left out at once, not when the last character is there");
  copy(44, 0, 60, 60, 44, 30, 9); Check(count(7) == 400 * 100, "and the characters that follow never show");
  InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(count(9) == 94 * 60, "given back, all of it is there"); std::fill(window.begin(), window.end(), 7u);
  MajiroBody::ByRow = false; MajiroBody::Clear(); sprite[0] = (int)shown; sprite[3] = 400; sprite[6] = 200; sprite[7] = 600;
 }
 MajiroBody::Draw = (uintptr_t)&StringDraw;
 // a font wider than it is high (Closed GAME): the tail of a line stands further right than its size says
 { MajiroBody::Measure = (uintptr_t)&WideFont; Asked = 0;
  InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::Clear(); Fresh(); std::fill(window.begin(), window.end(), 7u); Lines.clear(); const char *three = "\x81\x75\x89\xc4\x81\x76"; for (auto &c : MajiroLayers::Copies) c = {}; MajiroLayers::Remember((uintptr_t)hidden, (uintptr_t)shown, 0, 30);
  MajiroBody::Message(three); Draw(three, 20, 10, hidden); Check(Asked == 3 && Lines.size() == 1 && Lines[0].find("pen=220,640,40;260,640,40;300,640,40") != std::string::npos, "each character stands where the font's own widths put it");
  copy(102, 0, 38, 60, 102, 30, 9); Check(count(9) == 0, "the copy of the last character alone is left out");
  InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); MajiroBody::Clear(); MajiroBody::Measure = 0; std::fill(window.begin(), window.end(), 7u); }
 // the page is copied somewhere else (the backlog, a page of its own): not the place that was said
 InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::Clear(); std::fill(window.begin(), window.end(), 7u); Fresh(); MajiroBody::Message(line); Draw(line, 20, 10, hidden); copy(0, 0, 400, 60, 0, 0, 3);
 Check(count(3) == 400 * 60, "a copy to another place goes through"); copy(0, 0, 400, 60, 0, 30, 9); InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack();
 // a row from before the hide on the same page stays when the next one is hidden
 MajiroBody::Clear(); std::fill(window.begin(), window.end(), 7u); (Fresh(), MajiroBody::Message(line)); Draw(line, 20, 10, hidden, processStartAddress + 0x1f559);
 InterlockedExchange(&MajiroBody::Hide, 1); (Fresh(), MajiroBody::Message(line)); Draw(line, 20, 40, hidden); copy(0, 0, 400, 70, 0, 30, 9);
 Check(count(9) > 40 * 20 && count(9) < 60 * 30 && window[42 * 400 + 30] == 9 && window[80 * 400 + 30] == 7, "a row the reader never had stays the game's inside the same copy");
 MajiroBody::Clear(); MajiroLayers::OnCopy = nullptr; MajiroLayers::OnChange = nullptr; MajiroLayers::ClipOriginal = nullptr; MajiroLayers::ChangeOriginal = nullptr;
 sprite[0] = (int)shownBy;
}
static void Layers() {
 static int page[17] = {1024, 768}, box[17] = {900, 200}, plate[17] = {300, 47}, sprites[3][0x62c / 4] = {}; static int *list = sprites[0];
 int *text = sprites[0], *whole = sprites[1], *name = sprites[2];
 auto put = [](int *s, int *of, int sx, int sy, int w, int h, int x, int y, int *next) { s[0] = (int)of; s[1] = sx; s[2] = sy; s[3] = w; s[4] = h; s[5] = (int)Screen; s[6] = x; s[7] = y; s[0x628 / 4] = (int)next; };
 put(text, page, 0, 0, 1024, 768, 0, 520, whole); put(whole, box, 0, 0, 900, 200, 60, 540, name); put(name, plate, 0, 0, 300, 47, 60, 500, nullptr);
 const char *line = "\x89\xc4\x81\x42"; auto said = [&](const char *places) { return Lines.size() && Lines.back().find(places) != std::string::npos; };
 MajiroLayers::Known = {(uintptr_t)&list, (uintptr_t)&Invalidate, 0, 0x1c}; MajiroBody::Draw = (uintptr_t)&StringDraw; MajiroBody::Odd = false; Lines.clear();
 (Fresh(), MajiroBody::Message(line)); Check(Draw(line, 100, 60, page) && said("canvas=1024,768 size=24 color=ffddeeff pen=100,580,24;124,580,24"), "a page of the screen's size that stands lower: the places are where the player sees them");
 Painted.clear(); Composed.clear(); InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack();
 Check(Painted == "\x89\xc4\x81\x42@100,60" && Composed == "1024x768(0,0,1024,768)", "the hide off: the line goes back on its own page, and the engine puts that page on the screen again");
 InterlockedExchange(&MajiroBody::Hide, 1);
 (Fresh(), MajiroBody::Message(line)); Check(Draw(line, 40, 20, box) && said("canvas=1024,768 size=24 color=ffddeeff pen=100,560,24"), "a page as large as the text window has its place too");
 (Fresh(), MajiroBody::Message(line)); Check(!Draw(line, 10, 10, plate), "the speaker's plate stays the game's");
 const char *said2 = "\x8f\x74\x81\x42\x89\xc4\x81\x42"; MajiroBody::Clear(); MajiroBody::Message(said2);
 Check(!Draw("\x8f\x74\x81\x42", 10, 10, plate) && Draw(line, 40, 20, box) && said("body=") && said("pen=100,560,24"), "and the line that follows the speaker on the plate is still left out");
 text[0x18 / 4] = text[0x1c / 4] = 100000; text[0x4c / 4] = 5; text[0x58 / 4] = 400; text[2] = 10; (Fresh(), MajiroBody::Message(line));
 Check(Draw(line, 100, 60, page) && said("pen=105,450,24"), "a sprite not shown yet: where the script puts it, from its own corner of the page");
 text[0x3ac / 4] = 1; (Fresh(), MajiroBody::Message(line)); Check(!Draw(line, 100, 60, page), "a turned or scaled one: its places are not known, the game draws");
 text[0] = 0; (Fresh(), MajiroBody::Message(line)); Check(!Draw(line, 100, 60, page), "a page nothing shows: the game draws");
 (Fresh(), MajiroBody::Message(line)); Check(Draw(line, 100, 600) && said("pen=100,600,24"), "the screen's own page is where it says");
 Copying(list, page);
 MajiroLayers::Known = {}; MajiroBody::Draw = 0; MajiroBody::Clear();
 // the two script functions, found by the names in their error messages
 std::vector<unsigned char> image(0x400, 0xcc); auto at = [&](size_t p, std::initializer_list<int> bytes) { for (int b : bytes) image[p++] = (unsigned char)b; };
 at(0x108, {0xa1, 0, 3, 0x40, 0, 0x85, 0xc0, 0x74, 0x0e, 0x3b, 0xc1, 0x74, 0x1f, 0x8b, 0x80, 0x28, 6, 0, 0, 0x85, 0xc0, 0x75, 0xf2, 0x68, 1, 2, 0x40, 0}); at(0x13b, {0x8b, 0x41, 0x54, 3, 0x41, 0x4c});
 at(0x150, {0x68, 0x21, 2, 0x40, 0}); at(0x60, {0x68, 0x41, 2, 0x40, 0}); at(0x80, {0xe8, 0xab, 0xff, 0xff, 0xff, 0x83, 0xc4, 0x10, 0x85, 0xc0, 0x75, 0x30, 0x8b, 0x76, 0x1c}); at(0x1a0, {0x50, 0x56, 0xe8, 0x99, 0xfe, 0xff, 0xff, 0x6a, 0, 0xe8});
 image[0x200] = image[0x220] = image[0x240] = 0; strcpy_s((char *)&image[0x241], 0x1f, "grp_copy : "); strcpy_s((char *)&image[0x201], 0x1f, "sprite_get_pos_x : "); strcpy_s((char *)&image[0x221], 0x1f, "invalidate_rect : ");
 auto found = MajiroLayers::Find(image.data(), 0x400000, 0x20, 0x1f0, image.size()); Check(found.list == 0x400300 && found.invalidate == 0x400040 && found.clip == 0x400030 && found.alpha == 0x1c, "the sprites and the redraw are found by name");
 image[0x116] = 0x24; Check(!MajiroLayers::Find(image.data(), 0x400000, 0x20, 0x1f0, image.size()).list, "another list: off");
}
static void Body() {
 static int *root = Screen; const uintptr_t proc = processStartAddress + 0x1f559;
 InterlockedExchange(&MajiroMessage::On, 0); MajiroBody::Root = (uintptr_t)&root; Keep = &Lines;
 // 美里　「春の風。」
 const char *said = "\x94\xfc\x97\xa2\x81\x40\x81\x75\x8f\x74\x82\xcc\x95\x97\x81\x42\x81\x76", *name = "\x94\xfc\x97\xa2", *line = "\x81\x75\x8f\x74\x82\xcc", *rest = "\x95\x97\x81\x42\x81\x76";
 MajiroBody::Message(said);
 Check(!Draw(line, 100, 600) && Lines.empty(), "not asked for: the game draws its text");
 InterlockedExchange(&MajiroBody::Hide, 1);
 Check(!Draw(line, 100, 600), "asked for in the middle of a message: it stays whole");
 MajiroBody::Message(said);
 Check(!Draw(name, 100, 560), "the speaker stays the game's");
 Check(Draw(line, 100, 600) && Lines.size() == 1 && Lines[0].find("at=0 canvas=1024,768 size=24 color=ffddeeff pen=100,600,24;124,600,24;148,600,24 text=\xe3\x80\x8c\xe6\x98\xa5\xe3\x81\xae") != std::string::npos, "a piece is blank for the game and said with its places");
 Check(Draw(rest, 100, 640) && Lines.size() == 2 && Lines[1].find("at=3 ") != std::string::npos, "the next row goes on where the last one ended");
 Check(Draw(line, 100, 600) && Lines.size() == 2, "a row painted again stays blank and is not said twice");
 Check(!Draw("\x82\xcd\x82\xa2", 400, 300) && Lines.size() == 2, "a caption that is no part of the message is the game's");
 Check(!Draw("\x8f\x74\x82\xcc", 300, 200) && !Draw(line, 100, 100) && Lines.size() == 2, "an option or a log row with words of the message is the game's");
 MajiroBody::Message("\x8a\x43\x81\x42");
 for (int i = 0; i < 2; i++) { const char *one[] = {"\x8a\x43", "\x81\x42"}; Check(Draw(one[i], 100 + 24 * i, 680, Screen, proc), "proc's own call, one character at a time"); }
 Check(Lines.size() == 4 && Lines[3].find("at=1 ") != std::string::npos && Lines[3].find("cleared") == std::string::npos, "a page keeps its earlier message while the next one goes below it");
 hook_context event{}; event.stack[1] = MajiroRows::ConsoleClear; MajiroRows::Event(&event, nullptr, nullptr, nullptr);
 Check(Lines.size() == 5 && Lines[4].find("cleared=") != std::string::npos, "the script's clear ends the page");
 MajiroRows::Event(&event, nullptr, nullptr, nullptr); Check(Lines.size() == 5, "an empty page is not ended again");
 Check(Draw("\x8a\x43\x81\x42", 100, 600) && Lines.size() == 6 && Lines[5].find("at=0 ") != std::string::npos, "the same message painted after a clear is said again");
 MajiroBody::Message("\x89\xc4\x81\x42");
 Check(Draw("\x89\xc4\x81\x42", 100, 600) && Lines.size() == 8 && Lines[6].find("cleared=") != std::string::npos, "another message in the same place: the old one leaves first");
 // the text window put away with its line on it (CONSOLE_OFF; its CONSOLE_CLS came first when the line was read), and back
 const auto event2 = [](uint32_t code) { hook_context e{}; e.stack[1] = code; MajiroRows::Event(&e, nullptr, nullptr, nullptr); };
 Lines.clear(); event2(MajiroRows::ConsoleOff); event2(MajiroRows::ConsoleOff);
 Check(Lines.size() == 1 && Lines[0].find("window=0") != std::string::npos, "the window is put away: said once, its page is not cleared");
 event2(MajiroRows::ConsoleOn); event2(MajiroRows::ConsoleOn);
 Check(Lines.size() == 2 && Lines[1].find("window=1") != std::string::npos && Draw("\x89\xc4\x81\x42", 100, 600) && Lines.size() == 2, "the window is back with the same line, still left out");
 event2(MajiroRows::ConsoleOff); MajiroBody::Message("\x89\xc4\x81\x42");
 Check(Draw("\x89\xc4\x81\x42", 100, 600) && Lines.size() == 6 && Lines[3].find("cleared=") != std::string::npos && Lines[4].find("body=") != std::string::npos && Lines[5].find("window=1") != std::string::npos, "a script that draws the line anew for its return");
 event2(MajiroRows::ConsoleClear); Lines.clear(); event2(MajiroRows::ConsoleOff); event2(MajiroRows::ConsoleOn);
 Check(Lines.empty(), "a window without a line on it says nothing");
 MajiroBody::Message("\x89\xc4\x81\x42"); Draw("\x89\xc4\x81\x42", 100, 600);
 Lines.clear(); MajiroBody::Message("\x89\xc4\xf0\x40"); Check(!Draw("\x89\xc4\xf0\x40", 100, 640) && Lines.empty(), "a message with a character only the game's font has stays the game's");
 MajiroBody::Message("\x89\xc4\x81\x42");
 Check(!Draw("\x89\xc4\x81\x42", 0, 0, Small) && Lines.size() == 1 && Lines[0].find("600x40") != std::string::npos, "a surface with no known place on the screen: the game draws, the size is noted");
 // a later build: proc takes a message and comes back with what is left of it for every row
 MajiroBody::ByRow = true; Lines.clear(); MajiroBody::Message(said); MajiroBody::Message("\x81\x75\x8f\x74\x82\xcc\x95\x97\x81\x42\x81\x76");
 Check(Draw(line, 100, 600), "its first row"); MajiroBody::Message(rest);
 Check(Draw(rest, 100, 640) && Lines.size() == 3 && Lines[2].find("at=3 ") != std::string::npos, "its next row belongs to the same message");
 MajiroBody::ByRow = false;
 // the hide is withdrawn: every blanked piece is drawn by the game's own function again
 Painted.clear(); MajiroBody::Draw = (uintptr_t)&StringDraw; MajiroBody::Message("\x8a\x43\x81\x42"); Draw("\x8a\x43\x81\x42", 100, 600);
 InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack();
 Check(Painted == "\x8a\x43\x81\x42@100,600" && Lines.back().find("restored=") != std::string::npos, "the hide off: the line on the page is drawn again at once");
 Painted.clear(); MajiroBody::GiveBack(); Check(Painted.empty(), "once");
 InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::Message("\x89\xc4\x81\x42"); Draw("\x89\xc4\x81\x42", 100, 600); MajiroBody::Clear();
 InterlockedExchange(&MajiroBody::Hide, 0); MajiroBody::GiveBack(); Check(Painted.empty(), "a page the script has cleared stays cleared");
 InterlockedExchange(&MajiroBody::Hide, 1); MajiroBody::Draw = 0;
 Layers();
 // the backlog: rows the player has read, drawn through proc in other places
 Fresh(); MajiroBody::Clear(); const char *one = "\x89\xc4\x81\x42", *two = "\x8a\x43\x81\x42", *before = "\x90\xc2\x81\x42", *named = "\x94\xfc\x97\xa2\n\x8a\x43\x81\x42";
 MajiroBody::Message(one); Check(Draw(one, 100, 600), "a line"); MajiroBody::Message(two); Check(Draw(two, 100, 600), "the next one"); Lines.clear();
 MajiroBody::Message(named); Check(!Draw("\x94\xfc\x97\xa2", 60, 400) && !Draw(two, 60, 440), "the backlog's row of it, the speaker joined to it, is the game's");
 MajiroBody::Message(one); Check(!Draw(one, 60, 300), "and the row above"); MajiroBody::Message(before); Check(!Draw(before, 60, 200) && Lines.empty(), "and one from before the hide that comes with them");
 MajiroBody::Message(two); Check(Draw(two, 100, 600), "back in the dialogue the line is left out again");
 MajiroBody::Message(one); Check(Draw(one, 100, 600), "a line that is said twice too");
 Fresh();
 root = nullptr; MajiroBody::Message("\x89\xc4\x81\x42"); Check(!Draw("\x89\xc4\x81\x42", 100, 600), "no screen to measure against: nothing is hidden");
 InterlockedExchange(&MajiroBody::Hide, 0); Keep = nullptr;
 // call root() ; mov [ebp+44h],eax   and   root: mov eax,[43000c] ; ret
 std::vector<unsigned char> code(0x200, 0xcc); const unsigned char call[] = {0xe8, 0x3b, 0, 0, 0, 0x89, 0x45, 0x44}, get[] = {0xa1, 0x0c, 0x01, 0x40, 0, 0xc3};
 memcpy(&code[0x20], call, sizeof call); memcpy(&code[0x60], get, sizeof get);
 Check(MajiroBody::FindRoot(code.data(), 0x400000, 0, code.size(), code.size()) == 0x40010c, "the screen's surface is found by the font object's own setup");
 memcpy(&code[0xa0], call, sizeof call); memcpy(&code[0xe0], get, sizeof get); code[0xe1] = 0x10;
 Check(!MajiroBody::FindRoot(code.data(), 0x400000, 0, code.size(), code.size()), "two candidates: off");
}
// the bridge was restarted: its hooks are gone, engine detection runs again in the same process
static void NewBridge() {
 wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; GetTempPathW(MAX_PATH, tmp);
 swprintf_s(file, L"%sMeguLit", tmp); CreateDirectoryW(file, nullptr); swprintf_s(file, L"%sMeguLit\\draw", tmp); CreateDirectoryW(file, nullptr);
 swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
 const wchar_t text[] = L"\xfeff#cfg roles=1 embed=0 zh=1 srcHide=1 body=1 majiroMessage=1\r\n"; FILE *f = nullptr; _wfopen_s(&f, file, L"wb"); if (f) { fwrite(text, 1, sizeof text - 2, f); fclose(f); }
 static int *root = Screen; const char *line = "\x89\xc4\x81\x42";
 MajiroRows::installed = false; MajiroRows::site.events = 0x100; MajiroBody::Root = (uintptr_t)&root;
 Names.clear(); MajiroMessage::ReadControl();
 Check(Names == "MajiroProc MajiroEvent ", "asked for: the message's and the script's hooks go in");
 MajiroMessage::ReadControl(); Check(Names == "MajiroProc MajiroEvent ", "they are in once while the bridge stays");
 MajiroBody::Message(line); strcpy_s(MajiroMessage::Current, line); Check(Draw(line, 100, 600), "the message is hidden");
 Names.clear(); MajiroMessage::Arm(processStartAddress);
 Check(!Draw(line, 100, 600), "a new bridge: the last message's characters are not blanked in later ones");
 MajiroMessage::ReadControl(); Check(Names == "MajiroProc MajiroEvent ", "a new bridge: both hooks go in again");
 MajiroBody::Message(line); Check(Draw(line, 100, 600), "a new bridge: the next message is hidden again");
 // the skip key is held (body=0) and let go (body=1): the hide is back as fast as a player sees it. Written right after a look, so a slow watch shows its whole wait
 auto ask = [&](int body) { char a[128]; const int n = sprintf_s(a, "#cfg roles=1 embed=0 zh=1 srcHide=1 body=%d majiroMessage=1\r\n", body); wchar_t w[129] = {0xfeff}; for (int i = 0; i < n; i++) w[i + 1] = a[i];
  for (;; Sleep(1)) if (FILE *f = _wfsopen(file, L"wb", _SH_DENYNO)) { fwrite(w, 2, n + 1, f); fclose(f); return; } };
 auto until = [](LONG hide) { const ULONGLONG from = GetTickCount64(); while (MajiroBody::Hide != hide && GetTickCount64() - from < 5000) Sleep(1); return GetTickCount64() - from; };
 MajiroBody::Clear(); CloseHandle(CreateThread(nullptr, 0, MajiroMessage::Watch, nullptr, 0, nullptr)); ULONGLONG best = 5000;
 for (int i = 0; i < 4; i++) { ask(0); until(0); ask(1); const ULONGLONG took = until(1); if (took < best) best = took; }
 printf("  the skip key let go: hidden again after %llu ms\n", best); Check(best < 120, "the skip key let go: the line is MeguLit's again at once");
 DeleteFileW(file);
}
int main() {
 Shared.embedtps[0].use = true; // the host hides this game's dialogue
 All("not armed");
 MajiroMessage::Image = processStartAddress; MajiroMessage::Message.ok = true; MajiroMessage::Message.ret = 0x1f559;
 InterlockedExchange(&MajiroMessage::Ready, 1);
 All("armed, majiroMessage=0");
 Check(Hooked == 0, "switch off: no hook beyond upstream's");
 // switched on, but the host is not hiding: still nothing
 InterlockedExchange(&MajiroMessage::On, 1); Shared.embedtps[0].use = false;
 All("on, the host not hiding");
 // switched on and hiding: a piece that is no part of the current message is left alone
 Shared.embedtps[0].use = true; strcpy_s(MajiroMessage::Current, "\x96\x6c\x82\xcd\x83\x5e\x83\x4e\x83\x56\x81\x5b\x82\xcc");
 {
  const char *other = "\x82\xcd\x82\xa2"; hook_context c{}; c.stack[0] = processStartAddress + 0x1a2a0; c.stack[3] = (uintptr_t)other;
  MajiroMessage::Piece(&c); Check(c.stack[3] == (uintptr_t)other, "on: a piece that is no part of the message is the engine's own");
  const char *part = "\x83\x5e\x83\x4e\x83\x56"; hook_context d{}; d.stack[0] = processStartAddress + 0x1a2a0; d.stack[3] = (uintptr_t)part;
  MajiroMessage::Piece(&d); Check(d.stack[3] != (uintptr_t)part && !strcmp((const char *)d.stack[3], "\x81\x40\x81\x40\x81\x40"), "on: a piece of the message gets as many wide blanks");
  const char *trail = "\x5e\x83\x4e"; hook_context e{}; e.stack[0] = processStartAddress + 0x1a2a0; e.stack[3] = (uintptr_t)trail;
  MajiroMessage::Piece(&e); Check(e.stack[3] == (uintptr_t)trail, "on: a match that starts inside a character is no match");
 }
 SurfaceRows();
 Body();
 NewBridge();
 printf("Majiro message and surfaces: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Softpal's dialogue taken out of its text sprite, at the game's own places (PalBody.h), no game: which picture is the dialogue, what is
// left in it, and the records said for a line with a reading, two rows, larger characters, an outline pass and a sprite placed later.
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
static bool host_connected = true;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#include "../PalBody.h"
#include "../EngineBodyThread.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); for (auto &l : Logs) printf("  %s\n", l.c_str()); } }
static bool Said(const char *line) { for (auto &l : Logs) if (l == line) return true; return false; }
static PalBody::Page P;
// the game: a routine that draws a string into a sprite, called with its return address on the stack
struct Glyph { long x, y, size; const char *text; };
struct Sprite {
  enum { W = 400, H = 120 }; uintptr_t id; std::vector<PalBody::Pixel> px; bool known = true; int visible = -1; long x = 200, y = 520;
  explicit Sprite(uintptr_t n) : id(n), px(W * H, 0x01020304) {}
  bool text() const { for (auto p : px) if (p != 0x01020304) return true; return false; }
  void transaction(const uintptr_t *stack, const std::vector<Glyph> &all, long miss = 0) {
    P.locked(1, stack);
    for (const Glyph &g : all) { P.glyph(px.data(), W, H, g.x, g.y, g.size, g.text); for (long r = 0; r < (g.size ? g.size : 20); r++) for (long c = 0; c < (g.size ? g.size : 20); c++) if (g.text[0] && g.text[0] != ' ') px[(g.y + r) * W + g.x + c + miss] = 0xffffffff; }
    P.unlocked(id, known, x, y, 1280, 720, visible);
  }
  void place(long nx, long ny) { known = true; if (P.placed(id, nx, ny)) P.repaint(px.data(), W, H); }
};
static uintptr_t Stack[8] = {0, 0, 0, 0, 0x1111, 0, 0, 0}; // [4]: the return address of the dialogue's call
static bool Line(Sprite &s, const std::vector<Glyph> &all, const std::vector<PalBody::Reading> &over = {}, long miss = 0) { std::fill(s.px.begin(), s.px.end(), 0x01020304); Stack[4] = 0x1111; const bool ours = P.line({1, &Stack[4], Stack[4]}, over); s.transaction(&Stack[2], all, miss); return ours; }
#define ROW " canvas=1280,720 size=26 color=- pen="
static int Ran = 0; static DWORD RanOn = 0; static void Work() { Ran++; RanOn = GetCurrentThreadId(); }
static DWORD WINAPI Pump(void *) { MSG m; PeekMessageW(&m, nullptr, 0, 0, PM_NOREMOVE); while (GetMessageW(&m, nullptr, 0, 0) > 0) DispatchMessageW(&m); return 0; }
int main() {
  Sprite box(7), menu(9);
  Check(!Line(box, {{0, 0, 26, "あ"}}) && box.text() && Logs.empty(), "off: the game draws");
  P.enable(true);
  P.other(); menu.transaction(&Stack[2], {{0, 0, 26, "名"}}); Check(menu.text() && Logs.empty(), "another call of the routine (the name, a choice) stays the game's");
  const std::vector<PalBody::Reading> sora = {{"そ", "ら"}};
  Check(Line(box, {{4, 0, 12, "そ"}, {30, 0, 12, "ら"}, {0, 14, 26, "宇"}, {2, 16, 26, "宇"}, {26, 14, 26, "宙"}, {52, 14, 26, "の"}, {0, 54, 26, "声"}}, sora), "the dialogue's call: the text stays as it is");
  Check(!box.text(), "its picture is left without the text, the outline's too");
  Check(Logs.size() == 2 && Said("ToMe_DRAWRUN engine=softpal ruby=1 at=0 n=2 text=そら"), "the reading belongs to the two characters under it");
  Check(Said("ToMe_DRAWRUN engine=softpal body=1 at=0" ROW "200,534,26;226,534,26;252,534,26;200,574,26 text=宇宙の声"), "each character once, at the sprite's place");
  // the hide goes off and on while the line stands
  Logs.clear(); Check(P.enable(false) && Said("ToMe_DRAWRUN engine=softpal restored=1"), "the hide goes off: the page goes, the sprite is owed its text");
  P.repaint(box.px.data(), Sprite::W, Sprite::H); Check(box.text() && !P.enable(false), "the line on screen is the game's again at once");
  Logs.clear(); Check(P.enable(true), "and on again"); P.repaint(box.px.data(), Sprite::W, Sprite::H); Check(!box.text() && Said("ToMe_DRAWRUN engine=softpal body=2 at=0" ROW "200,534,26;226,534,26;252,534,26;200,574,26 text=宇宙の声"), "the reader has it back");
  box.px[5] = 9; P.enable(false); P.repaint(box.px.data(), Sprite::W, Sprite::H); Check(box.px[5] == 9 && box.px[14 * Sprite::W + 3] == 0x01020304, "a sprite the game drew something else into is not touched"); P.enable(true);
  // a choice or a system window after a call for the dialogue that drew nothing
  Logs.clear(); P.line({1, &Stack[4], Stack[4]}, {}); Stack[4] = 0x2222; menu.px.assign(menu.px.size(), 0x01020304); menu.transaction(&Stack[2], {{0, 0, 26, "選"}}); Check(menu.text() && Logs.empty(), "another call on the same stack: not the dialogue");
  P.line({1, &Stack[4], Stack[4]}, {}); menu.transaction(&Stack[6], {{0, 0, 26, "選"}}); Check(Logs.empty(), "a sprite the caller draws after the routine came back: not the dialogue");
  P.line({2, &Stack[4], Stack[4]}, {}); menu.transaction(&Stack[2], {{0, 0, 26, "選"}}); Check(Logs.empty(), "another thread's: not the dialogue");
  // larger and smaller characters of one line
  Logs.clear(); Line(box, {{0, 14, 26, "う"}, {26, 14, 26, "そ"}, {52, 0, 40, "嘘"}, {92, 14, 26, "だ"}, {118, 14, 26, "！"}});
  Check(!box.text() && Said("ToMe_DRAWRUN engine=softpal body=3 at=0" ROW "200,534,26;226,534,26 text=うそ") && Said("ToMe_DRAWRUN engine=softpal body=3 at=2 canvas=1280,720 size=40 color=- pen=252,520,40 text=嘘") && Said("ToMe_DRAWRUN engine=softpal body=3 at=3" ROW "292,534,26;318,534,26 text=だ！"), "characters set smaller than one of the line are characters of the line: every one is said");
  Logs.clear(); Line(box, {{0, 0, 12, "う"}, {12, 0, 12, "そ"}, {0, 14, 26, "嘘"}}); Check(box.text() && Logs.size() == 1 && Said("ToMe_DRAWRUN engine=softpal cleared=3"), "small ones over the line that are no reading of it: the whole line stays the game's");
  Logs.clear(); Line(box, {{100, 0, 12, "そ"}, {112, 0, 12, "ら"}, {0, 14, 26, "声"}}, sora); Check(box.text() && Logs.empty(), "a reading over nothing: the same");
  // an outline drawn as a whole line first
  Line(box, {{0, 0, 26, "夜"}, {26, 0, 26, "の"}, {52, 0, 26, "海"}, {1, 1, 26, "夜"}, {27, 1, 26, "の"}, {53, 1, 26, "海"}}); Check(Logs.size() == 1 && Said("ToMe_DRAWRUN engine=softpal body=4 at=0" ROW "200,520,26;226,520,26;252,520,26 text=夜の海"), "the line is said once");
  Logs.clear(); Line(box, {{0, 0, 26, "あ"}, {26, 0, 26, "あ"}}); Check(Said("ToMe_DRAWRUN engine=softpal body=5 at=0" ROW "200,520,26;226,520,26 text=ああ"), "the same character twice is two characters");
  // the engine's picture codes
  Logs.clear(); Line(box, {{0, 0, 26, "あ"}, {26, 0, 26, "%0"}, {52, 0, 26, "ん"}}); Check(Said("ToMe_DRAWRUN engine=softpal body=6 at=0" ROW "200,520,26;252,520,26 text=あん"), "a heart between two characters is not a character of the line");
  Check(box.px[5] == 0x01020304 && box.px[30] != 0x01020304 && box.px[60] == 0x01020304, "it stays where the game drew it, the characters are gone");
  Logs.clear(); P.enable(false); P.repaint(box.px.data(), Sprite::W, Sprite::H); Check(box.px[5] != 0x01020304 && box.px[30] != 0x01020304 && box.px[60] != 0x01020304, "the hide goes off: the whole line is back"); P.enable(true);
  Line(box, {{0, 0, 26, "%0"}}); Check(box.text(), "a line of nothing but a heart is the game's"); Logs.clear();
  // what is not understood
  Logs.clear(); Line(box, {{0, 14, 26, "夜"}, {26, 14, 0, "。"}}); Check(box.text() && Logs.empty(), "a glyph of unknown size: the whole line is the game's");
  Logs.clear(); Line(box, {{0, 14, 26, "夜"}, {26, 14, 26, ""}}); Check(box.text() && Logs.empty(), "a glyph of unknown text: the same");
  Line(box, {{0, 14, 26, "夜"}}, {}, 200); Check(box.text() && Logs.empty(), "a picture that changes where no glyph stands is another kind of picture: left alone");
  // a sprite the game has not put anywhere yet
  box.known = false; Line(box, {{0, 14, 26, "夜"}}); Check(box.text() && Logs.empty(), "no place yet: nothing is hidden, nothing said at 0,0");
  menu.place(1, 1); Check(Logs.empty(), "another sprite's place is not its place"); box.place(200, 520); Check(!box.text() && Said("ToMe_DRAWRUN engine=softpal body=7 at=0" ROW "200,534,26 text=夜"), "it is the reader's when the game puts it on the screen");
  Logs.clear(); P.line({1, &Stack[4], Stack[4]}, {}); Check(Said("ToMe_DRAWRUN engine=softpal cleared=7"), "the next line takes the last one off the page");
  // the hide goes off while the game takes no message (a load, a transition): the repaint stays owed at the next look until its thread does it
  box.known = true; Logs.clear(); Line(box, {{0, 14, 26, "宇"}}); Check(!box.text(), "a line of the reader's");
  Check(P.enable(false) && P.enable(false), "off, and the game took no message: the next look still asks for the repaint");
  P.repaint(box.px.data(), Sprite::W, Sprite::H); Check(box.text() && !P.enable(false), "done once its thread takes it, and not asked for again");
  P.enable(true); P.repaint(box.px.data(), Sprite::W, Sprite::H); P.enable(false); P.repaint(nullptr, 0, 0); Check(!P.enable(false), "a sprite that cannot be opened is not asked for again"); P.enable(true);
  // the text window leaves with the line in it and is back with the next one, drawn before it is shown
  { Sprite line(21); Logs.clear(); Line(line, {{0, 14, 26, "夜"}}); const std::string m = std::to_string(P.message), next = std::to_string(P.message + 1);
    Logs.clear(); P.view(9, false); Check(Logs.empty(), "another sprite is hidden: nothing to say");
    P.view(21, true); Check(Logs.empty(), "shown again while it is shown: nothing to say");
    P.view(21, false); P.view(21, false); Check(Logs.size() == 1 && Logs[0] == "ToMe_DRAWRUN engine=softpal window=0", "the script takes the window away before a transition: said at once, once");
    Logs.clear(); line.visible = 0; Line(line, {{0, 14, 26, "海"}}); Check(Logs.size() == 2 && Logs[0] == "ToMe_DRAWRUN engine=softpal cleared=" + m && Logs[1] == "ToMe_DRAWRUN engine=softpal body=" + next + " at=0" ROW "200,534,26 text=海", "the next line is drawn into the hidden window");
    Logs.clear(); P.view(21, true); line.visible = 1; Check(Logs.size() == 1 && Logs[0] == "ToMe_DRAWRUN engine=softpal window=1", "and is on the screen when the window is");
    // while the hide is off
    // 2027-01-02 back to the title screen: no call hid the window, and the line stood on the title until the next one
    Logs.clear(); P.seen(21, 1); P.seen(21, -1); P.seen(9, 0); P.seen(9, 0); P.seen(21, 0); P.seen(21, 1); P.seen(21, 0); Check(Logs.empty(), "on the screen, not told, another sprite, a moment in between: the window stands");
    P.seen(21, 0); P.seen(21, 0); Check(Logs.size() == 1 && Logs[0] == "ToMe_DRAWRUN engine=softpal window=0", "gone at two looks in a row: the line leaves the screen with it");
    Logs.clear(); P.seen(21, 1); P.seen(21, 1); P.seen(21, 1); Check(Logs.empty(), "the title screen has the sprite shown again: the old line stays away");
    P.view(21, true); Check(Logs.size() == 1 && Logs[0] == "ToMe_DRAWRUN engine=softpal window=1", "it comes back on the game's own call");
    P.seen(21, 0); P.seen(21, 0); Logs.clear(); line.visible = 1; Line(line, {{0, 14, 26, "風"}}); Check(Said("ToMe_DRAWRUN engine=softpal window=1"), "and with the next line");
    P.view(21, false); P.enable(false); P.repaint(line.px.data(), Sprite::W, Sprite::H); Logs.clear(); P.view(21, true); Check(Said("ToMe_DRAWRUN engine=softpal window=1"), "a window that comes back while the hide is off is not lost");
    P.view(21, false); Logs.clear(); P.enable(true); P.repaint(line.px.data(), Sprite::W, Sprite::H); Check(Logs.size() == 2 && Logs[1] == "ToMe_DRAWRUN engine=softpal window=0", "the hide goes on again under a window that is away: the line is not on the screen");
    // the game gives the sprite back, the number is another one's later
    Logs.clear(); P.released(9); Check(Logs.empty(), "another sprite is given back"); P.released(21); Check(Logs.size() == 1 && Logs[0].find("cleared=") != std::string::npos && !P.enable(false), "its own: the line went with it, nothing is owed to it"); P.enable(true);
    Logs.clear(); P.view(21, true); Check(Logs.empty(), "the number means nothing until a line is drawn there");
    line.visible = -1; Line(line, {{0, 14, 26, "空"}}); Check(Logs.size() == 2 && Logs[0] == "ToMe_DRAWRUN engine=softpal window=1", "a new window: there, before its line is said"); }
  // MeguLit went away without a word
  { Logs.clear(); host_connected = false; EngineBody::Ready("softpal", true); Check(Logs.empty() && !EngineBody::Mask(), "nobody listens: nothing is said, nothing is asked for, whatever the file still says");
    host_connected = true; EngineBody::Ready("softpal", false); Check(Logs.empty(), "a build whose layout was not found is never ready");
    EngineBody::Ready("softpal", true); EngineBody::Ready("softpal", true); Check(Logs.size() == 1 && Logs[0] == "ToMe_DRAWRUN engine=softpal ready", "ready is said once a connection");
    EngineBody::Renew(); EngineBody::Ready("softpal", true); Check(Logs.size() == 2, "and again to the next MeguLit in the same game"); }
  { DWORD id = 0; HANDLE t = CreateThread(nullptr, 0, Pump, nullptr, 0, &id); Sleep(100); Check(EngineBody::OnGameThread(id, Work) && Ran == 1 && RanOn == id, "what the game has to draw again is drawn on its own thread, once"); PostThreadMessageW(id, WM_QUIT, 0, 0); WaitForSingleObject(t, 2000); }
  printf("softpal body: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}

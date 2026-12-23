// SPDX-License-Identifier: GPL-3.0-or-later
// Softpal's dialogue drawn blank at the game's own places (PalBody.h), no game: which transaction is the dialogue, which glyphs are
// drawn blank, and the records said for a line with a reading, two rows, an outline pass and a sprite placed later.
#include <windows.h>
#include <cstdarg>
#include <cstdio>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#include "../PalBody.h"
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); for (auto &l : Logs) printf("  %s\n", l.c_str()); } }
static bool Said(const char *line) { for (auto &l : Logs) if (l == line) return true; return false; }
int main() {
  PalBody::Page p;
  p.locked(0, true); Check(!p.line(1) && !p.glyph(0, 0, 26, "あ"), "off: nothing is blanked");
  p.enable(true);
  p.locked(10, true); Check(!p.glyph(0, 0, 26, "名"), "another sprite (the name, a choice) stays the game's");
  p.unlocked(1, true, 0, 0, 1280, 720); Check(Logs.empty(), "and is not said");
  Check(p.line(20), "the dialogue's call: the text stays as it is"); p.locked(21, true);
  bool all = p.glyph(4, 0, 12, "そ") && p.glyph(30, 0, 12, "ら") && p.glyph(0, 14, 26, "宇") && p.glyph(2, 16, 26, "宇") && p.glyph(26, 14, 26, "宙") && p.glyph(52, 14, 26, "の") && p.glyph(0, 54, 26, "声");
  Check(all, "its glyphs are drawn blank, the outline's too");
  p.unlocked(7, true, 200, 520, 1280, 720);
  Check(Said("ToMe_DRAWRUN engine=softpal ruby=1 at=0 n=2 text=そら"), "the reading belongs to the two characters under it");
  Check(Logs.size() == 2 && Said("ToMe_DRAWRUN engine=softpal body=1 at=0 canvas=1280,720 size=26 color=- pen=200,534,26;226,534,26;252,534,26;200,574,26 text=宇宙の声"), "each character once, at the sprite's place");
  p.locked(30, true); Check(!p.glyph(0, 0, 26, "選"), "the next sprite is not the dialogue");
  Logs.clear(); p.line(40); Check(Said("ToMe_DRAWRUN engine=softpal cleared=1"), "the next line takes the last one off the page");
  p.locked(41, false); Check(!p.glyph(0, 14, 26, "朝"), "a sprite with no known place is left to the game"); p.unlocked(5, false, 0, 0, 1280, 720);
  Logs.clear(); p.placed(5, 200, 520, 1280, 720); Check(Logs.empty(), "what the game drew is not drawn again"); p.line(42);
  p.locked(43, true); Check(!p.glyph(0, 14, 0, "夜") && !p.glyph(0, 14, 26, ""), "a glyph of unknown size or text is left to the game"); p.unlocked(5, true, 0, 0, 1280, 720); p.line(44);
  Logs.clear(); p.locked(45, false); Check(p.glyph(0, 14, 26, "夜"), "from then on such a sprite is the reader's"); p.unlocked(9, false, 0, 0, 1280, 720); Check(Logs.empty(), "a sprite with no place yet is not said at 0,0");
  p.placed(8, 1, 1, 1280, 720); Check(Logs.empty(), "another sprite's place is not its place");
  p.placed(9, 200, 520, 1280, 720); Check(Said("ToMe_DRAWRUN engine=softpal body=2 at=0 canvas=1280,720 size=26 color=- pen=200,534,26 text=夜"), "it is said where the game puts it");
  Logs.clear(); p.line(50); p.locked(1000, true); Check(!p.glyph(0, 14, 26, "夜"), "a call that drew nothing does not claim a later sprite");
  p.line(1100); p.locked(1101, true); p.glyph(0, 14, 26, "夜"); p.unlocked(9, true, 0, 0, 1280, 720); Logs.clear(); p.enable(false);
  Check(Said("ToMe_DRAWRUN engine=softpal cleared=3") && !p.line(1200), "the hide goes off: the page goes, the game draws");
  printf("softpal body: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}

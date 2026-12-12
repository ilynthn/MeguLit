// SPDX-License-Identifier: GPL-3.0-or-later
// NScripterTextSig.h on the fixture windows (two nscr.exe builds): the text routine is found once with the fixture's
// offsets, near misses are refused; the grammar of a text piece; the control file.
#include "../NScripterTextSig.h"
#include "../NScripterLog.h"
#include "nscriptertext-snippets.h"
#include <cstdio>
#include <string>
#include <vector>
using namespace NScripterTextSig;
static int Failures;
static void Check(bool ok, const char *why) { printf("%s %s\n", ok ? "PASS" : "FAIL", why); if (!ok) Failures++; }
static std::vector<uint8_t> Bytes(const char *hex)
{
  std::vector<uint8_t> b;
  for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned x; sscanf(hex + i, "%2x", &x); b.push_back((uint8_t)x); }
  return b;
}
static std::string S(const char *s) { return s; }
static std::vector<uint8_t> Wide(const std::string &s, bool bom = true)
{
  std::vector<uint8_t> b;
  if (bom) { b.push_back(0xff); b.push_back(0xfe); }
  for (char c : s) { b.push_back((uint8_t)c); b.push_back(0); }
  return b;
}
int main()
{
  for (const auto &build : NScripterTextBuilds)
  {
    auto a = Bytes(build.windows[0].hex), r = Bytes(build.windows[1].hex);
    Window w[2] = {{build.windows[0].va, a.data(), a.size()}, {build.windows[1].va, r.data(), r.size()}};
    const uint32_t slots[1] = {build.slot};
    Found f; const char *why = "";
    bool ok = Find(w, 2, slots, 1, &f, &why);
    printf("[%s] %s\n", build.name, ok ? "found" : why);
    Check(ok && f.show - build.base == build.show && f.end - build.base == build.end, "text routine start and end");
    Check(ok && f.glyph - build.base == build.glyph && f.glyphReg == build.glyphReg, "glyph draw register");
    Check(ok && f.ruby - build.base == build.ruby && f.rubyGlyph - build.base == build.rubyGlyph, "ruby routine and its TextOutA");
    Check(ok && f.show == build.windows[0].va, "the routine starts the first window");
    {
      const uint32_t got[9] = {f.pen.tate, f.pen.col, f.pen.row, f.pen.pitchX, f.pen.originX, f.pen.pitchY, f.pen.originY, f.pen.canvasW, f.pen.fontH};
      bool same = ok;
      for (int k = 0; k < 9; k++) same = same && build.pen[k] && got[k] - build.base == build.pen[k];
      Check(same, "pen: vertical flag, column, row, pitch, origin, canvas, font height");
      auto bad = a; // the vertical-flag branch no longer jumps to the pen computation: no place, the routine is still found
      for (size_t i = 0; i + 8 <= bad.size(); i++) if (bad[i] == 0x39 && bad[i + 1] == 0x2d && U32(&bad[i + 2]) == f.pen.tate && bad[i + 6] == 0x74) { bad[i + 7]++; break; }
      Window bw[2] = {{build.windows[0].va, bad.data(), bad.size()}, w[1]};
      Found g; Check(Find(bw, 2, slots, 1, &g, &why) && g.show == f.show && !g.pen.tate, "without the pen branch the text is still read, only without its place");
    }

    // near misses: each must be refused, never half accepted
    const uint32_t other[1] = {build.slot + 4};
    Check(!Find(w, 2, other, 1, &f, &why), "another import slot is not TextOutA");
    Check(!Find(w, 1, slots, 1, &f, &why), "without the ruby routine nothing is hooked");
    {
      auto bad = a; // '@' is no command in this table: another grammar
      const uint32_t classes = build.end + build.base + 0; // the class table follows the jump table
      bool flipped = false;
      for (size_t i = (build.end + build.base) - build.windows[0].va; i + Table <= bad.size(); i++)
        if (bad[i + 0x40] != bad[i + 0x41] && bad[i + 0x5c] != bad[i + 0x41] && bad[i + 0x42] == bad[i + 0x41] && bad[i + 0x7a] == bad[i + 0x41]) { bad[i + 0x40] = bad[i + 0x41]; flipped = true; break; }
      (void)classes;
      Window bw[2] = {{build.windows[0].va, bad.data(), bad.size()}, w[1]};
      Check(flipped && !Find(bw, 2, slots, 1, &f, &why), "a class table without @ is another grammar");
    }
    {
      auto bad = a;
      for (size_t i = 0; i + 3 <= bad.size(); i++) if (bad[i] == 0x83 && bad[i + 1] == 0xf8 && bad[i + 2] == 0x7b) bad[i + 2] = 0x7a;
      Window bw[2] = {{build.windows[0].va, bad.data(), bad.size()}, w[1]};
      Check(!Find(bw, 2, slots, 1, &f, &why), "a switch over another range is not the text switch");
    }
    {
      auto bad = a; bad[0] = 0x90; // no SEH prologue where the routine starts
      Window bw[2] = {{build.windows[0].va, bad.data(), bad.size()}, w[1]};
      Check(!Find(bw, 2, slots, 1, &f, &why), "no prologue, no routine");
    }
    {
      auto twice = a; // the routine seen twice (its tables are absolute addresses, so a second mapping of the same bytes): ambiguous
      Window bw[3] = {w[0], w[1], {build.windows[0].va, twice.data(), twice.size()}};
      Check(!Find(bw, 3, slots, 1, &f, &why), "two text routines are refused");
    }
    for (size_t n : {size_t(0), a.size() / 2, a.size() - 1})
    {
      Window bw[2] = {{build.windows[0].va, a.data(), n}, w[1]};
      Check(!Find(bw, 2, slots, 1, &f, &why), "a truncated image is refused");
    }

    // ---- the choice routines: cell (by its grid conversion) and select (calls cell, returns with ret 10h) ----
    auto cellBytes = Bytes(build.windows[2].hex), selectBytes = Bytes(build.windows[3].hex);
    Window cw[4] = {w[0], w[1], {build.windows[2].va, cellBytes.data(), cellBytes.size()}, {build.windows[3].va, selectBytes.data(), selectBytes.size()}};
    Choice c;
    ok = FindChoice(cw, 4, &c, &why);
    Check(ok && c.cell - build.base == build.cell && c.select - build.base == build.select && c.selectEnd - build.base == build.selectEnd, "cell and select routines");
    Check(ok && c.pitchX - build.base == build.pitchX && c.originX - build.base == build.originX && c.pitchY - build.base == build.pitchY && c.originY - build.base == build.originY && c.screenH - build.base == build.screenH, "the grid's globals");
    Check(Find(cw, 4, slots, 1, &f, &why) && f.show - build.base == build.show, "the text routine is found the same with the choice windows there");
    Check(!FindChoice(cw, 2, &c, &why), "no grid conversion, no cell routine");
    Check(!FindChoice(cw, 3, &c, &why), "no caller of cell that returns with ret 10h, no select");
    {
      auto bad = selectBytes; // the routine's own return made ret 8: another routine
      const size_t at = build.selectEnd + build.base - 3 - build.windows[3].va;
      const bool ret = bad[at] == 0xc2 && bad[at + 1] == 0x10;
      bad[at + 1] = 0x08;
      Window bw[4] = {cw[0], cw[1], cw[2], {build.windows[3].va, bad.data(), bad.size()}};
      Check(ret && !FindChoice(bw, 4, &c, &why), "a caller that returns with ret 8 is not select");
    }
    {
      auto bad = cellBytes; // x * pitch without the origin added: not the grid conversion
      bool changed = false;
      for (size_t i = 0; i + 16 <= bad.size(); i++) if (bad[i] == 0x0f && bad[i + 1] == 0xaf && bad[i + 2] == 0x05 && bad[i + 7] == 0x03 && bad[i + 8] == 0x05) { bad[i + 7] = 0x2b; changed = true; break; }
      Window bw[4] = {cw[0], cw[1], {build.windows[2].va, bad.data(), bad.size()}, cw[3]};
      Check(changed && !FindChoice(bw, 4, &c, &why), "another conversion is not the grid");
    }
    {
      Window bw[5] = {cw[0], cw[1], cw[2], cw[3], cw[2]};
      Check(!FindChoice(bw, 5, &c, &why), "two cell routines are refused");
    }
  }

  // ---- a text piece (Shift-JIS bytes written as escapes) ----
  // 「うー！@　うー！」\   with a colour, a wait and a ruby group in it
  const std::string piece = S("#ff0000\x81\x75\x82\xa4\x81\x5b\x81\x49@!w300\x81\x40(\x8a\xbf\x8e\x9a/\x82\xa9\x82\xf1\x82\xb6)\x81\x76_\\!sd\\");
  uint8_t text[256];
  size_t t = TextOf((const uint8_t *)piece.data(), piece.size(), text, sizeof text);
  Check(std::string((char *)text, t) == S("\x81\x75\x82\xa4\x81\x5b\x81\x49\x81\x40\x8a\xbf\x8e\x9a\x81\x76"), "text of a piece: no commands, no ruby reading");
  Tok toks[64];
  int n = Tokens((const uint8_t *)piece.data(), piece.size(), toks, 64);
  int chars = 0, readings = 0, commands = 0;
  for (int i = 0; i < n; i++) (toks[i].kind == Char ? chars : toks[i].kind == Reading ? readings : commands)++;
  Check(chars == 8 && readings == 3 && commands == 9, "tokens: 8 characters, 3 reading characters, 9 commands");
  Check(toks[0].n == 7 && toks[5].at == 15 && toks[5].n == 1 && toks[6].n == 5, "#rrggbb is 7 bytes, @ one, !w300 five");
  Check(Blank((const uint8_t *)"\x81\x40 \x81\x40\n", 6) && !Blank((const uint8_t *)"\x81\x40\x82\xa0", 4) && Blank(nullptr, 0), "blank replies");

  // ---- an option's place: a cell of the window's grid, or pixels when the routine was given a negative coordinate ----
  { const Box b = OptionBox(2, 9, 10, 26, 8, 26, 16); Check(b.x == 60 && b.y == 250 && b.w == 130 && b.h == 26, "cell 2,9 of a 26 px grid at 8,16; five characters"); }
  { const Box b = OptionBox(-100, -40, 4, 26, 8, 26, 16); Check(b.x == 100 && b.y == 40 && b.w == 52 && b.h == 26, "negative coordinates are pixels"); }

  // ---- the control file ----
  bool on; Pin pin; Found f; f.show = 0x400000 + 0x26340; f.glyph = 0x400000 + 0x26ab5; f.ruby = 0x400000 + 0x1db00; f.rubyGlyph = 0x400000 + 0x1defe;
  auto control = [&](const std::string &s, bool bom = true) { auto b = Wide(s, bom); return Control(b.data(), b.size(), &on, &pin); };
  Check(control("#cfg roles=0 embed=0 zh=1 nscripterText=1\r\n") && on && !pin.has && Agrees(pin, f, 0x400000), "nscripterText=1 switches on, no table = the signature alone");
  Check(control("#cfg roles=0 embed=0 zh=1 nscripterText=1\r\n", false) && on, "UTF-16LE without BOM");
  { const std::string s = "#cfg roles=0 nscripterText=1\n"; Check(Control((const uint8_t *)s.data(), s.size(), &on, &pin) && on, "ASCII"); }
  Check(control("#cfg roles=1 embed=0 zh=1\r\n") && !on, "roles alone is not this key");
  Check(control("#cfg nscripterText=10\r\n") && !on && control("#cfg nscripterText=0\r\n") && !on && control("#cfg xnscripterText=1\r\n") && !on, "only the exact token");
  Check(control("#cfg nscripterText=1 nscripterText=1\r\n") && !on, "a repeated key is refused");
  Check(!control("#cfg nscripterText=1") && !on, "a first line that is not complete is not read");
  Check(!control("x\r\n#cfg nscripterText=1\r\n") && !on, "#cfg must be the first line");
  Check(control("#cfg nscripterText=1\r\n#table nscripter show=26340 glyph=26ab5 ruby=1db00 rubyGlyph=1defe\r\n\xe5\r\n") && on && pin.has && Agrees(pin, f, 0x400000), "a table that agrees");
  Check(control("#cfg nscripterText=1\r\n#table nscripter show=26341 glyph=26ab5 ruby=1db00 rubyGlyph=1defe\r\n") && on && !Agrees(pin, f, 0x400000), "a table of another build does not agree");
  Check(!control("#cfg nscripterText=1\r\n#table nscripter show=26340 glyph=26ab5 ruby=1db00\r\n") && !on, "a table with a missing address is refused");
  Check(!control("#cfg nscripterText=1\r\n#table nscripter show=26340 glyph=26ab5 ruby=1db00 rubyGlyph=1defe") && !on, "a table line that is not complete is refused");
  Check(!control("#cfg nscripterText=1\r\n#table nscripter show=2634g glyph=26ab5 ruby=1db00 rubyGlyph=1defe\r\n") && !on, "a table with a bad number is refused");
  Check(control("#cfg nscripterText=1\r\n#table mages x=1\r\n#role 1,2=line\r\n") && on && !pin.has, "other engines' lines are skipped");
  {
    auto hiding = [&](const std::string &s) { auto b = Wide(s); bool h = true; Control(b.data(), b.size(), &on, &pin, &h); return h; };
    Check(hiding("#cfg roles=0 embed=0 zh=1 nscripterText=1 nscripterHide=1\r\n") && on, "nscripterHide=1: every piece undrawn from the first");
    Check(!hiding("#cfg roles=0 embed=0 zh=1 nscripterText=1\r\n"), "no nscripterHide: only what the bridge blanks");
    Check(!hiding("#cfg nscripterText=0 nscripterHide=1\r\n") && !hiding("#cfg nscripterHide=1\r\n"), "never without nscripterText=1");
    Check(!hiding("#cfg nscripterText=1 nscripterHide=1 nscripterHide=1\r\n") && !hiding("#cfg nscripterText=1 nscripterHide=10\r\n") && !hiding("#cfg nscripterText=1\r\nnscripterHide=1\r\n"), "only the exact token once, on the #cfg line");
  }
  const std::string logTable = "#table nscripter show=29880 glyph=2a4b6 ruby=20e20 rubyGlyph=2121e logSprite=301\r\n";
  Check(control("#cfg nscripterRoles=4 nscripterHide=1\r\n" + logTable) && on,
        "logsp: take over the history sprite without a body or select grant");
  {
    auto role = [&](const std::string &name, const std::string &table) {
      auto b = Wide("#cfg " + name + " nscripterHide=1\r\n" + table);
      unsigned roles = 0; bool hide = false;
      if (!Control(b.data(), b.size(), &on, &pin, &hide, &roles) || !on || !hide || pin.logSprite != 301) return 0u;
      return roles;
    };
    Check(role("nscripterText=1", logTable) == (Body | Options), "the original switch leaves logsp alone");
    for (unsigned m = 4; m <= 7; m++)
      Check(role("nscripterRoles=" + std::to_string(m), logTable) == m, "history independent of dialogue and choices");
    for (const auto *v : {"", "-1", "1000", "30a", "301 logSprite=301"})
      Check(!control("#cfg nscripterRoles=4\r\n" + logTable.substr(0, logTable.size() - 5) + v + "\r\n") && !on,
            "reject invalid or repeated decimal sprite id");

    const NScripterLog::Grid g = {100, 35, 30, 46, 28, 28, 20, 10, 800, 600};
    auto repeat = [](int count) { std::string s; while (count--) s += "\x82\xa0"; return s; };
    const std::string page = repeat(9) + "\n" + repeat(54) + "\n" + repeat(37);
    const std::string before = page;
    NScripterLog::Page result = {};
    auto plan = [&](const NScripterLog::Grid &grid, const std::string &s) { return NScripterLog::Layout(grid, s.c_str(), (int)s.size(), result); };
    Check(plan(g, page) && result.count == 6 && result.rows[0].bytes == 18 && result.rows[1].start == 19 &&
          result.rows[1].bytes == 40 && result.rows[2].start == 59 && result.rows[3].bytes == 28 &&
          result.rows[4].start == 128 && result.rows[5].bytes == 34 && result.rows[0].y == 51 && result.rows[5].y == 281,
          "history: three paragraphs, six original rows in the sprite grid");
    Check(page == before && strlen(result.blank) == page.size() && result.blank[18] == '\n' && result.blank[127] == '\n' &&
          !memcmp(result.blank + 128, "\x81\x40\x81\x40", 4), "only the drawing argument changes; breaks and the actual log stay intact");
    Check(plan(g, repeat(20) + "\n" + repeat(1)) && result.count == 2 && result.rows[1].y == 97,
          "an explicit break after the last cell does not skip another row");
    Check(plan(g, repeat(1) + "\n\n" + repeat(1)) && result.count == 2 && result.rows[1].y == 143, "an empty row takes space");
    Check(!plan(g, "-------------") && !plan(g, "\n") && !plan(g, repeat(3) + "\n#") && !plan(g, repeat(2) + "\x82") &&
          !plan(g, repeat(201)), "leave decoration, incomplete cells, controls and overflow to the game");
    auto kinsoku = g;
    kinsoku.noStart = "\x81\x42\x81\x76"; // 。」
    kinsoku.noEnd = "\x81\x75";           // 「
    Check(plan(kinsoku, repeat(20) + "\x81\x42" + repeat(32)) && result.count == 3 &&
          result.rows[0].bytes == 38 && result.rows[1].start == 38 && result.rows[2].bytes == 28,
          "a full stop moves the previous character and shifts the following wraps");
    Check(plan(kinsoku, repeat(19) + "\x81\x42\x81\x76") && result.rows[0].bytes == 36 &&
          plan(kinsoku, repeat(19) + "\x81\x75" + repeat(1)) && result.rows[0].bytes == 38,
          "keep trailing punctuation together and do not leave an opening quote at the right edge");
    Check(plan(kinsoku, repeat(20) + "\n\x81\x42") && result.rows[0].bytes == 40,
          "an explicit break wins over the forbidden-start set");
    kinsoku.noEnd = "\x82";
    Check(!plan(kinsoku, page), "an unpaired byte in a custom set leaves the page alone");
    auto clipped = g; clipped.h = 310;
    Check(!plan(clipped, page), "a clipped last row prevents hiding the entire page");
    clipped = g; clipped.pitchY = 0x7fffffff;
    Check(!plan(clipped, page), "reject an invalid grid before calculating any position");
  }
  {
    auto granted = [&](const std::string &tokens) {
      auto b = Wide("#cfg " + tokens + " nscripterHide=1\r\n");
      bool hide = false; unsigned roles = 99;
      Check(Control(b.data(), b.size(), &on, &pin, &hide, &roles) && (roles != 0) == on && hide == on, "hide only granted roles");
      return roles;
    };
    Check(granted("nscripterRoles=1") == Body && granted("nscripterRoles=2") == Options, "text and choices separately");
    Check(granted("nscripterText=1") == (Body | Options) && granted("nscripterRoles=3") == (Body | Options), "old and new combined grant");
    Check(!granted("nscripterText=1 nscripterRoles=1") && !granted("nscripterRoles=2 nscripterRoles=1"), "mixed or repeated grants refused");
    Check(!granted("nscripterRoles=10") && !granted("nscripterRoles=4") && !granted("nscripterRoles=0"), "invalid grants refused");
    Check(WholeCells("\x82\xcd\x82\xa2", 4) && !WholeCells("OK", 2) && !WholeCells("\x82\xcd!!", 4) && !WholeCells("\x82\x7f", 2), "do not blank half-width or broken option labels");
    Check(Fits({600, 450, 40, 30}, 640, 480) && !Fits({601, 450, 40, 30}, 640, 480) && !Fits({600, 451, 40, 30}, 640, 480), "only complete labels on the canvas");
    Check(!Fits(OptionBox(-1, 2, 6, 0x1000000, 0, 26, 0), 800, 600), "reject bad grid pitch before coordinate multiplication");
    Check(VisibleHeight(640, 480, 640, 461, 20) == 461 && VisibleHeight(640, 480, 640, 460, 20) == 460, "window menu clips the canvas without zoom");
    Check(VisibleHeight(640, 480, 640, 461, 0) == 480 && VisibleHeight(640, 480, 800, 461, 20) == 480 && VisibleHeight(640, 480, 640, 360, 20) == 480, "preserve the native canvas for a resized client or no menu");
  }
  printf("NScripter text: %d failure(s)\n", Failures);
  return Failures;
}

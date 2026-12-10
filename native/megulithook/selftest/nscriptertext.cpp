// SPDX-License-Identifier: GPL-3.0-or-later
// NScripterTextSig.h on the fixture windows (two nscr.exe builds): the text routine is found once with the fixture's
// offsets, near misses are refused; the grammar of a text piece; the control file.
#include "../NScripterTextSig.h"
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
  printf("NScripter text: %d failure(s)\n", Failures);
  return Failures;
}

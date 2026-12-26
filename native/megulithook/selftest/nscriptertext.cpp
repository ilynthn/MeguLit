// SPDX-License-Identifier: GPL-3.0-or-later
// NScripterTextSig.h on the fixture windows (nine nscr.exe builds, 2001 to 2026): the text routine is found once with the fixture's
// offsets, near misses are refused; the grammar of a text piece; the control file.
#include "../NScripterTextSig.h"
#include "../NScripterLog.h"
#include "../NScripterGive.h"
#pragma comment(lib, "gdi32")
#pragma comment(lib, "user32")
#include "nscriptertext-snippets.h"
#include "nscripterwindow-snippets.h"
#include "../NScripterWindow.h"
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
// 1 while the right-click menu runs, read in each build's own menu routine
static uint32_t MenuFlag(const char *name)
{
  static const struct { const char *name; uint32_t at; } known[] = {{"umineko-ep1", 0x1dcee8}, {"hotaruyuki-snowsky", 0x19ad1c}, {"build-2001", 0x24b9cc}, {"build-2002", 0x2b9698},
    {"build-2006", 0x20c884}, {"build-2015", 0x18fb10}, {"build-2018", 0x19cb18}, {"build-3.05", 0x108ae4}, {"build-3.07", 0x108ae4}};
  for (const auto &k : known) if (!strcmp(k.name, name)) return k.at;
  return 0;
}
static void WindowFlags()
{
  for (const auto &build : NScripterWindowBuilds)
  {
    std::vector<uint8_t> bytes[4], names[6], loop(build.loopSize); Window code[6], data[6]; int n = 0, m = 0;
    for (int k = 0; k < 6; k++)
    {
      if (k < 4 && build.code[k].hex) { bytes[k] = Bytes(build.code[k].hex); code[n++] = {build.code[k].va, bytes[k].data(), bytes[k].size()}; }
      if (build.data[k].hex) { names[k] = Bytes(build.data[k].hex); data[m++] = {build.data[k].va, names[k].data(), names[k].size()}; }
    }
    for (const auto &p : build.parts) if (p.hex) { auto b = Bytes(p.hex); memcpy(&loop[p.va], b.data(), b.size()); }
    auto f = NScripterWindow::Find(code, n, data, m);
    printf("[%s] window\n", build.name);
    Check(f.shown == build.base + build.shown && f.hidden == (build.hidden ? build.base + build.hidden : 0), "the globals of the text window and of its text");
    Check(!NScripterWindow::Find(code, n, data, 0).hidden && !NScripterWindow::Find(nullptr, 0, data, m).shown, "neither is guessed");
    if (build.lookback)
    {
      Window all[6] = {code[0], code[1], code[2], code[3], {build.loop, loop.data(), loop.size()}}; const int at = n;
      all[at] = {build.loop, loop.data(), loop.size()};
      f = NScripterWindow::Find(all, at + 1, data, m);
      Check(f.shown == build.base + build.shown && f.lookback == build.base + build.lookback, "the global of the built-in backlog");
      for (size_t i = 2; i + 8 <= loop.size(); i++) if (U32(&loop[i]) == f.lookback && loop[i - 2] == 0xc7 && !U32(&loop[i + 4])) { loop[i + 4] = 1; break; }
      Check(!NScripterWindow::Find(all, at + 1, data, m).lookback, "another routine that sets it: unknown");
    }
    auto other = bytes[0]; const uint32_t g = f.shown + 4;
    for (size_t i = 0; i + 4 <= other.size(); i++) if (U32(&other[i]) == f.shown) memcpy(&other[i], &g, 4);
    code[n] = {1, other.data(), other.size()};
    Window two[2] = {code[0], code[n]};
    Check(!NScripterWindow::Find(two, 2, data, 0).shown, "two different globals of that form: unknown");
  }
}
// The same build where Windows put it elsewhere (0xa30000 of a cloud run, 2026-12-25). Between the loop's first write of the global and the
// place that reads the colour stands an instruction whose address, moved there, holds `call`: the loop seemed to start after that write.
static void Moved()
{
  int tried = 0;
  for (const auto &build : NScripterWindowBuilds)
  {
    if (!build.lookback) continue;
    std::vector<uint8_t> names[6], loop(build.loopSize); Window data[6]; int m = 0;
    for (int k = 0; k < 6; k++) if (build.data[k].hex) { names[k] = Bytes(build.data[k].hex); data[m++] = {build.data[k].va, names[k].data(), names[k].size()}; }
    for (const auto &p : build.parts) if (p.hex) { auto b = Bytes(p.hex); memcpy(&loop[p.va], b.data(), b.size()); }
    const uint32_t delta = 0xa30000 - build.base, flag = build.base + build.lookback;
    Window w[1] = {{build.loop, loop.data(), loop.size()}};
    const uint32_t colour = NScripterWindow::FirstStore(w, 1, data, m, "lookbackcolor", true);
    size_t first = 0;
    for (size_t i = 2; i + 8 <= loop.size() && !first; i++) if (U32(&loop[i]) == flag && loop[i - 2] == 0xc7 && U32(&loop[i + 4]) == 1) first = i;
    size_t read = 0;
    for (size_t i = first; first && i + 4 <= loop.size() && !read; i++) if (U32(&loop[i]) == colour) read = i;
    const uint32_t other = build.base + 0x10e800; const size_t at = first + 0x20, start = at + 6 + ((other + delta) >> 16 & 0xff);
    bool room = first && read && start + 4 < read;
    for (size_t i = first + 8; room && i < start + 4; i++) room = !loop[i];
    if (!room) continue;
    memcpy(&loop[at], &other, 4); loop[start - 1] = 0xc3;
    std::vector<uint8_t> reloc; // a block for each address, as the image's own table has them
    for (size_t i = 0; i + 4 <= loop.size(); i++)
    {
      const uint32_t v = U32(&loop[i]); bool address = v == flag || v == colour || i == at;
      for (int k = 0; k < m; k++) address = address || (v > data[k].va && v <= data[k].va + 2);
      if (!address) continue;
      const uint32_t rva = build.loop - build.base + (uint32_t)i, head[2] = {rva & ~0xfffu, 12}; const uint16_t e[2] = {(uint16_t)(0x3000 | (rva & 0xfff)), 0};
      reloc.insert(reloc.end(), (const uint8_t *)head, (const uint8_t *)head + 8); reloc.insert(reloc.end(), (const uint8_t *)e, (const uint8_t *)e + 4);
      i += 3;
    }
    const bool here = NScripterWindow::Find(w, 1, data, m).lookback == flag;
    auto moved = loop;
    for (size_t p = 0; p < reloc.size(); p += 12) { uint8_t *x = &moved[U32(&reloc[p]) + (reloc[p + 8] | (reloc[p + 9] & 15) << 8) + build.base - build.loop]; const uint32_t v = U32(x) + delta; memcpy(x, &v, 4); }
    Window there[1] = {{build.loop + delta, moved.data(), moved.size()}}; Window text[6];
    for (int k = 0; k < m; k++) { text[k] = data[k]; text[k].va += delta; }
    printf("[%s] moved\n", build.name); tried++;
    Check(here && !NScripterWindow::Find(there, 1, text, m).lookback, "the backlog's global is found where the image was linked, not where it was moved to");
    const Unmoved u(there, 1, 0xa30000, reloc.data(), reloc.size());
    auto f = NScripterWindow::Find(u.code, u.n, data, m); u.Back(f.lookback);
    Check(f.lookback == flag + delta && !memcmp(u.code[0].bytes, loop.data(), loop.size()), "with the relocations taken back it is found, at its address in the process");
    const Unmoved none(there, 1, 0xa30000, nullptr, 0), still(w, 1, build.base, reloc.data(), build.base == Linked ? reloc.size() : 0);
    Check(!none.delta && none.code[0].bytes == moved.data() && !still.delta && still.code[0].bytes == loop.data(), "no relocations, or not moved: read as it is");
  }
  Check(tried > 0, "a build was moved");
}
int main()
{
  WindowFlags();
  Moved();
  bool seenReg[8] = {}, seenDirect = false, seenRet4 = false, seenRet8 = false, seenEcx = false, seenNoRuby = false, seenNoTate = false, seenFramed = false, seenAligned = false, seenPlain = false;
  for (const auto &build : NScripterTextBuilds)
  {
    std::vector<uint8_t> bytes[5]; Window w[6]; int n = 0, ruby = -1, cell = -1, select = -1, call = -1;
    for (int k = 0; k < 5; k++)
    {
      if (!build.windows[k].hex) continue;
      bytes[k] = Bytes(build.windows[k].hex);
      (k == 1 ? ruby : k == 2 ? cell : k == 3 ? select : call) = n;
      w[n++] = {build.windows[k].va, bytes[k].data(), bytes[k].size()};
    }
    {
      const uint32_t g = NScripterWindow::Menu(w, n, build.windows[3].va);
      Check(MenuFlag(build.name) && g == build.base + MenuFlag(build.name), "the global of the right-click menu");
      auto other = bytes[3]; const uint32_t to = g + 4; int left = 2; // two uses of it are of another global: not known
      for (size_t i = 0; g && i < 0x140; i++) if (U32(&other[i]) == g && left-- <= 0) memcpy(&other[i], &to, 4);
      const Window one[1] = {{build.windows[3].va, other.data(), 0x150}};
      Check(NScripterWindow::Menu(one, 1, build.windows[3].va) != g && !NScripterWindow::Menu(one, 0, build.windows[3].va), "nor guessed");
    }
    const auto &a = bytes[0];
    const uint32_t slots[1] = {build.slot};
    Found f; const char *why = "";
    bool ok = Find(w, n, slots, 1, &f, &why);
    printf("[%s] %s\n", build.name, ok ? "found" : why);
    if (!ok) { Failures++; continue; }
    auto rva = [&](uint32_t va) { return va ? va - build.base : 0; };
    Check(rva(f.show) == build.show && rva(f.end) == build.end && f.show == build.windows[0].va, "text routine start and end");
    bool same = f.draws == build.draws && f.glyph == f.draw[0].at && f.glyphReg == f.draw[0].reg;
    for (int k = 0; k < f.draws && same; k++) same = rva(f.draw[k].at) == build.draw[k].at && f.draw[k].reg == build.draw[k].reg;
    Check(same, "every use of TextOutA in it: the register it is loaded into, or a direct call");
    Check(rva(f.ruby) == build.ruby && rva(f.rubyGlyph) == build.rubyGlyph, "ruby routine and its TextOutA");
    Check(f.pieceInEcx == build.pieceInEcx, "where the piece comes in");
    std::string commands;
    for (int k = 0; k < 0x80; k++) if (f.command[k]) { char t[8]; sprintf_s(t, "%s%x", commands.empty() ? "" : " ", k); commands += t; }
    Check(commands == build.controls, "the command set of the build");
    {
      const uint32_t got[10] = {f.pen.tate, f.pen.col, f.pen.row, f.pen.pitchX, f.pen.originX, f.pen.pitchY, f.pen.originY, f.pen.canvasW, f.pen.canvasH, f.pen.fontH};
      same = f.pen.pitchX != 0;
      for (int k = 0; k < 10; k++) same = same && rva(got[k]) == build.pen[k];
      Check(same, "pen: vertical flag, column, row, pitch, origin, canvas, font height");
      Check(rva(f.raise) == build.raise && rva(f.grow) == build.grow, "where a character is put at the bottom of its row to leave room for ruby");
    }
    for (int k = 0; k < f.draws; k++) if (f.draw[k].reg >= 0) seenReg[f.draw[k].reg] = true; else seenDirect = true;
    int ret = 0;
    for (size_t i = 0; i < build.end - build.show;) { X86Flow::Insn d; if (!X86Flow::Decode(a.data(), a.size(), i, &d)) break; if (d.op == 0xc2) ret = d.imm; i += d.n; }
    seenRet4 = seenRet4 || ret == 4; seenRet8 = seenRet8 || ret == 8; seenEcx = seenEcx || f.pieceInEcx; seenNoRuby = seenNoRuby || !f.ruby; seenNoTate = seenNoTate || !f.pen.tate;
    seenPlain = seenPlain || a[0] == 0x6a; seenFramed = seenFramed || (a[0] == 0x55 && a[3] == 0x6a); seenAligned = seenAligned || (a[0] == 0x55 && a[3] == 0x83);

    // near misses: each must be refused, never half accepted
    auto refused = [&](std::vector<uint8_t> bad, const char *what) { Window bw[5]; for (int k = 0; k < n; k++) bw[k] = w[k]; bw[0].bytes = bad.data(); bw[0].size = bad.size(); Found g; Check(!Find(bw, n, slots, 1, &g, &why), what); };
    const uint32_t other[1] = {build.base + 4};
    Found g;
    Check(!Find(w, n, other, 1, &g, &why), "another import slot is not TextOutA");
    if (ruby > 0) { Window bw[5]; int m = 0; for (int k = 0; k < n; k++) if (k != ruby) bw[m++] = w[k]; Check(!Find(bw, m, slots, 1, &g, &why), "text with ruby commands and no ruby routine: nothing is hooked"); }
    {
      size_t sw = 0, classes = 0;
      for (size_t i = 0; i + 24 <= a.size() && !sw; i++) if (a[i] == 0x83 && a[i + 1] == 0xf8 && (a[i + 2] == 0x7b || a[i + 2] == 0x5f)) for (size_t k = i + 10; k < i + 24; k++) if (a[k] == 0xff && a[k + 1] == 0x24) sw = i;
      classes = a.size() - (sw ? a[sw + 2] + 1 : 0);
      Check(sw != 0, "the text switch");
      auto bad = a; bad[sw + 2]--; refused(bad, "a switch over another range is not the text switch");
      bad = a; bad[classes + 0x40] = bad[classes + 0x41]; refused(bad, "a class table without @ is another grammar");
      bad = a; bad[classes + 0x5e] = bad[classes + 0x40]; refused(bad, "one command more (^) is another grammar");
      bad = a; bad[0] = 0x90; refused(bad, "no prologue, no routine");
      bad = a; bad.resize(a.size() - 1); refused(bad, "a class table cut off");
      bad = a; bad.resize(a.size() / 2); refused(bad, "a truncated image");
      refused({}, "an empty image");
      // a use of TextOutA this does not know (`push [TextOutA]`): the glyphs could still be drawn, so nothing is hidden
      bad = a;
      const size_t at = f.draw[0].at - f.show - (f.draw[0].reg < 0 ? 0 : 6);
      const bool wide = f.draw[0].reg == 0; // a1 has no room for another form
      if (!wide) { bad[at] = 0xff; bad[at + 1] = 0x35; refused(bad, "an unknown use of TextOutA: nothing is hidden"); }
      bad = a; // the routine's return pops something else
      for (size_t i = 0; i < build.end - build.show;) { X86Flow::Insn d; if (!X86Flow::Decode(bad.data(), bad.size(), i, &d)) break; if (d.op == 0xc2) bad[i + 1] = 0x0c; i += d.n; }
      refused(bad, "another calling convention");
    }
    {
      Window bw[6]; for (int k = 0; k < n; k++) bw[k] = w[k]; bw[n] = w[0];
      Check(!Find(bw, n + 1, slots, 1, &g, &why), "two text routines are refused");
    }
    {
      // y starts from x's origin: no grid adds up to that: no place, the routine is still found
      auto bad = a; int changed = 0; const uint32_t x = f.pen.originX;
      for (size_t i = 0; i + 4 <= bad.size(); i++) if (U32(&bad[i]) == f.pen.originY) { memcpy(&bad[i], &x, 4); changed++; }
      Window bw[5]; for (int k = 0; k < n; k++) bw[k] = w[k]; bw[0].bytes = bad.data();
      Check(changed && Find(bw, n, slots, 1, &g, &why) && g.show == f.show && !g.pen.pitchX, "a pen that does not add up: the text is still read, without a place");
    }

    // ---- the choice routines: cell (by its grid conversion) and select (calls cell, returns with ret 10h / 14h) ----
    Choice c;
    ok = FindChoice(w, n, &c, &why);
    const uint32_t got[9] = {c.cell, c.select, c.selectEnd, c.pitchX, c.originX, c.pitchY, c.originY, c.canvasW, c.screenH};
    same = ok && c.registers == build.registers;
    for (int k = 0; k < 9; k++) same = same && rva(got[k]) == build.choice[k];
    Check(same, "cell and select routines, their convention and the grid's globals");
    Check(c.pitchX == f.pen.pitchX && c.originX == f.pen.originX && c.pitchY == f.pen.pitchY && c.originY == f.pen.originY && c.canvasW == f.pen.canvasW && c.screenH == f.pen.canvasH, "the options stand on the text's own grid");
    auto without = [&](int skip) { Window bw[5]; int m = 0; for (int k = 0; k < n; k++) if (k != skip) bw[m++] = w[k]; Choice x; return !FindChoice(bw, m, &x, &why); };
    {
      const auto script = Bytes(build.script), menu = Bytes(build.menu);
      Check(ScriptCall(script.data() + script.size(), f.pen) && !ScriptCall(menu.data() + menu.size(), f.pen), "a choice of the script is told from the right-click menu by its call of select");
      auto bad = script; bad[bad.size() - 5] = 0xff;
      Check(!ScriptCall(bad.data() + bad.size(), f.pen), "not a direct call: not a choice of the script");
    }
    Check(without(cell), "no grid conversion, no cell routine");
    Check(without(select), "no caller of cell, no select");
    {
      auto bad = bytes[3]; // the routine's own return pops another number of arguments: another routine
      const size_t at = c.selectEnd - 3 - w[select].va;
      const bool isRet = bad[at] == 0xc2; bad[at + 1] = 0x08;
      Window bw[5]; for (int k = 0; k < n; k++) bw[k] = w[k]; bw[select].bytes = bad.data();
      Check(isRet && !FindChoice(bw, n, &c, &why), "a caller that returns with ret 8 is not select");
    }
    {
      auto bad = bytes[2]; bool changed = false; // x * pitch without the origin added: not the grid conversion
      for (size_t i = 0; i + 6 <= bad.size() && !changed; i++) if (U32(&bad[i + 2]) == build.base + build.choice[4] && (bad[i] == 0x03 || bad[i] == 0x01 || bad[i] == 0x8b || bad[i + 1] == 0xa1)) { bad[i + 1] == 0xa1 ? bad[i + 2] ^= 0 : bad[i] = 0x2b; changed = bad[i] == 0x2b; }
      Window bw[5]; for (int k = 0; k < n; k++) bw[k] = w[k]; bw[cell].bytes = bad.data();
      Check(!changed || !FindChoice(bw, n, &c, &why), "another conversion is not the grid");
    }
    if (bytes[4].size()) (void)call;
  }
  Check(seenReg[3] && seenReg[6] && seenReg[7] && seenDirect, "covered: TextOutA through ebx, esi and edi, and called directly");
  Check(seenRet4 && seenRet8 && seenEcx, "covered: ret 4 and ret 8, the piece on the stack and in ecx");
  Check(seenFramed && seenAligned && seenPlain && seenNoRuby && seenNoTate, "covered: three prologues, a build without ruby and vertical text");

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
  {
    bool old[0x80] = {}; for (uint8_t v : Core) old[v] = true; // the 2001 grammar: ( / ) and { are text there
    const std::string p = S("\x82\xa4(\x8a\xbf/\x82\xa9)@");
    t = TextOf((const uint8_t *)p.data(), p.size(), text, sizeof text, old);
    Check(t > 2 && text[2] == '(', "a build without ruby shows its brackets");
  }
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
    auto placedOnly = [&](const std::string &s) { auto b = Wide(s); bool p = true; Control(b.data(), b.size(), &on, &pin, nullptr, nullptr, &p); return p; };
    Check(placedOnly("#cfg roles=0 nscripterRoles=3 nscripterHide=1 nscripterPlaced=1\r\n") && !placedOnly("#cfg roles=0 nscripterRoles=3 nscripterHide=1\r\n") && !placedOnly("#cfg nscripterPlaced=1\r\n"), "nscripterPlaced=1: only a piece with a place is left undrawn");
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
  {
    // the page left out is given back: the game's characters, each in the script's colour, at its own place, once
    const uint8_t piece[] = "\x82\xa0#ff0000\x82\xa2(\x8a\xbf/\x82\xa9)#0000ff@";
    Tok t[64]; COLORREF ink = RGB(255, 255, 255), inks[8];
    const int n = NScripterGive::Inks(piece, t, Tokens(piece, sizeof piece - 1, t, 64), &ink, inks, 8);
    Check(n == 3 && inks[0] == RGB(255, 255, 255) && inks[1] == RGB(255, 0, 0) && inks[2] == RGB(255, 0, 0) && ink == RGB(0, 0, 255),
          "colours: one for each drawn character, none for a reading, carried on to the next piece");
    static NScripterGive::Page page; page.w = 640; page.h = 480; page.cell = 24;
    HDC dc = CreateCompatibleDC(nullptr);
    BITMAPINFO bi = {}; bi.bmiHeader = {sizeof(BITMAPINFOHEADER), 1280, -960, 1, 32, BI_RGB};
    void *bits = nullptr; HBITMAP bmp = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &bits, nullptr, 0); HGDIOBJ was = SelectObject(dc, bmp);
    HFONT big = CreateFontA(-72, 36, 0, 0, FW_BOLD, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, ANTIALIASED_QUALITY, FIXED_PITCH, "");
    HGDIOBJ stock = SelectObject(dc, big); page.Font(dc); SelectObject(dc, stock); DeleteObject(big);
    const char bar[] = "\x81\xa1"; // a filled square
    page.Add(bar, 2, 100, 200, RGB(255, 0, 0)); page.Add(bar, 2, 100, 200, RGB(255, 0, 0)); page.Add(bar, 2, 126, 200, RGB(0, 255, 0)); page.Add(bar, 2, 60, 300, RGB(255, 255, 255), 1, 7);
    Check(page.count == 3 && page.font.lfHeight == -72, "the second, bold draw of a character is the same mark; the font is the game's");
    auto box = [&](int x0, int y0, int x1, int y1, COLORREF c) { GdiFlush(); int k = 0; for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) k += GetPixel(dc, x, y) == c; return k; };
    NScripterGive::Pen pen;
    NScripterGive::Draw(page, page.count, dc, 640, 461, pen);
    Check(box(100, 200, 126, 226, RGB(255, 0, 0)) > 60 && box(126, 200, 152, 226, RGB(0, 255, 0)) > 60 && !box(130, 200, 640, 480, RGB(255, 0, 0)) && !box(0, 230, 640, 290, RGB(255, 255, 255)),
          "drawn at the canvas place, unscaled under a window menu, in the size of the canvas");
    NScripterGive::Seen seen; NScripterGive::Look(page, page.count, dc, 640, 461, &seen);
    const bool kept = !NScripterGive::Gone(dc, seen);
    RECT all = {0, 0, 1280, 960}; FillRect(dc, &all, (HBRUSH)GetStockObject(BLACK_BRUSH));
    Check(seen.n == 3 && kept && NScripterGive::Gone(dc, seen), "the game painting over it is noticed");
    NScripterGive::Draw(page, page.count, dc, 1280, 960, pen);
    Check(box(200, 400, 252, 452, RGB(255, 0, 0)) > 240, "a client twice the canvas: twice the place and the size");
    {
      // The game draws a character three times the size and smooths it down; bold is a third of a pixel there, a whole one in GDI's small letters.
      // Given back it is the game's own letter: as dark in all as the large one, and not as thick as the small bold one
      auto weight = [&](HDC on, int x0, int y0, int x1, int y1) { GdiFlush(); double k = 0; for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) k += GetRValue(GetPixel(on, x, y)) / 255.; return k; };
      static NScripterGive::Page one; one.w = 640; one.h = 480; one.cell = 24;
      HFONT game = CreateFontA(-72, 0, 0, 0, FW_BOLD, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, ANTIALIASED_QUALITY, FIXED_PITCH, "\x82\x6c\x82\x72 \x83\x53\x83\x56\x83\x62\x83\x4e");
      HGDIOBJ back = SelectObject(dc, game); one.Font(dc);
      const char door[] = "\x96\xe5";
      FillRect(dc, &all, (HBRUSH)GetStockObject(BLACK_BRUSH)); SetBkMode(dc, TRANSPARENT); SetTextColor(dc, RGB(255, 255, 255)); TextOutA(dc, 300, 300, door, 2);
      const double want = weight(dc, 290, 290, 390, 390) / 9; SelectObject(dc, back); DeleteObject(game);
      one.Add(door, 2, 100, 100, RGB(255, 255, 255));
      NScripterGive::Pen rough, fine; fine.smooth = true; double got[2];
      for (int i = 0; i < 2; i++)
      {
        FillRect(dc, &all, (HBRUSH)GetStockObject(BLACK_BRUSH));
        NScripterGive::Draw(one, 1, dc, 640, 480, i ? fine : rough);
        got[i] = weight(dc, 95, 95, 135, 135);
      }
      printf("ink: the game's %.1f, given back %.1f, GDI's small bold %.1f\n", want, got[1], got[0]);
      Check(want > 50 && got[1] > want * .97 && got[1] < want * 1.03, "a letter given back is as thick as the game's");
      NScripterGive::Seen there; NScripterGive::Look(one, 1, dc, 640, 480, &there);
      Check(there.n == 1 && !NScripterGive::Gone(dc, there), "it is looked after like the others");
    }
    page.DropMenu(8); const bool other = page.count == 3;
    page.DropMenu(7); const bool noMenu = page.count == 2 && !page.marks[0].id;
    page.Drop();
    Check(other && noMenu && !page.count, "a closed menu leaves the dialogue; a turned page leaves nothing");
    SelectObject(dc, was); DeleteObject(bmp); DeleteDC(dc);
  }
  printf("NScripter text: %d failure(s)\n", Failures);
  return Failures;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// NScripter (the original nscr.exe builds, 2001 to 2026): the interpreter's text display routine, found by structure, and the
// grammar of one piece of a text line. Pure bytes, no hook types: selftest/nscriptertext.cpp runs the same code on the
// fixture and tools/engine-sigs/nscripter-text.cjs is the same algorithm in JS (docs/engine-nscripter-embed.md).
//
// The interpreter collects one piece of a text line (up to a click wait, $ % ? already expanded) and hands it to one
// routine, __thiscall show(this, const char *piece, int noWait). It walks the piece with a switch over the byte at the
// cursor, `cmp eax,range / ja / movzx r,byte [eax+classes] / jmp [r*4+targets]`. The class table says which bytes are
// commands of a text line (@ \ ! # / < > _ and blanks in every build; ( ) & { in the later ones); everything else is a
// two-byte character that is written to the log and drawn with TextOutA into a glyph bitmap. The signature is that switch
// with a known command set. What is needed from the routine is read from what it computes (X86Flow.h), not from one
// compiler's bytes: Visual C++ 6, 2003, 2008 and 2026 builds place the same computation differently. A routine that lacks any
// part of what hiding needs is refused as a whole: nothing is hooked, the game draws its text.
#pragma once
#include "X86Flow.h"
#include <vector>

namespace NScripterTextSig
{
  using X86Flow::U32;
  // the bytes that can be commands inside a text piece, and those every build has; a build with any other set is not this routine
  inline const uint8_t Controls[] = {0x00, 0x09, 0x20, 0x21, 0x23, 0x26, 0x28, 0x29, 0x2f, 0x3c, 0x3e, 0x40, 0x5c, 0x5f, 0x7b};
  inline const uint8_t Core[] = {0x00, 0x09, 0x20, 0x21, 0x23, 0x2f, 0x3c, 0x3e, 0x40, 0x5c, 0x5f};
  constexpr size_t Table = 0x7c, Back = 0x1000, Span = 0x4000, RubySpan = 0x900, CellSpan = 0x600, SelectSpan = 0x2000;
  constexpr int MaxDraws = 8;

  struct Window { uint32_t va; const uint8_t *bytes; size_t size; }; // a readable run of the image (a code section, a fixture window)
  // one use of TextOutA: the instruction after `mov r32,[TextOutA]` (reg: that register's x86 number, 6 esi), or a direct
  // `call [TextOutA]` (reg -1)
  struct Draw { uint32_t at; int reg; };
  struct Found
  {
    uint32_t show = 0, end = 0;      // the text routine [show, end)
    uint32_t glyph = 0;              // the first of draws
    int glyphReg = -1;
    int draws = 0; Draw draw[MaxDraws] = {};
    uint32_t ruby = 0, rubyGlyph = 0; // the ruby routine and its `call [TextOutA]`; 0 in a build whose text has no ruby
    bool pieceInEcx = false;         // a link-time optimized build: the piece in ecx, this on the stack
    bool command[0x80] = {};         // the command set of this build
    // where the routine starts drawing a piece (addresses of int globals; all 0 = not found; tate alone 0 = a build without
    // vertical text)
    struct Pen { uint32_t tate, col, row, pitchX, originX, pitchY, originY, canvasW, canvasH, fontH; } pen = {};
    // with room for ruby above the text (the script's rubyon) a character stands at the bottom of its row: `raise` runs then and
    // only then, `sub r32,[fontH]` after pitchY was loaded. grow: the global that also makes the rows themselves taller (not in
    // every build). 0 = the build has none
    uint32_t raise = 0, grow = 0;
  };

  // The code as the linker left it, for a build Windows loads somewhere else each time (2026-12-25: at 13 of 384 places the built-in
  // backlog's global was not found, or the choice routine seemed to start in its middle). The searches read bytes at every offset, and
  // a moved address holds bytes that look like an instruction or like another address at some places only. So they read a copy with the
  // image's own relocations taken back: what they find is the same wherever it stands. Without relocations the code is read as it is.
  constexpr uint32_t Linked = 0x400000;
  struct Unmoved
  {
    std::vector<uint8_t> bytes[16]; Window code[16] = {}; int n = 0;
    uint32_t delta = 0; // an address found here + delta = the address in the process
    Unmoved(const Window *w, int count, uint32_t base, const uint8_t *reloc, size_t size)
    {
      if (reloc && size >= 8) delta = base - Linked;
      for (n = 0; n < count && n < 16; n++)
      {
        code[n] = w[n];
        if (!delta) continue;
        bytes[n].assign(w[n].bytes, w[n].bytes + w[n].size);
        code[n] = {w[n].va - delta, bytes[n].data(), bytes[n].size()};
      }
      for (size_t p = 0; delta && p + 8 <= size;)
      {
        const uint32_t page = Linked + U32(reloc + p); const size_t block = U32(reloc + p + 4);
        if (block < 8 || block > size - p) break;
        for (size_t q = p + 8; q + 2 <= p + block; q += 2)
        {
          const uint32_t e = reloc[q] | reloc[q + 1] << 8, va = page + (e & 0xfff);
          if (e >> 12 != 3) continue; // HIGHLOW: four bytes
          for (int k = 0; k < n; k++)
            if (va >= code[k].va && (size_t)(va - code[k].va) + 4 <= code[k].size)
            {
              uint8_t *at = bytes[k].data() + (va - code[k].va);
              const uint32_t v = U32(at) - delta; memcpy(at, &v, 4);
            }
        }
        p += block;
      }
    }
    void Back(uint32_t &va) const { if (va) va += delta; }
    template <class... T> void Back(uint32_t &va, T &...more) const { Back(va); Back(more...); }
  };

  inline const Window *At(const Window *w, int n, uint32_t va)
  {
    for (int i = 0; i < n; i++) if (va >= w[i].va && va - w[i].va < w[i].size) return w + i;
    return nullptr;
  }
  inline const uint8_t *Read(const Window *w, int n, uint32_t va, size_t size)
  {
    for (int i = 0; i < n; i++)
      if (va >= w[i].va && va - w[i].va <= w[i].size && size <= w[i].size - (va - w[i].va)) return w[i].bytes + (va - w[i].va);
    return nullptr;
  }
  inline bool Slot(const uint32_t *slots, int n, uint32_t v) { for (int i = 0; i < n; i++) if (slots[i] == v) return true; return false; }

  // a routine with an exception frame starts here: [push ebp / mov ebp,esp [/ and esp,-8]] push -1, push the handler, read
  // fs:[0]. Every compiler puts routines on 16-byte boundaries.
  inline bool Prologue(const Window &w, size_t k)
  {
    const uint8_t *b = w.bytes;
    if (((w.va + k) & 15) || k + 20 > w.size) return false;
    if (b[k] == 0x55 && b[k + 1] == 0x8b && b[k + 2] == 0xec) { k += 3; if (b[k] == 0x83 && b[k + 1] == 0xe4) k += 3; }
    return b[k] == 0x6a && b[k + 1] == 0xff && b[k + 2] == 0x68 && b[k + 7] == 0x64 && b[k + 8] == 0xa1 && U32(b + k + 9) == 0;
  }
  // how a routine uses TextOutA in [from, to); -1 when it is used in a way this does not know or too often
  inline int DrawsIn(const Window &w, size_t from, size_t to, const uint32_t *slots, int nslots, Draw *out)
  {
    int n = 0;
    for (size_t i = from; i < to;)
    {
      X86Flow::Insn d;
      if (!X86Flow::Decode(w.bytes, w.size, i, &d)) return -1;
      if (d.abs && Slot(slots, nslots, (uint32_t)d.disp))
      {
        if (n == MaxDraws) return -1;
        if (d.op == 0xff && d.reg == 2) out[n++] = {w.va + (uint32_t)i, -1};
        else if (((d.op == 0x8b && !d.w16) || d.op == 0xa1) && d.reg != 4) out[n++] = {w.va + (uint32_t)(i + d.n), d.op == 0xa1 ? 0 : d.reg};
        else return -1;
      }
      i += d.n;
    }
    return n;
  }
  // every value a routine makes, as lists by kind, in order
  struct Facts
  {
    std::vector<X86Flow::Val> tri, stride, dec, sub, pos, grid;
    std::vector<X86Flow::Event> zero, stored;
    bool pieceInEcx = false, pieceOnStack = false, readable = false;
  };
  inline Facts FactsOf(const Window &w, size_t from, size_t to)
  {
    Facts f;
    f.readable = X86Flow::Flow(w.bytes, w.size, from, to, [&](const X86Flow::Event &e) {
      if (e.t == X86Flow::Value)
      {
        auto *l = e.v.k == X86Flow::Tri ? &f.tri : e.v.k == X86Flow::Stride ? &f.stride : e.v.k == X86Flow::Dec ? &f.dec : e.v.k == X86Flow::Sub ? &f.sub : e.v.k == X86Flow::Pos ? &f.pos : e.v.k == X86Flow::Grid ? &f.grid : nullptr;
        if (l) l->push_back(e.v);
      }
      else if (e.t == X86Flow::Zero) f.zero.push_back(e);
      else if (e.t == X86Flow::Stored) { if (e.v.k == X86Flow::Load) f.stored.push_back(e); }
      else if (e.v.Source() == 1) f.pieceInEcx = true;
      else if (e.v.Source() == 4) f.pieceOnStack = true;
    });
    return f;
  }
  // the game's canvas: its width is the global a 24-bit row is computed from, its height the next global that is used less
  // one (the clip against the last line follows the clip against the last column)
  inline bool CanvasOf(const Facts &f, uint32_t *w, uint32_t *h)
  {
    if (f.stride.empty()) return false;
    for (const auto &s : f.stride) if (s.a != f.stride[0].a) return false;
    *w = f.stride[0].a;
    bool clip = false;
    for (const auto &d : f.dec) { if (d.a == *w) clip = true; else if (clip) { *h = d.a; return true; } }
    return false;
  }

  struct Choice
  {
    uint32_t cell = 0, select = 0, selectEnd = 0;                                          // routines
    bool registers = false;                                                                // the link-time optimized convention
    uint32_t pitchX = 0, originX = 0, pitchY = 0, originY = 0, canvasW = 0, screenH = 0;    // addresses of the grid's globals (int each)
  };
  inline bool FindChoice(const Window *w, int windows, Choice *out, const char **why);

  // ---- where the routine starts drawing a piece (horizontal text) ----
  // x = column * pitchX + originX, y = row * pitchY + originY, all globals. With vertical text (tate) the column runs along y:
  // y = column * pitchY + originY. The pending vertical flag becomes the live one when column and row are both 0, which names
  // all three; a build without vertical text has one x and one y, told apart by the choice routine's grid. The font's height
  // is the second of the two globals that are tripled for the oversized glyph (width, height).
  inline bool PenOf(const Facts &f, const Choice *grid, Found::Pen *out)
  {
    uint32_t canvasW = 0, canvasH = 0, sizes[2] = {}; int n = 0;
    if (!CanvasOf(f, &canvasW, &canvasH)) return false;
    for (const auto &t : f.tri) if (t.a != canvasW && n < 2 && !(n && sizes[0] == t.a)) sizes[n++] = t.a;
    if (n < 2) return false;
    auto other = [](const X86Flow::Val &v, uint32_t g) { return v.a == g ? v.b : v.b == g ? v.a : 0u; };
    auto has = [&](uint32_t p, uint32_t g, uint32_t o) { for (const auto &v : f.pos) if (v.c == o && ((v.a == p && v.b == g) || (v.a == g && v.b == p))) return true; return false; };
    uint32_t tate = 0, cells[2] = {};
    for (const auto &s : f.stored)
    {
      uint32_t z[2] = {}; int zn = 0;
      for (const auto &e : f.zero) if (e.to == (int64_t)s.next && e.at < s.at) { if (zn < 2) z[zn] = e.g; zn++; }
      if (zn != 2 || z[0] == z[1]) continue;
      if (tate && tate != s.g) return false;
      tate = s.g; cells[0] = z[0]; cells[1] = z[1];
    }
    Found::Pen pen = {}; int found = 0;
    auto add = [&](Found::Pen p) { if (found && !memcmp(&p, &pen, sizeof p)) return; found++; pen = p; };
    for (int k = 0; k < 2; k++)
    {
      if (!tate && (k || !grid)) break;
      for (const auto &x : f.pos) for (const auto &y : f.pos)
      {
        if (tate)
        {
          const uint32_t col = cells[k], row = cells[1 - k], px = other(x, col), py = other(y, row);
          if (!px || !py || x.c == y.c || !has(py, col, y.c) || has(px, row, x.c)) continue;
          add({tate, col, row, px, x.c, py, y.c, canvasW, canvasH, sizes[1]});
        }
        else
        {
          if (x.c != grid->originX || y.c != grid->originY) continue;
          const uint32_t col = other(x, grid->pitchX), row = other(y, grid->pitchY);
          if (!col || !row || col == row || has(grid->pitchY, col, grid->originY)) continue;
          add({0, col, row, grid->pitchX, grid->originX, grid->pitchY, grid->originY, canvasW, canvasH, sizes[1]});
        }
      }
    }
    if (found != 1) return false;
    // the ruby line's offset is the line height less the font height: where it is computed it has to be the same font
    for (const auto &s : f.sub) if (s.a == pen.pitchY && s.b == sizes[0]) return false;
    *out = pen;
    return true;
  }

  // the first `sub r32,[fontH]` of the routine, jumped over by a short je when there is no room for ruby (Found::raise). -> false
  // when a build does it in another way: then the row alone does not say where a character is
  inline bool RaiseOf(const Window &w, Found *f)
  {
    const size_t from = f->show - w.va, end = f->end - w.va;
    X86Flow::Insn d; size_t last = 0; int lastOp = 0;
    for (size_t i = from; i < end && X86Flow::Decode(w.bytes, w.size, i, &d); last = i, lastOp = d.op, i += d.n)
    {
      if (d.op != 0x2b || !d.abs || (uint32_t)d.disp != f->pen.fontH) continue;
      const size_t past = i + (size_t)w.bytes[last + 1];
      if (lastOp != 0x74 || past <= i || past > i + 0x30 || !X86Flow::Hookable(w.bytes, w.size, from, end, i)) return false;
      f->raise = w.va + (uint32_t)i;
      for (size_t k = i + d.n; k < past && X86Flow::Decode(w.bytes, w.size, k, &d); k += d.n) if (d.abs) { f->grow = (uint32_t)d.disp; break; }
      return true;
    }
    return true;
  }

  // slots: the module's import slots of TextOutA. -> true with *out when the image holds exactly one such routine;
  // otherwise false and *why says what was missing.
  inline bool Find(const Window *w, int windows, const uint32_t *slots, int nslots, Found *out, const char **why)
  {
    int hits = 0;
    const char *reason = nullptr;
    auto no = [&](const char *r) { if (!reason) reason = r; };
    Found found; Facts kept;
    for (int s = 0; s < windows; s++)
    {
      const uint8_t *b = w[s].bytes;
      const size_t size = w[s].size;
      for (size_t i = 0; i + 24 <= size; i++)
      {
        if (b[i] != 0x83 || b[i + 1] != 0xf8 || (b[i + 2] != 0x7b && b[i + 2] != 0x5f)) continue;
        const size_t range = (size_t)b[i + 2] + 1;
        size_t j = i + 3;
        if (b[j] == 0x77) j += 2; else if (b[j] == 0x0f && b[j + 1] == 0x87) j += 6; else continue;
        // movzx r32,byte [eax+classes], or the older xor r32,r32 / mov r8,[eax+classes]
        X86Flow::Insn d, jump; int clean = -1;
        if (!X86Flow::Decode(b, size, j, &d)) continue;
        if (d.op == 0x33 && d.mod == 3 && d.reg == d.rm) { clean = d.reg; j += d.n; if (!X86Flow::Decode(b, size, j, &d)) continue; }
        if (d.base != 0 || d.index >= 0 || d.mod != 2 || !(clean < 0 ? d.op == 0x0fb6 : d.op == 0x8a && d.reg == clean)) continue;
        const int index = d.reg; const uint32_t classes = (uint32_t)d.disp;
        j += d.n;
        if (!X86Flow::Decode(b, size, j, &jump) || jump.op != 0xff || jump.reg != 4 || jump.base >= 0 || jump.index != index || jump.scale != 4) continue;
        const uint32_t targets = (uint32_t)jump.disp;
        const uint8_t *table = Read(w, windows, classes, range);
        if (!table) { no("class table unreadable"); continue; }
        Found f;
        for (size_t k = 0; k < range; k++) f.command[k] = table[k] != table[0x41];
        bool known = true;
        for (uint8_t c : Core) known = known && f.command[c];
        for (size_t k = 0; k < range; k++) if (f.command[k]) { bool in = false; for (uint8_t c : Controls) in = in || c == k; known = known && in; }
        if (!known) { no("command set differs"); continue; }
        size_t start = size;
        for (size_t k = i; k + Back > i; k--) { if (Prologue(w[s], k)) { start = k; break; } if (!k) break; }
        if (start == size) { no("no prologue before the switch"); continue; }
        if (targets <= w[s].va + i || targets - w[s].va > start + Span || targets - w[s].va > size) { no("jump table out of range"); continue; }
        const size_t end = targets - w[s].va;
        const Facts facts = FactsOf(w[s], start, end);
        if (!facts.readable) { no("routine unreadable"); continue; }
        // where the piece comes in: the argument whose bytes the routine reads. (piece, noWait) on the stack; the 2001 build has
        // no noWait; a link-time optimized build passes the piece in ecx and this on the stack.
        int ret = -1; bool oneRet = true; std::vector<uint32_t> calls;
        for (size_t k = start; k < end;)
        {
          if (!X86Flow::Decode(b, size, k, &d)) break;
          if (X86Flow::IsRet(d)) { const int n = d.op == 0xc2 ? d.imm : 0; if (ret >= 0 && ret != n) oneRet = false; ret = n; }
          if (d.op == 0xe8) calls.push_back(w[s].va + (uint32_t)k + 5 + (uint32_t)d.imm);
          k += d.n;
        }
        if (!oneRet || !(facts.pieceInEcx ? ret == 4 && !facts.pieceOnStack : facts.pieceOnStack && (ret == 4 || ret == 8))) { no("calling convention"); continue; }
        f.draws = DrawsIn(w[s], start, end, slots, nslots, f.draw);
        bool fits = f.draws > 0;
        for (int k = 0; k < f.draws; k++) fits = fits && X86Flow::Hookable(b, size, start, end, f.draw[k].at - w[s].va) && !(k && f.draw[k].at < f.draw[k - 1].at + 5);
        if (!fits) { no("glyph draws not known"); continue; }
        int rubies = 0;
        for (size_t c = 0; c < calls.size(); c++)
        {
          const uint32_t t = calls[c];
          if (t >= w[s].va + start && t < w[s].va + end) continue;
          bool seen = false;
          for (size_t q = 0; q < c; q++) seen = seen || calls[q] == t;
          const Window *r = seen ? nullptr : At(w, windows, t);
          const size_t to = r ? X86Flow::RoutineEnd(r->bytes, r->size, t - r->va, RubySpan) : 0;
          Draw one[MaxDraws];
          if (!to || DrawsIn(*r, t - r->va, to, slots, nslots, one) != 1 || one[0].reg >= 0 || !X86Flow::Hookable(r->bytes, r->size, t - r->va, to, one[0].at - r->va)) continue;
          rubies++; f.ruby = t; f.rubyGlyph = one[0].at;
        }
        if (rubies > 1 || (!rubies && f.command['('])) { no("ruby routine not found once"); continue; }
        f.show = w[s].va + (uint32_t)start; f.end = w[s].va + (uint32_t)end;
        f.glyph = f.draw[0].at; f.glyphReg = f.draw[0].reg;
        f.pieceInEcx = facts.pieceInEcx;
        found = f; kept = facts; hits++;
      }
    }
    if (hits != 1) { if (why) *why = hits ? "more than one text routine" : reason ? reason : "no text switch"; return false; }
    Choice choice; const char *unused = nullptr;
    const bool grid = FindChoice(w, windows, &choice, &unused);
    if (!PenOf(kept, grid ? &choice : nullptr, &found.pen) || !RaiseOf(*At(w, windows, found.show), &found)) found.pen = {};
    *out = found;
    return true;
  }

  // ---- the choice routines ----
  // cell(this, text, int *x, int *y, colour) draws a string at a cell of the text window: a coordinate below zero is pixels
  // (`neg`), otherwise `x * pitchX + originX`, then the same for y. select(this, count, x, y, char **texts) is the one routine
  // that calls cell at least three times and returns with ret 10h. A link-time optimized build has another convention for
  // both: cell(text, x, colour) with y in ecx and this in edx (ret 0Ch), select(this, count, x, y, texts) all on the stack
  // (ret 14h).
  inline bool CellAt(const Window &w, size_t from, Choice *out)
  {
    const size_t end = X86Flow::RoutineEnd(w.bytes, w.size, from, 0x3000);
    size_t to = end && end < from + CellSpan ? end : from + CellSpan;
    if (to > w.size) to = w.size;
    int neg = 0; size_t stop = from;
    for (X86Flow::Insn d; stop < to && X86Flow::Decode(w.bytes, w.size, stop, &d) && stop + d.n <= to; stop += d.n) if (d.op == 0xf7 && d.reg == 3 && d.mod == 3) neg++;
    if (neg < 2) return false;
    const Facts f = FactsOf(w, from, stop);
    if (!f.readable || f.grid.size() < 2) return false;
    const auto &x = f.grid[0], &y = f.grid[1];
    Choice c;
    if (x.a == y.a || x.b == y.b || !CanvasOf(f, &c.canvasW, &c.screenH)) return false;
    if (x.c != 8 || (y.c != 12 && y.c != 1)) return false; // x is the pointer after the text; y the next one, or ecx
    c.cell = w.va + (uint32_t)from; c.registers = y.c == 1;
    c.pitchX = x.a; c.originX = x.b; c.pitchY = y.a; c.originY = y.b;
    *out = c;
    return true;
  }
  inline bool FindChoice(const Window *w, int windows, Choice *out, const char **why)
  {
    std::map<uint32_t, std::vector<uint32_t>> called; // every routine that is called directly, with its call sites
    for (int s = 0; s < windows; s++)
      for (size_t k = 0; k + 5 <= w[s].size; k++)
      {
        if (w[s].bytes[k] != 0xe8) continue;
        const uint32_t t = w[s].va + (uint32_t)k + 5 + U32(w[s].bytes + k + 1);
        if (!(t & 15) && At(w, windows, t)) called[t].push_back(w[s].va + (uint32_t)k);
      }
    Choice found; int hits = 0, cells = 0;
    for (const auto &c : called)
    {
      if (c.second.size() < 3) continue;
      const Window *r = At(w, windows, c.first);
      Choice cell;
      if (!CellAt(*r, c.first - r->va, &cell)) continue;
      cells++;
      std::map<uint32_t, std::pair<uint32_t, int>> owners; // the routine a call is in: the nearest one before it that reaches it
      for (uint32_t site : c.second)
      {
        const Window *o = At(w, windows, site);
        for (auto it = called.upper_bound(site); it != called.begin();)
        {
          --it;
          const uint32_t v = it->first;
          if (v < o->va || site - v > SelectSpan) break;
          const size_t e = X86Flow::RoutineEnd(o->bytes, o->size, v - o->va, SelectSpan);
          if (!e || o->va + e <= site) continue;
          auto &q = owners[v]; q.first = o->va + (uint32_t)e; q.second++;
          break;
        }
      }
      for (const auto &o : owners)
      {
        if (o.second.second < 3) continue;
        const uint8_t *ret = Read(w, windows, o.second.first - 3, 3);
        if (!ret || ret[0] != 0xc2 || ret[2] || ret[1] != (cell.registers ? 0x14 : 0x10)) continue;
        found = cell; found.select = o.first; found.selectEnd = o.second.first; hits++;
      }
    }
    if (hits != 1) { if (why) *why = hits ? "more than one select routine" : cells ? "no select routine" : "no cell routine"; return false; }
    *out = found;
    return true;
  }
  // Who called select, from the code before the return address `back`. The commands of the script (select, selgosub, selnum) hand it the
  // text cursor, both globals loaded right before the call; the right-click menu hands it 0, 0 and its own list.
  constexpr int CallSpan = 0x1d; // the call itself and the 24 bytes before it
  inline bool ScriptCall(const uint8_t *back, const Found::Pen &pen)
  {
    if (back[-5] != 0xe8) return false;
    bool col = false, row = false;
    for (const uint8_t *p = back - CallSpan; p + 4 <= back - 5; p++) { col = col || U32(p) == pen.col; row = row || U32(p) == pen.row; }
    return col && row;
  }
  // one option on the game's canvas: the cell (or pixel, when negative) the routine was given, and its length in bytes
  struct Box { int x, y, w, h; };
  // Some windowed builds clip the bottom by one menu bar without scaling
  // the canvas. The menu metric can include its shared one-pixel border.
  inline int VisibleHeight(int w, int h, int clientW, int clientH, int menuH)
  {
    if (w != clientW || clientH < 240 || clientH >= h || menuH <= 0) return h;
    const int clipped = h - clientH;
    return clipped == menuH || clipped == menuH - 1 ? clientH : h;
  }
  // The select routine measures whole two-byte cells. Even length alone also
  // accepts pairs of ASCII letters, which do not fit these cells.
  inline bool WholeCells(const char *text, size_t length)
  {
    if (!text || !length || (length & 1)) return false;
    for (size_t i = 0; i < length; i += 2)
    {
      const auto a = (uint8_t)text[i], b = (uint8_t)text[i + 1];
      if (!((a >= 0x81 && a <= 0x9f) || (a >= 0xe0 && a <= 0xfc))) return false;
      if (b < 0x40 || b == 0x7f || b > 0xfc) return false;
    }
    return true;
  }
  inline Box OptionBox(int cx, int cy, size_t bytes, int pitchX, int originX, int pitchY, int originY)
  {
    if (pitchX < 1 || pitchX > 256 || pitchY < 1 || pitchY > 256 ||
        cx < -8192 || cx > 8192 || cy < -8192 || cy > 8192 ||
        originX < -8192 || originX > 8192 || originY < -8192 || originY > 8192) return {};
    Box r;
    r.x = cx < 0 ? -cx : cx * pitchX + originX;
    r.y = cy < 0 ? -cy : cy * pitchY + originY;
    r.w = (int)(bytes / 2) * pitchX;
    r.h = pitchY;
    return r;
  }
  inline bool Fits(const Box &b, int w, int h)
  {
    return w >= 320 && w <= 8192 && h >= 240 && h <= 8192 && b.w > 0 && b.h > 0 &&
           b.x >= 0 && b.y >= 0 && b.x <= w - b.w && b.y <= h - b.h;
  }

  // ---- one piece of a text line ----
  enum Kind : uint8_t { Command = 0, Char = 1, Reading = 2 }; // Reading: a character of a ruby reading (between / and ) )
  struct Tok { uint16_t at, n; Kind kind; };
  // command: the command set of the build, null = every known one (a 2001 build has no ruby and no {...}: ( / ) are not commands of its text)
  inline bool IsControl(uint8_t c, const bool *command) { if (command) return c < 0x80 && command[c]; for (uint8_t v : Controls) if (v == c) return true; return false; }
  // -> number of tokens (at most cap); a piece longer than 0xffff bytes is not a text piece
  inline int Tokens(const uint8_t *p, size_t n, Tok *out, int cap, const bool *command = nullptr)
  {
    if (n > 0xffff) return 0;
    int count = 0, ruby = 0;
    auto digits = [&](size_t k) { while (k < n && p[k] >= 0x30 && p[k] <= 0x39) k++; return k; };
    for (size_t i = 0; i < n && count < cap;)
    {
      const uint8_t c = p[i];
      size_t e = i + 1;
      Kind kind = Command;
      if (!IsControl(c, command)) { e = i + 2 < n ? i + 2 : n; kind = ruby == 2 ? Reading : Char; }
      else if (c == 0x21) { const uint8_t d = i + 1 < n ? p[i + 1] : 0; if (d == 0x73 && i + 2 < n && p[i + 2] == 0x64) e = i + 3; else if (d == 0x73 || d == 0x64 || d == 0x77) e = digits(i + 2); }
      else if (c == 0x23) e = i + 7 < n ? i + 7 : n;
      else if (c == 0x26 || c == 0x3c) e = digits(i + 1);
      else if (c == 0x28) ruby = 1;
      else if (c == 0x2f) { if (ruby == 1) ruby = 2; }
      else if (c == 0x29) ruby = 0;
      else if (c == 0x5f) { if (i + 1 < n && (p[i + 1] == 0x40 || p[i + 1] == 0x5c)) e = i + 2; }
      else if (c == 0x7b) { size_t k = i + 1; while (k < n && p[k] != 0x7d) k++; e = k + 1 < n ? k + 1 : n; }
      out[count++] = Tok{(uint16_t)i, (uint16_t)(e - i), kind};
      i = e;
    }
    return count;
  }
  // the text of the piece: its characters without commands and ruby readings. -> bytes written (at most cap)
  inline size_t TextOf(const uint8_t *p, size_t n, uint8_t *out, size_t cap, const bool *command = nullptr)
  {
    Tok t[1024];
    const int count = Tokens(p, n, t, 1024, command);
    size_t w = 0;
    for (int i = 0; i < count; i++)
      if (t[i].kind == Char && w + t[i].n <= cap) { memcpy(out + w, p + t[i].at, t[i].n); w += t[i].n; }
    return w;
  }
  // a reply that shows nothing: only blanks (ASCII space, tab, line breaks, the full-width space 81 40)
  inline bool Blank(const uint8_t *r, size_t n)
  {
    for (size_t i = 0; i < n; i++)
    {
      if (r[i] == 0x20 || r[i] == 0x09 || r[i] == 0x0a || r[i] == 0x0d) continue;
      if (r[i] == 0x81 && i + 1 < n && r[i + 1] == 0x40) { i++; continue; }
      return false;
    }
    return true;
  }
  // ---- the control file (core/engine-draw.cjs: %TEMP%\MeguLit\draw\<pid>.txt, UTF-16LE with BOM; ASCII is read too) ----
  // On only when the first complete line is "#cfg ..." with the exact token nscripterText=1 once. A "#table nscripter
  // show=<hex rva> glyph= ruby= rubyGlyph=" line (draw.engineTable of the version layer) pins the build: it must be complete
  // and agree with what the signature found, or the hooks stay off. No table = the signature alone.
  struct Pin { bool has = false; uint32_t show = 0, glyph = 0, ruby = 0, rubyGlyph = 0; int logSprite = -1; };
  inline bool Hex(const char *s, size_t n, uint32_t *v)
  {
    if (!n || n > 8) return false;
    uint32_t x = 0;
    for (size_t i = 0; i < n; i++)
    {
      const char c = s[i];
      const int d = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1;
      if (d < 0) return false;
      x = x << 4 | (uint32_t)d;
    }
    *v = x;
    return true;
  }
  // Old profiles granted dialogue and select together. Independent permissions
  // use a separate token so an older DLL does not accidentally hide both.
  enum Role : unsigned { Body = 1, Options = 2, Backlog = 4 };
  inline bool Control(const uint8_t *b, size_t n, bool *on, Pin *pin, bool *hide = nullptr, unsigned *roles = nullptr, bool *placed = nullptr)
  {
    *on = false; *pin = Pin{};
    if (hide) *hide = false;
    if (roles) *roles = 0;
    if (placed) *placed = false;
    unsigned mask = 0;
    bool hideCfg = false, placedCfg = false; int hideSeen = 0;
    char text[4096]; size_t len = 0;
    const bool wide = (n >= 2 && b[0] == 0xff && b[1] == 0xfe) || (n >= 2 && b[1] == 0);
    for (size_t i = (n >= 2 && b[0] == 0xff && b[1] == 0xfe) ? 2 : 0; i < n && len + 1 < sizeof text; i += wide ? 2 : 1)
    {
      if (wide && i + 1 >= n) break;
      const bool ascii = !wide || b[i + 1] == 0;
      text[len++] = ascii && b[i] < 0x80 ? (char)b[i] : '?';
    }
    text[len] = 0;
    bool first = true, cfg = false, tableBad = false;
    int tables = 0;
    for (size_t a = 0; a < len;)
    {
      size_t e = a; while (e < len && text[e] != '\n') e++;
      const bool complete = e < len;
      size_t l = e; if (l > a && text[l - 1] == '\r') l--;
      if (first)
      {
        first = false;
        if (!complete || l - a < 5 || memcmp(text + a, "#cfg ", 5)) return false;
        int seen = 0;
        for (size_t t = a + 5; t < l;)
        {
          while (t < l && (text[t] == ' ' || text[t] == '\t')) t++;
          size_t u = t; while (u < l && text[u] != ' ' && text[u] != '\t') u++;
          if (u - t >= 14 && !memcmp(text + t, "nscripterText=", 14)) { seen++; if (u - t == 15 && text[t + 14] == '1') mask = Body | Options; }
          else if (u - t >= 15 && !memcmp(text + t, "nscripterRoles=", 15))
          {
            seen++;
            if (u - t == 16 && text[t + 15] >= '1' && text[t + 15] <= '7') mask = text[t + 15] - '0';
          }
          else if (u - t >= 14 && !memcmp(text + t, "nscripterHide=", 14)) { hideSeen++; hideCfg = u - t == 15 && text[t + 14] == '1'; }
          else if (u - t == 17 && !memcmp(text + t, "nscripterPlaced=1", 17)) placedCfg = true; // only ever hides less
          t = u;
        }
        cfg = seen == 1 && mask != 0;
      }
      else if (l - a >= 16 && !memcmp(text + a, "#table nscripter", 16) && (l - a == 16 || text[a + 16] == ' '))
      {
        tables++;
        if (!complete) tableBad = true;
        Pin p; p.has = true; unsigned got = 0;
        for (size_t t = a + 16; t < l;)
        {
          while (t < l && text[t] == ' ') t++;
          size_t u = t; while (u < l && text[u] != ' ') u++;
          size_t q = t; while (q < u && text[q] != '=') q++;
          if (q < u)
          {
            uint32_t v = 0; const size_t k = q - t; const bool hex = Hex(text + q + 1, u - q - 1, &v);
            auto key = [&](const char *name, uint32_t *to, unsigned bit) { if (k == strlen(name) && !memcmp(text + t, name, k)) { if (!hex || (got & bit)) tableBad = true; *to = v; got |= bit; } };
            key("show", &p.show, 1); key("glyph", &p.glyph, 2); key("ruby", &p.ruby, 4); key("rubyGlyph", &p.rubyGlyph, 8);
            if (k == 9 && !memcmp(text + t, "logSprite", 9))
            {
              // Sprite indices in scripts are decimal. All other keys above are RVAs.
              if (p.logSprite >= 0 || u <= q + 1 || u - q > 4) tableBad = true;
              else
              {
                p.logSprite = 0;
                for (size_t j = q + 1; j < u; j++)
                {
                  if (text[j] < '0' || text[j] > '9') { tableBad = true; break; }
                  p.logSprite = 10 * p.logSprite + text[j] - '0';
                }
              }
            }
          }
          t = u;
        }
        if (got != 15) tableBad = true;
        *pin = p;
      }
      a = e + 1;
    }
    if (tables > 1 || tableBad) { *pin = Pin{}; return false; }
    if ((mask & Backlog) && pin->logSprite < 0) cfg = false;
    *on = cfg;
    if (roles && cfg) *roles = mask;
    if (hide) *hide = cfg && hideSeen == 1 && hideCfg;
    if (placed) *placed = cfg && placedCfg;
    return true;
  }
  inline bool Agrees(const Pin &p, const Found &f, uint32_t base)
  {
    return !p.has || (p.show == f.show - base && p.glyph == f.glyph - base && p.ruby == (f.ruby ? f.ruby - base : 0) && p.rubyGlyph == (f.rubyGlyph ? f.rubyGlyph - base : 0));
  }
}

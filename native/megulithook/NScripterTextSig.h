// SPDX-License-Identifier: GPL-3.0-or-later
// NScripter (the original nscr.exe builds): the interpreter's text display routine, found by structure, and the grammar of
// one piece of a text line. Pure bytes, no hook types: selftest/nscriptertext.cpp runs the same code on the fixture and
// tools/engine-sigs/nscripter-text.cjs is the same algorithm in JS (docs/engine-nscripter-embed.md).
//
// The interpreter collects one piece of a text line (up to a click wait, $ % ? already expanded) and hands it to one
// routine, __thiscall show(this, const char *piece, int noWait). It walks the piece with a switch over the byte at the
// cursor, `cmp eax,7Bh / ja / movzx ecx,byte [eax+classes] / jmp [ecx*4+targets]`. The class table says which bytes are
// commands of a text line (@ \ ! # & ( ) / < > _ { and blanks); everything else is a two-byte character that is written to
// the log and drawn with TextOutA into a glyph bitmap. The signature is that switch with exactly that command set. The
// routine starts at the SEH prologue before the switch and ends at the jump table after it. Its glyph draws (the glyph and
// its bold copy) call TextOutA through one register loaded once (`mov r32,[TextOutA]`); the ruby routine is the one routine
// it calls that takes seven stack arguments (`ret 1Ch`) and has exactly one `call [TextOutA]`.
#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>

namespace NScripterTextSig
{
  // the bytes that are commands inside a text piece; a build with another set is not this routine
  inline const uint8_t Controls[] = {0x00, 0x09, 0x20, 0x21, 0x23, 0x26, 0x28, 0x29, 0x2f, 0x3c, 0x3e, 0x40, 0x5c, 0x5f, 0x7b};
  constexpr size_t Table = 0x7c, Back = 0x1000, Span = 0x4000, RubySpan = 0x900, SehSize = 21;

  struct Window { uint32_t va; const uint8_t *bytes; size_t size; }; // a readable run of the image (a code section, a fixture window)
  struct Found
  {
    uint32_t show = 0, end = 0;      // the text routine [show, end)
    uint32_t glyph = 0;              // the instruction after `mov r32,[TextOutA]`: `mov [esp+disp32],r32'`, 7 bytes
    int glyphReg = -1;               // the register that holds TextOutA there (x86 number: 6 esi, 7 edi)
    uint32_t ruby = 0, rubyGlyph = 0; // the ruby routine and its `call [TextOutA]`
    // where the routine starts drawing a piece (addresses of int globals; all 0 = not found: the piece is still read and hidden)
    struct Pen { uint32_t tate, col, row, pitchX, originX, pitchY, originY, canvasW, fontH; } pen = {};
  };

  inline uint32_t U32(const uint8_t *p) { uint32_t v; memcpy(&v, p, 4); return v; }
  inline const uint8_t *Read(const Window *w, int n, uint32_t va, size_t size)
  {
    for (int i = 0; i < n; i++)
      if (va >= w[i].va && va - w[i].va <= w[i].size && size <= w[i].size - (va - w[i].va)) return w[i].bytes + (va - w[i].va);
    return nullptr;
  }
  inline bool Seh(const uint8_t *b, size_t size, size_t i)
  {
    static const int p[SehSize] = {0x6a, 0xff, 0x68, -1, -1, -1, -1, 0x64, 0xa1, 0, 0, 0, 0, 0x50, 0x64, 0x89, 0x25, 0, 0, 0, 0};
    if (i + SehSize > size) return false;
    for (size_t k = 0; k < SehSize; k++) if (p[k] >= 0 && b[i + k] != p[k]) return false;
    return true;
  }
  inline bool Slot(const uint32_t *slots, int n, uint32_t v) { for (int i = 0; i < n; i++) if (slots[i] == v) return true; return false; }
  // `call [TextOutA]` sites in [from, to): the count, the first one in *first
  inline int Sites(const uint8_t *b, size_t from, size_t to, const uint32_t *slots, int n, size_t *first)
  {
    int count = 0;
    for (size_t i = from; i + 6 <= to; i++)
      if (b[i] == 0xff && b[i + 1] == 0x15 && Slot(slots, n, U32(b + i + 2))) { if (!count++) *first = i; }
    return count;
  }

  // slots: the module's import slots of TextOutA. -> true with *out when the image holds exactly one such routine;
  // otherwise false and *why says what was missing.
  // x = column * pitchX + originX, y = row * pitchY + originY (horizontal text, taken when the vertical flag is 0). Before it the
  // routine reads the canvas width (the height is the int after it) and loads originY; before CreateFontA it reads the font's
  // width and height and tests the same flag. -1 any byte, -2.. a global's address (4 bytes).
  inline bool Pattern(const uint8_t *b, size_t size, size_t i, const int *p, size_t n, uint32_t *got)
  {
    size_t k = i;
    for (size_t j = 0; j < n; j++)
    {
      if (p[j] <= -2) { if (k + 4 > size) return false; got[-p[j] - 2] = U32(b + k); k += 4; }
      else { if (k >= size || (p[j] >= 0 && b[k] != p[j])) return false; k++; }
    }
    return true;
  }
  inline bool Once(const uint8_t *b, size_t from, size_t to, size_t size, const int *p, size_t n, uint32_t *got, size_t *at)
  {
    int hits = 0; uint32_t tmp[8] = {};
    for (size_t i = from; i < to; i++) if (Pattern(b, size, i, p, n, tmp)) { if (!hits++) { *at = i; memcpy(got, tmp, 8 * sizeof *tmp); } }
    return hits == 1;
  }
  inline bool PenOf(const uint8_t *b, size_t size, size_t start, size_t end, Found::Pen *out)
  {
    static const int pen[] = {0xa1, -2, 0x0f, 0xaf, 0x05, -3, 0x8b, 0x3d, -4, 0x8a, 0x54, 0x24, 0x17, 0x03, 0xc7, 0x89, 0x44, 0x24, 0x18, 0xa1, -5, 0x8b, 0xd8, 0x0f, 0xaf, 0x1d, -6, 0x03, 0xde};
    static const int canvas[] = {0x8b, 0x0d, -2, 0x2b, 0xc2, 0xd1, 0xe8, 0xa3, -1, -1, -1, -1, 0x8b, 0x35, -3, 0x8d, 0x04, 0x49};
    static const int font[] = {0x8b, 0x35, -1, -1, -1, -1, 0x8b, 0x0d, -2, 0xa1, -3, 0x85, 0xc0, 0x75};
    uint32_t p[8] = {}, c[8] = {}, f[8] = {}; size_t at = 0, unused = 0;
    if (!Once(b, start, end, size, pen, sizeof pen / sizeof *pen, p, &at)) return false;
    if (!Once(b, start, end, size, canvas, sizeof canvas / sizeof *canvas, c, &unused) || !Once(b, start, end, size, font, sizeof font / sizeof *font, f, &unused)) return false;
    uint32_t tate = 0;
    for (size_t k = at - 2; k + 0x60 >= at && k >= start && k + 8 <= size; k--) if (b[k] == 0x39 && b[k + 1] == 0x2d && b[k + 6] == 0x74 && k + 8 + b[k + 7] == at) { tate = U32(b + k + 2); break; }
    if (!tate || f[1] != tate) return false;
    *out = Found::Pen{tate, p[1], p[4], p[0], p[2], p[3], c[1], c[0], f[0]};
    return true;
  }

  inline bool Find(const Window *w, int windows, const uint32_t *slots, int nslots, Found *out, const char **why)
  {
    int hits = 0;
    const char *reason = "no text switch";
    Found found;
    for (int s = 0; s < windows; s++)
    {
      const uint8_t *b = w[s].bytes;
      const size_t size = w[s].size;
      for (size_t i = 0; i + 24 <= size; i++)
      {
        if (b[i] != 0x83 || b[i + 1] != 0xf8 || b[i + 2] != 0x7b) continue;
        size_t j = i + 3;
        if (b[j] == 0x77) j += 2; else if (b[j] == 0x0f && b[j + 1] == 0x87) j += 6; else continue;
        if (j + 14 > size || b[j] != 0x0f || b[j + 1] != 0xb6 || b[j + 2] != 0x88 || b[j + 7] != 0xff || b[j + 8] != 0x24 || b[j + 9] != 0x8d) continue;
        const uint32_t classes = U32(b + j + 3), targets = U32(b + j + 10);
        const uint8_t *table = Read(w, windows, classes, Table);
        if (!table) { reason = "class table unreadable"; continue; }
        size_t c = 0; bool same = true;
        for (size_t k = 0; k < Table; k++)
          if (table[k] != table[0x41]) { if (c >= sizeof Controls || Controls[c] != k) { same = false; break; } c++; }
        if (!same || c != sizeof Controls) { reason = "command set differs"; continue; }
        size_t start = size;
        for (size_t k = i; k + Back > i; k--) { if (Seh(b, size, k) && k + SehSize + 2 <= size && b[k + SehSize] == 0x81 && b[k + SehSize + 1] == 0xec) { start = k; break; } if (!k) break; }
        if (start == size) { reason = "no prologue before the switch"; continue; }
        if (targets <= w[s].va + i || targets - w[s].va > start + Span || targets - w[s].va > size) { reason = "jump table out of range"; continue; }
        const size_t end = targets - w[s].va;
        bool ret8 = false;
        for (size_t k = i; k + 3 <= end; k++) if (b[k] == 0xc2 && b[k + 1] == 0x08 && b[k + 2] == 0x00) { ret8 = true; break; }
        if (!ret8) { reason = "no ret 8"; continue; }
        int loads = 0; size_t load = 0;
        for (size_t k = start; k + 13 <= end; k++)
          if (b[k] == 0x8b && (b[k + 1] & 0xc7) == 0x05 && Slot(slots, nslots, U32(b + k + 2)) && b[k + 6] == 0x89 && (b[k + 7] & 0xc7) == 0x84 && b[k + 8] == 0x24) { if (!loads++) load = k; }
        if (loads != 1) { reason = "glyph draw not found once"; continue; }
        int rubies = 0; uint32_t ruby = 0, rubySite = 0;
        for (size_t k = start; k + 5 <= end; k++)
        {
          if (b[k] != 0xe8) continue;
          const uint32_t t = w[s].va + (uint32_t)k + 5 + U32(b + k + 1);
          if (t >= w[s].va + start && t < w[s].va + end) continue;
          const uint8_t *r = Read(w, windows, t, RubySpan);
          if (!r || r[0] != 0x81 || r[1] != 0xec) continue;
          size_t stop = 0;
          for (size_t q = 0; q + 3 <= RubySpan; q++) if (r[q] == 0xc2 && r[q + 1] == 0x1c && r[q + 2] == 0x00) { stop = q; break; }
          size_t site = 0;
          if (!stop || Sites(r, 0, stop, slots, nslots, &site) != 1) continue;
          if (rubies && ruby == t) continue;
          rubies++; ruby = t; rubySite = t + (uint32_t)site;
        }
        if (rubies != 1) { reason = "ruby routine not found once"; continue; }
        found.show = w[s].va + (uint32_t)start; found.end = w[s].va + (uint32_t)end;
        found.glyph = w[s].va + (uint32_t)load + 6; found.glyphReg = (b[load + 1] >> 3) & 7;
        found.ruby = ruby; found.rubyGlyph = rubySite;
        found.pen = {};
        if (!PenOf(b, size, start, end, &found.pen)) found.pen = {};
        hits++;
      }
    }
    if (hits != 1) { if (why) *why = hits ? "more than one text routine" : reason; return false; }
    *out = found;
    return true;
  }

  // ---- the choice routines ----
  // cell(this, text, int *x, int *y, colour) draws a string at a cell of the text window: a coordinate below zero is pixels,
  // otherwise `x * pitchX + originX`. That conversion, for x then y, is the signature (the same bytes in every build but the
  // five globals): it gives the routine (the SEH prologue before it) and where the window's grid is kept.
  // select(this, count, x, y, char **texts) is the one routine that calls cell at least three times and whose own return is
  // `ret 10h`; it has no exception frame, so it starts `sub esp,imm32` on a 16-byte boundary.
  struct Choice
  {
    uint32_t cell = 0, select = 0, selectEnd = 0;                              // routines
    uint32_t pitchX = 0, originX = 0, pitchY = 0, originY = 0, screenH = 0;    // addresses of the grid's globals (int each)
  };
  constexpr size_t CellBack = 0x400, SelectBack = 0x1000, SelectTail = 0x400, GridSize = 68;
  inline bool Grid(const uint8_t *b, size_t size, size_t i, Choice *c)
  {
    // -1 any byte, -2..-6 a global's address (4 bytes)
    static const int p[] = {0x8b, 0x02, 0x3b, 0xc7, 0x7d, 0x04, 0xf7, 0xd8, 0xeb, 0x0d, 0x0f, 0xaf, 0x05, -2, 0x03, 0x05, -3, 0x89, 0x44, 0x24, -1, 0x8b, 0x84, 0x24, -1, -1, -1, -1,
                            0x8b, 0x28, 0x3b, 0xef, 0x7d, 0x04, 0xf7, 0xdd, 0xeb, 0x0d, 0x0f, 0xaf, 0x2d, -4, 0x03, 0x2d, -5, 0x39, 0x3d, -1, -1, -1, -1, 0xa1, -6};
    if (i + GridSize > size) return false;
    size_t k = i;
    for (int v : p)
    {
      if (v >= 0) { if (b[k] != v) return false; k++; }
      else if (v == -1) k++;
      else { const uint32_t a = U32(b + k); (v == -2 ? c->pitchX : v == -3 ? c->originX : v == -4 ? c->pitchY : v == -5 ? c->originY : c->screenH) = a; k += 4; }
    }
    return true;
  }
  inline size_t SehStart(const uint8_t *b, size_t size, size_t from, size_t back)
  {
    for (size_t k = from; k + back > from; k--) { if (Seh(b, size, k) && k + SehSize + 2 <= size && b[k + SehSize] == 0x81 && b[k + SehSize + 1] == 0xec) return k; if (!k) break; }
    return size;
  }
  inline bool FindChoice(const Window *w, int windows, Choice *out, const char **why)
  {
    Choice found; int grids = 0;
    for (int s = 0; s < windows; s++)
      for (size_t i = 0; i + GridSize <= w[s].size; i++)
      {
        if (w[s].bytes[i] != 0x8b || w[s].bytes[i + 1] != 0x02) continue;
        Choice g;
        if (!Grid(w[s].bytes, w[s].size, i, &g)) continue;
        const size_t start = SehStart(w[s].bytes, w[s].size, i, CellBack);
        if (start == w[s].size) continue;
        g.cell = w[s].va + (uint32_t)start; found = g; grids++;
      }
    if (grids != 1) { if (why) *why = grids ? "more than one cell routine" : "no cell routine"; return false; }
    // callers of cell, grouped by the routine they are in
    struct Caller { uint32_t start; int calls; int window; size_t last; } callers[32]; int n = 0;
    for (int s = 0; s < windows; s++)
    {
      const uint8_t *b = w[s].bytes; const size_t size = w[s].size;
      for (size_t k = 0; k + 5 <= size; k++)
      {
        if (b[k] != 0xe8 || w[s].va + (uint32_t)k + 5 + U32(b + k + 1) != found.cell) continue;
        size_t start = SehStart(b, size, k, SelectBack);
        size_t plain = size;
        for (size_t q = k - ((w[s].va + k) & 15); q + SelectBack > k; q -= 16) { if (q + 6 <= size && b[q] == 0x81 && b[q + 1] == 0xec && b[q + 4] == 0 && b[q + 5] == 0) { plain = q; break; } if (q < 16) break; }
        if (start == size || (plain != size && plain > start)) start = plain;
        if (start == size) continue;
        const uint32_t va = w[s].va + (uint32_t)start;
        int at = -1; for (int i = 0; i < n; i++) if (callers[i].start == va && callers[i].window == s) at = i;
        if (at < 0) { if (n == 32) continue; at = n++; callers[at] = Caller{va, 0, s, k}; }
        callers[at].calls++; callers[at].last = k;
      }
    }
    int selects = 0;
    for (int i = 0; i < n; i++)
    {
      if (callers[i].calls < 3) continue;
      const uint8_t *b = w[callers[i].window].bytes; const size_t size = w[callers[i].window].size;
      size_t end = 0;
      for (size_t q = callers[i].last; q + 4 <= size && q < callers[i].last + SelectTail; q++)
      {
        if (b[q] == 0xc2 && b[q + 2] == 0x00 && b[q + 3] == 0xcc) { if (b[q + 1] == 0x10) end = q + 3; break; } // the routine's own return: the first one followed by padding
        if (b[q] == 0xc3 && b[q + 1] == 0xcc) break;
      }
      if (!end) continue;
      found.select = callers[i].start; found.selectEnd = w[callers[i].window].va + (uint32_t)end; selects++;
    }
    if (selects != 1) { if (why) *why = selects ? "more than one select routine" : "no select routine"; return false; }
    *out = found;
    return true;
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
  inline bool IsControl(uint8_t c) { for (uint8_t v : Controls) if (v == c) return true; return false; }
  // -> number of tokens (at most cap); a piece longer than 0xffff bytes is not a text piece
  inline int Tokens(const uint8_t *p, size_t n, Tok *out, int cap)
  {
    if (n > 0xffff) return 0;
    int count = 0, ruby = 0;
    auto digits = [&](size_t k) { while (k < n && p[k] >= 0x30 && p[k] <= 0x39) k++; return k; };
    for (size_t i = 0; i < n && count < cap;)
    {
      const uint8_t c = p[i];
      size_t e = i + 1;
      Kind kind = Command;
      if (c == 0x21) { const uint8_t d = i + 1 < n ? p[i + 1] : 0; if (d == 0x73 && i + 2 < n && p[i + 2] == 0x64) e = i + 3; else if (d == 0x73 || d == 0x64 || d == 0x77) e = digits(i + 2); }
      else if (c == 0x23) e = i + 7 < n ? i + 7 : n;
      else if (c == 0x26 || c == 0x3c) e = digits(i + 1);
      else if (c == 0x28) ruby = 1;
      else if (c == 0x2f) { if (ruby == 1) ruby = 2; }
      else if (c == 0x29) ruby = 0;
      else if (c == 0x5f) { if (i + 1 < n && (p[i + 1] == 0x40 || p[i + 1] == 0x5c)) e = i + 2; }
      else if (c == 0x7b) { size_t k = i + 1; while (k < n && p[k] != 0x7d) k++; e = k + 1 < n ? k + 1 : n; }
      else if (!IsControl(c)) { e = i + 2 < n ? i + 2 : n; kind = ruby == 2 ? Reading : Char; }
      out[count++] = Tok{(uint16_t)i, (uint16_t)(e - i), kind};
      i = e;
    }
    return count;
  }
  // the text of the piece: its characters without commands and ruby readings. -> bytes written (at most cap)
  inline size_t TextOf(const uint8_t *p, size_t n, uint8_t *out, size_t cap)
  {
    Tok t[1024];
    const int count = Tokens(p, n, t, 1024);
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
  inline bool Control(const uint8_t *b, size_t n, bool *on, Pin *pin, bool *hide = nullptr, unsigned *roles = nullptr)
  {
    *on = false; *pin = Pin{};
    if (hide) *hide = false;
    if (roles) *roles = 0;
    unsigned mask = 0;
    bool hideCfg = false; int hideSeen = 0;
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
    return true;
  }
  inline bool Agrees(const Pin &p, const Found &f, uint32_t base)
  {
    return !p.has || (p.show == f.show - base && p.glyph == f.glyph - base && p.ruby == f.ruby - base && p.rubyGlyph == f.rubyGlyph - base);
  }
}

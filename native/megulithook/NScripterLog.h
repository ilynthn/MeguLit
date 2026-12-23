// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "NScripterTextSig.h"

// Scripted history pages made by logsp. The regular lookback and arbitrary
// text sprites have different lifetimes and are not handled here.
namespace NScripterLog
{
  struct Sites
  {
    uint32_t draw, caller, clear, visibility;
    uint32_t x, y, cols, lines, fontW;
    uint32_t noStart, noEnd, noWrapRules;
  };
  constexpr size_t SehSize = 21; // the exception frame a routine of this compiler starts with
  inline bool Seh(const uint8_t *b)
  {
    static const int p[SehSize] = {0x6a, 0xff, 0x68, -1, -1, -1, -1, 0x64, 0xa1, 0, 0, 0, 0, 0x50, 0x64, 0x89, 0x25, 0, 0, 0, 0};
    for (size_t k = 0; k < SehSize; k++) if (p[k] >= 0 && b[k] != p[k]) return false;
    return true;
  }
  // The pinned interpreter uses a single entry for multiple sprite types.
  // Require the logsp caller, its two indexed stores, the same horizontal
  // grid as the dialogue pen, and both sprite lifetime commands.
  inline Sites Find(const NScripterTextSig::Window *windows, int n, uint32_t base, uint32_t size,
                    const NScripterTextSig::Found &f)
  {
    using namespace NScripterTextSig;
    if (f.show - base != 0x29880 || f.glyph - base != 0x2a4b6 || f.ruby - base != 0x20e20 ||
        f.rubyGlyph - base != 0x2121e || !f.pen.tate || size <= 0x3635c8) return {};
    const auto *draw = Read(windows, n, base + 0x310a0, SehSize);
    const auto *call = Read(windows, n, base + 0x4026e, 58);
    const auto *grid = Read(windows, n, base + 0x31132, 51);
    const auto *rules = Read(windows, n, base + 0x3025a, 73);
    const auto *clear = Read(windows, n, base + 0x407ba, 11);
    const auto *visible = Read(windows, n, base + 0x40a7b, 11);
    if (!draw || !Seh(draw) || !call || !grid || !clear || !visible) return {};
    if (memcmp(call, "\x89\x04\xb5", 3) || U32(call + 3) != base + 0x197678 ||
        memcmp(call + 29, "\x89\x04\xb5", 3) || U32(call + 32) != base + 0x870f8 ||
        memcmp(call + 43, "\x56\x89\x0f\x50\x88\x57\x04\xe8", 8) ||
        0x402a5u + U32(call + 51) != 0x310a0 || memcmp(call + 55, "\x83\xc4\x08", 3)) return {};
    if (memcmp(grid, "\x8b\x0d", 2) || U32(grid + 2) != f.pen.pitchX ||
        memcmp(grid + 6, "\x8b\x15", 2) || U32(grid + 8) != f.pen.pitchY ||
        grid[12] != 0xa1 || U32(grid + 13) != base + 0x13e7e0 ||
        memcmp(grid + 22, "\x0f\xaf\x3d", 3) || U32(grid + 25) != base + 0x13e4b8 ||
        memcmp(grid + 31, "\x0f\xaf\x2d", 3) || U32(grid + 34) != base + 0xc79f8 ||
        grid[46] != 0xa1 || U32(grid + 47) != f.pen.fontH) return {};
    if (!rules || memcmp(rules, "\x80\x3d", 2) || U32(rules + 2) != base + 0x3635c8 ||
        memcmp(rules + 6, "\x01\x74\x77\xa0", 4) || U32(rules + 10) != base + 0xc8c80 ||
        rules[68] != 0xa0 || U32(rules + 69) != base + 0x190bb8) return {};
    if (memcmp(clear, "\x8b\xf0\x83\xfe\xff\x0f\x85\x81\x00\x00\x00", 11) ||
        memcmp(visible, "\x8b\xce\xc1\xe1\x08\x8a\x89", 7) || U32(visible + 7) != base + 0x891f0) return {};
    return {base + 0x310a0, base + 0x402a5, base + 0x407ba, base + 0x40a7b,
            U32(call + 3), U32(call + 32), U32(grid + 25), U32(grid + 34), U32(grid + 13),
            U32(rules + 69), U32(rules + 10), U32(rules + 2)};
  }

  // Validate the entire sprite before substituting its temporary argument.
  // Each full cell consumes two CP932 bytes. Explicit breaks are retained,
  // including a single break at the exact right edge of the text grid.
  constexpr int MaxRows = 32, MaxCols = 64, MaxBytes = 2048;
  struct Grid
  {
    int x, y, pitchX, pitchY, fontW, fontH, cols, lines, w, h;
    const char *noStart = "", *noEnd = "";
  };
  struct Page
  {
    int count;
    struct Row { int start, bytes, y; } rows[MaxRows];
    char blank[MaxBytes + 1];
  };
  inline bool Listed(const char *list, size_t length, const char *cell)
  {
    for (size_t i = 0; i < length; i += 2)
      if (list[i] == cell[0] && list[i + 1] == cell[1]) return true;
    return false;
  }
  inline bool Layout(const Grid &g, const char *s, int n, Page &out)
  {
    using namespace NScripterTextSig;
    if (!s || n < 1 || n > MaxBytes || g.cols < 1 || g.cols > MaxCols || g.lines < 1 || g.lines > MaxRows ||
        g.pitchX < 1 || g.pitchX > 256 || g.pitchY < g.pitchX || g.pitchY > 256 ||
        g.fontW < 1 || g.fontW > g.pitchX || g.fontH != g.fontW ||
        g.x < 0 || g.x >= 8192 || g.y < 0 || g.y >= 8192) return false;
    const size_t heads = strnlen(g.noStart, 256), tails = strnlen(g.noEnd, 256);
    if (heads == 256 || tails == 256 || (heads && !WholeCells(g.noStart, heads)) ||
        (tails && !WholeCells(g.noEnd, tails))) return false;
    out.count = 0;
    for (int at = 0, line = 0; at < n; line++)
    {
      if (line >= g.lines) return false;
      const int start = at;
      while (at < n && s[at] != '\n' && at - start < 2 * g.cols)
      {
        if (at + 1 >= n || !WholeCells(s + at, 2)) return false;
        out.blank[at] = (char)0x81;
        out.blank[at + 1] = 0x40;
        at += 2;
      }
      // Use the script's current kinsoku sets. Keep a run (for example
      // a character followed by 。」) together, but never cross a hard break.
      if (at < n && s[at] != '\n')
      {
        if (at + 1 >= n || !WholeCells(s + at, 2)) return false;
        while (at > start && (Listed(g.noStart, heads, s + at) || Listed(g.noEnd, tails, s + at - 2))) at -= 2;
        if (at == start) return false;
      }
      if (at > start)
      {
        const int y = g.y + (line + 1) * g.pitchY - g.pitchX;
        if (!Fits({g.x, y, (at - start) / 2 * g.pitchX, g.pitchX}, g.w, g.h)) return false;
        out.rows[out.count++] = {start, at - start, y};
      }
      if (at < n && s[at] == '\n') { out.blank[at] = '\n'; at++; }
    }
    out.blank[n] = 0;
    return out.count > 0;
  }
}

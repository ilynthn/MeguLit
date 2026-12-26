// SPDX-License-Identifier: GPL-3.0-or-later
// Whether the interpreter's text window is on screen, from the two globals it keeps itself (same algorithm as
// tools/engine-sigs/nscripter-window.cjs, docs/engine-nscripter-embed.md):
//   shown   1 while the text window stands. The routine that takes it away (textoff, the right-click menu, the built-in
//           backlog, save and load, a picture effect with erasetextwindow 1) begins with a test of it for 1 and writes 0.
//   hidden  1 between the script's texthide and textshow: the window's text alone is away. Not in the oldest builds.
//   lookback 1 while the built-in backlog runs. It is a loop of its own that puts the text window up again for the old page it draws,
//           so `shown` alone says the line is still there. The loop is the routine that reads the colour lookbackcolor sets; it writes
//           1 when it starts and 0 at each way out. The other routines read that global, or put 0 there for a new game.
//   menu    1 while the right-click menu runs, with everything it opens (save, load, their questions). The option routine puts the text
//           window up again for the menu's own rows, so `shown` is no help there either.
#pragma once
#include "NScripterTextSig.h"
namespace NScripterWindow
{
  using NScripterTextSig::U32;
  struct Flags { uint32_t shown = 0, hidden = 0, lookback = 0, menu = 0; }; // 0 = not found: the window counts as standing
  // the global every routine of that form tests: `cmp [g],1` or `mov eax,[g] / cmp eax,1`, jne, and [g] = 0 a few instructions on
  inline uint32_t Shown(const NScripterTextSig::Window *code, int n)
  {
    uint32_t found = 0;
    for (int k = 0; k < n; k++)
    {
      const uint8_t *b = code[k].bytes; const size_t size = code[k].size;
      for (size_t i = 0; i + 0x50 <= size; i++)
      {
        size_t j; uint32_t g;
        if (b[i] == 0x83 && b[i + 1] == 0x3d && b[i + 6] == 1) { g = U32(b + i + 2); j = i + 7; }
        else if (b[i] == 0xa1)
        {
          g = U32(b + i + 1);
          for (j = i + 5; j < i + 9 && !(b[j] == 0x83 && b[j + 1] == 0xf8 && b[j + 2] == 1); j++);
          if (j == i + 9) continue;
          j += 3;
        }
        else continue;
        bool jumps = false, clears = false;
        for (size_t q = j; q < j + 5; q++) jumps = jumps || b[q] == 0x75 || (b[q] == 0x0f && b[q + 1] == 0x85);
        if (!jumps) continue;
        for (size_t q = j; q + 10 <= i + 0x50; q++)
          clears = clears || (b[q] == 0xa3 && U32(b + q + 1) == g) || (b[q] == 0x89 && (b[q + 1] == 0x0d || b[q + 1] == 0x15) && U32(b + q + 2) == g) ||
                   (b[q] == 0xc7 && b[q + 1] == 0x05 && U32(b + q + 2) == g && !U32(b + q + 6));
        if (!clears) continue;
        if (found && found != g) return 0;
        found = g;
      }
    }
    return found;
  }
  // the first global a script command writes: the command is known by its name, which the interpreter compares in one place (some
  // builds compare the first letter apart and point at the second). own: the first it had not read before; an older build keeps its
  // place in the script in one it reads and writes on the way
  inline uint32_t FirstStore(const NScripterTextSig::Window *code, int n, const NScripterTextSig::Window *data, int m, const char *name, bool own = false)
  {
    const size_t len = strlen(name) + 1;
    uint32_t text[8]; int texts = 0;
    for (int k = 0; k < m; k++)
      for (size_t i = 1; i + len <= data[k].size; i++)
        if (data[k].bytes[i] == (uint8_t)name[0] && !data[k].bytes[i - 1] && !memcmp(data[k].bytes + i, name, len))
        {
          if (texts == 8) return 0;
          text[texts++] = data[k].va + (uint32_t)i;
        }
    const uint8_t *at = nullptr, *end = nullptr;
    if (!texts) return 0;
    for (int k = 0; k < n; k++)
      for (size_t i = 0; i + 4 <= code[k].size; i++)
      {
        const uint32_t v = U32(code[k].bytes + i);
        bool names = false;
        for (int t = 0; t < texts; t++) names = names || v == text[t] || v == text[t] + 1;
        if (!names) continue;
        if (at) return 0;
        at = code[k].bytes + i; end = code[k].bytes + code[k].size;
      }
    if (!at) return 0;
    for (const uint8_t *p = at; p + 10 <= end && p < at + 0x100; p++)
    {
      uint32_t g = 0;
      if (p[0] == 0xc7 && p[1] == 0x05 && U32(p + 6) <= 1) g = U32(p + 2);
      else if (p[0] == 0x89 && (p[1] & 0xc7) == 0x05) g = U32(p + 2);
      else if (p[0] == 0xa3) g = U32(p + 1);
      if (!g) continue;
      bool read = false;
      for (const uint8_t *k = at + 4; own && k < p && !read; k++) read = U32(k) == g;
      if (!read) return g;
    }
    return 0;
  }
  // the four bytes at i are the address a store writes to (an immediate store: 0 or 1)
  inline bool StoreOf(const uint8_t *b, size_t size, size_t i)
  {
    return i >= 2 && (b[i - 1] == 0xa3 || (b[i - 2] == 0x89 && (b[i - 1] & 0xc7) == 0x05) ||
                      (b[i - 2] == 0xc7 && b[i - 1] == 0x05 && i + 8 <= size && U32(b + i + 4) <= 1));
  }
  // written three times or more in this routine and never read there; read by another one, which writes nothing but 0
  inline bool OnlyIn(const NScripterTextSig::Window *code, int n, int home, size_t from, size_t to, uint32_t g)
  {
    int writes = 0, reads = 0;
    for (int k = 0; k < n; k++)
      for (size_t i = 2; i + 4 <= code[k].size; i++)
      {
        const uint8_t *b = code[k].bytes;
        if (U32(b + i) != g) continue;
        const bool inside = k == home && i >= from && i < to, store = StoreOf(b, code[k].size, i);
        if (inside ? !store : store && (b[i - 2] != 0xc7 || U32(b + i + 4))) return false;
        if (inside) writes++; else if (!store) reads++;
      }
    return writes >= 3 && reads > 0;
  }
  inline uint32_t Lookback(const NScripterTextSig::Window *code, int n, uint32_t colour)
  {
    uint32_t found = 0;
    if (!colour) return 0;
    for (int k = 0; k < n; k++)
    {
      const uint8_t *b = code[k].bytes; const size_t size = code[k].size;
      size_t done = 0; // the routine before this one ends here
      for (size_t at = 2; at + 4 <= size; at++)
      {
        if (U32(b + at) != colour || StoreOf(b, size, at) || (b[at - 2] == 0xc7 && b[at - 1] == 0x05) || at < done) continue;
        // the routine around it: from one address some call names, after the padding or the end of another routine, to the next
        size_t from = 0, to = size;
        for (size_t i = 0; i + 5 <= size; i++)
        {
          if (b[i] != 0xe8) continue;
          const size_t t = i + 5 + (size_t)(ptrdiff_t)(int32_t)U32(b + i + 1);
          if (!t || t >= size || (b[t - 1] != 0x90 && b[t - 1] != 0xcc && b[t - 1] != 0xc3)) continue;
          if (t <= at) { if (t > from) from = t; } else if (t < to) to = t;
        }
        done = to;
        for (size_t i = from + 2; i + 8 <= to; i++)
        {
          if (!StoreOf(b, size, i)) continue;
          const uint32_t g = U32(b + i);
          if (g == found || !OnlyIn(code, n, k, from, to, g)) continue;
          if (found) return 0;
          found = g;
        }
      }
    }
    return found;
  }
  // The option routine (NScripterTextSig::Choice) serves the script and the menu, and asks which again and again before it draws: of
  // the globals its first instructions read, the one read three times or more
  inline uint32_t Menu(const NScripterTextSig::Window *code, int n, uint32_t select)
  {
    const auto *w = NScripterTextSig::At(code, n, select);
    if (!w || w->size - (select - w->va) < 0x150) return 0;
    const uint8_t *b = w->bytes + (select - w->va);
    uint32_t seen[32], found = 0; int times[32], count = 0;
    for (size_t i = 0; i < 0x140; i++)
    {
      uint32_t g = 0;
      if (b[i] == 0xa1) g = U32(b + i + 1);                                                                           // mov eax,[g]
      else if ((b[i] == 0x8b || b[i] == 0x39 || b[i] == 0x3b) && (b[i + 1] & 0xc7) == 0x05) g = U32(b + i + 2);      // mov r,[g]; cmp
      else if (b[i] == 0x83 && b[i + 1] == 0x3d && !b[i + 6]) g = U32(b + i + 2);                                     // cmp [g],0
      if (!g) continue;
      int k = 0;
      while (k < count && seen[k] != g) k++;
      if (k == 32) return 0;
      if (k == count) { seen[count] = g; times[count++] = 0; }
      times[k]++;
    }
    for (int k = 0; k < count; k++)
      if (times[k] >= 3) { if (found) return 0; found = seen[k]; }
    return found;
  }
  inline Flags Find(const NScripterTextSig::Window *code, int n, const NScripterTextSig::Window *data, int m)
  {
    Flags f;
    f.shown = Shown(code, n);
    const uint32_t off = FirstStore(code, n, data, m, "texthide");
    if (off && off == FirstStore(code, n, data, m, "textshow")) f.hidden = off;
    f.lookback = Lookback(code, n, FirstStore(code, n, data, m, "lookbackcolor", true));
    return f;
  }
}

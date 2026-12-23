// SPDX-License-Identifier: GPL-3.0-or-later
// Whether the interpreter's text window is on screen, from the two globals it keeps itself (same algorithm as
// tools/engine-sigs/nscripter-window.cjs, docs/engine-nscripter-embed.md):
//   shown   1 while the text window stands. The routine that takes it away (textoff, the right-click menu, the built-in
//           backlog, save and load, a picture effect with erasetextwindow 1) begins with a test of it for 1 and writes 0.
//   hidden  1 between the script's texthide and textshow: the window's text alone is away. Not in the oldest builds.
#pragma once
#include "NScripterTextSig.h"
namespace NScripterWindow
{
  using NScripterTextSig::U32;
  struct Flags { uint32_t shown = 0, hidden = 0; }; // 0 = not found: the window counts as standing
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
  // builds compare the first letter apart and point at the second)
  inline uint32_t FirstStore(const NScripterTextSig::Window *code, int n, const NScripterTextSig::Window *data, int m, const char *name)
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
      if (p[0] == 0xc7 && p[1] == 0x05 && U32(p + 6) <= 1) return U32(p + 2);
      if (p[0] == 0x89 && (p[1] & 0xc7) == 0x05) return U32(p + 2);
      if (p[0] == 0xa3) return U32(p + 1);
    }
    return 0;
  }
  inline Flags Find(const NScripterTextSig::Window *code, int n, const NScripterTextSig::Window *data, int m)
  {
    Flags f;
    f.shown = Shown(code, n);
    const uint32_t off = FirstStore(code, n, data, m, "texthide");
    if (off && off == FirstStore(code, n, data, m, "textshow")) f.hidden = off;
    return f;
  }
}

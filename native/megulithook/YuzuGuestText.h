// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-08 (yuzu, ときめきメモリアル4: hide mode left the game's own text on screen). A Switch game draws its text
// with its own renderer inside the emulated machine, so the GDI, glyph and GPU hide layers on the emulator process never see a
// glyph of it. The LunaHook yuzu hook already holds the guest string the game is about to draw; the only place the original can
// be hidden is that string. Streams listed here are write-back streams (EMBED_ABLE): the bridge answers each line with its
// blanked form (EmbedTextPolicy.Hide / Mark: every visible character becomes a blank or a mark, everything else kept, same
// length) and the answer is laid over the guest string in place. The string keeps its length and every character the hook's
// filter changed or dropped (line breaks, escapes), so nothing is reallocated and the game's own layout and typewriter run as
// before. Any other answer (a translation) is never written: guest memory cannot hold a longer string, and the game's font
// cannot be assumed to draw it.
// Pure logic: no LunaHook type is used here, so selftest/yuzuguest.cpp drives this exact code outside the emulator.
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace MeguLitYuzu
{
  // A hooked JIT entry whose argument register holds the IL2CPP System.String (length at +0x10, UTF-16 at +0x14) that the game
  // goes on to draw as the dialogue line. Only dialogue: names, choices and help text stay read-only.
  struct GuestString
  {
    uint64_t title;
    uint32_t em;
    int arg;   // argument register (x0..x7) holding the string
    int shift; // bytes added to it before the string header (LunaHook T0100B0100E26C000: 0xA when its padding is 2)
  };
  inline const GuestString *Writable(uint64_t title, uint32_t em)
  {
    static const GuestString table[] = {
        // ときめきメモリアル4: the line setter (name x1, dialogue x2) of 1.0.0 and of 1.1.0
        {0x0100B0100E26C000ull, 0x817e7da8, 2, 0},
        {0x0100B0100E26C000ull, 0x8154C5E0, 2, 0},
    };
    for (auto &g : table)
      if (g.title == title && g.em == em)
        return &g;
    return nullptr;
  }

  enum : size_t
  {
    LengthAt = 0x10,
    CharsAt = 0x14,
    MaxChars = 0x400 // the host never blanks a line over 600 characters (EmbedTextPolicy.Hide); the pairing table stays under 2 MB
  };
  inline bool BlankChar(wchar_t c) { return c == L' ' || c == 0x3000; }
  inline bool MarkChar(wchar_t c) { return c == 0x30FB || c == 0xFF65; }
  // A character the host would blank (EmbedTextPolicy Glyph: letters, digits, punctuation, symbols) that no ASCII escape or
  // construct uses: blanks, controls, surrogate halves and private-use code points stay.
  inline bool WideGlyph(wchar_t c)
  {
    return c > 0x7f && c != 0x3000 && c != 0x00A0 && c != 0xFEFF && !(c >= 0x2000 && c <= 0x200F) && !(c >= 0x2028 && c <= 0x202F) &&
           !(c >= 0xD800 && c <= 0xDFFF) && !(c >= 0xE000 && c <= 0xF8FF);
  }

  // The answer is the hooked line with visible characters replaced by blanks or marks, and nothing else.
  inline bool Substitution(const std::wstring &line, const wchar_t *reply, size_t n, bool &marks)
  {
    marks = false;
    if (!reply || n != line.size() || n == 0)
      return false;
    bool changed = false;
    for (size_t k = 0; k < n; k++)
    {
      if (reply[k] == line[k])
        continue;
      if (!BlankChar(reply[k]) && !MarkChar(reply[k]))
        return false;
      marks = marks || MarkChar(reply[k]);
      changed = true;
    }
    return changed;
  }

  // Lays the answer over the guest characters. The hooked line is the guest string after the hook's filter; the longest common
  // subsequence pairs each guest character with the line character it became. A paired character takes the answer's character;
  // a guest character the filter changed or dropped stays, except a wide glyph (the filter rewrote 「∥」 as 「!!」), which is
  // blanked like its neighbours. Returns the number of characters written, 0 when nothing could be paired.
  inline size_t Overlay(wchar_t *guest, size_t gn, const std::wstring &line, const wchar_t *reply, bool marks)
  {
    size_t fn = line.size();
    if (!gn || !fn || gn > MaxChars || fn > MaxChars)
      return 0;
    std::vector<uint16_t> t((gn + 1) * (fn + 1), 0);
    auto at = [&](size_t i, size_t k) -> uint16_t & { return t[i * (fn + 1) + k]; };
    for (size_t i = gn; i-- > 0;)
      for (size_t k = fn; k-- > 0;)
        at(i, k) = guest[i] == line[k] ? at(i + 1, k + 1) + 1 : (at(i + 1, k) >= at(i, k + 1) ? at(i + 1, k) : at(i, k + 1));
    if (!at(0, 0))
      return 0;
    wchar_t blank = marks ? 0x30FB : 0x3000;
    size_t written = 0, i = 0, k = 0;
    while (i < gn)
    {
      if (k < fn && guest[i] == line[k] && at(i, k) == at(i + 1, k + 1) + 1)
      {
        if (guest[i] != reply[k])
          guest[i] = reply[k], written++;
        i++, k++;
      }
      else if (k < fn && at(i, k + 1) >= at(i + 1, k))
        k++;
      else
      {
        if (WideGlyph(guest[i]))
          guest[i] = blank, written++;
        i++;
      }
    }
    return written;
  }

  // The write-back: `str` is the guest System.String, `filter` turns its text into the line the hook sent (the hook's own
  // filter), `reply` is the bridge's answer to that line.
  template <class Filter>
  size_t Embed(uintptr_t str, Filter filter, const wchar_t *reply, size_t n)
  {
    if (!str)
      return 0;
    int32_t len = *(int32_t *)(str + LengthAt);
    if (len <= 0 || (size_t)len > MaxChars)
      return 0;
    wchar_t *guest = (wchar_t *)(str + CharsAt);
    std::wstring line = filter(std::wstring(guest, (size_t)len));
    bool marks;
    if (!Substitution(line, reply, n, marks))
      return 0;
    return Overlay(guest, (size_t)len, line, reply, marks);
  }
}

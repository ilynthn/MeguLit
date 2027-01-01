// SPDX-License-Identifier: GPL-3.0-or-later
// The characters of one hidden piece at the cells NScripter itself put them, said to the reader (core/engine-body.cjs):
//   ToMe_DRAWRUN engine=nscripter typing=<piece> at=<k> canvas= size= color= pen= text=   each character as the game types it
//   ToMe_DRAWRUN engine=nscripter ruby=<piece> at= n= text=                                then the readings the script gives
//   ToMe_DRAWRUN engine=nscripter body=<piece> at= canvas= size= color= pen= text=         and the whole piece
//   ToMe_DRAWRUN engine=nscripter cleared=<piece>                                          its page was cleared
//   ToMe_DRAWRUN engine=nscripter font=<weight> size=<px> face=<name>                      the font the piece would have been drawn with, when it is another
// A cell is read when the game draws the character, after its own line breaking: nothing here computes where a row ends.
#pragma once
#include "NScripterTextSig.h"
#include <windows.h>
#include <cstdio>
#include <string>
#include <vector>
namespace NScripterBody
{
  constexpr int MaxChars = 1500, MaxRuby = 64, Row = 10; // Row characters a record: a message of the host is 500 bytes
  struct Canvas { int w, h, size, pitch; };
  struct Char { char s[2]; int at; COLORREF ink; int x, y; bool drawn; }; // at: the reader's characters before this one
  struct Reading { int from, to; std::string text; };                      // characters of the piece
  // UTF-16 the reader can draw: not a character the script's fonts define themselves, not a code the table does not have
  inline int Wide(const char *s, int bytes, wchar_t *w, int cap)
  {
    const int n = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, s, bytes, w, cap);
    for (int i = 0; i < n; i++) if (w[i] < 0x20 || (w[i] >= 0xe000 && w[i] < 0xf900)) return 0;
    return n;
  }
  inline std::string Utf8(const wchar_t *w, int n)
  {
    char out[1024];
    const int m = n > 0 ? WideCharToMultiByte(CP_UTF8, 0, w, n, out, sizeof out, nullptr, nullptr) : 0;
    return std::string(out, m > 0 ? m : 0);
  }
  inline bool Space(const Char &c) { return (c.s[0] == (char)0x81 && c.s[1] == 0x40) || (c.s[0] == 0x20 && c.s[1] == 0x20); }

  struct Line
  {
    long id = 0; Char chars[MaxChars]; int count = 0, next = 0, said = 0; bool whole = false; std::vector<Reading> ruby; Canvas canvas = {};
    // a new piece. false: it has a character the reader cannot draw
    bool Begin(long number, const uint8_t *piece, const NScripterTextSig::Tok *t, int tokens, const COLORREF *inks, const Canvas &c)
    {
      id = number; count = next = said = 0; whole = false; ruby.clear(); canvas = c;
      int base = -1; bool readable = true; std::string reading;
      for (int i = 0; i < tokens; i++)
      {
        const char *p = (const char *)piece + t[i].at;
        if (t[i].kind == NScripterTextSig::Char)
        {
          wchar_t w[4];
          if (count >= MaxChars) return false;
          if (t[i].n != 2 || !Wide(p, 2, w, 4)) readable = false;
          chars[count] = {{p[0], t[i].n > 1 ? p[1] : (char)0}, 0, inks[count], 0, 0, false};
          count++;
        }
        else if (t[i].kind == NScripterTextSig::Reading) reading.append(p, t[i].n);
        else if (*p == '(') { base = count; reading.clear(); }
        else if (*p == ')')
        {
          wchar_t w[80];
          const int n = base >= 0 && count > base && !reading.empty() ? Wide(reading.data(), (int)reading.size(), w, 80) : 0;
          if (n && ruby.size() < MaxRuby) ruby.push_back({base, count, Utf8(w, n)});
          base = -1;
        }
      }
      return readable && count > 0;
    }
    // the game draws a character of the piece now, its cell at x, y. The glyph is drawn a second time for bold: -1. A build may leave
    // spaces out. -> its index
    int Draw(const char *s, int n, int x, int y)
    {
      if (n < 1 || n > 2) return -1;
      if (next && chars[next - 1].drawn && chars[next - 1].x == x && chars[next - 1].y == y) return -1;
      int i = next;
      while (i < count && memcmp(chars[i].s, s, n) && Space(chars[i])) i++;
      if (i >= count || memcmp(chars[i].s, s, n)) return -1;
      chars[i].x = x; chars[i].y = y; chars[i].drawn = true;
      next = i + 1;
      return i;
    }
    bool Done() const { for (int i = next; i < count; i++) if (!Space(chars[i])) return false; return next > 0; }
    // the drawn characters of [from, to) as records of `kind`; `at` counts the characters said before them. -> characters said
    template <class Say> int Rows(const char *kind, int from, int to, int at, Say say)
    {
      int i = from;
      while (i < to)
      {
        std::string pens, text; int k = 0, cells = 0; COLORREF ink = 0;
        for (; i < to && k < Row; i++)
        {
          Char &c = chars[i];
          if (!c.drawn) continue;
          if (k && c.ink != ink) break; // a record has one colour
          wchar_t w[4]; const int n = Wide(c.s, 2, w, 4);
          c.at = at + cells; ink = c.ink;
          for (int j = 0; j < n; j++) // two half-width characters share a cell
          {
            char pen[48]; sprintf_s(pen, "%s%d,%d,%d", cells || j ? ";" : "", c.x + canvas.pitch * j / n, c.y, canvas.pitch * (j + 1) / n - canvas.pitch * j / n);
            pens += pen;
          }
          text += Utf8(w, n); cells += n; k++;
        }
        if (!cells) break;
        char head[160];
        sprintf_s(head, "ToMe_DRAWRUN engine=nscripter %s=%ld at=%d canvas=%d,%d size=%d color=ff%02x%02x%02x pen=", kind, id, at, canvas.w, canvas.h, canvas.size, GetRValue(ink), GetGValue(ink), GetBValue(ink));
        say((head + pens + " text=" + text).c_str());
        at += cells;
      }
      return at;
    }
    template <class Say> void Type(int i, Say say) { said = Rows("typing", i, i + 1, said, say); }
    // the whole piece, once: every character came, or the game went on without the rest
    template <class Say> bool Whole(Say say)
    {
      if (whole || !next) return false;
      whole = true;
      int at = 0;
      for (int i = 0; i < count; i++) if (chars[i].drawn) { wchar_t w[4]; chars[i].at = at; at += Wide(chars[i].s, 2, w, 4); }
      for (const auto &r : ruby)
      {
        int first = -1, last = -1;
        for (int i = r.from; i < r.to; i++) if (chars[i].drawn) { if (first < 0) first = i; last = i; }
        if (first < 0) continue;
        wchar_t w[4]; const int n = chars[last].at + Wide(chars[last].s, 2, w, 4) - chars[first].at;
        char head[96]; sprintf_s(head, "ToMe_DRAWRUN engine=nscripter ruby=%ld at=%d n=%d text=", id, chars[first].at, n);
        if (n < 100) say((head + r.text).c_str());
      }
      Rows("body", 0, count, 0, say);
      return true;
    }
  };
}

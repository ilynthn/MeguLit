// SPDX-License-Identifier: GPL-3.0-or-later
// The page the game was not allowed to draw, kept so it can be given back at once. NScripter draws a character one time into
// its text layer; a character left out stays out until the page turns. When the player shows the original (hide switched off,
// Alt+H) or MeguLit goes away, the current page is drawn on the game's window with the game's own characters, font, colours
// and places, and drawn again when the game paints over it. Never anything of MeguLit's: no reading, no translation.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdlib>
#include <cstring>
namespace NScripterGive
{
  struct Mark { char text[3]; int x, y, id; COLORREF ink; }; // id: 0 the dialogue, 1.. an option of a menu
  constexpr int MaxMarks = 2048, MaxProbes = 32;
  struct Page
  {
    Mark marks[MaxMarks]; int count = 0, w = 0, h = 0, cell = 0; // w x h: the game's canvas; cell: the font's height on it
    LOGFONTA font = {}; bool hasFont = false;
    // the glyph is drawn enlarged and once more for bold: the same character at the same place is one mark
    void Add(const char *s, int bytes, int x, int y, COLORREF ink, int id = 0)
    {
      if (bytes < 1 || bytes > 2 || count >= MaxMarks) return;
      for (int i = count - 1; i >= 0 && i >= count - 4; i--) if (marks[i].x == x && marks[i].y == y && marks[i].id == id) return;
      Mark &m = marks[count++];
      m = {};
      memcpy(m.text, s, bytes);
      m.x = x; m.y = y; m.id = id; m.ink = ink;
    }
    void Drop(bool menu)
    {
      int n = 0;
      for (int i = 0; i < count; i++) if ((marks[i].id != 0) != menu) marks[n++] = marks[i];
      count = n;
    }
    void Font(HDC dc)
    {
      if (hasFont) return;
      hasFont = GetObjectA(GetCurrentObject(dc, OBJ_FONT), sizeof font, &font) != 0;
    }
  };
  // the colour of each character that is drawn, in order; `ink` is the running colour of the script and is carried on
  template <class Tok> inline int Inks(const uint8_t *piece, const Tok *t, int count, COLORREF *ink, COLORREF *out, int cap)
  {
    int n = 0;
    for (int i = 0; i < count; i++)
    {
      const uint8_t *p = piece + t[i].at;
      if (t[i].kind == 1) { if (n < cap) out[n++] = *ink; continue; }
      if (t[i].kind || t[i].n != 7 || p[0] != '#') continue;
      char hex[7] = {}; memcpy(hex, p + 1, 6);
      char *end = nullptr; const unsigned long v = strtoul(hex, &end, 16);
      if (end == hex + 6) *ink = RGB(v >> 16 & 255, v >> 8 & 255, v & 255);
    }
    return n;
  }
  // the marks on a device context whose client is cw x ch. A client as wide as the canvas is not scaled (a window menu takes the
  // canvas's last rows, NScripterTextSig::VisibleHeight). `count`: the first so many marks.
  inline void Draw(const Page &p, int count, HDC dc, int cw, int ch)
  {
    if (!count || p.w <= 0 || p.h <= 0 || cw <= 0 || ch <= 0) return;
    const bool one = cw == p.w;
    LOGFONTA lf = p.font;
    // the game's font is made three times the size (it is smoothed by hand): back to the size on the canvas
    const int made = p.hasFont && lf.lfHeight ? abs(lf.lfHeight) : 0, size = one ? p.cell : MulDiv(p.cell, ch, p.h);
    lf.lfWidth = made ? MulDiv(lf.lfWidth, size, made) : 0;
    lf.lfHeight = lf.lfHeight > 0 ? size : -size;
    lf.lfCharSet = SHIFTJIS_CHARSET;
    lf.lfQuality = ANTIALIASED_QUALITY;
    HFONT font = CreateFontIndirectA(&lf);
    HGDIOBJ old = SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT);
    SetTextAlign(dc, TA_LEFT | TA_TOP);
    for (int pass = 0; pass < 2; pass++)
      for (int i = 0; i < count; i++)
      {
        const Mark &m = p.marks[i];
        const int x = (one ? m.x : MulDiv(m.x, cw, p.w)) + (pass ? 0 : 1), y = (one ? m.y : MulDiv(m.y, ch, p.h)) + (pass ? 0 : 1);
        SetTextColor(dc, pass ? m.ink : RGB(0, 0, 0)); // the game's text has a one pixel shadow
        TextOutA(dc, x, y, m.text, (int)strlen(m.text));
      }
    SelectObject(dc, old);
    DeleteObject(font);
  }
  // a few pixels of what was drawn: the game painting over it shows as another colour there
  struct Seen { int n = 0; POINT at[MaxProbes]; COLORREF c[MaxProbes]; };
  inline void Look(const Page &p, int count, HDC dc, int cw, int ch, Seen *s)
  {
    s->n = 0;
    const int step = count / MaxProbes + 1, half = p.cell / 2;
    for (int i = 0; i < count && s->n < MaxProbes; i += step)
    {
      // along the middle of the character, the first pixel in its own colour
      const int x = cw == p.w ? p.marks[i].x : MulDiv(p.marks[i].x, cw, p.w), y = cw == p.w ? p.marks[i].y : MulDiv(p.marks[i].y, ch, p.h);
      for (int k = 0; k < p.cell; k++)
      {
        const COLORREF c = GetPixel(dc, x + k, y + half);
        if (c == CLR_INVALID || c != p.marks[i].ink) continue;
        s->at[s->n] = {x + k, y + half}; s->c[s->n++] = c;
        break;
      }
    }
  }
  inline bool Gone(HDC dc, const Seen &s)
  {
    for (int i = 0; i < s.n; i++) if (GetPixel(dc, s.at[i].x, s.at[i].y) != s.c[i]) return true;
    return false;
  }
  struct Biggest { HWND h; LONG area; };
  inline BOOL CALLBACK Window(HWND h, LPARAM p)
  {
    auto b = (Biggest *)p; RECT r;
    if (IsWindowVisible(h) && GetClientRect(h, &r) && r.right * r.bottom > b->area) *b = {h, r.right * r.bottom};
    return TRUE;
  }
  // the game's window, asked on the game's own thread
  inline HWND WindowOfThread() { Biggest b = {}; EnumThreadWindows(GetCurrentThreadId(), Window, (LPARAM)&b); return b.h; }
}

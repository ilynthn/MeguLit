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
  struct Mark { char text[3]; int x, y, id; COLORREF ink; long menu; }; // id: 0 the dialogue, 1.. an option of `menu`
  constexpr int MaxMarks = 2048, MaxProbes = 32;
  struct Page
  {
    Mark marks[MaxMarks]; int count = 0, w = 0, h = 0, cell = 0; // w x h: the game's canvas; cell: the font's height on it
    LOGFONTA font = {}; bool hasFont = false;
    // a copy of what is on the page
    void Take(const Page &p)
    {
      memcpy(marks, p.marks, p.count * sizeof(Mark));
      count = p.count; w = p.w; h = p.h; cell = p.cell; font = p.font; hasFont = p.hasFont;
    }
    // the glyph is drawn enlarged and once more for bold: the same character at the same place is one mark
    void Add(const char *s, int bytes, int x, int y, COLORREF ink, int id = 0, long menu = 0)
    {
      if (bytes < 1 || bytes > 2 || count >= MaxMarks) return;
      for (int i = count - 1; i >= 0 && i >= count - 4; i--) if (marks[i].x == x && marks[i].y == y && marks[i].id == id && marks[i].menu == menu) return;
      Mark &m = marks[count++];
      m = {};
      memcpy(m.text, s, bytes);
      m.x = x; m.y = y; m.id = id; m.menu = menu; m.ink = ink;
    }
    // the page turned: the options of a choice still up stay
    void Drop()
    {
      int n = 0;
      for (int i = 0; i < count; i++) if (marks[i].id) marks[n++] = marks[i];
      count = n;
    }
    void DropMenu(long menu)
    {
      int n = 0;
      for (int i = 0; i < count; i++) if (!marks[i].id || marks[i].menu != menu) marks[n++] = marks[i];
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
  inline bool Drawable(const Page &p, int count, int cw, int ch) { return count > 0 && p.w > 0 && p.h > 0 && cw > 0 && ch > 0; }
  // The font the page is drawn with on a client cw x ch, kept as long as it stays the same. The first text GDI draws with a font can
  // stand for seconds: MakeReady lets that happen while the page is still hidden, so showing the original does not wait for it.
  struct Pen
  {
    HFONT font = nullptr; LOGFONTA made = {};
    int ready = 0; // so many marks of the page were drawn with it before
    bool Take(const Page &p, int cw, int ch) // true: another font than before
    {
      LOGFONTA lf = p.font;
      // the game's font is made three times the size (it is smoothed by hand): back to the size on the canvas
      const int big = p.hasFont && lf.lfHeight ? abs(lf.lfHeight) : 0, size = cw == p.w ? p.cell : MulDiv(p.cell, ch, p.h);
      lf.lfWidth = big ? MulDiv(lf.lfWidth, size, big) : 0;
      lf.lfHeight = lf.lfHeight > 0 ? size : -size;
      lf.lfCharSet = SHIFTJIS_CHARSET;
      lf.lfQuality = ANTIALIASED_QUALITY;
      if (font && !memcmp(&lf, &made, sizeof lf)) return false;
      if (font) DeleteObject(font);
      font = CreateFontIndirectA(&lf); made = lf; ready = 0;
      return true;
    }
  };
  // the characters of the hidden page, drawn once where nobody sees them
  inline void MakeReady(const Page &p, HWND window, int cw, int ch, Pen &pen)
  {
    if (!Drawable(p, p.count, cw, ch)) return;
    if (p.count < pen.ready) pen.ready = 0; // another page
    if (!pen.Take(p, cw, ch) && pen.ready == p.count) return;
    HDC screen = GetDC(window);
    if (!screen) return;
    HDC dc = CreateCompatibleDC(screen);
    HBITMAP bmp = CreateCompatibleBitmap(screen, 2 * abs(pen.made.lfHeight) + 1, 2 * abs(pen.made.lfHeight) + 1);
    HGDIOBJ was = SelectObject(dc, bmp), old = SelectObject(dc, pen.font);
    SetBkMode(dc, TRANSPARENT);
    for (int i = pen.ready; i < p.count; i++) TextOutA(dc, 0, 0, p.marks[i].text, (int)strlen(p.marks[i].text));
    GdiFlush();
    pen.ready = p.count;
    SelectObject(dc, old); SelectObject(dc, was);
    DeleteObject(bmp); DeleteDC(dc);
    ReleaseDC(window, screen);
  }
  // the marks on a device context whose client is cw x ch. A client as wide as the canvas is not scaled (a window menu takes the
  // canvas's last rows, NScripterTextSig::VisibleHeight). `count`: the first so many marks.
  inline void Draw(const Page &p, int count, HDC dc, int cw, int ch, Pen &pen)
  {
    if (!Drawable(p, count, cw, ch)) return;
    const bool one = cw == p.w;
    pen.Take(p, cw, ch);
    HGDIOBJ old = SelectObject(dc, pen.font);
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

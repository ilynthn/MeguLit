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
#include <map>
#include <vector>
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
    // A game nobody calibrated (2026-12-25, S51): as thick as the game's own. GDI's small bold letters are a whole pixel wider than its plain ones,
    // the game's are a third of one: it draws them three times the size and smooths them down, and so does Letter. The reader learns the weight of
    // its letters from the page given back (core/glyph-look.cjs), so it wrote bold where the game does not.
    bool smooth = false;
    HFONT large = nullptr; double ratio = 0; // the font as the game made it, and how many of its pixels make one here
    std::map<uint16_t, std::vector<uint8_t>> letters; // Side x Side, 255 = all ink; the character stands one pixel in
    int Side() const { return abs(made.lfHeight) + 4; }
    void Forget() { if (large) DeleteObject(large); large = nullptr; ratio = 0; letters.clear(); }
    bool Smooths() const { return smooth && large && ratio > 1.2; }
    const std::vector<uint8_t> &Letter(const char *text)
    {
      auto &out = letters[(uint16_t)((uint8_t)text[0] | (uint8_t)text[1] << 8)];
      if (!out.empty()) return out;
      const int side = Side(), wide = (int)(side * ratio) + 2;
      out.assign((size_t)side * side, 0);
      HDC dc = CreateCompatibleDC(nullptr);
      BITMAPINFO bi = {}; bi.bmiHeader = {sizeof(BITMAPINFOHEADER), wide, -wide, 1, 32, BI_RGB};
      void *bits = nullptr; HBITMAP bmp = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &bits, nullptr, 0);
      if (bmp && bits)
      {
        HGDIOBJ was = SelectObject(dc, bmp), old = SelectObject(dc, large);
        SetBkMode(dc, TRANSPARENT); SetTextColor(dc, RGB(255, 255, 255));
        TextOutA(dc, (int)(ratio + .5), 0, text, (int)strlen(text));
        GdiFlush();
        const uint8_t *px = (const uint8_t *)bits;
        for (int y = 0; y < side; y++) for (int x = 0; x < side; x++)
        {
          const double x0 = x * ratio, x1 = x0 + ratio, y0 = y * ratio, y1 = y0 + ratio; double sum = 0;
          for (int v = (int)y0; v < y1 && v < wide; v++) for (int u = (int)x0; u < x1 && u < wide; u++)
          {
            const double w = (x1 < u + 1 ? x1 : u + 1) - (x0 > u ? x0 : u), h = (y1 < v + 1 ? y1 : v + 1) - (y0 > v ? y0 : v);
            sum += px[((size_t)v * wide + u) * 4 + 1] * w * h;
          }
          out[(size_t)y * side + x] = (uint8_t)(sum / (ratio * ratio) + .5);
        }
        SelectObject(dc, old); SelectObject(dc, was);
      }
      if (bmp) DeleteObject(bmp);
      DeleteDC(dc);
      return out;
    }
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
      Forget();
      if (smooth && size > 0 && big > size)
      {
        LOGFONTA own = p.font;
        if (own.lfQuality != NONANTIALIASED_QUALITY) own.lfQuality = ANTIALIASED_QUALITY;
        large = CreateFontIndirectA(&own); ratio = (double)big / size;
      }
      return true;
    }
  };
  // the characters of the hidden page, drawn once where nobody sees them
  inline void MakeReady(const Page &p, HWND window, int cw, int ch, Pen &pen)
  {
    if (!Drawable(p, p.count, cw, ch)) return;
    if (p.count < pen.ready) pen.ready = 0; // another page
    if (!pen.Take(p, cw, ch) && pen.ready == p.count) return;
    if (pen.Smooths()) { for (int i = pen.ready; i < p.count; i++) pen.Letter(p.marks[i].text); pen.ready = p.count; return; }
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
  // the letters smoothed as the game does it, on a copy of what stands there, put back in one piece
  inline void DrawSmooth(const Page &p, int count, HDC dc, int cw, int ch, Pen &pen)
  {
    const bool one = cw == p.w;
    const int side = pen.Side();
    RECT all = {cw, ch, 0, 0};
    auto at = [&](const Mark &m) { return POINT{(one ? m.x : MulDiv(m.x, cw, p.w)) - 1, one ? m.y : MulDiv(m.y, ch, p.h)}; };
    for (int i = 0; i < count; i++)
    {
      const POINT o = at(p.marks[i]);
      if (o.x < all.left) all.left = o.x; if (o.y < all.top) all.top = o.y;
      if (o.x + side + 1 > all.right) all.right = o.x + side + 1; if (o.y + side + 1 > all.bottom) all.bottom = o.y + side + 1;
    }
    if (all.left < 0) all.left = 0; if (all.top < 0) all.top = 0;
    if (all.right > cw) all.right = cw; if (all.bottom > ch) all.bottom = ch;
    const int w = all.right - all.left, h = all.bottom - all.top;
    if (w < 1 || h < 1) return;
    HDC copy = CreateCompatibleDC(dc);
    BITMAPINFO bi = {}; bi.bmiHeader = {sizeof(BITMAPINFOHEADER), w, -h, 1, 32, BI_RGB};
    void *bits = nullptr; HBITMAP bmp = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &bits, nullptr, 0);
    if (bmp && bits)
    {
      HGDIOBJ was = SelectObject(copy, bmp);
      BitBlt(copy, 0, 0, w, h, dc, all.left, all.top, SRCCOPY);
      GdiFlush();
      for (int pass = 0; pass < 2; pass++) for (int i = 0; i < count; i++)
      {
        const Mark &m = p.marks[i]; const POINT o = at(m); const auto &ink = pen.Letter(m.text);
        const COLORREF c = pass ? m.ink : RGB(0, 0, 0); const int in[3] = {GetBValue(c), GetGValue(c), GetRValue(c)};
        const int left = o.x - all.left + !pass, top = o.y - all.top + !pass; // the game's text has a one pixel shadow
        for (int y = 0; y < side; y++) for (int x = 0; x < side; x++)
        {
          const int a = ink[(size_t)y * side + x], X = left + x, Y = top + y;
          if (!a || X < 0 || Y < 0 || X >= w || Y >= h) continue;
          uint8_t *q = (uint8_t *)bits + ((size_t)Y * w + X) * 4;
          for (int k = 0; k < 3; k++) q[k] = (uint8_t)((q[k] * (255 - a) + in[k] * a + 127) / 255);
        }
      }
      BitBlt(dc, all.left, all.top, w, h, copy, 0, 0, SRCCOPY);
      SelectObject(copy, was);
    }
    if (bmp) DeleteObject(bmp);
    DeleteDC(copy);
  }
  // the marks on a device context whose client is cw x ch. A client as wide as the canvas is not scaled (a window menu takes the
  // canvas's last rows, NScripterTextSig::VisibleHeight). `count`: the first so many marks.
  inline void Draw(const Page &p, int count, HDC dc, int cw, int ch, Pen &pen)
  {
    if (!Drawable(p, count, cw, ch)) return;
    const bool one = cw == p.w;
    pen.Take(p, cw, ch);
    if (pen.Smooths()) { DrawSmooth(p, count, dc, cw, ch, pen); return; }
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

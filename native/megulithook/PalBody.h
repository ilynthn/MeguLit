// SPDX-License-Identifier: GPL-3.0-or-later
// Softpal ADV, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"): the dialogue is laid out by the game
// as written, its glyphs are drawn blank, and each one's place goes to the reader.
//
// The host text routine draws one text sprite a call: lock, one PalFontDrawText(buffer, glyph, x, y, ...) a glyph, unlock (PalPos in
// Pal.cpp); PalSpriteSetPos says where the sprite stands. PalMessageSig.h tells the dialogue's call of the routine from the name's and
// every other one, so the transaction right after it is the dialogue. While this is on, the routine keeps the original text (the
// write-back would leave no glyph to report). Small glyphs over a row are the reading of the characters under them.
// A build whose dialogue call was not found never gets here: the write-back hides its line as before.
#pragma once
#include <string>
#include <vector>
#include "EngineBodyRows.h"
#include "EngineBodyControl.h"
namespace PalBody {
enum { CallWait = 500, MaxGlyphs = 1500 };
struct Glyph { long x, y, size; std::string text; };
struct Page {
  bool on = false, called = false, drawing = false, shown = false, waiting = false;
  bool blank = false, later = false; // this transaction is drawn blank; the game was seen to place its sprite after writing it
  uintptr_t sprite = 0; // of the dialogue
  unsigned long long at = 0; unsigned message = 0;
  std::vector<Glyph> glyphs;
  void clear() { if (shown) EngineBody::Cleared("softpal", message); shown = false; }
  void enable(bool value) { if (on == value) return; on = value; if (!on) { clear(); called = drawing = waiting = false; glyphs.clear(); } }
  // the routine is called for the dialogue; -> the write-back stands aside
  bool line(unsigned long long now) { if (!on) return false; clear(); called = true; waiting = false; at = now; return true; }
  // a sprite whose place is not known yet is drawn by the game until one is seen placed after it was written: nothing goes blank that
  // the reader could not be told the place of
  void locked(unsigned long long now, bool placedBefore) { blank = placedBefore || later; drawing = on && called && now - at <= CallWait; called = false; glyphs.clear(); }
  // -> true: draw it blank
  bool glyph(long x, long y, long size, const std::string &text) {
    if (!drawing || size <= 0 || text.empty() || glyphs.size() >= MaxGlyphs) return false;
    // an outline or a shadow draws the same glyph again a few pixels off
    if (!glyphs.empty()) { const Glyph &g = glyphs.back(); if (g.text == text && g.size == size && labs(g.x - x) <= 4 && labs(g.y - y) <= 4) return blank; }
    glyphs.push_back({x, y, size, text}); return blank;
  }
  // the sprite is written; one the game has not put on the screen yet is said when it does (placed)
  void unlocked(uintptr_t of, bool placedBefore, long px, long py, long width, long height) {
    if (!drawing) return;
    drawing = false; sprite = of; waiting = !placedBefore;
    if (!waiting && blank) say(px, py, width, height);
  }
  void placed(uintptr_t of, long px, long py, long width, long height) { if (waiting && of == sprite) { waiting = false; later = true; if (blank) say(px, py, width, height); } }
  void say(long px, long py, long width, long height) {
    long largest = 0; for (const Glyph &g : glyphs) if (g.size > largest) largest = g.size;
    if (largest <= 0 || width <= 0) return;
    std::vector<EngineBody::Cell> cells; std::vector<const Glyph *> ruby;
    for (const Glyph &g : glyphs) {
      if (g.size * 4 < largest * 3) { ruby.push_back(&g); continue; }
      cells.push_back({px + g.x, py + g.y, g.text.size() == 1 ? g.size / 2 : g.size, g.text[0] == ' ' ? std::string("\xe3\x80\x80") : g.text});
    }
    if (cells.empty()) return;
    message++; shown = true;
    for (size_t i = 0; i < ruby.size();) {
      size_t n = i + 1; std::string reading = ruby[i]->text;
      while (n < ruby.size() && ruby[n]->y == ruby[i]->y && ruby[n]->x > ruby[n - 1]->x && ruby[n]->x - ruby[n - 1]->x <= 2 * largest) reading += ruby[n++]->text;
      const long left = px + ruby[i]->x, right = px + ruby[n - 1]->x + ruby[n - 1]->size, bottom = py + ruby[i]->y + ruby[i]->size;
      long row = -1; for (const auto &c : cells) if (c.y + largest / 4 >= bottom && c.y - bottom <= largest && (row < 0 || c.y < row)) row = c.y;
      size_t a = cells.size(), b = 0;
      for (size_t k = 0; k < cells.size(); k++) { const long mid = cells[k].x + cells[k].w / 2; if (cells[k].y == row && mid >= left && mid <= right) { if (k < a) a = k; b = k + 1; } }
      if (a < b && b - a < 100) Msg::Log("ToMe_DRAWRUN engine=softpal ruby=%u at=%u n=%u text=%s", message, (unsigned)a, (unsigned)(b - a), reading.c_str());
      i = n;
    }
    EngineBody::Say("softpal", "body", message, cells, 0, width, height, largest, EngineBody::NoColor);
  }
};
}

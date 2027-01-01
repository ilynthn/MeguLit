// SPDX-License-Identifier: GPL-3.0-or-later
// Softpal ADV, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"): the dialogue is laid out and drawn by
// the game as written into its own text sprite; before the game sees that picture it is put back to what it was without the text, and
// each character's place goes to the reader.
//
// The host text routine draws one text sprite a call: lock, one PalFontDrawText(pixels, glyph, x, y, width, height) a glyph, unlock
// (PalPos in Pal.cpp); PalSpriteSetPos says where the sprite stands. PalMessageSig.h tells the dialogue's call of the routine from the
// name's and every other one, and the sprite locked inside that call is the dialogue's: options and system windows are other calls.
// While this is on, the routine keeps the original text (the write-back would leave no glyph to report).
//
// The picture is only emptied when every character in it could be told: a small one is the reading of the characters under it when the
// line's own markup has that reading, else a character of the line; a small one over the line that is no reading of it, a glyph of
// unknown size, a sprite whose place or picture is not understood: the whole line stays the game's. Both pictures are kept while the
// line stands, so the text comes back at once when the hide goes off.
// A picture of the engine's own in the line (its code %0: a heart) is no character and has nothing to say to the reader: it stays in the
// sprite, drawn by the game, and the characters after it keep their places.
// The game takes its text window off the screen by hiding the window's sprites (PalSpriteViewCtrl; the script's "text off" before a
// transition, a right click) and leaves the line in them until the next one is drawn, which can be seconds later. The dialogue's sprite is
// followed: ToMe_DRAWRUN engine=softpal window=0|1. The next line is drawn while the window is still away and shown right after.
// 2027-01-02 (S22 of the cloud runs, back to the title screen): the sprite went without that call, and the last line stood on the title screen until
// the next one was drawn. So the game is also asked at every look whether the sprite is on the screen (PalSpriteViewIs, seen below).
// A build whose dialogue call was not found never gets here: the write-back hides its line as before.
#pragma once
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include "EngineBodyRows.h"
#include "EngineBodyControl.h"
namespace PalBody {
enum { MaxGlyphs = 1500, MaxPixels = 4096 * 2048 };
typedef std::uint32_t Pixel;
typedef std::vector<std::string> Reading; // its characters, UTF-8
struct Glyph { long x, y, size; std::string text; };
// the game's memory, whose size is only known from what the game says about it
inline bool Copy(void *to, const void *from, size_t bytes) { __try { std::memcpy(to, from, bytes); return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
inline bool Same(const void *a, const void *b, size_t bytes) { __try { return !std::memcmp(a, b, bytes); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
// one call of the text routine: the thread it is made on and where its return address stands on the stack
struct Call {
  unsigned long thread = 0; const uintptr_t *at = nullptr; uintptr_t ret = 0;
  bool holds(unsigned long now, const uintptr_t *stack) const { return at && now == thread && stack < at && *at == ret; }
};
struct Page {
  bool on = false, drawing = false, shown = false, waiting = false, sure = false, hidden = false;
  Call call; std::vector<Reading> markup;
  uintptr_t sprite = 0; unsigned long thread = 0; // of the dialogue
  uintptr_t window = 0; bool away = false; int unlike = 0; // the sprite of the last line taken, whatever became of the line, and what was said of it
  long px = 0, py = 0, canvasW = 0, canvasH = 0; unsigned message = 0;
  std::vector<Glyph> glyphs;
  Pixel *pixels = nullptr; long width = 0, height = 0; std::vector<Pixel> empty, full, before; // the sprite without the line and with it
  std::vector<EngineBody::Cell> cells; std::vector<long> sizes; struct Over { size_t at, n; std::string text; }; std::vector<Over> readings;

  void clear(bool restored = false) { if (shown) (restored ? EngineBody::Restored : EngineBody::Cleared)("softpal", message); shown = false; }
  void forget() { clear(); call = Call(); drawing = waiting = sure = hidden = false; sprite = 0; glyphs.clear(); empty.clear(); full.clear(); }
  static void Window(bool shown_) { Msg::Log("ToMe_DRAWRUN engine=softpal window=%d", (int)shown_); }
  void leave(bool gone) { unlike = 0; if (gone != away) { away = gone; Window(!gone); } }
  // the game shows or hides a sprite; followed while the hide is off too, or the window would come back unseen
  void view(uintptr_t of, bool visible) { if (window && of == window) leave(!visible); }
  // whether the game has the sprite on the screen (-1: it does not say), asked from outside: twice no in a row, or a picture change in between counts. A yes
  // brings nothing back: the title screen sets the sprite to shown again under its own picture, and the old line flashed up there (a cloud run of S22). The
  // window returns on the game's own call, or with the next line
  void seen(uintptr_t of, int visible) { if (!window || of != window || visible || away) { unlike = 0; return; } if (++unlike > 1) leave(true); }
  // the game gave a sprite back: the line went with it, and its number can be another sprite's next
  void released(uintptr_t of) { if (!window || of != window) return; if (of == sprite) forget(); window = 0; }
  // -> the picture on the screen is not the one asked for: repaint() on the game's thread. Asked at every look, not only when the hide
  // flips: a repaint the game's thread did not take (a load, a transition) is still owed at the next one
  bool enable(bool value) {
    if (on != value) { on = value; if (!on) { clear(true); call = Call(); drawing = false; } }
    return sure && sprite && !waiting && hidden != on;
  }
  // the routine is called for the dialogue; -> the write-back stands aside
  bool line(const Call &from, const std::vector<Reading> &over) { if (!on) return false; forget(); call = from; markup = over; return true; }
  // the routine is called for something else
  void other() { call = Call(); }
  void locked(unsigned long now, const uintptr_t *stack) { drawing = on && call.holds(now, stack); if (drawing) { thread = now; call = Call(); sure = true; glyphs.clear(); pixels = nullptr; empty.clear(); full.clear(); before.clear(); } }
  static bool code(const std::string &t) { return t.size() > 1 && t[0] == '%' && t.find_first_not_of("0123456789", 1) == std::string::npos; }
  // what the picture code drawn last changed is part of the sprite without the line
  void keep() {
    if (before.empty()) return;
    std::vector<Pixel> now(before.size()); sure = sure && Copy(now.data(), pixels, now.size() * sizeof(Pixel));
    for (size_t i = 0; sure && i < now.size(); i++) if (now[i] != before[i]) empty[i] = now[i];
    before.clear();
  }
  // before the glyph is drawn
  void glyph(Pixel *into, long w, long h, long x, long y, long size, const std::string &text) {
    if (!drawing || !sure) return;
    if (!pixels) { pixels = into; width = w; height = h; sure = into && w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= MaxPixels; if (sure) { empty.resize((size_t)w * h); sure = Copy(empty.data(), into, empty.size() * sizeof(Pixel)); } }
    if (!sure || into != pixels || w != width || h != height || size <= 0 || text.empty() || glyphs.size() >= MaxGlyphs) { sure = false; return; }
    keep(); if (code(text)) { before.resize(empty.size()); sure = Copy(before.data(), into, before.size() * sizeof(Pixel)); return; }
    // an outline or a shadow draws the same glyph again a few pixels off, one by one or the whole line over again
    for (const Glyph &g : glyphs) if (g.text == text && g.size == size && std::labs(g.x - x) <= 4 && std::labs(g.y - y) <= 4) return;
    glyphs.push_back({x, y, size, text});
  }
  // the glyphs are drawn, the picture is still open. known: where the sprite stands; one the game has not put anywhere yet is said when
  // it does (placed). visible: whether the sprite is on the screen, -1 when the game does not say
  void unlocked(uintptr_t of, bool known, long x, long y, long cw, long ch, int visible = -1) {
    if (!drawing) return;
    drawing = false; if (sure && pixels) keep();
    if (!sure || !pixels || glyphs.empty()) { sure = false; return; }
    full.resize(empty.size()); sure = Copy(full.data(), pixels, full.size() * sizeof(Pixel)) && inside() && layout(); if (!sure) return;
    if (visible >= 0) leave(!visible); else if (of != window) leave(false);
    window = of; sprite = of; waiting = !known; canvasW = cw; canvasH = ch; px = x; py = y;
    if (known && Copy(pixels, empty.data(), empty.size() * sizeof(Pixel))) { hidden = true; say(); }
  }
  // -> the sprite now stands somewhere: repaint() (this is the game's thread)
  bool placed(uintptr_t of, long x, long y) { if (!sprite || of != sprite) return false; px = x; py = y; const bool first = waiting; waiting = false; return first && on; }
  // the picture to put into the sprite and the one that must stand there now -> false: nothing to do
  bool plan(const std::vector<Pixel> **now, const std::vector<Pixel> **next) const { if (!sure || !sprite || waiting || hidden == on) return false; *now = hidden ? &empty : &full; *next = hidden ? &full : &empty; return true; }
  // open: the sprite's picture, unlocked again after this
  void repaint(Pixel *open, long w, long h) {
    const std::vector<Pixel> *now, *next; if (!plan(&now, &next)) return;
    // the game drew something else there meanwhile: it is not our line any more
    if (!open || w != width || h != height || !Same(open, now->data(), now->size() * sizeof(Pixel)) || !Copy(open, next->data(), next->size() * sizeof(Pixel))) { sure = false; return; }
    hidden = !hidden; if (hidden) { say(); if (away) Window(false); } // to a reader that may not have heard it
  }
  // the picture is what it was taken for (32 bits a pixel, rows as wide as the sprite): what the glyphs changed lies where they stand
  bool inside() const {
    long l = width, t = height, r = -1, b = -1, gl = width, gt = height, gr = 0, gb = 0;
    for (long y = 0; y < height; y++) for (long x = 0; x < width; x++) if (empty[y * width + x] != full[y * width + x]) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; b = y; }
    for (const Glyph &g : glyphs) { if (g.x - g.size < gl) gl = g.x - g.size; if (g.y - g.size < gt) gt = g.y - g.size; if (g.x + 2 * g.size > gr) gr = g.x + 2 * g.size; if (g.y + 2 * g.size > gb) gb = g.y + 2 * g.size; }
    return r >= 0 && l >= gl && r < gr && t >= gt && b < gb;
  }
  // -> false: a character cannot be told
  bool layout() {
    long largest = 0; for (const Glyph &g : glyphs) if (g.size > largest) largest = g.size;
    auto small_ = [&](const Glyph &g) { return g.size * 4 < largest * 3; };
    std::vector<char> over(glyphs.size(), 0); std::vector<std::pair<size_t, size_t>> runs;
    for (const Reading &r : markup) for (size_t i = 0; !r.empty() && i + r.size() <= glyphs.size(); i++) {
      size_t n = 0; while (n < r.size() && !over[i + n] && small_(glyphs[i + n]) && glyphs[i + n].text == r[n] && glyphs[i + n].y == glyphs[i].y && (!n || glyphs[i + n].x > glyphs[i + n - 1].x)) n++;
      if (n == r.size()) { for (size_t k = 0; k < n; k++) over[i + k] = 1; runs.push_back({i, n}); break; }
    }
    cells.clear(); sizes.clear(); readings.clear();
    for (size_t i = 0; i < glyphs.size(); i++) if (!over[i]) { const Glyph &g = glyphs[i]; cells.push_back({g.x, g.y, g.text.size() == 1 ? g.size / 2 : g.size, g.text[0] == ' ' ? std::string("\xe3\x80\x80") : g.text}); sizes.push_back(g.size); }
    // the row a small glyph would be the reading of: right under it
    auto under = [&](long bottom, const EngineBody::Cell &c, long gap) { return c.y + largest / 4 >= bottom && c.y - bottom <= gap; };
    for (size_t i = 0; i < glyphs.size(); i++) if (!over[i] && small_(glyphs[i])) { const Glyph &g = glyphs[i];
      for (size_t k = 0; k < cells.size(); k++) if (sizes[k] * 4 >= largest * 3 && under(g.y + g.size, cells[k], largest / 2) && g.x < cells[k].x + cells[k].w && g.x + g.size > cells[k].x) return false; }
    for (const auto &run : runs) {
      const Glyph &first = glyphs[run.first], &last = glyphs[run.first + run.second - 1]; const long bottom = first.y + first.size, left = first.x, right = last.x + last.size;
      std::string text; for (size_t k = 0; k < run.second; k++) text += glyphs[run.first + k].text;
      long row = -1; for (const auto &c : cells) if (under(bottom, c, largest) && (row < 0 || c.y < row)) row = c.y;
      size_t a = cells.size(), b = 0; for (size_t k = 0; k < cells.size(); k++) { const long mid = cells[k].x + cells[k].w / 2; if (cells[k].y == row && mid >= left && mid <= right) { if (k < a) a = k; b = k + 1; } }
      if (a >= b || b - a >= 100) return false;
      readings.push_back({a, b - a, text});
    }
    return !cells.empty();
  }
  void say() {
    std::vector<EngineBody::Cell> at = cells; for (auto &c : at) { c.x += px; c.y += py; }
    message++; shown = true;
    for (const Over &r : readings) Msg::Log("ToMe_DRAWRUN engine=softpal ruby=%u at=%u n=%u text=%s", message, (unsigned)r.at, (unsigned)r.n, r.text.c_str());
    for (size_t from = 0, to; from < at.size(); from = to) { for (to = from + 1; to < at.size() && sizes[to] == sizes[from]; to++) {} EngineBody::Say("softpal", "body", message, at, from, (int)canvasW, (int)canvasH, sizes[from], EngineBody::NoColor, to); }
  }
};
}

// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody for engines that paint their message window again and again (Wolf RPG Editor, a game on DxLib alone, LiveMaker): each
// painting hands over the characters now standing in the window; the page works out what is new and says it (EngineBodyRows.h).
//   - characters added to the ones already standing go on with the page; anything else in their place is a new page;
//   - while the text grows it is said as `typing`; once it rests it is a message: said as `body`, and its text goes to the stream;
//   - what is added after that (a click wait inside a page) is the next message of the same page.
// No Windows call and no clock in here: the observers bring the time (validation of the rules: selftest/bodypage.cpp).
#pragma once
#include <cstdlib>
#include <string>
#include <vector>
#include "EngineBodyRows.h"
namespace BodyPage {
struct Glyph { EngineBody::Cell at; long size; unsigned rgb; };
struct Reading { size_t at, n; std::string text; };
struct Frame {
  std::vector<Glyph> glyphs; std::vector<Reading> readings;
  int width = 0, height = 0;  // the canvas the places are on
  unsigned long rest = 600;   // ms without a new character after which the message is whole
};
enum : long { Shake = 40 };   // a window that trembles or slides by so little is still the same page
struct Page {
  const char *engine; void (*speak)(const char *);
  Frame page; std::vector<size_t> starts; size_t told = 0, typed = 0; // characters of finished messages; characters said as typing
  unsigned serial = 0; unsigned long grown = 0; bool open = false, shown = false, hide = false;
  std::string put; bool away = false;                                 // the whole page when its window went away; the next one may be the same page back

  Page(const char *e, void (*s)(const char *)) : engine(e), speak(s) {}
  size_t size() const { return page.glyphs.size(); }
  // the characters are the same ones: a place worked out from the first few letters alone may be corrected by a little (Light.vn: a comma
  // moved 2 px with each letter after it, and every letter was a new page)
  static bool Same(const Frame &a, const Frame &b, long *dx, long *dy) { // b begins with a; dx, dy: how far it moved
    if (a.glyphs.empty() || b.glyphs.size() < a.glyphs.size() || a.width != b.width || a.height != b.height) return false;
    *dx = b.glyphs[0].at.x - a.glyphs[0].at.x; *dy = b.glyphs[0].at.y - a.glyphs[0].at.y;
    if (std::labs(*dx) > Shake || std::labs(*dy) > Shake) return false;
    for (size_t i = 0; i < a.glyphs.size(); i++) {
      const EngineBody::Cell &p = a.glyphs[i].at, &q = b.glyphs[i].at;
      const long slack = a.glyphs[i].size / 6 > 1 ? a.glyphs[i].size / 6 : 1;
      if (p.text != q.text || std::labs(q.x - p.x - *dx) > slack || std::labs(q.y - p.y - *dy) > slack) return false;
    }
    return true;
  }
  bool follows(const Frame &f) const { long dx, dy; return Same(page, f, &dx, &dy); }
  // on one row: a small letter beside a large one stands lower or higher, and still beside it
  static bool Beside(const Glyph &a, const Glyph &b) {
    const long top = a.at.y > b.at.y ? a.at.y : b.at.y, bottom = a.at.y + a.size < b.at.y + b.size ? a.at.y + a.size : b.at.y + b.size;
    return (bottom - top) * 2 >= (a.size < b.size ? a.size : b.size);
  }
  // the characters from..to, a line break where the next row begins
  std::string text(size_t from, size_t to) const {
    std::string s;
    for (size_t i = from; i < to; i++) {
      const Glyph &g = page.glyphs[i];
      if (i > from && !Beside(page.glyphs[i - 1], g)) s += '\n';
      s += g.at.text;
    }
    return s;
  }
  // one record has one size and one colour
  void say(const char *kind, size_t from, size_t to, size_t at) const {
    std::vector<EngineBody::Cell> cells; for (size_t i = from; i < to; i++) cells.push_back(page.glyphs[i].at);
    for (size_t a = at; a < to;) {
      size_t b = a + 1; while (b < to && page.glyphs[b].size == page.glyphs[a].size && page.glyphs[b].rgb == page.glyphs[a].rgb) b++;
      EngineBody::Say(engine, kind, serial, cells, a - from, page.width, page.height, page.glyphs[a].size, page.glyphs[a].rgb, b - from);
      a = b;
    }
  }
  void body(size_t from, size_t to) {
    for (const Reading &r : page.readings)
      if (r.at >= from && r.at + r.n <= to && r.n && r.n < 100 && !r.text.empty() && r.text.size() <= 300)
        Msg::Log("ToMe_DRAWRUN engine=%s ruby=%u at=%u n=%u text=%s", engine, serial, (unsigned)(r.at - from), (unsigned)r.n, r.text.c_str());
    say("body", from, to, from); shown = true;
  }
  // the message is on the screen: left out by the game for the reader to draw, or drawn by the game itself. The reader is told of both, or
  // what it wrote beside the game's own line (readings, the translation) would stay when the window is emptied
  void stands(size_t from, size_t to) { if (hide) body(from, to); else { say("shown", from, to, from); shown = true; } }
  void finish() {
    if (!open) return;
    open = false; const size_t from = told, to = size();
    stands(from, to);
    starts.push_back(from); told = typed = to;
    const std::string line = text(from, to); if (!away || line != put) speak(line.c_str()); // a window put away and brought back says nothing new
    away = false;
  }
  void cleared() { if (shown) EngineBody::Cleared(engine, serial); shown = false; }
  // the window is empty, closed, or shows something else
  void leave() { finish(); cleared(); page = Frame(); starts.clear(); told = typed = 0; }
  // the window went away: a menu lies over it, or the scene is over
  void gone() { if (!size()) return; finish(); put = text(0, size()); leave(); away = true; }
  void typing() { if (hide && open && typed < size()) { say("typing", told, size(), typed); typed = size(); } }
  void show(Frame f, unsigned long now) {
    long dx = 0, dy = 0;
    if (f.glyphs.empty()) { if (size()) leave(); return; }
    if (size() && !Same(page, f, &dx, &dy)) { leave(); dx = dy = 0; }
    if (f.glyphs.size() > size()) {
      for (Glyph &g : f.glyphs) { g.at.x -= dx; g.at.y -= dy; }
      page = f; grown = now;
      if (!open) { open = true; serial++; typed = told; }
      typing();
    } else { page.rest = f.rest; if (f.readings.size() > page.readings.size()) page.readings = f.readings; }
    tick(now);
  }
  void tick(unsigned long now) { if (open && now - grown >= page.rest) finish(); }
  // the hide goes on while a page stands: the game stops drawing it, so all of it is said again. It goes off: the reader's page is over
  void setHide(bool on) {
    if (on == hide) return;
    hide = on;
    if (!on) cleared();
    for (size_t i = 0; i < starts.size(); i++) { serial++; stands(starts[i], i + 1 < starts.size() ? starts[i + 1] : told); }
    if (open) { serial++; typed = told; typing(); }
  }
};
}

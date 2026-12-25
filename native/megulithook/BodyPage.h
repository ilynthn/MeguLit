// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody for engines that paint their message window again and again (Wolf RPG Editor, a game on DxLib alone, LiveMaker): each
// painting hands over the characters now standing in the window; the page works out what is new and says it (EngineBodyRows.h).
//   - characters added to the ones already standing go on with the page; anything else in their place is a new page;
//   - while the text grows it is said as `typing`; once it rests it is a message: said as `body`, and its text goes to the stream;
//   - what is added after that (a click wait inside a page) is the next message of the same page;
//   - a game can empty its window for one frame and put the same page back: with `blank` set the page stands through that frame;
//   - lines of more than one earlier page, there all at once, are the game's own log in the window of its dialogue (replays()).
// No Windows call and no clock in here: the observers bring the time (validation of the rules: selftest/bodypage.cpp).
#pragma once
#include <cstdlib>
#include <string>
#include <vector>
#include "EngineBodyRows.h"
namespace BodyPage {
struct Glyph { EngineBody::Cell at; long size; unsigned rgb; unsigned edge = EngineBody::NoColor; }; // edge: the colour of its outline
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
  unsigned long blank = 0, emptied = 0; bool empty = false;           // ms an emptied window may take to have the same page back; when it was emptied
  std::string put; bool away = false;                                 // the whole page when its window went away; the next one may be the same page back
  struct Message { unsigned page; std::string text; };
  enum : size_t { Kept = 64, Long = 18 };                            // messages remembered for replays(); bytes: a short one ("yes") stands in any text
  Glyph origin = {}; int originWidth = 0, originHeight = 0;           // where the last page began
  std::vector<Message> past; unsigned pages = 0; std::string last; bool log = false;

  Page(const char *e, void (*s)(const char *)) : engine(e), speak(s) {}
  size_t size() const { return page.glyphs.size(); }
  // text that begins where the last page began, in its size: the message box, whichever object of the engine shows it now
  bool standsWhereItStood(const Frame &f) const {
    return origin.size && !f.glyphs.empty() && f.width == originWidth && f.height == originHeight && f.glyphs[0].size == origin.size && f.glyphs[0].at.x == origin.at.x && f.glyphs[0].at.y == origin.at.y;
  }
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
  static std::string Plain(const Frame &f, size_t from, size_t to) { std::string s; for (size_t i = from; i < to; i++) s += f.glyphs[i].at.text; return s; }
  // did one page say both
  bool together(const Message &a, const Message &b) const {
    for (const Message &m : past) if ((m.page == a.page && m.text == b.text) || (m.page == b.page && m.text == a.text)) return true;
    return false;
  }
  // The game shows its log with the component that shows its dialogue: the page that comes holds messages of two earlier pages. The text
  // stays the game's; the observer leaves the page alone and shows it to nobody. While the log is turned, one earlier message is enough
  bool replays(const Frame &f) {
    if (f.glyphs.empty() || (size() && follows(f))) return log = false;
    const std::string whole = Plain(f, 0, f.glyphs.size());
    if (whole == last) return log = false; // the page from before the log is back
    bool found = false;
    for (size_t i = 0; i < past.size() && !found; i++) {
      const Message &a = past[i]; const size_t at = whole.find(a.text); if (at == std::string::npos) continue;
      found = log;
      for (size_t k = 0; k < past.size() && !found; k++) found = past[k].page != a.page && whole.find(past[k].text, at + a.text.size()) != std::string::npos && !together(a, past[k]);
    }
    if (found) { leave(); put = last; away = true; }
    return log = found;
  }
  // one record has one size, one colour and one outline
  void say(const char *kind, size_t from, size_t to, size_t at) const {
    std::vector<EngineBody::Cell> cells; for (size_t i = from; i < to; i++) cells.push_back(page.glyphs[i].at);
    for (size_t a = at; a < to;) {
      size_t b = a + 1; while (b < to && page.glyphs[b].size == page.glyphs[a].size && page.glyphs[b].rgb == page.glyphs[a].rgb && page.glyphs[b].edge == page.glyphs[a].edge) b++;
      EngineBody::Say(engine, kind, serial, cells, a - from, page.width, page.height, page.glyphs[a].size, page.glyphs[a].rgb, b - from, page.glyphs[a].edge);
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
    const std::string line = text(from, to), plain = Plain(page, from, to);
    if (!away || (line != put && plain != put)) speak(line.c_str()); // a window put away and brought back says nothing new
    away = false;
    if (plain.size() >= Long) { past.push_back({pages, plain}); if (past.size() > Kept) past.erase(past.begin()); }
  }
  void cleared() { if (shown) EngineBody::Cleared(engine, serial); shown = false; }
  // the window is empty, closed, or shows something else
  void leave() { empty = false; finish(); cleared(); if (size()) { last = Plain(page, 0, size()); pages++; } page = Frame(); starts.clear(); told = typed = 0; }
  // the window went away: a menu lies over it, or the scene is over
  void gone() { if (!size()) return; if (empty) { leave(); return; } finish(); put = text(0, size()); leave(); away = true; }
  void typing() { if (hide && open && typed < size()) { say("typing", told, size(), typed); typed = size(); } }
  void show(Frame f, unsigned long now) {
    long dx = 0, dy = 0;
    if (f.glyphs.empty()) {
      if (!size()) return;
      if (!blank) { leave(); return; }
      if (!empty) { empty = true; emptied = now; }
      tick(now); return;
    }
    if (empty) { // a short text ("……") may be said twice in a row: that is a page of its own
      if (Same(page, f, &dx, &dy) && Plain(page, 0, size()).size() >= Long) empty = false; else leave();
    }
    if (size() && !Same(page, f, &dx, &dy)) { leave(); dx = dy = 0; }
    if (f.glyphs.size() > size()) {
      for (Glyph &g : f.glyphs) { g.at.x -= dx; g.at.y -= dy; }
      page = f; grown = now; origin = page.glyphs[0]; originWidth = page.width; originHeight = page.height;
      if (!open) { open = true; serial++; typed = told; }
      typing();
    } else { page.rest = f.rest; if (f.readings.size() > page.readings.size()) page.readings = f.readings; }
    tick(now);
  }
  void tick(unsigned long now) { if (empty) { if (now - emptied >= blank) leave(); return; } if (open && now - grown >= page.rest) finish(); }
  // the hide goes on while a page stands: the game stops drawing it, so all of it is said again. It goes off: the reader's page is over
  void setHide(bool on) {
    if (on == hide) return;
    if (empty) leave();
    hide = on;
    if (!on) cleared();
    again();
  }
  // the page went somewhere else for good (the box scrolled its text): the reader's goes with it. What is above `top` now is out of the box
  void move(long dx, long dy, long top) {
    if (!dx && !dy) return;
    for (Glyph &g : page.glyphs) { g.at.x += dx; g.at.y += dy; }
    cleared(); again(top);
  }
  void again(long top = -100000) {
    for (size_t i = 0; i < starts.size(); i++) {
      const size_t to = i + 1 < starts.size() ? starts[i + 1] : told; if (to && page.glyphs[to - 1].at.y + page.glyphs[to - 1].size / 2 < top) continue;
      serial++; stands(starts[i], to);
    }
    if (open) { serial++; typed = told; typing(); }
  }
};
}

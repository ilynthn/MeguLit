// SPDX-License-Identifier: GPL-3.0-or-later
// A game on DxLib alone, nobody calibrated: which of the texts it draws every frame is the dialogue. Nothing in the library says so,
// but only the dialogue is typed: a row that starts with a character or two and grows, from one frame to the next, at one place.
//   - the place where such a row grew is the message window from then on: its font, its first row, its left edge;
//   - a row that has just begun anywhere before that is held back for the moment it takes to see whether it grows, so the first message
//     does not flash in the game's own letters; one that does not grow is given back and its place is never held again;
//   - a game that draws each character once, on a picture it keeps, never shows a held one by itself: what is not drawn again is handed back
//     to be drawn for it (lost), and such a game is left alone from then on (once): nothing in it says when its page is cleared;
//   - text that stands in the window all at once (options, a page set to instant) is not known to be dialogue: it stays the game's. The
//     same page coming back (the window was put away for a moment) is. So do rows that come all at once under a page that was said, or
//     that does not go on where it stopped (options under their question): the game's, while the page stays;
//   - frames are told by the game looking for window messages, and one that reads a file in the middle of a line looks again and again and
//     draws nothing: no text at all while a line is typed is a stop, not an empty window (Stop), and a line that was cut off and comes back
//     longer goes on, it does not stand there at once;
//   - a reading (ruby) is drawn with a font of its own, smaller, just over a row of the window: it goes with the dialogue, and
//     PaintedText.h tells the reader which characters it reads.
// No Windows call and no clock in here (selftest/bodypage.cpp).
#pragma once
#include <cstdlib>
#include <string>
#include <vector>
#include "PaintedText.h"
namespace DxTextLane {
struct Piece { unsigned font; long x, y, size; unsigned rgb; int width, height; bool odd; std::vector<EngineBody::Cell> cells; unsigned id = 0; };
struct Row { unsigned font; long x, y, size; std::string text; size_t n; bool japanese; std::vector<PaintedText::Letter> letters; };
struct Track { unsigned font; long x, y, right; std::string text; size_t n; bool brief, still, japanese; int steps; size_t most; unsigned long begun, grown; unsigned seen; };
enum : unsigned long { Hold = 200, Stop = 400 };
inline long Near(long size) { return size / 10 > 2 ? size / 10 : 2; } // an outline or a shadow is the same letter this far beside (PaintedText.h)
inline bool Kana(const std::string &s) { // a letter of Japanese: kana or kanji, UTF-8
  if (s.size() != 3) return false;
  const unsigned c = ((unsigned char)s[0] & 15) << 12 | ((unsigned char)s[1] & 63) << 6 | ((unsigned char)s[2] & 63);
  return (c >= 0x3041 && c <= 0x30ff) || (c >= 0x4e00 && c <= 0x9fff);
}
struct Lane {
  BodyPage::Page &page;
  std::vector<Piece> now; std::vector<Track> tracks; unsigned frame = 0;
  bool known = false, fresh = false, instant = false, odd = false; unsigned font = 0; long x = 0, y = 0, size = 0, bottom = 0; size_t step = 1; int without = 0; unsigned long away = 0;
  bool mid = false; BodyPage::Frame before;     // a line was being typed when the window went empty; the page that was taken for gone
  std::string last;                             // all the text of the page before, to know it again
  std::vector<long> lines;                      // the rows of the window in the frame before (its first row while there were none)
  struct Standing { long y; std::string text; };
  std::vector<Standing> standing;               // rows of the window that came all at once under the page: the game's while they stay as they are
  bool once = false; std::vector<Piece> held, holding, lost; unsigned long heldAt = 0; Piece given{}; // given: the last one handed back
  explicit Lane(BodyPage::Page &p) : page(p) {}

  bool inWindow(unsigned f, long px, long py, long s) const { return known && f == font && s == size && py >= y - Near(s) && py <= bottom + size * 5 / 2 && px >= x - size * 2; }
  bool stands(long py, const std::string &s) const { for (const Standing &r : standing) if (std::labs(r.y - py) <= 1 && r.text.find(s) != std::string::npos) return true; return false; }
  static std::string Text(const Piece &p) { std::string s; for (const EngineBody::Cell &c : p.cells) s += c.text; return s; }
  // small characters just over a row of the window: its reading (the same rule as PaintedText::Frame)
  bool over(long px, long py, long s) const {
    if (!known || s * 10 > size * 7 || px < x - size * 2) return false;
    if (lines.empty()) return y >= py + s / 2 && y - py <= s * 2;
    for (long r : lines) if (r >= py + s / 2 && r - py <= s * 2) return true;
    return false;
  }
  Track *track(unsigned f, long px, long py) { for (Track &t : tracks) if (t.font == f && std::labs(t.x - px) <= 1 && std::labs(t.y - py) <= 1) return &t; return nullptr; }
  // a row that begins here may be the dialogue: not known yet
  bool holds(const Piece &p, unsigned long t) {
    if (known || p.cells.empty()) return false;
    for (Track &r : tracks) { // the row this piece starts or goes on with
      const long px = p.cells[0].x, py = p.cells[0].y, by = Near(p.size); // where the letter stands: in its font's cell it can be lower than p.y
      if (r.font != p.font || std::labs(r.y - py) > by || px < r.x - by) continue;
      if (r.brief) return !r.still && r.japanese && t - r.grown < Hold;
      // a row that came whole in the picture before is not typed, any of its letters
      if (px <= r.x + by || (r.seen == frame && px <= r.right + p.size / 2)) return false;
    }
    return p.cells.size() <= 2 && Kana(p.cells[0].text);
  }
  // Back at its title or with a save loaded, a game makes its fonts again, and the same font has another handle (Wolf RPG: the message was the
  // game's own from there on). Nothing stands in the window, and a letter as large stands at the beginning of its first row: the font it has now
  void madeAgain(const Piece &p) {
    if (!known || p.font == font || p.size != size || page.size() || !lines.empty() || p.cells.empty() || p.cells[0].text.size() < 3) return; // 「 and … begin a message too
    if (p.cells[0].x >= x - Near(size) && p.cells[0].x <= x + size * 2 && std::labs(p.cells[0].y - y) <= Near(size)) font = p.font;
  }
  // one draw of the game. true: it draws nothing
  bool draw(const Piece &p, bool hide, unsigned long t) {
    if (now.size() < 4000) now.push_back(p);
    madeAgain(p);
    if (!hide || odd || once) return false;
    if (!p.cells.empty() && inWindow(p.font, p.cells[0].x, p.cells[0].y, p.size) && stands(p.cells[0].y, Text(p))) return false;
    if ((!p.cells.empty() && inWindow(p.font, p.cells[0].x, p.cells[0].y, p.size)) || (!p.cells.empty() && over(p.cells[0].x, p.cells[0].y, p.size))) return !instant;
    if (!given.cells.empty() && goesOn(given, p)) { once = true; return false; }
    if (!holds(p, t)) return false;
    holding.push_back(p); return true;
  }
  static bool goesOn(const Piece &a, const Piece &b) { const EngineBody::Cell &c = a.cells.back(); return b.font == a.font && std::labs(b.y - a.y) <= 1 && b.x >= c.x + c.w - 2 && b.x <= c.x + c.w + a.size / 2; }
  // the held pieces of the frame before: drawn again in this one, or the game counts on the picture it has
  void owed(unsigned long t) {
    if (!held.empty() && now.empty() && t - heldAt < 60) return;
    for (const Piece &h : held) {
      bool again = false;
      for (const Piece &p : now) { again |= p.font == h.font && std::labs(p.x - h.x) <= 1 && std::labs(p.y - h.y) <= 1; once |= goesOn(h, p) && now.size() == 1; }
      if (!again) { lost.push_back(h); given = h; }
    }
    held.clear();
    if (once) { lost.insert(lost.end(), holding.begin(), holding.end()); holding.clear(); }
    if (!holding.empty()) { held.swap(holding); heldAt = t; }
  }
  static std::vector<Row> rows(const std::vector<Piece> &pieces) {
    std::vector<Row> out;
    for (const Piece &p : pieces)
      for (const EngineBody::Cell &c : p.cells) {
        Row *r = nullptr;
        for (Row &q : out) if (q.font == p.font && q.size == p.size && std::labs(q.y - c.y) <= (p.size / 10 > 2 ? p.size / 10 : 2) && c.x >= q.x - 2 && c.x <= q.letters.back().at.x + q.letters.back().at.w + p.size / 2) r = &q;
        if (!r) { out.push_back({p.font, c.x, c.y, p.size, "", 0, false, {}}); r = &out.back(); }
        PaintedText::Add(r->letters, c, p.size, p.rgb);
      }
    for (Row &r : out) { r.x = r.letters[0].at.x; r.y = r.letters[0].at.y; r.n = r.letters.size(); for (const auto &l : r.letters) { r.text += l.at.text; r.japanese |= Kana(l.at.text); } }
    return out;
  }
  static bool starts(const std::string &s, const std::string &with) { return s.compare(0, with.size(), with) == 0; }
  // the page that was taken for gone goes on: cut off while it was typed, it may be longer by any number of letters. One that stood whole
  // (the game waits for a click in the middle of a line) by the few of its first pictures, on the same row: options stand on rows of their own
  bool resumes(const BodyPage::Frame &f) const {
    long dx, dy; const size_t n = before.glyphs.size();
    if (!BodyPage::Page::Same(before, f, &dx, &dy)) return false;
    if (mid) return true;
    if (f.glyphs.size() - n > step * 2 + 4) return false;
    for (size_t i = n; i < f.glyphs.size(); i++) if (!BodyPage::Page::Beside(f.glyphs[n - 1], f.glyphs[i])) return false;
    return true;
  }
  // the frame is over. hide: the reader asked for the dialogue
  void settle(bool hide, unsigned long t) {
    owed(t);
    if (now.empty() && !known) return;
    frame++; const std::vector<Row> all = rows(now); int width = 0, height = 0;
    for (const Piece &p : now) { width = p.width; height = p.height; }
    for (const Row &r : all) {
      Track *k = track(r.font, r.x, r.y);
      const long right = r.letters.back().at.x + r.letters.back().at.w;
      if (!k) { tracks.push_back({r.font, r.x, r.y, right, r.text, r.n, r.n <= 2, false, r.japanese, 0, 1, t, t, frame}); continue; }
      if (k->text != r.text) {
        const size_t more = r.n > k->n ? r.n - k->n : 0;
        if (more && more <= 6 && k->seen + 1 == frame && starts(r.text, k->text)) { k->steps++; k->grown = t; if (more > k->most) k->most = more; }
        else { k->steps = 0; k->most = 1; k->brief = r.n <= 2; k->begun = k->grown = t; }
        k->text = r.text; k->n = r.n; k->japanese = r.japanese;
      } else if (k->seen + 1 != frame) { k->steps = 0; k->most = 1; k->brief = r.n <= 2; k->begun = k->grown = t; }
      if (k->brief && !k->steps && t - k->begun >= Hold) k->still = true; else if (k->steps) k->still = false;
      k->seen = frame; k->right = right;
      if (!known && k->brief && k->steps >= 3 && k->japanese) { known = fresh = true; font = r.font; x = r.x; y = bottom = r.y; size = r.size; step = k->most; }
      else if (known && r.font == font && k->most > step) step = k->most;
    }
    for (size_t i = 0; i < tracks.size();) if (frame - tracks[i].seen > 600 && !tracks[i].still) tracks.erase(tracks.begin() + i); else i++;
    if (known) window(all, width, height, hide, t);
    now.clear();
  }
  void window(const std::vector<Row> &all, int width, int height, bool hide, unsigned long t) {
    std::vector<PaintedText::Letter> letters; long low = y; std::string text; bool strange = false;
    std::vector<long> rows;
    const auto gather = [&] {
      letters.clear(); low = y; text.clear(); rows.clear();
      for (const Row &r : all)
        if (inWindow(r.font, r.x, r.y, r.size) && stands(r.y, r.text)) continue;
        else if (inWindow(r.font, r.x, r.y, r.size)) { letters.insert(letters.end(), r.letters.begin(), r.letters.end()); text += r.text; if (r.y > low) low = r.y; rows.push_back(r.y); }
        else if (over(r.x, r.y, r.size)) { for (PaintedText::Letter l : r.letters) { l.reading = true; letters.push_back(l); } text += r.text; }
    };
    gather();
    if (!standing.empty() && !letters.empty() && (!page.size() || !page.follows(PaintedText::Frame(letters, width, height)))) { standing.clear(); gather(); }
    lines.swap(rows);
    for (const Piece &p : now) if (p.odd && !p.cells.empty() && inWindow(p.font, p.cells[0].x, p.cells[0].y, p.size)) strange = true;
    odd = strange;
    if (letters.empty()) {
      if (!without++) { away = t; mid = page.open; }
      if (without > 2 && t - away >= (mid && now.empty() ? Stop : 60ul)) { if (page.size()) before = page.page; page.gone(); instant = false; bottom = y; standing.clear(); }
      return;
    }
    without = 0;
    BodyPage::Frame f = PaintedText::Frame(letters, width, height);
    if (page.size() && page.follows(f) && f.glyphs.size() > page.size() + step * 2) { // more than typing brings in a frame
      // typing goes on where the page stopped, by a step or so; what comes besides on rows of their own, all at once, is not typed
      const BodyPage::Glyph &end = page.page.glyphs.back(); size_t on = page.size();
      while (on < f.glyphs.size() && BodyPage::Page::Beside(end, f.glyphs[on]) && f.glyphs[on].at.x >= end.at.x) on++;
      if (!page.open || (on - page.size() <= step && f.glyphs.size() - on > step * 2)) {
        for (const Row &r : all) {
          bool said = false; for (const BodyPage::Glyph &g : page.page.glyphs) said |= std::labs(g.at.y - r.y) <= 1;
          if (!said && inWindow(r.font, r.x, r.y, r.size) && !stands(r.y, r.text)) standing.push_back({r.y, r.text});
        }
        if (!standing.empty()) { gather(); lines.swap(rows); f = PaintedText::Frame(letters, width, height); }
      }
    }
    const bool on = resumes(f); before = BodyPage::Frame();
    if (!fresh && !on && !(page.size() && page.follows(f)) && text != last && f.glyphs.size() > step * 2 + 4) { if (page.size()) page.leave(); instant = true; bottom = low; return; }
    instant = fresh = false; bottom = low; last = text;
    page.setHide(hide && !odd); page.show(f, t);
  }
};
}

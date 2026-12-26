// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody: the records an engine observer writes for the dialogue it leaves undrawn (core/engine-body.cjs). Places are
// pixels of the game's own canvas; a message is what the game shows up to one click wait.
//   ToMe_DRAWRUN engine=<e> body=<message> at=<characters before this record> canvas=<w>,<h> size=<h> color=<aarrggbb|->
//     pen=<x,y,w;...> text=<UTF-8, one character a pen>
//   ToMe_DRAWRUN engine=<e> typing=<message> at= ...   the same for characters of a message the game is still typing (drawn, not read)
//   ToMe_DRAWRUN engine=<e> shown=<message> at= ...    the same for a message the game draws itself (nothing is hidden now)
//   ToMe_DRAWRUN engine=<e> ruby=<message> at=<first character> n=<characters> text=<reading>
//   ToMe_DRAWRUN engine=<e> cleared=<message>          the engine emptied the page
//   ToMe_DRAWRUN engine=<e> restored=<message>         the hide was withdrawn: the page up to that message is the game's own again
//   ToMe_DRAWRUN engine=<e> ready [stream=own]         this build's text layout was found: its places come from here (own: its text too)
#pragma once
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>
namespace EngineBody {
enum : unsigned { NoColor = 0xffffffff }; // the engine's colour is not known here: color=-
struct Cell { long x, y, w; std::string text; }; // text: one character, UTF-8
struct Glyph { int x, y, w; bool reading; std::string ch; }; // the same from an engine whose laid out text is one list (MalieBody.h, NexasBody.h)
// a line or paragraph separator (U+2028, U+2029) would end the record's line for its reader, which then drops the whole record
inline const char *Written(const std::string &c) { return c == "\xE2\x80\xA8" || c == "\xE2\x80\xA9" ? " " : c.c_str(); }
inline const char *Written(const Cell &c) { return Written(c.text); }
inline const char *Written(const Glyph &g) { return Written(g.ch); }
// cells from..to of one message, all of one size. 16 characters a record: MESSAGE_SIZE caps a line of the hook's pipe at 500 bytes
template <class C, class Out> void Records(const char *engine, const char *kind, unsigned message, const std::vector<C> &cells, size_t from, size_t to, int width, int height, long size, const char *color, Out out) {
  if (to > cells.size()) to = cells.size();
  while (from < to) {
    char head[176]; sprintf_s(head, "ToMe_DRAWRUN engine=%s %s=%u at=%u canvas=%d,%d size=%ld color=%s pen=", engine, kind, message, (unsigned)from, width, height, size, color);
    std::string pens, text;
    for (int k = 0; k < 16 && from < to; k++, from++) {
      char pen[48]; sprintf_s(pen, "%s%ld,%ld,%ld", k ? ";" : "", (long)cells[from].x, (long)cells[from].y, (long)cells[from].w);
      pens += pen; text += Written(cells[from]);
    }
    out(head + pens + " text=" + text);
  }
}
inline void Say(const char *engine, const char *kind, unsigned message, const std::vector<Cell> &cells, size_t from, int width, int height, long size, unsigned rgb, size_t to = (size_t)-1, unsigned edge = NoColor) { // edge: the colour of the outline round them
  char color[32] = "-"; if (rgb != NoColor) sprintf_s(color, edge == NoColor ? "ff%06x" : "ff%06x edge=%06x", rgb & 0xffffff, edge & 0xffffff);
  Records(engine, kind, message, cells, from, to, width, height, size, color, [](const std::string &record) { Msg::Log("%s", record.c_str()); });
}
inline void Cleared(const char *engine, unsigned message) { Msg::Log("ToMe_DRAWRUN engine=%s cleared=%u", engine, message); }
inline void Restored(const char *engine, unsigned message) { Msg::Log("ToMe_DRAWRUN engine=%s restored=%u", engine, message); }
struct Reading { size_t at, n; std::string text; };
// An engine whose laid out text is one list: a reading's characters come right after the ones they are set over.
// The base of a reading: both are centred on each other, and the base ends right before it on one row. The number of characters whose
// middle is nearest to the reading's middle is the base (one more or one less moves it by half a character)
inline size_t BaseOf(const std::vector<Glyph> &base, size_t floor, int left, int right) {
  if (base.empty()) return 0;
  const Glyph &last = base.back(); size_t best = 0; long off = 0;
  for (size_t n = 1; floor + n <= base.size(); n++) {
    const Glyph &first = base[base.size() - n];
    if (first.y != last.y || first.x > last.x) break;
    const long d = std::labs((long)first.x + last.x + last.w - left - right);
    if (!best || d < off) { best = n; off = d; }
  }
  return best;
}
inline void Split(const std::vector<Glyph> &all, std::vector<Glyph> *base, std::vector<Reading> *readings) {
  size_t floor = 0;
  for (size_t i = 0; i < all.size();) {
    if (!all[i].reading) { base->push_back(all[i++]); continue; }
    const int left = all[i].x; int right = left; std::string text;
    for (; i < all.size() && all[i].reading && all[i].x >= right - all[i].w; i++) { text += all[i].ch; right = all[i].x + all[i].w; }
    const size_t n = BaseOf(*base, floor, left, right);
    if (n && n < 100 && text.size() <= 300) readings->push_back({base->size() - n, n, text});
    floor = base->size();
  }
}
struct Page { int w, h, size; unsigned color; };
template <class Out> void Rows(const char *engine, unsigned message, const Page &page, const std::vector<Glyph> &base, const std::vector<Reading> &readings, Out out, size_t from = 0) { // from: the characters said already
  for (const Reading &r : readings) if (r.at >= from) {
    char head[176]; sprintf_s(head, "ToMe_DRAWRUN engine=%s ruby=%u at=%u n=%u text=", engine, message, (unsigned)r.at, (unsigned)r.n); out(head + r.text);
  }
  char color[12]; sprintf_s(color, "%08x", page.color);
  Records(engine, "body", message, base, from, base.size(), page.w, page.h, page.size, color, out);
}
inline std::string TextOf(const std::vector<Glyph> &base) { std::string s; for (const Glyph &g : base) s += g.ch; return s; }
}

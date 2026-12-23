// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody: the records an engine observer writes for the dialogue it leaves undrawn (core/engine-body.cjs). Places are
// pixels of the game's own canvas; a message is what the game shows up to one click wait.
//   ToMe_DRAWRUN engine=<e> body=<message> at=<characters before this record> canvas=<w>,<h> size=<h> color=<aarrggbb|->
//     pen=<x,y,w;...> text=<UTF-8, one character a pen>
//   ToMe_DRAWRUN engine=<e> typing=<message> at= ...   the same for characters of a message the game is still typing (drawn, not read)
//   ToMe_DRAWRUN engine=<e> ruby=<message> at=<first character> n=<characters> text=<reading>
//   ToMe_DRAWRUN engine=<e> cleared=<message>          the engine emptied the page
//   ToMe_DRAWRUN engine=<e> restored=<message>         the hide was withdrawn: the page up to that message is the game's own again
//   ToMe_DRAWRUN engine=<e> ready                      this build's text layout was found: its places come from here
#pragma once
#include <cstdio>
#include <string>
#include <vector>
namespace EngineBody {
enum : unsigned { NoColor = 0xffffffff }; // the engine's colour is not known here: color=-
struct Cell { long x, y, w; std::string text; }; // text: one character, UTF-8
// a line or paragraph separator (U+2028, U+2029) would end the record's line for its reader, which then drops the whole record
inline const char *Written(const Cell &c) { return c.text == "\xE2\x80\xA8" || c.text == "\xE2\x80\xA9" ? " " : c.text.c_str(); }
// cells from..to of the message (all have one size a record). 16 characters a record: MESSAGE_SIZE caps a line of the hook's pipe at 500 bytes
inline void Say(const char *engine, const char *kind, unsigned message, const std::vector<Cell> &cells, size_t from, int width, int height, long size, unsigned rgb, size_t to = (size_t)-1) {
  char color[12] = "-"; if (rgb != NoColor) sprintf_s(color, "ff%06x", rgb & 0xffffff);
  if (to > cells.size()) to = cells.size();
  while (from < to) {
    char head[160]; sprintf_s(head, "ToMe_DRAWRUN engine=%s %s=%u at=%u canvas=%d,%d size=%ld color=%s pen=", engine, kind, message, (unsigned)from, width, height, size, color);
    std::string pens, text;
    for (int k = 0; k < 16 && from < to; k++, from++) {
      char pen[48]; sprintf_s(pen, "%s%ld,%ld,%ld", k ? ";" : "", cells[from].x, cells[from].y, cells[from].w);
      pens += pen; text += Written(cells[from]);
    }
    Msg::Log("%s%s text=%s", head, pens.c_str(), text.c_str());
  }
}
inline void Cleared(const char *engine, unsigned message) { Msg::Log("ToMe_DRAWRUN engine=%s cleared=%u", engine, message); }
inline void Restored(const char *engine, unsigned message) { Msg::Log("ToMe_DRAWRUN engine=%s restored=%u", engine, message); }
}

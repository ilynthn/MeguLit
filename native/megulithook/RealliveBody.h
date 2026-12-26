// SPDX-License-Identifier: GPL-3.0-or-later
// RealLive, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"): the characters RealliveDraw.h leaves
// undrawn, at the places the engine's own window says (RealliveBodySig.h). A measured game has a table and keeps RealliveRows.h.
//   - the typewriter's characters are the dialogue. The pen going back is a new page (the engine cleared the window); text that goes
//     on in the window after a pause is the next message of the same page.
//   - ruby is a string above a row already typed: left undrawn with it, and said as the reading of the characters under it.
//   - the page drawn again is left undrawn only while it is, character by character, place and colour, the page of the live line;
//     anything else is the backlog (the engine gives it a colour of its own) or a loaded page: the game draws it, the reader's line
//     goes away until the page is back or the next one starts.
//   - the live name goes out with its place in the name window; one whose place is not known is left to the game.
//   - the page is followed while the hide is off too: when it comes on again, the line on the screen is taken at once and not only the
//     next one. The engine makes a text surface empty (zero, transparent) for every page and only the page's characters stand on it, so
//     they are taken off by emptying their places (wipe), and the page is said again under new numbers.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <string>
#include <vector>
#include "RealliveBodySig.h"
#include "EngineBodyRows.h"
namespace RealliveBody {
enum { ClickWait = 400, TypeRest = 48, SlowestRest = 300, MaxCells = 1500 };
struct Glyph { int x, y; unsigned ch; DWORD ink; };
struct Call { DWORD a[12]; }; // a call of the character routine, to be made again: its arguments, the surface first
struct Place { int x, y, size, pen, step, width, height; };
struct Reading { int first, last, n, y, size; size_t typed; std::string text; }; // size: how far above its row; typed: the page's characters before it
template <class T> static T Read(uintptr_t at) { return *(const T *)at; }
struct Page {
  const RealliveBodySig::Result *sig = nullptr;
  int roles = 0;
  uintptr_t win = 0; Place place{}; unsigned rgb = 0xffffff;
  std::vector<Glyph> drawn;                 // what the typewriter left undrawn on this page
  std::vector<EngineBody::Cell> cells;      // the current message: the last cells.size() of drawn
  std::vector<Reading> readings; size_t readTold = 0; // of the message; how many of them were said
  struct Message { size_t base; std::vector<EngineBody::Cell> cells; std::vector<Reading> readings; unsigned rgb; };
  std::vector<Message> earlier;             // the messages before it on the page
  bool blank = false, unsaid = false;       // the hide came on over a page the game drew: it has to be wiped; it is said when the backlog gives it back
  std::vector<Call> undrawn, nameUndrawn, owed; // of the page and the name on the screen; what the game has to draw now that the hide is off
  int lastX = -1, lastY = -1; DWORD tick = 0; unsigned message = 0;
  size_t typed = 0, told = 0;               // characters of the message said while typing / for good
  DWORD pace = 0;                           // the longest step between two characters of the message so far
  size_t cursor = 0; bool restoring = false, away = false, seen = false, shut = false, said = false;
  uintptr_t nameWin = 0; std::vector<Glyph> name; std::string nameText; int nameX = 0, nameY = 0, nameSize = 0; bool namePending = false, nameSaid = false; DWORD nameTick = 0; size_t nameCursor = 0;

  // the window of this character: the register that names the surface drawn into and its size
  uintptr_t owner(const unsigned char *esp, const DWORD *regs, bool plate) const {
    using namespace RealliveDrawSig;
    const DWORD dst = Read<DWORD>((uintptr_t)esp + DstAtHook), w = Read<DWORD>((uintptr_t)esp + WidthAtHook), h = Read<DWORD>((uintptr_t)esp + HeightAtHook);
    for (int r = 0; r < 2; r++) { // pushad: edi, esi
      const uintptr_t at = regs[r]; if (at < 0x10000) continue;
      __try {
        if (plate ? Read<DWORD>(at + RealliveBodySig::NameSurface) == dst && Read<DWORD>(at + 0x20) == w && Read<DWORD>(at + 0x24) == h
                  : Read<DWORD>(at + RealliveBodySig::Surface) == dst && Read<DWORD>(at + RealliveBodySig::TextW) == w && Read<DWORD>(at + RealliveBodySig::TextH) == h) return at;
      } __except (EXCEPTION_EXECUTE_HANDLER) {}
    }
    return 0;
  }
  bool measure(uintptr_t w, uintptr_t state, Place *p) const {
    p->x = Read<int>(w + sig->winX) + Read<int>(w + RealliveBodySig::TextX); p->y = Read<int>(w + sig->winX + 4) + Read<int>(w + RealliveBodySig::TextY);
    p->width = Read<int>(sig->width); p->height = Read<int>(sig->height);
    p->pen = Read<int>(w + sig->penX); p->step = Read<int>(w + sig->penX + 4); p->size = state ? Read<int>(state + RealliveBodySig::GlyphSize) : place.size;
    return p->width >= 320 && p->width <= 8192 && p->height >= 240 && p->height <= 8192 && p->size >= 8 && p->size <= 200 && p->pen >= 4 && p->pen <= 400 &&
           p->x > -p->width && p->x < p->width && p->y > -p->height && p->y < p->height;
  }
  static bool Half(unsigned ch) { return ch < 0x100; }
  static bool Kanji(unsigned ch) { return (ch >= 0x889f && ch <= 0xeaa4) || ch == 0x8156 || ch == 0x8158; }
  bool on() const { return (roles & 1) != 0; }
  void sayReadings(const std::vector<EngineBody::Cell> &cells, const std::vector<Reading> &readings, size_t base, size_t from) {
    for (size_t k = from; k < readings.size(); k++) { const Reading &r = readings[k];
      // the engine spreads the reading over its characters: a wide gap is also left after the last one
      const int step = r.n > 1 ? (r.last - r.first) / (r.n - 1) : 0, end = r.last + (step * 2 >= r.size * 3 ? step : r.size);
      size_t a = cells.size(), b = 0;
      for (size_t i = 0; i < cells.size(); i++) { const Glyph &g = drawn[base + i]; const int mid = g.x + (Half(g.ch) ? place.size / 4 : place.size / 2);
        if (g.y == r.y + r.size && mid >= r.first && mid <= end) { if (i < a) a = i; b = i + 1; } }
      { size_t p = a, q = b; while (p < q && !Kanji(drawn[base + p].ch)) p++; while (q > p && !Kanji(drawn[base + q - 1].ch)) q--; if (p < q) a = p, b = q; } // over kana alone (emphasis marks): all of them
      if (a >= b) { int far_ = 0; for (size_t i = 0; i < cells.size(); i++) { const Glyph &g = drawn[base + i]; if (g.y != r.y + r.size) continue; const int d = abs(2 * g.x + place.size - r.first - end); if (a >= b || d < far_) { a = i; b = i + 1; far_ = d; } } } // between two of them: the nearer one
      if (a < b && b - a < 100) Msg::Log("ToMe_DRAWRUN engine=reallive ruby=%u at=%u n=%u text=%s", message, (unsigned)a, (unsigned)(b - a), r.text.c_str());
    }
  }
  void flushBody() { if (on() && !blank && !unsaid && told < cells.size()) { sayReadings(cells, readings, drawn.size() - cells.size(), readTold); readTold = readings.size(); EngineBody::Say("reallive", "body", message, cells, told, place.width, place.height, place.size, rgb); told = typed = cells.size(); said = true; } }
  void clear(bool restored = false) { if (said) (restored ? EngineBody::Restored : EngineBody::Cleared)("reallive", message); said = false; }
  void dialog(bool visible) { Msg::Log("ToMe_DIALOG engine=reallive visible=%d", visible ? 1 : 0); }
  void sayLog(bool open) { Msg::Log("ToMe_ENGINE_LOG engine=reallive ev=%s", open ? "open" : "close"); }
  void backlog(bool open) { if (away == open) return; away = open; if (on()) sayLog(open); }
  void dropName() { if (nameSaid) Msg::Log("ToMe_ENGINE_TEXT engine=reallive ev=gone id=name"); nameSaid = false; namePending = false; }
  static Call call(const unsigned char *esp) { Call c; std::memcpy(c.a, esp + RealliveDrawSig::DstAtHook, sizeof c.a); return c; }
  // the surface a window has now: the engine may have made it again since the characters were typed (after its backlog)
  static DWORD held(uintptr_t w, int surface) { __try { return w ? Read<DWORD>(w + surface) : 0; } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; } }
  void oweTo(DWORD surface, const std::vector<Call> &v) { if (surface) for (Call c : v) { c.a[0] = surface; owed.push_back(c); } }
  void owe() { owed.clear(); if (blank) return; if (seen && !away) oweTo(held(win, RealliveBodySig::Surface), undrawn); if (nameSaid || namePending) oweTo(held(nameWin, RealliveBodySig::NameSurface), nameUndrawn); }
  void forget() { undrawn.clear(); owed.clear(); drawn.clear(); cells.clear(); readings.clear(); earlier.clear(); typed = told = readTold = 0; unsaid = false; } // what was owed is of the page that goes
  void newPage() { clear(); forget(); cursor = 0; restoring = false; seen = shut = false; backlog(false); }
  void stop() { owe(); clear(true); dropName(); if (shut) dialog(true); shut = false; if (away) sayLog(false); blank = unsaid = false; roles = 0; }
  void start(int mask) { roles = mask; owed.clear(); blank = !drawn.empty() || !name.empty(); if (away) sayLog(true); }
  void configure(int mask) { mask = mask & 1 ? mask : 0; if (mask == roles) return; if (!mask) stop(); else if (!on()) start(mask); else { if (roles & 2 && !(mask & 2)) dropName(); roles = mask; } }
  // the place the engine itself puts on the screen for one character: its size and 4 more each way
  static void Empty(const Call &c, DWORD surface, int size) {
    const int w = (int)c.a[2], h = (int)c.a[3], x = (int)c.a[5], y = (int)c.a[6]; // DstAtHook on: surface, -, width, height, character, x, y
    for (int row = y < 0 ? 0 : y; row < y + size + 4 && row < h; row++) for (int at = x < 0 ? 0 : x; at < x + size + 4 && at < w; at++) ((DWORD *)(uintptr_t)surface)[row * w + at] = 0;
  }
  static void Empty(const std::vector<Call> &all, DWORD surface, int w, int h, int size) { if (surface) for (const Call &c : all) if ((int)c.a[2] == w && (int)c.a[3] == h) Empty(c, surface, size); }
  // on the thread the game draws its text on. The page stands behind the backlog: nothing of it is on the surface, it is ours when it is back
  void wipe() {
    if (!blank) return;
    blank = false;
    if (roles & 2 && !name.empty()) { if (const DWORD s = held(nameWin, RealliveBodySig::NameSurface)) { Empty(nameUndrawn, s, Read<int>(nameWin + 0x20), Read<int>(nameWin + 0x24), nameSize); namePending = true; nameTick = GetTickCount(); } }
    if (drawn.empty()) return;
    if (away) { unsaid = true; return; }
    if (const DWORD s = held(win, RealliveBodySig::Surface)) Empty(undrawn, s, Read<int>(win + RealliveBodySig::TextW), Read<int>(win + RealliveBodySig::TextH), place.size);
    again();
  }
  void again() { // new numbers: the host was told that the old ones are the game's
    unsaid = false;
    for (const Message &m : earlier) { message++; sayReadings(m.cells, m.readings, m.base, 0); EngineBody::Say("reallive", "body", message, m.cells, 0, place.width, place.height, place.size, m.rgb); said = true; }
    message++; typed = told = readTold = 0;
  }

  bool nameAt(uintptr_t w, const unsigned char *esp, int *x, int *y, int *size, int *pen) const {
    if (!sig->name) return false;
    uintptr_t cfg = 0;
    for (int at = 0x40; at < 0xb0 && !cfg; at += 4) { const uintptr_t v = Read<DWORD>((uintptr_t)esp + at); if (v >= sig->cfg && v - sig->cfg < RealliveBodySig::CfgSpan && !(v & 3)) cfg = v; }
    if (!cfg) return false;
    *size = Read<int>(cfg + RealliveBodySig::NameSize); *pen = *size + Read<int>(cfg + RealliveBodySig::NameGap);
    *x = Read<int>(w + sig->nameX) + Read<int>(w + sig->nameWinX) + Read<int>(cfg + RealliveBodySig::NameX) + sig->marginX;
    *y = Read<int>(w + sig->nameX + 4) + Read<int>(w + sig->nameWinX + 4) + Read<int>(cfg + RealliveBodySig::NameY) + sig->marginY;
    return *size >= 8 && *size <= 200 && *pen >= 4 && *pen <= 400;
  }
  // true = leave this character undrawn
  bool draw(int kind, const unsigned char *esp, const DWORD *regs, unsigned ch, const std::string &text) {
    using namespace RealliveDrawSig;
    if (kind == K_NONE || text.empty()) return false; // one that cannot be said stays the game's
    const int x = Read<int>((uintptr_t)esp + XAtHook), y = Read<int>((uintptr_t)esp + YAtHook); const DWORD ink = Read<DWORD>((uintptr_t)esp + InkAtHook), now = GetTickCount();
    const bool plate = kind == K_NAME || kind == K_PGNAME;
    const uintptr_t w = owner(esp, regs, plate);
    if (!w) return false;
    if (kind == K_NAME) {
      if (on() && !(roles & 2)) return false;
      int nx, ny, size, pen; if (!nameAt(w, esp, &nx, &ny, &size, &pen)) { name.clear(); nameUndrawn.clear(); return false; }
      if (name.empty() || x <= name.back().x) { name.clear(); nameUndrawn.clear(); nameText.clear(); nameX = nx + x; nameY = ny + y; nameSize = pen; }
      nameWin = w; name.push_back({x, y, ch, ink}); nameUndrawn.push_back(call(esp)); nameText += text; namePending = on(); nameTick = now; return on();
    }
    if (kind == K_PGNAME) { // the name beside a page drawn again: ours only beside our page
      if (!(roles & 2) || !restoring || name.empty()) return false;
      if (x == name[0].x && y == name[0].y) nameCursor = 0;
      if (nameCursor >= name.size() || name[nameCursor].x != x || name[nameCursor].y != y || name[nameCursor].ch != ch) { nameCursor = name.size(); return false; }
      nameCursor++; return true;
    }
    if (kind == K_TYPE) {
      Place p; if (!measure(w, regs[4], &p)) return false;
      if (w != win || drawn.empty() || y < lastY || (y == lastY && x <= lastX)) { newPage(); win = w; message++; }
      else if (!cells.empty() && now - tick >= ClickWait) { flushBody(); earlier.push_back({drawn.size() - cells.size(), cells, readings, rgb}); cells.clear(); readings.clear(); typed = told = readTold = 0; message++; }
      if (cells.empty()) pace = 0; else if (now - tick > pace) pace = now - tick;
      place = p; lastX = x; lastY = y; tick = now; restoring = false; if (drawn.size() >= MaxCells) return false;
      { const unsigned char *c = (const unsigned char *)(uintptr_t)ink; if (cells.empty()) rgb = c[0] << 16 | c[1] << 8 | c[2]; }
      drawn.push_back({x, y, ch, ink}); undrawn.push_back(call(esp));
      cells.push_back({p.x + x, p.y + y, Half(ch) ? p.pen / 2 : p.pen, ch < 0x21 || ch == 0x8140 ? std::string("\xe3\x80\x80") : text});
      return on();
    }
    if (kind == K_STRING) { // a reading stands between the row above and its own row
      if (w != win || drawn.empty() || away) return false;
      int row = 0; for (const Glyph &g : drawn) if (g.y > y && g.y - y <= place.size && (!row || g.y < row)) row = g.y;
      bool over = false; for (const Glyph &g : drawn) over |= row && g.y == row && g.x < x + place.size && g.x + place.size > x;
      if (!over) return false; // over no character: no reading of any
      if (restoring) return on(); // said with its message
      undrawn.push_back(call(esp));
      const int size = row - y;
      if (readings.size() == readTold || readings.back().y != y || readings.back().typed != drawn.size() || x <= readings.back().last) readings.push_back({x, x, 1, y, size, drawn.size(), text});
      else { Reading &r = readings.back(); r.last = x; r.n++; r.text += text; }
      return on();
    }
    // K_PAGE
    if (w != win || drawn.empty()) { restoring = false; return false; }
    if (x == drawn[0].x && y == drawn[0].y) cursor = 0;
    if (cursor >= drawn.size() || drawn[cursor].x != x || drawn[cursor].y != y || drawn[cursor].ch != ch || drawn[cursor].ink != ink) {
      cursor = drawn.size(); restoring = false; backlog(true); return false;
    }
    if (!cursor) { restoring = true; nameCursor = 0; backlog(false); if (on() && unsaid) again(); }
    cursor++; return on();
  }
  bool visible() const {
    __try { return Read<int>(win + RealliveBodySig::Open) && Read<unsigned char>(win + RealliveBodySig::Opacity) && !Read<int>(sig->hidden) && !Read<unsigned char>(sig->hiddenByte); }
    __except (EXCEPTION_EXECUTE_HANDLER) { return true; }
  }
  bool closed() const { __try { return !Read<int>(win + RealliveBodySig::Open); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
  bool plateUp() const { __try { return Read<DWORD>(nameWin + RealliveBodySig::NameSurface) != 0; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
  void flush(DWORD now) {
    if (blank) return; // the game's own page still stands
    if ((nameSaid || namePending) && now - nameTick >= 12 && !plateUp()) dropName(); // the engine put the name window away
    if (namePending && now - nameTick >= 12) {
      namePending = false; nameSaid = true;
      Msg::Log("ToMe_ENGINE_TEXT engine=reallive ev=text role=name id=name x=%d y=%d size=%d canvas=%dx%d hidden=1 text=%s", nameX, nameY, nameSize, Read<int>(sig->width), Read<int>(sig->height), nameText.c_str());
    }
    if (!win || cells.empty()) return;
    if (on() && !unsaid && told < cells.size()) {
      const DWORD rest = TypeRest + 2 * pace; // a line typed slowly is not said to be whole at every character
      if (now - tick >= (rest < SlowestRest ? rest : SlowestRest)) flushBody();
      else if (typed < cells.size()) { EngineBody::Say("reallive", "typing", message, cells, typed, place.width, place.height, place.size, rgb); typed = cells.size(); }
    }
    const bool up = visible();
    if (up) { seen = true; if (shut) { shut = false; dialog(true); } return; }
    if (!seen) return; // still opening
    if (closed()) { if (shut) { shut = false; dialog(true); } clear(); dropName(); forget(); seen = false; return; }
    if (on() && !shut) { shut = true; dialog(false); }
  }
};
}
#endif

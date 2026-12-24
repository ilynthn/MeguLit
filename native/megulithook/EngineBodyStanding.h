// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody: the page that stands on the screen, for an engine that draws a line once and keeps the picture (Majiro, BGI). From the
// first hide on, its observer goes on following the page whether or not the text is hidden just now; when the hide comes back (the learning
// mode, Alt+H, MeguLit started again) the line standing there is left out at once, and said again to whoever listens now:
//   - Patch: a part of a surface of the engine as it was without the text (`under`) and with it (`text`). `under` never holds the text of
//     another patch, so the patches of a page can be taken off and put back as often as the player wants;
//   - Records: what was said of the page (EngineBodyRows.h), one record after another.
// An engine that draws its text anew for every frame (Siglus) needs none of this.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>
namespace EngineBody {
struct Box { int x, y, w, h; };
inline bool Meet(const Box &a, const Box &b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }
inline bool Inside(const Box &a, int x, int y) { return x >= a.x && y >= a.y && x < a.x + a.w && y < a.y + a.h; }
struct Plane { unsigned char *bits; int pitch, w, h, unit; };      // unit: bytes a pixel; bits = nullptr: there is none
struct Surface { Plane plane[2]; };                                // the colours, and the alpha channel of an engine that keeps it apart
typedef bool (*LookFn)(std::uintptr_t page, Surface *to);          // the surface as it is now; false: it is gone
struct Patch {
  std::uintptr_t page; int w, h; Box at; std::string under[2], text[2];
  std::vector<Box> keep, also;                                     // parts that are the game's for good (the speaker) ; that were not left out this time
  bool left; long screen[4]; std::uintptr_t key;                   // left: the surface shows `under`; screen, key: the engine's own
};
inline bool Fits(const Plane &p, const Box &b) { return p.bits && p.unit > 0 && p.unit <= 4 && b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0 && b.x + b.w <= p.w && b.y + b.h <= p.h; }
inline Box Clip(const Plane &p, Box b) {
  if (b.x < 0) b.w += b.x, b.x = 0;
  if (b.y < 0) b.h += b.y, b.y = 0;
  if (b.x + b.w > p.w) b.w = p.w - b.x;
  if (b.y + b.h > p.h) b.h = p.h - b.y;
  return b;
}
// the pixels of `b` between the surface and `mine`, which holds `whole`
inline bool Move(const Plane &p, const Box &whole, const Box &b, char *mine, bool read) {
  __try {
    for (int y = b.y; y < b.y + b.h; y++) {
      unsigned char *line = p.bits + (std::ptrdiff_t)y * p.pitch + (std::ptrdiff_t)b.x * p.unit; char *own = mine + ((size_t)(y - whole.y) * whole.w + (b.x - whole.x)) * p.unit;
      if (read) std::memcpy(own, line, (size_t)b.w * p.unit); else std::memcpy(line, own, (size_t)b.w * p.unit);
    }
    return true;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
inline bool Read(const Surface &s, const Box &b, std::string (&to)[2]) {
  for (int i = 0; i < 2; i++) {
    to[i].clear(); if (!Fits(s.plane[i], b)) { if (!i) return false; continue; }
    to[i].resize((size_t)b.w * b.h * s.plane[i].unit); if (!Move(s.plane[i], b, b, &to[i][0], true)) { to[i].clear(); if (!i) return false; }
  }
  return true;
}
inline void Write(const Surface &s, const Box &b, std::string (&from)[2], const Box *part = nullptr) {
  for (int i = 0; i < 2; i++) {
    if (!Fits(s.plane[i], b) || from[i].size() != (size_t)b.w * b.h * s.plane[i].unit) continue;
    const Box p = part ? Box{max(b.x, part->x), max(b.y, part->y), min(b.x + b.w, part->x + part->w) - max(b.x, part->x), min(b.y + b.h, part->y + part->h) - max(b.y, part->y)} : b;
    if (p.w > 0 && p.h > 0) Move(s.plane[i], b, p, &from[i][0], false);
  }
}
// what `p` was drawn over, without the text of the patches the surface shows just now
inline void Clean(const std::vector<Patch> &all, Patch *p) {
  for (size_t n = all.size(); n-- > 0;) {
    const Patch &o = all[n]; if (o.page != p->page || !Meet(o.at, p->at)) continue;
    for (int i = 0; i < 2; i++) {
      const size_t ours = (size_t)p->at.w * p->at.h, theirs = (size_t)o.at.w * o.at.h, unit = ours ? p->under[i].size() / ours : 0;
      if (!unit || o.text[i].size() != theirs * unit || o.under[i].size() != theirs * unit) continue;
      for (int y = max(p->at.y, o.at.y); y < min(p->at.y + p->at.h, o.at.y + o.at.h); y++) for (int x = max(p->at.x, o.at.x); x < min(p->at.x + p->at.w, o.at.x + o.at.w); x++) {
        char *mine = &p->under[i][((size_t)(y - p->at.y) * p->at.w + (x - p->at.x)) * unit]; const size_t at = ((size_t)(y - o.at.y) * o.at.w + (x - o.at.x)) * unit;
        if (!std::memcmp(mine, &o.text[i][at], unit)) std::memcpy(mine, &o.under[i][at], unit);
      }
    }
  }
}
// the text of a patch pixel by pixel: how much of it there is and how much of that stands on the surface (or is off already); `take`: taken off
inline void Lift(const Plane &p, const Box &b, const char *under, const char *text, const Box *keep, size_t keeps, bool take, size_t *all, size_t *known) {
  __try {
    for (int y = 0; y < b.h; y++) for (int x = 0; x < b.w; x++) {
      const size_t at = ((size_t)y * b.w + x) * p.unit; if (!std::memcmp(under + at, text + at, p.unit)) continue;
      size_t k = 0; while (k < keeps && !Inside(keep[k], b.x + x, b.y + y)) k++; if (k < keeps) continue;
      unsigned char *now = p.bits + (std::ptrdiff_t)(b.y + y) * p.pitch + (std::ptrdiff_t)(b.x + x) * p.unit; const bool stands = !std::memcmp(now, text + at, p.unit);
      ++*all; if (stands || !std::memcmp(now, under + at, p.unit)) ++*known;
      if (take && stands) std::memcpy(now, under + at, p.unit);
    }
  } __except (EXCEPTION_EXECUTE_HANDLER) { *all += 1000000; }
}
/* Every patch off its surface. false, and nothing was touched: something else stands there now (a menu, another page), it is the game's */
inline bool TakeOff(std::vector<Patch> &all, LookFn look) {
  size_t ink = 0, known = 0; std::vector<Box> skip; // a pixel under a newer patch says nothing about the older one
  for (int take = 0; take < 2; take++) {
    for (size_t n = all.size(); n-- > 0;) {
      Patch &p = all[n]; Surface s{}; if (!look(p.page, &s) || s.plane[0].w != p.w || s.plane[0].h != p.h) return false;
      skip = p.keep; if (!take) for (size_t k = n + 1; k < all.size(); k++) if (all[k].page == p.page && Meet(all[k].at, p.at)) skip.push_back(all[k].at);
      for (int i = 0; i < 2; i++) if (Fits(s.plane[i], p.at) && p.text[i].size() == p.under[i].size() && p.text[i].size() == (size_t)p.at.w * p.at.h * s.plane[i].unit)
        Lift(s.plane[i], p.at, p.under[i].data(), p.text[i].data(), skip.data(), skip.size(), take != 0, &ink, &known);
      if (take) p.left = true, p.also.clear();
    }
    if (!take && (!ink || known * 4 < ink * 3)) return false;
  }
  return true;
}
// and back on again, in the order they were made
inline bool PutOn(Patch &p, LookFn look) {
  Surface s{}; if (!p.left || !look(p.page, &s) || s.plane[0].w != p.w || s.plane[0].h != p.h) return false;
  Write(s, p.at, p.text); p.left = false; return true;
}
struct Records {
  struct Row { unsigned message; bool reading; std::string rest; };
  const char *engine; std::vector<Row> rows;
  void out(const char *kind, const Row &r) const { Msg::Log("ToMe_DRAWRUN engine=%s %s=%u %s", engine, r.reading ? "ruby" : kind, r.message, r.rest.c_str()); }
  // kind: body, shown, or nullptr while nobody is told (the game draws the line, nothing is asked for)
  void say(const char *kind, unsigned message, bool reading, std::string rest) { rows.push_back({message, reading, std::move(rest)}); if (kind) out(kind, rows.back()); if (rows.size() > 1200) rows.erase(rows.begin(), rows.begin() + 200); }
  void again() const { for (const Row &r : rows) out("body", r); }
};
}

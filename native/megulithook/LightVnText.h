// SPDX-License-Identifier: GPL-3.0-or-later
// Light.vn (docs/engine-lightvn-embed.md): which of the engine's text boxes is the dialogue, and where its characters stand. Rules only,
// without the engine (selftest/lightvntext.cpp).
//   - every text box is drawn anew each frame, character by character; only the scenario's own boxes are typed out. The one that has
//     held the longest text is the dialogue: a name plate is typed too, and stays short. A new scene brings new boxes, some at the
//     address of an old one: what a box held before it was away counts no more. The box whose text begins where the dialogue's did, in
//     letters of its size, is the dialogue again, however short its first line;
//   - that place is kept from one start of the game to the next (LightVnBody.h Recall): until this run has a dialogue, any box that begins
//     there is it, also one that shows its text at once. A box that comes in the dialogue's place is known at its first letter, before
//     anything of it is on the screen;
//   - a loaded save brings new boxes at once, no moment without the old ones: another text may stand at the dialogue's address now, a
//     chapter's title or nothing. Text shown at once at that address and another place is not the dialogue, if a box begins where that did;
//   - the settings type a sample of a sentence again and again, in letters of their own size (2026-12-25, opened from the title: the sample was
//     read as the first line). Once the dialogue has said two things, letters of another size are the dialogue only when they say two things too;
//   - a page of its own (the notice before the title, a chapter's opening words) is no dialogue: it is shown at once, anywhere, in letters
//     of any size. A sentence that is the only text on the screen is one (Card);
//   - a box of small letters over the rows of the dialogue is a reading of it; every other box stays the game's.
#pragma once
#include <algorithm>
#include <cmath>
#include <map>
#include <string>
#include <vector>
#include "BodyPage.h"
namespace LightVnText {
struct Ink { wchar_t ch; double left, top, right, bottom, em; unsigned rgb; unsigned edge = EngineBody::NoColor; }; // the letter's picture on the canvas, the font's size there
enum Kind { Unknown, Dialogue, Reading, Other };
enum : size_t { Long = 8 };               // so many characters are a sentence, not a name
enum : unsigned long { Away = 500 };      // ms without being drawn (every box on the screen is, each frame) after which a box is another one, or none
enum : unsigned long { Gone = 200 };      // ms after which the dialogue is not on the screen: the next box that types a sentence is
enum : unsigned long { Alone = 2000 };    // ms after which the only box that types is the dialogue, however short its text
inline bool Whole(wchar_t c) { return (c >= 0x3041 && c < 0x3100 && c != 0x30fb) || (c >= 0x3400 && c < 0xa000) || c == 0x3005; } // fills its cell
// a letter's colour: 0 to 255 in the builds seen (its own default is 255, 255, 255), 0 to 1 also read
inline unsigned Color(const float *c) {
  for (int i = 0; i < 3; i++) if (!(c[i] >= 0 && c[i] <= 255.5f)) return EngineBody::NoColor;
  const float k = c[0] <= 1.001f && c[1] <= 1.001f && c[2] <= 1.001f ? 255.f : 1.f;
  return (unsigned)(c[0] * k + .5f) << 16 | (unsigned)(c[1] * k + .5f) << 8 | (unsigned)(c[2] * k + .5f);
}
// the outline round it: a colour, and how wide it is
inline unsigned Edge(const float *c, float wide, int size) { return wide >= 1 && wide * 2 <= size ? Color(c) : EngineBody::NoColor; }
inline double Middle(double a, double b) { return (a + b) / 2; }
inline double Median(std::vector<double> v) { if (v.empty()) return 0; std::sort(v.begin(), v.end()); return v[v.size() / 2]; }
inline size_t Head(const std::vector<Ink> &ink) { size_t h = 0; if (ink.size() >= Long) for (size_t i = 0; i < Long; i++) h = h * 31 + ink[i].ch; return h; }
struct Boxes {
  struct Box { size_t most = 0; unsigned long typed = 0, drawn = 0; bool back = false; };
  std::map<const void *, Box> all; const void *dialogue = nullptr;
  Ink rows{}; // the first letter of the dialogue, where it was last
  Ink left{}; // where it was before its box showed a text at once at another place
  size_t said = 0; bool sure = false; // how the dialogue's last text begins; it has shown two of them
  Ink odd{}; size_t oddSaid = 0; bool turned = false; // the same of a sentence in letters of another size, where it begins
  bool foreign(const Ink *i) const { return sure && i && rows.em > 0 && std::abs(i->em - rows.em) * 8 > rows.em; }
  void says(const void *box, const Ink &first, size_t head) {
    if (box == dialogue) { if (said && said != head) sure = true; said = head; return; }
    if (!foreign(&first)) return;
    if (!begins(first, odd)) { odd = first; oddSaid = head; turned = false; } else if (oddSaid != head) turned = true;
  }
  const void *rival = nullptr; // a box that begins at `rows`, since the dialogue was drawn last
  bool begins(const Ink &i) const { return begins(i, rows); }
  static bool begins(const Ink &i, const Ink &rows) { // there too: a bracket's ink stands half a cell to the right of a letter's, a plate over a row away
    return rows.em > 0 && std::abs(i.em - rows.em) * 8 <= rows.em && std::abs(i.left - rows.left) < rows.em && std::abs(Middle(i.top, i.bottom) - Middle(rows.top, rows.bottom)) * 4 < rows.em * 3;
  }
  // a box begins to be drawn, `count` characters: is it the dialogue in a new box? Asked before its first letter is on the screen
  bool takes(const void *box, const Ink &first, size_t count, bool typing, unsigned long now) {
    if (box == dialogue) return false;
    const bool moved = left.em > 0 && begins(first, left); if (!moved && !begins(first)) return false;
    const auto held = all.find(dialogue); const bool away = dialogue && (held == all.end() || now - held->second.drawn >= Gone);
    if (dialogue && !moved && !(away && (typing || count >= Long))) { rival = box; return false; }
    left = Ink{}; dialogue = box; Box &b = all[box]; b = Box(); b.typed = b.drawn = now; return true;
  }
  // a save was loaded: its line shows whole in a new box, and it is the dialogue however short it is (Kept::line)
  void stand(const void *box, unsigned long now) { dialogue = box; Box &b = all[box]; b = Box(); b.typed = b.drawn = now; }
  // a box was drawn: n characters, still being typed or whole; the first of them
  // head: how the text begins (Head), 0 while it is shorter than a sentence
  void drawn(const void *box, size_t n, bool typing, unsigned long now, const Ink *first = nullptr, size_t head = 0) {
    if (first && head && (box == dialogue || typing)) says(box, *first, head);
    const bool held = box == dialogue; const void *other = held ? rival : nullptr; if (held) rival = nullptr;
    follow(box, n, typing, now, first);
    if (!first || box != dialogue) return;
    if (typing) left = Ink{};
    else if (held && rows.em > 0 && !begins(*first)) { if (other) { stand(other, now); return; } left = rows; }
    const Box &d = all[box]; if (!d.back || d.most >= Long || begins(*first)) rows = *first; // or a plate at the old dialogue's address
  }
  // this box is the dialogue, however its text came (QlieBody.h: a loaded message)
  void take(const void *box, size_t n, unsigned long now) { if (all.size() > 256) all.clear(); all[box] = {n, now, now, false}; dialogue = box; }
  void follow(const void *box, size_t n, bool typing, unsigned long now, const Ink *first) {
    auto known = all.find(box); if (known == all.end()) { if (!typing || !n) return; if (all.size() > 256) all.clear(); known = all.emplace(box, Box()).first; known->second.typed = now; }
    Box &b = known->second; if (b.drawn && now - b.drawn >= Away) { b.most = 0; b.back = true; }
    b.drawn = now; b.most = (std::max)(b.most, n);
    if (box == dialogue) return;
    if (foreign(first) && !(turned && begins(*first, odd))) return;
    if (!dialogue) { size_t others = 0; for (const auto &o : all) if (o.first != box) others++; if (b.most >= Long || (!others && now - b.typed >= Alone)) dialogue = box; return; }
    if (!typing) return;
    auto held = all.find(dialogue); if (held == all.end()) { dialogue = box; return; }
    const Box &d = held->second; const bool away = now - d.drawn >= Gone;
    if (first && (away || (d.back && d.most < Long)) && begins(*first)) { dialogue = box; return; }
    if (away ? b.most >= Long : b.most * 2 > d.most * 3 && (!d.back || b.most >= Long)) dialogue = box;
  }
};
inline std::vector<std::vector<Ink>> Rows(const std::vector<Ink> &ink);
// The one text on the screen: shown whole, a sentence, nothing else written beside it and no dialogue. Whether it stands alone is known when
// the frame is over, so it is left out from the next one on. Another text comes up (a menu over it): the game has it back until it was away.
struct Card {
  const void *box = nullptr, *refused = nullptr, *only = nullptr; size_t others = 0; bool stood = false;
  static bool sentence(const std::vector<Ink> &ink) {
    if (ink.size() < Long) return false;
    size_t kana = 0; bool ends = false; for (const Ink &i : ink) { if (i.ch >= 0x3041 && i.ch < 0x30a0) kana++; if (i.ch == 0x3002) ends = true; }
    return kana >= 2 && (ends || (Rows(ink).size() > 1 && ink.back().ch != 0xff1f && ink.back().ch != '?')); // a question has its answers beside it, as pictures
  }
  // a box was drawn; free: it was not typed and is not the dialogue
  void drawn(const void *b, const std::vector<Ink> &ink, bool free) {
    if (ink.empty()) return;
    if (b == refused) stood = true;
    if (free && !only && sentence(ink)) only = b; else if (b != only) others++;
  }
  // a frame is over
  void frame() {
    if (!stood) refused = nullptr;
    const void *next = others ? nullptr : only;
    if (box && others && only == box) refused = box;
    box = next == refused ? nullptr : next; only = nullptr; others = 0; stood = false;
  }
};
// The options of a choice: with the dialogue off the screen, the boxes that are up and were never typed. A page of settings, saves or the
// backlog has more of them, and what stood beside the dialogue for longer than its last line (a date, a button) is no option; one that came
// up with the last line is. A text that begins where the dialogue does is no option either, unless others are lined up with it or stand under it:
// it is the line of a loaded save. The options stay the game's; their words and places go to the reader once they stand still.
struct Kept {
  struct Option { std::string text; long x, y, w, h; const void *box; Ink first; bool typed; bool operator==(const Option &o) const { return text == o.text && x == o.x && y == o.y && w == o.w && h == o.h; } };
  enum : unsigned long { Still = 300 }; enum : size_t { Most = 8 };
  std::vector<Option> now, last, said; std::vector<std::pair<Option, long>> beside; unsigned long since = 0;
  const void *line = nullptr; // the box of a line that is up already, of the frame that is over
  void box(const std::vector<Ink> &ink, const std::string &text, const void *of = nullptr, bool typed = false) { // typed: its box typed a text once, so it is no option; it may be the line
    if (ink.empty()) return; double l = ink[0].left, t = ink[0].top, r = ink[0].right, b = ink[0].bottom;
    for (const Ink &i : ink) { l = (std::min)(l, i.left); t = (std::min)(t, i.top); r = (std::max)(r, i.right); b = (std::max)(b, i.bottom); }
    now.push_back({text, (long)l, (long)t, (long)(r - l + .5), (long)(b - t + .5), of, ink[0], typed});
  }
  void find(const Boxes &boxes) {
    line = nullptr;
    for (const Option &o : now) {
      if (!boxes.begins(o.first)) continue;
      bool lone = true;
      for (const Option &p : now) if (&p != &o && !p.typed && std::abs(p.first.em - o.first.em) * 8 <= o.first.em && // a plate stands above it, moved to the side
        (std::abs(p.first.left - o.first.left) * 2 < o.first.em || Middle(p.first.top, p.first.bottom) > Middle(o.first.top, o.first.bottom) - o.first.em * .75)) lone = false;
      if (lone) line = o.box;
    }
  }
  // a frame is over, `line` counts the dialogue's lines; true: `said` is another list than before
  bool frame(bool dialogue, unsigned long at, long line, const Boxes *boxes = nullptr) {
    auto stood = [&](const Option &o) { return std::find_if(beside.begin(), beside.end(), [&](const std::pair<Option, long> &b) { return b.first == o; }); };
    if (dialogue) { std::vector<std::pair<Option, long>> up; for (const Option &o : now) if (!o.typed) { const auto b = stood(o); up.push_back({o, b == beside.end() ? line : b->second}); } beside = up; now.clear(); }
    now.erase(std::remove_if(now.begin(), now.end(), [&](const Option &o) { const auto b = stood(o); return b != beside.end() && b->second != line; }), now.end());
    if (boxes) { find(*boxes); if (this->line) now.clear(); }
    now.erase(std::remove_if(now.begin(), now.end(), [](const Option &o) { return o.typed; }), now.end());
    if (now.size() > Most) now.clear();
    if (!(now == last)) { last = now; since = at; }
    now.clear();
    if (last == said || (!last.empty() && at - since < Still)) return false;
    said = last; return true;
  }
};
// a row ends where the next character stands to the left of the one before it
inline std::vector<std::vector<Ink>> Rows(const std::vector<Ink> &ink) {
  std::vector<std::vector<Ink>> rows;
  for (const Ink &i : ink) { if (rows.empty() || i.right < rows.back().back().left) rows.emplace_back(); rows.back().push_back(i); }
  return rows;
}
inline std::string Utf8(wchar_t c) {
  if (c < 0x80) return std::string(1, (char)c);
  if (c < 0x800) return {(char)(0xc0 | c >> 6), (char)(0x80 | (c & 63))};
  return {(char)(0xe0 | c >> 12), (char)(0x80 | (c >> 6 & 63)), (char)(0x80 | (c & 63))};
}
// The engine hands over the picture of each letter, cut to its ink. The cells are worked out from the letters that fill theirs
inline void Place(const std::vector<Ink> &ink, std::vector<BodyPage::Glyph> *out) {
  for (const std::vector<Ink> &row : Rows(ink)) {
    std::vector<double> steps, middles, sizes;
    for (size_t k = 0; k < row.size(); k++) {
      sizes.push_back(row[k].em); if (!Whole(row[k].ch)) continue;
      middles.push_back(Middle(row[k].top, row[k].bottom));
      if (k + 1 < row.size() && Whole(row[k + 1].ch)) steps.push_back(Middle(row[k + 1].left, row[k + 1].right) - Middle(row[k].left, row[k].right));
    }
    const double em = Median(sizes); double step = Median(steps); if (step < em * .8 || step > em * 2) step = em;
    double middle = Median(middles); if (middles.empty()) middle = row[0].bottom - em * .5;
    double next = 0;
    for (size_t k = 0; k < row.size(); k++) {
      const Ink &i = row[k]; const bool narrow = i.ch < 0x80 || (i.ch >= 0xff61 && i.ch < 0xffa0); const double wide = narrow ? (std::max)(i.right - i.left, step / 2) : step;
      // a mark (a comma, a bracket) stands at one side of its cell: the cell follows the one before, or ends where the next begins
      double x = Middle(i.left, i.right) - wide / 2;
      if (!Whole(i.ch) && !narrow) { if (k) x = next; else if (row.size() > 1 && Whole(row[1].ch)) x = Middle(row[1].left, row[1].right) - step * 1.5; }
      next = x + wide;
      out->push_back({{(long)(x + .5), (long)(middle - em / 2 + .5), (long)(wide + .5), Utf8(i.ch)}, (long)(em + .5), i.rgb, i.edge});
    }
  }
}
// a box of small letters: over which characters of the page it stands. n = 0: it is no reading of this page
inline BodyPage::Reading Over(const std::vector<Ink> &tiny, const std::vector<BodyPage::Glyph> &page) {
  BodyPage::Reading r{0, 0, ""}; if (tiny.empty() || page.empty()) return r;
  const double left = tiny.front().left, right = tiny.back().right, bottom = tiny.front().bottom, em = tiny.front().em;
  if (em * 10 > page[0].size * 7) return r;
  for (size_t k = 0; k < page.size(); k++) {
    const BodyPage::Glyph &g = page[k]; const double x = g.at.x + g.at.w / 2.;
    if (bottom > g.at.y + g.size * .5 || bottom < g.at.y - g.size * .8 || x < left - em / 2 || x > right + em / 2) continue;
    if (r.n && k != r.at + r.n) break;
    if (!r.n) r.at = k; r.n++;
  }
  if (r.n) for (const Ink &i : tiny) r.text += Utf8(i.ch);
  return r;
}
}

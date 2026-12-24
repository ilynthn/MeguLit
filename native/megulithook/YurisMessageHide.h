// SPDX-License-Identifier: GPL-3.0-or-later
// YU-RIS hide at the text rasterizer (docs/engine-yuris-embed.md): which runs of text belong to the message the host asked to
// hide. The engine rasterizes one run (one line of a text window) per call of its glyph loop; the script has cut the message
// into those runs itself: the speaker's name, each line of the body, and the readings of ruby markup. A run belongs to the
// message when it is one of them, so the dialogue box and the name plate are drawn blank while the message itself, which the
// backlog and the save file read, stays as the script wrote it. Pure functions, no Windows calls (selftest/yurismessage.cpp).
#pragma once
#include <cstddef>
#include <cstring>
#include <string>
#include <string_view>
#include <vector>
namespace YurisMessageHide {
inline size_t Step(unsigned char c, bool utf8) {
  if (utf8) return c >= 0xf0 ? 4 : c >= 0xe0 ? 3 : c >= 0xc0 ? 2 : 1;
  return (c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc) ? 2 : 1;
}
inline bool ScriptControl(unsigned char c, unsigned char d) {
  return (c == 0xEF && d >= 0xF0 && d <= 0xF5) || (c == 0x81 && d == 0x98);
}
struct Marks { const char *open1, *close1, *open2, *close2, *mid; size_t n; };
inline Marks MarksOf(bool utf8) {
  // ≪ ≫ ＜ ＞ ／
  if (utf8) return {"\xE2\x89\xAA", "\xE2\x89\xAB", "\xEF\xBC\x9C", "\xEF\xBC\x9E", "\xEF\xBC\x8F", 3};
  return {"\x81\xE1", "\x81\xE2", "\x81\x83", "\x81\x84", "\x81\x5E", 2};
}
// the next occurrence of a mark at or after `at`, on a character boundary; npos = none before the end or a line break
inline size_t FindMark(const std::string &s, size_t at, const char *mark, size_t n, bool utf8) {
  while (at < s.size()) {
    unsigned char c = s[at];
    if (c == '\r' || c == '\n') return std::string::npos;
    if (at + n <= s.size() && !std::memcmp(s.data() + at, mark, n)) return at;
    at += Step(c, utf8);
  }
  return std::string::npos;
}
// What the script draws of a raw message: ruby markup ≪base／reading≫ / ＜base／reading＞ reduced to its base (the reading goes to
// `readings`), the engine's control codes (\xEF\xF0..\xF5, \x81\x98) and line breaks dropped.
inline std::string Shown(const std::string &raw, bool utf8, std::vector<std::string> *readings) {
  const Marks m = MarksOf(utf8); std::string out; out.reserve(raw.size());
  for (size_t at = 0; at < raw.size();) {
    unsigned char c = raw[at], d = at + 1 < raw.size() ? (unsigned char)raw[at + 1] : 0;
    size_t step = Step(c, utf8); if (at + step > raw.size()) step = raw.size() - at;
    if (c < 0x20) { at += step; continue; }
    if (!utf8 && ScriptControl(c, d)) { at += 2; continue; }
    const char *close = nullptr;
    if (at + m.n <= raw.size() && !std::memcmp(raw.data() + at, m.open1, m.n)) close = m.close1;
    else if (at + m.n <= raw.size() && !std::memcmp(raw.data() + at, m.open2, m.n)) close = m.close2;
    if (close) {
      size_t mid = FindMark(raw, at + m.n, m.mid, m.n, utf8), end = mid == std::string::npos ? mid : FindMark(raw, mid + m.n, close, m.n, utf8);
      if (end != std::string::npos) {
        out.append(raw, at + m.n, mid - at - m.n);
        if (readings && end > mid + m.n) readings->push_back(raw.substr(mid + m.n, end - mid - m.n));
        at = end + m.n; continue;
      }
    }
    out.append(raw, at, step); at += step;
  }
  return out;
}
// `run` at a character boundary of `text`; npos = not there
inline size_t Find(std::string_view text, std::string_view run, bool utf8) {
  if (run.empty() || run.size() > text.size()) return std::string::npos;
  for (size_t at = 0; at + run.size() <= text.size(); at += Step((unsigned char)text[at], utf8))
    if (!std::memcmp(text.data() + at, run.data(), run.size())) return at;
  return std::string::npos;
}
// A run the engine is about to rasterize is part of the message: a piece of what the script draws of it (the name at its start,
// a line of the body) or a piece of one of its ruby readings. A build may hand its glyph loop the whole reading as one run or one
// character at a time, each from its own buffer, right after the base it stands over (YU-RIS 0.495 does), so a reading is matched
// by its pieces as the body is. One half-width character alone is not taken (a cursor, a page number).
inline bool Belongs(const std::string &run, const std::string &shown, const std::vector<std::string> &readings, bool utf8) {
  if (run.size() < 2) return false;
  if (Find(shown, run, utf8) != std::string::npos) return true;
  for (const auto &r : readings) if (Find(r, run, utf8) != std::string::npos) return true;
  return false;
}
// Blanking preserves whitespace. In UTF-8 the host can also return Unicode layout spaces.
inline size_t SpaceBytes(unsigned char c, unsigned char d, unsigned char e, bool utf8) {
  if (c == ' ' || (c >= '\t' && c <= '\r')) return 1;
  if (!utf8) return c == 0x81 && d == 0x40 ? 2 : 0;
  if (c == 0xC2 && (d == 0x85 || d == 0xA0)) return 2;
  if ((c == 0xE1 && d == 0x9A && e == 0x80) || (c == 0xE3 && d == 0x80 && e == 0x80) ||
      (c == 0xE2 && d == 0x80 && ((e >= 0x80 && e <= 0x8A) || e == 0xA8 || e == 0xA9 || e == 0xAF)) ||
      (c == 0xE2 && d == 0x81 && e == 0x9F)) return 3;
  return 0;
}
// Nonprinting controls and private-use characters can come back unchanged from the host's hide policy.
// Match each in the original in order, on a character boundary. NUL terminates a WORD string.
inline bool OnlyBlank(const char *t, size_t n, bool utf8, bool *marks, std::string_view original) {
  bool dots = false;
  for (size_t i = 0; i < n;) {
    unsigned char c = t[i], d = i + 1 < n ? (unsigned char)t[i + 1] : 0, e = i + 2 < n ? (unsigned char)t[i + 2] : 0;
    size_t space = SpaceBytes(c, d, e, utf8);
    if (space) i += space;
    else if (!utf8 && c == 0xA5) { dots = true; i++; }
    else if (!utf8 && c == 0x81 && d == 0x45) { dots = true; i += 2; }
    else if (utf8 && ((c == 0xE3 && d == 0x83 && e == 0xBB) || (c == 0xEF && d == 0xBD && e == 0xA5))) { dots = true; i += 3; }
    else {
      bool privateUse = utf8 ? c >= 0xEE && c <= 0xEF && d >= 0x80 && d <= (c == 0xEE ? 0xBF : 0xA3) && e >= 0x80 && e <= 0xBF
                             : c >= 0xF0 && c <= 0xF9 && d >= 0x40 && d <= 0xFC && d != 0x7F;
      bool control = (c > 0 && c < 0x20) || c == 0x7F ||
                     (utf8 ? c == 0xC2 && d >= 0x80 && d <= 0x9F : ScriptControl(c, d));
      if (!control && !privateUse) return false;
      size_t width = Step(c, utf8);
      size_t at = Find(original, std::string_view(t + i, width), utf8);
      if (at == std::string_view::npos) return false;
      original.remove_prefix(at + width);
      i += width;
    }
  }
  if (marks) *marks = dots;
  return n > 0;
}
// What the rasterizer gets instead of a character of a hidden run: a blank (or the mark) of the same byte width
inline const unsigned char *Instead(const unsigned char *ch, bool utf8, bool marks) {
  static const unsigned char blank1[] = {' ', 0}, blank2[] = {0x81, 0x40, 0}, blank3[] = {0xE3, 0x80, 0x80, 0};
  static const unsigned char mark1[] = {0xA5, 0}, mark2[] = {0x81, 0x45, 0}, mark3[] = {0xE3, 0x83, 0xBB, 0};
  size_t step = Step(ch[0], utf8);
  if (ch[0] <= ' ') return nullptr;
  if (utf8) return step == 3 ? (marks ? mark3 : blank3) : step == 1 ? blank1 : nullptr; // other widths keep their glyph: no blank of that width
  if (step == 2 && ch[0] == 0x81 && ch[1] == 0x40) return nullptr;
  return step == 2 ? (marks ? mark2 : blank2) : (marks ? mark1 : blank1);
}
// The glyph loop hands over its characters one by one; a character that does not follow the last one starts a new run, whose
// string starts at that character.
struct Runs {
  const unsigned char *next = nullptr; bool blank = false;
  // `whole` = the run's string when `ch` starts a run (the caller reads it only then)
  template <class Read> bool Hidden(const unsigned char *ch, bool utf8, const std::string &shown, const std::vector<std::string> &readings, Read whole) {
    if (ch != next) blank = Belongs(whole(ch), shown, readings, utf8);
    next = ch + Step(ch[0], utf8);
    return blank;
  }
  void Reset() { next = nullptr; blank = false; }
};
}

// SPDX-License-Identifier: GPL-3.0-or-later
// A game nobody knows the engine of that rasterises its text one character at a time (GdiGlyphBody.h): where does it put each one?
// GetGlyphOutline is told the character and the font, not the place. The place is in the caller's hands at that moment, in its frame or in
// an object the frame points to, and it can be told from everything else there by what it does: one number grows by a character's width
// with each character and goes back where a row ends, another stands still along a row and grows by a row's height there (Solve).
// Those are places on a surface of the game's own; where that surface stands in the window is read once off the window's picture, by
// looking for the very pictures of the characters the game was handed (Locate). Nothing is guessed: no such numbers, or no such picture,
// and the game is left alone. No Windows call and no clock in here (selftest/gdiglyphbody.cpp).
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
namespace GlyphPen {
enum : int { StackWords = 256, Bases = 48, BaseWords = 128, Most = 64, Enough = 20 };
struct Shot {                          // one character handed to the game
  wchar_t ch; int inc, ox, oy, bw, bh; // the step, the picture's origin and size, in the units it was rasterised at
  int levels, stride;                  // 0: one bit a pixel; else the darkest value of a byte
  std::vector<unsigned char> bits; unsigned long at;
  std::vector<unsigned> words;         // StackWords of the caller's stack, then BaseWords of each object it points to
};
struct Slot { int word = -1; bool real = false; };
inline bool Read(const std::vector<unsigned> &w, Slot s, double *v) {
  if (s.word < 0 || (size_t)s.word >= w.size()) return false;
  if (!s.real) { *v = (int)w[s.word]; return std::abs((int)w[s.word]) <= 8192; }
  float f; std::memcpy(&f, &w[s.word], 4); *v = f; return f == f && std::fabs(f) <= 8192 && (f == 0 || std::fabs(f) >= 0.01f);
}
struct Point { double x, y; };
struct Pen { Slot x, y; int scale = 1; std::vector<Point> at; };
struct Picture { int w = 0, h = 0; std::vector<unsigned> px; unsigned get(int x, int y) const { return px[(size_t)y * w + x]; } };
// the next character begins a page: it stands above the last one, or before it on the same row
inline bool Turns(const Point &a, const Point &b, double em) { return b.y < a.y - em / 2 || (std::fabs(b.y - a.y) < em / 2 && b.x < a.x - em / 3); }
inline bool Wide(wchar_t c) { return (c >= 0x3041 && c <= 0x30ff) || (c >= 0x4e00 && c <= 0x9fff); }

// The pen of the character before stands there as well, and is as good a pen on one row: it goes back one character late. The wait before a page
// is over with the page's first character, so where the long wait is one character earlier the number is not this character's
inline bool Late(const std::vector<Shot> &shots, const std::vector<char> &back) {
  int late = 0, right = 0;
  for (size_t i = 2; i < shots.size(); i++) if (back[i]) { const long a = (long)(shots[i].at - shots[i - 1].at), b = (long)(shots[i - 1].at - shots[i - 2].at); if (b > a + 100) late++; else if (a > b + 100) right++; }
  return late > right;
}

// the numbers that behave like a pen, as many as there are (copies of it, a shadow's); the ones that only differ by a constant are one.
// flat: the same without the number for the row, which pages of one row each do not tell (its place in the window does: Locate)
inline std::vector<Pen> Solve(const std::vector<Shot> &shots, std::vector<Pen> *flat = nullptr) {
  std::vector<Pen> out; const size_t n = shots.size(); if (n < Enough) return out;
  size_t words = shots[0].words.size(); for (const Shot &s : shots) if (s.words.size() < words) words = s.words.size();
  struct Row { Slot slot; std::vector<double> v; double step; std::vector<char> back; }; std::vector<Row> xs;
  std::vector<double> v(n), up;
  auto take = [&](Slot s) { for (size_t i = 0; i < n; i++) if (!Read(shots[i].words, s, &v[i])) return false; return true; };
  auto same = [&](const std::vector<double> &a, const std::vector<double> &b) { for (size_t i = 1; i < n; i++) if (std::fabs(a[i] - a[0] - b[i] + b[0]) > 0.01) return false; return true; };
  for (int real = 0; real < 2; real++) for (int w = 0; w < (int)words; w++) {
    const Slot s{w, real != 0}; if (!take(s)) continue;
    up.clear(); size_t backs = 0; for (size_t i = 1; i < n; i++) if (v[i] > v[i - 1]) up.push_back(v[i] - v[i - 1]); else if (v[i] < v[i - 1]) backs++;
    if (!backs || up.size() < n * 6 / 10) continue;
    std::vector<double> sorted = up; std::nth_element(sorted.begin(), sorted.begin() + sorted.size() / 2, sorted.end());
    const double step = sorted[sorted.size() / 2]; if (step < 8 || step > 120) continue;
    size_t even = 0; bool odd = false; for (double u : up) { if (std::fabs(u - step) <= step * 0.15 + 1) even++; if (u > step * 2.2) odd = true; }
    if (odd || even * 10 < up.size() * 7) continue;
    Row r{s, v, step, std::vector<char>(n)}; bool holds = true;
    for (size_t i = 1; i < n && holds; i++) { r.back[i] = v[i] < v[i - 1]; if (v[i] == v[i - 1]) holds = shots[i].ch == shots[i - 1].ch; } // drawn twice at one place
    if (!holds || Late(shots, r.back)) continue;
    bool had = false; for (const Row &x : xs) had |= same(x.v, v); if (!had && xs.size() < 6) xs.push_back(r);
  }
  for (const Row &x : xs) {
    // how much larger than on the screen it was rasterised (smoothed by the game itself)
    std::vector<int> inc; for (const Shot &s : shots) if (Wide(s.ch) && s.inc > 0) inc.push_back(s.inc); if (inc.empty()) continue;
    std::nth_element(inc.begin(), inc.begin() + inc.size() / 2, inc.end()); int scale = 0;
    for (int k = 1; k <= 16; k *= 2) { const double r = (double)inc[inc.size() / 2] / k / x.step; if (r > 0.72 && r < 1.4) scale = k; }
    if (!scale) continue;
    if (flat) { Pen p; p.x = x.slot; p.scale = scale; for (size_t i = 0; i < n; i++) p.at.push_back({x.v[i], 0}); flat->push_back(p); }
    std::vector<std::vector<double>> ys;
    for (int real = 0; real < 2; real++) for (int w = 0; w < (int)words; w++) {
      const Slot s{w, real != 0}; if (!take(s)) continue;
      int rows = 0; bool holds = true;
      for (size_t i = 1; i < n && holds; i++) {
        const double d = v[i] - v[i - 1]; if (d == 0) continue;
        if (!x.back[i]) holds = false; else if (d > 0) { holds = d >= x.step * 0.8 && d <= x.step * 3.5; rows++; }
      }
      if (!holds || !rows) continue;
      bool had = false; for (const auto &y : ys) had |= same(y, v); if (had || ys.size() >= 6) continue;
      ys.push_back(v); Pen p; p.x = x.slot; p.y = s; p.scale = scale; for (size_t i = 0; i < n; i++) p.at.push_back({x.v[i], v[i]}); out.push_back(p);
    }
  }
  return out;
}

// the character's picture at the size it has on the screen: how much of each pixel is ink, 0..1
struct Ink { int x, y, w, h; std::vector<float> on; };
inline Ink Reduce(const Shot &s, int scale) {
  auto down = [&](int v) { return v >= 0 ? v / scale : -((-v + scale - 1) / scale); };
  Ink k{down(s.ox), -down(s.oy), (s.bw + scale - 1) / scale, (s.bh + scale - 1) / scale, {}}; if (k.w <= 0 || k.h <= 0 || k.w > 200 || k.h > 200) { k.w = k.h = 0; return k; }
  k.on.assign((size_t)k.w * k.h, 0.f); const float part = 1.f / (scale * scale);
  for (int y = 0; y < s.bh; y++) for (int x = 0; x < s.bw; x++) {
    const size_t at = (size_t)y * s.stride + (s.levels ? x : x / 8); if (at >= s.bits.size()) continue;
    const float v = s.levels ? (float)s.bits[at] / s.levels : (s.bits[at] >> (7 - x % 8)) & 1 ? 1.f : 0.f;
    k.on[(size_t)(y / scale) * k.w + x / scale] += v * part;
  }
  return k;
}
inline int Light(unsigned c) { return ((c >> 16 & 255) * 3 + (c >> 8 & 255) * 6 + (c & 255)) / 10; }
inline int Apart(unsigned a, unsigned b) { return (std::max)((std::max)(std::abs((int)(a >> 16 & 255) - (int)(b >> 16 & 255)), std::abs((int)(a >> 8 & 255) - (int)(b >> 8 & 255))), std::abs((int)(a & 255) - (int)(b & 255))); }
// how well the picture at x, y agrees with the character's: 1 the same, 0 nothing to do with it, -1 dark on light
inline double Agrees(const Picture &p, const Ink &k, int x, int y) {
  if (!k.w || x < 0 || y < 0 || x + k.w > p.w || y + k.h > p.h) return 0;
  double a = 0, b = 0, aa = 0, bb = 0, ab = 0; const double n = (double)k.w * k.h;
  for (int j = 0; j < k.h; j++) for (int i = 0; i < k.w; i++) { const double u = k.on[(size_t)j * k.w + i], v = Light(p.get(x + i, y + j)); a += u; b += v; aa += u * u; bb += v * v; ab += u * v; }
  const double d = (aa - a * a / n) * (bb - b * b / n); return d <= 1e-6 ? 0 : (ab - a * b / n) / std::sqrt(d);
}
struct Place { bool found = false; int dx = 0, dy = 0; unsigned rgb = 0; double score = 0; };
// the characters from..to of a pen's text, somewhere in the picture, all moved by the same dx, dy
inline Place Locate(const Picture &p, const std::vector<Shot> &shots, const Pen &pen, size_t from) {
  Place best; struct Dot { int x, y; bool ink; }; std::vector<Dot> dots; std::vector<Ink> inks; std::vector<Point> at;
  for (size_t i = from; i < shots.size(); i++) {
    if (shots[i].bits.empty()) continue;
    inks.push_back(Reduce(shots[i], pen.scale)); at.push_back({std::floor(pen.at[i].x), std::floor(pen.at[i].y)});
  }
  int left = 1 << 20, top = 1 << 20, right = -(1 << 20), low = -(1 << 20);
  for (size_t i = 0; i < inks.size(); i++) {
    const Ink &k = inks[i]; if (!k.w) continue; const int x = (int)at[i].x + k.x, y = (int)at[i].y + k.y;
    left = (std::min)(left, x); top = (std::min)(top, y); right = (std::max)(right, x + k.w); low = (std::max)(low, y + k.h);
    int full = 0, bare = 0; const size_t size = k.on.size();
    for (size_t s = 0; s < size; s++) { // spread over the character: a step prime to its width
      const size_t c = s * 37 % size; if (size % 37 == 0 && s) break;
      const Dot d{x + (int)(c % k.w), y + (int)(c / k.w), true}; if (k.on[c] >= 0.85f && full < 5) { dots.push_back(d); full++; }
      else if (k.on[c] <= 0.01f && bare < 2) { dots.push_back({d.x, d.y, false}); bare++; }
    }
  }
  std::stable_sort(dots.begin(), dots.end(), [](const Dot &a, const Dot &b) { return a.ink > b.ink; });
  size_t ink = 0; for (const Dot &d : dots) ink += d.ink; if (ink < 24 || right - left > p.w || low - top > p.h) return best;
  // the first dots tried are from all over the text, not from one character
  std::vector<Dot> spread; for (size_t s = 0; s < 7; s++) for (size_t i = s; i < ink; i += 7) spread.push_back(dots[i]);
  // and beside each a place without ink: on a plain ground the first few of them end the search at once
  std::vector<Dot> plain(dots.begin() + ink, dots.end()); if (plain.size() < 8) return best;
  std::vector<Dot> bare; for (size_t s = 0; s < 7; s++) for (size_t i = s; i < plain.size(); i += 7) bare.push_back(plain[i]);
  const size_t may = ink / 4, mayPlain = bare.size() * 3 / 10;
  for (int dy = -top; dy <= p.h - low; dy++) for (int dx = -left; dx <= p.w - right; dx++) {
    size_t good = 0;
    for (int first = 0; first < 3; first++) {
      const unsigned c = p.get(spread[first].x + dx, spread[first].y + dy); size_t miss = 0, same = 0;
      for (size_t i = 0; i < (std::max)(ink, bare.size()) && miss <= may && same <= mayPlain; i++) {
        if (i < bare.size() && Apart(p.get(bare[i].x + dx, bare[i].y + dy), c) <= 40) same++;
        if (i < ink && Apart(p.get(spread[i].x + dx, spread[i].y + dy), c) > 40) miss++;
      }
      if (miss <= may && same <= mayPlain) { good = ink - miss; break; }
    }
    if (!good) continue;
    double sum = 0; int count = 0, low9 = 0; for (size_t i = 0; i < inks.size(); i++) if (inks[i].w) { const double a = std::fabs(Agrees(p, inks[i], (int)at[i].x + inks[i].x + dx, (int)at[i].y + inks[i].y + dy)); sum += a; count++; if (a < 0.4) low9++; }
    const double score = count ? sum / count : 0; if (score <= 0.55 || low9 * 8 > count || score <= best.score) continue;
    std::vector<unsigned> seen; for (const Dot &d : spread) seen.push_back(p.get(d.x + dx, d.y + dy));
    std::nth_element(seen.begin(), seen.begin() + seen.size() / 2, seen.end(), [](unsigned a, unsigned b) { return Light(a) < Light(b); });
    best.found = true; best.dx = dx; best.dy = dy; best.score = score; best.rgb = seen[seen.size() / 2] & 0xffffff;
  }
  return best;
}

// is the text from..to there, at the place known already: for a page too short to be looked for
inline bool Stands(const Picture &p, const std::vector<Shot> &shots, const Pen &pen, size_t from, const Place &at) {
  double sum = 0, all = 0; int count = 0; // a large character says more than a full stop
  for (size_t i = from; i < shots.size(); i++) { if (shots[i].bits.empty()) continue; const Ink k = Reduce(shots[i], pen.scale); if (!k.w) continue; const double n = (double)k.w * k.h; sum += n * std::fabs(Agrees(p, k, (int)std::floor(pen.at[i].x) + k.x + at.dx, (int)std::floor(pen.at[i].y) + k.y + at.dy)); all += n; count++; }
  return count >= 3 && sum > all * 0.5;
}

// Which number is the row's, once a page has a second one: it stood still as long as every page had one row, and steps down by a row
// where the pen goes back. first: what it was on the first row
struct Rows {
  struct One { Slot slot; double first; }; std::vector<One> all; bool known = false;
  void learn(const std::vector<Shot> &shots) {
    all.clear(); known = false; if (shots.empty()) return;
    for (int real = 0; real < 2; real++) for (int w = 0; w < (int)shots[0].words.size(); w++) {
      const Slot s{w, real != 0}; double v, u; bool still = Read(shots[0].words, s, &v); for (size_t i = 1; i < shots.size() && still; i++) still = Read(shots[i].words, s, &u) && u == v;
      if (still) all.push_back({s, v});
    }
  }
  // one more character of the same row: what changed is not the row's number
  void still(const std::vector<unsigned> &words) { double v; all.erase(std::remove_if(all.begin(), all.end(), [&](const One &o) { return !Read(words, o.slot, &v) || v != o.first; }), all.end()); }
  // the pen went back: true for a further row, false for a new page. x: the pen's. What moved by about a row may be anything the program left there
  // (half a pointer read as a fraction, in two objects at once), so a number that stands with the pen goes before all others.
  // waited: it went back after a rest, as before a page. While one that stands with the pen says the row is the same, what else moved is not believed
  // yet; all of them are kept, a row that goes on at the pace of the typing tells
  bool turned(const std::vector<unsigned> &words, double em, Slot x, bool waited) {
    std::vector<One> still, down; std::vector<double> by; double v;
    for (const One &o : all) if (Read(words, o.slot, &v)) { if (v == o.first) still.push_back(o); else if (v - o.first >= em * 0.8 && v - o.first <= em * 3.5) { down.push_back(o); by.push_back(v - o.first); } }
    if (known) { if (still.empty()) return true; all = still; return false; }
    if (down.empty()) { all = still; return false; }
    auto with = [&](const One &o) { return o.slot.real == x.real && std::abs(o.slot.word - x.word) <= 2 && (o.slot.word < StackWords) == (x.word < StackWords) && (o.slot.word < StackWords || (o.slot.word - StackWords) / BaseWords == (x.word - StackWords) / BaseWords); };
    const bool beside = std::any_of(down.begin(), down.end(), with);
    if (waited && !beside && std::any_of(still.begin(), still.end(), with)) { still.insert(still.end(), down.begin(), down.end()); all = still; return false; }
    if (beside) for (size_t i = down.size(); i--;) if (!with(down[i])) { down.erase(down.begin() + i); by.erase(by.begin() + i); }
    double step = 0; long most = 0; for (double b : by) { const long n = (long)std::count(by.begin(), by.end(), b); if (n > most || (n == most && std::fabs(b - em * 1.5) < std::fabs(step - em * 1.5))) { most = n; step = b; } } // of as many, the one most like a row's
    all.clear(); for (size_t i = 0; i < down.size(); i++) if (by[i] == step) all.push_back(down[i]);
    return known = true;
  }
};

// Small characters over a row (a reading): one row at a time, so nothing goes back and Solve has nothing to go by. The surface is known by
// then: the two numbers stand side by side, a little above the row the game is on, and the picture has the character there.
// down: how much lower the text's pen is told than this one's, 0 where both are told as the foot of the row, or the difference of the two
// fonts' heights where they are told as its top
struct Pair { Slot x, y; int down = 0; };
struct Over { double left, right, y, em; int dx, dy, scale, down; };
inline bool Fits(const Picture &p, const std::vector<Shot> &run, const Pair &q, const Over &o, const std::vector<Ink> &inks) {
  double was = -1e9;
  for (size_t i = 0; i < run.size(); i++) {
    double x, y; if (!Read(run[i].words, q.x, &x) || !Read(run[i].words, q.y, &y) || x < was) return false; was = x;
    if (y > o.y - o.em * 0.2 || y < o.y - o.em * 1.8 || x < o.left - o.em || x > o.right + o.em * 1.5) return false;
    if (!p.w) { // no picture: letter after letter, each about as far as the one before it is wide
      if (run.size() < 2) return false; double a; if (!i) continue; if (!Read(run[i - 1].words, q.x, &a)) return false;
      const double step = x - a, wide = (double)run[i - 1].inc / o.scale; if (step < wide * 0.6 || step > wide * 2.5 + 1) return false; continue; }
    if (!inks[i].w) continue;
    double best = 0; for (int j = -1; j <= 1; j++) for (int k = -(int)(o.em / 3); k <= (int)(o.em / 3); k++) best = (std::max)(best, std::fabs(Agrees(p, inks[i], (int)std::floor(x) + inks[i].x + o.dx + k, (int)std::floor(y) + inks[i].y + o.dy - q.down + j)));
    if (best < 0.55) return false;
  }
  return true;
}
inline std::vector<Pair> Small(const Picture &p, const std::vector<Shot> &run, const Over &o, const std::vector<Pair> *known) {
  std::vector<Pair> out; std::vector<Ink> inks; if (run.empty()) return out; for (const Shot &s : run) inks.push_back(Reduce(s, o.scale));
  if (known) { for (const Pair &q : *known) if (Fits(p, run, q, o, inks)) out.push_back(q); return out; }
  const int words = (int)run[0].words.size();
  for (int real = 0; real < 2; real++) for (int w = 0; w < words; w++) for (int d = -2; d <= 2; d++) {
    if (!d || w + d < 0 || w + d >= words) continue;
    for (int down : {o.down, 0}) { const Pair q{{w, real != 0}, {w + d, real != 0}, down}; if (Fits(p, run, q, o, inks)) { out.push_back(q); break; } }
  }
  return out;
}
}

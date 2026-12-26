// SPDX-License-Identifier: GPL-3.0-or-later
// The characters of a message window put together from the pieces it was drawn with in one frame (WolfBody.h, DxLibBody.h):
//   - an outline or a shadow is the same character drawn before, a step beside: only the last one counts;
//   - small characters over a row are the reading of the characters under them (or known to be one: reading, DxTextLane.h).
#pragma once
#include <cstdlib>
#include <string>
#include <vector>
#include "BodyPage.h"
namespace PaintedText {
struct Letter { EngineBody::Cell at; long size; unsigned rgb; bool reading = false; }; // reading: the caller knows it is one
inline void Add(std::vector<Letter> &all, const EngineBody::Cell &c, long size, unsigned rgb) {
  const long near_ = size / 10 > 2 ? size / 10 : 2;
  for (Letter &l : all)
    if (l.size == size && l.at.text == c.text && std::labs(l.at.x - c.x) <= near_ && std::labs(l.at.y - c.y) <= near_) { l.at = c; l.rgb = rgb; return; }
  all.push_back({c, size, rgb});
}
inline bool Blank(const std::string &s) { return s == " " || s == "\xE3\x80\x80"; }
inline BodyPage::Frame Frame(const std::vector<Letter> &all, int width, int height) {
  BodyPage::Frame f; f.width = width; f.height = height;
  std::vector<bool> reads(all.size(), false);
  for (size_t i = 0; i < all.size(); i++) {
    const Letter &r = all[i]; if (r.reading) { reads[i] = true; continue; } // over characters still to be typed, too
    for (const Letter &b : all) // a bigger character just below it, not further to the side than its own width
      if (r.size * 10 <= b.size * 7 && b.at.y >= r.at.y + r.size / 2 && b.at.y - r.at.y <= r.size * 2 && r.at.x + r.at.w > b.at.x - b.at.w && r.at.x < b.at.x + b.at.w * 2) { reads[i] = true; break; }
  }
  for (size_t i = 0; i < all.size(); i++) if (!reads[i]) f.glyphs.push_back({all[i].at, all[i].size, all[i].rgb});
  // readings: one run of small characters that follow each other on a row, over the characters it covers by more than a third
  for (size_t i = 0; i < all.size();) {
    if (!reads[i]) { i++; continue; }
    size_t e = i + 1; while (e < all.size() && reads[e] && all[e].at.y == all[i].at.y && all[e].at.x > all[e - 1].at.x && all[e].at.x - (all[e - 1].at.x + all[e - 1].at.w) <= all[i].size * 2) e++;
    const long left = all[i].at.x, right = all[e - 1].at.x + all[e - 1].at.w; BodyPage::Reading r{0, 0, ""};
    for (size_t k = i; k < e; k++) if (!Blank(all[k].at.text)) r.text += all[k].at.text;
    for (size_t g = 0; g < f.glyphs.size(); g++) {
      const BodyPage::Glyph &b = f.glyphs[g]; const long gap = b.at.y - all[i].at.y;
      const long from = b.at.x > left ? b.at.x : left, to = b.at.x + b.at.w < right ? b.at.x + b.at.w : right;
      if (gap < all[i].size / 2 || gap > all[i].size * 2 || (to - from) * 3 <= b.at.w) continue;
      if (!r.n) r.at = g; r.n = g - r.at + 1;
    }
    if (r.n && !r.text.empty()) f.readings.push_back(r);
    i = e;
  }
  return f;
}
}

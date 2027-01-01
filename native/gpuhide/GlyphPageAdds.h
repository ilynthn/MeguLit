// SPDX-License-Identifier: GPL-3.0-or-later
// GlyphPageAdds.h: OPT pageAdds, a page that keeps its sentences and grows at its end (included by GlyphQuads.h).
//
// 2026-12-25 (an OpenGL novel): every frame draws the whole page again, all its sentences in one draw call, some thirty times over for
// the outline. A sentence is new only where the page goes on, so counting a frame's glyphs against one LINE found the first sentence of a
// session and no other. Its glyph quads are as tall as their ink, too: 、っ。 missed the glyph-height rule and stayed on the screen.
//
//  - Read: one draw call in reading order. What stands inside a row of full-height glyphs is a character of that row however small it is
//    (、っ。…―), what stands on top of a glyph is that glyph's ruby.
//  - Sync: the page of this frame against the page so far. The same characters on the same places with more behind them: the page went on,
//    and only the rest is new. Anything else is a new page, read from its first character. The page before is kept once: a log or a menu
//    of the same sheet covers it and gives it back.
//  - Claim: the sentences that came (LINE) against the characters nobody has yet: as many as the sentence has, and the same character
//    always from the same cell of the sheet. What no sentence fits is the game's own and stays on the screen.
//  - Verdict: what of a draw call is left out: the claimed characters, and for HoldMs the ones that only just came up (the hook hands the
//    sentence over a moment before or after the game draws it).
#pragma once

template <class Rect> struct PageAdds {
 struct Char { Rect r; float row; long long cell; unsigned at; int line; wchar_t c; }; // row: the middle of its row; line: the LINE it belongs to, 0 = nobody's yet, -1 = the game's own
 struct Call { std::vector<Rect> chars; std::vector<float> rows; std::vector<long long> cells; std::vector<int> part; std::vector<bool> body; float height = 0, pitch = 0; bool uneven = false; }; // part: each quad's character, -1 = none; body: that quad has the letters' height
 struct Want { std::wstring text; unsigned seq, at; std::wstring once; }; // once: the text without what it says twice (Once)
 struct Said { std::wstring text; unsigned seq; size_t from, count; int hidden; unsigned look = 0x64ffffff, next = 0, nextAt = 0; }; // count: its places on the page, strokes the game adds included; hidden: what the last report said, -1 = none yet; look: the colour it was told in and how solid it is (percent, high byte); next, nextAt: another one it has now, and since when
 static const unsigned HoldMs = 600, WantMs = 30000;

 bool on = false;     // the option
 bool grows = false;  // seen: a sentence went on the page of the one before it. Until then nothing of the learner's own rules changes
 bool uneven = false; // seen: the letters' quads are as tall as their ink
 float height = 0, pitch = 0, homeX = 0, homeY = 0; bool home = false; // home: where a page starts
 unsigned pageNo = 1, openAt = 0, grownAt = 0; long long key = 0; // openAt: since when characters wait for their sentence
 std::vector<Char> page, kept; std::vector<Said> said, keptSaid; std::vector<Want> want;

 void Reset() { const bool was = on; *this = PageAdds(); on = was; }

 bool Read(const std::vector<Quad> &q, unsigned tw, unsigned th, Call &c) const {
  struct Item { int i; float cx, cy, w, h; int row, base; }; struct Row { float cy, y0, y1; int n; bool marks; };
  std::vector<Item> v; if (tw < 32 || th < 32) return false;
  for (size_t i = 0; i < q.size(); i++) { const Quad &x = q[i]; const float w = x.x1 - x.x0, h = x.y1 - x.y0, tu = (x.u1 - x.u0) * tw, tv = (x.v1 - x.v0) * th;
   if (w < 2 || h < 2 || w > 160 || h > 160 || (std::max)(w, h) < 4 || tu < 1 || tv < 1) continue; // a dash is a thin stroke: no limit on its shape
   if ((x.u1 - x.u0) * (x.v1 - x.v0) > (tw * th > 256 * 256 ? 1.0f / 24 : 0.5f)) continue; const float scale = w > h ? w / tu : h / tv; if (scale < 0.2f || scale > 6) continue;
   v.push_back(Item{ (int)i, (x.x0 + x.x1) / 2, (x.y0 + x.y1) / 2, w, h, -1, -1 }); }
  if (v.empty()) return false;
  float H = height; if (v.size() >= 6 || H <= 0) { std::vector<float> hs; for (auto &x : v) hs.push_back(x.h); std::sort(hs.begin(), hs.end()); const float top = hs[(hs.size() - 1) * 9 / 10];
   hs.erase(hs.begin(), std::lower_bound(hs.begin(), hs.end(), top * 0.75f)); H = hs[hs.size() / 2]; }
  auto full = [&](const Item &x) { return std::fabs(x.h - H) <= H * 0.25f; };
  std::vector<Row> rows; { std::vector<Item *> b; for (auto &x : v) if (full(x)) b.push_back(&x); std::sort(b.begin(), b.end(), [](const Item *a, const Item *z) { return a->cy < z->cy; });
   for (Item *x : b) { if (rows.empty() || x->cy - rows.back().cy > H * 0.5f) rows.push_back(Row{ x->cy, x->cy - x->h / 2, x->cy + x->h / 2, 0, false }); Row &r = rows.back(); r.cy = (r.cy * r.n + x->cy) / (r.n + 1); r.n++; r.y0 = (std::min)(r.y0, x->cy - x->h / 2); r.y1 = (std::max)(r.y1, x->cy + x->h / 2); x->row = (int)rows.size() - 1; } }
  if (rows.empty()) return false;
  c.height = H; c.pitch = pitch; for (size_t i = 1; i < rows.size(); i++) { const float d = rows[i].cy - rows[i - 1].cy; if (d >= H * 0.9f && (c.pitch <= 0 || d < c.pitch)) c.pitch = d; }
  // the glyph a small quad stands on
  auto under = [&](const Item &s) { int at = -1; float best = 1e30f; if (s.h > H * 0.65f) return at; for (size_t i = 0; i < v.size(); i++) { const Item &b = v[i]; if (!full(b)) continue; const float gap = b.cy - b.h / 2 - (s.cy + s.h / 2), dx = std::fabs(b.cx - s.cx);
    if (gap >= -H * 0.3f && gap <= H * 0.7f && dx < (b.w + s.w) / 2 + H * 0.25f && dx < best) { best = dx; at = (int)i; } } return at; };
  for (auto &x : v) { if (x.row >= 0) continue; int in = -1; for (size_t r = 0; r < rows.size(); r++) if (x.cy >= rows[r].y0 && x.cy <= rows[r].y1 && (in < 0 || std::fabs(x.cy - rows[r].cy) < std::fabs(x.cy - rows[in].cy))) in = (int)r;
   const int base = under(x); if (in >= 0 && !(base >= 0 && x.cy > rows[in].cy + H * 0.42f)) x.row = in; else x.base = base; }
  // a row of nothing but marks (……。) stands where the page's next row would
  if (c.pitch > 0) { const size_t known = rows.size();
   for (auto &x : v) { if (x.row >= 0 || x.w < x.h * 1.5f) continue; float off = 1e30f; for (size_t k = 0; k < known; k++) if (std::fabs(x.cy - rows[k].cy) < std::fabs(off)) off = x.cy - rows[k].cy;
    if (std::fabs(off / c.pitch - std::floor(off / c.pitch + 0.5f)) * c.pitch > H * 0.2f) continue;
    int r = -1; for (size_t k = known; k < rows.size(); k++) if (std::fabs(rows[k].cy - x.cy) < H * 0.3f) r = (int)k; if (r < 0) { r = (int)rows.size(); rows.push_back(Row{ x.cy, x.cy - H / 2, x.cy + H / 2, 1, true }); } x.row = r; x.base = -1; }
   for (bool more = rows.size() > known; more;) { more = false; for (auto &x : v) { if (x.row >= 0) continue; for (auto &o : v) if (o.row >= 0 && rows[o.row].marks && std::fabs(x.cy - rows[o.row].cy) <= H * 0.5f && std::fabs(x.cx - o.cx) < H * 1.6f) { x.row = o.row; x.base = -1; more = true; break; } } } }
  std::vector<int> order; for (size_t i = 0; i < v.size(); i++) if (v[i].row >= 0) order.push_back((int)i);
  std::sort(order.begin(), order.end(), [&](int a, int b) { const Item &x = v[a], &y = v[b]; return x.row != y.row ? rows[x.row].cy < rows[y.row].cy : x.cx < y.cx; });
  c.part.assign(q.size(), -1); c.body.assign(q.size(), false); std::vector<int> index(v.size(), -1);
  for (int i : order) { const Item &x = v[i]; const Quad &k = q[x.i]; index[i] = (int)c.chars.size(); c.part[x.i] = index[i]; c.body[x.i] = full(x); if (!full(x)) c.uneven = true;
   c.chars.push_back(Rect{ k.x0, k.y0, k.x1, k.y1 }); c.rows.push_back(rows[x.row].cy); c.cells.push_back(((long long)(int)(k.u0 * tw + 0.5f) << 20) | (long long)(int)(k.v0 * th + 0.5f)); }
  for (auto &x : v) if (x.row < 0 && x.base >= 0) c.part[x.i] = index[x.base];
  return true;
 }

 bool Near(const Rect &a, const Rect &b) const { const float t = (height > 0 ? height : 32) * 0.12f;
  return std::fabs(a.x0 + a.x1 - b.x0 - b.x1) <= 2 * (std::max)(t, (std::min)(a.x1 - a.x0, b.x1 - b.x0) * 0.3f) && std::fabs(a.y0 + a.y1 - b.y0 - b.y1) <= 2 * (std::max)(t, (std::min)(a.y1 - a.y0, b.y1 - b.y0) * 0.3f); }
 // the first characters of both are the same ones on the same places
 bool Along(const std::vector<Char> &p, const Call &c) const { const size_t m = (std::min)(p.size(), c.chars.size()); if (!m) return false;
  for (size_t i = 0; i < m; i++) if (p[i].cell != c.cells[i] || !Near(p[i].r, c.chars[i])) return false; return true; }
 // the sheet was filled anew under a page that stands: every cell moved, one for one
 bool Moved(const std::vector<Char> &p, const Call &c) const { if (p.size() < 8 || c.chars.size() < p.size()) return false; std::map<long long, long long> to, from;
  for (size_t i = 0; i < p.size(); i++) { if (!Near(p[i].r, c.chars[i])) return false; auto a = to.emplace(p[i].cell, c.cells[i]), b = from.emplace(c.cells[i], p[i].cell); if (a.first->second != c.cells[i] || b.first->second != p[i].cell) return false; }
  return to.size() < p.size(); }
 bool Stands(std::vector<Char> &p, const Call &c) const { if (c.chars.size() < p.size()) return false; if (Along(p, c)) return true; if (!Moved(p, c)) return false; for (size_t i = 0; i < p.size(); i++) p[i].cell = c.cells[i]; return true; }

 void Sync(const Call &c, long long group, unsigned now) {
  key = group; if (!Stands(page, c)) {
   if (Stands(kept, c)) { page.swap(kept); said.swap(keptSaid); kept.clear(); keptSaid.clear(); for (auto &s : said) s.hidden = -1; openAt = 0; }
   else { if (!said.empty()) { page.resize(said.back().from + said.back().count, Char{}); kept.swap(page); keptSaid.swap(said); openAt = 0; } page.clear(); said.clear(); }
   pageNo++; joined = false; }
  if (c.chars.size() > page.size()) { if (!openAt) openAt = now ? now : 1; grownAt = now; }
  for (size_t i = page.size(); i < c.chars.size(); i++) page.push_back(Char{ c.chars[i], c.rows[i], c.cells[i], now, 0, 0 });
  height = c.height; if (c.pitch > 0) pitch = c.pitch;
 }

 // The text over the characters from `from` on. proof: characters whose cell said the same character before.
 bool Fits(const std::wstring &t, size_t from, size_t count, unsigned &proof) const {
  std::map<long long, wchar_t> letter; std::map<wchar_t, long long> cell; for (auto &p : page) if (p.line > 0) { letter[p.cell] = p.c; cell[p.c] = p.cell; }
  unsigned clash = 0, other = 0; proof = 0;
  for (size_t i = 0; i < count; i++) { const long long k = page[from + i].cell; auto a = letter.find(k); if (a != letter.end()) { if (a->second == t[i]) proof++; else clash++; continue; } if (cell.count(t[i])) other++; letter[k] = t[i]; cell[t[i]] = k; }
  return clash * 10 <= count && other <= (std::max)(proof, (unsigned)count / 5); // a sheet may hold a letter twice
 }

 /* 2026-12-25 (a visual novel started again at a save): the engine lays the page before its newest sentence out and then the page whole, so
    the hook hands over one text that begins with the same sentences twice: 「A」「A」B for a page of 「A」B. How often it says them is the hook's
    business, how often they stand there the page's: only its glyphs decide between the two (Page).
    2026-12-26 (the same game, a page of three): every sentence but the newest twice, 「A」「A」「B」「B」C, so it is looked for wherever a sentence
    can begin. What of the text is left without the first copies, by character; empty: nothing is said twice. */
 static std::vector<bool> Once(const std::wstring &t) {
  static const wchar_t *const ends = L"\u3002\u300d\u300f\uff09\uff01\uff1f!?\u2026"; std::vector<bool> keep(t.size(), true); bool twice = false;
  for (size_t i = 0; i < t.size();) { size_t p = i && !std::wcschr(ends, t[i - 1]) ? 0 : (t.size() - i) / 2; while (p >= 4 && !(std::wcschr(ends, t[i + p - 1]) && t.compare(i + p, p, t, i, p) == 0)) p--;
   if (p < 4) { i++; continue; } std::fill(keep.begin() + i, keep.begin() + i + p, false); twice = true; i += p; }
  return twice ? keep : std::vector<bool>(); }
 static std::wstring Left(const std::wstring &t, const std::vector<bool> &keep) { std::wstring s; for (size_t i = 0; i < keep.size(); i++) if (keep[i]) s += t[i]; return s; }
 bool Stroke(const Char &c) const { const float w = c.r.x1 - c.r.x0, h = c.r.y1 - c.r.y0; return h <= height * 0.3f && w >= h * 2; }
 /* the whole page against the text, in reading order. A stroke the text has no dash for is the game's own (it draws ―― itself and tells no hook).
    all: the text ends with the page; else the page may be its beginning. at: the characters' places */
 bool Page(const std::wstring &t, bool all, std::vector<size_t> &at) const {
  at.clear(); std::map<long long, wchar_t> letter; std::map<wchar_t, long long> cell; size_t k = 0, clash = 0, other = 0, proof = 0;
  for (size_t i = 0; i < page.size(); i++) {
   if (Stroke(page[i]) && (k >= t.size() || !std::wcschr(L"\u30fc\u2015\u2014\u2500\u4e00\uff0d-\uff5e\u301c\u2026\u2025", t[k]))) continue;
   if (k >= t.size()) return false; const auto a = letter.emplace(page[i].cell, t[k]); const auto b = cell.emplace(t[k], page[i].cell);
   if (!a.second) { if (a.first->second == t[k]) proof++; else clash++; } else if (!b.second) other++;
   at.push_back(i); k++; }
  return (!all || k == t.size()) && k > 0 && clash * 10 <= k && other <= (std::max)(proof, k / 5); }
 // a character of this draw call that no sentence has and none will
 bool Own(const Call &c, int i) const { return i >= 0 && (size_t)i < page.size() && page[i].line < 0 && page[i].cell == c.cells[i] && Near(page[i].r, c.chars[i]); }
 // the page is the newest sentence said once, and not the beginning of it as it came
 void Whole() {
  if (want.empty() || want.back().once.empty() || Open()) return; Want &w = want.back(); std::vector<size_t> at, no;
  if (!Page(w.once, true, at) || Page(w.text, false, no)) return;
  for (auto &p : page) p.line = -1; home = true; homeX = page[0].r.x0; homeY = page[0].row;
  for (size_t i = 0; i < at.size(); i++) { Char &p = page[at[i]]; p.line = (int)w.seq; p.c = w.once[i]; if (std::fabs(p.r.y1 - p.r.y0 - height) > height * 0.25f) uneven = true; }
  said.push_back(Said{ w.once, w.seq, 0, page.size(), -1 }); want.clear(); }

 /* 2027-01-01 (a 3D novel continued where it was left): the engine hands its page over in several texts, cut where it likes: A, then AABBCCD, then DE.
    Put together they say every sentence twice, and no text by itself is the page. Left: each text keeps what it says last of a sentence; one of
    which nothing is left has no place. triedPage, triedSeq: what was looked at already */
 size_t triedPage = 0; unsigned triedNo = 0, triedSeq = 0;
 void Several() {
  if (want.empty() || Open() == page.size()) return; const unsigned newest = want.back().seq; if (triedPage == page.size() && triedNo == pageNo && triedSeq == newest) return; triedPage = page.size(); triedNo = pageNo; triedSeq = newest;
  struct Part { std::wstring text; unsigned seq; }; std::vector<Part> parts; for (auto &s : said) parts.push_back(Part{ s.text, s.seq }); const size_t old = parts.size(); for (auto &w : want) parts.push_back(Part{ w.text, w.seq });
  for (size_t a = 0; a + 1 < parts.size(); a = a < old ? old : a + 1) { std::wstring t; for (size_t i = a; i < parts.size(); i++) t += parts[i].text;
   const std::vector<bool> keep = Once(t); if (keep.empty()) continue; std::vector<size_t> at, no; const std::wstring left = Left(t, keep); if (!Page(left, true, at) || Page(t, false, no)) continue;
   std::vector<Said> now; size_t k = 0, used = 0;
   for (size_t i = a; i < parts.size(); i++) { std::wstring mine; for (size_t c = 0; c < parts[i].text.size(); c++, k++) if (keep[k]) mine += parts[i].text[c];
    if (!mine.empty()) { now.push_back(Said{ mine, parts[i].seq, used ? at[used] : 0, 0, -1 }); used += mine.size(); } }
   if (now.back().seq != newest || (now.back().text != want.back().text && now.back().text != want.back().once)) continue;
   for (auto &p : page) p.line = -1; home = true; homeX = page[0].r.x0; homeY = page[0].row; used = 0;
   for (size_t s = 0; s < now.size(); s++) { now[s].count = (s + 1 < now.size() ? now[s + 1].from : page.size()) - now[s].from;
    for (wchar_t c : now[s].text) { Char &p = page[at[used++]]; p.line = (int)now[s].seq; p.c = c; if (std::fabs(p.r.y1 - p.r.y0 - height) > height * 0.25f) uneven = true; } }
   if (now.size() > 1) grows = true; said.swap(now); want.clear(); return; } }

 // the page was there before its newest sentence was asked for (learning mode switched on in the middle of it): what stands above is the game's own
 bool joined = false;
 void Join(size_t count, unsigned now) { if (count >= page.size() || Open() || !said.empty()) return; const size_t from = page.size() - count; for (size_t i = 0; i < from; i++) page[i].line = -1; joined = true; Claim(now);
  if (said.empty()) { joined = false; for (size_t i = 0; i < from; i++) page[i].line = 0; } }

 // redone: the box was put away and the game has written the same sentence once more
 void Line(const std::wstring &t, unsigned seq, unsigned now, bool redone = false) {
  if (!on) return;
  // the sentence on the page once more, after the original had been shown: the page is told again
  if (!said.empty() && said.back().text == t && Open() == page.size()) { said.back().seq = seq; for (size_t i = said.back().from; i < page.size(); i++) if (page[i].line > 0) page[i].line = (int)seq; for (auto &s : said) s.hidden = -1; pageNo++; if (!redone) return; /* its letters can come from other cells of the sheet now: then it is a new page (Sync), and the sentence is this one */ }
  // what has stood there while the sentence before this one came, and does not begin with it, is no text of either
  const size_t open = Open(), left = page.size() - open; unsigned proof = 0; if (left && !want.empty() && now - grownAt >= 500 && std::none_of(want.begin(), want.end(), [&](const Want &w) { return w.text.size() < left && Fits(w.text, open, w.text.size(), proof); })) { for (size_t i = open; i < page.size(); i++) page[i].line = -1; want.clear(); }
  want.push_back(Want{ t, seq, now, Left(t, Once(t)) }); if (want.size() > 16) want.erase(want.begin());
 }
 size_t Open() const { size_t i = page.size(); while (i && page[i - 1].line == 0) i--; return i; } // where the characters nobody has begin
 void Take(size_t a, size_t b, size_t from) {
  for (size_t w = a; w <= b; w++) { const std::wstring &t = want[w].text; if (from && page[from - 1].line > 0 && page[from].at != page[from - 1].at) grows = true; if (!from) { home = true; homeX = page[0].r.x0; homeY = page[0].row; }
   for (size_t i = 0; i < t.size(); i++) { page[from + i].line = (int)want[w].seq; page[from + i].c = t[i]; if (std::fabs(page[from + i].r.y1 - page[from + i].r.y0 - height) > height * 0.25f) uneven = true; }
   said.push_back(Said{ t, want[w].seq, from, t.size(), -1 }); from += t.size(); }
  want.erase(want.begin(), want.begin() + b + 1);
 }
 bool Pass(size_t a, size_t b, size_t from, unsigned &proof) const { std::wstring t; for (size_t w = a; w <= b; w++) t += want[w].text; return Fits(t, from, t.size(), proof); }
 void Claim(unsigned now) {
  while (!want.empty() && now - want.front().at > WantMs) want.erase(want.begin());
  Whole();
  for (bool again = true; again;) { again = false; const size_t open = Open(), left = page.size() - open; if (!left || want.empty()) break; const size_t last = want.size() - 1; unsigned proof = 0;
   // one sentence, or several in a row, is all that is new
   for (size_t b = last + 1; b-- > 0 && !again;) { size_t sum = 0; for (size_t a = b + 1; a-- > 0;) { sum += want[a].text.size(); if (sum > left) break; if (sum == left && Pass(a, b, open, proof)) { Take(a, b, open); again = true; break; } } }
   // it is the end, and what stands before it came up earlier: text no hook handed over
   if (!again) { size_t sum = 0; for (size_t a = last + 1; a-- > 0;) { sum += want[a].text.size(); if (sum >= left) break; const size_t from = page.size() - sum; if (page[from].at != page[from - 1].at && Pass(a, last, from, proof)) { for (size_t i = open; i < from; i++) page[i].line = -1; Take(a, last, from); again = true; break; } } }
   // it is the beginning, told by its letters: the rest of a sentence in two parts is still on its way
   if (!again) for (size_t a = 0; a <= last; a++) if (want[a].text.size() < left && Pass(a, a, open, proof) && proof >= 3) { Take(a, a, open); again = true; break; }
  }
  Several(); const size_t open = Open(), left = page.size() - open; if (!left) { openAt = 0; return; } unsigned proof = 0;
  for (auto &w : want) if (left < w.text.size() && Fits(w.text, open, left, proof)) openAt = grownAt ? grownAt : 1; // still being typed out
 }

 // other text of the same sheet stands where the page did (a log, a menu), and no sentence came for it
 bool Covered(unsigned now) const { return grows && said.empty() && !page.empty() && (want.empty() || now - want.back().at >= HoldMs); }
 bool Hold(unsigned now) const { return !openAt || now - openAt < HoldMs; }
 // For each character of a draw call: is it left out?
 std::vector<bool> Verdict(const Call &c, unsigned now) const {
  std::vector<bool> out(c.chars.size(), false); const std::vector<Char> *p = Along(page, c) ? &page : Along(kept, c) ? &kept : nullptr;
  if (!p) { const bool starts = home && std::fabs(c.chars[0].x0 - homeX) <= height * 3 && std::fabs(c.rows[0] - homeY) <= height * 0.6f && std::fabs(c.height - height) <= height * 0.1f; // a new page
   const bool first = !home && page.empty() && !want.empty(); // the first one after a start, its sentence known already
   if (first || (starts && (!said.empty() || Hold(now)))) out.assign(out.size(), true); return out; }
  for (size_t i = 0; i < out.size(); i++) out[i] = i < p->size() && (*p)[i].line ? (*p)[i].line > 0 : p == &kept || Hold(now);
  return out;
 }

 // a small letter from another sheet than the page's: the ruby of the character it stands on goes with that character
 bool Ruby(const Rect &x, unsigned now) const { const float h = x.y1 - x.y0, w = x.x1 - x.x0; if (height <= 0 || h > height * 0.65f || h < height * 0.15f || w > height * 0.8f) return false; const Char *at = nullptr; float best = 1e30f;
  for (auto &p : page) { const float gap = p.r.y0 - x.y1, dx = std::fabs(p.r.x0 + p.r.x1 - x.x0 - x.x1) / 2; if (std::fabs(p.r.y1 - p.r.y0 - height) <= height * 0.25f && gap >= -height * 0.3f && gap <= height * 0.4f && dx < (p.r.x1 - p.r.x0 + w) / 2 + height * 0.25f && dx < best) { best = dx; at = &p; } }
  return at && (at->line > 0 || (!at->line && Hold(now))); }

 /* Where the letters of a sentence stand. Quads as tall as their ink say nothing about the letter's size, and a 、 none about its place in
    the row: each letter gets a cell as wide as the letters stand apart, a small one between its neighbours. em: the letters' size. */
 std::vector<Rect> Cells(const Said &s, float &em) const {
  std::vector<Rect> out; em = 0; if (!uneven) { for (size_t i = 0; i < s.count; i++) if (page[s.from + i].line > 0) out.push_back(page[s.from + i].r); return out; }
  auto mid = [&](size_t i) { return (page[i].r.x0 + page[i].r.x1) / 2; }; auto wide = [&](size_t i) { return page[i].r.x1 - page[i].r.x0 >= height * 0.6f; }; auto same = [&](size_t a, size_t b) { return std::fabs(page[a].row - page[b].row) < height * 0.5f; };
  std::vector<float> steps; for (size_t i = 1; i < page.size(); i++) if (same(i, i - 1) && wide(i) && wide(i - 1)) steps.push_back(mid(i) - mid(i - 1)); std::sort(steps.begin(), steps.end());
  float step = steps.empty() ? 0 : steps[steps.size() / 2]; if (step < height * 0.8f || step > height * 1.8f) step = height * 1.08f; em = (std::min)(step, height * 1.08f);
  for (size_t i = s.from; i < s.from + s.count; i++) { if (page[i].line <= 0) continue; float x = mid(i);
   if (!wide(i)) { size_t l = i, r = i; bool hasL = false, hasR = false; while (l > 0 && same(l - 1, i)) if (wide(--l)) { hasL = true; break; } while (r + 1 < page.size() && same(r + 1, i)) if (wide(++r)) { hasR = true; break; }
    const float at = hasL && hasR ? mid(l) + (mid(r) - mid(l)) * (i - l) / (r - l) : hasL ? mid(l) + step * (i - l) : hasR ? mid(r) - step * (r - i) : x; if (std::fabs(at - x) <= step * 0.6f) x = at; }
   out.push_back(Rect{ x - step / 2, page[i].row - step / 2, x + step / 2, page[i].row + step / 2 }); }
  return out;
 }
};

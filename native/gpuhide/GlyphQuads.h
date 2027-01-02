// SPDX-License-Identifier: GPL-3.0-or-later
// GlyphQuads.h: the API-independent part of hide layer 4 (MeguLitGpu, see GpuHide.cpp and docs/hide-layers.md).
// Input: textured quads per draw call (screen rect + texture-coordinate rect, the texture's size, the render target).
// It learns which quads are the dialogue's glyphs and where the text area is, and decides which quads to leave out.
//
// Glyph-like quad: 4..160 px on screen each way, aspect 1:5..5:1, sampled from a cell of a sheet (at most half of a
// texture of at least 32x32; at most 1/24 of a texture bigger than 256x256), drawn at 0.2..6x its texel size.
// Per line (LINE <text>, n = non-blank characters):
//  - groups = (render target, atlas size). Two counts per group: (A) distinct glyph positions drawn in the last frame,
//    (B) distinct glyph keys (position + atlas cell) first drawn since the line started (the previous line's glyphs
//    that the game keeps redrawing are older). Shadows and outlines drawn as offset copies are merged: positions closer
//    than 40 % of the glyph height are one character.
//  - a row cluster whose count equals n learns the text area (its bounding box, grown by one glyph height) and the
//    atlas sizes that drew there. Learning hides nothing.
//  - after that, while armed (a LINE in the last 60 s, no OFF), glyph-like quads from the learned atlases whose centre
//    lies in the text area are left out. The first hidden draw per line is a "hit". The CMVS startup strategy
//    verifies and masks the cells of a traced body row before publishing the first hit and placement.
#pragma once
#include <string>
#include <vector>
#include <cwchar>
#include <map>
#include <set>
#include <algorithm>
#include <functional>
#include <utility>
#include <cmath>
#include "CmvsBodyStrategy.h"
#include <stdio.h>

struct Quad { float x0, y0, x1, y1, u0, v0, u1, v1; unsigned first; unsigned col = 0xffffffffu; bool hasCol = false; unsigned glyph = 0; bool vUp = false; }; // vUp (OpenGL): the texture's v grows up the screen // col: vertex colour 0xAARRGGBB of the quad's first vertex

static inline bool GlyphLike(const Quad &q, unsigned tw, unsigned th) {
 if (tw < 32 || th < 32) return false;
 float w = q.x1 - q.x0, h = q.y1 - q.y0; if (w < 4 || h < 4 || w > 160 || h > 160) return false; if (w > h * 5 || h > w * 5) return false;
 float tu = (q.u1 - q.u0) * tw, tv = (q.v1 - q.v0) * th; if (tu < 3 || tv < 3) return false;
 // a cell of a sheet: at most half the texture (a whole-texture sprite is never a glyph); big sheets need small cells
 float area = (q.u1 - q.u0) * (q.v1 - q.v0); if (area > 0.5f || (tw * th > 256 * 256 && area > 1.0f / 24)) return false;
 float scale = w / tu; if (scale < 0.2f || scale > 6) return false;
 return true;
}
static inline bool Blank(wchar_t c) { return c <= 0x20 || c == 0x3000 || c == 0x200B || c == 0xFEFF || c == 0x1F; }

#include "GlyphPageAdds.h"

// One picture drawn into another: the part of it (pixels from its lower edge, `top` at the destination's top edge) and where that lands.
struct PictureHop { void *dst; float left, top, right, bottom, x0, y0, x1, y1; unsigned dstH, frame = 0; };

struct NativeGroupOrder {
 long long operator()(void *rt, void *tex) const {
  return ((long long)(size_t)rt * 1315423911LL) ^ (long long)(size_t)tex;
 }
};

template <class GroupOrder> struct OrderedGlyphLearner : private GroupOrder {
 explicit OrderedGlyphLearner(GroupOrder order = {}) : GroupOrder(std::move(order)) {}
 struct Rect { float x0, y0, x1, y1; bool traced = false; unsigned batch = 0; };
 struct Seen { Rect r; unsigned firstAt, lastFrame, glyph, tracedAt; bool fixedCell = false; };
 struct Group { void *rt, *tex; unsigned tw, th, rtW, rtH; std::map<long long, Seen> keys; std::vector<Rect> frame, prev; unsigned prevFrame; CmvsBodyAtlas<Rect> cmvs; };
 std::function<void(const std::string &)> emit; void (*log)(const char *, ...) = nullptr;
 bool readOnly = false;
 bool bodyRecheck = false;
 /* OPT drawBatches (2026-12-25: the name plate and the text come from one glyph sheet, the name in a draw call of its own):
    while a line typed out, name + the characters so far added up to the line's length, so the name was taken for the line's first
    characters and left out of the frame. With the option every rect knows its draw call: a call that is exactly the line is the line;
    a sum over several calls counts only once nothing new has appeared for StillMs; and once a whole line came in one call, a call
    lying entirely above the text's first row is not text (nothing of it is hidden or counted) unless it is all there is. */
 bool drawBatches = false; static const unsigned StillMs = 150;
 bool batched = false; float batchTop = 0; unsigned batchNo = 0, upFrame = 0, upSince = 0; size_t upN = 0; std::vector<Rect> up; long long upKey = 0; // up: the calls above the text in the latest frame that had one
 // the one draw call of several quads that holds exactly the line (the lowest one when a name is as long as the line)
 bool OneBatch(const std::vector<Rect> &live, const std::vector<Rect> &fresh, std::vector<Rect> &out, unsigned now, unsigned firstAt) const {
  std::map<unsigned, std::vector<Rect>> by; for (auto &r : live) by[r.batch].push_back(r);
  bool found = false, foundIn = false;
  for (auto &b : by) { if (b.second.size() < 2 && n > 1) continue; std::vector<Rect> keep, c = Chars(b.second); const std::vector<Rect> *hit = Match(c, {}, keep); if (!hit) continue;
   if (!learned) { /* nothing tells the text's place yet: labels that came with the box (key help) are smaller than its text, or older than the line */
    const float h = (*hit)[0].y1 - (*hit)[0].y0; if (std::none_of(fresh.begin(), fresh.end(), [&](const Rect &f) { return SamePlace(f, (*hit)[0]); })) continue;
    if (std::any_of(live.begin(), live.end(), [&](const Rect &r) { return r.y1 - r.y0 > h * 1.15f && std::any_of(fresh.begin(), fresh.end(), [&](const Rect &f) { return SamePlace(f, r); }); })) continue;
    if ((int)(firstAt - lineAt) < -200 && now - lineAt < 1000) continue; }
   const bool in = learned && BodyInBand((*hit)[0]); if (!found || (in && !foundIn) || (in == foundIn && (*hit)[0].y0 > out[0].y0)) { out = *hit; found = true; foundIn = in; } }
  return found;
 }
 static bool SeveralBatches(const std::vector<Rect> &live) {
  std::map<unsigned, int> by; bool wide = false; for (auto &r : live) if (++by[r.batch] > 1) wide = true; return wide && by.size() > 1; }
 bool AboveText(const std::vector<Quad> &q, unsigned tw, unsigned th) const {
  if (!drawBatches || !batched || !learned) return false; bool any = false;
  for (auto &x : q) { if (!GlyphLike(x, tw, th)) continue; if (x.y0 >= batchTop - glyphH * 0.5f || x.y1 > batchTop + glyphH * 0.5f) return false; if (std::fabs((x.y1 - x.y0) - glyphH) <= glyphH * 0.35f) any = true; }
  return any; }
 /* OPT followText (2026-12-25): the reader draws its line on the game's text box, so it has to go when the box goes. Two things
    say so without knowing the engine: the line's glyphs, drawn every frame so far, are no longer drawn (the box was put away, a
    scene change), and the picture that holds them is taken as a source and painted back over itself after they were drawn (the
    game blurs or dims its own picture under a menu). A game that does the latter from the line's first frame on always does it.
    A third: the box shows other text than the line's for half a second and no line came for it (a log that pages through old lines
    in the same box): that text is left to the game. The cells of the sheet the line was drawn from tell the two apart. */
 /* 2027-01-02 (うたわれるもの): a box that fades away takes its letters to alpha 0, and the game goes on drawing them like that for a second and more: what is
    drawn all but clear is not there */
 static const unsigned ClearBelow = 64;
 bool followText = false, boxAway = false, boxNext = false, postAtFirst = false;
 std::wstring boxText; bool otherText = false; std::set<long long> drawnCells, lineCells, lastCells; unsigned cellsAt = 0;
 unsigned textFrame = 0, solidFrame = 0, postFrame = 0, boxSeq = 0, boxFrames = 0, boxSince = 0, boxAt = 0; std::set<void *> tookText;
 void Sampled(void *tex, void *rt) {
  if (!followText || !learned || textFrame != frameNo || tex == rt) return;
  if (tex == areaRt) tookText.insert(rt); else if (rt == areaRt && tookText.count(tex)) postFrame = frameNo;
 }
 void SayBox(bool away) { boxAway = boxNext = away; if (emit) emit(std::string("ToMe_GPUHIDE box ") + (away ? "0" : "1")); }
 /* the sheets that show something, but nothing in the text's rows, while a line stands in the box (the key help under it). When the box
    comes back they are up before the first character, sliding in, and a line as long as them was placed on them */
 std::set<void *> labelTex;
 void NoteLabels() {
  labelTex.clear(); if (!drawBatches) return;
  for (auto &kv : groups) { const Group &g = kv.second; if (g.prevFrame != frameNo - 1 || g.rt != areaRt || g.frame.empty() || LearnedAtlas(g.tex)) continue;
   if (std::none_of(g.frame.begin(), g.frame.end(), [&](const Rect &r) { return BodyInBand(r); })) labelTex.insert(g.tex); } }
 void FollowText(unsigned now) {
  tookText.clear(); if (!followText) return;
  const bool drawn = solidFrame && solidFrame == frameNo - 1, post = postFrame && postFrame == frameNo - 1;
  if (boxSeq != seq && text == boxText) boxSeq = seq; // the same line armed again (hiding switched off and on): a box that was put away still is
  if (boxSeq != seq) { boxSeq = seq; boxText = text; boxFrames = 0; boxNext = otherText = false; lineCells.clear(); lastCells.clear(); cellsAt = now; if (boxAway) SayBox(false); }
  bool strange = false;
  if (drawn) {
   if (drawnCells != lastCells) { lastCells = drawnCells; cellsAt = now; }
   const bool still = now - cellsAt >= 500; if (lineCells.empty() && still) { lineCells = drawnCells; NoteLabels(); }
   if (!lineCells.empty()) { size_t same = 0; for (long long c : drawnCells) same += lineCells.count(c); if (same == lineCells.size()) lineCells = drawnCells; /* typed on after a pause */ else strange = same * 2 < (std::max)(drawnCells.size(), lineCells.size()); }
   otherText = strange && (still || otherText);
  }
  if (!boxFrames) { if (!drawn) { if (adds.on && adds.grows && !boxAway && now - lineAt >= Adds::HoldMs * 2) SayBox(true); /* handed over while the game was fast-forwarded: its page is over */ return; } postAtFirst = post; boxSince = now; }
  if (drawn && boxFrames < 1000) boxFrames++;
  const bool away = (!drawn && boxFrames >= 20 && now - boxSince >= 500) || (post && !postAtFirst) || otherText || (boxAway && strange) || (adds.on && drawn && adds.Covered(now));
  if (away != boxNext) { boxNext = away; boxAt = now; }
  if (away != boxAway && (!away || now - boxAt >= 100)) SayBox(away);
 }
 // with draw batches the ruby of a line being typed is known from the body glyph under it in its own draw call, not only once the line is placed
 bool RubyInDraw(const Quad &x, const std::vector<Quad> &q) const {
  if (!drawBatches) return false; const float cy = (x.y0 + x.y1) / 2; if (cy < area.y0 || cy > area.y1) return false;
  for (auto &b : q) { const float bh = b.y1 - b.y0, gap = b.y0 - x.y1; if (BodyInBand(Rect{ b.x0, b.y0, b.x1, b.y1 }) && x.x1 > b.x0 - bh * 0.25f && x.x0 < b.x1 + bh * 0.25f && gap >= -bh * 0.3f && gap <= bh * 0.7f) return true; }
  return false; }
 /* a line of one character, or a run of the same one that reached the hook as a single character: placed on the first glyph of the text
    once it has stood still, so the first character of the line after it is never taken for it */
 bool Single(const std::vector<Rect> &live, unsigned now, unsigned newest, std::vector<Rect> &out) const {
  out.clear(); if (now - lineAt < StillMs || now - newest < StillMs) return false; std::vector<Rect> in; for (auto &r : live) if (!learned || BodyInBand(r)) in.push_back(r);
  in = Chars(in); if (in.empty() || (!learned && in.size() > 1)) return false; out.push_back(in[0]); return true; }
 /* OPT remember (2026-12-25): what was learned is said ("ToMe_GPUHIDE known v=1 ...", kept for this exe by core/engine-learned.cjs) and told again
    at the next start (KNOWN): the first sentence is left out from its first glyph instead of being learned on. A texture has another address
    then, and after a save was loaded it may as well: a sheet is known by its size and by what it draws, a glyph of the text's height, new with
    this line, where the text begins (or on a row of the text that is being drawn). Everything of it has to hold: the render target, the
    back buffer, the sheet, the height, the place. A line that then stands still and does not have as many glyphs there as characters
    shows that it does not hold: nothing is left out any more (the game draws every frame, so its text is back at once), it is forgotten and
    learned again.
    pg=1 (2026-12-26): its pages grow (GlyphPageAdds.h), and such a page can start on any row: a save whose page stood lower than every page
    seen before kept the original on the screen until the next page. The column it starts in and the sentence on it are asked for all the same. */
 struct Memory { unsigned rtW = 0, rtH = 0, bbW = 0, bbH = 0; bool direct = false, topped = false, grows = false; float x = 0, y = 0, x1 = 0, y1 = 0, gh = 0, left = 0, right = 0, high = 0, low = 0, top = 0; std::set<std::pair<unsigned, unsigned>> sheets; };
 bool remember = false, kept = false, adopted = false; Memory mem; std::string memSaid; unsigned grewAt = 0, rowsFrame = 0; std::vector<Rect> rowsNow, rowsBefore;
 void Known(const std::string &said) {
  if (learned) return; Memory m; std::string t = said; if (t.size() > 5 && t.compare(t.size() - 5, 5, " pg=1") == 0) { m.grows = true; t.resize(t.size() - 5); } char sheets[256] = {}, over = 0; unsigned direct = 0; float w = 0, h = 0;
  const int got = sscanf(t.c_str(), "v=1 rt=%u,%u,%u bb=%u,%u area=%f,%f,%f,%f gh=%f from=%f,%f,%f,%f tex=%255[0-9x;] top=%f%c", &m.rtW, &m.rtH, &direct, &m.bbW, &m.bbH, &m.x, &m.y, &w, &h, &m.gh, &m.left, &m.right, &m.high, &m.low, sheets, &m.top, &over);
  if (got != 15 && got != 16) return; m.direct = direct == 1; m.topped = got == 16; m.x1 = m.x + w; m.y1 = m.y + h;
  for (const char *p = sheets; *p;) { unsigned a = 0, b = 0; int n = 0; if (sscanf(p, "%ux%u%n", &a, &b, &n) != 2) return; m.sheets.insert({ a, b }); p += n; if (*p == ';') p++; }
  if (!m.rtW || !m.rtH || m.gh < 4 || m.gh > 160 || w <= 0 || h <= 0 || m.sheets.empty()) return;
  mem = m; kept = true; memSaid = said;
 }
 void Remember(const Rect &first) {
  if (!remember || bodyRecheck || !learned) return; Memory &m = mem;
  if (m.rtW != areaW || m.rtH != areaH || std::fabs(m.gh - glyphH) > glyphH * 0.05f) { m = Memory(); m.left = m.right = first.x0; m.high = m.low = first.y0; m.gh = glyphH; }
  m.rtW = areaW; m.rtH = areaH; m.bbW = bbW; m.bbH = bbH; m.direct = !areaRt; m.x = area.x0; m.y = area.y0; m.x1 = area.x1; m.y1 = area.y1; m.topped = batched; m.top = batchTop; m.grows = m.grows || (adds.on && adds.grows);
  m.left = (std::min)(m.left, first.x0); m.right = (std::max)(m.right, first.x0); m.high = (std::min)(m.high, first.y0); m.low = (std::max)(m.low, first.y0);
  for (auto &g : groups) if (g.second.prevFrame + 2 >= frameNo && LearnedAtlas(g.second.tex) && g.second.rtW == areaW && g.second.rtH == areaH && m.sheets.size() < 12) m.sheets.insert({ g.second.tw, g.second.th });
  if (m.sheets.empty()) return; char b[400]; std::string s;
  snprintf(b, sizeof b, "v=1 rt=%u,%u,%u bb=%u,%u area=%.0f,%.0f,%.0f,%.0f gh=%.1f from=%.0f,%.0f,%.0f,%.0f tex=", m.rtW, m.rtH, m.direct ? 1u : 0u, m.bbW, m.bbH, m.x, m.y, m.x1 - m.x, m.y1 - m.y, m.gh, m.left, m.right, m.high, m.low); s = b;
  bool one = true; for (auto &t : m.sheets) { s += (one ? "" : ";") + std::to_string(t.first) + "x" + std::to_string(t.second); one = false; }
  if (m.topped) { snprintf(b, sizeof b, " top=%.0f", m.top); s += b; } if (m.grows) s += " pg=1";
  if (s != memSaid) { memSaid = s; if (emit) emit("ToMe_GPUHIDE known " + s); }
 }
 static long long CellKey(const Quad &x) { return ((long long)(int)(x.x0 * 0.5f) << 44) ^ ((long long)(int)(x.y0 * 0.5f) << 30) ^ ((long long)(int)(x.u0 * 4096) << 15) ^ (long long)(int)(x.v0 * 4096); }
 /* OPT holdKnown (2027-01-01, a start of a game whose text was found before): the text hooks hand the first sentence over a moment after the game began to
    draw it, and until then it stood there. Before the first LINE of a start, what Adopt would take for the text is kept out for HoldMs at
    most; the sentence comes and it stays out, or it does not and it is the game's. Three times in a start, no more: a title may look like the text.
    2027-01-02 (うたわれるもの, from the beginning: on the screen for 0.3 s): a sentence that is typed is handed over when it is complete, so the moment
    counts from its last new character (heldMost: as many as any frame had). COMING 1: a text hook has the first sentence and has not handed it over
    (it waits for the end of it, 0.5 s; 3 s on a busy PC): kept out until COMING 0 and the moment after, ComingMs at most */
 static const unsigned ComingMs = 6000; unsigned comingAt = 0; void Coming(bool on, unsigned now) { comingAt = on ? (now ? now : 1) : 0; }
 bool holdKnown = false; unsigned heldAt = 0, heldLast = 0, heldTimes = 0, heldFrame = 0; size_t heldNow = 0, heldMost = 0;
 void HoldKnown(const std::vector<Quad> &q, unsigned tw, unsigned th, void *rt, unsigned rtW, unsigned rtH, unsigned now, std::vector<int> &drop) {
  if (!holdKnown || !remember || !kept || learned || lineAt || readOnly || bodyRecheck || texRt) return;
  if (rtW != mem.rtW || rtH != mem.rtH || bbW != mem.bbW || bbH != mem.bbH || mem.direct != !rt || !mem.sheets.count({ tw, th })) return;
  auto tall = [&](const Quad &x) { return GlyphLike(x, tw, th) && std::fabs((x.y1 - x.y0) - mem.gh) <= (std::max)(1.5f, mem.gh * 0.08f); };
  const bool up = heldAt && now - heldLast < 200, anyRow = adds.on && mem.grows; // a letter of a text that is being held already need not be its first
  if (!up && std::none_of(q.begin(), q.end(), [&](const Quad &x) { return tall(x) && x.x0 >= mem.left - mem.gh * 0.6f && x.x0 <= mem.right + mem.gh * 0.6f && (anyRow || (x.y0 >= mem.high - 2 && x.y0 <= mem.low + 2)); })) return;
  auto inside = [&](const Quad &x) { return x.x0 >= mem.left - mem.gh && (anyRow || (x.y0 >= mem.y && x.y1 <= mem.y1)); };
  typename Adds::Call c; const bool read = adds.on && adds.Read(q, tw, th, c); std::vector<int> mine;
  for (size_t i = 0; i < q.size(); i++) if (inside(q[i]) && (tall(q[i]) || (read && c.part[i] >= 0))) mine.push_back((int)i);
  if (mine.empty()) return; const bool coming = comingAt && now - comingAt < ComingMs; if (!up) { if (heldTimes >= 3 && !coming) return; heldTimes++; heldAt = now; heldNow = heldMost = 0; } heldLast = now;
  if (heldFrame != frameNo) { heldFrame = frameNo; heldNow = 0; } heldNow += mine.size(); if (heldNow > heldMost) { heldMost = heldNow; heldAt = now; } if (coming) heldAt = now;
  if (now - heldAt < Adds::HoldMs) drop = mine;
 }
 /* OPT ink (2027-01-01, dark letters in a near-white box drawn white by the reader): the colour the game gives its letters with the draw itself. A letter is drawn
    several times (shadow, outline, the letter on top): the last one counts. White says nothing: the sheet or a shader may hold the colour then */
 struct Inked { Rect r; unsigned col; void *rt; unsigned a; }; bool ink = false; std::vector<Inked> inks; unsigned inkFrame = 0;
 void Ink(const std::vector<Quad> &q, unsigned tw, unsigned th, void *rt) {
  if (!ink) return; if (inkFrame != frameNo) { inks.clear(); inkFrame = frameNo; }
  for (auto &x : q) if (x.hasCol && (x.col >> 24) >= 16 && inks.size() < 8192 && GlyphLike(x, tw, th)) inks.push_back(Inked{ Rect{ x.x0, x.y0, x.x1, x.y1 }, x.col & 0xffffff, rt, x.col >> 24 }); }
 // white: the letters were found, and they are white
 bool InkOf(void *rt, const std::vector<Rect> &at, unsigned &out, bool *white = nullptr, unsigned *solid = nullptr) const {
  if (!ink || inkFrame + 1 < frameNo) return false; std::map<unsigned, int> count, alpha; int of = 0;
  for (auto &r : at) { const float cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, w = r.x1 - r.x0, h = r.y1 - r.y0; for (size_t i = inks.size(); i-- > 0;) { const Rect &k = inks[i].r; if (inks[i].rt != rt || std::fabs((k.x0 + k.x1) / 2 - cx) > w * 0.35f || std::fabs((k.y0 + k.y1) / 2 - cy) > h * 0.35f) continue; count[inks[i].col]++; alpha[inks[i].a]++; of++; break; } }
  if (solid) { *solid = 0; for (auto &a : alpha) if (a.second * 2 > of) *solid = (a.first * 100 + 127) / 255; }
  for (auto &c : count) if (c.second * 2 > of && of * 2 >= (int)at.size()) { const unsigned v = c.first; if ((v & 255) >= 0xf0 && (v >> 8 & 255) >= 0xf0 && (v >> 16) >= 0xf0) { if (white) *white = true; return false; } out = v; return true; }
  return false; }
 /* A game that fades its sentence in draws it all but clear at first, and that is when it is told. Its colour comes a few frames later:
    the same report is said once more with it, and a sentence told again while it is clear keeps the colour it had. */
 struct LateInk { unsigned line; unsigned at; void *rt; std::vector<Rect> cells; std::string head, tail; } late = {}; struct { unsigned line = 0, col = 0; } inked;
 void TellLateInk(unsigned now) {
  if (!late.line) return; if (!ink || late.line != seq || readOnly || now - late.at > 2000) { late.line = 0; return; }
  unsigned col = 0; bool white = false; if (!InkOf(late.rt, late.cells, col, &white)) { if (white) late.line = 0; return; } late.line = 0; inked.line = seq; inked.col = col;
  char x[32]; snprintf(x, sizeof x, " color=%06x", col); if (emit) emit(late.head + x + late.tail); }
 // is this draw the text's, from a sheet not known yet
 void Adopt(void *tex, unsigned tw, unsigned th, void *rt, unsigned rtW, unsigned rtH, const std::vector<Quad> &q, unsigned now) {
  if (!remember || bodyRecheck || readOnly || texRt || !(learned || kept) || !Armed(now) || LearnedAtlas(tex) || labelTex.count(tex)) return;
  if (rtW != mem.rtW || rtH != mem.rtH || bbW != mem.bbW || bbH != mem.bbH || mem.direct != !rt || !mem.sheets.count({ tw, th })) return;
  auto g = groups.find(GroupKey(rt, tex)); bool ours = false, begins = false; const bool anyRow = adds.on && mem.grows, held = !learned && heldAt && (int)(lineAt - heldLast) < 200 && heldLast - heldAt < Adds::HoldMs; // the one that was being held
  for (auto &x : q) {
   if (!GlyphLike(x, tw, th) || std::fabs((x.y1 - x.y0) - mem.gh) > (std::max)(1.5f, mem.gh * 0.08f)) continue;
   if (!held && g != groups.end()) { auto it = g->second.keys.find(CellKey(x)); if (it != g->second.keys.end() && (int)(it->second.firstAt - (lineAt - 3000)) < 0) continue; }
   if (x.x0 >= mem.left - mem.gh * 0.6f && x.x0 <= mem.right + mem.gh * 0.6f && (anyRow || (x.y0 >= mem.high - 2 && x.y0 <= mem.low + 2))) { ours = begins = true; break; }
   if (learned && rt == areaRt) for (const std::vector<Rect> *v : { &rowsNow, &rowsBefore }) for (auto &r : *v) if (std::fabs(r.y0 - x.y0) <= 1 && std::fabs(r.y1 - x.y1) <= 1 && x.x0 > r.x0 - mem.gh * 2 && x.x0 < r.x1 + mem.gh * 2) ours = true;
  }
  if (!ours) return;
  if (!learned) { learned = adopted = true; kept = false; areaTraced = false; areaW = rtW; areaH = rtH; glyphH = mem.gh; learnedSeq = seq; learnedGlyphs = 0; area = Rect{ mem.x, mem.y, mem.x1, mem.y1 }; if (drawBatches && mem.topped) { batched = true; batchTop = mem.top; } if (anyRow) adds.grows = true; grewAt = now; if (log) log("KNOWN taken over"); }
  if (begins) areaRt = rt;
  atlases.insert(GroupKey(nullptr, tex));
 }
 // the line stands still and was never matched where an earlier start had it
 bool Refuted(unsigned now) {
  if (!adopted) return false; if (reported) { adopted = false; return false; }
  if (now - lineAt < 1500 || now - grewAt < 1000) return false;
  /* a save being loaded hands its page over in several texts; that they did not add up to the page says nothing about where the text stands. The
     sentences after it do: one of them by itself has to hold */
  if (adds.on && mem.grows && adds.want.size() > 1 && seq - learnedSeq < 6) return false;
  adopted = learned = batched = false; adds.grows = false; adds.page.clear(); adds.said.clear(); atlases.clear(); hitSent = hiddenSent = false; areaRt = nullptr; areaW = areaH = 0; mem = Memory(); memSaid.clear(); if (emit) emit("ToMe_GPUHIDE known none"); return true;
 }
 /* OPT pageAdds (GlyphPageAdds.h): a page drawn whole on every frame whose sentences stay while the next one is added at its end. Every
    sentence is found on its own characters; once a page was seen to grow, only what a sentence was found for is left out. */
 using Adds = PageAdds<Rect>; Adds adds; typename Adds::Call pageCall; unsigned pageCallFrame = 0; long long pageCallKey = 0;
 struct Candidate { typename Adds::Call call; unsigned frame, bornAt, order; };
 std::map<long long, Candidate> firstCalls; // before the text's place is known: each group's fullest draw call of its latest frame
 void SetPageAdds(bool enabled) { if (adds.on == enabled) return; adds.on = enabled; adds.Reset(); firstCalls.clear(); pageCallFrame = 0; }
 // per quad: 0 = the rules below decide, 1 = stays, 2 = left out, 3 = a character of the text however small it is
 void PageDraw(const std::vector<Quad> &q, void *tex, unsigned tw, unsigned th, void *rt, long long gk, unsigned now, std::vector<char> &verdict) {
  if (adds.on && adds.grows && !bodyRecheck && !texRt && learned && rt == areaRt && !LearnedAtlas(tex) && q.size() > 0 && std::all_of(q.begin(), q.end(), [&](const Quad &x) { return adds.Ruby(Rect{ x.x0, x.y0, x.x1, x.y1 }, now) || (x.x1 - x.x0 < 1 && x.y1 - x.y0 < 1); })) { verdict.assign(q.size(), 2); return; }
  if (!adds.on || bodyRecheck || texRt || (learned ? rt != areaRt || !LearnedAtlas(tex) : q.size() < 2)) return; typename Adds::Call c; if (!adds.Read(q, tw, th, c)) return;
  if (!learned) {
   if (firstCalls.size() > 64) firstCalls.clear(); auto it = firstCalls.find(gk); if (it == firstCalls.end()) { firstCalls[gk] = Candidate{ std::move(c), frameNo, now, batchNo }; return; }
   Candidate &k = it->second; if (k.frame == frameNo && c.chars.size() < k.call.chars.size()) return;
   const unsigned born = k.call.cells == c.cells ? k.bornAt : now; k = Candidate{ std::move(c), frameNo, born, batchNo }; return; }
  if (!adds.grows && std::none_of(c.chars.begin(), c.chars.end(), [&](const Rect &r) { return BodyInBand(r); })) return;
  if (adds.grows) { const auto out = adds.Verdict(c, now); verdict.assign(q.size(), 1); for (size_t i = 0; i < q.size(); i++) if (c.part[i] >= 0 && out[c.part[i]]) verdict[i] = 2; }
  else if (adds.uneven || adds.joined) { verdict.assign(q.size(), 0); for (size_t i = 0; i < q.size(); i++) if (c.part[i] >= 0) verdict[i] = adds.Own(c, c.part[i]) ? 1 : adds.uneven ? 3 : 0; }
  if (pageCallFrame != frameNo || c.chars.size() >= pageCall.chars.size()) { pageCall = std::move(c); pageCallFrame = frameNo; pageCallKey = gk; }
 }
 /* 2027-01-02 (a visual novel that dims what has been read): the next sentence comes and the game gives the ones above another colour, or lets
    the picture show through them, by and by. The same report once more when that has stood still for a moment */
 unsigned LookOf(void *rt, const std::vector<Rect> &at) const { unsigned col = 0, solid = 0; bool white = false; if (!InkOf(rt, at, col, &white, &solid) && !white) return 0; return !solid ? 0 : solid << 24 | (white ? 0xffffff : col); }
 template <class SaidT> void Dimmed(const Group &g, SaidT &s) {
  if (!ink || readOnly || s.seq == seq || frameNo % 6) return; float em = 0; const std::vector<Rect> cells = adds.Cells(s, em); const unsigned look = LookOf(g.rt, cells);
  if (!look || look == s.look) { s.next = 0; return; } if (look != s.next) { s.next = look; s.nextAt = frameNow; return; } if (frameNow - s.nextAt < 150) return;
  if (Say(g, s.seq, s.text, true, cells, em, true)) { s.look = look; s.next = 0; } }
 // the sentences of the page, each told once and again when the hide went on or off
 void PageTell() {
  auto at = groups.find(adds.key); if (at == groups.end()) return; const int hidden = readOnly ? 0 : 1;
  for (auto &s : adds.said) { if (s.hidden == hidden) { Dimmed(at->second, s); continue; }
   if (s.seq == seq) { if (hidden) Hit(s.text.size()); std::vector<Rect> cs; for (size_t i = 0; i < s.count; i++) if (adds.page[s.from + i].line > 0) cs.push_back(adds.page[s.from + i].r); reported = false; Report(at->second, cs); if (reported) s.hidden = hidden; }
   else { float em = 0; const std::vector<Rect> cells = adds.Cells(s, em); const unsigned look = LookOf(at->second.rt, cells); if (Say(at->second, s.seq, s.text, hidden != 0, cells, em, true)) { s.hidden = hidden; s.look = look ? look : 0x64ffffff; } } }
 }
 /* what the rules above did not find on a page that has not grown yet: the first sentence of a session, one whose small letters are not as
    tall as the others */
 void PageFirst(unsigned now) {
  if (reported && hiddenSent == (hitSent && !readOnly)) return;
  if (learned) { if (adds.said.empty() || adds.said.back().seq != seq) return; auto at = groups.find(adds.key); if (at == groups.end()) return; const auto &s = adds.said.back(); std::vector<Rect> cs; for (size_t i = 0; i < s.count; i++) if (adds.page[s.from + i].line > 0) cs.push_back(adds.page[s.from + i].r); if (drawBatches) TextTop(cs); Report(at->second, cs); return; }
  const typename std::map<long long, Candidate>::value_type *best = nullptr; bool bestMapped = false;
  for (auto &k : firstCalls) { const Candidate &c = k.second; if (c.frame != frameNo - 1 || c.call.chars.size() != n || (int)(c.bornAt - (lineAt - 3000)) < 0) continue; auto at = groups.find(k.first); if (at == groups.end()) continue;
   Adds one; one.on = true; one.Sync(c.call, k.first, now); unsigned proof = 0; if (!one.Fits(text, 0, n, proof) || (n < 8 && !Repeats(text, c.call.cells))) continue;
   Rect r = c.call.chars[0]; const bool mapped = ToScreen(at->second.rt, at->second.rtW, at->second.rtH, r); if (!best || mapped > bestMapped || (mapped == bestMapped && c.order > best->second.order)) { best = &k; bestMapped = mapped; } }
  if (!best) return; Group &g = groups[best->first]; const std::vector<Rect> cs = best->second.call.chars; const float h = best->second.call.height;
  adds.Sync(best->second.call, best->first, now); adds.Claim(now); if (drawBatches) TextTop(cs); Report(g, cs); glyphH = h; firstCalls.clear();
 }
 // a short text says something about a run of glyphs only by a letter that comes twice
 static bool Repeats(const std::wstring &t, const std::vector<long long> &cells) { for (size_t i = 0; i < t.size(); i++) for (size_t k = i + 1; k < t.size(); k++) if (t[i] == t[k] && cells[i] == cells[k]) return true; return false; }
 using BodyStrategy = CmvsBodyStrategy<OrderedGlyphLearner>;
 BodyStrategy cmvs;

 typename BodyStrategy::Frame CmvsFrame() const {
  return {bodyRecheck && !readOnly, learned, areaTraced, hitSent, hiddenSent, reported,
          frameNo, bbW, bbH, seq, n, lineAt, prevLineAt, cmvs.bodyReportAt,
          areaRt, areaW, areaH, glyphH, area, blankAt, lastRects, earlierRects};
 }
 // line
 std::vector<bool> blankAt; unsigned nb = 0; // the line with its interior blanks (engines that draw a blank glyph for a space)
 /* 2026-11-20 (CHAOS;CHILD: a page keeps its earlier lines while the next one types out): the places the earlier lines of the page
    were matched on, and when; their glyphs are never the new line's (they made a typed-out line look complete, and the line was
    hidden and placed on the earlier line's glyphs: its own last row stayed visible) */
 std::vector<Rect> lastRects, earlierRects; std::set<std::pair<long long, long long>> lastKeys, earlierKeys; unsigned frameNow = 0;
 unsigned nameN = 0; std::wstring text, toldTwice; unsigned n = 0, seq = 0, lineAt = 0, prevLineAt = 0, armedUntil = 0; bool reported = false, hitSent = false, hiddenSent = false; unsigned hiddenQuads = 0;
 // learned
 bool learned = false, areaTraced = false; void *areaRt = nullptr; unsigned areaW = 0, areaH = 0; Rect area{}; std::set<long long> atlases; unsigned learnedSeq = 0; float glyphH = 0;
 size_t learnedGlyphs = 0;
 std::map<void *, unsigned> texFirst; // texture -> first time a glyph quad used it
 std::map<long long, Group> groups; unsigned frameNo = 0, bbW = 0, bbH = 0;
 std::map<void *, std::pair<Rect, Rect>> rtMap; // rt texture -> (uv rect, screen rect)

 // one group per (render target, texture): two atlases of the same size (glyph sheet and UI sheet) never mix
 long long GroupKey(void *rt, void *tex) const { return GroupOrder::operator()(rt, tex); }
 bool LearnedAtlas(void *tex) const { return atlases.count(GroupKey(nullptr, tex)) > 0; }
 // a glyph sheet made for one line is sized to that line (e.g. 76 x 88), unlike UI / font atlases (powers of two)
 static bool LineSized(unsigned w, unsigned h) { auto p2 = [](unsigned v) { return v && !(v & (v - 1)); }; return !(p2(w) && p2(h)) && w * h <= 1024u * 256u; }
 bool Armed(unsigned now) const { return n > 0 && (int)(armedUntil - now) > 0; }
 /* 2026-11-21 (owner, CHAOS;CHILD centred narration: near the end of a page the previous line showed again under MeguLit's):
    the game draws the whole page once more (earlier lines + the current one) from a texture the learner has not seen, so
    neither the learned atlas nor the fresh-sheet rule hid it. A line that is the page so far (it ends with the line before
    and is longer) is a redraw: for RedrawMs glyph-height quads in the learned area of a target of the learned size are
    hidden whatever their texture. */
 static const unsigned RedrawMs = 3000; unsigned redrawUntil = 0;
 /* 2026-11-21 (owner, STEINS;GATE r25: the game's own furigana 「な」「き」 showed over MeguLit's text): a ruby glyph is about half
    the body height, so the glyph-height rule (+-20 %) never hid it. A quad 0.35-0.65 of the learned height whose box overlaps a
    body glyph of the current or an earlier line horizontally and sits right on top of it (bottom within 0.15..0.7 body heights
    above the body's top edge, or overlapping it a little) is that glyph's ruby. */
 bool RubySized(float h) const { return glyphH > 0 && h >= glyphH * 0.35f && h <= glyphH * 0.65f; }
 bool RubyOver(const Rect &q) const {
  for (const std::vector<Rect> *v : { &lastRects, &earlierRects }) for (auto &b : *v) {
   float bh = b.y1 - b.y0; if (bh <= 0) continue;
   bool across = q.x1 > b.x0 - bh * 0.25f && q.x0 < b.x1 + bh * 0.25f; float gap = b.y0 - q.y1;
   if (across && gap >= -bh * 0.15f && gap <= bh * 0.7f) return true; }
  return false; }
 static bool PageRedraw(const std::wstring &now, const std::wstring &before) { return before.size() >= 2 && now.size() > before.size() && now.compare(now.size() - before.size(), before.size(), before) == 0; }

 /* Some hooks hand a sentence over twice in one go (the engine lays it out for the page and again for its log): "X    X".
    The line is X: counted twice, a line had room for twice its characters and took the next sentences' places, so the
    reader's Japanese stayed a sentence or three behind and ended with half a sentence again (2026-11-15, みにくいモジカの子).
    Only with a gap of two or more blanks between the halves: a word that repeats itself (ぶよぶよ) is not a doubled line. */
 static std::wstring Undouble(const std::wstring &t) {
  std::wstring s; std::vector<size_t> at; for (size_t i = 0; i < t.size(); i++) if (!Blank(t[i])) { s += t[i]; at.push_back(i); }
  size_t h = s.size() / 2; if (s.size() < 4 || s.size() % 2 || s.compare(0, h, s, h, h) != 0) return t;
  if (at[h] - at[h - 1] < 3) return t; // fewer than two blanks between the halves
  return t.substr(0, at[h - 1] + 1);
 }
 bool again = false; // AGAIN: the next LINE is the game's own word, not the bridge keeping the line armed
 void Line(const std::wstring &raw, unsigned now) {
  /* 2026-11-20 (CHAOS;CHILD: every voiced line stayed unplaced): a speaker tag the hook puts before the line (【大谷】, LunaHook's
     MAGES reader and others) is not drawn in the text box (the name has its own plate): the line is the text after it. A game
     that does draw it inline still matches (Match: the tag's glyphs first, then the line). */
  std::wstring body = raw; nameN = 0;
  { size_t a = 0; while (a < body.size() && Blank(body[a])) a++; if (a < body.size() && body[a] == L'\u3010') { size_t c = body.find(L'\u3011', a); if (c != std::wstring::npos && c - a >= 2 && c - a <= 17 && c + 1 < body.size()) { for (size_t k = a; k <= c; k++) if (!Blank(body[k])) nameN++; body = body.substr(c + 1); } } }
  const std::wstring t = Undouble(body);
  std::wstring s; for (wchar_t c : t) if (!Blank(c)) s += c; if (s.empty()) return;
  /* the same line again (re-read): keep its state. 2026-12-26 (back to the title and on from there: the page opened on the very sentence it was
     left on, its letters from other cells of the sheet, and it stayed the game's own): handed over anew after its box was put away, it is written anew */
  const bool redone = again && boxAway; again = false;
  if ((s == text || s == toldTwice) && Armed(now)) { armedUntil = now + 60000; if (!redone) return; boxText = s; lineCells.clear(); lastCells.clear(); otherText = false; }
  redrawUntil = learned && PageRedraw(s, text) ? now + RedrawMs : 0;
  { size_t a = 0, b = t.size(); while (a < b && Blank(t[a])) a++; while (b > a && Blank(t[b - 1])) b--; blankAt.clear(); nb = 0;
    for (size_t i = a; i < b; i++) { if (t[i] == L'\n' || t[i] == L'\r' || t[i] == 0x1F) continue; bool bl = Blank(t[i]); blankAt.push_back(bl); if (bl) nb++; } }
  prevLineAt = lineAt; text = s; toldTwice.clear(); n = (unsigned)s.size(); seq++; lineAt = now; armedUntil = now + 60000; reported = hitSent = hiddenSent = false; hiddenQuads = 0;
  if (!lastKeys.empty()) { earlierRects.insert(earlierRects.end(), lastRects.begin(), lastRects.end()); earlierKeys.insert(lastKeys.begin(), lastKeys.end()); if (earlierRects.size() > 512 || earlierKeys.size() > 1024) { earlierRects.clear(); earlierKeys.clear(); } lastRects.clear(); lastKeys.clear(); }
  PageLineAdd(t, n, now); adds.Line(s, seq, now, redone);
  if (log) log("LINE seq=%u n=%u", seq, n);
 }
 void Off() { n = 0; armedUntil = 0; adds.want.clear(); for (auto &s : adds.said) s.hidden = -1; /* told again once the hide is back */ PageOff(); if (log) log("OFF"); }

 // A draw onto the back buffer that samples a render-target texture: remember where that texture lands on screen.
 void Composite(void *tex, const std::vector<Quad> &q) {
  if (q.empty()) return; Quad b = q[0]; for (auto &x : q) { b.x0 = (std::min)(b.x0, x.x0); b.y0 = (std::min)(b.y0, x.y0); b.x1 = (std::max)(b.x1, x.x1); b.y1 = (std::max)(b.y1, x.y1); b.u0 = (std::min)(b.u0, x.u0); b.v0 = (std::min)(b.v0, x.v0); b.u1 = (std::max)(b.u1, x.u1); b.v1 = (std::max)(b.v1, x.v1); }
  if (b.u1 - b.u0 < 0.05f || b.v1 - b.v0 < 0.05f) return; rtMap[tex] = std::make_pair(Rect{ b.u0, b.v0, b.u1, b.v1 }, Rect{ b.x0, b.y0, b.x1, b.y1 });
 }
 /* OPT targetMap (2026-12-25, an OpenGL game that draws its text into one picture, that one into a second, and only the last into the
    window: no line ever had a place). One step of that way: the part of the picture `src` (pixels from its lower edge, top = the v at the
    destination's top edge) and where it lands in `dst` (null: the window), whose own height is dstH. */
 std::map<void *, std::vector<PictureHop>> hops;
 void AddHop(void *src, PictureHop h) {
  h.frame = frameNo; if (std::fabs(h.right - h.left) < 64 || std::fabs(h.top - h.bottom) < 64 || h.x1 - h.x0 < 1 || h.y1 - h.y0 < 1) return;
  if (hops.size() > 256) hops.clear(); auto &v = hops[src]; v.erase(std::remove_if(v.begin(), v.end(), [&](const PictureHop &o) { return h.frame - o.frame > 2; }), v.end());
  auto size = [](const PictureHop &o) { return (o.x1 - o.x0) * (o.y1 - o.y0); };
  for (auto &o : v) if (o.dst == h.dst) { if (o.frame != h.frame || size(h) >= size(o)) o = h; return; } if (v.size() < 16) v.push_back(h); }
 // straight to the window when the picture goes there, else by the way that covers the most of the next one
 bool Through(void *rt, unsigned height, Rect &r, int depth) const {
  if (!rt) return true; auto it = hops.find(rt); if (it == hops.end() || !depth || !height) return false; std::vector<const PictureHop *> way; for (auto &h : it->second) if (frameNo - h.frame <= 3) way.push_back(&h);
  std::stable_sort(way.begin(), way.end(), [](const PictureHop *a, const PictureHop *b) { if (!a->dst != !b->dst) return !a->dst; return (a->x1 - a->x0) * (a->y1 - a->y0) > (b->x1 - b->x0) * (b->y1 - b->y0); });
  for (const PictureHop *h : way) { auto mx = [&](float x) { return h->x0 + (x - h->left) / (h->right - h->left) * (h->x1 - h->x0); }; auto my = [&](float y) { return h->y0 + (height - y - h->top) / (h->bottom - h->top) * (h->y1 - h->y0); };
   Rect o{ mx(r.x0), my(r.y0), mx(r.x1), my(r.y1) }; if (o.x0 > o.x1) std::swap(o.x0, o.x1); if (o.y0 > o.y1) std::swap(o.y0, o.y1); if (Through(h->dst, h->dstH, o, depth - 1)) { r = o; return true; } }
  return false; }
 bool ToScreen(void *rt, unsigned rtW, unsigned rtH, Rect &r) const {
  if (!rt) return true;
  if (rtW && rtW == bbW && rtH == bbH) return true; // a full-screen composition target: same pixels as the back buffer
  auto it = rtMap.find(rt); if (it == rtMap.end() || !rtW || !rtH) return Through(rt, rtH, r, 6); const Rect &uv = it->second.first, &sc = it->second.second;
  auto mx = [&](float x) { return sc.x0 + (x / rtW - uv.x0) / (uv.x1 - uv.x0) * (sc.x1 - sc.x0); }; auto my = [&](float y) { return sc.y0 + (y / rtH - uv.y0) / (uv.y1 - uv.y0) * (sc.y1 - sc.y0); };
  r = Rect{ mx(r.x0), my(r.y0), mx(r.x1), my(r.y1) }; return true;
 }


 /* ---- Page model (2026-11-15, 沙耶の唄 NVL; docs/hide-layers.md "Layer 4, page model") --------------------------------
    Engines that redraw the whole page (old sentences + the new one) every frame from small per-page glyph sheets
    (LineSized textures): the text stays the game's own layout, so every character keeps its real place, width and row.
    Every glyph place of the page is tracked; a LINE claims the places that appear for it (the hook delivers the text a
    moment after the game started typing: places up to 3 s older are its own, at most n). Claimed places are left out
    of every draw while armed. New places keep their pixels until a LINE claims them, so a font-height match alone
    cannot hide a menu, backlog or page shown by loading a save. The page is
    reported whole (ToMe_PAGE: every line's text and its places in reading order) whenever it changes; places that stop
    being drawn while others stay are a page turn (lines forgotten), all places gone is "asleep" (text window hidden, a
    title screen): the same places drawn again wake the page with its lines. */
 struct PPos { Rect r; unsigned firstAt, lastFrame, bornFrame; int line; bool opt; }; // line: -1 pending, -2 the game's own, else PLine id
 struct PLine { int id; unsigned n; std::string text; unsigned at, claimed, sep; std::vector<bool> mask; unsigned nb; unsigned lastAt; Rect last; }; // mask: the line's characters, true = blank
 std::vector<PPos> ppos; std::map<long long, int> pkey; std::vector<PLine> plines; int plineId = 0;
 bool texRt = false; // set by the caller before Draw: the sampled texture is a render target
 /* a calibration saved by an earlier run (bridge PRESET): the page's glyph height */
 void Preset(float gh, unsigned w, unsigned h) { if (gh >= 4 && gh <= 160 && pageH <= 0) { pageH = gh; if (log) log("PRESET gh=%.1f rt=%ux%u", gh, w, h); } }
 bool pageBlankQuads = false; // learned: the engine draws a glyph for a blank (a line had more places than characters)
 bool pageArmed = false, pageOn = false, pageAsleep = false, pageDirty = false; float pageH = 0; unsigned pageSentAt = 0; std::string pageSent;
 std::map<int, unsigned> pageHist; std::set<void *> sheetNow, sheetPrev; void *pageRt = nullptr; unsigned pageRtW = 0, pageRtH = 0;
 static std::string Utf8(const std::wstring &text) { std::string u; for (size_t i = 0; i < text.size(); i++) { unsigned c = text[i]; if (c >= 0xD800 && c < 0xDC00 && i + 1 < text.size()) { c = 0x10000 + ((c - 0xD800) << 10) + (text[++i] - 0xDC00); u += (char)(0xF0 | (c >> 18)); u += (char)(0x80 | ((c >> 12) & 63)); u += (char)(0x80 | ((c >> 6) & 63)); u += (char)(0x80 | (c & 63)); } else if (c < 0x80) u += (char)c; else if (c < 0x800) { u += (char)(0xC0 | (c >> 6)); u += (char)(0x80 | (c & 63)); } else { u += (char)(0xE0 | (c >> 12)); u += (char)(0x80 | ((c >> 6) & 63)); u += (char)(0x80 | (c & 63)); } } return u; }
 static long long PageKey(float x0, float y0) { return ((long long)(int)(x0 * 0.5f) << 32) ^ (long long)(unsigned)(int)(y0 * 0.5f); }
 void PageLineAdd(const std::wstring &t, unsigned count, unsigned now) {
  std::wstring c; for (wchar_t ch : t) c += (ch == L'\t' || ch == L'\n' || ch == L'\r') ? L' ' : ch;
  if (plines.size() >= 64) { int gone = plines.front().id; plines.erase(plines.begin()); for (auto &p : ppos) if (p.line == gone) p.line = -2; }
  /* the line's characters with every blank but the trailing ones (leading indentation and blank rows are glyphs too in engines that draw blanks) */
  std::vector<bool> mask; unsigned blanks = 0; { size_t b = t.size(); while (b > 0 && Blank(t[b - 1])) b--; for (size_t i = 0; i < b; i++) { if (t[i] == L'\n' || t[i] == L'\r' || t[i] == 0x1F) continue; bool bl = Blank(t[i]); mask.push_back(bl); if (bl) blanks++; } }
  plines.push_back(PLine{ ++plineId, count, Utf8(c), now, 0, 0, mask, blanks, 0, Rect{} }); pageArmed = true; pageDirty = true;
 }
 void PageOff() { if (!pageArmed && plines.empty()) return; pageArmed = false; plines.clear(); for (auto &p : ppos) p.line = -2; pageDirty = true; }
 int PageFind(const Rect &r, unsigned now) {
  long long k = PageKey(r.x0, r.y0); auto it = pkey.find(k); if (it != pkey.end()) return it->second;
  float w = r.x1 - r.x0, h = r.y1 - r.y0;
  for (size_t i = 0; i < ppos.size(); i++) { const Rect &o = ppos[i].r; if (std::fabs(o.x0 - r.x0) < 0.4f * (std::min)(o.x1 - o.x0, w) && std::fabs(o.y0 - r.y0) < 0.4f * h) { pkey[k] = (int)i; return (int)i; } }
  if (ppos.size() >= 4096) { ppos.clear(); pkey.clear(); for (auto &l : plines) l.claimed = 0; }
  ppos.push_back(PPos{ r, now, frameNo, frameNo, -1, true }); pkey[k] = (int)ppos.size() - 1; return (int)ppos.size() - 1;
 }
 bool PageHidden(const PPos &p) const { if (!pageArmed || readOnly) return false; return p.line >= 0; }
 bool PageAnyClaim() const { if (!pageArmed || readOnly) return false; for (auto &l : plines) if (l.claimed) return true; return false; }
 // a page quad: handled here (true) with *leave = leave it out
 bool PageQuad(const Quad &x, void *tex, unsigned tw, unsigned th, void *rt, unsigned rtW, unsigned rtH, unsigned now, bool *leave) {
  *leave = false; if (!texRt || tw * th > 1024u * 1024u) return false; // a glyph sheet the game renders at run time (a render target sampled cell by cell)
  float h = x.y1 - x.y0; pageHist[(int)(h + 0.5f)]++;
  if (pageH <= 0) return false;
  if (std::fabs(h - pageH) <= 1.5f) {
   if (!pageRtW) { pageRt = rt; pageRtW = rtW; pageRtH = rtH; }
   sheetNow.insert(tex);
   // Another target has no confirmed character correspondence yet.
   if (rtW != pageRtW || rtH != pageRtH) return false;
   int i = PageFind(Rect{ x.x0, x.y0, x.x1, x.y1 }, now); PPos &p = ppos[i];
   p.lastFrame = frameNo; if (p.r.x1 - p.r.x0 < x.x1 - x.x0 - 0.5f && std::fabs(p.r.x0 - x.x0) < 1.5f) p.r = Rect{ x.x0, x.y0, x.x1, x.y1 };
   *leave = PageHidden(p); return true;
  }
  // another size from a page sheet (ruby, an outline pass): follows the character under / next to it
  if (!sheetNow.count(tex) && !sheetPrev.count(tex)) return false;
  if (!pageArmed || readOnly) return true;
  float cx = (x.x0 + x.x1) / 2; const PPos *best = nullptr; float bd = 1e30f;
  for (auto &p : ppos) { if (p.lastFrame + 2 < frameNo) continue; if (cx < p.r.x0 - pageH || cx > p.r.x1 + pageH) continue; float d = std::fabs((p.r.y0 + p.r.y1) / 2 - (x.y0 + x.y1) / 2) + std::fabs((p.r.x0 + p.r.x1) / 2 - cx) * 0.25f; if (d < bd) { bd = d; best = &p; } }
  *leave = best && bd < pageH * 1.6f && PageHidden(*best);
  return true;
 }
 /* The line's places in reading order: rows top to bottom (a place within half a height of the row's first place), left
    to right. Returns true when the first row is a paragraph place: engines draw a (blank) glyph of their own on the empty
    row between two sentences; it is the line's only place on a row that is not full, with the text starting on a later
    row. It stays hidden with the line and is not one of its characters. */
 bool PageRows(const PLine &l, std::vector<std::vector<Rect>> &rows) const {
  std::vector<Rect> v; float right = 0; for (auto &p : ppos) { if (p.line == l.id) v.push_back(p.r); if (p.lastFrame + 2 >= frameNo) right = (std::max)(right, p.r.x1); }
  std::sort(v.begin(), v.end(), [](const Rect &a, const Rect &b) { return a.y0 < b.y0; });
  rows.clear(); for (auto &r : v) { if (!rows.empty() && std::fabs(r.y0 - rows.back()[0].y0) < (r.y1 - r.y0) * 0.5f) rows.back().push_back(r); else rows.push_back({ r }); }
  for (auto &row : rows) std::sort(row.begin(), row.end(), [](const Rect &a, const Rect &b) { return a.x0 < b.x0; });
  return false;
 }
 /* The places of the line's characters (blanks left out), and the places left over once every character has one. An
    interior blank has a glyph of its own in some engines: the next place on the same row, right after the previous one
    (no gap), is the blank's; with a gap or on a new row the engine drew nothing for it. */
 void PageWalk(const PLine &l, std::vector<Rect> &chars, std::vector<Rect> &left) const {
  std::vector<std::vector<Rect>> rows; bool sep = PageRows(l, rows); chars.clear(); left.clear();
  std::vector<Rect> flat; std::vector<size_t> rowOf; for (size_t ri = sep ? 1 : 0; ri < rows.size(); ri++) for (auto &r : rows[ri]) { flat.push_back(r); rowOf.push_back(ri); }
  if (l.sep && !flat.empty()) { flat.erase(flat.begin()); rowOf.erase(rowOf.begin()); } // the paragraph row's place
  /* the line's only place so far, at the left edge, before text that starts with no blank: it may be the paragraph row; told apart once the next place is there */
  if (pageBlankQuads && !l.sep && flat.size() == 1 && l.n > 1 && !l.mask.empty() && !l.mask[0]) return;
  size_t k = 0, done = 0;
  for (size_t i = 0; i < l.mask.size(); i++) {
   if (l.mask[i]) { if (pageBlankQuads && k < flat.size()) k++; continue; }
   if (k >= flat.size()) break; chars.push_back(flat[k++]); done++; }
  if (done >= l.n) for (; k < flat.size(); k++) left.push_back(flat[k]);
 }
 void PageTurn(unsigned now) {
  std::vector<PLine> keep; /* a line without places yet is waiting for its glyphs: the newest one for as long as a page change takes (the hook hands the text over seconds before a faded page turn ends) */
  for (auto &l : plines) if (!l.claimed && (now - l.at < 3000 || (&l == &plines.back() && now - l.at < 30000))) keep.push_back(l); plines.swap(keep);
  std::vector<PPos> live; for (auto &p : ppos) if (p.lastFrame + 2 >= frameNo) { PPos q = p; q.firstAt = now; q.bornFrame = frameNo; q.line = -1; q.opt = true; live.push_back(q); }
  ppos.swap(live); pkey.clear(); for (size_t i = 0; i < ppos.size(); i++) pkey[PageKey(ppos[i].r.x0, ppos[i].r.y0)] = (int)i;
  if (log) log("PAGE turn live=%u lines=%u", (unsigned)ppos.size(), (unsigned)plines.size());
  pageDirty = true;
 }
 // end of a frame (before frameNo moves on)
 void PageFrame(unsigned now) {
  // the page's glyph height: the commonest height of sheet glyph quads in a frame (3 or more of them)
  { int bh = 0; unsigned bc = 0; for (auto &kv : pageHist) if (kv.second > bc) { bc = kv.second; bh = kv.first; } pageHist.clear();
    if (bc >= 3 && (pageH <= 0 || (bc >= 6 && std::fabs(pageH - bh) > 1.5f && ppos.empty()))) { pageH = (float)bh; if (log) log("PAGE glyph height %d", bh); } }
  sheetPrev.swap(sheetNow); sheetNow.clear();
  if (pageH <= 0 || ppos.empty()) { if (pageDirty) PageReport(now); return; }
  unsigned liveN = 0, deadN = 0, bornN = 0; for (auto &p : ppos) { if (p.lastFrame + 2 >= frameNo) liveN++; else deadN++; if (p.bornFrame == frameNo && p.line == -1) bornN++; }
  if (!liveN) { if (!pageAsleep) { pageAsleep = true; pageDirty = true; if (log) log("PAGE asleep n=%u", (unsigned)ppos.size()); } }
  else { if (pageAsleep) { pageAsleep = false; pageDirty = true; if (log) log("PAGE awake live=%u dead=%u", liveN, deadN); }
   /* Places of the page that stop being drawn while others go on: the page was cleared. A new page is typed onto the
      same places from the top, so its first characters take over old places while the old page's later ones are gone;
      "most of the page gone" missed that (2026-11-15: after a <clear> the old line kept the top row and the new
      sentence got the leftovers: wrong rows, overlapping text). */
   if (deadN) PageTurn(now); }
  if (liveN) {
   PLine *L = plines.empty() ? nullptr : &plines.back();
   /* what was on the page long before the newest line's text came is the game's own (a page shown by loading a save) */
   if (L) for (auto &p : ppos) if (p.line == -1 && (int)(p.firstAt - (L->at - 3000)) < 0) { p.line = -2; pageDirty = true; }
   /* The page's places in reading order are shared out line by line: the first line takes as many as it has characters
      (and blanks, where the engine draws them), the next line the following ones. No timing is involved: a player who
      clicks on while a sentence is still being typed gets the rest of that sentence and the start of the next one in the
      same frame, and "the newest places are the newest line's" put the old sentence's tail into the new one (2026-11-15). */
   std::vector<int> flow; for (size_t i = 0; i < ppos.size(); i++) if (ppos[i].line != -2 && ppos[i].lastFrame + 2 >= frameNo) flow.push_back((int)i);
   std::sort(flow.begin(), flow.end(), [&](int x, int y) { const Rect &a = ppos[x].r, &b = ppos[y].r; if (std::fabs(a.y0 - b.y0) >= pageH * 0.5f) return a.y0 < b.y0; return a.x0 < b.x0; });
   size_t k = 0; unsigned room = 0;
   float left = 1e30f; for (int i : flow) left = (std::min)(left, ppos[i].r.x0);
   for (auto &l : plines) { unsigned cap = l.n + (pageBlankQuads ? l.nb : 0), c = 0;
    /* A blank row between two sentences is a glyph of its own in engines that draw blanks, and no line's text has it when
       the next sentence does not begin with a blank: one place alone on its row, at the page's left edge, with the line's
       text starting on a later row. It goes with the line (left out with it) but is none of its characters (2026-11-15:
       the opening bracket of a dialogue line sat alone on the blank row and the whole line was one place off). */
    l.sep = 0;
    if (pageBlankQuads && !l.mask.empty() && !l.mask[0] && k + 1 < flow.size()) { const Rect &a = ppos[flow[k]].r, &b = ppos[flow[k + 1]].r; if (std::fabs(a.y0 - b.y0) >= pageH * 0.5f && a.x0 <= left + pageH * 0.5f) { PPos &q = ppos[flow[k]]; if (q.line != l.id) { q.line = l.id; pageDirty = true; } l.sep = 1; k++; } }
    for (; k < flow.size() && c < cap; k++, c++) { PPos &q = ppos[flow[k]]; if (q.line != l.id) { q.line = l.id; pageDirty = true; } } if (l.claimed != c) pageDirty = true; l.claimed = c; room += cap - c; }
   unsigned extra = (unsigned)(flow.size() - k), oldest = 0; bool blanks = false; for (auto &l : plines) if (l.nb) blanks = true;
   for (; k < flow.size(); k++) { PPos &q = ppos[flow[k]]; if (q.line >= 0) { q.line = -1; pageDirty = true; } if (now - q.firstAt > oldest) oldest = now - q.firstAt; }
   // many places at once that no line can take: not a typing sentence, shown until a LINE claims them
   if (bornN >= 12 && bornN > room + extra - (extra < bornN ? extra : bornN)) for (auto &p : ppos) if (p.bornFrame == frameNo && p.line == -1) p.opt = false;
   /* places left over for 0.6 s after the newest line came, on a page whose lines have blanks: the engine draws a glyph for
      a blank (indentation, a blank row between sentences); from now on each blank takes a place of its own */
   if (!pageBlankQuads && extra && blanks && L && oldest > 600 && now - L->at > 600) { pageBlankQuads = true; pageDirty = true; if (log) log("PAGE blanks have glyphs"); if (emit) { char m[96]; snprintf(m, sizeof m, "ToMe_GPUHIDE blanks gh=%.1f rt=%ux%u", pageH, pageRtW, pageRtH); emit(m); } }
   for (auto &p : ppos) if (p.line == -1 && now - p.firstAt > 2500) { p.line = -2; pageDirty = true; }
   if (!pageOn) for (auto &l : plines) if (l.claimed) { pageOn = true; break; }
  }
  PageReport(now);
 }
 void PageReport(unsigned now) {
  if (!emit || (!pageDirty && now - pageSentAt < 1000) || now - pageSentAt < 15) return; /* every frame while the game types: the reader's characters appear at the game's own pace */
  std::string s = "ToMe_PAGE sw=" + std::to_string(bbW) + " sh=" + std::to_string(bbH) + " awake=" + (pageAsleep || ppos.empty() ? "0" : "1") + " armed=" + (pageArmed && !readOnly ? "1" : "0") + " gh=" + std::to_string((int)pageH);
  unsigned own = 0; std::string ownr; for (auto &p : ppos) if (p.line == -2 && p.lastFrame + 2 >= frameNo) { own++; if (own <= 40) { char x[48]; snprintf(x, sizeof x, "%s%.0f,%.0f,%.0f", ownr.empty() ? "" : ";", p.r.x0, p.r.y0, p.r.x1 - p.r.x0); ownr += x; } } s += " own=" + std::to_string(own) + " ownr=" + ownr; /* ownr: the first places left to the game (x,y,w), for diagnosis */
  if (!pageAsleep) for (auto &l : plines) {
   std::vector<Rect> cs, left; PageWalk(l, cs, left);
   std::string rects; bool mapped = true;
   for (auto r : cs) { if (!ToScreen(pageRt, pageRtW, pageRtH, r)) { mapped = false; break; } char x[64]; snprintf(x, sizeof x, "%s%.0f,%.0f,%.0f,%.0f", rects.empty() ? "" : ";", r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); rects += x; }
   if (!mapped) return; // the page's target is not composited yet: next frame
   s += "\t" + std::to_string(l.id) + "\t" + std::to_string(l.n) + "\t" + rects + "\t" + l.text;
  }
  pageDirty = false; if (s == pageSent) { pageSentAt = now; return; }
  pageSent = s; pageSentAt = now; { size_t tab = s.find('\t'); std::string head = s.substr(0, tab == std::string::npos ? s.size() : tab) + " t=" + std::to_string(now); emit(tab == std::string::npos ? head : head + s.substr(tab)); }
 }

 // One draw call: returns the indices of the quads to leave out.
 std::vector<int> Draw(void *tex, unsigned tw, unsigned th, void *rt, unsigned rtW, unsigned rtH, unsigned backW, unsigned backH, const std::vector<Quad> &q, unsigned now) {
  std::vector<int> drop; bbW = backW; bbH = backH;
  long long gk = GroupKey(rt, tex); Group *g = nullptr; bool armed = Armed(now);
  bool startupDrop = false; batchNo++;
  Adopt(tex, tw, th, rt, rtW, rtH, q, now); Ink(q, tw, th, rt);
  if (!adds.grows && LearnedAtlas(tex) && rtW == areaW && rtH == areaH && AboveText(q, tw, th)) {
   if (upFrame != frameNo) { upFrame = frameNo; up.clear(); }
   for (auto &x : q) if (GlyphLike(x, tw, th)) up.push_back(Rect{ x.x0, x.y0, x.x1, x.y1, x.glyph != 0, batchNo });
   upKey = gk; g = &groups[gk]; g->rt = rt; g->tex = tex; g->tw = tw; g->th = th; g->rtW = rtW; g->rtH = rtH;
   if (g->prevFrame != frameNo) { g->prev.swap(g->frame); g->frame.clear(); g->prevFrame = frameNo; }
   return drop;
  }
  // a texture first used for this line (per-line glyph sheets); UI sheets in use before the line never count as sheets
  bool freshTex = false; { auto ft = texFirst.find(tex); if (ft == texFirst.end()) { if (texFirst.size() > 8192) texFirst.clear(); texFirst[tex] = now; ft = texFirst.find(tex); } freshTex = (int)(ft->second - (lineAt - 3000)) >= 0; }
  std::vector<char> verdict; PageDraw(q, tex, tw, th, rt, gk, now, verdict); const bool may = learned && armed && !readOnly;
  for (size_t i = 0; i < q.size(); i++) {
   const Quad &x = q[i]; const char own = verdict.empty() ? 0 : verdict[i];
   if (!GlyphLike(x, tw, th)) { /* a dash */ if (may && (own == 2 || (own == 3 && !otherText && x.y0 >= area.y0 && x.y1 <= area.y1))) { drop.push_back((int)i); hiddenQuads++; } continue; }
   { bool leave = false; if (PageQuad(x, tex, tw, th, rt, rtW, rtH, now, &leave)) { if (leave) { drop.push_back((int)i); hiddenQuads++; if (log && hiddenQuads < 60) log("drop page tex=%p %ux%u [%.0f,%.0f %.0fx%.0f]", tex, tw, th, x.x0, x.y0, x.x1 - x.x0, x.y1 - x.y0); } continue; } }
   if (!g) { g = &groups[gk]; g->rt = rt; g->tex = tex; g->tw = tw; g->th = th; g->rtW = rtW; g->rtH = rtH; if (groups.size() > 64) { groups.clear(); g = &groups[gk]; g->rt = rt; g->tex = tex; g->tw = tw; g->th = th; g->rtW = rtW; g->rtH = rtH; } }
   Rect r{ x.x0, x.y0, x.x1, x.y1, x.glyph != 0, batchNo };
   if (g->prevFrame != frameNo) { g->prev.swap(g->frame); g->frame.clear(); g->prevFrame = frameNo; }
   if (g->frame.size() < 4096) g->frame.push_back(r);
   long long k = CellKey(x);
   const bool cmvsAtlas = BodyStrategy::UsesBodyAtlas(bodyRecheck, *g);
   const bool startup = cmvsAtlas && armed && !texRt && BodyStrategy::StartupAtlas(*g, seq, frameNo, backW, backH);
   const bool fixedCell = cmvsAtlas && !texRt && (!learned || startup) && BodyStrategy::FixedCell(x, k);
   auto it = g->keys.find(k);
   if (it == g->keys.end()) {
    if (g->keys.size() > 20000) g->keys.clear();
    g->keys[k] = Seen{ r, now, frameNo, x.glyph, now, fixedCell }; if (adopted && LearnedAtlas(tex)) grewAt = now;
   } else {
    Seen &seen = it->second;
    seen.lastFrame = frameNo;
    if (cmvsAtlas && !readOnly) seen.r = r;
    else seen.r.traced = r.traced;
    seen.fixedCell = fixedCell;
    // A texture cell can be rewritten at the same UV, on the same screen position.
    if (x.glyph && x.glyph != seen.glyph) { seen.glyph = x.glyph; seen.tracedAt = now; }
   }
   // learned atlas on the learned target; or, for engines that build a small glyph sheet per line (a new texture every
   // line), any glyph quad of the learned glyph height on a target of the learned size (effect buffers drawn twice)
   bool sameAtlas = rtW == areaW && rtH == areaH && LearnedAtlas(tex), sheet = freshTex && LineSized(tw, th) && rtW == areaW && rtH == areaH && std::fabs((x.y1 - x.y0) - glyphH) <= glyphH * 0.25f;
   // glyph height only: a wait cursor or icon drawn from the same sheet inside the area stays
   bool glyphSize = BodyHeight(r);
   if (own == 3) glyphSize = true;
   if (!glyphSize && RubySized(x.y1 - x.y0) && (RubyOver(Rect{ x.x0, x.y0, x.x1, x.y1 }) || RubyInDraw(x, q))) glyphSize = true; /* the line's ruby goes with it */
   bool redraw = (int)(redrawUntil - now) > 0 && rtW == areaW && rtH == areaH;
   if ((followText || drawBatches) && learned && sameAtlas && rt == areaRt && BodyInBand(r)) { if (textFrame != frameNo) drawnCells.clear(); textFrame = frameNo; if (!x.hasCol || (x.col >> 24) >= ClearBelow) solidFrame = frameNo; if (followText) drawnCells.insert(((long long)(int)(x.u0 * 4096) << 20) | (long long)(int)(x.v0 * 4096)); }
   const float cx = (x.x0 + x.x1) / 2, cy = (x.y0 + x.y1) / 2;
   const bool hide = startup ? BodyStrategy::MaskStartup(*g, frameNo, k, r, fixedCell, !readOnly) :
    learned && armed && !readOnly && !otherText && glyphSize && (sameAtlas || sheet || redraw) &&
    cx >= area.x0 && cx <= area.x1 && cy >= area.y0 && cy <= area.y1;
   if (own == 1 ? false : own == 2 ? may : hide) { // on a page that grows, what a sentence was found for
    drop.push_back((int)i);
    startupDrop = startupDrop || startup;
    if (sameAtlas && rt == areaRt && r.traced) areaTraced = true;
    if (remember && glyphSize && sameAtlas && rt == areaRt) { if (rowsFrame != frameNo) { rowsBefore.swap(rowsNow); rowsNow.clear(); rowsFrame = frameNo; } if (rowsNow.size() < 256) rowsNow.push_back(r); }
    hiddenQuads++;
    if (log && hiddenQuads < 60) log("drop %s tex=%p %ux%u [%.0f,%.0f %.0fx%.0f uv %.3f,%.3f %.3fx%.3f]",
     startup ? "cmvs" : sameAtlas ? "atlas" : sheet ? "sheet" : "redraw",
     tex, tw, th, x.x0, x.y0, x.x1 - x.x0, x.y1 - x.y0, x.u0, x.v0, x.u1 - x.u0, x.v1 - x.v0);
   }
  }
  if (!drop.empty() && !startupDrop && !adds.grows) Hit(drop.size()); // on a page that grows the older sentences are left out too: the hit is the new one's (PageTell)
  if (drop.empty()) HoldKnown(q, tw, th, rt, rtW, rtH, now, drop);
  return drop;
 }

 void Hit(size_t count) {
  if (hitSent) return;
  hitSent = true;
  if (!emit) return;
  char b[128];
  snprintf(b, sizeof b, "ToMe_GPUHIDE hit seq=%u quads=%u chars=%u", seq, (unsigned)count, n);
  emit(b);
 }

 // Merge offset copies (shadow / outline) and sort in reading order.
 static std::vector<Rect> Chars(std::vector<Rect> v) {
  std::vector<Rect> out; std::sort(v.begin(), v.end(), [](const Rect &a, const Rect &b) { return a.y0 != b.y0 ? a.y0 < b.y0 : a.x0 < b.x0; });
  // offset copies are as wide as the glyph: narrow neighbours (digits, half-width letters) are never merged
  for (auto &r : v) { float h = r.y1 - r.y0, tol = h * 0.4f; bool merged = false; for (auto &o : out) if (std::fabs(o.x0 - r.x0) < 0.4f * (std::min)(o.x1 - o.x0, r.x1 - r.x0) && std::fabs(o.y0 - r.y0) < tol) { o.x0 = (std::min)(o.x0, r.x0); o.y0 = (std::min)(o.y0, r.y0); o.x1 = (std::max)(o.x1, r.x1); o.y1 = (std::max)(o.y1, r.y1); merged = true; break; } if (!merged) out.push_back(r); }
  // rows: a glyph whose vertical centre is within half a height of the row's first glyph belongs to that row
  std::vector<std::vector<Rect>> rows; std::sort(out.begin(), out.end(), [](const Rect &a, const Rect &b) { return a.y0 < b.y0; });
  for (auto &r : out) { float cy = (r.y0 + r.y1) / 2; bool put = false; for (auto &row : rows) { float ry = (row[0].y0 + row[0].y1) / 2; if (std::fabs(cy - ry) < (row[0].y1 - row[0].y0) * 0.5f) { row.push_back(r); put = true; break; } } if (!put) rows.push_back({ r }); }
  std::vector<Rect> res; for (auto &row : rows) { std::sort(row.begin(), row.end(), [](const Rect &a, const Rect &b) { return a.x0 < b.x0; }); res.insert(res.end(), row.begin(), row.end()); }
  return res;
 }
 // Keep only the largest cluster of rows (a text box), dropping isolated glyph quads elsewhere (names, menus).
 static std::vector<Rect> Cluster(const std::vector<Rect> &c) {
  if (c.size() < 2) return c; float h = 0; for (auto &r : c) h += r.y1 - r.y0; h /= c.size();
  std::vector<int> id(c.size(), -1); int best = -1, bestN = 0, next = 0;
  for (size_t i = 0; i < c.size(); i++) { if (id[i] >= 0) continue; std::vector<size_t> st{ i }; id[i] = next; int cnt = 0;
   while (!st.empty()) { size_t a = st.back(); st.pop_back(); cnt++; for (size_t j = 0; j < c.size(); j++) if (id[j] < 0) { float dx = (std::max)(0.f, (std::max)(c[a].x0, c[j].x0) - (std::min)(c[a].x1, c[j].x1)), dy = (std::max)(0.f, (std::max)(c[a].y0, c[j].y0) - (std::min)(c[a].y1, c[j].y1)); if (dx < h * 1.6f && dy < h * 1.2f) { id[j] = next; st.push_back(j); } } }
   if (cnt > bestN) { bestN = cnt; best = next; } next++; }
  std::vector<Rect> out; for (size_t i = 0; i < c.size(); i++) if (id[i] == best) out.push_back(c[i]); return out;
 }

 // The glyph positions of the line: exactly its characters, or its characters plus its interior blanks drawn as blank
 // glyphs (reading order; the blank positions are dropped from the result).
 const std::vector<Rect> *Match(const std::vector<Rect> &a, const std::vector<Rect> &b, std::vector<Rect> &keep) const {
  if (a.size() == n) return &a; if (b.size() == n) return &b;
  if (nameN) for (const std::vector<Rect> *src : { &a, &b }) if (src->size() == n + nameN) { keep.assign(src->begin() + nameN, src->end()); return &keep; }
  if (!nb) return nullptr;
  for (const std::vector<Rect> *src : { &a, &b }) if (src->size() > n && src->size() <= n + nb && Blanks(*src, keep)) return &keep;
  return nullptr;
 }
 // Walk the line (with its interior blanks) over the glyph positions in reading order: a character takes the next
 // position; a blank takes one too (a blank glyph the engine drew) unless that position starts a new row (the engine
 // wrapped at the blank and drew nothing for it). Succeeds only when both run out together.
 bool Blanks(const std::vector<Rect> &r, std::vector<Rect> &keep) const {
  keep.clear(); size_t k = 0;
  auto rowStart = [&](size_t j) { if (j == 0 || j >= r.size()) return j == 0; float h = r[j].y1 - r[j].y0; return r[j].y0 > r[j - 1].y0 + h * 0.5f; };
  for (size_t i = 0; i < blankAt.size(); i++) {
   if (blankAt[i]) { if (k < r.size() && !rowStart(k)) k++; continue; }
   if (k >= r.size()) return false; keep.push_back(r[k++]); }
  return k == r.size() && keep.size() == n;
 }
 static bool SamePlace(const Rect &a, const Rect &b) {
  const float w = (std::min)(a.x1 - a.x0, b.x1 - b.x0), h = (std::min)(a.y1 - a.y0, b.y1 - b.y0);
  return std::fabs(a.x0 - b.x0) < 0.4f * w && std::fabs(a.y0 - b.y0) < 0.4f * h;
 }
 // Use the earlier glyph's height so a smaller late shadow or outline still counts as its copy.
 static bool Earlier(const Rect &r, const std::vector<Rect> &earlierRects) {
  for (const auto &e : earlierRects) {
   const float w = (std::min)(e.x1 - e.x0, r.x1 - r.x0), h = e.y1 - e.y0;
   if (std::fabs(e.x0 - r.x0) < 0.4f * w && std::fabs(e.y0 - r.y0) < 0.4f * h) return true;
  }
  return false;
 }
 bool Earlier(const Rect &r) const { return Earlier(r, earlierRects); }
 /* a glyph of an earlier line of the page (the same glyph on the same place) is never the new line's */
 bool EarlierGlyph(long long gk, long long k) const { return earlierKeys.count({ gk, k }) > 0; }
 static bool BodyHeight(const Rect &r, float height) { return std::fabs((r.y1 - r.y0) - height) <= height * 0.2f; }
 bool BodyHeight(const Rect &r) const { return BodyHeight(r, glyphH); }
 static bool BodyInBand(const Rect &r, const Rect &area, float height) {
  const float cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  return cx >= area.x0 && cx <= area.x1 && cy >= area.y0 && cy <= area.y1 && BodyHeight(r, height);
 }
 bool BodyInBand(const Rect &r) const { return BodyInBand(r, area, glyphH); }
 // Same-atlas spacers and decorations have no traced glyph cell.
 static std::vector<Rect> TracedChars(std::vector<Rect> rects) {
  rects.erase(std::remove_if(rects.begin(), rects.end(), [](const Rect &r) { return !r.traced; }), rects.end());
  return Chars(Cluster(Chars(std::move(rects))));
 }
 // A relocated dialogue line can use a different atlas. Both the current frame and the new glyphs must agree before moving the band.
 static bool Relocated(const std::vector<Rect> &live, const std::vector<Rect> &fresh, unsigned n, const Rect &area, float glyphH) {
  if (n < 3 || live.size() != n || fresh.size() != n) return false;
  bool above = true, below = true;
  for (size_t i = 0; i < live.size(); i++) {
   const Rect &a = live[i], &b = fresh[i];
   if (std::fabs(a.x0 - b.x0) > (a.x1 - a.x0) * 0.4f || std::fabs(a.y0 - b.y0) > (a.y1 - a.y0) * 0.4f) return false;
   above = above && a.y1 <= area.y0 - glyphH;
   below = below && a.y0 >= area.y1 + glyphH;
  }
  return above || below;
 }
 bool Relocated(const std::vector<Rect> &live, const std::vector<Rect> &fresh) const {
  return Relocated(live, fresh, n, area, glyphH);
 }
 void Frame(unsigned now, unsigned backW, unsigned backH) {
  bbW = backW; bbH = backH; frameNow = now; PageFrame(now); frameNo++; if (pageOn) return; FollowText(now);
  if (adds.on && !bodyRecheck && learned && pageCallFrame == frameNo - 1 && !pageCall.chars.empty()) { const size_t had = adds.page.size(); const unsigned no = adds.pageNo; adds.Sync(pageCall, pageCallKey, now); if (log && (had != adds.page.size() || no != adds.pageNo)) LogPage(no != adds.pageNo ? 0 : had); }
  TellLateInk(now); if (!Armed(now)) return; Refuted(now);
  if (adds.on && learned) { const size_t open = adds.Open(); adds.Claim(now); Once(); if (log && open != adds.Open()) log("page %u: %u characters placed, %u left, sentences %u, waiting %u", adds.pageNo, (unsigned)(adds.Open() - open), (unsigned)(adds.page.size() - adds.Open()), (unsigned)adds.said.size(), (unsigned)adds.want.size()); if (adds.grows) { PageTell(); return; } }
  FrameLine(now); if (adds.on && !adds.grows) PageFirst(now);
 }
 // the page has the line without what its text said twice (GlyphPageAdds.h Once): from here on that is the line
 void Once() {
  if (adds.said.empty() || adds.said.back().seq != seq || adds.said.back().text == text) return; const std::wstring s = adds.said.back().text;
  const std::vector<bool> keep = Adds::Once(text); if (keep.empty() || Adds::Left(text, keep) != s) return;
  std::vector<bool> blanks; size_t k = 0; for (size_t at = 0; at < blankAt.size(); at++) if (k < keep.size() && keep[k] && (!blankAt[at] || !blanks.empty())) blanks.push_back(blankAt[at]), k += !blankAt[at]; else k += !blankAt[at];
  blankAt = blanks; nb = (unsigned)std::count(blankAt.begin(), blankAt.end(), true);
  toldTwice = text; if (boxSeq == seq) boxText = s; text = s; n = (unsigned)s.size(); nameN = 0; if (log) log("LINE seq=%u once n=%u", seq, n);
 }
 // diagnostics: the characters that came up on the page, x,y wxh of their quads
 void LogPage(size_t from) const { std::string s; for (size_t i = from; i < adds.page.size(); i++) { const Rect &r = adds.page[i].r; char x[64]; snprintf(x, sizeof x, " %.0f,%.0f %.0fx%.0f", r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); s += x; if (s.size() > 900 || i + 1 == adds.page.size()) { log("page %u +%u of %u waiting=%u h=%.1f pitch=%.1f:%s", adds.pageNo, (unsigned)(i + 1 - from), (unsigned)adds.page.size(), (unsigned)adds.want.size(), adds.height, adds.pitch, s.c_str()); s.clear(); } } }
 void FrameLine(unsigned now) {
  /* the earlier lines are on screen while most of their glyphs are still drawn: a text box that replaces its line (most ADV
     games) drops them at once, and its new glyphs on the old places are the new line's again */
  if (!earlierKeys.empty()) { size_t on = 0; for (auto &e : earlierKeys) { auto g = groups.find(e.first); if (g == groups.end()) continue; auto it = g->second.keys.find(e.second); if (it != g->second.keys.end() && frameNo - it->second.lastFrame <= 2) on++; } if (on * 2 < earlierKeys.size()) { earlierKeys.clear(); earlierRects.clear(); } }
  const bool settled = reported && hiddenSent == (hitSent && !readOnly);
  const auto policy = CmvsFrame();
  const bool mixed = policy.NeedsCorrection();
  if (bodyRecheck && reported && learnedSeq == seq) {
   const auto repaint = policy.FollowStartup(groups, readOnly);
   if (repaint.ownsFrame) {
    if (repaint.group) Report(*repaint.group, repaint.body, false, true);
    return;
   }
  }
  if (settled && !mixed) return;
  const auto grid = policy.SelectGrid(groups, [&](void *tex) { return LearnedAtlas(tex); });
  if (grid.ownsFrame) {
   if (grid.group) {
    if (grid.startup) Hit(grid.body.size());
    Report(*grid.group, grid.body, grid.moved, grid.startup);
   }
   return;
  }
  unsigned since = prevLineAt && now - prevLineAt < 120000 ? (std::max)(prevLineAt + 200, lineAt - 3000) : lineAt - 3000;
  Group *movedGroup = nullptr; std::vector<Rect> movedRects, bandDrawn; bool ambiguousMove = false, freshBand = false;
  const bool recoverBand = learned && hitSent && !areaTraced && !readOnly && !reported;
  for (auto &kv : groups) {
   Group &g = kv.second; std::vector<Rect> fresh, live, freshTraced, retainedBody; unsigned newest = 0;
   if (learned && (g.rtW != areaW || g.rtH != areaH)) continue;
   const bool currentFrame = g.prevFrame == frameNo - 1, fromAtlas = LearnedAtlas(g.tex);
   const auto initial = policy.InitialBody(g, currentFrame);
   if (!initial.empty()) { Report(g, initial); return; }
   const bool checkBody = policy.ReviewsGroup(g, currentFrame, fromAtlas, mixed);
   if (settled && !checkBody) continue;
   Rect screen{};
   const bool canMove = learned && !readOnly && !reported && currentFrame && g.rt == areaRt &&
    (!hitSent || (recoverBand && !fromAtlas)) && ToScreen(g.rt, g.rtW, g.rtH, screen);
   const bool recover = canMove && recoverBand;
   const bool checkBand = recoverBand && currentFrame && fromAtlas && g.rt == areaRt;
   for (auto &s : g.keys) {
    const Seen &seen = s.second;
    if (drawBatches && seen.lastFrame == frameNo - 1 && (!newest || (int)(seen.firstAt - newest) > 0)) newest = seen.firstAt;
    if (checkBody && policy.Retains(seen) && EarlierGlyph(kv.first, s.first))
     retainedBody.push_back(seen.r);
    const bool isFresh = (int)(seen.firstAt - since) >= 0;
    const bool isFreshTrace = recover && seen.lastFrame == frameNo - 1 && seen.r.traced && (int)(seen.tracedAt - since) >= 0;
    if (!isFresh && !isFreshTrace) continue;
    if (!EarlierGlyph(kv.first, s.first)) {
     if (isFresh && (!batched || seen.lastFrame == frameNo - 1)) fresh.push_back(seen.r); /* a game that draws the whole line every frame: what is no longer drawn is an older line's */
     if (isFreshTrace) freshTraced.push_back(seen.r);
    }
    if (checkBand && isFresh && seen.lastFrame == frameNo - 1 && BodyInBand(seen.r)) freshBand = true;
   }
   if (checkBody) {
    const auto choice = policy.Review(g, fresh, retainedBody, canMove);
    if (choice.group) { Report(*choice.group, choice.body, choice.moved); return; }
   }
   if (settled) continue;
   if (checkBand && !freshBand) for (const Rect &r : g.frame) if (BodyInBand(r)) bandDrawn.push_back(r);
   const std::vector<Rect> &last = currentFrame ? g.frame : g.prev; for (auto &r : last) if (earlierRects.empty() || !Earlier(r)) live.push_back(r);
   if (drawBatches && learned && fromAtlas && !recover) { /* ruby, and the game's small labels on the same sheet, are no characters of the line */
    auto other = [&](const Rect &r) { return !BodyHeight(r); }; live.erase(std::remove_if(live.begin(), live.end(), other), live.end()); fresh.erase(std::remove_if(fresh.begin(), fresh.end(), other), fresh.end()); }
   std::vector<Rect> a = Chars(Cluster(Chars(live))), b = Chars(Cluster(Chars(fresh)));
   if (log && (now / 500) != ((now - 17) / 500)) log("frame %u group rt=%p %ux%u live=%u fresh=%u n=%u", frameNo, g.rt, g.tw, g.th, (unsigned)a.size(), (unsigned)b.size(), n);
   std::vector<Rect> keep; const std::vector<Rect> *hit = Match(a, b, keep);
   bool one = false;
   if (drawBatches && n == 1) hit = Single(live, now, newest, keep) ? &keep : nullptr;
   else if (drawBatches && SeveralBatches(live)) {
    if (OneBatch(live, fresh, keep, now, newest)) { hit = &keep; one = true; }
    else if (now - newest < StillMs) hit = nullptr;
   } else if (drawBatches && hit == &a && a.size() > 1) one = std::all_of(a.begin(), a.end(), [&](const Rect &r) { return r.batch == a[0].batch; });
   if (one && !learned) hit = OneBatch(live, fresh, keep, now, newest) ? &keep : nullptr;
   bool moved = canMove && !hitSent && Relocated(a, b);
   if (recover) {
    // A stale atlas can drop toolbar art. Move only when live and recently written glyph cells agree.
    a = TracedChars(std::move(live)); b = TracedChars(std::move(freshTraced));
    hit = Match(a, b, keep);
    moved = Relocated(a, b);
   } else if (!hit && reported && currentFrame && fromAtlas && areaTraced && g.rt == areaRt) {
    // A traced menu in the same atlas must never replace the positions already reported for this line.
    live.erase(std::remove_if(live.begin(), live.end(), [&](const Rect &r) {
     return !r.traced || !BodyInBand(r) || std::none_of(lastRects.begin(), lastRects.end(), [&](const Rect &p) { return SamePlace(p, r); });
    }), live.end());
    const auto confirmed = Chars(std::move(live));
    if (confirmed.size() == lastRects.size() && !confirmed.empty() &&
        std::equal(confirmed.begin(), confirmed.end(), lastRects.begin(), SamePlace)) hit = &lastRects;
   }
   if (drawBatches && learned && fromAtlas && hit && textFrame == frameNo - 1 && !BodyInBand((*hit)[0])) hit = nullptr; // the text box still shows text: as many characters elsewhere are not the line
   if (!hit) continue;
   if (learned && !fromAtlas) {
    if (labelTex.count(g.tex)) continue;
    if (moved && movedGroup) ambiguousMove = true;
    else if (moved) { movedGroup = &g; movedRects.swap(a); }
    continue;
   }
   if (one) TextTop(*hit);
   Report(g, *hit, moved);
   return;
  }
  if (settled) return;
  /* a call above the text's rows that is all there is on the screen and exactly the line: the text box moved up */
  const size_t above = upFrame == frameNo - 1 ? up.size() : 0; if (above != upN) { upN = above; upSince = now; }
  if (drawBatches && batched && above && now - upSince >= 2 * StillMs) {
   bool below = false; for (auto &kv : groups) if (LearnedAtlas(kv.second.tex) && kv.second.prevFrame == frameNo - 1 && !kv.second.frame.empty()) below = true;
   std::vector<Rect> keep, c = Chars(up); const std::vector<Rect> *hit = below ? nullptr : Match(c, {}, keep); auto at = groups.find(upKey);
   if (hit && at != groups.end()) { TextTop(*hit); Report(at->second, *hit); return; }
  }
  // Try a confirmed new atlas only after checking all previously learned atlases.
  if (movedGroup && !ambiguousMove && !freshBand) {
   const auto occupied = Chars(Cluster(Chars(std::move(bandDrawn))));
   std::vector<Rect> keep;
   // A centred box may draw only part of a line from cached cells. Require more positions than
   // the old band learned before treating its hit as stale, even if no complete line matches there.
   const bool retained = !occupied.empty() && std::all_of(occupied.begin(), occupied.end(), [&](const Rect &r) { return Earlier(r); });
   if (!recoverBand || (occupied.size() > learnedGlyphs && !retained && !Match(occupied, {}, keep))) {
    Report(*movedGroup, movedRects, true);
    return;
   }
  }
  // The glyphs of one line can come from several atlas pages: count them together per render target.
  std::map<void *, std::vector<Group *>> byRt; for (auto &kv : groups) byRt[kv.second.rt].push_back(&kv.second);
  for (auto &kv : byRt) {
   if (kv.second.size() < 2 || (learned && (kv.second[0]->rtW != areaW || kv.second[0]->rtH != areaH))) continue;
   std::vector<Rect> fresh, live; Group *big = kv.second[0]; size_t most = 0;
   for (Group *g : kv.second) { if (learned && labelTex.count(g->tex)) continue; const std::vector<Rect> &last = g->prevFrame == frameNo - 1 ? g->frame : g->prev; for (auto &r : last) if (earlierRects.empty() || !Earlier(r)) live.push_back(r); if (last.size() > most) { most = last.size(); big = g; }
    for (auto &s : g->keys) if ((int)(s.second.firstAt - since) >= 0 && !EarlierGlyph(GroupKey(g->rt, g->tex), s.first)) fresh.push_back(s.second.r); }
   if (drawBatches && learned) { /* labels in the game's small letters, with their icons from another sheet, are no characters of the line here either */
    auto other = [&](const Rect &r) { return !BodyHeight(r); }; live.erase(std::remove_if(live.begin(), live.end(), other), live.end()); fresh.erase(std::remove_if(fresh.begin(), fresh.end(), other), fresh.end()); }
   std::vector<Rect> a = Chars(Cluster(Chars(live))), b = Chars(Cluster(Chars(fresh)));
   if (log && (now / 500) != ((now - 17) / 500)) log("frame %u target rt=%p pages=%u live=%u fresh=%u n=%u", frameNo, kv.first, (unsigned)kv.second.size(), (unsigned)a.size(), (unsigned)b.size(), n);
   std::vector<Rect> keep; const std::vector<Rect> *hit = Match(a, b, keep); if (!hit) continue;
   if (drawBatches && SeveralBatches(live)) { unsigned newest = 0; for (Group *g : kv.second) for (auto &s : g->keys) if (s.second.lastFrame == frameNo - 1 && (!newest || (int)(s.second.firstAt - newest) > 0)) newest = s.second.firstAt; if (now - newest < StillMs) continue; }
   Report(*big, *hit);
   return;
  }
 }
 void TextTop(const std::vector<Rect> &cs) { float top = cs[0].y0; for (auto &r : cs) top = (std::min)(top, r.y0); batchTop = batched ? (std::min)(batchTop, top) : top; batched = true; }
 void Report(Group &g, const std::vector<Rect> &cs, bool moved = false, bool startup = false) {
  if (bodyRecheck && CmvsFrame().WaitForBody(g, cs, [&](void *tex) { return LearnedAtlas(tex); })) return;
  /* 2027-01-01 (Dark Blue, a game that pastes its letters on a picture of its own): the typewriter's first character came as a line of its own, and the
     page-turn mark, one quad, was as many as the line has. The layer took the mark for the dialogue, said the text was hidden, and nothing looked
     for the real one any more, on later starts either. One quad teaches nothing, unless it is known to be a letter; the next line is there soon */
  if (!learned && !startup && cs.size() == 1 && !cs[0].traced) return;
  if (moved) { learned = false; atlases.clear(); hitSent = false; }
  float h = 0; Rect box{ 1e30f, 1e30f, -1e30f, -1e30f }; for (auto &r : cs) { h += r.y1 - r.y0; box.x0 = (std::min)(box.x0, r.x0); box.y0 = (std::min)(box.y0, r.y0); box.x1 = (std::max)(box.x1, r.x1); box.y1 = (std::max)(box.y1, r.y1); } h /= cs.size();
  char b[256];
  if (!learned) {
   learned = true; areaRt = g.rt; areaW = g.rtW; areaH = g.rtH; glyphH = h; learnedSeq = seq; area = Rect{ 0, box.y0 - h, (std::max)(box.x1 + h * 8, (float)g.rtW), box.y1 + h * 2 };
   learnedGlyphs = cs.size();
   areaTraced = std::any_of(cs.begin(), cs.end(), [](const Rect &r) { return r.traced; });
   // atlases whose quads line up with the matched glyphs (other pages, outline / shadow sheets: top-left within 3 px of a
   // glyph for at least 60 % of their quads in the area); a UI sheet drawing the box frame or body under the text is not
   auto aligned = [&](const Rect &r) { for (auto &c : cs) if (std::fabs(r.x0 - c.x0) <= 3 && std::fabs(r.y0 - c.y0) <= 3) return true; return false; };
   auto inArea = [&](const Rect &r) { float cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; return cx >= area.x0 && cx <= area.x1 && cy >= area.y0 && cy <= area.y1; };
   // every target of the learned size counts: engines draw the same page into a shadow / effect buffer too (Saya)
   for (auto &kv : groups) {
    if (startup && &kv.second != &g) continue;
    if (kv.second.rt != g.rt && (kv.second.rtW != g.rtW || kv.second.rtH != g.rtH)) continue;
    int in = 0, on = 0; for (const std::vector<Rect> *v : { &kv.second.frame, &kv.second.prev }) for (auto &r : *v) if (inArea(r)) { in++; if (aligned(r)) on++; }
    if (&kv.second == &g || (on >= 1 && on * 10 >= in * 6)) atlases.insert(GroupKey(nullptr, kv.second.tex)); }
   snprintf(b, sizeof b, "ToMe_GPUHIDE learn seq=%u area=%.0f,%.0f,%.0f,%.0f atlas=%ux%u glyphs=%u chars=%u atlases=%u", seq, area.x0, area.y0, area.x1 - area.x0, area.y1 - area.y0, g.tw, g.th, (unsigned)cs.size(), n, (unsigned)atlases.size()); if (emit) emit(b);
  } else {
   // grow the area when a longer line spills over it
   area.x0 = 0; /* centred rows (CHAOS;CHILD) start further left than the learned line: the band spans the whole target so a new row's first glyphs never leak */ area.x1 = (std::max)(area.x1, (float)g.rtW); area.y0 = (std::min)(area.y0, box.y0 - h * 0.5f); area.x1 = (std::max)(area.x1, box.x1 + h * 0.5f); area.y1 = (std::max)(area.y1, box.y1 + h * 0.5f);
  }
  bool hidden = hitSent && !readOnly;
  // The wire protocol counts Unicode code points, while LINE uses UTF-16.
  const size_t count = startup ? std::count_if(text.begin(), text.end(), [](wchar_t c) { return c < 0xdc00 || c > 0xdfff; }) : cs.size();
  const auto projected = cs.size() > count ? BodyStrategy::StartupPlacement(box, count) : std::vector<Rect>{};
  // the first sentence of a session, found by the rules above: read as a page, too, so its first report already has the letters' size
  if (adds.on && adds.said.empty()) for (auto &k : firstCalls) { auto at = groups.find(k.first); if (at == groups.end() || &at->second != &g || k.second.frame + 1 < frameNo || k.second.call.chars.size() < cs.size()) continue; const auto &all = k.second.call.chars; const size_t from = all.size() - cs.size();
   if (from) { bool end = true; for (size_t i = 0; i < cs.size() && end; i++) end = adds.Near(all[from + i], cs[i]); if (!end) continue; }
   adds.Sync(k.second.call, k.first, frameNow); adds.Claim(frameNow); if (from && adds.said.empty()) adds.Join(cs.size(), frameNow); break; }
  float em = 0; std::vector<Rect> cells; if (adds.uneven && !adds.said.empty() && adds.said.back().seq == seq && adds.said.back().text.size() == cs.size()) cells = adds.Cells(adds.said.back(), em);
  if (!Say(g, seq, text, hidden, !cells.empty() ? cells : projected.empty() ? cs : projected, em, false)) return; // try again next frame
  reported = true; hiddenSent = hidden; lastRects = cs; lastKeys.clear();
  if (bodyRecheck && hidden) cmvs.bodyReportAt = frameNow;
  for (auto &kv : groups) { if (kv.second.rt != g.rt) continue; for (auto &s : kv.second.keys) { if (frameNo - s.second.lastFrame > 2) continue; for (auto &c : cs) { float w = (std::min)(c.x1 - c.x0, s.second.r.x1 - s.second.r.x0), h = c.y1 - c.y0; if (std::fabs(c.x0 - s.second.r.x0) < 0.4f * w && std::fabs(c.y0 - s.second.r.y0) < 0.4f * h) { lastKeys.insert({ kv.first, s.first }); break; } } } }
  if (!startup) Remember(cs[0]);
 }
 /* 2027-01-02 (a visual novel whose letters have room for their outline): a letter's quad can be larger than the letter and not around its middle.
    Cells of 54 with 37 of ink in the upper left corner put the reader's letters 8 pixels too low. lean: from the middle of a sheet's quads to the
    middle of their ink, measured on the sheet's own pixels; nothing where the letters stand in the middle of their cells. */
 struct Lean { unsigned tw, th; float dx, dy; bool known; unsigned tries, frame; }; std::map<void *, Lean> leans;
 bool WantsLean(void *tex, unsigned tw, unsigned th, const std::vector<Quad> &q, unsigned now) {
  if (!adds.on || !Armed(now) || tw > 2048 || th > 2048) return false; int n = 0; for (auto &x : q) if (GlyphLike(x, tw, th)) n++; if (n < 4) return false;
  auto it = leans.find(tex); if (it != leans.end() && (it->second.tw != tw || it->second.th != th)) { leans.erase(it); it = leans.end(); }
  if (it == leans.end()) { if (leans.size() >= 32) return false; leans[tex] = Lean{ tw, th, 0, 0, false, 1, frameNo }; return true; }
  Lean &l = it->second; if (l.known || l.tries >= 6 || frameNo - l.frame < 20) return false; l.tries++; l.frame = frameNo; return true; }
 // px: the sheet, four bytes a pixel, its first row at v = 0
 void Measure(void *tex, unsigned tw, unsigned th, const std::vector<Quad> &q, const unsigned char *px) {
  struct Box { float dx, dy, size; }; std::vector<Box> v; bool clear = false; for (size_t i = 3; i < (size_t)tw * th * 4 && !clear; i += 4) clear = px[i] < 16;
  for (auto &x : q) { if (!GlyphLike(x, tw, th)) continue; const int u0 = (std::max)(0, (int)(x.u0 * tw + 0.5f)), v0 = (std::max)(0, (int)(x.v0 * th + 0.5f)), u1 = (std::min)((int)tw, (int)(x.u1 * tw + 0.5f)), v1 = (std::min)((int)th, (int)(x.v1 * th + 0.5f));
   int a0 = u1, b0 = v1, a1 = -1, b1 = -1; for (int b = v0; b < v1; b++) for (int a = u0; a < u1; a++) { const unsigned char *p = px + ((size_t)b * tw + a) * 4; if ((clear ? p[3] : (std::max)(p[0], (std::max)(p[1], p[2]))) < 96) continue; a0 = (std::min)(a0, a); a1 = (std::max)(a1, a); b0 = (std::min)(b0, b); b1 = b; }
   if (a1 < 0) continue; const float sx = (x.x1 - x.x0) / (u1 - u0), sy = (x.y1 - x.y0) / (v1 - v0);
   v.push_back(Box{ ((a0 + a1 + 1) / 2.0f - (u0 + u1) / 2.0f) * sx, ((b0 + b1 + 1) / 2.0f - (v0 + v1) / 2.0f) * sy * (x.vUp ? -1 : 1), (std::min)(x.x1 - x.x0, x.y1 - x.y0) }); }
  float top = 0; for (auto &b : v) top = (std::max)(top, b.size); v.erase(std::remove_if(v.begin(), v.end(), [&](const Box &b) { return b.size < top * 0.75f; }), v.end()); if (v.size() < 4) return; // 、っ。 stand low or left in any font
  auto mid = [&](float Box::*m) { std::sort(v.begin(), v.end(), [&](const Box &a, const Box &b) { return a.*m < b.*m; }); return v[v.size() / 2].*m; };
  Lean &l = leans[tex]; l.dx = mid(&Box::dx); l.dy = mid(&Box::dy); l.known = true; if (std::fabs(l.dx) < top * 0.1f) l.dx = 0; if (std::fabs(l.dy) < top * 0.1f) l.dy = 0;
  if (log) log("sheet %p: ink stands %.1f,%.1f from the middle of its quads (%u letters)", tex, l.dx, l.dy, (unsigned)v.size()); }
 // One sentence and the places of its characters. older: a sentence that stands on the page above the newest one.
 bool Say(const Group &g, unsigned line, const std::wstring &t, bool hidden, const std::vector<Rect> &placement, float em, bool older) {
  std::string rects; const auto lean = leans.find(g.tex); const float dx = adds.on && lean != leans.end() ? lean->second.dx : 0, dy = adds.on && lean != leans.end() ? lean->second.dy : 0;
  for (auto r : placement) { r.x0 += dx; r.x1 += dx; r.y0 += dy; r.y1 += dy; const float h = r.y1 - r.y0; if (!ToScreen(g.rt, g.rtW, g.rtH, r)) { if (log && frameNo % 60 == 0) log("rects not mapped yet: render target %p not composited", g.rt); return false; } if (em > 0 && rects.empty() && h > 0) em *= (r.y1 - r.y0) / h;
   char x[64]; snprintf(x, sizeof x, "%s%.0f,%.0f,%.0f,%.0f", rects.empty() ? "" : ";", r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0); rects += x; }
  std::string out = "ToMe_CHARS engine=gpu line=" + std::to_string(line) + " hidden=" + (hidden ? "1" : "0") + " sw=" + std::to_string(bbW) + " sh=" + std::to_string(bbH) + " vx=0 vy=0 vw=" + std::to_string(bbW) + " vh=" + std::to_string(bbH) + " n=" + std::to_string(placement.size()) + " rects=" + rects;
  unsigned col = 0; bool white = false, has = InkOf(g.rt, placement, col, &white); std::string tail, ink;
  if (!older && has) inked.line = line, inked.col = col; else if (!older && !has && !white && this->ink && line && inked.line == line) has = true, col = inked.col;
  if (has) { char x[32]; snprintf(x, sizeof x, " color=%06x", col); ink = x; }
  if (em > 0) { char x[32]; snprintf(x, sizeof x, " em=%.1f", em); tail += x; }
  if (adds.grows) tail += " page=" + std::to_string(adds.pageNo) + (older ? " old=1" : "");
  if (adds.grows && older) { const unsigned solid = LookOf(g.rt, placement) >> 24; if (solid && solid <= 94) tail += " solid=" + std::to_string(solid); }
  tail += " text=" + Utf8(t); if (emit) emit(out + ink + tail);
  if (!older) late = LateInk{ this->ink && hidden && !has && !white ? line : 0, frameNow, g.rt, placement, out, tail };
  return true;
 }
};

using GlyphLearner = OrderedGlyphLearner<NativeGroupOrder>;

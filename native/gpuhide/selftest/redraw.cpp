// Self-test of the page-redraw rule in GlyphQuads.h (CHAOS;CHILD 2026-11-21): a LINE that is the page so far arms the redraw
// window; a new line, the same line, or a shorter text does not.
#include <windows.h>
#include <string>
#include <vector>
#include <map>
#include <set>
#include <unordered_map>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <functional>
#include "../GlyphQuads.h"
int main() {
  int fail = 0; auto ok = [&](bool c, const char *m) { std::printf("%s %s\n", c ? "PASS" : "FAIL", m); if (!c) fail++; };
  ok(GlyphLearner::PageRedraw(L"M7.8最大震度7。この天災は東京を", L"この天災は東京を"), "page = earlier line + current line ends with the line before: redraw");
  ok(!GlyphLearner::PageRedraw(L"流行を創り出していた", L"この天災は東京を"), "a new line is not a redraw");
  ok(!GlyphLearner::PageRedraw(L"この天災は東京を", L"この天災は東京を"), "the same line again is not a redraw");
  ok(!GlyphLearner::PageRedraw(L"東京を", L"この天災は東京を"), "a shorter text is not a redraw");
  ok(!GlyphLearner::PageRedraw(L"xa", L"a"), "a one-character line never arms it");
  GlyphLearner L; L.learned = true;
  L.Line(L"この天災は東京を", 1000); ok(L.redrawUntil == 0, "first line: no redraw window");
  L.Line(L"M7.8最大震度7。 この天災は東京を", 2000); ok(L.redrawUntil == 2000 + GlyphLearner::RedrawMs, "page redrawn: window armed for RedrawMs");
  L.Line(L"流行を創り出していた", 3000); ok(L.redrawUntil == 0, "next line: window closed");
  /* ruby (STEINS;GATE r25): a half-height glyph right on top of a body glyph of the line is its ruby; elsewhere it is not */
  GlyphLearner R; R.learned = true; R.glyphH = 32; R.lastRects = { GlyphLearner::Rect{ 400, 700, 432, 732 }, GlyphLearner::Rect{ 432, 700, 464, 732 } };
  ok(R.RubySized(16) && !R.RubySized(32) && !R.RubySized(8), "ruby height is about half the body height");
  ok(R.RubyOver(GlyphLearner::Rect{ 405, 680, 421, 696 }), "a small glyph just above a body glyph is its ruby");
  ok(!R.RubyOver(GlyphLearner::Rect{ 600, 680, 616, 696 }), "a small glyph above nothing is not ruby");
  ok(!R.RubyOver(GlyphLearner::Rect{ 405, 600, 421, 616 }), "a small glyph far above the line is not ruby");
  ok(!R.RubyOver(GlyphLearner::Rect{ 405, 740, 421, 756 }), "a small glyph under the line is not ruby");
  /* name plate and text from one glyph sheet, the name in a draw call of its own, the text typed out one character per 3 frames
     (OPT drawBatches): the text's places are the text's, the name stays in the frame */
  for (bool on : { false, true }) {
    std::vector<std::string> sent; GlyphLearner G; G.drawBatches = on; G.emit = [&](const std::string &s) { if (s.find("ToMe_CHARS") == 0) sent.push_back(s); };
    unsigned now = 1000; int nameDropped = 0, textShown = 0; void *tex = (void *)1;
    auto quads = [](float x, float y, float h, int count, int cell) { std::vector<Quad> v; for (int i = 0; i < count; i++) { Quad q{}; q.x0 = x + i * (h - 2); q.y0 = y; q.x1 = q.x0 + h; q.y1 = y + h; q.u0 = ((cell + i) % 56) / 56.f; q.v0 = ((cell + i) / 56) / 47.f; q.u1 = q.u0 + 1 / 56.f; q.v1 = q.v0 + 1 / 47.f; v.push_back(q); } return v; };
    auto play = [&](const wchar_t *text, int chars, int name, int cell, int still) { G.Line(text, now); for (int f = 0; f < chars * 3 + still; f++, now += 16) { int typed = (std::min)(chars, f / 3);
        if (name) { auto d = G.Draw(tex, 1792, 1504, nullptr, 1280, 720, 1280, 720, quads(310, 500, 30, name, 900), now); if (f > chars * 3 + 20) nameDropped += (int)d.size(); }
        if (typed) { auto d = G.Draw(tex, 1792, 1504, nullptr, 1280, 720, 1280, 720, quads(340, 550, 32, typed, cell), now); if (f > chars * 3 + 20) textShown += typed - (int)d.size(); }
        G.Frame(now, 1280, 720); } };
    play(L"熱…イ‥‥熱イ‥‥", 9, 0, 0, 40); play(L"オマ…エ‥‥ハ‥‥‥", 10, 3, 100, 40); std::string last = sent.empty() ? "" : sent.back();
    bool text = last.find(" n=10 rects=340,550,32,32;370,550") != std::string::npos;
    if (!on) { ok(!text && nameDropped > 0, "without draw batches the name is taken for the line's first characters (the kernel)"); continue; }
    ok(text, "draw batches: the named line is placed on its own characters"); ok(nameDropped == 0, "draw batches: the name stays in the frame"); ok(textShown == 0, "draw batches: the text is left out of the frame");
    nameDropped = textShown = 0; play(L"もう大丈夫…", 6, 3, 200, 40); ok(sent.back().find(" n=6 rects=340,550,32,32") != std::string::npos && !nameDropped && !textShown, "draw batches: a line of name length + 3 keeps its places");
    // the box moves up (no other text on the screen): followed once it stands still
    G.Line(L"移った先の文", now); for (int f = 0; f < 60; f++, now += 16) { G.Draw(tex, 1792, 1504, nullptr, 1280, 720, 1280, 720, quads(340, 300, 32, 6, 300), now); G.Frame(now, 1280, 720); }
    ok(sent.back().find(" n=6 rects=340,300,32,32") != std::string::npos, "draw batches: a text box that moved up is followed");
  }
  return fail ? 1 : 0;
}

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
  /* the reader's line follows the text box (OPT followText): a menu over the game's blurred picture, a box put away, the box back */
  for (bool on : { false, true }) for (bool always : { false, true }) {
    std::vector<std::string> box; GlyphLearner G; G.followText = on; G.emit = [&](const std::string &s) { if (s.find("ToMe_GPUHIDE box ") == 0) box.push_back(s.substr(17)); };
    unsigned now = 1000; void *tex = (void *)1, *page = (void *)2, *half = (void *)3;
    auto frames = [&](int count, bool text, bool blur) { for (int f = 0; f < count; f++, now += 16) {
        if (text) { std::vector<Quad> v; for (int i = 0; i < 6; i++) { Quad q{}; q.x0 = 340.f + i * 30; q.y0 = 550; q.x1 = q.x0 + 32; q.y1 = 582; q.u0 = i / 56.f; q.u1 = q.u0 + 1 / 56.f; q.v1 = 1 / 47.f; q.first = i; v.push_back(q); } G.Draw(tex, 1792, 1504, page, 1280, 720, 1280, 720, v, now); }
        G.Sampled(page, nullptr); if (blur) { G.Sampled(page, half); G.Sampled(half, page); }
        G.Frame(now, 1280, 720); } };
    G.Line(L"もう大丈夫…", now); frames(60, true, always); const size_t still = box.size(); frames(4, false, always); frames(20, true, always); const size_t blink = box.size();
    frames(30, true, true); const std::string menu = box.empty() ? "" : box.back(); frames(10, true, always); const std::string left = box.empty() ? "" : box.back();
    frames(40, false, false); const std::string gone = box.empty() ? "" : box.back(); G.Off(); G.Line(L"もう大丈夫…", now); frames(20, false, always); const std::string again = box.empty() ? "" : box.back(); G.Line(L"次の台詞です", now); frames(1, true, always); const std::string next = box.empty() ? "" : box.back();
    if (!on) { ok(box.empty(), "the box is not followed without the option (the kernel)"); continue; }
    ok(!still && !blink, "follow text: a line that stands, and one missing for four frames, says nothing");
    if (always) ok(menu.empty(), "follow text: a game that repaints its picture on every frame is not under a menu"); else ok(menu == "0" && left == "1", "follow text: a menu over the blurred picture takes the line away and gives it back");
    ok(again == "0", "follow text: the same line armed again does not bring back a box that is still away");
    ok(gone == "0" && next == "1", "follow text: the box put away takes the line away, the next line brings it back");
  }
  /* the box pages through old lines (a log) without a line of the hook: that text is the game's own; a run of dots handed over as one
     character; as many characters in the key help under the box */
  { std::vector<std::string> box{ "-" }; std::string chars; GlyphLearner G; G.followText = G.drawBatches = true; G.emit = [&](const std::string &s) { if (s.find("ToMe_GPUHIDE box ") == 0) box.push_back(s.substr(17)); if (s.find("ToMe_CHARS") == 0) chars = s; };
    unsigned now = 1000; int left = 0; void *tex = (void *)1;
    auto row = [](float x, float y, float h, int count, int cell, bool same) { std::vector<Quad> v; for (int i = 0; i < count; i++) { Quad q{}; q.x0 = x + i * (h - 2); q.y0 = y; q.x1 = q.x0 + h; q.y1 = y + h; q.u0 = (cell + (same ? 0 : i)) / 56.f; q.u1 = q.u0 + 1 / 56.f; q.v1 = 1 / 47.f; q.first = i; v.push_back(q); } return v; };
    auto frames = [&](int f, int count, int cell, bool same, bool typed) { for (int k = 0; k < f; k++, now += 16) { const int c = typed ? (std::min)(count, k / 3) : count;
        if (c) { auto q = row(340, 550, 32, c, cell, same); left = c - (int)G.Draw(tex, 1792, 1504, nullptr, 1280, 720, 1280, 720, q, now).size(); }
        G.Draw(tex, 1792, 1504, nullptr, 1280, 720, 1280, 720, row(600, 686, 20, 6, 40, false), now); G.Frame(now, 1280, 720); } };
    frames(30, 0, 0, false, false); G.Line(L"もう大丈夫…", now); frames(100, 6, 0, false, true); ok(chars.find(" n=6 rects=340,550,32,32") != std::string::npos && !left, "as many characters in the key help are not the line");
    frames(60, 8, 10, false, false); ok(box.back() == "0" && left == 8, "follow text: old text paged through in the box is left to the game, the reader's line goes");
    frames(10, 6, 0, false, false); ok(box.back() == "1" && !left, "follow text: the line back in the box is hidden and read again");
    frames(60, 7, 5, true, false); ok(box.back() == "0" && left == 7, "follow text: an old line of one character that the line has too is old text all the same"); frames(10, 6, 0, false, false);
    chars.clear(); G.Line(L"‥", now); frames(100, 9, 20, true, true); ok(chars.find(" n=1 rects=340,550,32,32") != std::string::npos && !left, "a run of one character that came as a single one is placed on its first glyph");
    chars.clear(); G.Line(L"ココは‥ド", now); frames(60, 5, 30, false, true); ok(chars.find(" n=5 rects=340,550,32,32") != std::string::npos && !left && box.back() == "1", "the line after it is placed whole"); }
  /* the box comes back after a scene change: the key help, from a sheet of its own or small letters of the text's sheet with icons from
     another, slides in before the first character of the line and has as many quads as the line has characters */
  for (bool own : { true, false }) { std::string first, last; GlyphLearner G; G.followText = G.drawBatches = true; G.emit = [&](const std::string &s) { if (s.find("ToMe_CHARS") == 0) { if (first.empty()) first = s; last = s; } };
    unsigned now = 1000; int left = 0;
    auto row = [](float x, float y, float h, int count, int cell) { std::vector<Quad> v; for (int i = 0; i < count; i++) { Quad q{}; q.x0 = x + i * (h - 2); q.y0 = y; q.x1 = q.x0 + h; q.y1 = y + h; q.u0 = (cell + i) / 56.f; q.u1 = q.u0 + 1 / 56.f; q.v1 = 1 / 47.f; q.first = i; v.push_back(q); } return v; };
    auto frames = [&](int f, int count, int cell, bool help, int text) { for (int k = 0; k < f; k++, now += 16) { const int c = k < text ? 0 : (std::min)(count, (k - text) / 3);
        if (c) left = c - (int)G.Draw((void *)1, 1792, 1504, nullptr, 1280, 720, 1280, 720, row(340, 550, 32, c, cell), now).size();
        const float y = 686.f + (std::max)(0, 12 - k * 3);
        if (help) G.Draw((void *)2, 1024, 1024, nullptr, 1280, 720, 1280, 720, row(600, y, 20, own ? 12 : 6, 30), now);
        if (help && !own) G.Draw((void *)1, 1792, 1504, nullptr, 1280, 720, 1280, 720, row(720, y, 20, 6, 40), now); G.Frame(now, 1280, 720); } };
    G.Line(L"もう大丈夫だよ…", now); frames(100, 8, 0, true, 0); frames(60, 0, 0, false, 0); first.clear();
    G.Line(L"♪～～♪～♪～♪～～～…", now); frames(120, 12, 10, true, 20);
    ok(first.find(" n=12 rects=340,550,32,32") != std::string::npos && last.find(" n=12 rects=340,550,32,32") != std::string::npos && !left, "as many quads in the key help that comes back first are not the line"); }
  return fail ? 1 : 0;
}

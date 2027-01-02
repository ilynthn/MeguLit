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
  /* 2027-01-02 (うたわれるもの): a box that fades away takes its letters to alpha 0 and the game goes on drawing them, all but clear, for a second and more.
     The reader's line stayed on the bare picture for as long. Letters that fade in at the start of a line say nothing */
  { std::vector<std::string> box{ "-" }; GlyphLearner G; G.followText = true; G.emit = [&](const std::string &s) { if (s.find("ToMe_GPUHIDE box ") == 0) box.push_back(s.substr(17)); };
    unsigned now = 1000; void *tex = (void *)1, *page = (void *)2;
    auto frame = [&](unsigned a) { std::vector<Quad> v; for (int i = 0; i < 6; i++) { Quad q{}; q.x0 = 340.f + i * 30; q.y0 = 550; q.x1 = q.x0 + 32; q.y1 = 582; q.u0 = i / 56.f; q.u1 = q.u0 + 1 / 56.f; q.v1 = 1 / 47.f; q.first = i; q.hasCol = true; q.col = a << 24 | 0x281018; v.push_back(q); }
      G.Draw(tex, 1792, 1504, page, 1280, 720, 1280, 720, v, now); G.Frame(now, 1280, 720); now += 16; };
    G.Line(L"もう大丈夫…", now); for (unsigned a = 0; a < 255; a += 15) frame(a); for (int i = 0; i < 60; i++) frame(255); const bool still = box.size() == 1;
    for (int a = 240; a > 0; a -= 20) frame(a); const unsigned clear = now; while (box.back() != "0" && now - clear < 2000) frame(0); ok(still && box.back() == "0" && now - clear <= 150, "follow text: letters drawn all but clear are gone with their box");
    for (int a = 0; a < 255; a += 20) frame(a); ok(box.back() == "1", "follow text: and back when the box fades in again"); }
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
  /* a page drawn whole on every frame, one draw call for all its sentences and thirty-four of them for the outline, the quads as tall as
     the ink, into a picture that reaches the window by two more pictures (OPT pageAdds + the way of OPT targetMap) */
  for (bool on : { false, true }) {
    struct Told { std::string head, rects, tail; int n; }; std::map<std::string, Told> told; std::vector<std::string> order, box; std::string firstRects; GlyphLearner G; G.drawBatches = G.followText = true; G.SetPageAdds(on);
    auto utf = [](const std::wstring &w) { return GlyphLearner::Utf8(w); };
    G.emit = [&](const std::string &s) { if (s.find("ToMe_GPUHIDE box ") == 0) box.push_back(s.substr(17)); if (s.find("ToMe_CHARS")) return; const size_t r = s.find(" rects="), e = s.find(' ', r + 1), x = s.find(" text="); Told t{ s.substr(0, r), s.substr(r + 7, e - r - 7), s.substr(e, x - e), 0 }; t.n = 1 + (int)std::count(t.rects.begin(), t.rects.end(), ';'); if (firstRects.empty()) firstRects = t.rects; told[s.substr(x + 6)] = t; order.push_back(s.substr(x + 6)); };
    unsigned now = 5000; void *sheet = (void *)9, *text = (void *)3, *scene = (void *)1, *last = (void *)5; std::map<wchar_t, int> cells;
    int shown = 0, chars = 0, flash = 0; // of the page's newest frame: ink left on the screen, ink there was; the most ever left in a frame
    // rows of 20 letters 52 px apart, 63 px from row to row; ^ = the letter before it carries two small readings
    auto page = [&](const std::vector<std::wstring> &rows, float x0, float y0) { std::vector<Quad> v; float x = x0, y = y0; int col = 0; Quad q{}; q.x0 = q.x1 = x0; q.y0 = q.y1 = y0; v.push_back(q);
      auto put = [&](wchar_t c, float l, float t, float w, float h) { const int k = cells.emplace(c, (int)cells.size()).first->second; Quad a{}; a.x0 = l; a.y0 = t; a.x1 = l + w; a.y1 = t + h; a.u0 = (k % 18) * 56 / 1024.f; a.v0 = (k / 18) * 56 / 1024.f; a.u1 = a.u0 + w / 1024.f; a.v1 = a.v0 + h / 1024.f; a.first = (unsigned)v.size(); v.push_back(a); };
      for (auto &r : rows) { for (wchar_t c : r) { if (c == L'\n') { x = x0; y += 63; col = 0; continue; } if (c == L'^') { put(L'\x1', x - 50, y - 17, 20, 18); put(L'\x2', x - 26, y - 17, 20, 18); continue; }
          if (col == 20) { x = x0; y += 63; col = 0; } if (c == L'\x3000') { x += 52; col++; continue; }
          if (c == L'\x3001') put(c, x + 3, y + 36, 13, 15); else if (c == L'\x3002') put(c, x + 3, y + 34, 17, 17); else if (c == L'\x3063') put(c, x + 9, y + 20, 33, 29); else if (c == L'\x2015') put(c, x, y + 24, 52, 4); else if (c == L'\x2026') put(c, x + 4, y + 23, 44, 7); else put(c, x + 1, y + (float)((int)c % 3), 48, 47 + (float)((int)c % 4));
          x += 52; col++; } } return v; };
    auto frames = [&](int count, const std::vector<Quad> &q) { for (int f = 0; f < count; f++, now += 16) { int left = 0;
        if (q.size() > 1) for (int k = 0; k < 34; k++) { auto o = q; const float dx = k == 33 ? 0.f : (float)(k % 5) - 2, dy = k == 33 ? 0.f : (float)(k / 7) - 2; for (auto &a : o) { a.x0 += dx; a.x1 += dx; a.y0 += dy; a.y1 += dy; } left = (int)o.size() - 1 - (int)G.Draw(sheet, 1024, 1024, text, 1920, 1080, 1920, 1061, o, now).size(); }
        G.AddHop(text, PictureHop{ scene, 0, 1080, 1920, 0, 0, 0, 1920, 1080, 1080 }); G.AddHop(scene, PictureHop{ last, 0, 1080, 1920, 0, 0, 0, 1920, 1080, 1080 }); G.AddHop(last, PictureHop{ nullptr, 0, 1080, 1920, 0, 17, 0, 1903, 1061, 1061 });
        G.Frame(now, 1920, 1061); shown = left; chars = (int)q.size() - 1; flash = (std::max)(flash, left); } };
    auto at = [&](const wchar_t *t) { return told[utf(t)]; };
    const std::wstring a = L"\x3000それは、稲妻のような切っ先だった。\n", b = L"\x3000心臓を串刺しにせんと繰り出される槍の穂先。\n", c = L"\x3000躱そうとする試みは^、無意味だろう。\n", d = L"\x3000それが稲妻である以上、", e = L"人の目では捉えられない。\n", f = L"\x3000だが。\n", g = L"――――……。\n";
    auto line = [&](std::wstring t) { t.erase(std::remove(t.begin(), t.end(), L'^'), t.end()); G.Line(t, now); };
    frames(20, {}); line(a); frames(40, page({ a }, 358, 210));
    if (on) ok(at(L"それは、稲妻のような切っ先だった。").n == 17 && !shown, "page adds: the first sentence is placed, its commas and small letters are left out too"); else ok(shown == 4, "without page adds the small letters stay on the screen (the kernel)");
    if (on) ok(firstRects == at(L"それは、稲妻のような切っ先だった。").rects, "page adds: the first report of the first sentence already has the letters' size");
    flash = 0; frames(3, page({ a, b }, 358, 210)); line(b); frames(40, page({ a, b }, 358, 210));
    if (!on) { ok(!told.count(utf(L"心臓を串刺しにせんと繰り出される槍の穂先。")), "without page adds the second sentence of the page has no place (the kernel)"); continue; }
    ok(at(L"心臓を串刺しにせんと繰り出される槍の穂先。").n == 21 && !shown, "page adds: the sentence at the page's end is placed on its own characters");
    ok(at(L"それは、稲妻のような切っ先だった。").tail.find(" old=1") != std::string::npos && at(L"心臓を串刺しにせんと繰り出される槍の穂先。").tail.find(" old") == std::string::npos, "page adds: the sentence above is told as an older one of the page");
    { // what has been read fades to 41 %: told once more when it has settled, the newest sentence is left alone
      auto seen = [&](unsigned alpha) { auto q = page({ a, b }, 358, 210); for (size_t i = 1; i < q.size(); i++) q[i].hasCol = true, q[i].col = (i <= 17 ? alpha : 255u) << 24 | 0xffffff; return q; }; const int before = (int)order.size();
      G.ink = true; for (unsigned k = 255; k > 105; k -= 10) frames(1, seen(k)); frames(40, seen(105)); G.ink = false;
      ok(at(L"それは、稲妻のような切っ先だった。").tail.find(" solid=41") != std::string::npos && at(L"心臓を串刺しにせんと繰り出される槍の穂先。").tail.find(" solid=") == std::string::npos && (int)order.size() == before + 1, "page adds: a sentence the game dims once it is read is told once more, as solid as it is now"); }
    ok(at(L"心臓を串刺しにせんと繰り出される槍の穂先。").rects.find("419,268,51,51;470,268,51,51") == 0, "page adds: through two pictures into the window, a cell as wide as the letters stand apart");
    flash = 0; line(c); frames(40, page({ a, b, c }, 358, 210)); ok(at(L"躱そうとする試みは、無意味だろう。").n == 17 && !shown && !flash, "page adds: the readings over a word are no letters of the sentence and go with it, no frame shows a new one");
    // the readings from a sheet of their own, in a draw call of their own; the same small letters elsewhere are not the sentence's
    { auto tiny = [&](float x, float y) { std::vector<Quad> v; for (int k = 0; k < 2; k++) { Quad r{}; r.x0 = x + k * 26; r.y0 = y; r.x1 = r.x0 + 20; r.y1 = y + 18; r.u0 = k * 30 / 1024.f; r.u1 = r.u0 + 20 / 1024.f; r.v1 = 18 / 1024.f; r.first = (unsigned)k; v.push_back(r); } return v; };
      const auto body = page({ a, b, c }, 358, 210); G.Draw(sheet, 1024, 1024, text, 1920, 1080, 1920, 1061, body, now); const size_t over = G.Draw((void *)11, 1024, 1024, text, 1920, 1080, 1920, 1061, tiny(body[3].x0, body[3].y0 - 20), now).size(), away = G.Draw((void *)11, 1024, 1024, text, 1920, 1080, 1920, 1061, tiny(1500, 900), now).size(); G.Frame(now, 1920, 1061); now += 16;
      ok(over == 2 && !away, "page adds: readings drawn from a sheet of their own go with the word they stand on"); }
    line(d); frames(2, page({ a, b, c, d + e }, 358, 210)); frames(35, page({ a, b, c, d + e }, 358, 210)); line(e); frames(40, page({ a, b, c, d + e }, 358, 210));
    ok(at(L"それが稲妻である以上、").n == 11 && at(L"人の目では捉えられない。").n == 12 && !shown, "page adds: a sentence handed over in two parts is placed in two parts");
    frames(60, page({ a, b, c, d + e, f }, 358, 210)); ok(shown == 3, "page adds: what no sentence fits stays on the screen");
    line(g); frames(40, page({ a, b, c, d + e, f, g }, 358, 210)); ok(at(L"――――……。").n == 7 && shown == 3, "page adds: the next one is found behind it, a row of dashes and dots");
    G.readOnly = true; frames(5, page({ a, b, c, d + e, f, g }, 358, 210)); ok(shown == chars, "page adds: the original shown again is whole"); G.readOnly = false; order.clear(); frames(5, page({ a, b, c, d + e, f, g }, 358, 210)); ok(shown == 3 && order.size() == 6, "page adds: hidden again, every sentence is told again");
    const auto log = page({ b, c, d + e, a, a }, 200, 120); box.assign(1, "1"); frames(12, log); ok(box.back() == "0", "page adds: the text box is away at once when a log covers the page"); frames(48, log); ok(shown == chars && box.back() == "0", "page adds: a log from the same sheet is the game's own"); order.clear(); frames(2, page({ a, b, c, d + e, f, g }, 358, 210)); ok(box.back() == "1", "page adds: the text box is back with the page"); ok(shown == 3 && order.size() == 6, "page adds: the page back from behind it is hidden and told again");
    flash = 0; frames(3, page({ c }, 358, 210)); line(c); frames(40, page({ c }, 358, 210)); ok(!flash && at(L"躱そうとする試みは、無意味だろう。").rects.find("419,206,51,51") == 0 && at(L"躱そうとする試みは、無意味だろう。").tail != at(L"――――……。").tail, "page adds: a new page starts from its first character");
    G.Off(); frames(3, page({ c }, 358, 210)); ok(shown == chars, "page adds: OFF gives the page back"); order.clear(); line(c); frames(3, page({ c }, 358, 210)); ok(!shown && order.size() == 1, "page adds: the same sentence armed again is hidden and told again");
    G.Off(); frames(60, page({ c, a }, 358, 210)); frames(60, page({ c, a, b }, 358, 210)); ok(shown == chars, "page adds: OFF, the sentences that come are the game's own"); order.clear(); line(a); line(b); frames(3, page({ c, a, b }, 358, 210)); ok(!shown && order.size() == 3, "page adds: sentences that came while it was off are found once they are handed over");
    line(d); frames(50, {}); ok(box.back() == "1", "page adds: a sentence may take a moment to be drawn"); frames(50, {}); ok(box.back() == "0", "page adds: a sentence whose page is already over does not stay in the reader"); frames(4, page({ d }, 358, 210)); ok(box.back() == "1", "page adds: drawn after all, it is back");
    /* 2026-12-25 the game started again at a save: its page comes as one text that begins with the sentences above the newest one twice, and the
       game draws ―― itself without telling the hook. The first page there is, so nothing on it was found before */
    { const std::wstring h = L"「―――問おう。貴方が、私の主人か」\n", i = L"\x3000闇を弾く声で、彼女は言った。\n", said = L"「問おう。貴方が、私の主人か」", once = said + L"　闇を弾く声で、彼女は言った。"; const wchar_t *flat = L"「問おう。貴方が、私の主人か」闇を弾く声で、彼女は言った。";
      const auto say = G.emit; std::string known; auto fresh = [&](const std::string &k) { G = GlyphLearner(); G.drawBatches = G.followText = G.remember = true; G.SetPageAdds(true); G.emit = [&, say](const std::string &t) { if (t.find("ToMe_GPUHIDE known ") == 0) known = t.substr(19); say(t); }; if (!k.empty()) G.Known(k); told.clear(); order.clear(); box.assign(1, "1"); };
      fresh(""); frames(20, {}); line(h); frames(40, page({ h }, 358, 210)); line(i); frames(40, page({ h, i }, 358, 210)); line(c); frames(60, page({ c }, 358, 210)); const std::string kept = known; ok(kept.find("v=1 ") == 0, "page said twice: the place of the text is known");
      line(a + a + b); frames(4, page({ a, b }, 358, 210)); ok(at(L"それは、稲妻のような切っ先だった。心臓を串刺しにせんと繰り出される槍の穂先。").n == 38 && !shown, "page said twice: a save loaded later is placed as the page stands"); 
      fresh(kept); frames(20, {}); G.Line(said + once, now); flash = 0; frames(4, page({ h, i }, 358, 210)); ok(at(flat).n == 29 && at(flat).rects.find("368,206,51,51;572,206,51,51") == 0, "page said twice: so is the first page after a new start, its letters on their own places");
      frames(200, page({ h, i }, 358, 210)); ok(shown == 3 && known.find("v=1 ") == 0, "page said twice: it stays left out, what was known holds"); G.Line(said + once, now); order.clear(); frames(20, page({ h, i }, 358, 210)); ok(order.empty() && shown == 3, "page said twice: armed again it is the same line");
      flash = 0; line(c); frames(40, page({ h, i, c }, 358, 210)); ok(at(L"躱そうとする試みは、無意味だろう。").n == 17 && shown == 3, "page said twice: the sentence after it goes on the page");
      const std::wstring twice = L"「やめろ！やめろ！誰か」"; fresh(kept); G.Line(twice, now); for (size_t k = 1; k <= twice.size(); k++) frames(12, page({ twice.substr(0, k) }, 358, 210)); ok(at(twice.c_str()).n == 12 && !shown && order.size() == 1, "a sentence that does say it twice is placed whole");
      const std::wstring again = L"やめてくれ！やめてくれ！頼む！"; fresh(kept); G.Line(again, now); for (size_t k = 1; k <= again.size(); k++) frames(12, page({ again.substr(0, k) }, 358, 210)); ok(at(again.c_str()).n == 15 && !shown && order.size() == 1, "so is one that begins with it");
      /* 2026-12-26 the same game: a page of three sentences comes with both older ones twice, and what was known of the game was thrown away over it */
      fresh(kept); frames(20, {}); line(a + a + b + b + c); frames(200, page({ a, b, c }, 358, 210)); ok(at(L"それは、稲妻のような切っ先だった。心臓を串刺しにせんと繰り出される槍の穂先。躱そうとする試みは、無意味だろう。").n == 55 && !shown && known.find("v=1 ") == 0, "page said twice: every sentence but the newest of three");
      /* the same save: its page stands lower than every page seen before, and the original stayed until the next page */
      ok(kept.find(" pg=1") != std::string::npos, "a page that grows is known as one"); fresh(kept); frames(20, {}); line(a + a + b + b + c); flash = 0; frames(60, page({ a, b, c }, 358, 520)); ok(at(L"それは、稲妻のような切っ先だった。心臓を串刺しにせんと繰り出される槍の穂先。躱そうとする試みは、無意味だろう。").n == 55 && !shown && !flash, "the first page after a new start is left out on whatever row it begins, from its first frame");
      /* 2027-01-01 another game of that engine, continued where it was left: the page of six sentences came in three texts, cut in the middle of them */
      { const std::wstring s1 = L"\x3000しゃらん、という華麗な音。\n", s2 = L"\x3000否。目前に降り立った音は、真実鉄よりも重い。\n", s3 = L"\x3000およそ華やかさとは無縁であり、纏った鎧の無骨さは凍てついた夜気そのものだ。\n", s4 = L"\x3000華美な響きなど有る筈がない。\n", s5 = L"\x3000本来響いた音は鋼。\n", s6 = L"\x3000ただ、それを鈴の音に変えるだけの美しさを、その騎士が持っていただけ。\n";
        auto bare = [](const std::wstring &t) { std::wstring o; for (wchar_t k : t) if (!Blank(k)) o += k; return o; }; const auto six = page({ s1, s2, s3, s4, s5, s6 }, 358, 210);
        fresh(kept); frames(20, {}); flash = 0; line(s1); frames(38, six); line(s1 + s2 + s2 + s3 + s3 + s4 + s4 + s5); frames(18, six); line(s5 + s6); frames(200, six);
        const std::wstring above = bare(s2 + s3 + s4), newest = bare(s5 + s6); ok(!shown && known.find("v=1 ") == 0, "a page handed over in three texts: it is left out, and what was known holds");
        ok(told[utf(newest)].n == (int)newest.size() && told[utf(newest)].tail.find(" old") == std::string::npos, "a page handed over in three texts: the newest is placed on its own characters");
        int placed = 0; for (auto &t : told) placed += t.second.n; ok(placed == (int)bare(s1 + s2 + s3 + s4 + s5 + s6).size(), "a page handed over in three texts: every character of the page is told once");
        line(c); frames(60, page({ c }, 358, 210)); ok(!shown && at(L"躱そうとする試みは、無意味だろう。").n == 17, "the sentence after it goes on as ever");
        // three texts that do not add up: nothing is hidden, and it is the next sentence by itself that decides
        fresh(kept); line(s1); frames(20, page({ a, b }, 358, 210)); line(s3); line(s4); frames(200, page({ a, b }, 358, 210)); ok(shown == chars && known.find("none") == std::string::npos, "texts that came together and do not fit: the page is the game's, what was known is not given up yet");
        frames(6, {}); line(c); frames(60, page({ c }, 358, 210)); ok(!shown && at(L"躱そうとする試みは、無意味だろう。").n == 17, "the next one holds: left out and placed"); }
      // learning mode switched on over a page that stands already: the sentence that comes is placed and told as hidden, the ones above stay the game's
      { const std::wstring m = L"\x3000躱そうとする試みは無意味だろう。\n"; fresh(""); frames(260, page({ a, b }, 358, 210)); line(m); frames(60, page({ a, b, m }, 358, 210)); const int above = (int)page({ a, b }, 358, 210).size() - 1; const auto t = at(L"躱そうとする試みは無意味だろう。");
        ok(shown == above && t.n == 16 && t.head.find("hidden=1") != std::string::npos, "switched on in the middle of a page: its newest sentence is taken over whole, those above stay the game's");
        line(d); frames(60, page({ a, b, m, d }, 358, 210)); ok(shown == above && at(L"それが稲妻である以上、").n == 11, "switched on in the middle of a page: so is the sentence after it"); }
      fresh(kept); line(c); frames(200, page({ a, b }, 358, 520)); ok(shown == chars && known == "none", "one that is not the sentence stays, and what was known is given up"); known = "";
      /* back to the title and on from there: the page opens on the very sentence it was left on, the letters of the sheet put elsewhere */
      fresh(kept); line(c); frames(60, page({ c }, 358, 210)); ok(!shown, "written anew: the sentence is left out"); frames(60, {}); ok(box.back() == "0", "written anew: the box is away on the title");
      line(c); frames(60, page({ L"はい\n", L"いいえ\n" }, 700, 500)); ok(box.back() == "0" && shown == chars, "written anew: kept armed by the bridge, it does not come back over the title's own text");
      cells.clear(); for (wchar_t k = 0; k < 40; k++) cells[(wchar_t)(0xE000 + k)] = k; G.again = true; line(c); order.clear(); frames(20, {}); ok(box.back() == "0", "written anew: not before it is drawn"); frames(60, page({ c }, 358, 210)); ok(box.back() == "1" && !shown && at(L"躱そうとする試みは、無意味だろう。").n == 17 && !order.empty(), "written anew: it is left out again and told again"); }
  }
  /* the way into the window: upside down pictures, a picture nobody drew lately, one that comes back to itself */
  { GlyphLearner G; void *a = (void *)1, *b = (void *)2; auto to = [&](GlyphLearner::Rect r, bool &found) { found = G.ToScreen(a, 1000, 500, r); return r; }; bool found = false; G.bbW = 1280; G.bbH = 720;
    G.AddHop(a, PictureHop{ b, 0, 0, 1000, 500, 0, 0, 1000, 500, 500 }); to({ 100, 50, 200, 100 }, found); ok(!found, "target map: a picture that never reaches the window has no place in it");
    G.AddHop(b, PictureHop{ a, 0, 500, 1000, 0, 0, 0, 1000, 500, 500 }); to({ 100, 50, 200, 100 }, found); ok(!found, "target map: two pictures drawn into each other end");
    G.AddHop(b, PictureHop{ nullptr, 0, 0, 1000, 500, 0, 0, 2000, 1000, 1000 }); const auto r = to({ 100, 50, 200, 100 }, found); ok(found && r.x0 == 200 && r.y0 == 100 && r.x1 == 400 && r.y1 == 200, "target map: turned over twice is upright");
    for (int i = 0; i < 6; i++) G.Frame(1000 + i * 16, 1280, 720); to({ 100, 50, 200, 100 }, found); ok(!found, "target map: a picture not drawn for some frames is forgotten"); }
  return fail ? 1 : 0;
}

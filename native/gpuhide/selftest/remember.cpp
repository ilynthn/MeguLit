// SPDX-License-Identifier: GPL-3.0-or-later
// OPT remember / KNOWN of the glyph learner (GlyphQuads.h Memory): what one start of a game learned hides the first sentence of the next one, and a
// font sheet made anew in the same start; what does not hold is dropped and learned again, the game's text in the frame. Exit code = failures.
#include <windows.h>
#include <string>
#include <vector>
#include <map>
#include <set>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <functional>
#include "../GlyphQuads.h"
struct Game { // draws its whole text every frame, one character more every third one
  GlyphLearner G; std::vector<std::string> said; unsigned now = 1000; void *tex; float x = 340, y = 550, h = 32; int w = 1280, high = 720, seen = 0, last = 0;
  Game(void *sheet, bool remember, const std::string &known = "") : tex(sheet) { G.drawBatches = true; G.remember = remember; G.emit = [this](const std::string &s) { said.push_back(s); }; if (!known.empty()) G.Known(known); }
  static std::vector<Quad> quads(float x, float y, float h, int count, int cell) { std::vector<Quad> v; for (int i = 0; i < count; i++) { Quad q{}; q.x0 = x + i * (h - 2); q.y0 = y; q.x1 = q.x0 + h; q.y1 = y + h; q.u0 = ((cell + i) % 40) / 41.0f; q.v0 = ((cell + i) / 40) / 41.0f; q.u1 = q.u0 + 32 / 1792.0f; q.v1 = q.v0 + 32 / 1504.0f; v.push_back(q); } return v; }
  // seen: characters of the text left in any frame; last: in the last one. name: from the same sheet, in a draw of its own
  int name = 0; int nameLost = 0;
  void play(const wchar_t *text, int chars, int cell, int still = 60) { G.Line(text, now); seen = 0;
    for (int f = 0; f < chars * 3 + still; f++, now += 16) { const int typed = (std::min)(chars, f / 3 + 1);
      if (name) nameLost += (int)G.Draw(tex, 1792, 1504, nullptr, w, high, w, high, quads(310, 500, 30, name, 1100), now).size();
      last = typed - (int)G.Draw(tex, 1792, 1504, nullptr, w, high, w, high, quads(x, y, h, typed, cell), now).size(); seen += last; G.Frame(now, w, high); } }
  std::string known() const { std::string k; for (auto &s : said) if (s.find("ToMe_GPUHIDE known ") == 0) k = s.substr(19); return k; }
  bool placed(const char *at) const { for (auto &s : said) if (s.find("ToMe_CHARS") == 0 && s.find("hidden=1") != std::string::npos && s.find(at) != std::string::npos) return true; return false; }
};
int main() {
  int fail = 0; auto ok = [&](bool c, const char *m) { std::printf("%s %s\n", c ? "PASS" : "FAIL", m); if (!c) fail++; };
  void *one = (void *)0x1000, *two = (void *)0x2000, *three = (void *)0x3000;
  Game first(one, true); first.play(L"最初の台詞は覚える。", 10, 0); ok(first.seen > 0, "first start: the first sentence is learned on, the game draws it"); first.play(L"次からは隠れる。", 8, 40); ok(first.seen == 0, "the next one is hidden");
  const std::string known = first.known(); ok(known.find("v=1 rt=1280,720,1 bb=1280,720 ") == 0, "what was learned is said"); std::printf("     %s\n", known.c_str());
  { Game off(two, false); off.play(L"二度目の起動です。", 9, 80); ok(off.seen > 0 && off.known().empty(), "without the option (the kernel) every start learns on its first sentence, and nothing is said"); }
  { Game g(two, true, known); g.name = 3; g.play(L"二度目の起動です。", 9, 80); ok(g.seen == 0, "second start: the first sentence is left out from its first glyph"); ok(g.placed(" n=9 rects=340,550,32,32;370,550"), "and placed on the game's own places");
    ok(g.nameLost == 0, "the name above it stays"); ok(g.known() != "none", "it holds"); g.play(L"続きも隠れる。", 7, 120); ok(g.seen == 0, "so is the sentence after it"); }
  { // the next start: the game draws its first sentence before the text hook hands it over (0.3 s), and the one drawing tells its letters' colour
    auto before = [&](bool hold, int late, float x, bool comes) { Game g(two, true, known); g.G.holdKnown = hold; int seen = 0; for (int f = 0; f < late; f++, g.now += 16) { const int typed = (std::min)(9, f / 3 + 1); seen += typed - (int)g.G.Draw(two, 1792, 1504, nullptr, 1280, 720, 1280, 720, Game::quads(x, 550, 32, typed, 80), g.now).size(); g.G.Frame(g.now, 1280, 720); } if (comes) { g.play(L"二度目の起動です。", 9, 80); seen += g.seen; } return seen; };
    ok(before(false, 20, 340, true) > 0, "drawn before its line came: without the option it is on the screen until then"); ok(before(true, 20, 340, true) == 0, "with it the sentence is never on the screen");
    ok(before(true, 20, 700, false) > 0, "text that begins elsewhere is not kept out"); ok(before(true, 90, 340, false) > 0, "no line comes: after a moment it is the game's");
    { // うたわれるもの 2027-01-02: a sentence of 30 characters typed for 1.4 s is handed over 0.2 s after its last one
      const auto typing = [&](Game &g, int frames) { int seen = 0; for (int f = 0; f < frames; f++, g.now += 16) { const int typed = (std::min)(30, f / 3 + 1); seen += typed - (int)g.G.Draw(two, 1792, 1504, nullptr, 1280, 720, 1280, 720, Game::quads(340, 550, 24 + 8, typed, 80), g.now).size(); g.G.Frame(g.now, 1280, 720); } return seen; };
      Game g(two, true, known); g.G.holdKnown = true; ok(typing(g, 102) == 0, "a long sentence is kept out for as long as it is being typed, and the moment after"); g.play(L"打ち終わるまで渡されない長い台詞は、途中で見えてはいけない。", 30, 80); ok(g.seen == 0, "and its line finds it hidden");
      Game other(two, true, known); other.G.holdKnown = true; const int early = typing(other, 102), late = typing(other, 190) ; ok(early == 0 && late > 0, "typed on, but no line comes: it is the game's"); }
    { // the same start: the sentence stands there at once, and a busy PC hands it over after 3.3 s; a title, a menu and a help page looked like the text before
      const auto stand = [&](Game &g, int frames) { int seen = 0; for (int f = 0; f < frames; f++, g.now += 16) { seen += 9 - (int)g.G.Draw(two, 1792, 1504, nullptr, 1280, 720, 1280, 720, Game::quads(340, 550, 32, 9, 80), g.now).size(); g.G.Frame(g.now, 1280, 720); } return seen; };
      Game g(two, true, known); g.G.holdKnown = true; for (int i = 0; i < 3; i++) { stand(g, 3); g.now += 1000; } g.G.Coming(true, g.now); int seen = stand(g, 206); g.G.Coming(false, g.now); seen += stand(g, 20); g.play(L"二度目の起動です。", 9, 80); ok(seen + g.seen == 0, "a sentence on its way is kept out until it is there, however long that takes");
      Game other(two, true, known); other.G.holdKnown = true; other.G.Coming(true, other.now); const int whole = stand(other, 100); other.G.Coming(false, other.now); ok(whole == 0 && stand(other, 60) > 0, "what came is no sentence: after a moment it is the game's");
      Game lost(two, true, known); lost.G.holdKnown = true; lost.G.Coming(true, lost.now); ok(stand(lost, 500) > 0, "nothing ever comes: it is the game's too"); }
    Game g(two, true, known); g.G.holdKnown = true; g.G.readOnly = true; const auto q = Game::quads(340, 550, 32, 9, 80); ok(g.G.Draw(two, 1792, 1504, nullptr, 1280, 720, 1280, 720, q, 1000).empty(), "the original is wanted: nothing is kept out"); }
  { for (const unsigned col : { 0xff3a2418u, 0xffffffffu }) for (const bool on : { true, false }) { Game g(two, true, known); g.G.ink = on; g.G.Line(L"濃い字の台詞です。", g.now);
      for (int f = 0; f < 60; f++, g.now += 16) { auto q = Game::quads(342, 552, 32, 9, 80), top = Game::quads(340, 550, 32, 9, 80); for (auto &x : q) x.hasCol = true, x.col = 0x80e0c040u; for (auto &x : top) x.hasCol = true, x.col = col; q.insert(q.end(), top.begin(), top.end()); g.G.Draw(two, 1792, 1504, nullptr, 1280, 720, 1280, 720, q, g.now); g.G.Frame(g.now, 1280, 720); }
      ok(g.placed(" n=9 rects=340,550") && g.placed(" color=3a2418 text=") == (on && col == 0xff3a2418u) && (g.placed(" color=") == (on && col == 0xff3a2418u)), on ? "the colour of the last pass is told, white is not" : "without the option no colour is told"); } }
  { // a sentence that fades in is all but clear when its place is told: the same report comes again with the colour, once; a white one says nothing more
    for (const unsigned col : { 0x003a2418u, 0x00ffffffu }) { Game g(two, true, known); g.G.ink = true; g.G.Line(L"薄く出る台詞です。", g.now);
      for (int f = 0; f < 90; f++, g.now += 16) { auto q = Game::quads(340, 550, 32, 9, 80); const unsigned a = f < 30 ? 8u : 255u; for (auto &x : q) x.hasCol = true, x.col = a << 24 | col; g.G.Draw(two, 1792, 1504, nullptr, 1280, 720, 1280, 720, q, g.now); g.G.Frame(g.now, 1280, 720); }
      int told = 0, inked = 0; std::string box, again; for (auto &s : g.said) if (s.find("ToMe_CHARS") == 0) { const size_t r = s.find(" rects="); const std::string at = s.substr(r, s.find(' ', r + 1) - r); if (s.find(" color=3a2418") != std::string::npos) inked++, again = at; else if (s.find(" color=") == std::string::npos) told++, box = at; else inked += 9; }
      ok(told == 1 && inked == (col == 0x3a2418u ? 1 : 0) && (!inked || again == box), col == 0x3a2418u ? "a colour that comes late is told, at the same place, once" : "white letters that fade in are told once, without a colour"); } }
  { // the same start: a save is loaded, the font sheet is made anew
    first.tex = three; first.play(L"読み込んだ直後の台詞。", 11, 160); ok(first.seen == 0, "same start, a new font sheet: the first sentence after it is left out"); ok(first.placed(" n=11 rects=340,550"), "and placed");
    Game off(one, false); off.play(L"最初の台詞は覚える。", 10, 0); off.play(L"次からは隠れる。", 8, 40); off.tex = three; off.play(L"読み込んだ直後の台詞。", 11, 160); ok(off.seen > 0, "without the option it was the game's"); }
  { Game g(two, true, known); g.x = 200; g.y = 300; g.play(L"別の場所の台詞です。", 10, 80); ok(g.seen > 0, "the text begins elsewhere: nothing is left out on the word of the last start"); g.play(L"学び直した後。", 7, 120); ok(g.seen == 0 && g.placed("rects=200,300"), "it is learned again, at the right place"); }
  { Game g(two, true, known); g.w = 1920; g.high = 1080; g.play(L"窓の大きさが違う。", 9, 80); ok(g.seen > 0, "a window of another size: not taken over"); g.play(L"学び直した後。", 7, 120); ok(g.seen == 0, "learned again"); }
  { Game g(two, true, known); g.h = 24; g.play(L"字の大きさが違う。", 9, 80); ok(g.seen > 0, "another font size: not taken over"); g.play(L"学び直した後。", 7, 120); ok(g.seen == 0, "learned again"); }
  { Game g(two, true, known); g.play(L"数が合わない。", 5, 80, 200); ok(g.last == 5 && g.known() == "none", "as many glyphs as the line has characters are not there: it is dropped, the game's text is back in the frame"); g.play(L"学び直した後。", 7, 120); g.play(L"もう隠れる。", 6, 160); ok(g.seen == 0 && g.known().find("v=1 ") == 0, "learned again, and kept again"); }
  { for (const char *t : { "v=1", "v=1 rt=1280,720,1", "v=1 rt=0,0,1 bb=1280,720 area=0,1,2,3 gh=32.0 from=1,1,1,1 tex=1x1", "v=1 rt=1280,720,1 bb=1280,720 area=0,518,1280,128 gh=32.0 from=340,340,550,550 tex=x" }) { Game g(two, true, t); ok(!g.G.kept, "a text that says too little is nothing"); } }
  { // Dark Blue 2027-01-01: the game pastes its letters on a picture of its own, the one glyph-like quad on the screen is the page-turn mark
    for (const bool batches : { false, true }) { GlyphLearner G; std::vector<std::string> said; unsigned now = 1000; int lost = 0; G.drawBatches = batches; G.remember = true; G.emit = [&](const std::string &s) { said.push_back(s); };
      auto line = [&](const wchar_t *t) { G.Line(t, now); for (int f = 0; f < 60; f++, now += 16) { lost += (int)G.Draw(one, 512, 512, nullptr, 800, 600, 800, 600, Game::quads(634, 568, 24, 1, 5), now).size(); G.Frame(now, 800, 600); } };
      line(L"そ"); line(L"の男は、革張りの椅子に腰掛けた。"); line(L"「なんですか？」");
      ok(!G.learned && !lost && std::none_of(said.begin(), said.end(), [](const std::string &s) { return s.find("ToMe_CHARS") == 0 || s.find("ToMe_GPUHIDE") == 0; }), "a line of one character: the page-turn mark is not taken for the dialogue"); }
    for (const bool remember : { false, true }) { Game g(two, remember); g.play(L"そ", 1, 0); g.play(L"の次は一行ある。", 8, 40); g.play(L"だから隠れる。", 7, 80); ok(g.seen == 0, "a game that begins with a line of one character: learned on the next one"); } }
  std::printf("%d failure(s)\n", fail); return fail;
}

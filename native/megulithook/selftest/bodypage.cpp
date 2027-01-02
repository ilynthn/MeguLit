// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody, the rules without a game (BodyPage.h, PaintedText.h, DxTextLane.h): what the reader is told of a message window that
// is painted again every frame, and which of a DxLib game's texts is the dialogue. Exit code = failures.
#include "stub/BodyObserver.h"
#include "../BodyPage.h"
#include "../PaintedText.h"
#include "../DxTextLane.h"
static std::vector<std::string> Said;
static void Speak(const char *s) { Said.push_back(s); }
static std::vector<std::string> Letters(const char *s) { std::vector<std::string> out; for (; *s; s += 3) out.push_back(std::string(s, 3)); return out; } // kana and kanji only
static BodyPage::Frame Line(const char *s, long x = 40, long y = 300) {
  BodyPage::Frame f; f.width = 640; f.height = 480;
  for (const std::string &c : Letters(s)) { f.glyphs.push_back({{x, y, 24, c}, 24, 0xffffff}); x += 24; }
  return f;
}
static void Reset() { Logs.clear(); Said.clear(); }

static void Pages() {
  BodyPage::Page p("test", Speak); p.setHide(true);
  p.show(Line("あ"), 1000); p.show(Line("あい"), 1030); p.show(Line("あいう"), 1060);
  Check(Logged("typing=1 at=0", "text=あ") && Logged("typing=1 at=2", "text=う"), "typed characters go to the reader as they come");
  Check(Said.empty() && !Logged("body="), "a line that is still typed is not handed on as text");
  p.tick(1100); Check(Said.empty(), "it is not whole while it may go on"); p.tick(1700);
  Check(Said.size() == 1 && Said[0] == "あいう" && Logged("body=1 at=0", "text=あいう"), "at rest it is one message, once");
  Reset(); p.show(Line("あいうえ"), 2000); p.tick(2700);
  Check(Said.size() == 1 && Said[0] == "え" && Logged("body=2 at=0", "text=え") && !Logged("cleared="), "text added after a click wait is the next message of the same page");
  Reset(); BodyPage::Frame moved = Line("あいうえ", 46, 297); p.show(moved, 3000); p.tick(3700);
  Check(Said.empty() && Logs.empty(), "a window that trembles says nothing");
  Reset(); p.show(Line("か"), 4000);
  Check(Logged("cleared=2") && Logged("typing=3 at=0", "text=か"), "other text in its place is a new page");
  p.tick(4700); Reset(); p.gone(); Check(Logged("cleared=3"), "the window went away: the reader's line goes too");
  p.show(Line("か"), 6000); p.tick(6700); Check(Said.empty() && Logged("body=4", "text=か"), "the same page back is drawn again and not read twice");
  Reset(); p.setHide(false); Check(Logged("cleared=4") && Logged("shown=5 at=0", "text=か") && !Logged("body="), "hide off: the game draws, the reader stops and is told which message stands there");
  Reset(); p.show(Line("かき"), 7000); p.tick(7700); Check(Logged("shown=6 at=0", "text=き") && !Logged("body=") && !Logged("typing=") && Said.size() == 1, "shown by the game the text is still read, and nothing is to be drawn for it");
  Reset(); p.show(BodyPage::Frame(), 7800); Check(Logged("cleared=6") && Said.empty(), "a page the game drew itself is emptied: the reader's readings and translation go too");
  p.show(Line("かき"), 7900); p.tick(8600); Reset();
  Reset(); p.setHide(true); Check(Logged("body=8", "text=かき"), "hide on while a page stands: all of the page is told");
  Reset(); p.leave(); p.show(Line("さ"), 8000); BodyPage::Frame two = Line("さ"); two.glyphs.push_back({{40, 332, 24, "し"}, 24, 0xffffff}); two.glyphs.push_back({{64, 332, 30, "す"}, 30, 0xff0000});
  p.show(two, 8030); p.tick(8700); Check(Said.size() == 1 && Said[0] == "さ\nしす", "rows are parted by a line break");
  BodyPage::Frame mixed; mixed.width = 640; mixed.height = 480; mixed.glyphs = {{{40, 300, 25, "大"}, 25, 0}, {{65, 311, 14, "小"}, 14, 0}, {{79, 308, 17, "中"}, 17, 0}, {{40, 330, 14, "次"}, 14, 0}};
  BodyPage::Page sizes("test", Speak); sizes.show(mixed, 9000); Said.clear(); sizes.tick(9700); Check(Said.size() == 1 && Said[0] == "大小中\n次", "letters of different sizes beside each other are one row");
  Check(Logged("body=", "size=24") && Logged("at=2", "size=30 color=ffff0000"), "a record has one size and one colour");
  {
    /* 2026-12-25, a HorkEye game nobody calibrated (cloud run, ms of the log): the line stood whole at 3709, its object was drawn empty at 4106
       and had the same text again at 4115. The reader's line was gone for 47 ms */
    const char *line = "しろいながれほしがおちていく";
    BodyPage::Page q("test", Speak); q.blank = 40; q.setHide(true); q.show(Line(line), 2657); q.tick(3709); Reset();
    q.show(BodyPage::Frame(), 4106); q.show(Line(line), 4115); q.tick(4211);
    Check(Logs.empty() && Said.empty() && q.size() == 14, "emptied for one frame, the same page again: the reader's line stands");
    q.show(BodyPage::Frame(), 5678); q.tick(5700); Check(Logs.empty(), "an emptied window may have it back");
    q.tick(5718); Check(Logged("cleared=1") && !q.size(), "still empty: the line goes");
    q.show(Line(line), 6100); q.tick(6800); Reset(); q.show(BodyPage::Frame(), 7000); q.show(Line("か"), 7010);
    Check(Logged("cleared=2") && Logged("typing=3 at=0", "text=か"), "another line comes: the old one goes in that frame");
    q.tick(7700); Reset(); q.show(BodyPage::Frame(), 8000); q.show(Line("か"), 8010); q.tick(8700);
    Check(Logged("cleared=3") && Said.size() == 1, "a short line said twice in a row is said twice");
  }
}

// a game that shows its log in the window of its dialogue
static BodyPage::Frame Rows(std::vector<const char *> rows) {
  BodyPage::Frame all; long y = 200; for (const char *r : rows) { BodyPage::Frame f = Line(r, 40, y); f.glyphs.insert(f.glyphs.begin(), all.glyphs.begin(), all.glyphs.end()); all = f; y += 30; } return all;
}
static void Log() {
  BodyPage::Page p("test", Speak); p.setHide(true); unsigned long t = 1000;
  const auto say = [&](const BodyPage::Frame &f) { const bool log = p.replays(f); if (!log) p.show(f, t); p.tick(t += 700); return log; };
  const char *a = "きのうのあめはすごかった", *b = "かさをもっていなかったよ", *c = "きょうははれてよかったね", *d = "またあしたもはれるかな";
  bool any = say(Rows({a})); any |= say(Rows({a, b})); any |= say(Rows({c})); any |= say(Rows({d}));
  Check(!any && Said.size() == 4, "lines that come one after the other are the dialogue");
  Reset(); p.show(BodyPage::Frame(), t); Reset();
  Check(say(Rows({b, c})) && Logs.empty() && Said.empty(), "lines of two earlier pages at once are the log: left to the game, not read, nothing drawn");
  Check(say(Rows({a, b})) && say(Rows({b})) && Logs.empty(), "still the log while it is turned");
  Check(!say(Rows({d})) && Logged("body=", "text=また") && Said.empty(), "back on the line: the reader has it again and it is not read twice");
  Check(!say(Rows({a, b})), "one earlier page back whole (a menu closed, a choice undone) is dialogue");
  say(Rows({d})); Reset(); Check(say(Rows({a, b, c})) && Logged("cleared="), "the log over a page that still stood: the reader's line goes");
  Check(!say(Rows({"あたらしいひとがきたみたい"})) && Said.size() == 1, "a new line ends it");
}

static void Painted() {
  std::vector<PaintedText::Letter> all; long x = 40;
  for (int pass = 0; pass < 2; pass++) { x = 40 + (pass ? 0 : 2); for (const std::string &c : Letters("春風")) { PaintedText::Add(all, {x, pass ? 300 : 302, 24, c}, 24, pass ? 0xffffff : 0); x += 24; } }
  x = 40; for (const std::string &c : Letters("はるかぜ")) { PaintedText::Add(all, {x, 286, 12, c}, 12, 0xffffff); x += 12; }
  const BodyPage::Frame f = PaintedText::Frame(all, 640, 480);
  Check(f.glyphs.size() == 2 && f.glyphs[0].at.x == 40 && f.glyphs[0].rgb == 0xffffff, "a shadow is not a second character");
  Check(f.readings.size() == 1 && f.readings[0].at == 0 && f.readings[0].n == 2 && f.readings[0].text == "はるかぜ", "small characters over a row are its reading");
}

static DxTextLane::Piece Piece(const char *s, long x, long y, unsigned font = 1) {
  DxTextLane::Piece p{font, x, y, 24, 0xffffff, 640, 480, false, {}};
  for (const std::string &c : Letters(s)) { p.cells.push_back({x, y, 24, c}); x += 24; }
  return p;
}
static void Lanes() {
  BodyPage::Page page("test", Speak); DxTextLane::Lane lane(page); unsigned long t = 1000; bool hid = false, menu = false;
  const char *grow[] = {"こ", "こん", "こんに", "こんにち", "こんにちは"};
  for (int i = 0; i < 20; i++, t += 33) { menu |= lane.draw(Piece("はじめる", 200, 200), true, t); menu |= lane.draw(Piece("おわる", 200, 240), true, t); lane.settle(true, t); }
  Check(!menu && !lane.known, "a title menu is not dialogue");
  bool all = true;
  for (const char *s : grow) { all &= lane.draw(Piece(s, 40, 360), true, t); menu |= lane.draw(Piece("はじめる", 200, 200), true, t); lane.settle(true, t); t += 33; }
  Check(all, "the first message is held from its first character"); Check(lane.known && !menu, "the row that is typed is the dialogue; the rest stays the game's");
  for (int i = 0; i < 30; i++, t += 33) { hid = lane.draw(Piece("こんにちは", 40, 360), true, t); lane.settle(true, t); }
  Check(hid && Said.size() == 1 && Said[0] == "こんにちは", "typed to the end it is one message");
  Reset(); all = true;
  for (int i = 0; i < 5; i++, t += 33) { lane.draw(Piece("はいいいえどちらもちがう", 40, 360), true, t); lane.settle(true, t); }
  for (int i = 0; i < 30; i++, t += 33) { all &= !lane.draw(Piece("はいいいえどちらもちがう", 40, 360), true, t); lane.settle(true, t); }
  Check(all && Said.empty(), "text that stands there all at once stays the game's");
  for (int i = 0; i < 10; i++, t += 33) lane.settle(true, t);
  Reset(); all = true; for (const char *s : grow) { all &= lane.draw(Piece(s, 40, 360), true, t); lane.settle(true, t); t += 33; }
  Check(all, "the next typed message is the dialogue again");
  // a reading, drawn just before the characters it reads with a smaller font of its own, goes with the dialogue and is told as such
  for (int i = 0; i < 30; i++, t += 33) { lane.draw(Piece("こんにちは", 40, 360), true, t); lane.settle(true, t); }
  for (int i = 0; i < 10; i++, t += 33) lane.settle(true, t);
  // (centred over all three characters from the first one typed: its end stands over one that is not there yet)
  Reset(); bool read = true; const char *word[] = {"紫", "紫陽", "紫陽花"};
  for (int i = 0; i < 40; i++, t += 33) {
    DxTextLane::Piece r = Piece("あじさい", 52, 347, 2); r.size = 12; for (size_t k = 0; k < r.cells.size(); k++) { r.cells[k].x = 52 + (long)k * 12; r.cells[k].w = 12; }
    read &= lane.draw(r, true, t); lane.draw(Piece(word[i < 2 ? i : 2], 40, 360), true, t); lane.settle(true, t);
  }
  Check(read, "a reading over the dialogue is not drawn by the game");
  Check(Said.size() == 1 && Said[0] == "紫陽花" && Logged("ruby=", "at=0 n=3 text=あじさい"), "it is no character of the message: the reader is told which ones it reads");
  BodyPage::Page other("test", Speak); DxTextLane::Lane still(other); int held = 0;
  for (int i = 0; i < 60; i++, t += 33) { held += still.draw(Piece("も", 100, 100), true, t); still.settle(true, t); }
  Check(held > 0 && held <= 8 && !still.known, "a single character that does not grow is given back at once and for good");
  Check(still.lost.empty(), "a game that draws it again itself needs no help");
  // a game that draws each character once, on a picture it keeps: every one it was not allowed to draw comes back to be drawn
  BodyPage::Page kept("test", Speak); DxTextLane::Lane single(kept); std::string back; long at = 40; held = 0; int later = 0;
  for (const std::string &c : Letters("こんにちは")) {
    for (int i = 0; i < 4; i++, t += 16) {
      if (!i) { const bool took = single.draw(Piece(c.c_str(), at, 360), true, t); held += took; if (took && back.size()) later++; at += 24; }
      single.settle(true, t); for (const DxTextLane::Piece &p : single.lost) back += p.cells[0].text; single.lost.clear();
    }
  }
  Check(held && back == std::string("こんにちは").substr(0, held * 3), "a character that is drawn only once is handed back, in order");
  Check(single.once && !later && !single.known, "and the game is left alone from then on");
}
// a game that writes character by character, each one twice: its shadow a step to the side, then the letter. A letter stands lower in the
// cell of its font than the place the draw names
static bool ByLetter(DxTextLane::Lane &lane, const char *s, long x, long y, unsigned long t, bool all) {
  bool any = false, every = true;
  for (const std::string &c : Letters(s)) {
    for (long step : {2L, 0L}) { DxTextLane::Piece p = Piece(c.c_str(), x + step, y + step); p.y -= 3; const bool held = lane.draw(p, true, t); any |= held; every &= held; }
    x += 24;
  }
  return all ? every : any;
}
static void ByLetters() {
  BodyPage::Page page("test", Speak); DxTextLane::Lane lane(page); unsigned long t = 1000; int held = 0;
  for (int i = 0; i < 30; i++, t += 33) {
    for (int k = 0; k < 3; k++) held += ByLetter(lane, k == 0 ? "はじめから" : k == 1 ? "つづきから" : "おしまい", 200, 200 + k * 32, t, false);
    lane.settle(true, t);
  }
  Check(held <= 3 && !lane.known && lane.lost.empty(), "a menu written character by character is the game's from its second picture on, every character of it");
  bool all = true; std::string cur;
  for (const std::string &c : Letters("こんにちは")) { cur += c; for (int k = 0; k < 2; k++, t += 33) { all &= ByLetter(lane, cur.c_str(), 40, 360, t, true); lane.settle(true, t); } }
  for (int i = 0; i < 30; i++, t += 33) { all &= ByLetter(lane, "こんにちは", 40, 360, t, true); lane.settle(true, t); }
  Check(all && Said.size() == 1 && Said[0] == "こんにちは", "a message written that way is not drawn, neither the letters nor their shadow");
}
// back at the title the game makes its fonts again: the same font, another handle
static bool Again(DxTextLane::Lane &lane, unsigned long &t, const char *s, long x, unsigned font) {
  bool all = true; std::string cur;
  for (int i = 0; i < 10; i++, t += 33) { lane.draw(Piece("はじめる", 200, 200, 7), true, t); lane.settle(true, t); }
  for (const std::string &c : Letters(s)) { cur += c; all &= lane.draw(Piece(cur.c_str(), x, 360, font), true, t); lane.settle(true, t); t += 33; }
  for (int i = 0; i < 30; i++, t += 33) { all &= lane.draw(Piece(s, x, 360, font), true, t); lane.settle(true, t); }
  return all;
}
static void FontAgain() {
  BodyPage::Page page("test", Speak); DxTextLane::Lane lane(page); unsigned long t = 1000;
  Again(lane, t, "こんにちは", 40, 1); Reset();
  Check(Again(lane, t, "おはよう", 40, 9) && Said.size() == 1 && Said[0] == "おはよう", "the message in the same font made again is the reader's from its first letter on");
  for (int i = 0; i < 10; i++, t += 33) lane.settle(true, t);
  Reset(); Check(Again(lane, t, "「おやすみ", 40, 10) && Said.size() == 1 && Said[0] == "「おやすみ", "also when it begins with a quotation mark");
  for (int i = 0; i < 10; i++, t += 33) lane.settle(true, t);
  Reset(); Check(Again(lane, t, "さようなら", 64, 9) && Said.size() == 1 && Said[0] == "さようなら", "or is set in by a character");
  lane.draw(Piece("さようなら", 64, 360, 9), true, t); const bool other = lane.draw(Piece("なまえ", 40, 360, 3), true, t); lane.settle(true, t);
  Check(!other && lane.font == 9, "while a message stands in the window, another font there is another font");
}
// options in the message window under their question, in the dialogue's font: they stand there at once, so they are the game's, with
// the colour that shows which one is chosen; the question is still the reader's
static void Typed(DxTextLane::Lane &lane, unsigned long &t, const char *s, long y) {
  std::string cur; for (const std::string &c : Letters(s)) { cur += c; lane.draw(Piece(cur.c_str(), 40, y), true, t); lane.settle(true, t); t += 33; }
}
static void Options() {
  BodyPage::Page page("test", Speak); DxTextLane::Lane lane(page); unsigned long t = 1000;
  Typed(lane, t, "こんにちは", 360); for (int i = 0; i < 30; i++, t += 33) { lane.draw(Piece("こんにちは", 40, 360), true, t); lane.settle(true, t); }
  for (int i = 0; i < 10; i++, t += 33) lane.settle(true, t);
  for (int pass = 0; pass < 3; pass++) { // the options come 0: after the question rests; 1: with the frame after its last character;
    const char *asks[] = {"どちらにしますか", "どこへいきますか", "なにをたべますか"}, *ask = asks[pass]; // 2: with its last character
    Reset(); std::string cur; std::vector<std::string> l = Letters(ask); // another question each time: the same page coming back says nothing new
    for (size_t n = 0; n + (pass == 2) < l.size(); n++) { cur += l[n]; lane.draw(Piece(cur.c_str(), 40, 360), true, t); lane.settle(true, t); t += 33; }
    if (!pass) for (int i = 0; i < 30; i++, t += 33) { lane.draw(Piece(ask, 40, 360), true, t); lane.settle(true, t); }
    int hidden = 0; bool question = true;
    for (int i = 0; i < 60; i++, t += 33) {
      question &= lane.draw(Piece(ask, 40, 360), true, t);
      DxTextLane::Piece a = Piece("みぎへいく", 64, 392), b = Piece("ひだりへいく", 64, 424); (i / 10 % 2 ? b : a).rgb = 0xffff00; // the cursor moves
      hidden += lane.draw(a, true, t); hidden += lane.draw(b, true, t); lane.settle(true, t);
      lane.settle(true, t + 1); // the game looks for messages twice before its next picture
    }
    const char *what[] = {"options under a question that rests: the game draws them, the question stays the reader's",
                          "options right after the question: the game draws them, the question stays the reader's",
                          "options with the question's last character: the game draws them, the question stays the reader's"};
    Check(question && hidden <= 2, what[pass]);
    bool said = true; for (const std::string &l : Said) said &= l == ask;
    Check(Said.size() == 1 && said && !Logged("text=みぎ") && !Logged("text=ひだり"), "only the question is said, the options are no message");
    for (int i = 0; i < 10; i++, t += 33) lane.settle(true, t);
  }
  // the next page has its own rows where the options were
  Reset(); bool all = true; std::string cur;
  for (const std::string &c : Letters("あいうえおかきくけこ")) { cur += c; all &= lane.draw(Piece("さしすせそ", 40, 360), true, t); all &= lane.draw(Piece(cur.c_str(), 40, 392), true, t); lane.settle(true, t); t += 33; }
  Check(all, "a message typed where the options stood is the reader's");
  // a line the player clicks through while it is typed comes whole at once, on its next row too: still the reader's, said once
  for (int i = 0; i < 30; i++, t += 33) lane.settle(true, t);
  Reset(); all = true; Typed(lane, t, "たちつ", 360);
  for (int i = 0; i < 30; i++, t += 33) { all &= lane.draw(Piece("たちつてとなにぬねのはひふへほまみむめ", 40, 360), true, t); all &= lane.draw(Piece("もやゆよ", 40, 392), true, t); lane.settle(true, t); }
  Check(all && Said.size() == 1 && Said[0] == "たちつてとなにぬねのはひふへほまみむめ\nもやゆよ", "a line clicked through is still the reader's");
}
// 2027-01-02 (S62, cloud): a game that reads a file in the middle of a line looks for window messages again and again and draws nothing. The window
// was taken for empty after 60 ms, and the line, longer when it came back, for text that stands there at once: in the game's own letters to its end
static void Stalls() {
  for (int pass = 0; pass < 2; pass++) { // it draws nothing for 0: a quarter of a second; 1: most of a second
    BodyPage::Page page("test", Speak); DxTextLane::Lane lane(page); unsigned long t = 1000; bool all = true;
    Typed(lane, t, "こんにちは", 360); for (int i = 0; i < 30; i++, t += 33) { lane.draw(Piece("こんにちは", 40, 360), true, t); lane.settle(true, t); }
    for (int i = 0; i < 10; i++, t += 33) lane.settle(true, t);
    Reset(); Typed(lane, t, "はたちに", 360);
    for (const unsigned long end = t + (pass ? 800 : 250); t < end; t += 10) lane.settle(true, t);
    Check(pass || !Logged("cleared="), "a picture without any text while a line is typed is no empty window");
    std::string cur = "はたちにしてぼくに"; all &= lane.draw(Piece(cur.c_str(), 40, 360), true, t); lane.settle(true, t); t += 33; // the letters of the time between, all at once
    for (const std::string &c : Letters("うまれて")) { cur += c; all &= lane.draw(Piece(cur.c_str(), 40, 360), true, t); lane.settle(true, t); t += 33; }
    for (int i = 0; i < 30; i++, t += 33) { all &= lane.draw(Piece(cur.c_str(), 40, 360), true, t); lane.settle(true, t); }
    Check(all && !Said.empty() && Said.back() == "はたちにしてぼくにうまれて", pass ? "a line cut off by a long stop is still the reader's when it goes on" : "a line goes on after the game read a file");
    Check(pass || Said.size() == 1, "and is said once");
    Reset(); for (int i = 0; i < 4; i++, t += 33) lane.settle(true, t);
    Check(Logged("cleared="), "a message that stood whole leaves with its window, as soon as before");
  }
  for (int pass = 0; pass < 2; pass++) { // the game waits for a click in the middle of the line and reads a file then. 1: what comes is an option under it
    BodyPage::Page page("test", Speak); DxTextLane::Lane lane(page); unsigned long t = 1000;
    std::string cur = "としたのひとで、"; Typed(lane, t, cur.c_str(), 360); for (int i = 0; i < 30; i++, t += 33) { lane.draw(Piece(cur.c_str(), 40, 360), true, t); lane.settle(true, t); }
    for (int i = 0; i < 20; i++, t += 10) lane.settle(true, t);
    if (pass) {
      lane.draw(Piece(cur.c_str(), 40, 360), true, t); lane.draw(Piece("はい", 40, 390), true, t); lane.settle(true, t); t += 33;
      Check(!lane.draw(Piece("はい", 40, 390), true, t), "an option under the line that came back is the game's");
      continue;
    }
    bool all = true;
    for (const std::string &c : Letters("きれいだ")) { cur += c; all &= lane.draw(Piece(cur.c_str(), 40, 360), true, t); lane.settle(true, t); t += 33; }
    Check(all && lane.draw(Piece(cur.c_str(), 40, 360), true, t), "a line goes on after a click, though the game read a file just then");
  }
}
int main() { Pages(); Reset(); Log(); Reset(); Painted(); Reset(); Lanes(); Reset(); ByLetters(); Reset(); FontAgain(); Reset(); Options(); Reset(); Stalls(); return Result(); }

// SPDX-License-Identifier: GPL-3.0-or-later
// Light.vn, the rules without the engine (LightVnText.h): which text box is the dialogue, and the cells worked out from the letters'
// pictures. Exit code = failures.
#include "stub/BodyObserver.h"
#include "../LightVnText.h"
using namespace LightVnText;
static Ink At(wchar_t c, double x, double y, double w, double h, double em = 40) { return {c, x, y, x + w, y + h, em, 0}; }
static void WhichBox() {
  int name, line, menu, other; Boxes b;
  b.drawn(&menu, 20, false, 0); Check(!b.dialogue, "text shown whole from the start is no dialogue");
  b.drawn(&name, 1, true, 100); b.drawn(&line, 1, true, 100); b.drawn(&name, 4, true, 200); b.drawn(&line, 4, true, 200);
  Check(!b.dialogue, "a name and a line that both type: nothing is said yet");
  b.drawn(&line, 8, true, 400); Check(b.dialogue == &line, "the one that grows to a sentence is the dialogue");
  b.drawn(&line, 8, false, 890); b.drawn(&name, 9, true, 900); b.drawn(&name, 9, false, 5000); Check(b.dialogue == &line, "a long name does not take its place");
  b.drawn(&other, 30, true, 9000); Check(b.dialogue == &other, "a scenario that goes on in another box is followed");
  // a new scene: the old box is gone, the name plate comes first, and may stand at the old one's address
  Boxes next; next.drawn(&line, 33, true, 1000); next.drawn(&line, 0, false, 1500); Check(next.dialogue == &line, "the first scene's box");
  next.drawn(&name, 2, true, 9000); Check(next.dialogue == &line, "a name in the new scene is not the dialogue");
  next.drawn(&other, 7, true, 9100); next.drawn(&other, 8, true, 9130); Check(next.dialogue == &other, "the box that types a sentence is, though the old one held a longer one");
  Boxes same; same.drawn(&line, 48, true, 1000); same.drawn(&line, 2, true, 9000); same.drawn(&other, 5, true, 9100);
  Check(same.dialogue == &line, "five letters are not told from a name yet"); same.drawn(&line, 2, false, 9300); same.drawn(&other, 20, true, 9400);
  Check(same.dialogue == &other, "a name plate at the address of the old dialogue does not stay it");
  // the first line of a new scene is short: its box begins where the dialogue did; the plate stands above it, small letters over it
  const Ink was = At(0x6c17, 139, 600, 28, 28, 30), open = At(0x300c, 141, 603, 13, 25, 30), plate = At(0x5e97, 160, 536, 28, 28, 30), tiny = At(0x304d, 139, 588, 10, 10, 14);
  Boxes brief; brief.drawn(&line, 17, true, 1000, &was); brief.drawn(&line, 17, false, 1500, &was);
  brief.drawn(&other, 3, true, 1600, &was); Check(brief.dialogue == &line, "while the dialogue stands, no other box is it");
  brief.drawn(&name, 7, true, 5000, &plate); Check(brief.dialogue == &line, "a plate above the rows is not the dialogue");
  brief.drawn(&menu, 5, true, 5000, &tiny); Check(brief.dialogue == &line, "nor are the small letters of a reading");
  brief.drawn(&other, 1, true, 5000, &open); Check(brief.dialogue == &other, "a short line where the dialogue was is the dialogue, from its first letter");
  Boxes taken; taken.drawn(&line, 17, true, 1000, &was); taken.drawn(&line, 2, true, 5000, &plate); taken.drawn(&other, 1, true, 5010, &open);
  Check(taken.dialogue == &other, "also when a plate has the old box's address");
  // the place is known from an earlier start: the very first line shows at once, whole, and is known before its first letter is drawn
  Boxes again; again.rows = was; Check(!again.takes(&name, plate, 7, true, 100) && !again.takes(&menu, tiny, 5, false, 100) && !again.dialogue, "an earlier start's place: a plate or a reading is not it");
  Check(again.takes(&line, open, 9, false, 110) && again.dialogue == &line, "a line shown at once where the dialogue was at the last start is the dialogue, at its first letter");
  again.drawn(&line, 9, false, 110, &open); Check(!again.takes(&other, was, 12, false, 200), "while it stands no other box is"); again.drawn(&line, 9, false, 300, &open);
  Check(!again.takes(&other, was, 3, false, 900), "gone, a short text shown at once there may be an option"); Check(again.takes(&other, was, 1, true, 900), "one that types is the dialogue in a new box");
  Boxes fresh; Check(!fresh.takes(&line, was, 20, true, 100), "with no place known nothing is taken early");
  Boxes alone; alone.drawn(&line, 2, true, 100); alone.drawn(&line, 2, false, 1000); Check(!alone.dialogue, "a short text waits"); alone.drawn(&line, 2, false, 2100); Check(alone.dialogue == &line, "the only box that types is the dialogue, however short");
}
// the settings are opened from the title, after a game or at a later start: they type a sample again and again, in smaller letters
static void Sample() {
  int line, menu, scroll; const Ink was = At(0x3053, 292, 590, 28, 28, 32), little = At(0x0054, 260, 544, 11, 17, 24); const auto start = [&](Boxes &b) { b.drawn(&line, 20, true, 1000, &was, 1); b.drawn(&line, 20, false, 1500, &was, 1); };
  Boxes b; start(b); b.drawn(&line, 26, true, 3000, &was, 2);
  for (unsigned long t = 9000; t < 13000; t += 1000) { b.drawn(&menu, 3, true, t, &little); b.drawn(&menu, 21, true, t + 400, &little, 7); b.drawn(&menu, 21, false, t + 500, &little, 7); b.drawn(&menu, 0, false, t + 600); }
  Check(b.dialogue == &line, "the sample of a sentence in the settings is no line");
  Boxes known; known.rows = was; known.sure = true; for (unsigned long t = 100; t < 6000; t += 1000) { known.drawn(&menu, 21, true, t, &little, 7); known.drawn(&menu, 21, false, t + 500, &little, 7); }
  Check(!known.dialogue, "nor before the first line, when an earlier start knows where that stands");
  Check(known.takes(&line, was, 1, true, 9000) && known.dialogue == &line, "the first line after it is the dialogue at its first letter");
  b.drawn(&scroll, 21, true, 20000, &little, 8); Check(b.dialogue == &scroll, "letters of another size that say something else are the scenario in a new window");
  Boxes one; start(one); one.drawn(&scroll, 21, true, 9000, &little, 7); Check(one.dialogue == &scroll, "what has said one thing only may have been the sample itself");
}
static void Cells() {
  // 今日、「はい」 at 100,500 with a cell of 40: the pictures are cut to the ink
  std::vector<Ink> ink{At(0x4eca, 102, 502, 36, 36), At(0x65e5, 146, 503, 28, 34), At(0x3001, 182, 528, 10, 10), At(0x306f, 223, 504, 34, 33), At(0x3044, 263, 507, 34, 27), At(0x300d, 300, 512, 14, 26)};
  ink.push_back(At(0x4e00, 102, 568, 36, 4)); ink.push_back(At(0x4eba, 142, 552, 36, 36));
  std::vector<BodyPage::Glyph> g; Place(ink, &g);
  Check(g.size() == 8, "one cell a letter"); bool even = g.size() == 8;
  for (size_t i = 0; i < 6 && even; i++) if (std::labs(g[i].at.x - (100 + (long)i * 40)) > 2 || std::labs(g[i].at.y - 500) > 2 || std::labs(g[i].at.w - 40) > 1) even = false;
  Check(even, "a comma and a bracket stand in cells like the letters beside them");
  Check(even && std::labs(g[6].at.y - 550) <= 2 && g[6].at.y == g[7].at.y && g[6].size == 40, "the next row has one height, also for a flat letter");
  std::vector<Ink> tiny{At(0x304d, 104, 480, 14, 14, 16), At(0x3087, 120, 480, 14, 14, 16), At(0x3046, 136, 480, 14, 14, 16)};
  const BodyPage::Reading r = Over(tiny, g); Check(r.at == 0 && r.n >= 1 && r.n <= 2 && r.text == "\xE3\x81\x8D\xE3\x82\x87\xE3\x81\x86", "small letters over the row are a reading of it");
  std::vector<Ink> plate{At(0x5c11, 100, 420, 30, 30, 34)}, far_{At(0x304d, 104, 300, 14, 14, 16)};
  Check(!Over(plate, g).n && !Over(far_, g).n, "a name plate and small letters elsewhere are not");
}
// これは、そん typed out: the first letters are of different widths, and the comma's cell follows them
static void Typing() {
  std::vector<Ink> ink{At(0x3053, 144, 606, 22, 20, 30), At(0x308c, 166, 604, 27, 26, 30), At(0x306f, 200, 604, 26, 26, 30), At(0x3001, 232, 622, 8, 8, 30), At(0x305d, 260, 604, 26, 26, 30), At(0x3093, 290, 604, 27, 26, 30), At(0x306a, 320, 603, 27, 27, 30)};
  BodyPage::Page page("lightvn", [](const char *) {}); page.hide = true; unsigned long now = 1000;
  for (size_t n = 1; n <= ink.size(); n++, now += 20) { BodyPage::Frame f; f.width = 1280; f.height = 720; Place(std::vector<Ink>(ink.begin(), ink.begin() + n), &f.glyphs); page.show(f, now); }
  Check(page.serial == 1 && page.size() == ink.size(), "a line that types stays one page while its cells settle");
}
// the numbers of a build whose colours run to 255: every line of the game was told without its colour, the orange ones of a speaker too
static void Colours() {
  const float orange[4] = {255, 178, 102, 255}, white[4] = {255, 255, 255, 255}, black[4] = {0, 0, 0, 255}, one[4] = {1, .5f, 0, 1}, no[4] = {255, -3, 0, 0};
  Check(Color(orange) == 0xffb266 && Color(white) == 0xffffff && Color(black) == 0 && Color(one) == 0xff8000 && Color(no) == EngineBody::NoColor, "a letter's colour");
  Check(Edge(black, 3, 30) == 0 && Edge(black, 0, 30) == EngineBody::NoColor && Edge(black, 1e9f, 30) == EngineBody::NoColor, "its outline, when it has one");
  std::vector<Ink> ink; for (int i = 0; i < 3; i++) { Ink a = At(0x3042 + i, 100 + 40 * i, 500, 36, 36); a.rgb = 0xffb266; a.edge = 0x102030; ink.push_back(a); }
  std::vector<BodyPage::Glyph> g; Place(ink, &g); Check(g.size() == 3 && g[2].rgb == 0xffb266 && g[2].edge == 0x102030, "both go with the letter");
}
// こうげき on a button after the page is gone; a page of many texts; the dialogue is back
static void Choice() {
  const std::vector<Ink> hit{At(0x3053, 352, 326, 22, 24, 24), At(0x3046, 376, 326, 20, 24, 24)}; Kept k;
  const std::vector<Ink> date{At(0x6708, 20, 20, 20, 20, 20)}; k.box(date, "d"); k.frame(true, 900, 1); k.box(date, "d"); Check(!k.frame(true, 1000, 2) && k.said.empty(), "beside the dialogue nothing is an option"); k.box(date, "d");
  k.box(hit, "a"); Check(!k.frame(false, 1100, 2), "one that has just come may still move"); k.box(hit, "a"); Check(k.frame(false, 1400, 2) && k.said.size() == 1, "one option alone is a choice");
  Check(k.said[0].x == 352 && k.said[0].y == 326 && k.said[0].w == 44 && k.said[0].h == 24, "with the place of its letters");
  k.box(hit, "a"); Check(!k.frame(false, 1500, 2), "said once"); Check(k.frame(false, 1600, 2) && k.said.empty(), "gone with the button");
  for (int f = 0; f < 5; f++) { for (int i = 0; i < 9; i++) k.box(hit, "a"); k.frame(false, 2000 + f * 200, 2); } Check(k.said.empty(), "a page of settings is no choice");
  // the button is up with the last line already, and stays when the line is off the screen
  Kept w; w.box(date, "d"); w.frame(true, 100, 7); w.box(date, "d"); w.box(hit, "a"); w.frame(true, 200, 8); for (int f = 0; f < 4; f++) { w.box(date, "d"); w.box(hit, "a"); w.frame(false, 1000 + f * 200, 8); }
  Check(w.said.size() == 1 && w.said[0].text == "a", "one that came with the last line is an option, the date is not");
}
// a save is loaded: the plate and the line of it show at once, the line where the dialogue stands
static void Loaded() {
  int line, plate, second; const Ink was = At(0x305d, 293, 588, 26, 26, 32);
  const std::vector<Ink> hello{At(0x304a, 294, 589, 28, 27, 32), At(0x306f, 326, 589, 28, 27, 32)}, name{At(0x30d5, 243, 531, 22, 22, 28), At(0x30a1, 271, 535, 18, 18, 28)}, under{At(0x3044, 294, 637, 28, 27, 32)}, right{At(0x3044, 494, 589, 28, 27, 32)};
  Boxes b; b.rows = was; b.dialogue = &second; Kept k; k.box(hello, "a", &line); k.box(name, "b", &plate); k.frame(false, 1000, 3, &b);
  Check(k.line == &line, "a short text shown at once where the dialogue stands is the loaded line"); k.frame(false, 1400, 3, &b); Check(k.said.empty() && !k.line, "neither it nor its plate is an option");
  b.stand(&line, 1000); Check(b.dialogue == &line && !b.takes(&line, hello[0], 2, false, 1010), "and its box the dialogue");
  for (const std::vector<Ink> *o : {&under, &right}) { Kept c; for (int f = 0; f < 3; f++) { c.box(hello, "a", &line); c.box(*o, "b", &second); c.frame(false, 1000 + f * 200, 3, &b); Check(!c.line, "with another under or beside it they are options"); } Check(c.said.size() == 2, "both of them"); }
  // the save brings its boxes at the addresses of the scene before: the title of the chapter, or an empty box, is where the dialogue was
  const Ink title = At(0x6f14, 50, 19, 28, 28, 30), first = At(0x3042, 140, 600, 28, 28, 30), hon = At(0x3053, 140, 603, 26, 24, 30);
  Boxes r; r.drawn(&second, 15, true, 1000, &hon); r.drawn(&second, 15, false, 2000, &hon);
  Check(!r.takes(&line, first, 31, false, 2016), "the dialogue stood there a frame ago"); r.drawn(&line, 31, false, 2016, &first); r.drawn(&second, 3, false, 2016, &title);
  Check(r.dialogue == &line && r.begins(first), "another text shown at once at its address: the box where it stood is the dialogue");
  Boxes u; u.drawn(&second, 15, true, 1000, &hon); u.drawn(&second, 15, false, 2000, &hon); u.drawn(&second, 3, false, 2016, &title);
  Check(u.takes(&line, first, 4, false, 2016) && u.dialogue == &line, "also when the other text is drawn first");
  Boxes c; c.drawn(&second, 15, true, 1000, &hon); c.drawn(&second, 15, false, 2000, &title); Check(c.dialogue == &second && c.begins(title), "lines shown at once in the middle of the box begin anywhere: with no other box there it stays the dialogue");
  Kept e; e.box({first, first}, "a", &line, true); e.frame(false, 1000, 3, &r); Check(e.line == &line, "the line of a save in a box that typed another text before");
  Kept n; for (int f = 0; f < 4; f++) { n.box({title}, "t", &line, true); n.frame(false, 1000 + f * 200, 3, &r); } Check(n.said.empty() && !n.line, "a typed text elsewhere is still no option");
  Kept far_; far_.box(name, "b", &plate); far_.frame(false, 1000, 3, &b); Check(!far_.line, "a text elsewhere is no line");
}
// the notice before the title: three centred rows of small letters, shown at once
static void PageOfItsOwn() {
  auto rows = [](std::vector<std::wstring> text, double em) { std::vector<Ink> v; double y = 313; for (const std::wstring &t : text) { double x = 640 - t.size() * em / 2; for (wchar_t c : t) { v.push_back(At(c, x, y, em - 2, em, em)); x += em; } y += em * 1.5; } return v; };
  const std::vector<Ink> notice = rows({L"この物語はフィクションです。", L"登場する人物・団体などは架空であり、", L"実在のものとは関係ありません。"}, 20), next = rows({L"第一部はここで終わります。"}, 24);
  const std::vector<Ink> asks = rows({L"タイトルに戻りますか？"}, 24), name = rows({L"はじめから"}, 24), chapter = rows({L"第一章　はじまりの朝"}, 30); int a, b, c;
  Card k; k.drawn(&a, notice, true); Check(k.box == nullptr, "a page of its own: not known before the frame is over");
  k.frame(); Check(k.box == &a, "a notice alone on the screen is the reader's");
  k.drawn(&a, notice, true); k.frame(); Check(k.box == &a, "for as long as it stands");
  k.drawn(&a, next, true); k.frame(); Check(k.box == &a, "the next page in the same box");
  k.drawn(&a, next, true); k.drawn(&b, name, true); k.frame(); Check(k.box == nullptr, "a menu over it: the game's");
  k.drawn(&a, next, true); k.frame(); Check(k.box == nullptr, "and it does not go back and forth while it stands");
  k.frame(); k.drawn(&a, notice, true); k.frame(); Check(k.box == &a, "away and back: it is one again");
  k.frame(); Check(k.box == nullptr, "gone");
  Card d; d.drawn(&b, name, false); d.drawn(&a, notice, true); d.frame(); Check(d.box == nullptr, "a text beside the dialogue is none");
  Card m; for (const std::vector<Ink> *t : {&asks, &name, &chapter}) { m.drawn(&c, *t, true); m.frame(); Check(m.box == nullptr, "a question, a button, a heading stay the game's"); }
}
int main() { WhichBox(); Sample(); Cells(); Typing(); Colours(); Choice(); Loaded(); PageOfItsOwn(); return Result(); }

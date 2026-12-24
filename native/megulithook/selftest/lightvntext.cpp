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
  b.drawn(&name, 9, true, 900); b.drawn(&name, 9, false, 5000); Check(b.dialogue == &line, "a long name does not take its place");
  b.drawn(&other, 30, true, 9000); Check(b.dialogue == &other, "a scenario that goes on in another box is followed");
  Boxes alone; alone.drawn(&line, 2, true, 100); alone.drawn(&line, 2, false, 1000); Check(!alone.dialogue, "a short text waits"); alone.drawn(&line, 2, false, 2100); Check(alone.dialogue == &line, "the only box that types is the dialogue, however short");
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
int main() { WhichBox(); Cells(); return Result(); }

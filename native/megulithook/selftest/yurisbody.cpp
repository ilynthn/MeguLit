// SPDX-License-Identifier: GPL-3.0-or-later
/* YU-RIS message positions (YurisBody.h) on the bytes of five builds (euphoria, euphoria HD 1.474, 女装山脈, OZMAFIA!!;
   selftest/yurisbody-snippets.h, the same bytes as validation/fixtures/engine-sigs/yuris-layer.json):
   1. the two fields of the layer object CG writes its X / Y to, as the JavaScript matcher found them; a build whose read of
      the present value is gone, or doubled, gives nothing.
   2. the control file's table line, and the record a run of characters becomes.
   3. the font cell, the node and the layer object at their fixed distances (PenOf, LayerOf), and the canvas: a wrong reading is refused.
   Exit code = failures. */
#include "../YurisBody.h"
#include "yurisbody-snippets.h"
#include <vector>
static int Failures = 0;
static void Check(bool ok, const std::string &what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); if (!ok) Failures++; }
static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> v; for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned b; sscanf_s(hex + i, "%2x", &b); v.push_back((unsigned char)b); }
  return v;
}
static std::vector<unsigned char> Control(const wchar_t *text) {
  std::vector<unsigned char> v; for (const wchar_t *p = text; *p; p++) { v.push_back((unsigned char)(*p & 0xff)); v.push_back((unsigned char)(*p >> 8)); }
  return v;
}
int main() {
  for (const auto &s : YurisLayerSnippets) {
    auto b = Bytes(s.hex); YurisBody::Config c; c.on = true; c.x = s.x; c.y = s.y;
    int x = 0, y = 0;
    Check(YurisBody::Fields(b.data(), b.size(), s.types, c, &x, &y) && x == s.fieldX && y == s.fieldY, std::string(s.name) + ": the layer's X / Y fields");
    Check(YurisBody::FieldOf(b.data(), b.size(), s.types, 9) == -1, std::string(s.name) + ": an argument CG never reads this way has no field");
    auto twice = b; twice.insert(twice.end(), b.begin(), b.end());
    Check(!YurisBody::Fields(twice.data(), twice.size(), s.types, c, &x, &y), std::string(s.name) + ": two reads of the same argument, no match");
    auto gone = b; for (size_t i = 0; i + 9 <= gone.size(); i++) if (gone[i] == 0x0f && gone[i + 1] == 0xb6 && gone[i + 2] == 0x05 && gone[i + 7] == 0x85) gone[i + 8] = 0xc9; // test ecx, ecx
    Check(!YurisBody::Fields(gone.data(), gone.size(), s.types, c, &x, &y), std::string(s.name) + ": another test after the type read, no match");
    YurisBody::Config swapped = c; swapped.x = s.y; swapped.y = s.x;
    Check(!YurisBody::Fields(b.data(), b.size(), s.types, swapped, &x, &y), std::string(s.name) + ": Y before X is not a layer's pair");
  }
  auto file = Control(L"\xfeff#cfg roles=0 embed=0 zh=1 yurisMessage=1 yurisBody=1\r\n#table yuris cg=1 cgX=3 cgY=4 canvas=800,600\r\n");
  YurisBody::Config c = YurisBody::FromControl(file.data(), file.size());
  Check(c.on && c.cg == 1 && c.x == 3 && c.y == 4 && c.w == 800 && c.h == 600, "the table line names CG, its X / Y arguments and the canvas");
  auto mixed = Control(L"\xfeff#cfg roles=0\r\n#table yuris nameCg=1 nameFile=20 canvas=1024,768 cg=1 cgY=4 cgX=3\r\n");
  c = YurisBody::FromControl(mixed.data(), mixed.size());
  Check(c.on && c.x == 3 && c.y == 4 && c.w == 1024 && c.h == 768, "the keys of other roles on the same line are left alone, any order");
  const wchar_t *bad[] = {L"\xfeff#cfg roles=0\r\n#table yuris cg=1 cgX=3 canvas=800,600\r\n", L"\xfeff#cfg roles=0\r\n#table yuris cg=1 cgX=3 cgY=3 canvas=800,600\r\n",
                          L"\xfeff#cfg roles=0\r\n#table yuris cg=999 cgX=3 cgY=4 canvas=800,600\r\n", L"\xfeff#cfg roles=0\r\n#table yuris cg=1 cgX=3 cgY=4 canvas=80,60\r\n",
                          L"\xfeff#cfg roles=0\r\n#table mages cg=1 cgX=3 cgY=4 canvas=800,600\r\n", L"\xfeff#cfg roles=0 cg=1 cgX=3 cgY=4 canvas=800,600\r\n"};
  for (auto text : bad) { auto raw = Control(text); Check(!YurisBody::FromControl(raw.data(), raw.size()).on, "a table without every key, with a wrong value or of another engine gives nothing"); }

  YurisBody::Config table; table.on = true; table.w = 800; table.h = 600;
  YurisBody::Page page; page.Begin();
  Check(page.Line(table).empty(), "no characters, no record");
  page.Add(0x1a2b3c, 20, 21, 62, 484, "\xe3\x83\x89"); page.Add(0x1a2b3c, 20, 21, 83, 484, "\xe3\x82\xa2");
  Check(page.Line(table) == "ToMe_DRAWRUN engine=yuris body=1 at=0 layer=1a2b3c size=20,21 canvas=800,600 pen=62,484;83,484 text=\xe3\x83\x89\xe3\x82\xa2", "a run's record: serial, index, layer, font cell, canvas, one pen a character");
  Check(page.Fits(0x1a2b3c, 20, 21) && !page.Fits(0x1a2b3c, 12, 13) && !page.Fits(0x999999, 20, 21), "another font or another layer starts a new record");
  page.Drop(); page.Add(0x1a2b3c, 20, 21, 104, 484, "\xe4\xb8\x8a");
  Check(page.Line(table).find(" body=1 at=2 ") != std::string::npos, "the next record of the message continues the count");
  for (int i = 0; i < 15; i++) page.Add(0x1a2b3c, 20, 21, 125 + 21 * i, 484, "\xe3\x80\x82");
  Check(!page.Fits(0x1a2b3c, 20, 21) && page.Line(table).size() < 490, "a full record stays under the message size");
  page.Drop(); page.Add(0x1a2b3c, 20, 21, 63, 485, "\xe3\x83\x89", 0x808080); page.Add(0x1a2b3c, 20, 21, 62, 484, "\xe3\x83\x89", 0x000000);
  Check(page.Line(table).find(" canvas=800,600 ink=808080,000000:01 pen=63,485;62,484 ") != std::string::npos, "the colour of every draw: a shadow, then the glyph in black");
  for (int i = 1; i < 3; i++) page.Add(0x1a2b3c, 20, 21, 62, 484, "\xe3\x83\x89", i);
  Check(page.Fits(0x1a2b3c, 20, 21, 2) && !page.Fits(0x1a2b3c, 20, 21, 3), "a fifth colour starts a new record");
  page.Drop(); for (int i = 0; i < 16; i++) page.Add(0x1a2b3c, 20, 21, 1125 + 21 * i, 1484, "\xe3\x80\x82", i % 4);
  Check(page.Line(table).size() < 490, "a full record with four colours stays under the message size");
  Check(YurisBody::InkOf(0xffffff) == 0xffffff && YurisBody::InkOf(0) == 0 && YurisBody::InkOf(0xff000000) == -1, "a register that holds no colour is none");
  Check(YurisBody::InkOf(0xcab8d9, 0xffffff) == 0xe4dbec && YurisBody::InkOf(0xffffff, 0xffffff) == 0xffffff, "a gradation from cab8d9 to white is told by its middle");
  Check(YurisBody::InkOf(0xcab8d9, 0xffffffff) == 0xcab8d9 && YurisBody::InkOf(0xcab8d9, 0xffffff, true) == 0xcab8d9, "no second colour, or GRADATION 0: the colour itself");
  page.Begin();
  Check(page.serial == 2 && page.count == 0 && page.Line(table).empty(), "a new message starts its own serial at character 0");

#ifdef _M_IX86
  {
    alignas(8) unsigned char frame[0x100] = {}, node[0x40] = {}, layer[0x300] = {};
    const int xSlot = 0x60, ySlot = 0x64;
    auto put = [](unsigned char *at, std::int64_t v, size_t n) { memcpy(at, &v, n); };
    auto reset = [&]() {
      put(frame + xSlot, 28, 4); put(frame + ySlot, 15, 4); put(frame + xSlot - 0x14, 20, 4); put(frame + xSlot - 0x10, 21, 4);
      put(frame + xSlot + 12, (std::uint32_t)(uintptr_t)node, 4); put(node + 0x34, (std::uint32_t)(uintptr_t)layer, 4);
      put(layer + 0x248, -34, 8); put(layer + 0x250, 469, 8);
    };
    auto pen = [&]() { return YurisBody::PenOf(frame, xSlot, ySlot); };
    long lx = 0, ly = 0; auto origin = [&]() { return YurisBody::LayerOf(pen().node, 0x248, 0x250, &lx, &ly); };
    reset();
    YurisBody::PenAt p = pen();
    Check(p.ok && p.x == 28 && p.y == 15 && p.sx == 20 && p.sy == 21 && p.node == (uintptr_t)node, "the pen, its font cell and its layer's node");
    Check(origin() && lx == -34 && ly == 469, "the layer's origin, a negative X too");
    // the builds with FONT GRADATION: the byte seven arguments before the pen; the older ones have the font cell first, at [esp + 0Ch]
    frame[xSlot - 0x1c] = 1; Check(YurisBody::PenOf(frame, xSlot, ySlot, 0xcab8d9, 0xffffff).ink == 0xe4dbec, "the pen's colour, drawn with a gradation");
    frame[xSlot - 0x1c] = 0; Check(YurisBody::PenOf(frame, xSlot, ySlot, 0xcab8d9, 0xffffff).ink == 0xcab8d9, "the pen's colour, GRADATION 0");
    Check(!YurisBody::Flat(frame, 0x20) && YurisBody::Flat(frame, 0x28), "a build without GRADATION draws every second colour");
    Check(!YurisBody::PenOf(frame, xSlot, xSlot + 8).ok, "a pen whose Y is not beside X is refused");
    const struct { int at; std::int64_t value; const char *what; } cells[] = {{-0x14, 0, "no width"}, {-0x14, 4000, "a width no font has"}, {-0x10, -21, "a negative height"}, {-0x10, 300, "a cell fifteen times as high as wide"}, {12, 0, "no node"}, {12, 0x1234, "a number instead of a node"}, {12, 0x1a2b3d, "an odd node"}};
    for (const auto &c : cells) { reset(); put(frame + xSlot + c.at, c.value, 4); Check(!pen().ok, std::string("the pen is refused: ") + c.what); }
    reset(); put(node + 0x34, 0, 4); Check(!origin(), "no layer object in the node");
    reset(); put(node + 0x34, 0x20001, 4); Check(!origin(), "an odd layer object");
    reset(); put(node + 0x34, 0xfffffff0u, 4); Check(!origin(), "a layer object that cannot be read");
    reset(); put(layer + 0x24c, 1, 4); Check(!origin(), "a high half that is not the sign: another field");
    reset(); put(layer + 0x250, 99999, 8); Check(!origin(), "an origin far off any canvas");
    YurisBody::Config canvas; canvas.w = 800; canvas.h = 600;
    Check(YurisBody::OnCanvas(canvas, 62, 484, 20, 21) && YurisBody::OnCanvas(canvas, -1, -1, 20, 21) && YurisBody::OnCanvas(canvas, 789, 588, 20, 21), "a cell on the canvas, over its edge by less than half");
    Check(!YurisBody::OnCanvas(canvas, 795, 484, 20, 21) && !YurisBody::OnCanvas(canvas, 62, 1084, 20, 21) && !YurisBody::OnCanvas(canvas, -30, 484, 20, 21), "a cell off the canvas");
  }
#endif
  printf("%d failure(s)\n", Failures);
  return Failures;
}

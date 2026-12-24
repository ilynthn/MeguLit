// SPDX-License-Identifier: GPL-3.0-or-later
// AdvHD (WillPlus): the text layer of the game's own scene, found by its class name (the program keeps its type information) and by the
// shape of the code around it. No address and no field offset is written down here: every {name} is read out of the code, and a name
// that is met twice must say the same. tools/engine-sigs/advhd-body.cjs is the reference; both find the same in the same bytes.
//
// A text layer (CTextLayer) holds line objects; a line holds its text and, for each character, a record (row, colour, step, "takes no
// room") and, once laid out, its box in the layer. The typewriter only counts how many characters of a line are shown.
#pragma once
#include "CodePattern.h"
namespace AdvhdBodySig {
using namespace CodePattern;
// the layer still types: the line vector, a line's typewriter switch, its shown count, its character records (28 bytes each)
static const char Typing[] = "53 55 8b 6c 24 0c 8b 9d {linesEnd} 2b 9d {lines} 56 57 c1 fb 02 33 ff 85 db 76 ?? 8d 49 00 8b 85 {linesEnd} 2b 85 {lines} c1 f8 02 3b f8 72 05 e8 ?? ?? ?? ?? 8b 8d {lines} 8b 34 b9 83 be {typing} 00 74 ?? 8b 8e {cellsEnd} 2b 8e {cells} b8 93 24 49 92 f7 e9 03 d1 c1 fa 04 8b c2 c1 e8 1f 03 c2 39 86 {shown} 75";
// the shown rows of a line are joined from the character boxes (16 bytes each: x, y, width, height)
static const char Boxes[] = "8b 8e {boxesEnd} 2b 8e {boxes} 8b 96 {cells} 0f bf 04 2a c1 f9 04";
// a box starts this far left of and above its character (room for the outline); the character's step is at +10h of its record and the
// size of its font, in points, at +8 (the step can be wider: the script may space the characters out)
static const char Pad[] = "f3 0f 2a 85 {pad} f3 0f 5a 4c 24 ?? 8b 85 ?? ?? ?? ?? f3 0f 2a 5e 10";
static const char Ink[] = "f3 0f 7e 85 {ink} 66 0f d6 44 24 7c";
// the readings of a line: pointers at +28h..+2Ch to {first character, characters, text}
static const char Ruby[] = "53 8b 5f 2c 2b 5f 28 55 56 c1 fb 02 33 f6 85 db 76 ?? 8b 47 2c 2b 47 28 c1 f8 02 3b f0 72 05 e8 ?? ?? ?? ?? 8b 4f 28 8b 47 2c 8b 14 b1 8b 2a 2b c1 c1 f8 02 3b f0 72 05 e8 ?? ?? ?? ?? 8b 4f 28 8b 14 b1 8b 42 04 8d 4c 28 ff 3b 4c 24 10 74";
// a layer goes to the screen by its place (+8, +0Ch), its middle and its scale (+20h, +24h) about that middle ...
static const char World[] = "f3 0f 10 4e 20 0f 5a c9 f2 0f 59 c1 66 0f 5a c0 f3 0f 11 04 24 53 ff d2 d9 ee f2 0f 10 05 ?? ?? ?? ?? f3 0f 5a 8c 24 ?? ?? ?? ?? f3 0f 10 b6 {middleY} 66 0f 28 d0 f2 0f 5e d1 f3 0f 10 8c 24 ?? ?? ?? ?? 0f 5a d9 8b 03 66 0f 28 e0 f2 0f 5e e3 f2 0f 5a dc 0f 5a e1 f3 0f 10 4c 24 ?? 0f 5a e9 f2 0f 5c e5 f3 0f 10 6e 0c 8b 48 3c 0f 5a c9 0f 5a f6 f2 0f 5c ce 0f 5a ed f2 0f 5c e9 66 0f 5a cd f3 0f 5a c9 f2 0f 5c e1 f3 0f 5a cb f2 0f 59 e1 f2 0f 10 0d ?? ?? ?? ?? 83 ec 0c f2 0f 59 e1 d9 5c 24 08 f2 0f 5c e0 f2 0f 5a dc f3 0f 10 a6 {middleX} f3 0f 11 5c 24 04 f3 0f 10 5e 08";
// ... and then by the two matrices it hands the effect (+74h and the projection)
static const char Camera[] = "8b 07 8b 10 8d 4c 24 60 51 8b 4f 14 51 50 8b 92 98 00 00 00 ff d2 8b 07 8b 08 8d 53 74 52 8b 57 18 52 50 8b 81 98 00 00 00 ff d0 8b 07 8b 08 8d 93 {projection} 52 8b 57 1c 52 50 8b 81 98 00 00 00 ff d0";
// drawing a text layer: +4 is its switch; the lines are laid out first when the layer changed
static const char Draw[] = "8b 47 04 33 f6 3b c6 0f 84 ?? ?? ?? ?? 8b 5d 08 39 b7 {changed} 0f 84";
// a line is added to the layer in esi, 13 arguments
static const char Add[] = "6a ff 68 ?? ?? ?? ?? 64 a1 00 00 00 00 50 83 ec 14 53 55 57 a1 ?? ?? ?? ?? 33 c4 50 8d 44 24 24 64 a3 00 00 00 00 83 be {surface} 00 75 17 33 c0 8b 4c 24 24 64 89 0d 00 00 00 00 59 5f 5d 5b 83 c4 20 c2 34 00 6a 00 ff 15";
// the script's name for the message layer or (first argument) the name layer
static const char Key[] = "b8 {nameKey} 39 5d 08 75 05 b8 {bodyKey}";
// The later builds (std::wstring without its proxy, a layer that may be drawn larger than it is laid out): the same classes and the same
// typewriter in other code. All of a layout's numbers are {scale} times the layer's own; the character boxes hold the ink, so a
// character's place is counted from its row as the engine does it.
static const char LateDraw[] = "83 7e 04 00 0f 84 ?? ?? ?? ?? 83 be {changed} 00 f3 0f 10 1d ?? ?? ?? ?? 8b 7d 10 0f 84";
// the first line shown of a layer that scrolls
static const char LateFirst[] = "c7 86 ?? ?? ?? ?? 00 00 00 00 50 8d 45 ?? 0f 57 db 50 ff b6 {first} 8b ce f3 0f 11 5d ?? e8";
static const char LateTyping[] = "8b a9 {linesEnd} 56 8b b1 {lines} 2b ee 57 c1 fd 02 33 ff 85 ed 74 ?? 0f 1f 44 00 00 8b 1e 83 bb {typing} 00 74 ?? 8b 8b {cellsEnd} b8 93 24 49 92 2b 8b {cells} f7 e9 03 d1 c1 fa 04 8b c2 c1 e8 1f 03 c2 39 83 {shown} 75";
// laying a line out: the boxes are emptied, the block begins at its top (+the first row's gap: room for the readings when the row has any)
static const char LateBoxes[] = "8b 8e {boxes} 3b 8e {boxesEnd} 89 45 ?? 8d 86 {boxes} 74 03 89 48 04";
static const char LateBlock[] = "f3 0f 10 0d {scale} 89 85 ?? ?? ?? ?? f3 0f 11 4d ?? 66 0f 6e c0 0f 5b c0 c7 45 ?? 00 00 00 00 f3 0f 59 c1 f3 0f 2c c0 66 0f 6e 86 ?? ?? ?? ?? 0f 5b c0 c7 07 00 00 00 00 83 be {vertical} 00 8b 7d 10 89 85 ?? ?? ?? ?? f3 0f 59 c1 f3 0f 2c c0 0f 10 86 {ink} 89 85 ?? ?? ?? ?? 0f 11 85 ?? ?? ?? ?? 0f 10 86 ?? ?? ?? ?? 0f 11 85 ?? ?? ?? ?? 0f 85 ?? ?? ?? ?? 66 0f 6e 96 ?? ?? ?? ?? 8b ce 66 0f 6e 86 ?? ?? ?? ?? 0f 5b d2 57 0f 5b c0 f3 0f 59 d1 f3 0f 59 c1 f3 0f 58 95 ?? ?? ?? ?? f3 0f 11 45 ?? f3 0f 11 96 {top} e8 ?? ?? ?? ?? 85 c0 74 24 66 0f 6e 86 {rubyHigh} 8b 8e {gap} 0f 5b c0 f3 0f 59 86 {rubyTimes} f3 0f 2c c0 3b c1 0f 4e c1 eb 06 8b 86 {gap}";
// a row's height and what of it is below the line the characters stand on
static const char LateRow[] = "8b 86 {below} 8b 04 90 89 45 ?? 8b 86 {rowHigh} 66 0f 6e 04 90 0f 5b c0 f3 0f 59 86 {rowTimes} f3 0f 2c d0 eb 09 c7 45 ?? 00 00 00 00 33 d2 8b 45 ?? 89 45 ?? 0f bf 44 0f 0c 2b 44 0f 14 2b 45 ?? 03 c2";
static const char LatePad[] = "8b 86 {pad} f3 0f 10 0d {scale} f3 0f 5c 0d ?? ?? ?? ?? 66 0f 6e c0 0f 5b c0 f3 0f 59 c8 f3 0f 2c c9 03 c8";
// the readings of a line: pointers at +18h..+1Ch, asked for the characters of a row
static const char LateRuby[] = "8b 7e 1c 33 c0 8b 5e 18 2b fb c1 ff 02 85 ff 74 ?? 8b 6c 24 14 8b 74 24 10 90 8b 14 83 8b 0a 3b f1 7f 0c 8b 52 04 03 d1 8d 0c 2e 3b d1 7e";
// characters still fading in are drawn from a list of their own (std::list), whatever is said to be shown
static const char LateFade[] = "8b 97 {fade} 8b 5c 24 ?? 8b 02 3b c2 0f 84 ?? ?? ?? ?? f2 0f 10 15 ?? ?? ?? ?? 8b 48 20 8b 70 1c";
static const char LateWorld[] = "f3 0f 10 86 {middleX} f3 0f 10 ae {middleY} f3 0f 11 64 24 ?? f3 0f 11 54 24 ?? f3 0f 11 44 24 ?? f3 0f 11 6c 24 ?? 0f 5b c9 85 ff";
static const char LateCamera[] = "8d 46 78 50 8b 44 24 ?? 8b 11 ff 70 18 51 ff 92 98 00 00 00 8b 44 24 ?? 8b 08 8d 86 {projection} 50 8b 44 24 ?? 8b 11 ff 70 1c 51 ff 92 98 00 00 00";
// a line is added to the layer in ecx, 20 arguments
static const char LateAdd[] = "53 8b dc 83 ec 08 83 e4 f8 83 c4 04 55 8b 6b 04 89 6c 24 04 8b ec 6a ff 68 ?? ?? ?? ?? 64 a1 00 00 00 00 50 53 83 ec 10 56 57 a1 ?? ?? ?? ?? 33 c5 50 8d 45 f4 64 a3 00 00 00 00 8b f9 83 bf {surface} 00 75 07 33 c0 e9";
static const char LateKey[] = "b9 {bodyKey} 50 6a 02 8d 85 ?? ?? ?? ?? 85 ff 50 b8 {nameKey} 0f 44 c1";
enum Role { None = 0, Body = 1, Name = 2, Choice = 4 };
enum { DrawSlot = 8, CellBytes = 28, CellStep = 0x10, CellPoints = 8, CellInk = 6, CellSkip = 0x18 };

struct Site { unsigned ret; int role; }; // the call that comes back here writes this kind of text
struct Result {
  bool ok = false; std::string why; Fields f;
  unsigned vtable = 0, draw = 0, base = 0, add = 0; // addresses; base: how every plain layer is drawn
  bool late = false; // the later builds
  std::vector<Site> sites;
};
inline unsigned Vtable(const Image &m, const char *type) {
  const unsigned name = String(m, type); if (!name) return 0;
  unsigned found = 0;
  for (unsigned at : Words(m, name - 8)) {
    if (!m.has(at - 12, 16) || U32(m.at(at - 12)) || U32(m.at(at - 8))) continue; // the class's own table, not one of a base inside it
    for (unsigned t : Words(m, at - 12)) if (m.has(t + 4, 4 * (DrawSlot + 1)) && m.code(U32(m.at(t + 4 + 4 * DrawSlot)))) { if (found) return 0; found = t + 4; }
  }
  return found;
}
// the first argument, a number, of the call at p: the last thing pushed, one register may be loaded or put away after it -> -1: another
inline int Asked(const unsigned char *p) {
  for (const int k : {0, 2, 3, 6}) if (p[-k - 2] == 0x6a && p[-k - 1] <= 1 && (!k || ((p[-k] | 2) == 0x8b && p[-k + 1] >> 6 == (k == 2 ? 3 : k == 3 ? 1 : 2)))) return p[-k - 1];
  return -1;
}
inline Result FindAll(const Image &m) {
  Result r; auto no = [&](const char *why) { r.why = why; return r; };
  if (!(r.vtable = Vtable(m, ".?AVCTextLayer@@"))) return no("no text layer class");
  const unsigned plain = Vtable(m, ".?AVLayerBase@@"); if (!plain) return no("no layer class");
  r.draw = U32(m.at(r.vtable + 4 * DrawSlot)); r.base = U32(m.at(plain + 4 * DrawSlot)); if (r.draw == r.base) return no("no drawing of its own");
  auto stands = [&](const char *pattern) { for (unsigned i = 0; i < 0x60 && m.has(r.draw + i, 0x40); i++) { Fields own; if (At(m.at(r.draw + i), m.at(r.draw + i) + 0x40, pattern, &own)) return r.f.set("changed", own.get("changed")); } return false; };
  if (!stands(Draw) && !(r.late = stands(LateDraw))) return no("another way of drawing");
  // each part, whether it may stand only once, and what is missing without it
  struct Part { const char *pattern; bool once; const char *why; };
  static const Part first[] = {{Typing, true, "no line records"}, {Boxes, false, "no character boxes"}, {Pad, false, "another line layout"}, {Ink, false, "another line layout"}, {Ruby, true, "another reading list"}, {World, true, "another way to the screen"}, {Camera, true, "another way to the screen"}, {}};
  static const Part later[] = {{LateTyping, true, "no line records"}, {LateBoxes, false, "no character boxes"}, {LateBlock, true, "another line layout"}, {LateRow, false, "another line layout"}, {LatePad, false, "another line layout"}, {LateFade, true, "another line layout"}, {LateFirst, true, "another line layout"}, {LateRuby, true, "another reading list"}, {LateWorld, true, "another way to the screen"}, {LateCamera, false, "another way to the screen"}, {}};
  unsigned at = 0;
  for (const Part *p = r.late ? later : first; p->pattern; p++) if (!Find(m, p->pattern, &r.f, p->once ? &at : nullptr)) return no(p->why);
  if (!Find(m, r.late ? LateAdd : Add, &r.f, &r.add)) return no("no line writer");
  if (!Find(m, r.late ? LateKey : Key, &r.f, &at) || r.f.get("nameKey") != String(m, "getNameWindowKey") || r.f.get("bodyKey") != String(m, "getMessageWindowKey")) return no("no message layer key");
  const auto calls = Calls(m); const unsigned key = Owner(calls, at); unsigned choiceKey = 0;
  { const unsigned s = String(m, "getSelectTextKey"); const unsigned char *b = m.at(m.text); if (s) for (unsigned i = 0; i + 5 <= m.textSize; i++) if (b[i] == 0x68 && U32(b + i + 1) == s) choiceKey = Owner(calls, m.text + i); }
  if (!key) return no("no message layer key");
  if (!choiceKey) return no("no option layer key"); // an option could not be told from the message
  bool body = false, name = false;
  for (const Call &c : calls) {
    if (c.to != r.add) continue;
    const unsigned writer = Owner(calls, c.at); if (!writer) continue;
    for (const Call &w : calls) {
      if (w.to != writer) continue;
      // the layer it writes to was asked for just before, in the same function
      const Call *asked = nullptr; for (const Call &k : calls) if ((k.to == key || (choiceKey && k.to == choiceKey)) && k.at < w.at && w.at - k.at < 0xc00 && (!asked || k.at > asked->at)) asked = &k;
      int role = None;
      if (asked) {
        bool same = true; for (const unsigned char *p = m.at(asked->at), *e = m.at(w.at); p + 3 <= e; p++) if (p[0] == 0xcc && p[1] == 0xcc && p[2] == 0xcc) { same = false; break; }
        const unsigned char *p = m.at(asked->at); if (same) role = asked->to != key ? Choice : Asked(p) == 1 ? Name : Body;
      }
      r.sites.push_back({w.at + 5, role}); if (role == Body) body = true; if (role == Name) name = true;
    }
  }
  if (!body || !name) return no("no message writer");
  r.ok = true; return r;
}
}

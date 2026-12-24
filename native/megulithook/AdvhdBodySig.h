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
enum Role { None = 0, Body = 1, Name = 2, Choice = 4 };
enum { DrawSlot = 8, CellBytes = 28, CellStep = 0x10, CellPoints = 8, CellInk = 6, CellSkip = 0x18 };

struct Site { unsigned ret; int role; }; // the call that comes back here writes this kind of text
struct Result {
  bool ok = false; std::string why; Fields f;
  unsigned vtable = 0, draw = 0, base = 0, add = 0; // addresses; base: how every plain layer is drawn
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
inline Result FindAll(const Image &m) {
  Result r; auto no = [&](const char *why) { r.why = why; return r; };
  if (!(r.vtable = Vtable(m, ".?AVCTextLayer@@"))) return no("no text layer class");
  const unsigned plain = Vtable(m, ".?AVLayerBase@@"); if (!plain) return no("no layer class");
  r.draw = U32(m.at(r.vtable + 4 * DrawSlot)); r.base = U32(m.at(plain + 4 * DrawSlot)); if (r.draw == r.base) return no("no drawing of its own");
  bool drawn = false; for (unsigned i = 0; i < 0x60 && !drawn && m.has(r.draw + i, 0x40); i++) { Fields own; if (At(m.at(r.draw + i), m.at(r.draw + i) + 0x40, Draw, &own)) { drawn = true; r.f.set("changed", own.get("changed")); } }
  if (!drawn) return no("another way of drawing");
  unsigned at = 0;
  if (!Find(m, Typing, &r.f, &at)) return no("no line records");
  if (!Find(m, Boxes, &r.f, nullptr)) return no("no character boxes");
  if (!Find(m, Pad, &r.f, nullptr) || !Find(m, Ink, &r.f, nullptr)) return no("another line layout");
  if (!Find(m, Ruby, &r.f, &at)) return no("another reading list");
  if (!Find(m, World, &r.f, &at) || !Find(m, Camera, &r.f, &at)) return no("another way to the screen");
  if (!Find(m, Add, &r.f, &r.add)) return no("no line writer");
  if (!Find(m, Key, &r.f, &at) || r.f.get("nameKey") != String(m, "getNameWindowKey") || r.f.get("bodyKey") != String(m, "getMessageWindowKey")) return no("no message layer key");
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
        const unsigned char *p = m.at(asked->at); if (same) role = asked->to != key ? Choice : p[-2] == 0x6a && p[-1] == 1 ? Name : Body;
      }
      r.sites.push_back({w.at + 5, role}); if (role == Body) body = true; if (role == Name) name = true;
    }
  }
  if (!body || !name) return no("no message writer");
  r.ok = true; return r;
}
}

// SPDX-License-Identifier: GPL-3.0-or-later
// YU-RIS: where the engine puts each character of the message it draws (draw.yurisBody, docs/engine-yuris-embed.md).
// The script draws a message with CGACT ... TEXT into a layer: the glyph loop (YurisDraw.h) holds the pen inside that layer
// and the layer's node; the layer object keeps the X / Y the script gave it with CG. Layer origin + pen = the character's
// place on the game's canvas. The two fields are found by structure in CG's handler. Three places are fixed distances instead, the
// same in the builds the signature was made from: the font cell and the layer's node beside the pen (PenOf), and the layer object in
// the node (LayerOf). A build nobody has seen can differ there, so what they give is checked, and one wrong reading turns the
// positions off for the process: nothing is placed and nothing is hidden ahead of the host (YurisMessage.h LeaveBody).
// One record a run of characters (MESSAGE_SIZE caps a line at 500 bytes):
//   ToMe_DRAWRUN engine=yuris body=<message serial> at=<characters of this message before the record> layer=<node>
//     size=<FONT SX>,<FONT SY> canvas=<w>,<h> pen=<x,y;x,y;...> text=<UTF-8, one character a pen>
// Only characters the hide blanked are reported (YurisMessage.h Glyph): the message's lines and ruby readings, not the speaker's name.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
namespace YurisBody {
// "#table yuris ... cg=<CG's instruction number> cgX=<its X argument> cgY=<its Y argument> canvas=<w>,<h> ..." (core/yuris-draw.cjs)
struct Config { bool on = false; unsigned cg = 0, x = 0, y = 0; int w = 0, h = 0; };
inline bool Number(const std::string &token, const char *key, long *value) {
  size_t n = strlen(key);
  if (token.compare(0, n, key) || token.size() == n || token.size() > n + 6) return false;
  long v = 0;
  for (size_t i = n; i < token.size(); i++) { if (token[i] < '0' || token[i] > '9') return false; v = v * 10 + (token[i] - '0'); }
  *value = v; return true;
}
inline bool Parse(const std::string &line, Config *out) {
  if (line.compare(0, 13, "#table yuris ")) return false;
  long cg = -1, x = -1, y = -1, w = 0, h = 0; int seen = 0;
  for (size_t begin = 13; begin < line.size();) {
    while (begin < line.size() && line[begin] == ' ') begin++;
    size_t end = line.find(' ', begin); if (end == std::string::npos) end = line.size();
    std::string token = line.substr(begin, end - begin);
    if (Number(token, "cg=", &cg)) seen |= 1;
    else if (Number(token, "cgX=", &x)) seen |= 2;
    else if (Number(token, "cgY=", &y)) seen |= 4;
    else if (!token.compare(0, 7, "canvas=")) {
      size_t comma = token.find(',');
      if (comma != std::string::npos && Number("w=" + token.substr(7, comma - 7), "w=", &w) && Number("h=" + token.substr(comma + 1), "h=", &h)) seen |= 8;
    }
    begin = end;
  }
  if (seen != 15 || cg > 255 || x > 255 || y > 255 || x == y || w < 320 || w > 8192 || h < 240 || h > 8192) return false;
  out->on = true; out->cg = (unsigned)cg; out->x = (unsigned)x; out->y = (unsigned)y; out->w = (int)w; out->h = (int)h;
  return true;
}
// the line anywhere in the control file (UTF-16LE, ASCII only)
inline Config FromControl(const unsigned char *raw, size_t bytes) {
  Config c; std::string line; size_t at = bytes >= 2 && raw[0] == 0xff && raw[1] == 0xfe ? 2 : 0;
  for (; at + 2 <= bytes; at += 2) {
    unsigned ch = raw[at], high = raw[at + 1];
    if (high || ch == '\n' || ch == '\r') { if (!high && Parse(line, &c)) return c; line.clear(); continue; }
    if (ch < 0x20 || ch > 0x7e) { line.clear(); continue; }
    line += (char)ch;
  }
  return c;
}
// CG's handler reads the layer's present X before it takes the argument, when the script gave one:
//   movzx eax, byte [types + arg] ; test eax, eax ; je ... ; mov ecx, [ebp + field]
// or, in another build, "jne" to that mov, into any register (ebp = the layer object; the field is a 64-bit integer, its low half is read first). -1 unless exactly one place does.
inline int FieldOf(const unsigned char *code, size_t size, std::uint32_t types, unsigned arg) {
  std::uint32_t want = types + arg; int field = -1, hits = 0;
  for (size_t i = 0; i + 20 <= size; i++) {
    if (code[i] != 0x0f || code[i + 1] != 0xb6 || code[i + 2] != 0x05 || memcmp(code + i + 3, &want, 4)) continue;
    size_t at = i + 7;
    if (code[at] != 0x85 || code[at + 1] != 0xc0) continue;
    at += 2;
    std::int32_t given = 0; // how far the branch for a given argument is
    if (code[at] == 0x74) at += 2; else if (code[at] == 0x0f && code[at + 1] == 0x84) at += 6;
    else if (code[at] == 0x75) { given = (signed char)code[at + 1]; at += 2; }
    else if (code[at] == 0x0f && code[at + 1] == 0x85) { memcpy(&given, code + at + 2, 4); at += 6; }
    else continue;
    if (given < 0 || (size_t)given > size) continue;
    at += given;
    if (at + 6 > size || code[at] != 0x8b) continue;
    int value = -1;
    if ((code[at + 1] & 0xc7) == 0x45) value = (signed char)code[at + 2];
    else if ((code[at + 1] & 0xc7) == 0x85) { std::int32_t wide; memcpy(&wide, code + at + 2, 4); value = wide; }
    if (value < 8 || value > 0x4000 || (value & 3)) continue;
    field = value; hits++;
  }
  return hits == 1 ? field : -1;
}
// both fields of one build: X and Y are neighbours (two 64-bit integers)
inline bool Fields(const unsigned char *code, size_t size, std::uint32_t types, const Config &c, int *x, int *y) {
  int fx = FieldOf(code, size, types, c.x), fy = FieldOf(code, size, types, c.y);
  if (fx < 0 || fy != fx + 8) return false;
  *x = fx; *y = fy; return true;
}
// the pen of the character the glyph loop is about to draw (written by YurisDraw.h at its hook, read by YurisMessage.h): inside
// its layer, with the font's cell (FONT SX / SY) and the layer's node
// ink = the colour the blitter is called with (EDX, 0xRRGGBB; of a gradation the middle, InkOf); -1 = the register holds no colour
struct PenAt { long x, y, sx, sy; std::uintptr_t node; bool ok; long ink; };
static PenAt Pen = {};
// frame = the stack at the glyph loop's call; the pen's two slots are the signature's
// edx, ecx: the registers at that call, FONT's COLOR and COLOR2. A glyph of two colours runs from the one to the other over its cell
// (FONT GRADATION): the reader draws a line in one colour, so it gets the middle of the two, not the end the engine starts from.
// flat = GRADATION is 0, the second colour is set but not drawn
inline long InkOf(std::uint32_t edx, std::uint32_t ecx = 0xffffffff, bool flat = false) {
  if (edx > 0xffffff) return -1;
  if (flat || ecx > 0xffffff) return (long)edx;
  return (long)((edx & ecx) + (((edx ^ ecx) & 0xfefefe) >> 1)); // the mean of each channel
}
// GRADATION is the blitter's first argument, seven before the pen, in the builds that have it; the older ones (0.450, 0.500) start with
// the font's cell at [esp + 0Ch] and draw every second colour as a gradation
inline bool Flat(const unsigned char *frame, int xSlot) { return xSlot - 0x1c >= 0xc && !frame[xSlot - 0x1c]; }
inline PenAt PenOf(const unsigned char *frame, int xSlot, int ySlot, std::uint32_t edx = 0xffffffff, std::uint32_t ecx = 0xffffffff) {
  PenAt p = {}; p.ink = -1;
  if (ySlot != xSlot + 4 || xSlot < 0x14) return p;
  __try {
    std::uint32_t node; p.ink = InkOf(edx, ecx, Flat(frame, xSlot));
    memcpy(&p.x, frame + xSlot, 4); memcpy(&p.y, frame + ySlot, 4);
    memcpy(&p.sx, frame + xSlot - 0x14, 4); memcpy(&p.sy, frame + xSlot - 0x10, 4);
    memcpy(&node, frame + xSlot + 12, 4); p.node = node;
    p.ok = p.sx >= 4 && p.sx <= 400 && p.sy >= 4 && p.sy <= 400 && p.sx <= p.sy * 4 && p.sy <= p.sx * 4 && node > 0x10000 && !(node & 3);
  } __except (EXCEPTION_EXECUTE_HANDLER) { p.ok = false; }
  return p;
}
// the layer object's X / Y: 64-bit integers in the engine, so a high half that is not the low half's sign is not this field
inline bool LayerOf(std::uintptr_t node, int fieldX, int fieldY, long *x, long *y) {
  bool ok = false;
  __try {
    std::uint32_t at; std::int64_t wideX, wideY;
    memcpy(&at, (const void *)(node + 0x34), 4);
    if (at > 0x10000 && !(at & 3)) {
      memcpy(&wideX, (const unsigned char *)(std::uintptr_t)at + fieldX, 8); memcpy(&wideY, (const unsigned char *)(std::uintptr_t)at + fieldY, 8);
      ok = wideX > -32768 && wideX < 32768 && wideY > -32768 && wideY < 32768;
      if (ok) { *x = (long)wideX; *y = (long)wideY; }
    }
  } __except (EXCEPTION_EXECUTE_HANDLER) { ok = false; }
  return ok;
}
// a character is on the canvas when the middle of its cell is (core/yuris-draw.cjs asks the same of a record)
inline bool OnCanvas(const Config &c, long x, long y, long sx, long sy) {
  long mx = x + sx / 2, my = y + sy / 2;
  return mx >= 0 && my >= 0 && mx < c.w && my < c.h;
}
// ---- the records of one message ----
struct Cell { long x, y; char text[5]; };
struct Page {
  unsigned serial = 0, count = 0, at = 0; std::uintptr_t layer = 0; long sx = 0, sy = 0; long inks[4] = {}; int colours = 0; std::string pens, text, which; int cells = 0;
  void Begin() { serial++; count = 0; Drop(); }
  void Drop() { pens.clear(); text.clear(); which.clear(); cells = colours = 0; }
  // a script draws a shadow and its glyph in turn, so a record keeps up to four colours: the index of this one, 4 = no room
  int Ink(long colour) const { int i = 0; while (i < colours && inks[i] != colour) i++; return i; }
  // false = the record is full or belongs to another layer / font, or has its four colours: the caller flushes and adds again
  bool Fits(std::uintptr_t node, long fx, long fy, long colour = -1) const { return !cells || (node == layer && fx == sx && fy == sy && Ink(colour) < 4 && cells < 16 && text.size() < 100); }
  void Add(std::uintptr_t node, long fx, long fy, long x, long y, const char *utf8, long colour = -1) {
    if (!cells) { layer = node; sx = fx; sy = fy; at = count; }
    int i = Ink(colour); if (i == colours && i < 4) inks[colours++] = colour;
    which += (char)('0' + i);
    char pen[32]; sprintf_s(pen, "%s%ld,%ld", cells ? ";" : "", x, y);
    pens += pen; text += utf8; cells++; count++;
  }
  // the record line, empty when there is nothing to say
  std::string Line(const Config &c) const {
    if (!cells) return std::string();
    char head[160];
    sprintf_s(head, "ToMe_DRAWRUN engine=yuris body=%u at=%u layer=%x size=%ld,%ld canvas=%d,%d", serial, at, (unsigned)layer, sx, sy, c.w, c.h);
    std::string ink; // " ink=<colour>[,<colour>...]:<the index of each character's>", nothing when a register held no colour
    for (int i = 0; i < colours; i++) {
      if (inks[i] < 0) { ink.clear(); break; }
      char one[16]; sprintf_s(one, "%s%06lx", i ? "," : " ink=", inks[i]); ink += one;
    }
    if (!ink.empty()) ink += ":" + which;
    return std::string(head) + ink + " pen=" + pens + " text=" + text;
  }
};
}

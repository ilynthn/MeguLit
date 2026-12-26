// SPDX-License-Identifier: GPL-3.0-or-later
// FVP (FAVORITE): the text slots of the engine and the way of their pictures to the screen, found by the names of the script commands
// (the program keeps them to bind its script) and by the shape of the code. No address and no offset of a slot is written down here.
// tools/engine-sigs/fvp-body.cjs is the reference; both find the same in the same bytes.
//
// The script owns 32 text slots. A slot is a picture the characters are drawn into, one after the other from a pen, plus the text (one
// 16-bit word a character, Shift-JIS lead byte high; word 1 = the next style) and its styles (28h bytes: +2 size, +4 the size of the
// readings, +8 colour, +14h readings [x|y] 1: left out 2: set above, +15h pictures <x>, +16h pauses {n}, +18h room between characters,
// +24h room under the readings). A picture node of the script's scene (+4 kind, +6 switches, +7 opacity, +14h/+16h place, +24h turn,
// +26h/+28h scale in thousandths, +32h slot) puts the slot's picture on the screen.
#pragma once
#include "CodePattern.h"
namespace FvpBodySig {
using namespace CodePattern;
// HistorySet(1, text): the script puts a line of dialogue into the game's backlog; HistoryGet(1, n) reads one back
static const char LogSet[] = "83 fa 01 75 ?? 83 c0 08 50 e8 ?? ?? ?? ?? 85 c0 74 ?? 89 44 24 04 8b 81 ?? ?? ?? ?? 8d 14 40 8b 81 ?? ?? ?? ?? 8d 0c 90 e9 {>logSet}";
static const char LogGet[] = "83 f9 01 75 ?? 8b cf e8 ?? ?? ?? ?? 8d b4 86 ?? ?? ?? ?? 8b ce 89 44 24 14 e8 ?? ?? ?? ?? 53 8b cd e8 {>logGet}";
// a save is loaded: its hundred backlog rows are read back, right before the text slots are filled and drawn again. Not every build has to
// have it: without it only what is printed is known (Optional)
static const char LogLoad[] = "51 8b 8e ?? ?? ?? ?? 03 cf e8 {>logLoad} 83 c7 0c 81 ff b0 04 00 00 7c";
// the same loop of an older compiler, which hands the save over last (2026-12-26: a loaded save showed the game's own line until the next one)
static const char LogLoadOld[] = "8b 8e ?? ?? ?? ?? 56 03 cf e8 {>logLoad} 83 c7 0c 81 ff b0 04 00 00 7c";
// TextPrint: the text is put behind the slot's words, then laid out from the first
static const char Print[] = "56 8b cd e8 {>append}";
static const char Append[] = "83 ec 0c 55 56 57 8b f9 8d 44 24 0c 8d b7 ?? ?? ?? ?? 50 8b ce 89 7c 24 18 c7 44 24 10 01 00 00 00 e8";
static const char AppendEnd[] = "c7 44 24 20 7e 00 00 00 e8 ?? ?? ?? ?? 6a 01 6a 00 6a 00 8b cf e8 {>layout} 5f 5e 5d 83 c4 0c c2 04 00";
static const char WordList[] = "8b 8e {wordsEnd} 2b 8e {words} 8b 5c 24 78 d1 f9 c7 44 24 70 01 00 00 00 3b d9 0f 83";
static const char StyleList[] = "8b 8e {stylesEnd} 2b 8e {styles} b8 67 66 66 66 f7 e9 c1 fa 04 8b ca c1 e9 1f 03 ca";
static const char Colour[] = "8b 43 08 89 86 ?? ?? ?? ?? 8b 43 0c 89 86";
// what the layout does not draw as it stands: [reading|text], {pause}, <picture>, ~ for a new row
static const char Reading[] = "80 78 14 00 0f 84 ?? ?? ?? ?? 66 83 fd 5b 0f 85";
static const char Pause[] = "80 78 16 00 0f 84 ?? ?? ?? ?? 66 83 fd 7b 0f 85";
static const char Picture[] = "80 78 15 00 0f 84 ?? ?? ?? ?? 66 83 fd 3c 0f 85";
static const char Row[] = "66 83 fd 7e 75 ?? 8b 54 24 14 52 8b ce e8";
// a character and a character of a reading are put into the slot's picture by the same routine
static const char PutChar[] = "55 53 e8 ?? ?? ?? ?? 8b 4c 24 14 6a 00 50 51 8b ce e8 {>put}";
static const char PutReading[] = "52 e8 ?? ?? ?? ?? 6a 01 50 55 8b ce e8 {>put}";
static const char Put[] = "83 ec 14 80 7c 24 20 00 8b 54 24 1c 0f bf 81 {penY} 53 8b 9a 00 66 00 00 8b 54 24 1c 55 0f bf a9 {penX} 56 57 0f b6 7a 02 89 6c 24 18 89 44 24 10 89 5c 24 14 74 06 0f b6 7a 04 eb 18 80 7a 14 02 75 12 0f bf 72 24 0f b6 52 04 03 d0 03 d6 89 54 24 10";
// a point without opacity is left out, the pen goes on by the character's width and the style's room
static const char Point[] = "0f bf 91 {width} 8b b1 {pixels} 0f af d0 8b 7c 24 2c 03 d5 8d 34 96 85 db 0f 8e ?? ?? ?? ?? 89 5c 24 20 80 7f 03 00 0f 84";
static const char Step[] = "80 7c 24 30 00 8b 54 24 28 74 18 66 8b 42 20 5f 5e 66 03 c3 66 01 81 {penX} 5d 5b 83 c4 14 c2 0c 00 66 8b 42 18 66 03 c3 66 01 81 {penX}";
// the whole slot again (the font was changed); a slot emptied; the rows the typewriter still has to show
static const char Again[] = "83 ec 0c 53 56 8b f1 33 db 38 9e {used} 0f 84 ?? ?? ?? ?? 8d 4e 04 e8 ?? ?? ?? ?? 8b 86 {pixels} 3b c3 74 ?? 0f bf 8e {height} 0f bf 96 {width}";
static const char ClearOf[] = "8b 0d {app} 8b 8c 81 {slots} e8 {>clear}";
static const char Clear[] = "83 ec 08 56 8b f1 80 be ?? ?? ?? ?? 00 0f 84 ?? ?? ?? ?? 8d 4e 04 e8 ?? ?? ?? ?? 8b 86 {pixels}";
static const char Queue[] = "56 8b f1 8b 96 {queueEnd} 2b 96 {queue} 8d 8e ?? ?? ?? ?? b8 ab aa aa 2a f7 ea";
// the typewriter's turn: a slot whose print is still waited for by the script (its thread goes on only when the last row was shown from
// here), and the mark a click leaves to have the rest shown at once
static const char Tick[] = "51 53 56 8b f1 33 db 38 9e {waiting} 0f 84 ?? ?? ?? ?? 38 9e ?? ?? ?? ?? 0f 85";
static const char Skip[] = "85 91 ?? ?? ?? ?? 74 ?? c6 86 {skip} 01";
// a node of the scene that shows a slot, and what is done with its place, middle, depth, turn and scale; the canvas
static const char Node[] = "0f bf 4e 32 a1 {app} 8b 94 88 {slots} 8b 4c 24 14 83 c2 04 52 8b 54 24 14 56 51 8b 88 ?? ?? ?? ?? 52 e8 {>sprite}";
static const char Sprite[] = "55 8b ec 83 e4 f8 81 ec ?? ?? ?? ?? 53 8b 5d 14 80 bb ?? ?? ?? ?? 00 56 57 8b f1 0f 84 ?? ?? ?? ?? 8b 7d 10 80 7f 07 00 0f 84";
static const char Turn[] = "0f b7 47 24 d9 54 24";
static const char Depth[] = "f6 47 06 04 0f 84";
static const char Scale[] = "0f b7 47 26 ba e8 03 00 00 66 3b c2 75 08 8b ca 66 39 4f 28 74";
static const char Middle[] = "83 ec 0c f6 47 06 02 d9 5c 24 08 74";
static const char Place[] = "8b 5d 14 0f bf 8b {originY} 03 4d 0c 0f bf 57 16 0f bf 83 {originX} 03 45 08 03 d1 0f bf 4f 14";
static const char Screen[] = "8b 0d {app} d9 ee 8b 41 64 99 2b c2 d1 f8 89 44 24 0c 8b 41 60 83 ec 0c 99";
// the font is made for Shift-JIS text
static const char Charset[] = "6a 00 6a 00 6a 00 6a 00 68 80 00 00 00 6a 00 6a 00 6a 00 c1 fa 05 6a 00";

enum { StyleBytes = 0x28, GlyphWidth = 0x6600, HandlerBytes = 0x180, SpriteBytes = 0x900 };
struct Result { bool ok = false; std::string why; Fields f; unsigned logLoad = 0; };
// the code the program binds to a script command: the address it handles last before the command's name
inline unsigned Handler(const Image &m, const char *name) {
  const unsigned s = String(m, name); if (!s) return 0;
  const unsigned char *b = m.at(m.text); unsigned found = 0;
  for (unsigned i = 0x30; i + 5 <= m.textSize; i++) {
    if (b[i] != 0x68 || U32(b + i + 1) != s) continue;
    for (unsigned k = i - 5; k > i - 0x30; k--) if ((b[k] & 0xf8) == 0xb8 && m.code(U32(b + k + 1)) && !(U32(b + k + 1) & 15)) { if (found && found != U32(b + k + 1)) return 0; found = U32(b + k + 1); break; }
  }
  return found;
}
inline Result FindAll(const Image &m) {
  Result r; auto no = [&](const char *why) { r.why = why; return r; };
  auto keep = [&](const Fields &own) { for (const Field &x : own.all) if (!r.f.set(x.name, x.value)) return false; return true; };
  auto at = [&](unsigned a, const char *p) { Fields own; return m.code(a) && At(m.at(a), m.at(m.text) + m.textSize, p, &own, a) && keep(own); };
  auto in = [&](unsigned h, unsigned bytes, const char *p) { for (unsigned i = 0; h && i < bytes; i++) { Fields own; if (m.code(h + i) && At(m.at(h + i), m.at(m.text) + m.textSize, p, &own, h + i)) return keep(own); } return false; };
  unsigned where = 0;
  if (!in(Handler(m, "HistorySet"), HandlerBytes, LogSet) || !in(Handler(m, "HistoryGet"), HandlerBytes, LogGet)) return no("another backlog");
  if (!in(Handler(m, "TextPrint"), HandlerBytes, Print) || !at(r.f.get("append"), Append) || !Find(m, AppendEnd, &r.f, &where)) return no("another way of printing");
  if (!Find(m, WordList, &r.f, &where) || !Find(m, StyleList, &r.f, nullptr) || !Find(m, Colour, &r.f, nullptr)) return no("another text slot");
  for (const char *p : {Reading, Pause, Picture, Row}) if (!Find(m, p, &r.f, &where)) return no("another text syntax");
  if (!Find(m, PutChar, &r.f, nullptr) || !Find(m, PutReading, &r.f, &where) || !at(r.f.get("put"), Put) || !Find(m, Point, &r.f, &where) || !Find(m, Step, &r.f, &where)) return no("another way of drawing a character");
  if (!Find(m, Again, &r.f, &where)) return no("no way to draw a slot again");
  r.f.set("again", where);
  if (!in(Handler(m, "TextClear"), HandlerBytes, ClearOf) || !at(r.f.get("clear"), Clear) || !Find(m, Queue, &r.f, &where)) return no("another way of clearing");
  if (!Find(m, Tick, &r.f, &where) || !Find(m, Skip, &r.f, &where)) return no("another typewriter");
  if (!Find(m, Node, &r.f, &where) || !at(r.f.get("sprite"), Sprite)) return no("another scene");
  for (const char *p : {Turn, Depth, Scale, Middle, Place, Screen}) if (!in(r.f.get("sprite"), SpriteBytes, p)) return no("another way to the screen");
  if (!Find(m, Charset, &r.f, &where)) return no("not a Shift-JIS font");
  for (const char *p : {LogLoad, LogLoadOld}) { Fields own; if (!r.logLoad && Find(m, p, &own, &where) && m.code(own.get("logLoad"))) r.logLoad = own.get("logLoad"); }
  r.ok = true; return r;
}
}

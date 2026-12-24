// SPDX-License-Identifier: GPL-3.0-or-later
// RealLive's last generation ("RealLiveMax Engine"): the text windows and the way of their characters to the screen, found by the shape
// of the code. RealliveDrawSig.h knows the builds before it, which draw a page into one picture; here every character has a picture of
// its own. tools/engine-sigs/reallive-max-body.cjs is the reference; both find the same in the same bytes.
//
// The program has 64 windows in one array. A window keeps
//   - the page as records of 20h bytes: +0 x, +2 y, +4 kind (0 a character, 1 and 2 a picture, 3 a mark that shows nothing), +5 size,
//     +6 the character (Shift-JIS, lead byte high), +0Ah its colour in the palette. A finished page goes to the backlog as it is;
//   - two lists of nodes, the text (+20h) and the name window (+48h): +0Ch the first node, +10h how many. A node: +0 its bytes (the next
//     one follows), +4/+8 the picture's size (the character's + 2), +0Ch/+10h its place in the window, +24h/+28h on the screen, +30h its
//     opacity, +64h the picture.
// Once a frame every window's turn (update) writes place and opacity of its nodes; what differs from the frame before is painted again,
// and a node without opacity is not painted. So a character is hidden by taking its opacity after the window's turn, and given back by
// leaving the engine's own.
#pragma once
#include "CodePattern.h"
namespace RealliveMaxBodySig {
using namespace CodePattern;
// one frame: the turn of all windows; it places the nodes of the text and of the name
static const char Loop[] = "53 8d 47 ec 50 55 56 e8 {>update} 83 c4 10 83 c6 01 81 c5 ?? ?? ?? ?? 81 c7 {windowBytes} 81 c3 ?? ?? ?? ?? 83 fe 40 7c";
static const char Update[] = "83 ec 2c 53 55 8b 6c 24 40 56 57 8d 85";
static const char PlaceText[] = "8b 55 18 03 95 ?? ?? ?? ?? 8b 9d ?? ?? ?? ?? 03 5d 1c 50 0f b6 85 {opacity} 50 52 8d 45 20 50 e8 {>place} 0f b6 8d {opacity}";
static const char PlaceName[] = "8d 55 48 52 e8 {>place}";
static const char Place[] = "55 8b 6c 24 08 8b 4d 10 85 c9 7e ?? 8b 45 0c 85 c0 74 ?? 57 33 ff 85 c9 7e ?? 56 eb 03 8d 49 00 8b 48 14 33 d2 85 c9 7c ?? 39 4c 24 1c 74 ?? 8b 50 18 8b 48 0c 8b 74 24 14 89 50 2c 8a 54 24 18 03 ce 8b 70 10 88 50 30 8b 50 04 89 48 24 89 48 34 03 f3 8d 4c 0a ff 8b 50 08 89 48 3c 8d 4c 32 ff 89 70 28 89 70 38 89 48 40 03 00 83 c7 01 3b 7d 10";
// what is painted again: a node whose 20h bytes from +24h changed; a node without opacity is left out
static const char Changed[] = "8d 56 44 52 8d 46 24 50 e8 {>same} 03 36 83 c7 01 83 c4 08 3b 7d 30 7c";
static const char Same[] = "55 8b ec 51 53 56 57 c7 45 fc 00 00 00 00 fc 8b 75 0c 8b 7d 08 b9 20 00 00 00";
static const char Paint[] = "80 7e 20 00 0f 84 ?? ?? ?? ?? 8b 46 1c 0f b6 56 30 8d 4c 30 64 8b 46 2c 85 c0 75 ?? a1 ?? ?? ?? ?? 52 8b 15 ?? ?? ?? ?? 50 a1 ?? ?? ?? ?? 52 8b 15 ?? ?? ?? ?? 50 8b 46 28 52 8b 56 08 50 8b 46 04 6a 01 6a 00 6a 00 52 8b 15 {width} 50 a1 {target} 51 8b 0d {height} 51 52 50 8b 46 24 e8 {>blit}";
static const char Blit[] = "83 7c 24 10 00 55 8b 6c 24 2c 56 8b f0 0f 84 ?? ?? ?? ?? 83 7c 24 0c 00 0f 84 ?? ?? ?? ?? 80 7c 24 44 00 0f 84";
// what the drawing goes to, by number: the first is the screen; the others (a layer, a picture somebody asked for) may have no size at all
static const char Screen[] = "ff 24 8d ?? ?? ?? ?? 8b 15 {screen} 8b 0d {screenWidth} 89 15 {target} 8b 15 {screenHeight} 89 0d {width} 89 15 {height} eb";
// a window drawn anew: its own page, or one of the backlog; the text is laid out from the records in edx
static const char Live[] = "0f b6 8e ?? ?? ?? ?? 8b 86 {name} 51 8b 8e {count} 50 8b 86 {records} 51 8b 4c 24 38 50 51 53 52 8b 54 24 40 52 8d 86 ?? ?? ?? ?? 8b de 8b d5 e8 {>page}";
static const char PageText[] = "57 53 55 56 50 8b 44 24 38 51 e8 {>layout} 83 c4 18 5e 5d 59 c3";
static const char Layout[] = "51 85 c0 53 55 56 57 0f 8e ?? ?? ?? ?? 8b 4c 24 28 83 79 10 00 0f 8c ?? ?? ?? ?? 83 79 14 00 0f 8c ?? ?? ?? ?? 85 c0 0f 8e ?? ?? ?? ?? 8b f2 83 c6 0c";
static const char Colour[] = "83 7c 24 18 00 75 ?? 85 ff 0f bf 5e fe";
static const char Palette[] = "81 fb ff 00 00 00 8d 1c 9d {colours}";
static const char Kind[] = "8a 56 f8 33 ff 84 d2 75 ?? bf 01 00 00 00 eb ?? 80 fa 01 74 ?? 80 fa 02 75";
static const char Character[] = "0f bf 56 f6 8b 7c 24 28 53 52 0f bf 56 f4 52 0f b6 56 f9 52 0f b7 56 fa 52 83 c7 20 8b dd e8 {>character}";
static const char Next[] = "83 c6 20 83 6c 24 10 01 0f 85";
static const char Node[] = "8b 43 0c 03 43 04 8b 4c 24 14 83 3d ?? ?? ?? ?? 00 8b 54 24 18 89 48 0c 8b 4c 24 1c 89 48 14 89 78 04 89 78 08 89 50 10";
// a character of the script typed into a window; another call of the same routine prints the options of a choice
static const char Typed[] = "6a 00 6a ff 53 75 ?? 8b 54 24 38 52 55 57 e8 {>type}";
static const char Type[] = "83 ec 0c 80 3d {away} 00 74 ?? c6 05 {away} 00 e8 ?? ?? ?? ?? 8b 4c 24 10 83 f9 3f 0f 87 ?? ?? ?? ?? 56 57 8b f9 8b f1 69 ff {windowBytes} 8b c1 69 f6 ?? ?? ?? ?? 69 c0 ?? ?? ?? ?? 81 c7 {windows}";
static const char Visible[] = "83 3d {hidden} 00 75 ?? 83 3d {covered} 00 75 ?? 80 3d {away} 00 75 ?? 83 ba ?? ?? ?? ?? 00 74 ?? 83 b9 {open} 00 74 ?? 80 b9 {opacity} 00 74";
// where the name goes (+48h of a window's settings): 0 = typed in front of the line
static const char NameMode[] = "8b 46 48 33 d2 3b c2 0f 85 ?? ?? ?? ?? 8b 85 ?? ?? ?? ?? 38 10 75";

enum : unsigned { UpdateBytes = 0x1000, LayoutBytes = 0x240, TypedReturn = 0x13, MaxWindows = 64 };
struct Result { bool ok = false; std::string why; Fields f; };
inline Result FindAll(const Image &m) {
  Result r; auto no = [&](const char *why) { r.why = why; return r; };
  unsigned where = 0;
  auto once = [&](const char *p) { return Find(m, p, &r.f, &where); };
  auto keep = [&](const Fields &own) { for (const Field &x : own.all) if (!r.f.set(x.name, x.value)) return false; return true; };
  auto at = [&](const char *field, const char *p) { const unsigned a = r.f.get(field); Fields own; return m.code(a) && At(m.at(a), m.at(m.text) + m.textSize, p, &own, a) && keep(own); };
  auto in = [&](const char *field, unsigned bytes, const char *p) { const unsigned h = r.f.get(field); for (unsigned i = 0; h && i < bytes; i++) { Fields own; if (m.code(h + i) && At(m.at(h + i), m.at(m.text) + m.textSize, p, &own, h + i)) return keep(own); } return false; };
  if (!once(Loop) || !at("update", Update) || !in("update", UpdateBytes, PlaceText) || !in("update", UpdateBytes, PlaceName) || !at("place", Place)) return no("another window");
  if (!once(Changed) || !at("same", Same) || !once(Paint) || !at("blit", Blit) || !once(Screen)) return no("another way to the screen");
  if (!once(Live) || !once(PageText) || where < r.f.get("page") || where - r.f.get("page") > 0x100 || !at("layout", Layout)) return no("another page");
  for (const char *p : {Colour, Palette, Kind, Character, Next}) if (!in("layout", LayoutBytes, p)) return no("another record");
  if (!once(Node) || !once(Visible) || !once(NameMode)) return no("another node");
  if (!once(Typed) || !r.f.set("typed", where + TypedReturn) || !at("type", Type)) return no("another typewriter");
  r.ok = true; return r;
}
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro's message draw call (MajiroMessageSig.h) on the real bytes of one program: the opcode dispatch, its table, the
// 0x840 / 0x841 cases and the bytes before the call inside proc; everything else zero. Same checks as
// validation/engine-majiro-message.test.cjs.
#include "../MajiroMessageSig.h"
#include "majiromessage-snippet.h"
#include <cstdio>
#include <initializer_list>
#include <string>
#include <vector>
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); } }
static std::vector<unsigned char> Image() {
 std::vector<unsigned char> image(MajiroMessageSize, 0);
 for (const auto &b : MajiroMessageBlocks) for (size_t i = 0; b.hex[i]; i += 2) { unsigned n; sscanf(b.hex + i, "%2x", &n); image[b.rva + i / 2] = (unsigned char)n; }
 return image;
}
static bool Build(const std::vector<unsigned char> &image, MajiroMessageSig::Map *map, unsigned draw = MajiroMessageDraw) { return MajiroMessageSig::Build(image.data(), image.size(), MajiroMessageBase, MajiroMessageLo, MajiroMessageHi, draw, map); }
static void Put(std::vector<unsigned char> &image, unsigned at, unsigned v) { memcpy(image.data() + at, &v, 4); }
static unsigned Get(const std::vector<unsigned char> &image, unsigned at) { unsigned v; memcpy(&v, image.data() + at, 4); return v; }
static std::string Blanked(const char *piece, bool *ok) { char out[32]; *ok = MajiroMessageSig::Blank(piece, out, sizeof out); return *ok ? out : ""; }
int main() {
 auto image = Image();
 MajiroMessageSig::Map map;
 Check(Build(image, &map) && map.ok, "the opcode table, proc and its message draw call are found");
 Check(map.table == MajiroMessageTable && map.proc == MajiroMessageProc && map.text == MajiroMessageText, "0x841 is proc, 0x840 is the text opcode");
 Check(map.site == MajiroMessageSite && map.ret == MajiroMessageSite + 5, "the call after the bracket check");
 Check(map.slot == MajiroMessageSlot, "the message slot proc and the text opcode both read");
 for (unsigned other : MajiroMessageOthers) Check(other != map.site && (other < map.proc || other >= map.proc + MajiroMessageSig::Reach), "text the scripts draw themselves reaches the string draw from outside proc");
 unsigned procEntry = MajiroMessageTable + (0x841 - 0x836) * 4, textEntry = MajiroMessageTable + (0x840 - 0x836) * 4;
 { auto bad = image; Put(bad, procEntry, Get(image, textEntry)); MajiroMessageSig::Map m; Check(!Build(bad, &m) && !m.ok, "0x841 without its `push 2; call`: off"); }
 { auto bad = image; Put(bad, procEntry, 0); MajiroMessageSig::Map m; Check(!Build(bad, &m), "0x841 outside the code: off"); }
 { auto bad = image; for (unsigned p = MajiroMessageSite - 0x80; p < MajiroMessageSite; p++) if (bad[p] == 0x68 && bad[p + 1] == 0x75 && bad[p + 2] == 0x81) bad[p + 1] = 0x76; MajiroMessageSig::Map m; Check(!Build(bad, &m), "a draw call without the opening-bracket check before it: off"); }
 { MajiroMessageSig::Map m; Check(!Build(image, &m, MajiroMessageDraw + 0x10), "another function as the string draw: off"); }
 { auto bad = image; for (unsigned p = MajiroMessageLo; p + 6 < MajiroMessageHi; p++) if (bad[p] == 0x8d && Get(bad, p + 2) == 0xfffff7ca) bad[p + 2] = 0xcb; MajiroMessageSig::Map m; Check(!Build(bad, &m), "no dispatch from 0x836: off"); }
 { // a second call of the string draw after another bracket check inside proc: ambiguous, off
  auto twice = image; unsigned at = MajiroMessageSite + 0x100; const unsigned char bracket[] = {0x68, 0x75, 0x81, 0, 0};
  memcpy(twice.data() + at - 0x20, bracket, sizeof bracket); twice[at] = 0xe8; Put(twice, at + 1, MajiroMessageDraw - (at + 5));
  MajiroMessageSig::Map m; Check(!Build(twice, &m), "two candidate calls: off");
 }
 { MajiroMessageSig::Map m; Check(!MajiroMessageSig::Build(image.data(), MajiroMessageTable + 8, MajiroMessageBase, MajiroMessageLo, MajiroMessageTable + 8, MajiroMessageDraw, &m), "a table outside the image: off"); }
 bool ok;
 Check(Blanked("\x82\xdc", &ok) == "\x81\x40" && ok, "a wide character becomes a wide blank");
 Check(Blanked("\x81\x75", &ok) == "\x81\x40" && ok, "the bracket too");
 Check(Blanked("A", &ok) == " " && ok, "a half-width character becomes a half-width blank");
 Check(Blanked("\x82\xdc\x82\xb3" "a", &ok) == "\x81\x40\x81\x40 " && ok, "a longer piece keeps its length");
 Blanked("\x81\x40", &ok); Check(!ok, "a piece that is already blank is left alone");
 Blanked(" ", &ok); Check(!ok, "a space is left alone");
 Blanked("", &ok); Check(!ok, "an empty piece is left alone");
 Blanked("\x82", &ok); Check(!ok, "a piece cut inside a character is left alone");
 char small[2]; Check(!MajiroMessageSig::Blank("\x82\xdc", small, sizeof small), "a piece longer than the room is left alone");
 { // a later build: mask 0x900, string draw 0x300 its one caller, proc 0x500 with the slot, the clear event and the bracket
  std::vector<unsigned char> code(0x1000, 0xcc);
  auto put = [&](unsigned at, std::initializer_list<int> b) { for (int v : b) code[at++] = (unsigned char)v; };
  auto call = [&](unsigned at, unsigned to) { code[at] = 0xe8; Put(code, at + 1, to - at - 5); };
  for (unsigned f : {0x300u, 0x500u, 0x700u}) put(f, {0x55, 0x8b, 0xec});
  call(0x340, 0x900); put(0x506, {0x8b, 0x0d, 0x20, 0x0f, 0x40, 0, 0x85, 0xc9}); put(0x540, {0x68, 0x0b, 0x8a, 0xb3, 0x93}); call(0x545, 0xa00);
  put(0x560, {0x68, 0x75, 0x81, 0, 0}); call(0x580, 0x300); call(0x720, 0x300);
  auto later = [&](const std::vector<unsigned char> &c, MajiroMessageSig::Later *l) { return MajiroMessageSig::BuildLater(c.data(), c.size(), 0x400000, 0x100, 0xf00, 0x900, l); };
  MajiroMessageSig::Later l;
  Check(later(code, &l) && l.draw == 0x300 && l.proc == 0x500 && l.ret == 0x585 && l.slot == 0xf20 && l.events == 0xa00, "a later build: the string draw, proc, its slot and the event sender");
  { auto bad = code; bad[0x561] = 0x76; Check(!later(bad, &l), "a later build without the bracket check: off"); }
  { auto bad = code; bad[0x541] = 0x0c; Check(!later(bad, &l), "a later build without the clear event: off"); }
  { auto bad = code; bad[0x760] = 0xe8; Put(bad, 0x761, 0x900 - 0x765); Check(!later(bad, &l), "two callers of the mask: off"); }
 }
 printf("Majiro message: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}

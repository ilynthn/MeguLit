// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro's message draw call (MajiroMessageSig.h) on the real bytes of one program: the opcode dispatch, its table, the
// 0x840 / 0x841 cases and the bytes before the call inside proc; everything else zero. Same checks as
// validation/engine-majiro-message.test.cjs.
#include "../MajiroMessageSig.h"
#include "majiromessage-snippet.h"
#include <cstdio>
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
 printf("Majiro message: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}

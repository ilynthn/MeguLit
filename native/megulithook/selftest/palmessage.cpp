// SPDX-License-Identifier: GPL-3.0-or-later
// Softpal's name and line calls of the host text routine (PalMessageSig.h) on the real bytes of one program: the
// interpreter's category lookup, the message function (2, 2) and the two functions it calls; everything else zero.
// Same checks as validation/engine-softpal-message.test.cjs.
#include "../PalMessageSig.h"
#include "palmessage-snippet.h"
namespace Later { // the later generation: the text in edx, the lookup ends in a jump, an operand that ends in 0xcc before a 16-byte boundary
#include "palmessage-later-snippet.h"
}
#include <cstdio>
#include <string>
#include <vector>
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); } }
static std::vector<unsigned char> Image() {
 std::vector<unsigned char> image(PalMessageSize, 0);
 for (const auto &b : PalMessageBlocks) for (size_t i = 0; b.hex[i]; i += 2) { unsigned n; sscanf(b.hex + i, "%2x", &n); image[b.rva + i / 2] = (unsigned char)n; }
 return image;
}
static bool Build(const std::vector<unsigned char> &image, PalMessageSig::Map *map, unsigned text = PalMessageText) { return PalMessageSig::Build(image.data(), image.size(), PalMessageBase, PalMessageLo, PalMessageHi, text, map); }
static void Put(std::vector<unsigned char> &image, unsigned at, unsigned v) { memcpy(image.data() + at, &v, 4); }
static std::string Blanked(const char *text, bool *ok) { char out[64]; *ok = PalMessageSig::Blank(text, out, sizeof out); return *ok ? out : ""; }
int main() {
 auto image = Image();
 PalMessageSig::Map map;
 Check(Build(image, &map) && map.ok, "the directory, the message function and its name and line calls are found");
 Check(map.dir == PalMessageDir && map.table == PalMessageTable && map.handler == PalMessageHandler, "category 2, index 2");
 Check(map.nameFn == PalMessageNameFn && map.lineFn == PalMessageLineFn, "the name's function is called first, the line's second");
 Check(map.name == PalMessageName && map.line == PalMessageLine, "one call of the text routine in each");
 { // the roles follow the order of the handler's calls: the two calls exchanged
  auto swapped = image; unsigned a = 0, b = 0;
  for (unsigned p = PalMessageHandler; p + 5 <= PalMessageHandler + 0x220; p++) if (swapped[p] == 0xe8) { unsigned t; memcpy(&t, swapped.data() + p + 1, 4); t += p + 5; if (t == PalMessageNameFn && !a) a = p; if (t == PalMessageLineFn && !b) b = p; }
  Check(a && b && a < b, "the handler calls the name's function before the line's");
  Put(swapped, a + 1, PalMessageLineFn - (a + 5)); Put(swapped, b + 1, PalMessageNameFn - (b + 5));
  PalMessageSig::Map m; Check(Build(swapped, &m) && m.name == PalMessageLine && m.line == PalMessageName, "exchanged calls: exchanged roles");
 }
 { auto bad = image; Put(bad, PalMessageTable + 2 * 4, PalMessageBase + PalMessageNameFn); PalMessageSig::Map m; Check(!Build(bad, &m), "a message function that calls one text function only: off"); }
 { auto bad = image; Put(bad, PalMessageDir + 2 * 4, 0); PalMessageSig::Map m; Check(!Build(bad, &m), "no table for category 2: off"); }
 { auto bad = image; Put(bad, PalMessageTable + 2 * 4, PalMessageBase + PalMessageHandler + 3); PalMessageSig::Map m; Check(!Build(bad, &m), "an entry that is no function start: off"); }
 { PalMessageSig::Map m; Check(!Build(image, &m, PalMessageText + 0x10), "another function as the text routine: off"); }
 { auto bad = image; for (unsigned p = PalMessageLo; p + 8 < PalMessageHi; p++) if (bad[p] == 0x8b && bad[p + 1] == 0x04 && bad[p + 3] == 0xff && bad[p + 4] == 0xd0) bad[p + 4] = 0xd1; PalMessageSig::Map m; Check(!Build(bad, &m), "no category lookup: off"); }
 {
  std::vector<unsigned char> later(Later::PalMessageSize, 0);
  for (const auto &b : Later::PalMessageBlocks) for (size_t i = 0; b.hex[i]; i += 2) { unsigned n; sscanf(b.hex + i, "%2x", &n); later[b.rva + i / 2] = (unsigned char)n; }
  auto build = [&](PalMessageSig::Map *m) { return PalMessageSig::Build(later.data(), later.size(), Later::PalMessageBase, Later::PalMessageLo, Later::PalMessageHi, Later::PalMessageText, m); };
  PalMessageSig::Map m; Check(build(&m) && m.nameFn == Later::PalMessageNameFn && m.lineFn == Later::PalMessageLineFn && m.name == Later::PalMessageName && m.line == Later::PalMessageLine, "the later generation: its name and line calls are found");
  for (unsigned p = Later::PalMessageLo; p + 8 < Later::PalMessageHi; p++) if (later[p] == 0x5d && later[p + 1] == 0xff && later[p + 2] == 0xe0) later[p + 2] = 0xe1;
  Check(!build(&m), "the later generation without its category lookup: off");
 }
 bool ok;
 Check(Blanked("\x97\x4a\x8f\x8f", &ok) == "\x81\x40\x81\x40" && ok, "a name becomes as many wide blanks");
 Check(Blanked("A\x97\x4a", &ok) == " \x81\x40" && ok, "a half-width character becomes a half-width blank");
 Blanked("<c1>\x97\x4a</c>", &ok); Check(!ok, "a name with markup is left alone");
 Blanked("\x97\x4a%N", &ok); Check(!ok, "a name with a code is left alone");
 Blanked("\x81\x40", &ok); Check(!ok, "a name that is already blank is left alone");
 Blanked("", &ok); Check(!ok, "an empty name is left alone");
 Blanked("\x97", &ok); Check(!ok, "a name cut inside a character is left alone");
 char small[4]; Check(!PalMessageSig::Blank("\x97\x4a\x8f\x8f", small, sizeof small), "a name longer than the room is left alone");
 printf("Softpal message: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}

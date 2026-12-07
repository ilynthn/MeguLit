// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS command roles (CmvsMessageSig.h) on the real bytes of one cmvs32.exe: the command table, the handlers of the text
// commands and their wrappers, everything else zero. Same checks as validation/engine-cmvs-message.test.cjs.
#include "../CmvsMessageSig.h"
#include "cmvsmessage-snippet.h"
#include <cstdio>
#include <string>
#include <vector>
static int Failures = 0, Checks = 0;
static void Check(bool ok, const char *why) { Checks++; if (!ok) { Failures++; printf("FAIL %s\n", why); } }
static std::vector<unsigned char> Image() {
 std::vector<unsigned char> image(CmvsMessageSize, 0);
 for (const auto &b : CmvsMessageBlocks) for (size_t i = 0; b.hex[i]; i += 2) { unsigned n; sscanf(b.hex + i, "%2x", &n); image[b.rva + i / 2] = (unsigned char)n; }
 return image;
}
static bool Build(const std::vector<unsigned char> &image, CmvsMessageSig::Map *map) { return CmvsMessageSig::Build(image.data(), image.size(), CmvsMessageBase, CmvsMessageLo, CmvsMessageHi, CmvsMessageTyped, CmvsMessageImmediate, map); }
static void Put(std::vector<unsigned char> &image, unsigned at, unsigned v) { memcpy(image.data() + at, &v, 4); }
static unsigned Get(const std::vector<unsigned char> &image, unsigned at) { unsigned v; memcpy(&v, image.data() + at, 4); return v; }
static std::string Blanked(const char *text, bool *ok) { char out[128]; *ok = CmvsMessageSig::Blank(text, out, sizeof out); return *ok ? out : ""; }
int main() {
 auto image = Image();
 static CmvsMessageSig::Map map;
 Check(Build(image, &map) && map.ok, "the command table, a body call and a name call are found");
 Check(map.table == CmvsMessageTable && map.count == CmvsMessageCount, "the one dispatcher's table and size");
 const size_t wanted = sizeof CmvsMessageSites / sizeof *CmvsMessageSites;
 Check((size_t)map.sites == wanted, "every call of the two text functions is listed");
 for (const auto &s : CmvsMessageSites) {
  auto found = CmvsMessageSig::Find(map, s.ret);
  Check(found && found->draw == s.draw && found->role == s.role && found->index == s.index, "a call's draw kind, role and index register");
 }
 Check(!CmvsMessageSig::Find(map, CmvsMessageSites[0].ret + 1), "an address that is no call's return has no role");
 unsigned body = CmvsMessageTable + (0x2152 - 0x2000) * 4, name = CmvsMessageTable + (0x2154 - 0x2000) * 4, wait = CmvsMessageTable + (0x2153 - 0x2000) * 4, atOnce = CmvsMessageTable + (0x210b - 0x2000) * 4;
 { // the roles follow the command numbers, not the addresses: the table entries of two commands exchanged
  auto swapped = image; Put(swapped, body, Get(image, name)); Put(swapped, name, Get(image, body));
  static CmvsMessageSig::Map m; Build(swapped, &m);
  bool bodyNowAtOnce = false, nameNowTyped = false;
  for (int i = 0; i < m.sites; i++) { bodyNowAtOnce |= m.site[i].role == CmvsMessageSig::Body && m.site[i].draw == 1; nameNowTyped |= m.site[i].role == CmvsMessageSig::Name && m.site[i].draw == 0; }
  Check(!m.ok && bodyNowAtOnce, "0x2152 and 0x2154 exchanged: the body is the row drawn at once, and that is no known build");
  Check(!nameNowTyped, "a wrapper that also serves another message command is never a name row");
 }
 { auto bad = image; Put(bad, body, Get(image, wait)); static CmvsMessageSig::Map m; Check(!Build(bad, &m) && !m.ok, "no body command reaches a text function: off"); }
 { auto bad = image; Put(bad, name, Get(image, wait)); static CmvsMessageSig::Map m; Check(!Build(bad, &m) && !m.ok, "no name command reaches a text function: off"); }
 { // a name wrapper that a second command reaches is not a name row
  auto shared = image; Put(shared, wait, Get(image, name)); static CmvsMessageSig::Map m; Build(shared, &m);
  bool anyName = false; for (int i = 0; i < m.sites; i++) anyName |= m.site[i].role == CmvsMessageSig::Name;
  Check(!m.ok && !anyName, "0x2154's handler shared with another command: no name role");
 }
 { // a text object row keeps its role without the message commands' help; its index register is read from the handler
  auto other = image; Put(other, atOnce, Get(image, wait)); static CmvsMessageSig::Map m; Build(other, &m);
  int objects = 0; for (int i = 0; i < m.sites; i++) objects += m.site[i].role == CmvsMessageSig::Object;
  Check(m.ok && objects == 1, "0x210b removed: one text object call left, the message roles unchanged");
 }
 { // the dispatcher must be the only one of its shape
  auto none = image; for (unsigned p = CmvsMessageLo; p + 4 < CmvsMessageHi; p++) if (none[p] == 0x0f && none[p + 1] == 0xb7 && none[p + 2] == 0x45 && none[p + 3] == 0x08) none[p + 3] = 0x0c;
  static CmvsMessageSig::Map m; Check(!Build(none, &m), "no dispatcher: off");
  static CmvsMessageSig::Map t; Check(!CmvsMessageSig::Build(image.data(), CmvsMessageTable + 64, CmvsMessageBase, CmvsMessageLo, CmvsMessageTable + 64 < CmvsMessageHi ? CmvsMessageTable + 64 : CmvsMessageHi, CmvsMessageTyped, CmvsMessageImmediate, &t), "a table outside the image: off");
 }
 // what the engine is handed for a row MeguLit takes over (CP932)
 bool ok;
 Check(Blanked("\\wc\x8d\xe7\\ws", &ok) == "\\wc\x81\x40\\ws" && ok, "a name row keeps its codes, the name becomes one wide blank");
 Check(Blanked("\x89\xe4\x96\x9d\x82\xb7\x82\xe9", &ok) == "\x81\x40\x81\x40\x81\x40\x81\x40" && ok, "a choice label: as many wide blanks as characters");
 Check(Blanked("{\x8a\xbf/\x82\xa9\x82\xf1}AB", &ok) == "{\x81\x40/\x81\x40\x81\x40}  " && ok, "ruby keeps its braces, half-width characters become half-width blanks");
 Check(Blanked("a/b\\n", &ok) == "   \\n" && ok, "a slash outside braces is a character; \\n stays");
 Blanked("\x81\x40 \\n", &ok); Check(!ok, "a row that is already blank is left alone");
 Blanked("", &ok); Check(!ok, "an empty row is left alone");
 Blanked("\x82\xa0\x82", &ok); Check(!ok, "a row cut inside a character is left alone");
 char small[4]; Check(!CmvsMessageSig::Blank("\x82\xa0\x82\xa2", small, sizeof small), "a row longer than the room is left alone");
 printf("CMVS message roles: %d checks, %d failures\n", Checks, Failures);
 return Failures;
}

/* engine-draw CatSystem2 signature (CS2DrawSig.h) on bytes of the known builds (ISLAND and アマカノ2+; selftest/cs2draw-snippets.h,
   taken from the owner's exes): one hit at the hook point with the record offsets and stack slots tools/engine-sigs/cs2-draw.cjs
   finds on the same bytes; the y half through another register, a jump onto the boundary inside the hooked bytes and a missing
   glyph call match nothing; a byte pair that only reads as a jump into the middle of a hooked instruction hides no composer;
   which composers a build is read through; a run's code units as Shift-JIS or UTF-16. Exit code = failures. */
#include "../CS2DrawSig.h"
#include "cs2draw-snippets.h"
#include <cstdio>
#include <cstring>
#include <vector>
#include <string>
static int Failures = 0;
static void Check(bool ok, const std::string &what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); if (!ok) Failures++; }
static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> v; for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned b; sscanf(hex + i, "%2x", &b); v.push_back((unsigned char)b); }
  return v;
}
static int Run(const std::vector<unsigned char> &b, CS2DrawSig::Hit *h) {
  std::vector<unsigned char> p(b); p.resize(p.size() + 48, 0xcc); // the matcher reads up to 40 bytes past a position
  return CS2DrawSig::Find(p.data(), b.size() + 40, h, 4);
}
static CS2DrawSig::Hit HitOf(const char *name) {
  for (const auto &s : CS2Snippets) if (!strcmp(s.name, name)) { CS2DrawSig::Hit h[4]; Run(Bytes(s.hex), h); return h[0]; }
  return CS2DrawSig::Hit();
}
int main() {
  using namespace CS2DrawSig;
  for (const auto &s : CS2Snippets) {
    auto b = Bytes(s.hex); Hit h[4]; std::string n(s.name);
    int count = Run(b, h);
    Check(count == 1, n + ": one composer");
    if (count != 1) continue;
    Check(h[0].hook == 0x100 && h[0].shape == s.shape, n + ": at the hook point, shape");
    Check(h[0].rec == s.rec && h[0].x == s.x && h[0].y == s.x + 4 && h[0].chr == s.chr && h[0].size == s.size && h[0].colour == s.colour, n + ": record offsets");
    Check(h[0].bx == s.bx && h[0].ox == s.ox, n + ": stack slots");
    size_t y = s.shape == 0 ? 0x100 + 18 : 0x100 + 11;
    auto c = b; c[y + 1] ^= 1; Check(Run(c, h) == 0, n + ": y through another register, no match");
    auto d = b; d[0x100 - 0x20] = 0xeb; d[0x100 - 0x1f] = 0x21; Check(Run(d, h) == 0, n + ": a jump onto the boundary between the two hooked instructions, no match");
    auto e = b; for (size_t i = 0; i < 0x100; i++) if (e[i] == 0xff && e[i + 2] == 0x04 && (e[i + 1] & 0xf8) == 0x50) e[i] = 0x90;
    Check(Run(e, h) == 0, n + ": no glyph call, no match");
    /* only the boundary is a place a branch can land: a jump shape pointing anywhere else in the hooked bytes is no instruction */
    bool inside = true;
    for (int into = 1; into <= 6; into++) { auto j = b; j[0x100 - 0x20] = 0xeb; j[0x100 - 0x1f] = (unsigned char)(0x1e + into); if (Run(j, h) != (into == 3 ? 0 : 1)) inside = false; }
    Check(inside, n + ": jump shapes into the middle of a hooked instruction do not hide the composer");
  }
  /* 2026-12-08 アマカノ2+: the byte pair 70 8b, 0x79 after each message-window composer, read as jo, points 6 bytes into the hook */
  for (const char *name : {"amakano2plus-origin-a", "amakano2plus-origin-b"}) {
    for (const auto &s : CS2Snippets) if (!strcmp(s.name, name)) {
      auto b = Bytes(s.hex);
      Check(b[0x100 + 0x79] == 0x70 && b[0x100 + 0x7a] == 0x8b && 0x100 + 0x79 + 2 + (signed char)b[0x100 + 0x7a] == 0x100 + 6, std::string(name) + ": the fixture holds the byte pair that reads as a jump 6 bytes into the hook");
    }
  }

  /* which composers a build is read through */
  Hit islandDirect = HitOf("island-direct"), islandOrigin = HitOf("island-origin");
  Hit amakano[3] = {HitOf("amakano2plus-direct"), HitOf("amakano2plus-origin-a"), HitOf("amakano2plus-origin-b")};
  int slot[Slots], origin, direct; bool same;
  Hit island[2] = {islandDirect, islandOrigin};
  Check(Assign(island, 2, 2, slot, origin, direct, same) && slot[0] == 1 && slot[1] == -1 && slot[DirectSlot] == 0 && origin == 1 && direct == 1, "ISLAND: one origin composer and the direct one");
  Check(Assign(amakano, 3, 3, slot, origin, direct, same) && slot[0] == 1 && slot[1] == 2 && slot[2] == -1 && slot[DirectSlot] == 0 && origin == 2, "amakano2plus: both message-window composers are read");
  Check(Assign(&islandOrigin, 1, 1, slot, origin, direct, same) && slot[0] == 0 && slot[DirectSlot] == -1, "no direct composer is fine");
  Check(!Assign(&islandDirect, 1, 1, slot, origin, direct, same) && slot[DirectSlot] == -1, "no message-window composer: nothing is hooked");
  Check(!Assign(island, 0, 0, slot, origin, direct, same), "no composer at all");
  Hit five[5] = {islandOrigin, islandOrigin, islandOrigin, islandOrigin, islandOrigin};
  Check(Assign(five, 4, 4, slot, origin, direct, same) && slot[3] == 3, "four origin composers fill the four gates");
  Check(!Assign(five, 5, 5, slot, origin, direct, same) && slot[0] == -1, "more origin composers than gates: nothing is hooked");
  Check(!Assign(five, 4, 9, slot, origin, direct, same), "more composers found than could be kept: nothing is hooked");
  Hit directs[4] = {islandDirect, islandDirect, islandOrigin, islandDirect};
  Check(Assign(directs, 3, 3, slot, origin, direct, same) && direct == 2 && slot[0] == 2 && slot[DirectSlot] == 0 && slot[DirectSlot + 1] == 1, "two direct composers, one per encoding (2017): both are read");
  Check(!Assign(directs, 4, 4, slot, origin, direct, same) && slot[DirectSlot] == -1, "three: nothing is hooked");
  Hit other[2] = {islandOrigin, islandOrigin}; other[1].chr = 6;
  Check(!Assign(other, 2, 2, slot, origin, direct, same) && !same && slot[0] == -1, "composers that read different record layouts: nothing is hooked");

  /* a run's code units */
  const unsigned short sjis[] = {0x82b1, 0x82f1, 0x82c9, 0x82bf, 0x82cd, 0x8142}, utf16[] = {0x3053, 0x3093, 0x306b, 0x3061, 0x306f, 0x3002};
  const unsigned short ascii[] = {0x41, 0x42}, gen[] = {0x8a00}, you[] = {0x8449}, del[] = {0x837f};
  Check(!WideRun(sjis, 6, false), "Shift-JIS kana stay Shift-JIS");
  Check(WideRun(utf16, 6, false), "UTF-16 kana are no Shift-JIS characters: the run is UTF-16 whatever its class");
  Check(!WideRun(ascii, 2, false) && WideRun(ascii, 2, true), "units that could be either follow the owner's class");
  Check(WideRun(gen, 1, false) && WideRun(del, 1, false), "a trail byte of 0 or 0x7f is no Shift-JIS character");
  Check(!WideRun(you, 1, false) && WideRun(you, 1, true), "a unit that is valid both ways: the class decides");
  printf("cs2 draw signature: %d failure(s)\n", Failures);
  return Failures;
}

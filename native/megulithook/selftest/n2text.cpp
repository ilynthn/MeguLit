// SPDX-License-Identifier: GPL-3.0-or-later
// N2TextSig.h on the fixture windows (装甲悪鬼村正 1.0): the typewriter's routines are found once, every offset the observer
// reads comes out of the matched instructions, and a build with another shape is refused with its reason.
#include "../N2TextSig.h"
#include "n2text-snippets.h"
#include <cstdio>
#include <cstring>
#include <vector>
using namespace N2TextSig;
static int Failures;
static void Check(bool ok, const char *why) { printf("%s %s\n", ok ? "PASS" : "FAIL", why); if (!ok) Failures++; }
static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> b;
  for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned x; sscanf(hex + i, "%2x", &x); b.push_back((unsigned char)x); }
  return b;
}
struct Image { std::vector<std::vector<unsigned char>> data; std::vector<Seg> segs; };
// the build's windows as segments; the caller's pieces in one window of nops
static Image Load(const N2TextBuild &build, bool withCaller = true) {
  Image m;
  for (const auto &w : build.windows) m.data.push_back(Bytes(w.hex));
  unsigned lo = 0xffffffff, hi = 0;
  for (const auto &w : build.caller) { unsigned n = (unsigned)strlen(w.hex) / 2; if (w.va < lo) lo = w.va; if (w.va + n > hi) hi = w.va + n; }
  std::vector<unsigned char> caller(hi - lo, 0x90);
  for (const auto &w : build.caller) { auto b = Bytes(w.hex); memcpy(caller.data() + (w.va - lo), b.data(), b.size()); }
  if (withCaller) m.data.push_back(caller);
  for (size_t i = 0; i < m.data.size(); i++) m.segs.push_back({i < 10 ? build.windows[i].va : lo, m.data[i].data(), m.data[i].size()});
  return m;
}
static int Index(const N2TextBuild &build, unsigned rva) { for (int i = 0; i < 10; i++) if (build.windows[i].va == build.base + rva) return i; return -1; }
static int Holding(const N2TextBuild &build, unsigned rva) { for (int i = 0; i < 10; i++) if (build.windows[i].va <= build.base + rva && build.base + rva < build.windows[i].va + strlen(build.windows[i].hex) / 2) return i; return -1; }
int main() {
  for (const auto &build : N2TextBuilds) {
    Image m = Load(build);
    Result r = Find(m.segs.data(), (int)m.segs.size());
    printf("[%s] %s\n", build.name, r.ok ? "found" : r.why);
    Check(r.ok && r.reveal - build.base == build.reveal && r.draw - build.base == build.draw, "typewriter and sprite routines");
    Check(r.ok && r.dirty - build.base == build.dirty && r.clear - build.base == build.clear && r.destroy - build.base == build.destroy, "dirty, page clear and destructor");
    Check(r.ok && r.block - build.base == build.block && r.objBlit == 0x126c, "text block draw routine and the object's blit routine");
    Check(r.ok && r.erased == 0x5d4068 && r.objWindow == 0x994 && r.objShown == 0x988, "the erased text window and whether an object is shown");
    Check(r.ok && r.objLayout == 0x1204 && r.objSprite == 0x1200 && r.cur == 0x2c && r.vertical == 0x24, "object and layout fields");
    Check(r.ok && r.stride == 0x54 && r.chars == 0x412c && r.capacity == 0x800 && r.rubyChars == 0x2e12c, "character records and their capacity");
    Check(r.ok && r.rubyStart == 0x5c12c && r.rubyBase == 0x5e12c && r.rubyCount == 0x6012c && r.pageBreak == 0x6412c && r.wait == 0x60, "ruby, page break and click wait tables");
    Check(r.ok && r.image == 0x72134 && r.recSprite == 0x50 && r.spriteX == 0xc && r.spriteY == 0x10 && r.spriteImage == 0x28, "block image and glyph sprite");
    Check(r.ok && r.alpha == 0x18 && r.xform == 0x24 && r.cornerX == 0x80 && r.cornerY == 0x88, "sprite alpha and quad");
    Check(r.ok && r.screenW == 1024 && r.screenH == 576, "the screen the engine composes for");
    Check(r.ok && r.imageW == 8 && r.imageH == 0xc && r.imageBits == 0x28, "image size and pixels");
    Check(r.ok && r.step - build.base == build.step && r.log == 0xc, "the typewriter's turn and the backlog flag");
    // another shape
    { Image x = Load(build); int i = Index(build, build.reveal); x.data[i][0] = 0x56; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no typewriter routine"), "a typewriter with another head is refused"); }
    { Image x = Load(build); x.data.push_back(x.data[Index(build, build.reveal)]); x.segs.push_back({0x700000, x.data.back().data(), x.data.back().size()});
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "several typewriter routines"), "two typewriters are refused"); }
    { Image x = Load(build); int i = Index(build, build.dirty); x.data[i][5] = 0x90; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "dirty routine has another shape"), "another dirty routine is refused"); }
    { Image x = Load(build); int i = Index(build, build.dirty) + 1; x.data[i][14] ^= 1; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "dirty routine cuts to two screens"), "two screen widths in the dirty routine are refused"); }
    { Image x = Load(build); int i = Index(build, build.dirty) + 1; x.data[i][37] = 0x90; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no screen size in the dirty routine"), "a dirty routine without the screen cut is refused"); }
    { Image x = Load(build); int i = Index(build, build.draw); x.data[i][7] = 0x90; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no sprite routine"), "another sprite routine is refused"); }
    { Image x = Load(build); int i = Holding(build, build.block); x.data[i][build.base + build.block - build.windows[i].va + 11] = 0xf1; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "text block routine has another shape"), "another text block routine is refused"); }
    { Image x = Load(build); int i = Holding(build, build.block); x.data[i][1] = 0xc7; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no text block call in the object draw routine"), "an object draw routine without the text block call is refused"); }
    { Image x = Load(build); int i = Holding(build, build.block) - 1; x.data[i][77] ^= 0x10; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "object draw routine reads another object"), "an object draw routine of another object is refused"); }
    { Image x = Load(build); int i = Holding(build, build.block) - 1; x.data[i][11] = 0x0c; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "object draw routine has another head"), "an object draw routine that asks something else first is refused"); }
    { Image x = Load(build); int i = Index(build, build.clear); x.data[i][2] ^= 0x10; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "page clear routine wipes another image"), "a clear of another image is refused"); }
    { Image x = Load(build); int i = Index(build, build.destroy); x.data[i][37] ^= 0x10; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "layout destructor frees other records"), "a destructor of other records is refused"); }
    { Image x = Load(build); int i = Index(build, build.step); x.data[i][5] = 0x90; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no typewriter step"), "another typewriter step is refused"); }
    { Image x = Load(build); int i = Index(build, build.step); x.data[i][10] ^= 0x10; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "typewriter step of another object"), "a step of another object is refused"); }
    { Image x = Load(build); auto &c = x.data.back(); for (size_t k = 0; k + 4 < c.size(); k++) if (c[k] == 0x90 && c[k + 1] == 0x01 && c[k + 2] == 0 && c[k + 3] == 0) c[k] = 0x91; x.segs.back().b = c.data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no backlog flag"), "a typewriter without the backlog flag is refused"); }
    { Image x = Load(build, false);
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no caller of the typewriter routine"), "no caller, no click wait table"); }
  }
  // nothing of the engine: plain code
  { std::vector<unsigned char> plain(4096, 0x90); Seg s{0x401000, plain.data(), plain.size()};
    Result q = Find(&s, 1); Check(!q.ok && !strcmp(q.why, "no typewriter routine"), "a program without the routines is left alone"); }
  printf(Failures ? "N2TEXT SELFTEST FAILED (%d)\n" : "N2TEXT SELFTEST OK\n", Failures);
  return Failures ? 1 : 0;
}

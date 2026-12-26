// SPDX-License-Identifier: GPL-3.0-or-later
// N2TextSig.h on the fixture windows (装甲悪鬼村正（装甲恶鬼村正） 1.0 and its trial 2.0, the web trial of CHAOS;HEAD): the typewriter's routines are found once, every offset the observer
// reads comes out of the matched instructions, and a build with another shape is refused with its reason.
#include "../N2TextSig.h"
#include "../N2Image.h"
#include "n2text-snippets.h"
#include <cstdio>
#include <cstring>
#include <vector>
using namespace N2TextSig;
static int Failures;
static void Check(bool ok, const char *why) { printf("%s %s\n", ok ? "PASS" : "FAIL", why); if (!ok) Failures++; }
static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> b;
  for (size_t i = 0; hex && hex[i] && hex[i + 1]; i += 2) { unsigned x; sscanf(hex + i, "%2x", &x); b.push_back((unsigned char)x); }
  return b;
}
struct Image { std::vector<std::vector<unsigned char>> data; std::vector<Seg> segs; };
// the build's windows as segments; the caller's pieces in one window of nops
static Image Load(const N2TextBuild &build, bool withCaller = true) {
  Image m;
  for (const auto &w : build.windows) m.data.push_back(Bytes(w.hex));
  unsigned lo = 0xffffffff, hi = 0;
  for (const auto &w : build.caller) if (w.hex) { unsigned n = (unsigned)strlen(w.hex) / 2; if (w.va < lo) lo = w.va; if (w.va + n > hi) hi = w.va + n; }
  std::vector<unsigned char> caller(hi - lo, 0x90);
  for (const auto &w : build.caller) if (w.hex) { auto b = Bytes(w.hex); memcpy(caller.data() + (w.va - lo), b.data(), b.size()); }
  if (withCaller) m.data.push_back(caller);
  for (size_t i = 0; i < m.data.size(); i++) m.segs.push_back({i < 11 ? build.windows[i].va : lo, m.data[i].data(), m.data[i].size()});
  return m;
}
// the wipe of the picture a frame is composed in: 1.0, its trial, the trial of 2008
static void Surface(const N2TextBuild &build, const char *hex, unsigned surface) {
  Image x = Load(build); Result q = Find(x.segs.data(), (int)x.segs.size()); Check(q.ok && !q.surface, "without the wipe the build works, and pictures over a text are not asked about");
  x.data.push_back(Bytes(hex)); x.segs.push_back({0x700000, x.data.back().data(), x.data.back().size()});
  q = Find(x.segs.data(), (int)x.segs.size()); Check(q.ok && q.surface == surface && q.surfaceW == 4 && q.surfaceH == 8 && q.surfaceBits == 0x20, "the picture a frame is composed in");
}
static int Index(const N2TextBuild &build, unsigned rva) { for (int i = 0; i < 11; i++) if (build.windows[i].va == build.base + rva) return i; return -1; }
static int Holding(const N2TextBuild &build, unsigned rva) { for (int i = 0; i < 11; i++) if (build.windows[i].hex && build.windows[i].va <= build.base + rva && build.base + rva < build.windows[i].va + strlen(build.windows[i].hex) / 2) return i; return -1; }
int main() {
  for (const auto &build : N2TextBuilds) {
    const bool trial = &build != N2TextBuilds; const unsigned d = trial ? 4 : 0; // the trial's layout has one word less before its records
    Image m = Load(build);
    Result r = Find(m.segs.data(), (int)m.segs.size());
    printf("[%s] %s\n", build.name, r.ok ? "found" : r.why);
    Check(r.ok && r.reveal - build.base == build.reveal && r.draw - build.base == build.draw, "typewriter and sprite routines");
    Check(r.ok && r.dirty - build.base == build.dirty && r.clear - build.base == build.clear && r.destroy - build.base == build.destroy, "dirty, page clear and destructor");
    Check(r.ok && r.block - build.base == build.block && r.objBlit == 0x126c, "text block draw routine and the object's blit routine");
    Check(r.ok && r.sides == 0x2088 - d, "the font's copies under the glyphs");
    Check(r.ok && r.frame && r.box == (trial ? 0x5cd9ecu : 0x5dcaf4u) && r.blitted == (trial ? 0x5cd9d8u : 0x5dcae0u), "the end of a frame and its dirty box");
    Check(r.ok && r.erased == (trial ? 0x5c4f68u : 0x5d4068u) && r.objWindow == 0x994 && r.objShown == 0x988, "the erased text window and whether an object is shown");
    Check(r.ok && r.objLayout == 0x1204 && r.objSprite == 0x1200 && r.cur == 0x2c && r.vertical == 0x24, "object and layout fields");
    Check(r.ok && r.stride == 0x54 && r.chars == 0x412c - d && r.capacity == 0x800 && r.rubyChars == 0x2e12c - d, "character records and their capacity");
    Check(r.ok && r.rubyStart == 0x5c12c - d && r.rubyBase == 0x5e12c - d && r.rubyCount == 0x6012c - d && r.pageBreak == 0x6412c - d && r.wait == 0x60 - d, "ruby, page break and click wait tables");
    Check(r.ok && r.image == 0x72134 - d && r.recSprite == 0x50 && r.spriteX == 0xc && r.spriteY == 0x10 && r.spriteImage == 0x28, "block image and glyph sprite");
    Check(r.ok && r.alpha == 0x18 && r.xform == 0x24 && r.cornerX == 0x80 && r.cornerY == 0x88, "sprite alpha and quad");
    Check(r.ok && r.screenW == 1024 && r.screenH == 576, "the screen the engine composes for");
    Check(r.ok && r.imageW == 8 && r.imageH == 0xc && r.imageBits == 0x28, "image size and pixels");
    Check(r.ok && r.step - build.base == build.step && r.log == 0xc && r.mode == (trial ? 0x5c4f40u : 0x5d4040u), "the typewriter's turn, the engine's state and the backlog flag");
    if (trial) {
      { Image x = Load(build); int i = Index(build, build.step); x.data[i][12] ^= 0x10; x.segs[i].b = x.data[i].data();
        Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "typewriter step of another object"), "the trial's step of another object is refused"); }
      { Image x = Load(build); x.data.push_back(Bytes(N2TextBuilds[0].windows[3].hex)); x.segs.push_back({0x700000, x.data.back().data(), x.data.back().size()});
        Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "several typewriter steps"), "both forms of the step in one program are refused"); }
      continue;
    }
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
    { Image x = Load(build); int i = Holding(build, build.block); x.data[i][build.base + build.block - build.windows[i].va + 32] = 0xb8; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(q.ok && !q.sides, "a text block routine that asks for the copies in another way still works, without the look"); }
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
  // the engine of 2008
  for (const auto &build : N2TextFlatBuilds) {
    Image m = Load(build); Result r = Find(m.segs.data(), (int)m.segs.size());
    printf("[%s] %s\n", build.name, r.ok ? "found" : r.why);
    Check(r.ok && r.flat && r.reveal - build.base == build.reveal && r.step - build.base == build.step && r.draw - build.base == build.draw && r.block - build.base == build.block, "2008: typewriter, its turn, sprite and object draw routines");
    Check(r.ok && r.dirty - build.base == build.dirty && !r.clear && r.destroy - build.base == build.destroy, "2008: dirty and destructor, no page clear routine");
    Check(r.ok && r.objLayout == 0x808 && r.objSprite == 0x804 && r.objBlit == 0x854 && r.objShown == 0x388 && r.objWindow == 0x394 && r.erased == 0x566bd8, "2008: object fields");
    Check(r.ok && r.cur == 0x24 && r.asked == 0x2c && r.log == 0xc && r.wait == 0x4c && r.pageBreak == 0x64118 && r.image == 0x6c120, "2008: layout fields and tables");
    Check(r.ok && r.stride == 0x54 && r.capacity == 0x800 && r.chars == 0x4118 && r.rubyChars == 0x2e118 && r.rubyStart == 0x5c118 && r.rubyBase == 0x5e118 && r.rubyCount == 0x60118, "2008: records and ruby tables");
    Check(r.ok && r.recSprite == 0x50 && r.spriteX == 0xc && r.spriteY == 0x10 && r.spriteImage == 0x24 && r.alpha == 0x14 && r.xform == 0x20 && r.cornerX == 0x80 && r.cornerY == 0x88, "2008: sprites");
    Check(r.ok && r.imageW == 8 && r.imageH == 0xc && r.imageBits == 0x28 && r.screenW == 800 && r.screenH == 600, "2008: images and the screen");
    Check(r.ok && !r.sides, "2008: the look is not read");
    Check(r.ok && r.mode == 0x566bb8, "2008: the engine's state");
    Check(r.ok && r.frame && r.box == 0x56f40c && r.blitted == 0x56f3f8, "2008: the end of a frame and its dirty box");
    auto refused = [&](unsigned rva, int at, unsigned char with, const char *why, const char *what) { Image x = Load(build); int i = Index(build, rva); x.data[i][at] = with; x.segs[i].b = x.data[i].data();
      Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, why), what); };
    refused(build.reveal, 0, 0x90, "no typewriter routine", "2008: another typewriter is refused");
    refused(build.reveal, 96, 0x08, "page clear wipes another image", "2008: a page clear of another object is refused");
    refused(build.step, 10, 0x18, "typewriter step of another object", "2008: a step of another object is refused");
    refused(build.dirty, 27, 0x24, "dirty routine reads two transforms", "2008: a dirty routine of two transforms is refused");
    refused(build.block, 22, 0x50, "object draw routine has another head", "2008: an object draw routine with two ways out is refused");
    refused(build.destroy, 37, 0x78, "layout destructor frees other records", "2008: a destructor of other records is refused");
    { Image x = Load(build, false); Result q = Find(x.segs.data(), (int)x.segs.size()); Check(!q.ok && !strcmp(q.why, "no page clear"), "2008: no page clear in the step"); }
  }
  Surface(N2TextBuilds[0], "558bec83ec08a100cc5d008b48208b500c53894dfc8955f88b45f88b5dfcc1e8080fefc00fefc9", 0x5dcc00);
  Surface(N2TextBuilds[1], "558bec83ec08a1f8da5c008b48208b500c53894dfc8955f88b45f88b5dfcc1e8080fefc00fefc9", 0x5cdaf8);
  Surface(N2TextFlatBuilds[0], "558bec83ec08a114f556008b48208b500c53894dfc8955f88b45f88b5dfcc1e8080fefc00fefc9", 0x56f514);
  // the 2008 build as a program in memory: a sound section table, then as a disc protection leaves it
  for (const auto &build : N2TextFlatBuilds) {
    const size_t size = 0x200000; auto base = (unsigned char *)VirtualAlloc(nullptr, size, MEM_RESERVE | MEM_COMMIT, PAGE_READWRITE);
    Check(base != nullptr, "a program made here"); if (!base) break;
    Image m = Load(build); for (const Seg &s : m.segs) memcpy(base + (s.va - build.base), s.b, s.n);
    auto dos = (IMAGE_DOS_HEADER *)base; dos->e_magic = IMAGE_DOS_SIGNATURE; dos->e_lfanew = 0x80;
    auto nt = (IMAGE_NT_HEADERS *)(base + 0x80); nt->Signature = IMAGE_NT_SIGNATURE; nt->FileHeader.NumberOfSections = 2; nt->FileHeader.SizeOfOptionalHeader = sizeof nt->OptionalHeader; nt->OptionalHeader.SizeOfImage = (DWORD)size;
    auto sec = IMAGE_FIRST_SECTION(nt); sec[0].VirtualAddress = 0x1000; sec[0].Misc.VirtualSize = 0x100000; sec[0].Characteristics = IMAGE_SCN_MEM_EXECUTE; sec[1].VirtualAddress = 0x101000; sec[1].Misc.VirtualSize = 0x1000;
    Seg s[8]; const auto at = (uintptr_t)base; const auto lo = (std::uint32_t)at;
    int n = N2Image::Code(at, s, 8); Result r = Find(s, n);
    Check(n == 1 && s[0].n == 0x100000 && r.ok && r.reveal - lo == build.reveal, "a sound section table: its executable section is searched");
    nt->FileHeader.NumberOfSections = 65535; DWORD old; VirtualProtect(base + 0x46000, 0x1000, PAGE_EXECUTE_READWRITE, &old);
    n = N2Image::Code(at, s, 8); r = Find(s, n);
    Check(n == 1 && s[0].n == size && r.ok && r.reveal - lo == build.reveal && r.dirty - lo == build.dirty, "a section table the protection has wiped: the typewriter is found on the program's pages");
    MEMORY_BASIC_INFORMATION q; const uintptr_t to = at + build.reveal; const unsigned char head = *(unsigned char *)to;
    Check(N2Image::Executable(to) && VirtualQuery((void *)to, &q, sizeof q) && q.Protect == PAGE_EXECUTE_READWRITE && *(unsigned char *)to == head, "a routine on a page that is not marked executable can be hooked");
    dos->e_magic = 0; Check(!N2Image::Code(at, s, 8), "not a program: nothing to search");
    VirtualFree(base, 0, MEM_RELEASE);
  }
  // nothing of the engine: plain code
  { std::vector<unsigned char> plain(4096, 0x90); Seg s{0x401000, plain.data(), plain.size()};
    Result q = Find(&s, 1); Check(!q.ok && !strcmp(q.why, "no typewriter routine"), "a program without the routines is left alone"); }
  printf(Failures ? "N2TEXT SELFTEST FAILED (%d)\n" : "N2TEXT SELFTEST OK\n", Failures);
  return Failures ? 1 : 0;
}

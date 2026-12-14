// SPDX-License-Identifier: GPL-3.0-or-later
/* engine-draw Nitroplus system.dll (NitroDrawSig.h, NitroDraw.h), 32-bit, no game:
   1. the signature on the code windows of 沙耶の唄's system.dll: the glyph routine, every caller, and which callers are the
      message window's typewriter (role line); a changed prologue, a second copy of the routine or no typewriter test match
      nothing or give no roles;
   2. the hide gate on the stack the hook sees: with srcHide=1 the typewriter's characters (shadow and glyph) are swapped for the
      full-width space; an option drawn at once, another caller, a blank, a return address that is no caller, or srcHide=0 are
      never touched;
   3. the control file's #cfg line: roles=1, srcHide=0..15; anything else refused.
   Exit code = failures. */
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#include "../NitroDraw.h"
#include "nitrodraw-snippets.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const std::string &what) { Checks++; if (!ok) { printf("FAIL %s\n", what.c_str()); Failures++; } }
static int Hex(char c) { return c >= '0' && c <= '9' ? c - '0' : c - 'a' + 10; }
struct Image { std::vector<std::vector<unsigned char>> bytes; std::vector<NitroDrawSig::Seg> segs; };
static Image Load() {
  Image m; const int n = sizeof NitroSaya / sizeof *NitroSaya; m.bytes.resize(n);
  for (int i = 0; i < n; i++) { const char *h = NitroSaya[i].hex; for (size_t k = 0; h[2 * k]; k++) m.bytes[i].push_back((unsigned char)(Hex(h[2 * k]) * 16 + Hex(h[2 * k + 1]))); }
  for (int i = 0; i < n; i++) m.segs.push_back({NitroSaya[i].va, m.bytes[i].data(), m.bytes[i].size()});
  return m;
}
static int RoleOf(const NitroDrawSig::Result &r, unsigned ret) { int i = NitroDrawSig::SiteIndex(r, ret); return i < 0 ? -2 : r.siteRole[i]; }
// one call of the routine as the hook sees it: [0] the return address, then window, hdc, x, y, ch, colour, flags
static DWORD Draw(unsigned ret, const char *ch, DWORD colour = 0xffffff) {
  DWORD a[8] = {ret, 0x19c548, 0x1234, 0, 12, (DWORD)(uintptr_t)ch, colour, 0};
  NitroDraw::HandleUnsafe(a);
  return a[NitroDrawSig::ArgChar];
}
static NitroDrawSig::Control Parse(const char *s, bool *ok) { NitroDrawSig::Control c; *ok = NitroDrawSig::ParseControl(s, strlen(s), c); return c; }

int main() {
  /* 1. signature */
  Image m = Load();
  auto r = NitroDrawSig::Find(m.segs.data(), (int)m.segs.size());
  Check(r.ok, std::string("沙耶の唄 system.dll matches (") + r.why + ")");
  Check(r.glyph == 0x10034fc0, "the glyph routine");
  Check(r.branch == 0x10034563, "the typewriter test");
  Check(r.nSites == 10, "every caller");
  for (unsigned ret : {0x100345aeu, 0x100345cfu, 0x1003464au, 0x10034671u}) Check(RoleOf(r, ret) == NitroDrawSig::S_LINE, "a typewriter caller is the dialogue");
  for (unsigned ret : {0x10033d53u, 0x10033d6eu, 0x1003479fu, 0x100347c0u, 0x10034b95u, 0x10034baeu}) Check(RoleOf(r, ret) == NitroDrawSig::S_NONE, "the string drawn at once and the other callers have no role");
  {
    Image bad = Load(); bad.bytes[3][23] = 0xc0; // sub esp,0C0h: another frame
    Check(!NitroDrawSig::Find(bad.segs.data(), (int)bad.segs.size()).ok, "another prologue: no match");
    Image twice = Load(); twice.segs.push_back({0x20000000, twice.bytes[3].data(), twice.bytes[3].size()});
    Check(!NitroDrawSig::Find(twice.segs.data(), (int)twice.segs.size()).ok, "the routine twice: no match");
    Image notest = Load(); notest.bytes[1][0x34563 - 0x34550] = 0x90;
    auto n = NitroDrawSig::Find(notest.segs.data(), (int)notest.segs.size());
    bool none = n.ok && !n.branch; for (int i = 0; i < n.nSites; i++) none = none && n.siteRole[i] == NitroDrawSig::S_NONE;
    Check(none, "no typewriter test: hooked, no caller has a role");
  }
  /* 2. the hide gate */
  NitroDraw::Sig = r; NitroDraw::Base = 0x10000000;
  static const char hon[] = "\x96\x7b\x8d\xec", space[] = "\x81\x40", ascii[] = " a";
  const DWORD orig = (DWORD)(uintptr_t)hon, blank = (DWORD)(uintptr_t)NitroDraw::Space;
  NitroDraw::HideMask = 0;
  Check(Draw(0x100345cf, hon) == orig, "srcHide=0: the dialogue is the game's");
  NitroDraw::HideMask = 1;
  Check(Draw(0x100345ae, hon, NitroDrawSig::ShadowColour) == blank && Draw(0x100345cf, hon) == blank, "srcHide=1: the dialogue's shadow and glyph are the full-width space");
  Check(Draw(0x1003464a, hon, NitroDrawSig::ShadowColour) == blank && Draw(0x10034671, hon) == blank, "srcHide=1: the other typewriter pair too");
  Check(Draw(0x1003479f, hon, NitroDrawSig::ShadowColour) == orig && Draw(0x100347c0, hon) == orig, "an option drawn at once is the game's");
  Check(Draw(0x10033d6e, hon) == orig && Draw(0x10034bae, hon) == orig, "another caller is the game's");
  Check(Draw(0x10012345, hon) == orig, "a return address that is no caller: untouched");
  Check(Draw(0x100345cf, space) == (DWORD)(uintptr_t)space && Draw(0x100345cf, ascii) == (DWORD)(uintptr_t)ascii, "a blank is left as it is");
  NitroDraw::HideMask = 2;
  Check(Draw(0x100345cf, hon) == orig, "srcHide=2 (names): the dialogue is the game's");
  Check(!memcmp(NitroDraw::Space, "\x81\x40\0", 3), "the stand-in is the full-width space");
  /* 3. control file */
  bool ok;
  auto c = Parse("#cfg roles=0 embed=0 zh=1 srcHide=1\r\n", &ok); Check(ok && !c.roles && c.hide == 1, "srcHide=1");
  c = Parse("#cfg roles=1 srcHide=15\n#role 345cf=line\n", &ok); Check(ok && c.roles && c.hide == 15, "roles=1 srcHide=15");
  c = Parse("#cfg roles=0 embed=0 zh=1\r\n", &ok); Check(ok && !c.hide, "no srcHide: nothing hidden");
  Check(!Parse("#cfg srcHide=16\n", &ok).hide && !ok, "srcHide=16 refused");
  Parse("#cfg srcHide=01\n", &ok); Check(!ok, "a leading zero refused");
  Parse("#cfg srcHide=1 srcHide=1\n", &ok); Check(!ok, "twice refused");
  Parse("#cfg srcHide=1", &ok); Check(!ok, "an unfinished line refused");
  Parse("cfg srcHide=1\n", &ok); Check(!ok, "no #cfg refused");
  printf("nitrodraw: %d checks, %d failures\n", Checks, Failures);
  return Failures;
}

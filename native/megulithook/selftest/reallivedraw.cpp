// SPDX-License-Identifier: GPL-3.0-or-later
/* engine-draw RealLive (RealliveDrawSig.h, RealliveDraw.h), 32-bit, no game:
   1. the signature on the fixture windows of RealLive 1.3.5.4 (智代アフター) and 1.4.8.8 (鬼畜眼鏡): the same routine, hook
      offset, call sites and caller kinds as tools/engine-sigs/reallive-draw.cjs (reallivedraw-snippets.h is generated from
      the same JSON); near misses match nothing;
   2. the hide gate on the stack the hook sees: per srcHide mask, which callers' characters are swapped for U+3000, what is
      never touched (the page drawn again and its name, which also draw the backlog page; another caller; a blank, a
      control code; a return address that is no caller), a #role line naming a caller;
   3. the hit report: it names the upstream text stream of the hidden character (routine : return address - image base :
      LunaHook's split: the hook's esp + 0Ch, live 1.3.5.4), once, again for another stream, else at most once a second;
   4. the control file's #cfg line: roles=1, srcHide=0..15, #role lines; anything else refused.
   Exit code = failures. */
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
namespace Msg { void Log(const char *f, ...) { char b[700]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
#include "../RealliveDraw.h"
#include "reallivedraw-snippets.h"

static int Failures = 0, Checks = 0;
static void Check(bool ok, const std::string &what) { Checks++; if (!ok) { printf("FAIL %s\n", what.c_str()); Failures++; } }

struct Game { std::vector<std::vector<unsigned char>> bytes; std::vector<RealliveDrawSig::Seg> segs; };
static Game Load(const RealliveGame &g) {
  Game out; out.bytes.resize(g.n);
  for (int i = 0; i < g.n; i++) {
    const char *h = g.w[i].hex; size_t n = strlen(h) / 2; out.bytes[i].resize(n);
    for (size_t k = 0; k < n; k++) out.bytes[i][k] = (unsigned char)(RealliveDrawSig::Hex(h[2 * k]) * 16 + RealliveDrawSig::Hex(h[2 * k + 1]));
  }
  for (int i = 0; i < g.n; i++) out.segs.push_back({g.w[i].va, out.bytes[i].data(), out.bytes[i].size()});
  return out;
}
static unsigned SiteOfKind(const RealliveGame &g, int kind, int nth = 0) { for (int i = 0; i < g.ns; i++) if (g.sites[i].kind == kind && !nth--) return g.sites[i].va; return 0; }

/* the stack at the hook: esp+10h the caller's return address, +14h dst, +24h ch, +28h x, +2Ch y */
alignas(4) static unsigned char Stack[2][0x40];
static unsigned Draw(unsigned ret, unsigned ch, int frame = 0) {
  unsigned char *esp = Stack[frame]; memset(esp, 0, sizeof Stack[frame]);
  *(DWORD *)(esp + RealliveDrawSig::RetAtHook) = ret; *(DWORD *)(esp + RealliveDrawSig::DstAtHook) = 0x7448040;
  *(unsigned *)(esp + RealliveDrawSig::ChAtHook) = ch; *(long *)(esp + RealliveDrawSig::XAtHook) = 49; *(long *)(esp + RealliveDrawSig::YAtHook) = 0;
  RealliveDraw::HandleUnsafe(esp);
  return *(unsigned *)(esp + RealliveDrawSig::ChAtHook);
}
static int Hits() { int n = 0; for (auto &l : Logs) n += l.rfind("MeguLit_SRCHIDE hit ", 0) == 0; return n; }

int main() {
  /* 1. signature */
  for (const RealliveGame &g : RealliveGames) {
    std::string n = g.name; Game w = Load(g);
    auto r = RealliveDrawSig::Find(w.segs.data(), (int)w.segs.size());
    Check(r.ok, n + ": matches (" + r.why + ")");
    Check(r.draw == g.draw && r.hook == g.hook && r.hook == r.draw + RealliveDrawSig::HookOffset, n + ": routine and hook");
    Check(r.nSites == g.ns, n + ": every caller");
    for (int i = 0; i < g.ns; i++) {
      unsigned s = g.sites[i].va; int k = RealliveDrawSig::SiteKind(r, s), role = RealliveDrawSig::SiteRole(r, s);
      Check(k == g.sites[i].kind, n + ": kind of a caller");
      int want = k == RealliveDrawSig::K_TYPE ? RealliveDrawSig::S_LINE : k == RealliveDrawSig::K_NAME ? RealliveDrawSig::S_NAME : RealliveDrawSig::S_NONE;
      Check(role == want, n + ": role of a caller");
      Check(RealliveDrawSig::SiteOf(r, s + 5) == s && RealliveDrawSig::SiteOf(r, s + 4) == 0, n + ": return address -> call site");
    }
    int type = 0, page = 0, string = 0, name = 0, pgname = 0;
    for (int i = 0; i < g.ns; i++) { int k = g.sites[i].kind; type += k == 1; page += k == 2; string += k == 3; name += k == 4; pgname += k == 5; }
    Check(type == 1 && page == 1 && string == 1 && name == 2 && pgname == 2, n + ": one typewriter, one page, one string, two live and two page name callers");
    /* near misses: the head one byte off; the typewriter's pen load gone */
    { Game m = Load(g); for (size_t i = 0; i < m.segs.size(); i++) if (m.segs[i].va <= g.draw && g.draw < m.segs[i].va + m.segs[i].n) m.bytes[i][g.draw - m.segs[i].va + 0x31] ^= 1;
      auto x = RealliveDrawSig::Find(m.segs.data(), (int)m.segs.size()); Check(!x.ok && !strcmp(x.why, "no character routine"), n + ": another head matches nothing"); }
    { Game m = Load(g); unsigned t = SiteOfKind(g, 1); int changed = 0;
      for (size_t i = 0; i < m.segs.size(); i++) { auto &b = m.bytes[i]; unsigned va = m.segs[i].va;
        for (size_t k = 0; k + 6 <= b.size(); k++) if (va + k + RealliveDrawSig::PenBytes >= t && va + k < t && b[k] == 0x8b && (b[k + 1] & 0xc0) == 0x80 && b[k + 2] == 0x90 && !b[k + 3]) { b[k + 2] = 0x98; changed++; } }
      auto x = RealliveDrawSig::Find(m.segs.data(), (int)m.segs.size());
      Check(changed == 1 && !x.ok && !strcmp(x.why, "no typewriter caller"), n + ": no typewriter, no hook"); }
  }

  /* 2. the hide gate (1.3.5.4) */
  const RealliveGame &g = RealliveGames[0]; Game w = Load(g);
  RealliveDraw::Sig = RealliveDrawSig::Find(w.segs.data(), (int)w.segs.size()); RealliveDraw::ImageBase = 0x400000; RealliveDraw::Prepared = 1;
  unsigned type = SiteOfKind(g, 1), page = SiteOfKind(g, 2), string = SiteOfKind(g, 3), name = SiteOfKind(g, 4), pgname = SiteOfKind(g, 5), other = SiteOfKind(g, 0);
  char want[160];
  RealliveDraw::HideMask = 0;
  Check(Draw(type + 5, 0x82a0) == 0x82a0 && Draw(name + 5, 0x92a9) == 0x92a9 && !Hits(), "mask 0: nothing is touched, nothing reported");
  RealliveDraw::HideMask = 3;
  Check(Draw(type + 5, 0x82a0) == 0x8140, "mask 3: the typewriter's character is drawn blank");
  /* the upstream stream of this character: routine : return address - image base : LunaHook's split, the hook's esp + 0Ch
     (2026-12-08 live, 1.3.5.4: upstream's dialogue stream 415b00:9a595:19fd80; esp + 10h said 19fd84 and the bridge never matched it) */
  sprintf_s(want, "MeguLit_SRCHIDE hit engine=reallive stream=415b00:9a595:%x n=1", (unsigned)(uintptr_t)(Stack[0] + 0x0c));
  Check(Hits() == 1 && Logs.back() == want, "the first hidden character of the dialogue is reported, naming its upstream text stream");
  Check(Draw(page + 5, 0x8a79) == 0x8a79 && Draw(pgname + 5, 0x92a9) == 0x92a9, "mask 3: the page drawn again and its name (they also draw the backlog page) are never touched");
  Check(Draw(name + 5, 0x92a9) == 0x8140, "mask 3: the live name window's character is blank");
  Check(Draw(type + 5, 0x82a2) == 0x8140 && Hits() == 1, "no second report for the same stream within a second, none for a name");
  Check(Draw(type + 5, 0x82a4, 1) == 0x8140 && Hits() == 2, "another stream (another esp) is reported at once");
  Check(Draw(string + 5, 0x82a0) == 0x82a0 && Draw(other + 5, 0x82a0) == 0x82a0, "a string drawn into the window and the other callers are never touched");
  Check(Draw(0x401234, 0x82a0) == 0x82a0 && Draw(type + 4, 0x82a0) == 0x82a0, "a return address that is no caller is never touched");
  Check(Draw(type + 5, 0x8140) == 0x8140 && Draw(type + 5, 0x20) == 0x20 && Draw(type + 5, 0x0a) == 0x0a, "blanks and control codes stay as they are");
  RealliveDraw::HideMask = 1;
  Check(Draw(type + 5, 0x82a0) == 0x8140 && Draw(name + 5, 0x92a9) == 0x92a9, "mask 1: the dialogue only, the game draws its name");
  RealliveDraw::HideMask = 2;
  Check(Draw(type + 5, 0x82a0) == 0x82a0 && Draw(name + 5, 0x92a9) == 0x8140, "mask 2: the name only");
  /* a #role line names a caller: the string caller as a line */
  RealliveDraw::HideMask = 1; RealliveDraw::Roles[0] = {string - 0x400000, RealliveDraw::R_LINE}; RealliveDraw::NRoles = 1;
  Check(Draw(string + 5, 0x82a0) == 0x8140, "#role <rva>=line hides a caller the structure leaves alone");
  RealliveDraw::Roles[0] = {type - 0x400000, RealliveDraw::R_SYSTEM};
  Check(Draw(type + 5, 0x82a0) == 0x82a0, "#role overrides the structure (the typewriter named system, system not in the mask)");
  RealliveDraw::NRoles = 0;


  /* 4. control file */
  RealliveDraw::Control c;
  auto parse = [&](const char *t) { return RealliveDraw::ParseControl(t, strlen(t), c); };
  Check(parse("#cfg roles=0 embed=0 zh=0 srcHide=3\r\n") && !c.roles && c.hide == 3 && c.n == 0, "srcHide=3 alone");
  Check(parse("#cfg roles=1 srcHide=15\n#role c2972=line\n#role 999ff=choice\n#role 9999999ff=line\n#role 1cea1=boss\n") && c.roles && c.hide == 15 && c.n == 2 && c.map[0].rva == 0xc2972 && c.map[0].role == RealliveDraw::R_LINE && c.map[1].role == RealliveDraw::R_CHOICE, "roles=1, #role lines (bad ones skipped)");
  Check(!parse("#cfg roles=0 srcHide=16\n") && !parse("#cfg srcHide=03\n") && !parse("#cfg srcHide=1 srcHide=2\n") && !parse("#cfg srcHide=-1\n"), "srcHide out of 0..15 or doubled: the line is refused");
  Check(!parse("#cfg roles=1 srcHide=3") && !parse("cfg roles=1\n"), "an unfinished line or no #cfg: refused");
  Check(parse("#cfg roles=10\n") && !c.roles, "roles=10 is not roles=1");

  printf("reallive draw: %d checks, %d failure(s)\n", Checks, Failures);
  return Failures;
}

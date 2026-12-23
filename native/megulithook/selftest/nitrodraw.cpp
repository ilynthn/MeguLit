// SPDX-License-Identifier: GPL-3.0-or-later
/* engine-draw Nitroplus system.dll (NitroDrawSig.h, NitroDraw.h), 32-bit, no game:
   1. synthetic glyph, dialogue and option call sites, including ambiguous and missing signatures;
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
static int RoleOf(const NitroDrawSig::Result &r, unsigned ret) { int i = NitroDrawSig::SiteIndex(r, ret); return i < 0 ? -2 : r.siteRole[i]; }
// one call of the routine as the hook sees it: [0] the return address, then window, hdc, x, y, ch, colour, flags
static DWORD Draw(unsigned ret, const char *ch, DWORD colour = 0xffffff, HDC dc = nullptr) {
  DWORD a[8] = {ret, 0x19c548, (DWORD)(uintptr_t)dc, 0, 12, (DWORD)(uintptr_t)ch, colour, 0};
  NitroDraw::HandleUnsafe(a);
  return a[NitroDrawSig::ArgChar];
}
static NitroDrawSig::Control Parse(const char *s, bool *ok) { NitroDrawSig::Control c; *ok = NitroDrawSig::ParseControl(s, strlen(s), c); return c; }

int main() {
  /* 1. signature */
  using namespace NitroFixture;
  const Image m = MakeImage();
  const auto r = Match(m);
  Check(r.ok, std::string("synthetic signature matches (") + r.why + ")");
  Check(r.glyph == Glyph, "the glyph routine");
  Check(r.branch == Branch, "the typewriter test");
  Check(r.nSites == 10, "every caller");
  for (unsigned ret : {Shadow, Letter, Shadow2, Letter2})
    Check(RoleOf(r, ret) == NitroDrawSig::S_LINE, "a typewriter caller is the dialogue");
  for (unsigned ret : {0x05u, 0x0du, OptionShadow, OptionLetter, 0x85u, 0x8du})
    Check(RoleOf(r, ret) == NitroDrawSig::S_NONE, "an option or unrelated caller has no role");
  {
    Image bad = m;
    bad[Glyph + 23] = 0xc0; // another frame size
    Check(!Match(bad).ok, "another prologue: no match");
    bad = m;
    bad[BlankTest + 2] = 0x41;
    Check(!Match(bad).ok, "wrong space code: no match");
    const NitroDrawSig::Seg twice[] = {{0, m.data(), m.size()}, {0x200, m.data(), m.size()}};
    Check(!NitroDrawSig::Find(twice, 2).ok, "the routine twice: no match");
    auto noRoles = [](const NitroDrawSig::Result &n) {
      if (!n.ok || n.branch || n.nSites != 10) return false;
      for (int i = 0; i < n.nSites; ++i) if (n.siteRole[i] != NitroDrawSig::S_NONE) return false;
      return true;
    };
    Image missing = m;
    missing[Branch] = 0x90;
    Check(noRoles(Match(missing)), "no typewriter test: no caller has a role");
    Image ambiguous = m;
    Typewriter(ambiguous, 0x10);
    Check(noRoles(Match(ambiguous)), "two plausible typewriter tests: no caller has a role");
    NitroDraw::Sig = Match(ambiguous);
    NitroDraw::HideMask = 1;
    static const char visible[] = "X";
    Check(Draw(Letter, visible) == (DWORD)(uintptr_t)visible, "ambiguous dialogue stays visible");
  }
  /* 2. the hide gate */
  NitroDraw::Sig = r; NitroDraw::Base = 0;
  static const char hon[] = "\x96\x7b\x8d\xec", space[] = "\x81\x40", ascii[] = " a";
  const DWORD orig = (DWORD)(uintptr_t)hon, blank = (DWORD)(uintptr_t)NitroDraw::Space;
  NitroDraw::HideMask = 0;
  Check(Draw(Letter, hon) == orig, "srcHide=0: the dialogue is the game's");
  NitroDraw::HideMask = 1;
  Check(Draw(Shadow, hon, NitroDrawSig::ShadowColour) == blank && Draw(Letter, hon) == blank, "srcHide=1: the dialogue's shadow and glyph are the full-width space");
  Check(Draw(Shadow2, hon, NitroDrawSig::ShadowColour) == blank && Draw(Letter2, hon) == blank, "srcHide=1: the other typewriter pair too");
  Check(Draw(OptionShadow, hon, NitroDrawSig::ShadowColour) == orig && Draw(OptionLetter, hon) == orig, "an option drawn at once is the game's");
  Check(Draw(0x0d, hon) == orig && Draw(0x8d, hon) == orig, "another caller is the game's");
  Check(Draw(0x73, hon) == orig, "a return address that is no caller: untouched");
  Check(Draw(Letter, space) == (DWORD)(uintptr_t)space && Draw(Letter, ascii) == (DWORD)(uintptr_t)ascii, "a blank is left as it is");
  NitroDraw::HideMask = 2;
  Check(Draw(Letter, hon) == orig, "srcHide=2 (names): the dialogue is the game's");
  Check(!memcmp(NitroDraw::Space, "\x81\x40\0", 3), "the stand-in is the full-width space");
  // A paragraph beginning with indentation is hidden too. Transport the
  // original byte pairs: C4 E3 is valid both as GBK and as Shift-JIS.
  InitializeCriticalSection(&NitroDraw::Lock);
  NitroDraw::Observe(Letter, 4, NitroDrawSig::S_LINE, (const unsigned char *)space, 20, 18, false);
  NitroDraw::Observe(Letter, 4, NitroDrawSig::S_LINE, (const unsigned char *)"\xc4\xe3", 44, 18, true);
  NitroDraw::Drain(true);
  Check(!Logs.empty() && Logs.back().find(" hid=1 acp=" + std::to_string(GetACP()) + " raw=8140c4e3") != std::string::npos, "indented GBK dialogue arrives hidden and lossless, with the code page of the process");
  // Two half-width kana and a letter. In 936 the engine calls once for the pair,
  // in 932 once for each byte: the record keeps both bytes of every call.
  const unsigned char kana[] = "\xbe\xbe""f";
  NitroDraw::Observe(Letter, 4, NitroDrawSig::S_LINE, kana, 20, 18, true);
  NitroDraw::Observe(Letter, 4, NitroDrawSig::S_LINE, kana + 2, 44, 18, true);
  NitroDraw::Drain(true);
  Check(Logs.back().find(" n=2 ") != std::string::npos && Logs.back().find(" raw=bebe6600") != std::string::npos, "936: a pair of half-width kana is one position");
  NitroDraw::Observe(Letter, 4, NitroDrawSig::S_LINE, kana, 20, 18, true);
  NitroDraw::Observe(Letter, 4, NitroDrawSig::S_LINE, kana + 1, 32, 18, true);
  NitroDraw::Observe(Letter, 4, NitroDrawSig::S_LINE, kana + 2, 44, 18, true);
  NitroDraw::Drain(true);
  Check(Logs.back().find(" n=3 ") != std::string::npos && Logs.back().find(" raw=bebebe666600") != std::string::npos, "932: every half-width kana is its own position, followed by a look at the next byte");
  DeleteCriticalSection(&NitroDraw::Lock);
  /* 3. control file */
  bool ok;
  auto c = Parse("#cfg roles=0 embed=0 zh=1 srcHide=1\r\n", &ok); Check(ok && !c.roles && c.hide == 1, "srcHide=1");
  c = Parse("#cfg roles=0 srcHide=1\r\n#table nitroplus surface=722,488 logSurface=628,494 rubySites=5,d redrawSites=65,6d canvas=800,600\r\n", &ok);
  Check(ok && c.runs && !c.roles && c.hide == 1, "the calibrated reader does not enable unrelated diagnostics");
  HDC dc = CreateCompatibleDC(nullptr);
  HBITMAP notice = CreateBitmap(732,183,1,1,nullptr), body = CreateBitmap(722,488,1,1,nullptr);
  HGDIOBJ previous = SelectObject(dc,notice);
  NitroDraw::Surface = c.surface; NitroDraw::HideMask = c.hide;
  NitroDraw::RubyShadow = c.ruby[0]; NitroDraw::RubyLetter = c.ruby[1];
  Check(Draw(Letter,hon,1,dc) == orig && Draw(Shadow,hon,0x10101,dc) == orig, "startup notice shares the typewriter but stays visible");
  Check(Draw(Letter,hon) == orig, "no bitmap is no proof of dialogue");
  SelectObject(dc,body);
  Check(Draw(Letter,hon,1,dc) == blank && Draw(Shadow,hon,0x10101,dc) == blank, "measured body and shadow hidden");
  Check(Draw(5,hon,0x10101,dc) == blank && Draw(13,hon,1,dc) == blank, "ruby and its shadow hidden on the body");
  Check(Draw(OptionLetter,hon,1,dc) == orig && Draw(0x8d,hon,1,dc) == orig, "same bitmap alone never hides an option or system text");
  NitroDraw::RedrawShadow = c.redraw[0]; NitroDraw::RedrawLetter = c.redraw[1];
  Check(Draw(OptionLetter,hon,1,dc) == blank && Draw(OptionShadow,hon,NitroDrawSig::ShadowColour,dc) == blank, "restoring settings or a save redraws dialogue through the instant pair");
  InitializeCriticalSection(&NitroDraw::Lock);
  NitroDraw::LogSurface = c.logSurface;
  NitroDraw::Observing = 1;
  HBITMAP log = CreateBitmap(628,494,1,1,nullptr), button = CreateBitmap(612,44,1,1,nullptr);
  SelectObject(dc, button);
  Check(Draw(OptionLetter,hon,1,dc) == orig, "the game draws its own choice buttons");
  SelectObject(dc, log);
  Check(Draw(OptionLetter,hon,1,dc) == blank && Draw(OptionShadow,hon,NitroDrawSig::ShadowColour,dc) == blank, "same calls on the backlog surface hide the row and shadow");
  SelectObject(dc, previous); DeleteObject(log); DeleteObject(button);
  NitroDraw::Drain(false);
  Check(Logs.size()>=2 && Logs[Logs.size()-2].find("role=log") != std::string::npos && Logs.back().find("log=closed") != std::string::npos, "backlog released without a body redraw");
  DeleteCriticalSection(&NitroDraw::Lock);
  DeleteObject(notice); DeleteObject(body); DeleteDC(dc);
  Parse("#cfg srcHide=1\n#table nitroplus surface=0,488\n", &ok); Check(!ok, "invalid calibration refused");
  Parse("#cfg srcHide=1\n#table nitroplus surface=722,488 rubySites=5,g\n", &ok); Check(!ok, "invalid ruby sites refused");
  Parse("#cfg srcHide=1\n#table nitroplus surface=722,488 logSurface=0,494\n", &ok); Check(!ok, "invalid backlog calibration refused");
  Check(!Parse("#cfg roles=0\n#table nitroplusX canvas=800,600\n", &ok).runs, "another engine table is ignored");
  c = Parse("#cfg roles=1 srcHide=15\n#role 3d=line\n", &ok); Check(ok && c.roles && c.hide == 15, "roles=1 srcHide=15");
  c = Parse("#cfg roles=0 embed=0 zh=1\r\n", &ok); Check(ok && !c.hide, "no srcHide: nothing hidden");
  Check(!Parse("#cfg srcHide=16\n", &ok).hide && !ok, "srcHide=16 refused");
  Parse("#cfg srcHide=01\n", &ok); Check(!ok, "a leading zero refused");
  Parse("#cfg srcHide=1 srcHide=1\n", &ok); Check(!ok, "twice refused");
  Parse("#cfg srcHide=1", &ok); Check(!ok, "an unfinished line refused");
  Parse("cfg srcHide=1\n", &ok); Check(!ok, "no #cfg refused");
  printf("nitrodraw: %d checks, %d failures\n", Checks, Failures);
  return Failures;
}

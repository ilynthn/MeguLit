// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw signature, Nitroplus system.dll (the 2003-era Nitroplus runtime: the game exe loads system.dll and the
// scripts come from .pak archives; docs/engine-nitroplus-draw.md). Pure byte matching and parsing, no Windows calls
// (selftest/nitrodraw.cpp runs it on a synthetic segment).
//
// Every glyph of every text window goes through one routine of system.dll:
//   glyph(window, hdc, x, y, const char *ch, colour, flags)   stdcall, ret 1Ch
// It reads one character at ch (one byte, or a two-byte character), and for the full-width space 0x8140 or a space it
// only measures the character and draws nothing. Its callers come in pairs: the shadow (colour 0x10101 at x+2, y+2),
// then the glyph itself. Signature: the routine's SEH prologue with its 0xBC-byte frame, and the blank test
// `cmp esi,8140h; mov [esp+28h],esi; je; cmp esi,20h; je` inside its first 0x100 bytes; both exactly once in the module.
//
// The roles of its callers. A text window draws a character with one routine of its own (this = the window, ret 0Ch), whose
// third argument says how: 0 the typewriter of the message window (the dialogue, also the notices shown as a page of text),
// anything else a string drawn at once (the options of a choice, each in a window of its own). It branches on that argument
// once, `cmp [esp+24h],ebx; jne immediate`, and the glyph pairs between that test and its target are the typewriter's (role
// line); the pair at the target is the string drawn at once. Every other caller has no role and is never touched.
//   沙耶の唄 (system.dll 2003): the test at 0x34563, typewriter pairs 345a9/345ca and 34645/3466c, the string 3479a/347bb.
#pragma once
#include <cstdint>
#include <cstddef>
#include <cstring>
namespace NitroDrawSig {
struct Seg { std::uint32_t va; const unsigned char *b; size_t n; };
enum { MaxSites = 16, PrologueSize = 36, BlankSize = 21, BlankWithin = 0x100, BranchSize = 10, BranchSpan = 0x400, AtOnceSpan = 0x60,
       // at the routine's entry: [esp] the return address, then the seven arguments
       ArgWindow = 1, ArgHdc = 2, ArgX = 3, ArgY = 4, ArgChar = 5, ArgColour = 6, ArgFlags = 7 };
constexpr std::uint32_t ShadowColour = 0x10101;
enum Role { S_NONE = -1, S_LINE = 0 };
struct Result { bool ok = false; const char *why = ""; std::uint32_t glyph = 0, branch = 0; int nSites = 0; std::uint32_t site[MaxSites] = {}; int siteRole[MaxSites] = {}; };
// -1 any byte
inline const int Prologue[PrologueSize] = {0x6a, 0xff, 0x68, -1, -1, -1, -1, 0x64, 0xa1, 0, 0, 0, 0, 0x50, 0x64, 0x89, 0x25, 0, 0, 0, 0,
                                           0x81, 0xec, 0xbc, 0, 0, 0, 0x53, 0x55, 0x8b, 0xac, 0x24, 0xd8, 0, 0, 0};
inline const int Blank[BlankSize] = {0x81, 0xfe, 0x40, 0x81, 0, 0, 0x89, 0x74, 0x24, 0x28, 0x0f, 0x84, -1, -1, -1, -1, 0x83, 0xfe, 0x20, 0x0f, 0x84};
inline bool At(const unsigned char *b, size_t n, size_t i, const int *p, size_t m) {
  if (i + m > n) return false;
  for (size_t k = 0; k < m; k++) if (p[k] >= 0 && b[i + k] != (unsigned char)p[k]) return false;
  return true;
}
inline Result Find(const Seg *segs, int nsegs) {
  Result r; int prologues = 0, blanks = 0; std::uint32_t glyph = 0, blank = 0;
  for (int s = 0; s < nsegs; s++)
    for (size_t i = 0; i < segs[s].n; i++) {
      if (segs[s].b[i] == 0x6a && At(segs[s].b, segs[s].n, i, Prologue, PrologueSize)) { prologues++; glyph = segs[s].va + (std::uint32_t)i; }
      if (segs[s].b[i] == 0x81 && At(segs[s].b, segs[s].n, i, Blank, BlankSize)) { blanks++; blank = segs[s].va + (std::uint32_t)i; }
    }
  if (prologues != 1) { r.why = prologues ? "glyph prologue more than once" : "no glyph prologue"; return r; }
  if (blanks != 1) { r.why = blanks ? "blank test more than once" : "no blank test"; return r; }
  if (blank <= glyph || blank - glyph > BlankWithin) { r.why = "blank test not in the glyph routine"; return r; }
  // the callers: call rel32 to the routine
  for (int s = 0; s < nsegs; s++)
    for (size_t i = 0; i + 5 <= segs[s].n; i++) {
      if (segs[s].b[i] != 0xe8) continue;
      std::int32_t rel; std::memcpy(&rel, segs[s].b + i + 1, 4);
      if (segs[s].va + (std::uint32_t)i + 5 + (std::uint32_t)rel != glyph) continue;
      if (r.nSites == MaxSites) { r.why = "too many callers"; return r; }
      r.site[r.nSites++] = segs[s].va + (std::uint32_t)i + 5; // the return address the routine sees
    }
  if (!r.nSites) { r.why = "no caller"; return r; }
  for (int i = 0; i < r.nSites; i++) r.siteRole[i] = S_NONE;
  // the typewriter test: exactly one `cmp [esp+24h],ebx; jne rel32` with two or more glyph calls between it and its target and
  // one or more right at the target. None (another build): the routine is still hooked, no caller has a role.
  int tests = 0; std::uint32_t at = 0, target = 0;
  for (int s = 0; s < nsegs; s++)
    for (size_t i = 0; i + BranchSize <= segs[s].n; i++) {
      const unsigned char *b = segs[s].b + i;
      if (b[0] != 0x39 || b[1] != 0x5c || b[2] != 0x24 || b[3] != 0x24 || b[4] != 0x0f || b[5] != 0x85) continue;
      std::int32_t rel; std::memcpy(&rel, b + 6, 4);
      if (rel <= 0 || rel > BranchSpan) continue;
      const std::uint32_t from = segs[s].va + (std::uint32_t)i, to = from + BranchSize + (std::uint32_t)rel;
      int inside = 0, after = 0;
      for (int k = 0; k < r.nSites; k++) { if (r.site[k] > from && r.site[k] < to) inside++; else if (r.site[k] >= to && r.site[k] < to + AtOnceSpan) after++; }
      if (inside >= 2 && after >= 1) { tests++; at = from; target = to; }
    }
  if (tests == 1) {
    r.branch = at;
    for (int k = 0; k < r.nSites; k++) if (r.site[k] > at && r.site[k] < target) r.siteRole[k] = S_LINE;
  }
  r.ok = true; r.glyph = glyph; return r;
}
// the caller's index, -1 when the return address is no caller
inline int SiteIndex(const Result &r, std::uint32_t ret) { for (int i = 0; i < r.nSites; i++) if (r.site[i] == ret) return i; return -1; }
// a character that draws nothing anyway (the routine's own blank test), or a control byte
inline bool Visible(const unsigned char *c) { return c[0] > 0x20 && !(c[0] == 0x81 && c[1] == 0x40); }

// ---- control file: the first line "#cfg ... roles=1 ... srcHide=<0..15>" (core/engine-draw.cjs) ----
// srcHide is a bit per role (1 line, 2 name, 4 choice, 8 system); roles=1 asks for the run records. A token given twice, a
// srcHide out of 0..15 or with a leading zero, an unfinished first line: no usable line (false).
struct Control { bool roles = false, runs = false; long hide = 0, surface = 0, logSurface = 0; std::uint32_t ruby[2] = {}, redraw[2] = {}; };
inline bool Pair(const char *s, const char *end, unsigned base, std::uint32_t *out) {
  for (int k = 0; k < 2; k++) {
    std::uint32_t v = 0;
    while (s < end && *s != ',') {
      unsigned d = *s >= '0' && *s <= '9' ? *s - '0' : *s >= 'a' && *s <= 'f' ? *s - 'a' + 10 : 16;
      if (d >= base || v > (0x7fffffffu - d) / base) return false;
      v = v * base + d; ++s;
    }
    if (!v || (k == 0 ? s == end : s != end)) return false;
    out[k] = v;
    if (!k) ++s;
  }
  return true;
}
inline bool ParseControl(const char *text, size_t length, Control &c) {
  c = Control{};
  size_t end = 0; while (end < length && text[end] != '\n') end++;
  if (end == length) return false;
  // Request this reader's runs without enabling all diagnostic draw sites.
  constexpr char table[] = "#table nitroplus ";
  const size_t next = end + 1;
  if (length - next >= sizeof(table)-1 && !std::memcmp(text + next, table, sizeof(table)-1)) {
    const char *at = text + next + sizeof(table)-1;
    const char *eol = (const char *)std::memchr(at, '\n', text + length - at);
    if (!eol) return false;
    while (at < eol) {
      const char *p = at;
      while (at < eol && *at != ' ' && *at != '\r') ++at;
      const bool log = at-p >= 11 && !std::memcmp(p, "logSurface=", 11);
      if (log || (at-p >= 8 && !std::memcmp(p, "surface=", 8))) {
        std::uint32_t wh[2];
        long &target = log ? c.logSurface : c.surface;
        if (target || !Pair(p+(log ? 11 : 8), at, 10, wh) || wh[0] > 8192 || wh[1] > 8192) return false;
        target = (long)(wh[0] << 16 | wh[1]);
      } else if (at-p >= 12 && !std::memcmp(p, "redrawSites=", 12)) {
        if (c.redraw[0] || !Pair(p+12, at, 16, c.redraw)) return false;
      } else if (at-p >= 10 && !std::memcmp(p, "rubySites=", 10)) {
        if (c.ruby[0] || !Pair(p+10, at, 16, c.ruby)) return false;
      }
      if (at < eol) ++at;
    }
    if (!c.surface || c.logSurface == c.surface) return false;
    c.runs = true;
  }
  size_t n = end > 0 && text[end - 1] == '\r' ? end - 1 : end;
  if (n < 5 || std::memcmp(text, "#cfg", 4) || (text[4] != ' ' && text[4] != '\t')) return false;
  bool seenRoles = false, seenHide = false;
  for (size_t i = 4; i < n;) {
    while (i < n && (text[i] == ' ' || text[i] == '\t')) i++;
    size_t start = i; while (i < n && text[i] != ' ' && text[i] != '\t') i++;
    size_t size = i - start; const char *t = text + start;
    if (size >= 6 && !std::memcmp(t, "roles=", 6)) { if (seenRoles) return false; seenRoles = true; c.roles = size == 7 && t[6] == '1'; }
    else if (size >= 7 && !std::memcmp(t, "srcHide", 7)) {
      if (seenHide || size < 9 || size > 10 || t[7] != '=' || (size == 10 && t[8] == '0')) return false;
      seenHide = true; long m = 0;
      for (size_t k = 8; k < size; k++) { if (t[k] < '0' || t[k] > '9') return false; m = m * 10 + (t[k] - '0'); }
      if (m > 15) return false;
      c.hide = m;
    }
  }
  return true;
}
}

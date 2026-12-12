// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw signature, RealLive (docs/engine-reallive-embed.md): the one routine every text area draws a character
// with. Pure byte matching, no Windows calls (selftest/reallivedraw.cpp runs it on fixture windows of the owner's exes;
// tools/engine-sigs/reallive-draw.cjs is the same matcher in JavaScript, both must agree).
//
//   drawChar(dst, 0, w, h, ch, x, y, ...)  cdecl, no frame pointer. Its head first refreshes the font when the font
//   settings changed, then looks the glyph up in the engine's glyph cache and rasterises it (GetGlyphOutlineA) when it
//   is not there, then blits it. ch is the character as a big-endian Shift-JIS number (0x82a0), x / y the pen in dst.
//       sub esp,10h; push A; push B; call changed?; add esp,8; test eax,eax; jz +17h; call refresh; push A; push B;
//       call copy; add esp,8; | push ebx; push ebp; push esi; lea eax,[esp+18h]; push edi; mov edi,[esp+34h]
//   The same bytes in RealLive 1.3.5.4 (智代アフター, 0x415b00) and 1.4.8.8 (鬼畜眼鏡, 0x410000). LunaHook's own
//   "RealLive" text hook sits on the routine's first instruction, so this hook goes on `push ebx` (HOOK, +0x30): there
//   esp is 0x10 below the entry, the caller's return address is [esp+10h] and ch / x / y are [esp+24h] / +28h / +2Ch.
//   Every caller is a text layout of its own. What it draws into tells them apart in any build (the bytes before the call
//   load the surface and its size from the object that owns it):
//     the message window: its surface [obj+14h] with its size [obj+368h] / [obj+36Ch], three callers:
//       type    the live typewriter: one character at the window's pen [win+90h] / [win+94h]   (0x9a590 in 1.3.5.4, 0x116570 in 1.4.8.8)
//       page    the page drawn again from its records {word x, word y, word ch}: the backlog page shown in the window,
//               the page restored after it, after a menu or a load                              (0xc2972, 0x818f7)
//       string  a string drawn into the window in one loop, in a palette colour                 (0x999ff, 0x1159a5)
//     the name window: its surface [obj+1Ch] with [obj+20h] / [obj+24h], for a two-byte and a one-byte character:
//       name    beside the typewriter (nearer to it than to the page): the live name     (0x993b3, 0x9946b; 0x11534a, 0x11541a)
//       pgname  beside the page drawn again: the name of the page drawn again             (0xc2c27, 0xc2bf1; 0x81d17, 0x81ce1)
//   Only type is the dialogue (role line) and only name the speaker (role name). page and pgname also draw the backlog
//   page (live, 1.3.5.4), which MeguLit does not draw in place yet: left undrawn, the backlog would be empty, so they are
//   never touched (the page restored after the backlog, a menu or a load shows the game's own text until the next line).
//   string has no role either: what it draws (options listed in the window, a name inside it) is not known yet.
//   The other callers (4 in both builds: a global table, a plain string) have no role here and are never touched; the
//   version diff's draw.viaRoles ("<call site rva>=<role>") can name them or override these.
// Nothing is an absolute address; a build whose routine has another shape matches nothing and the hook stays off.
#pragma once
#include <cstdint>
#include <cstddef>
namespace RealliveDrawSig {
struct Seg { std::uint32_t va; const unsigned char *b; size_t n; };
enum { MaxSites = 32, HookOffset = 0x30, RetAtHook = 0x10, ChAtHook = 0x24, XAtHook = 0x28, YAtHook = 0x2c, DstAtHook = 0x14,
       WidthAtHook = 0x1c, HeightAtHook = 0x20, InkAtHook = 0x30, ShadowAtHook = 0x34, TailBytes = 40, PenBytes = 72 };
enum Role { S_NONE = -1, S_LINE = 0, S_NAME = 1 };
enum Kind { K_NONE = 0, K_TYPE, K_PAGE, K_STRING, K_NAME, K_PGNAME };
struct Result {
  bool ok = false; const char *why = "";
  std::uint32_t draw = 0, hook = 0; int nSites = 0; std::uint32_t site[MaxSites] = {}; int siteRole[MaxSites] = {}, siteKind[MaxSites] = {};
};
// the surface a caller draws into, from the bytes before its call (t = TailBytes bytes ending at the call):
// S_LINE the message window's, S_NAME the name window's
inline bool Has4(const unsigned char *t, unsigned char a, unsigned char b) { for (int k = 0; k + 4 <= TailBytes; k++) if (t[k] == a && t[k + 1] == b && !t[k + 2] && !t[k + 3]) return true; return false; }
inline bool Load8(const unsigned char *t, unsigned char disp) { // mov eax|ecx|edx,[esi|edi+disp8]
  for (int k = 0; k + 3 <= TailBytes; k++) if (t[k] == 0x8b && (t[k + 1] == 0x46 || t[k + 1] == 0x47 || t[k + 1] == 0x4e || t[k + 1] == 0x4f || t[k + 1] == 0x56 || t[k + 1] == 0x57) && t[k + 2] == disp) return true;
  return false;
}
inline int RoleOfTail(const unsigned char *t) {
  if (Has4(t, 0x6c, 0x03) && Has4(t, 0x68, 0x03)) return S_LINE;
  if (Load8(t, 0x24) && Load8(t, 0x20) && Load8(t, 0x1c)) return S_NAME;
  return S_NONE;
}
// a message window caller's kind. page: the character is a word read from a record (mov r16,[reg+4]); type: the pen
// [reg+90h] / [reg+94h] is loaded in the PenBytes bytes before the call (p, or null when the code starts closer)
inline bool Record16(const unsigned char *t) { for (int k = 0; k + 4 <= TailBytes; k++) if (t[k] == 0x66 && t[k + 1] == 0x8b && (t[k + 2] & 0xc0) == 0x40 && t[k + 3] == 4) return true; return false; }
inline bool Pen32(const unsigned char *p, unsigned char disp) { for (int k = 0; k + 6 <= PenBytes; k++) if (p[k] == 0x8b && (p[k + 1] & 0xc0) == 0x80 && p[k + 2] == disp && !p[k + 3] && !p[k + 4] && !p[k + 5]) return true; return false; }
inline int KindOf(int surface, const unsigned char *t, const unsigned char *p) {
  if (surface == S_NAME) return K_NAME;
  if (surface != S_LINE) return K_NONE;
  if (Record16(t)) return K_PAGE;
  if (p && Pen32(p, 0x90) && Pen32(p, 0x94)) return K_TYPE;
  return K_STRING;
}
static const char HEAD[] = "83 ec 10 68 ?? ?? ?? ?? 68 ?? ?? ?? ?? e8 ?? ?? ?? ?? 83 c4 08 85 c0 74 17 e8 ?? ?? ?? ?? 68 ?? ?? ?? ?? 68 ?? ?? ?? ?? e8 ?? ?? ?? ?? 83 c4 08 53 55 56 8d 44 24 18 57 8b 7c 24 34";
inline int Hex(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
inline bool Match(const unsigned char *b, size_t avail, const char *p) {
  size_t i = 0;
  while (*p) {
    while (*p == ' ') p++; if (!*p) break;
    if (i >= avail) return false;
    if (p[0] == '?') { p += 2; i++; continue; }
    int v = Hex(p[0]) * 16 + Hex(p[1]); p += 2;
    if (b[i] != v) return false;
    i++;
  }
  return true;
}
inline std::int32_t I32(const unsigned char *b) { return (std::int32_t)((std::uint32_t)b[0] | (std::uint32_t)b[1] << 8 | (std::uint32_t)b[2] << 16 | (std::uint32_t)b[3] << 24); }
inline Result Find(const Seg *s, int ns) {
  Result r; int heads = 0;
  for (int k = 0; k < ns; k++) for (size_t i = 0; i < s[k].n; i++)
    if (s[k].b[i] == 0x83 && Match(s[k].b + i, s[k].n - i, HEAD)) { if (!heads) r.draw = s[k].va + (std::uint32_t)i; heads++; }
  if (heads != 1) { r.why = heads ? "several character routines" : "no character routine"; r.draw = 0; return r; }
  r.hook = r.draw + HookOffset;
  bool full = false;
  for (int k = 0; k < ns; k++) for (size_t i = 0; i + 5 <= s[k].n; i++)
    if (s[k].b[i] == 0xe8 && (std::uint32_t)(s[k].va + i + 5 + (std::uint32_t)I32(s[k].b + i + 1)) == r.draw) {
      if (r.nSites < MaxSites) {
        int surface = i >= TailBytes ? RoleOfTail(s[k].b + i - TailBytes) : S_NONE;
        int kind = surface == S_NONE ? K_NONE : KindOf(surface, s[k].b + i - TailBytes, i >= PenBytes ? s[k].b + i - PenBytes : nullptr);
        r.siteKind[r.nSites] = kind;
        r.site[r.nSites++] = s[k].va + (std::uint32_t)i;
      } else full = true;
    }
  if (full) { r.why = "too many callers"; return r; }
  if (!r.nSites) { r.why = "no caller of the character routine"; return r; }
  int type = 0; std::uint32_t typeAt = 0, pageAt = 0;
  for (int i = 0; i < r.nSites; i++) { if (r.siteKind[i] == K_TYPE) { type++; typeAt = r.site[i]; } if (r.siteKind[i] == K_PAGE) pageAt = r.site[i]; }
  if (type != 1) { r.why = type ? "several typewriter callers" : "no typewriter caller"; return r; }
  for (int i = 0; i < r.nSites; i++) {
    auto dist = [](std::uint32_t a, std::uint32_t b) { return a > b ? a - b : b - a; };
    if (r.siteKind[i] == K_NAME && pageAt && dist(r.site[i], pageAt) < dist(r.site[i], typeAt)) r.siteKind[i] = K_PGNAME;
    r.siteRole[i] = r.siteKind[i] == K_TYPE ? S_LINE : r.siteKind[i] == K_NAME ? S_NAME : S_NONE;
  }
  r.ok = true; return r;
}
// the call site (its address) a return address belongs to, 0 when it is none of the routine's callers
inline std::uint32_t SiteOf(const Result &r, std::uint32_t ret) { for (int i = 0; i < r.nSites; i++) if (r.site[i] + 5 == ret) return r.site[i]; return 0; }
// the structural role of a call site (its address), S_NONE when it has none or is not a caller
inline int SiteRole(const Result &r, std::uint32_t site) { for (int i = 0; i < r.nSites; i++) if (r.site[i] == site) return r.siteRole[i]; return S_NONE; }
inline int SiteKind(const Result &r, std::uint32_t site) { for (int i = 0; i < r.nSites; i++) if (r.site[i] == site) return r.siteKind[i]; return K_NONE; }
}

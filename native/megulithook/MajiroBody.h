// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro, x86: the current message left undrawn, and where each of its characters goes (draw.engineBody,
// docs/engine-majiro-embed.md). MajiroMessage.h keeps the message the script's `proc` opcode took and hands over the string
// draw's calls. A call that draws a piece of that message onto a surface the screen shows (MajiroLayers.h) is given blanks of the
// same width, so the engine's timing and pen stay its own; the font object of the call holds the pen, the size and the ink.
//   - the speaker in front of 「　「」 stays the game's (the name switch is the player's);
//   - a message is hidden as a whole or not at all, decided when `proc` takes it;
//   - a piece on a surface nothing puts on the screen has no known place: it stays the game's, and the size is logged once;
//   - a surface with room for one row only is the speaker's plate, the game's too.
// Records (the format of BgiBody.h):
//   ToMe_DRAWRUN engine=majiro body=<message> at=<characters before this record> canvas=<w>,<h> size=<font size>
//     color=<aarrggbb> pen=<x,y,w;...> text=<UTF-8, one character a pen>
//   ToMe_DRAWRUN engine=majiro shown=<message> at= ... the same for a message the game draws itself while the reader waits (the skip key)
//   ToMe_DRAWRUN engine=majiro restored=<message>    the hide was withdrawn: the page up to that message is the game's own again
//   ToMe_DRAWRUN engine=majiro cleared=<message>     the script cleared or closed its text window
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include "MajiroMessageSig.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
#include "MajiroLayers.h"
namespace MajiroBody {
struct Cell { int x, y; char ch[2]; unsigned message; };
static std::uintptr_t Root = 0;                                 // the variable that holds the screen's surface
static volatile LONG Hide = 0;
static SRWLOCK Lock = SRWLOCK_INIT;
static std::string Text; static size_t NameEnd = 0, Cursor = 0; // the message as the script wrote it (CP932)
static std::vector<Cell> Page; static size_t Count = 0;         // what stands on the page, and how much of it is this message's
static unsigned Serial = 0; static bool Known = false, Hidden = false, Odd = false; // Known: its places are said; Hidden: and it is left undrawn
static char Blanks[16][512]; static unsigned NextBlank = 0;

inline bool Lead(char c) { unsigned char u = (unsigned char)c; return (u >= 0x81 && u <= 0x9f) || (u >= 0xe0 && u <= 0xfc); }
// the script text command makes its own font object on the screen's surface:  call <mov eax,[ROOT]; ret> ; mov [ebp or ebx+44h],eax
inline std::uintptr_t FindRoot(const unsigned char *image, std::uintptr_t base, size_t lo, size_t hi, size_t size) {
  std::uintptr_t one = 0;
  for (size_t i = lo; i + 8 <= hi; i++) {
    if (image[i] != 0xe8 || image[i + 5] != 0x89 || (image[i + 6] != 0x45 && image[i + 6] != 0x43) || image[i + 7] != 0x44) continue;
    std::int32_t rel; std::memcpy(&rel, image + i + 1, 4);
    const std::ptrdiff_t fn = (std::ptrdiff_t)i + 5 + rel;
    if (fn < (std::ptrdiff_t)lo || (size_t)fn + 6 > hi || image[fn] != 0xa1 || image[fn + 5] != 0xc3) continue;
    std::uint32_t at; std::memcpy(&at, image + fn + 1, 4);
    if (at < base || at - base + 4 > size || (one && one != at)) return 0;
    one = at;
  }
  return one;
}
static bool Screen(int *w, int *h) {
  __try {
    const int *s = *(const int *const *)Root; if (!s) return false;
    *w = s[0]; *h = s[1];
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  return *w >= 320 && *w <= 8192 && *h >= 240 && *h <= 8192;
}
// the speaker's part of a message: everything in front of an opening bracket after a full-width space, on the first row
inline size_t NameOf(const std::string &s) {
  for (size_t i = 0; i < s.size() && i <= 40; i += Lead(s[i]) ? 2 : 1) {
    if ((unsigned char)s[i] < 0x20) return 0;
    const unsigned char *p = (const unsigned char *)s.data() + i;
    if (i && i + 4 <= s.size() && p[0] == 0x81 && p[1] == 0x40 && p[2] == 0x81 && (p[3] == 0x75 || p[3] == 0x77 || p[3] == 0x69)) return i;
  }
  return 0;
}
// every character of it can be drawn by the reader, and it fits a page
inline bool Whole(const std::string &s) {
  size_t n = 0;
  for (size_t i = 0; i < s.size(); n++) {
    const int bytes = Lead(s[i]) ? 2 : 1;
    if ((unsigned char)s[i] >= 0x20 && (i + bytes > s.size() || !EngineBody::Readable(s.data() + i, bytes))) return false;
    i += bytes;
  }
  return n < 2000;
}
/* What the string draw was asked to paint and did not: the font object as it was (pen, size, ink), the surface, the piece. When the hide is
   withdrawn the game's own draw is called with it again, on the game's thread. */
struct Kept { unsigned char font[0x80]; std::uintptr_t dest; int w, h; std::string piece; std::uintptr_t flags; };
static std::vector<Kept> Left; static volatile LONG Owed = 0; static volatile DWORD Thread = 0;
static std::uintptr_t Draw = 0;                                 // the string draw itself
static bool ByRow = false;                                      // a later build: proc comes back for every row
static volatile bool Returning = false;                         // it is called from here: no text for the host, nothing to hide
static void Forget() { Left.clear(); InterlockedExchange(&Owed, 0); }
static bool KeepRaw(const std::uintptr_t *stack, Kept *k) {
  __try { std::memcpy(k->font, (const void *)stack[1], sizeof k->font); k->dest = stack[2]; k->w = ((const int *)stack[2])[0]; k->h = ((const int *)stack[2])[1]; k->flags = stack[5]; return true; }
  __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static void Keep(const std::uintptr_t *stack, const char *piece) {
  Kept k{}; if (!Draw || Left.size() >= 400 || !KeepRaw(stack, &k)) return;
  k.piece = piece; Thread = GetCurrentThreadId(); Left.push_back(k); InterlockedExchange(&Owed, 1);
}
static bool Paint(Kept &k, const char *piece) {
  __try {
    if (((const int *)k.dest)[0] != k.w || ((const int *)k.dest)[1] != k.h) return false; // the surface is gone
    int rect[8] = {};
    ((int(__cdecl *)(void *, std::uintptr_t, const char *, void *, std::uintptr_t))Draw)(k.font, k.dest, piece, rect, k.flags);
    return true;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static BOOL CALLBACK Refresh(HWND window, LPARAM) { InvalidateRect(window, nullptr, FALSE); return TRUE; }
static void __cdecl GiveBack() {
  std::vector<Kept> page; unsigned upto = 0;
  AcquireSRWLockExclusive(&Lock);
  if (Owed && !(Hide && host_connected)) { page.swap(Left); Forget(); Hidden = Known = false; upto = Serial; Page.clear(); Count = 0; }
  ReleaseSRWLockExclusive(&Lock);
  if (page.empty()) return;
  Returning = true; bool any = false; for (Kept &k : page) any |= Paint(k, k.piece.c_str()); Returning = false;
  std::uintptr_t last = 0; for (Kept &k : page) if (k.dest != last) MajiroLayers::Redraw(last = k.dest);
  if (any) EnumThreadWindows(Thread, Refresh, 0);
  Msg::Log("ToMe_DRAWRUN engine=majiro restored=%u", upto);
}
// from the thread that reads the control file
static void Return() { if (Owed && !(Hide && host_connected)) EngineBody::OnGameThread(Thread, GiveBack); }
/* `proc` took a message. The later builds come back for every row with what is left of it (the speaker or a row taken off its front): that is
   the same message going on */
static void Message(const char *text) {
  AcquireSRWLockExclusive(&Lock);
  int w, h; const size_t n = std::strlen(text);
  if (ByRow && n && Cursor < Text.size() && n <= Text.size() - Cursor && !Text.compare(Text.size() - n, n, text)) { Cursor = Text.size() - n; ReleaseSRWLockExclusive(&Lock); return; }
  Text = text; NameEnd = NameOf(Text); Cursor = Count = 0; Serial++;
  Known = (Hide || EngineBody::Waits) && Root && Whole(Text) && Screen(&w, &h); Hidden = Known && Hide;
  ReleaseSRWLockExclusive(&Lock);
}
// where in the message this piece stands: after the last one. An option or a log row that repeats some of its words comes when the
// message is through, so it is not found here and stays the game's
inline size_t Where(const char *piece, size_t n) {
  for (size_t i = Cursor; i + n <= Text.size(); i += Lead(Text[i]) ? 2 : 1)
    if (!std::memcmp(Text.data() + i, piece, n)) return i;
  return std::string::npos;
}
struct Pen { int x, y, size, half, ink, w, h; };
static bool Capture(const std::uintptr_t *stack, Pen *p, char (&piece)[384]) {
  __try {
    const int *font = (const int *)stack[1], *dest = (const int *)stack[2]; const char *s = (const char *)stack[3];
    if (!font || !dest || !s) return false;
    *p = {font[18], font[19], font[10], font[11], font[13], dest[0], dest[1]};
    size_t n = 0; while (n < sizeof piece - 1 && s[n]) { piece[n] = s[n]; n++; }
    piece[n] = 0; return n && !s[n];
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
// the pen as a point of the screen. A build whose sprites are not known has only the surface of the screen's size
static bool OnScreen(const std::uintptr_t *stack, Pen *p) {
  int w, h; if (!Screen(&w, &h)) return false;
  bool placed = p->w == w && p->h == h;
  __try { if (MajiroLayers::Known.list) placed = (placed || p->h * 2 >= p->size * 5) && MajiroLayers::Place(stack[2], *(const std::uintptr_t *)Root, &p->x, &p->y); }
  __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  if (!placed || p->x < 0 || p->y < 0 || p->x >= w || p->y >= h) return false;
  p->w = w; p->h = h; return true;
}
static std::string Utf8(const wchar_t *w, int n) { char u[16]; int m = WideCharToMultiByte(CP_UTF8, 0, w, n, u, sizeof u, nullptr, nullptr); return m > 0 ? std::string(u, m) : std::string(" "); }
static void Say(const char *piece, const Pen &p) {
  const int color = 0xff000000 | (p.ink & 255) << 16 | (p.ink & 0xff00) | (p.ink >> 16 & 255);
  int x = p.x;
  for (size_t i = 0; piece[i];) {
    char head[160]; sprintf_s(head, "ToMe_DRAWRUN engine=majiro %s=%u at=%u canvas=%d,%d size=%d color=%08x pen=", Hidden ? "body" : "shown", Serial, (unsigned)Count, p.w, p.h, p.size, color);
    std::string pens, text;
    for (int k = 0; k < 16 && piece[i]; k++) {
      const int bytes = Lead(piece[i]) ? 2 : 1; wchar_t w[2]; int n = MultiByteToWideChar(932, 0, piece + i, bytes, w, 2);
      const int wide = bytes == 2 ? p.size : p.half; char pen[48];
      sprintf_s(pen, "%s%d,%d,%d", k ? ";" : "", x, p.y, wide); pens += pen; text += n > 0 ? Utf8(w, n) : std::string(" ");
      Page.push_back({x, p.y, {piece[i], bytes == 2 ? piece[i + 1] : (char)0}, Serial}); Count++; x += wide; i += bytes;
    }
    Msg::Log("%s%s text=%s", head, pens.c_str(), text.c_str());
  }
}
static void Leave() {
  if (!Page.empty()) Msg::Log("ToMe_DRAWRUN engine=majiro cleared=%u", Page.back().message);
  Page.clear(); Count = 0; Forget();
}
// the same characters in the same place: the page is painted again
static bool Again(const char *piece, const Pen &p) {
  for (size_t c = 0; c < Page.size(); c++) {
    if (Page[c].x != p.x || Page[c].y != p.y) continue;
    size_t i = 0;
    for (; piece[i] && c < Page.size() && Page[c].y == p.y && Page[c].ch[0] == piece[i] && Page[c].ch[1] == (Lead(piece[i]) ? piece[i + 1] : 0); c++) i += Lead(piece[i]) ? 2 : 1;
    return !piece[i];
  }
  return false;
}
// something else standing in its place means the page was turned without a word
static bool Taken(const Pen &p) { for (const Cell &c : Page) if (c.x == p.x && c.y == p.y) return true; return false; }
// one call of the string draw, its stack as the hook sees it; `own` = the call inside proc. true = the piece is not drawn
static bool Take(std::uintptr_t *stack, bool own) {
  Pen p; char piece[384];
  if (Returning || !(Hide || EngineBody::Waits) || !Capture(stack, &p, piece)) return false;
  const size_t n = std::strlen(piece);
  if (!own && n < 2) return false;
  const int sw = p.w, sh = p.h; const bool screen = OnScreen(stack, &p); bool taken = false;
  AcquireSRWLockExclusive(&Lock);
  const bool again = Known && Again(piece, p);
  size_t at = Known && !again ? Where(piece, n) : std::string::npos;
  if (ByRow && own && Known && !again && at == std::string::npos && Cursor + n <= Text.size()) at = Cursor; // a row proc has rewritten (「@」 and the like) is still the message's
  if (again || at != std::string::npos) {
    if (!again) Cursor = at + n;
    char *blank = Blanks[NextBlank % 16];
    if (!screen && !Odd) { Odd = true; Msg::Log("ToMe_DRAWRUN engine=majiro body off: the message is drawn on a %dx%d surface", sw, sh); }
    if ((again || at + n > NameEnd) && screen && p.size >= 8 && p.size <= 200 && Page.size() + n < 2000 && MajiroMessageSig::Blank(piece, blank, sizeof Blanks[0])) {
      if (!again) { if (Taken(p)) Leave(); Say(piece, p); }
      if (Hidden) { if (!again) Keep(stack, piece); NextBlank++; stack[3] = (std::uintptr_t)blank; taken = true; }
    }
  }
  ReleaseSRWLockExclusive(&Lock);
  return taken;
}
// a new bridge: it knows nothing of the page, and the message on it is not hidden any more
static void Renew() {
  AcquireSRWLockExclusive(&Lock);
  Page.clear(); Forget(); Text.clear(); NameEnd = Cursor = Count = 0; Known = Hidden = false;
  ReleaseSRWLockExclusive(&Lock);
}
// the script cleared or closed its text window; a message painted again after it is said again
static void Clear() {
  AcquireSRWLockExclusive(&Lock);
  Leave(); Cursor = 0;
  ReleaseSRWLockExclusive(&Lock);
}
}

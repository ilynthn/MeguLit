// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro, x86: the current message left undrawn, and where each of its characters goes (draw.engineBody,
// docs/engine-majiro-embed.md). MajiroMessage.h keeps the message the script's `proc` opcode took and hands over the string
// draw's calls. A call that draws a piece of that message onto a surface the screen shows (MajiroLayers.h) is given blanks of the
// same width, so the engine's timing and pen stay its own; the font object of the call holds the pen, the size and the ink.
//   - the speaker in front of 「　「」 stays the game's (the name switch is the player's);
//   - a message is hidden as a whole or not at all, decided when `proc` takes it;
//   - a piece on a surface nothing puts on the screen has no known place: it stays the game's, and the size is logged once;
//   - a surface the scripts copy onto a shown one (outline, shadow, typing) is drawn as always; what is left out is the copy
//     (OnCopy / OnChange): the shown page gets its own picture back and the copied one is kept, so it can return pixel for pixel;
//   - a message of before in another place is a row of the backlog, and so is what `proc` draws in the same breath: the game's;
//   - a message drawn on a page that is not shown yet, or not in its place yet (the first line of a scene, the line drawn anew when the
//     player leaves the backlog), is the game's until the page has settled, and is taken over there with the others of that page (Settle);
//   - from the first hide on the page is followed while the game draws it too, so the line standing there is left out at once when the hide
//     comes back (EngineBodyStanding.h);
//   - a surface with room for one row only is the speaker's plate, the game's too.
// Records (the format of BgiBody.h):
//   ToMe_DRAWRUN engine=majiro body=<message> at=<characters before this record> canvas=<w>,<h> size=<font size>
//     color=<aarrggbb> pen=<x,y,w;...> text=<UTF-8, one character a pen>
//   ToMe_DRAWRUN engine=majiro shown=<message> at= ... the same for a message the game draws itself while the reader waits (the skip key)
//   ToMe_DRAWRUN engine=majiro restored=<message>    the hide was withdrawn: the page up to that message is the game's own again
//   ToMe_DRAWRUN engine=majiro cleared=<message>     the script cleared its text window
//   ToMe_DRAWRUN engine=majiro window=0|1            its text window left the screen with the page on it, or is back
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
#include "EngineBodyStanding.h"
#include "MajiroLayers.h"
namespace MajiroBody {
using EngineBody::Box; using EngineBody::Meet; using EngineBody::Patch;
// surface: the page it was drawn on, and its place there; to: the page that one is copied to, that far; 0 = it is shown itself. hidden: left out now
struct Cell { int x, y; char ch[2]; unsigned message; std::uintptr_t surface; int sx, sy, w, h; std::uintptr_t to; int dx, dy; bool hidden; };
static std::uintptr_t Root = 0;                                 // the variable that holds the screen's surface
static volatile LONG Hide = 0;
static SRWLOCK Lock = SRWLOCK_INIT;
static std::string Text; static size_t NameEnd = 0, Cursor = 0; // the message as the script wrote it (CP932)
static std::vector<Cell> Page; static size_t Count = 0;         // what stands on the page, and how much of it is this message's
static unsigned Serial = 0; static bool Known = false, Hidden = false, Odd = false; // Known: its places are said; Hidden: and it is left undrawn
struct Past { std::string text; int x, y; };                     // the messages of this session, where each began
static std::vector<Past> Said; static bool Begun = false; static DWORD LogAt = 0;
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
struct Kept { unsigned char font[0x80]; std::uintptr_t dest; int w, h; std::string piece; std::uintptr_t flags; int wide; };
static std::vector<Kept> Left; static volatile LONG Owed = 0; static volatile DWORD Thread = 0;
static std::uintptr_t Draw = 0;                                 // the string draw itself
static std::uintptr_t Measure = 0;                              // the engine's own: how wide its font makes a string
static bool ByRow = false;                                      // a later build: proc comes back for every row
static volatile bool Returning = false;                         // it is called from here: no text for the host, nothing to hide
static bool KeepRaw(const std::uintptr_t *stack, Kept *k) {
  __try { std::memcpy(k->font, (const void *)stack[1], sizeof k->font); k->dest = stack[2]; k->w = ((const int *)stack[2])[0]; k->h = ((const int *)stack[2])[1]; k->flags = stack[5]; return true; }
  __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
static void Keep(const std::uintptr_t *stack, const char *piece, int wide) {
  Kept k{}; if (!Draw || Left.size() >= 400 || !KeepRaw(stack, &k)) return;
  k.piece = piece; k.wide = wide; Thread = GetCurrentThreadId(); Left.push_back(k); InterlockedExchange(&Owed, 1);
}
static bool Paint(Kept &k, const char *piece) {
  __try {
    if (((const int *)k.dest)[0] != k.w || ((const int *)k.dest)[1] != k.h) return false; // the surface is gone
    int rect[8] = {};
    ((int(__cdecl *)(void *, std::uintptr_t, const char *, void *, std::uintptr_t))Draw)(k.font, k.dest, piece, rect, k.flags);
    return true;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
}
/* The copies of a page that holds a line of the message, and the pieces drawn on a shown page itself (EngineBodyStanding.h) */
static std::vector<Patch> Copied; static Patch Coming{}, Half{}; static bool Going = false, Halved = false; // Half: its text is being drawn just now
struct Plain { std::uintptr_t surface; Box at; };               // the game's own pieces on such a page (the speaker)
static std::vector<Plain> Own;
static EngineBody::Records Told{"majiro"};
static bool Away = false;                                       // the engine put its text window away (CONSOLE_OFF) with the page on it
static void Back() { if (Away) { Away = false; Msg::Log("ToMe_DRAWRUN engine=majiro window=1"); } }
static volatile LONG Follow = 0, Shows = 0, Repeat = 0; static int Tries = 0; // Shows: the game draws a page we know
// a new patch, over the ones it covers
static void Add(Patch &&n, std::vector<Patch> &all = Copied) {
  for (size_t i = all.size(); i-- > 0;) { const Patch &o = all[i]; if (o.page == n.page && o.at.x >= n.at.x && o.at.y >= n.at.y && o.at.x + o.at.w <= n.at.x + n.at.w && o.at.y + o.at.h <= n.at.y + n.at.h) all.erase(all.begin() + i); }
  if (all.size() < 3000) all.push_back(std::move(n));
}
/* A message whose place is not known while it is drawn: its pieces with their pictures, and the copies of them (LateCopies). `Later`: this
   message is such a one; `Doubt`: it may be a row of the backlog, so only the place of the dialogue proves it is not */
struct Late { std::uintptr_t surface; int px, py, size, half, ink; std::string piece; std::vector<int> widths; int wide; Patch patch; std::string text; unsigned message; };
static std::vector<Late> Waiting; static std::vector<Patch> LateCopies; static bool Later = false, Doubt = false, HalfLate = false, GoingLate = false;
// Carry: the message before this one still waits; Joining: a page taken over late stands there as the game drew it, until TakeBack leaves all of it out
static bool Carry = false, Joining = false;
static volatile LONG Due = 0; static int LateX = -1, LateY = -1, Looks = 0;
static Box Place(const Late &l) { return {l.px, l.py, l.wide, l.size}; }
static bool Pixels(std::uintptr_t page, EngineBody::Plane *to) {
  __try {
    const int *p = (const int *)page; const int span = p[2] < 0 ? -p[2] : p[2];
    *to = {*(unsigned char *const *)(page + MajiroLayers::Known.alpha + 0xc), p[2], p[0], p[1], p[0] > 0 ? span / p[0] : 0}; return to->bits != nullptr;
  } __except (EXCEPTION_EXECUTE_HANDLER) { *to = {}; return false; }
}
static std::uintptr_t AlphaOf(std::uintptr_t page) { __try { return *(const std::uintptr_t *)(page + MajiroLayers::Known.alpha); } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; } }
static bool Look(std::uintptr_t page, EngineBody::Surface *to) {
  *to = {}; if (!MajiroLayers::Known.alpha || !page || !Pixels(page, &to->plane[0])) return false;
  if (const auto alpha = AlphaOf(page)) if (!Pixels(alpha, &to->plane[1])) to->plane[1] = {};
  return true;
}
static bool SameSize(std::uintptr_t page, int w, int h) { __try { const int *p = (const int *)page; return p[0] == w && p[1] == h; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Follows() { if (Hide) InterlockedExchange(&Follow, 1); return Hide || EngineBody::Waits || Follow && MajiroLayers::Known.alpha; }
static void Forget() { Left.clear(); Copied.clear(); Told.rows.clear(); Going = Halved = Joining = false; Tries = 0; InterlockedExchange(&Owed, 0); InterlockedExchange(&Shows, 0); InterlockedExchange(&Repeat, 0); }
static bool Start(Patch *p, std::uintptr_t page, const Box &at) {
  EngineBody::Surface s; *p = Patch{}; if (!Look(page, &s)) return false;
  p->page = page; p->w = s.plane[0].w; p->h = s.plane[0].h; p->at = at; if (!EngineBody::Read(s, at, p->under)) return false;
  EngineBody::Clean(Copied, p); EngineBody::Clean(LateCopies, p); return true;
}
static bool End(Patch *p) { EngineBody::Surface s; return Look(p->page, &s) && s.plane[0].w == p->w && s.plane[0].h == p->h && EngineBody::Read(s, p->at, p->text); }
// a piece on a shown page: with the shadow its script may give it
static Box Around(std::uintptr_t page, int x, int y, int wide, int size) { EngineBody::Surface s; const int m = size / 4 + 2; return Look(page, &s) ? EngineBody::Clip(s.plane[0], {x - m, y - m, wide + 2 * m, size + 2 * m}) : Box{}; }
static void Drop() {
  if (!Doubt) for (const Late &l : Waiting) if (Own.size() < 300) Own.push_back({l.surface, Place(l)}); // it stays the game's
  if (HalfLate) Halved = HalfLate = false;
  if (GoingLate) Going = GoingLate = false;
  Waiting.clear(); LateCopies.clear(); Later = Doubt = Carry = false; Looks = 0; LateX = LateY = -1; InterlockedExchange(&Due, 0);
}
static void Finish() {
  if (Halved && End(&Half)) { if (!HalfLate) Add(std::move(Half)); else if (!Waiting.empty()) Waiting.back().patch = std::move(Half); }
  Halved = HalfLate = false;
}
static void OnCopy(std::uintptr_t from, const int *src, std::uintptr_t to, const int *dst) {
  if (Returning || Page.empty() && Waiting.empty() && !Going) return;
  AcquireSRWLockExclusive(&Lock); Going = GoingLate = false;
  const Box s{src[0], src[1], src[2], src[3]}; bool text = false, hidden = false; std::vector<Box> shown;
  for (const Cell &c : Page) if (c.surface == from && c.to == to && std::abs(dst[0] - src[0] - c.dx) <= 8 && std::abs(dst[1] - src[1] - c.dy) <= 8 && Meet(s, {c.sx, c.sy, c.w, c.h})) {
    text = true; if (c.hidden) hidden = true; else shown.push_back({c.sx - 2 + dst[0] - src[0], c.sy - 2 + dst[1] - src[1], c.w + 4, c.h + 4});
  }
  if (text && Start(&Coming, to, {dst[0], dst[1], src[2], src[3]})) {
    for (const Plain &p : Own) if (p.surface == from && Meet(s, p.at)) Coming.keep.push_back({p.at.x + dst[0] - src[0], p.at.y + dst[1] - src[1], p.at.w, p.at.h});
    Coming.left = hidden && Hide && host_connected; if (Coming.left) Coming.also.swap(shown);
    Going = true;
  }
  else if (!text) {
    bool late = false; for (const Late &l : Waiting) late |= l.surface == from && Meet(s, Place(l));
    if (late && Start(&Coming, to, {dst[0], dst[1], src[2], src[3]})) {
      for (const Plain &p : Own) if (p.surface == from && Meet(s, p.at)) Coming.keep.push_back({p.at.x + dst[0] - src[0], p.at.y + dst[1] - src[1], p.at.w, p.at.h});
      Coming.left = false; Going = GoingLate = true;
    }
  }
  ReleaseSRWLockExclusive(&Lock);
}
static void OnChange(std::uintptr_t page, const int *rect) {
  if (!Going || page != Coming.page || !rect || rect[0] != Coming.at.x || rect[1] != Coming.at.y) return;
  AcquireSRWLockExclusive(&Lock); EngineBody::Surface s;
  if (Going && End(&Coming) && Look(page, &s)) {
    if (Coming.left) { EngineBody::Write(s, Coming.at, Coming.under); for (const Box &k : Coming.keep) EngineBody::Write(s, Coming.at, Coming.text, &k); for (const Box &k : Coming.also) EngineBody::Write(s, Coming.at, Coming.text, &k); InterlockedExchange(&Owed, 1); }
    if (GoingLate) Add(std::move(Coming), LateCopies); else Add(std::move(Coming));
    GoingLate = false; Thread = GetCurrentThreadId();
  }
  Going = false;
  ReleaseSRWLockExclusive(&Lock);
}
static BOOL CALLBACK Refresh(HWND window, LPARAM) { InvalidateRect(window, nullptr, FALSE); return TRUE; }
static void Changed(const Patch &p) { int rect[4] = {p.at.x, p.at.y, p.at.w, p.at.h}; if (MajiroLayers::ChangeOriginal) MajiroLayers::ChangeOriginal(p.page, rect); else MajiroLayers::Redraw(p.page); }
static void __cdecl GiveBack() {
  std::vector<Kept> page; std::vector<Box> changed; bool any = false; unsigned upto = 0;
  AcquireSRWLockExclusive(&Lock);
  if (Owed && !(Hide && host_connected)) {
    page.swap(Left); InterlockedExchange(&Owed, 0); InterlockedExchange(&Shows, 1); InterlockedExchange(&Repeat, 0); Hidden = Joining = false; Tries = 0; upto = Serial; for (Cell &c : Page) c.hidden = false;
    Returning = true;
    for (Patch &c : Copied) if (EngineBody::PutOn(c, Look)) { any = true; Changed(c); }
    for (Kept &k : page) {
      const int *font = (const int *)k.font; Patch p; const bool under = SameSize(k.dest, k.w, k.h) && Start(&p, k.dest, Around(k.dest, font[18], font[19], k.wide, font[10]));
      if (Paint(k, k.piece.c_str())) { any = true; if (under && End(&p)) Add(std::move(p)); }
    }
    Returning = false;
  }
  ReleaseSRWLockExclusive(&Lock);
  if (!upto) return;
  std::uintptr_t last = 0; for (Kept &k : page) if (k.dest != last) MajiroLayers::Redraw(last = k.dest);
  if (any) EnumThreadWindows(Thread, Refresh, 0);
  Msg::Log("ToMe_DRAWRUN engine=majiro restored=%u", upto);
}
/* the picture of every character the game drew is known, so it can be taken off. A page taken over late (Joining) has been followed since it was
   drawn: a character of it that nothing copied to the shown page yet is not on the screen, and its copy is left out when it comes. Waiting for
   that one, the first line of a game stood there in the game's own letters until it was typed out (2026-12-25, a Majiro game, cloud run) */
static bool Covered() {
  for (const Cell &c : Page) {
    if (c.hidden) continue;
    const std::uintptr_t on = c.to ? c.to : c.surface; const int x = c.sx + (c.to ? c.dx : 0) + c.w / 2, y = c.sy + (c.to ? c.dy : 0) + c.h / 2; size_t i = 0;
    while (i < Copied.size() && !(Copied[i].page == on && EngineBody::Inside(Copied[i].at, x, y))) i++;
    if (i == Copied.size() && !(Joining && c.to)) return false;
  }
  return !Page.empty() && !Copied.empty();
}
/* the hide is on again and the game's own line stands there: it is left out now, not from the next one on. While it is still being typed its
   last copy may be missing, so it is looked at again for three seconds (Look every 30 ms) */
static void __cdecl TakeBack() {
  bool taken = false;
  AcquireSRWLockExclusive(&Lock);
  if (Shows && Hide && host_connected) {
    Finish();
    if (!Covered()) { if (++Tries > 100) InterlockedExchange(&Shows, 0); }
    else {
      InterlockedExchange(&Shows, 0);
      if (EngineBody::TakeOff(Copied, Look)) {
        for (Cell &c : Page) c.hidden = true;
        Hidden = Known; taken = true; InterlockedExchange(&Owed, 1); InterlockedExchange(&Repeat, 0); Told.again();
        Returning = true; for (const Patch &p : Copied) Changed(p); Returning = false;
      }
    }
    if (!Shows) Joining = false;
  }
  ReleaseSRWLockExclusive(&Lock);
  if (taken) EnumThreadWindows(Thread, Refresh, 0);
}
static void __cdecl Settle();
static void __cdecl SettleHome();
// something of the game's stands there that is to be left out, or will be as soon as the skip key is let go: the next look comes soon
static bool Soon() { return EngineBody::Waits || Hide && (Shows || Due); }
// from the thread that reads the control file
static void Return() {
  if (!(Hide && host_connected)) {
    static bool said = false; // the game's thread takes no message (seen in the cloud: up to 2.7 s, with no frame either): it is asked again
    if (!Owed || EngineBody::OnGameThread(Thread, GiveBack)) said = false; else if (!said) { said = true; Msg::Log("ToMe_DRAWRUN engine=majiro body waits: the game takes no message"); }
    return;
  }
  // a page that stands elsewhere has to stay there from one look to the next, a quarter of a second: it may be sliding in
  static DWORD steady = 0; const DWORD now = GetTickCount(); const bool full = now - steady >= 250; if (full) steady = now;
  if (Due) EngineBody::OnGameThread(Thread, full ? Settle : SettleHome);
  if (Shows) EngineBody::OnGameThread(Thread, TakeBack);
  if (!InterlockedExchange(&Repeat, 0)) return;
  AcquireSRWLockExclusive(&Lock); if (Owed) { Told.again(); if (Away) Msg::Log("ToMe_DRAWRUN engine=majiro window=0"); } ReleaseSRWLockExclusive(&Lock);
}
/* `proc` took a message. The later builds come back for every row with what is left of it (the speaker or a row taken off its front): that is
   the same message going on. All of it once more is the message drawn anew */
static void Message(const char *text) {
  AcquireSRWLockExclusive(&Lock);
  int w, h; const size_t n = std::strlen(text);
  if (ByRow && n && n < Text.size() && Cursor < Text.size() && n <= Text.size() - Cursor && !Text.compare(Text.size() - n, n, text)) { Cursor = Text.size() - n; ReleaseSRWLockExclusive(&Lock); return; }
  bool more = !Waiting.empty() && Waiting.size() < 24; for (const Late &l : Waiting) more &= l.text != text; // else the page is drawn anew
  if (more) Carry = true; else Drop();
  Text = text; NameEnd = NameOf(Text); Cursor = Count = 0; Serial++; Begun = false;
  Known = Follows() && Root && Whole(Text) && Screen(&w, &h); Hidden = Known && Hide && !(Joining && Shows);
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
// how far the engine moves on after each character of a piece; on the game's thread, before it draws. -> the whole of it
static int Widths[384];
static int Spread(const void *font, const char *piece, const Pen &p) {
  int all = 0;
  for (size_t i = 0, n = 0; piece[i]; n++) {
    const int bytes = Lead(piece[i]) && piece[i + 1] ? 2 : 1; int box[2] = {}; char one[3] = {piece[i], bytes == 2 ? piece[i + 1] : (char)0, 0};
    __try { if (Measure) ((void(__cdecl *)(const void *, const char *, int, int *))Measure)(font, one, 0, box); } __except (EXCEPTION_EXECUTE_HANDLER) { box[0] = 0; }
    all += Widths[n] = box[0] > 0 && box[0] <= p.size * 2 ? box[0] : bytes == 2 ? p.size : p.half; i += bytes;
  }
  return all;
}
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
static bool Plate(const Pen &p) { int w, h; return MajiroLayers::Known.list && p.h * 2 < p.size * 5 && !(Screen(&w, &h) && p.w == w && p.h == h); }
static bool OnScreen(const std::uintptr_t *stack, Pen *p, const MajiroLayers::Copy **copied) {
  int w, h; *copied = nullptr; if (!Screen(&w, &h)) return false;
  bool placed = p->w == w && p->h == h;
  __try { if (MajiroLayers::Known.list) placed = MajiroLayers::Place(stack[2], *(const std::uintptr_t *)Root, &p->x, &p->y, copied); }
  __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  if (!placed || p->x < 0 || p->y < 0 || p->x >= w || p->y >= h) return false;
  p->w = w; p->h = h; return true;
}
static std::string Utf8(const wchar_t *w, int n) { char u[16]; int m = WideCharToMultiByte(CP_UTF8, 0, w, n, u, sizeof u, nullptr, nullptr); return m > 0 ? std::string(u, m) : std::string(" "); }
static void Say(const char *piece, const int *widths, const Pen &p, std::uintptr_t surface, int sx, int sy, const MajiroLayers::Copy *by) {
  const int color = 0xff000000 | (p.ink & 255) << 16 | (p.ink & 0xff00) | (p.ink >> 16 & 255);
  const char *kind = Hidden ? "body" : EngineBody::Waits ? "shown" : nullptr; int x = p.x;
  if (!Hidden) { InterlockedExchange(&Shows, 1); Tries = 0; Thread = GetCurrentThreadId(); }
  for (size_t i = 0, at = 0; piece[i];) {
    char head[120]; sprintf_s(head, "at=%u canvas=%d,%d size=%d color=%08x pen=", (unsigned)Count, p.w, p.h, p.size, color);
    std::string pens, text;
    for (int k = 0; k < 16 && piece[i]; k++) {
      const int bytes = Lead(piece[i]) ? 2 : 1; wchar_t w[2]; int n = MultiByteToWideChar(932, 0, piece + i, bytes, w, 2);
      const int wide = widths[at++]; char pen[48];
      sprintf_s(pen, "%s%d,%d,%d", k ? ";" : "", x, p.y, wide); pens += pen; text += n > 0 ? Utf8(w, n) : std::string(" ");
      Page.push_back({x, p.y, {piece[i], bytes == 2 ? piece[i + 1] : (char)0}, Serial, surface, sx + x - p.x, sy, wide, p.size, by ? by->to : 0, by ? by->dx : 0, by ? by->dy : 0, Hidden}); Count++; x += wide; i += bytes;
    }
    Told.say(kind, Serial, false, head + pens + " text=" + text);
  }
  Back();
}
static void Leave() {
  if (!Page.empty()) Msg::Log("ToMe_DRAWRUN engine=majiro cleared=%u", Page.back().message);
  Page.clear(); Own.clear(); Count = 0; Forget();
}
static void Other(std::uintptr_t surface, int x, int y, const Pen &p, int wide) { if (Own.size() < 300) Own.push_back({surface, {x - 2, y - 2, wide + 4, p.size + 4}}); }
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
/* A game that draws its backlog through `proc` as well: every row is a message that was here before, now in another place. The speaker may be
   joined to it there. What was never seen (from before the hide) comes together with rows that were. */
static bool Logged(const Pen &p) {
  const DWORD now = GetTickCount(); bool log = false, seen = false;
  for (size_t i = Said.size(); i-- > 0 && !(seen && !log);) {
    const Past &o = Said[i]; const size_t n = o.text.size();
    if (n < 4 || n > Text.size() || Text.compare(Text.size() - n, n, o.text)) continue;
    seen = true; log = o.x != p.x || o.y != p.y;
  }
  for (size_t i = Said.size(); log && i-- > 0 && i + 4 >= Said.size();) log = Said[i].x != p.x || Said[i].y != p.y;  // where the dialogue stands now: the line is simply said once more
  if (!seen && LogAt && now - LogAt < 150) log = true;
  if (log) { LogAt = now ? now : 1; return true; }
  Begun = true; if (Said.size() >= 600) Said.erase(Said.begin(), Said.begin() + 200);
  Said.push_back({Text, p.x, p.y}); return false;
}
// a piece the game draws for now: kept with its picture until its page has settled
static bool Wait(const std::uintptr_t *stack, const char *piece, size_t n, int wide, int px, int py, const Pen &p) {
  size_t at = Where(piece, n); if (at == std::string::npos && ByRow && Cursor + n <= Text.size()) at = Cursor;
  if (at == std::string::npos) return false;
  Cursor = at + n; if (Cursor <= NameEnd) return false;
  if (p.size < 8 || p.size > 200 || Waiting.size() >= 200 || !Start(&Half, stack[2], Around(stack[2], px, py, wide, p.size))) { Drop(); return false; }
  const Box mine{px, py, wide, p.size}; for (size_t i = Own.size(); i-- > 0;) if (Own[i].surface == stack[2] && Meet(Own[i].at, mine)) Own.erase(Own.begin() + i);
  Waiting.push_back({stack[2], px, py, p.size, p.half, p.ink, piece, std::vector<int>(Widths, Widths + n), wide, {}, Text, Serial}); Halved = HalfLate = true; Looks = 0; Thread = GetCurrentThreadId(); InterlockedExchange(&Due, 1); return true;
}
// one of the last lines stood here
static bool Home(const Pen &p) { for (size_t i = Said.size(); i-- > 0 && i + 4 >= Said.size();) if (Said[i].x == p.x && Said[i].y == p.y) return true; return false; }
/* Where the page stands now: at the place of the last lines at once, elsewhere (not `now`) when it stayed there from one look to the next. Its
   messages are then ones the game drew itself, and TakeBack leaves them out. false = not yet. The lock is held */
static bool Settled(bool now) {
  Finish(); std::vector<Pen> pens; std::vector<const MajiroLayers::Copy *> copies;
  for (const Late &l : Waiting) {
    std::uintptr_t stack[3] = {0, 0, l.surface}; const MajiroLayers::Copy *by; int w, h; Pen p{l.px, l.py, l.size, l.half, l.ink, 0, 0}; if (Screen(&w, &h) && SameSize(l.surface, w, h)) { p.w = w; p.h = h; }
    if (!OnScreen(stack, &p, &by)) break;
    copies.push_back(by); pens.push_back(p);
  }
  const bool shown = !pens.empty() && pens.size() == Waiting.size(), home = shown && Home(pens[0]);
  if (now && !home) return false;
  const bool stays = home || shown && pens[0].x == LateX && pens[0].y == LateY;
  LateX = shown ? pens[0].x : -1; LateY = shown ? pens[0].y : -1;
  if (++Looks > 40) { Msg::Log("ToMe_DRAWRUN engine=majiro body late: its page never settled"); Drop(); return true; }
  if (!stays) return false;
  std::vector<Late> page; page.swap(Waiting); std::vector<Patch> shownBy; shownBy.swap(LateCopies); const bool doubt = Doubt; const DWORD log = LogAt; Drop();
  const std::string text = Text; const unsigned serial = Serial; const bool begun = Begun; std::vector<bool> mine; bool any = false;
  for (size_t i = 0; i < page.size(); i++) {
    if (i && page[i].message == page[i - 1].message) { mine.push_back(mine[i - 1]); continue; }
    Text = page[i].text; mine.push_back((home || !doubt) && !Logged(pens[i])); any |= mine[i];
  }
  Msg::Log("ToMe_DRAWRUN engine=majiro body late: %s at %d,%d%s copies=%u", any ? "the dialogue" : "a row of the backlog", pens[0].x, pens[0].y, copies[0] ? " copied" : "", (unsigned)shownBy.size());
  if (any) {
    for (size_t i = 0; i < pens.size(); i++) if (mine[i] && Taken(pens[i])) { Leave(); break; }
    const bool known = Known; Known = true; Hidden = false;
    for (size_t i = 0; i < page.size(); i++) if (mine[i]) {
      Late &l = page[i]; if (!i || l.message != page[i - 1].message) Count = 0;
      Serial = l.message; Say(l.piece.c_str(), l.widths.data(), pens[i], l.surface, l.px, l.py, copies[i]); if (!copies[i] && l.patch.page) Add(std::move(l.patch));
    }
    if (page.back().message != serial) { Known = known; Count = 0; } // the message on its way has nothing on the page yet
    for (Patch &p : shownBy) for (const MajiroLayers::Copy *by : copies) if (by && by->to == p.page) { Add(std::move(p)); break; }
    Joining = true;
  }
  if (page.back().message != serial) Begun = begun;
  Text = text; Serial = serial; LogAt = log;
  return true;
}
static void __cdecl Settle() {
  AcquireSRWLockExclusive(&Lock);
  if (Due && Hide && host_connected) Settled(false);
  ReleaseSRWLockExclusive(&Lock);
}
static void __cdecl SettleHome() {
  AcquireSRWLockExclusive(&Lock);
  if (Due && Hide && host_connected) Settled(true);
  ReleaseSRWLockExclusive(&Lock);
}
/* The first piece of a message whose page still waits with the one before it (one page, two messages: the first drawn before the page shows, the
   second as it does). The page may stand in its place by now; else both wait. A piece on another page, or in the place of a waiting one, is a new page */
static void Joined(std::uintptr_t surface, int px, int py, bool screen) {
  Carry = false; bool same = !Waiting.empty() && Hide && host_connected; for (const Late &l : Waiting) same &= l.surface == surface && !(l.px == px && l.py == py);
  const unsigned count = Count;
  if (same && Settled(true)) { Hidden = false; Count = count; }
  else if (same && !screen && !Doubt) { Known = Hidden = false; Later = true; }
  else Drop();
}
// one call of the string draw, its stack as the hook sees it; `own` = the call inside proc. true = the piece is not drawn
static bool Take(std::uintptr_t *stack, bool own) {
  Pen p; char piece[384];
  if (Returning || !Capture(stack, &p, piece)) return false;
  const size_t n = std::strlen(piece); const int px = p.x, py = p.y;
  if (!Follows()) { if (own && MajiroLayers::ClipOriginal) { AcquireSRWLockExclusive(&Lock); Other(stack[2], px, py, p, Spread((const void *)stack[1], piece, p)); ReleaseSRWLockExclusive(&Lock); } return false; }
  if (!own && n < 2) return false;
  const int wide = Spread((const void *)stack[1], piece, p);
  const int sw = p.w, sh = p.h; const MajiroLayers::Copy *copied = nullptr; bool taken = false; const bool plate = Plate(p), screen = !plate && OnScreen(stack, &p, &copied);
  AcquireSRWLockExclusive(&Lock); Finish(); if (Carry && own && !plate) Joined(stack[2], px, py, screen);
  if (Known && screen && !plate && !Begun && (own || Where(piece, n) != std::string::npos) && !Again(piece, p) && Logged(p)) { Known = Hidden = false; Later = Doubt = true; }
  if (Away && Known && screen && !plate && Taken(p)) Leave(); // drawn anew for the window's return, perhaps on another surface
  const bool again = Known && Again(piece, p);
  size_t at = Known && !again ? Where(piece, n) : std::string::npos;
  if (ByRow && own && Known && !again && at == std::string::npos && Cursor + n <= Text.size()) at = Cursor; // a row proc has rewritten (「@」 and the like) is still the message's
  if (again || at != std::string::npos) {
    if (!again) Cursor = at + n;
    char *blank = Blanks[NextBlank % 16];
    if (!screen && !plate && !Odd) { Odd = true; Msg::Log("ToMe_DRAWRUN engine=majiro body off: the message is drawn on a %dx%d surface", sw, sh); }
    if ((again || at + n > NameEnd) && screen && p.size >= 8 && p.size <= 200 && Page.size() + n < 2000 && MajiroMessageSig::Blank(piece, blank, sizeof Blanks[0])) {
      if (!again) {
        if (Taken(p)) Leave();
        const Box at{px, py, wide, p.size}; for (size_t i = Own.size(); i-- > 0;) if (Own[i].surface == stack[2] && Meet(Own[i].at, at)) Own.erase(Own.begin() + i);
        Say(piece, Widths, p, stack[2], px, py, copied);
        if (!copied && !Hidden) Halved = Start(&Half, stack[2], Around(stack[2], px, py, wide, p.size));
      }
      if (copied) taken = Hidden;
      else if (Hidden) { if (!again) Keep(stack, piece, wide); NextBlank++; stack[3] = (std::uintptr_t)blank; taken = true; }
    }
    else { if (screen || plate || !own || at + n <= NameEnd) Other(stack[2], px, py, p, wide); if (!screen && !plate) { Known = Hidden = false; Later = true; Doubt = LogAt && GetTickCount() - LogAt < 150; Cursor = at; } } // a line is left out as a whole or not at all; the speaker on a plate says nothing about it
  }
  if (Later && own && !plate && !Wait(stack, piece, n, wide, px, py, p) && !Doubt && Cursor > NameEnd) Other(stack[2], px, py, p, wide);
  ReleaseSRWLockExclusive(&Lock);
  return taken;
}
// a new bridge: it knows nothing of the page, which is told again; the message on it goes on as the game's
static void Renew() {
  AcquireSRWLockExclusive(&Lock);
  Drop(); Said.clear(); LogAt = 0; Text.clear(); NameEnd = Cursor = Count = 0; Known = Hidden = false; InterlockedExchange(&Repeat, 1);
  ReleaseSRWLockExclusive(&Lock);
}
// the script cleared or closed its text window; a message painted again after it is said again
static void Clear() {
  AcquireSRWLockExclusive(&Lock);
  Drop(); Leave(); Cursor = 0;
  ReleaseSRWLockExclusive(&Lock);
}
/* The engine's own word for its text window (CONSOLE_OFF, CONSOLE_ON): the player's right click, a page of the game over it. A line that was
   read has been cleared by then (CONSOLE_CLS), so what stands on the page now returns with the window, and nothing draws it again: taken for
   cleared, it was missing from the box when a settings page was closed (2026-12-25, cloud run). */
static void Window(bool on) {
  AcquireSRWLockExclusive(&Lock);
  if (on) Back(); else if (!Away && !Page.empty()) { Away = true; Msg::Log("ToMe_DRAWRUN engine=majiro window=0"); }
  ReleaseSRWLockExclusive(&Lock);
}
}

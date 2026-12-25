// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw, Nitroplus N2System (docs/engine-n2system.md): the typewriter's text blocks, read where the engine itself
// keeps them, and left out of the picture when MeguLit asks for it. The routines are found by their shape (N2TextSig.h).
//
// The script lays a text block out once: one record per character with its glyph's place in the block's own image, a table
// of click waits and one of page breaks. The typewriter copies one glyph a step into that image; the image is one sprite of
// the scene, composed in software, turned and moved by the script (a vertical block is laid out as rows and its sprite
// turned a quarter). So the observer reports, per block, the sprite's screen quad and, per paragraph (the characters
// between two click waits), every character's cell in the block's image. core/n2system-draw.cjs puts the two together.
//   ToMe_DRAWRUN engine=n2system on: reveal=<rva> step=<rva> draw=<rva> clear=<rva> destroy=<rva>       (draw: the text blocks' own draw routine; clear 0: none, see S.flat)
//   ToMe_DRAWRUN engine=n2system off: <why>
//   ToMe_DRAWRUN engine=n2system xf id=<block> v=<0|1> a=<0|1> log=<0|1> talk=<0|1> run=<0|1> img=<w>x<h> pos=<x>,<y> scr=<w>x<h> q=<x0>,<y0>,<x1>,<y1>,<x2>,<y2>,<x3>,<y3>
//       v: the block's font is a vertical one; a: the engine draws the object (its alpha is not 0, the script shows it, the player
//       has not erased the text window; a text that is not dialogue: and no other picture lies over it, see Look); log: the engine writes this text to its backlog; talk: dialogue: the layout has a click wait,
//       logged or not, or the text is logged and belongs to the text window (it moves on by itself, with the voice); run: 0 while the script has stopped the block
//       at a click wait (the backlog, a menu or a dialog stands in front of it), or the engine is in its menu mode (a voiced prologue has no click wait); pos: the sprite's place; scr: the screen the engine composes for; q: the block's quad on it
//   ToMe_DRAWRUN engine=n2system par id=<block> line=<n> at=<k> n=<count> hid=<0|1> cells=<x>,<y>,<w>,<h>;... raw=<6 hex digits a character>
//       a paragraph in pieces of at most 12 characters, k = the piece's first character; cells in the block's image:
//       x the pen, y the row's top, w the glyph's advance, h the font's height; raw: the engine's character numbers
//   ToMe_DRAWRUN engine=n2system ruby id=<block> line=<n> at=<k> n=<base characters> raw=<...>
//   ToMe_DRAWRUN engine=n2system look id=<block> line=<n> sides=<4 hex> fill=<rrggbb> side=<rrggbb>
//       what the block's font draws: the glyphs in fill, under them copies in side, moved 2 px of the screen the engine composes for:
//       0001 left, 0010 right, 0100 down, 1000 up, and with two of them that meet the corner between them too. 0000 = bare glyphs
//   ToMe_DRAWRUN engine=n2system end id=<block> line=<n>          the paragraph is complete
//   ToMe_DRAWRUN engine=n2system clear id=<block>                 the engine wiped the block's image (a new page)
//   ToMe_DRAWRUN engine=n2system gone id=<block>                  the block was freed
// The engine of 2008 (S.flat, N2TextSig.h) has no routine for the page clear and no draw of its own for a text block: its clear is read
// from the layout's own marks (Wiped), and the hide stands in the draw every object goes through, for the reported blocks only.
// Hide (control file n2systemHide=1): a reported dialogue block is left out when the scene is composed. The engine draws a text
// block through the object's blit routine (the script's blend mode picks it); while the block's own draw routine runs, that slot
// holds a routine that draws nothing and says so, as the engine's own do for alpha 0, and gets its value back when the draw
// ends, an exception included. Nothing else of the game is touched: the image still holds the game's text, click waits, page
// breaks, voices, the backlog and saves work on it, and with hide off the next composed frame shows it again. Any other
// text (options, names of places on a map, the captions of the save screen) is reported but always stays the game's.
// MeguLit gone (its pipe closed, whether it ended or was killed) or the control file taken away: the hide goes first, and the
// observer goes on asking for the frames until every block was composed with its text again; only then it stops talking. It still
// follows the pages, and tells the one on the screen to the next session (n2systemReader).
// The hide switched on over a sentence that stands there (Alt+H, learning mode's switch): the paragraph is said to be hidden at once, and
// left out of the picture Lead ms later, when the reader has drawn it. Said only with the picture, the place was empty for one to three
// frames (CHAOS;HEAD, 60 frames a second).
// Text that is not dialogue lies among the pictures of the scene, and the script puts other pictures over it (CHAOS;HEAD: a web page over
// the chat log; the maintainer, 2026-12-25: the log's translations stood on the page). The engine keeps no word for that, so the picture
// that goes to the window is asked: when the block is drawn, some of its ink is kept with the ground beside it, and at the end of the frame
// that contrast is looked for in the same places. A quarter of it or less: the block is not to be seen (a=0), until a frame shows it again.
// The engine cuts a frame's dirty box to what opaque pictures leave of it (0x447050) and leaves out what is wholly under one. So a block that
// was moved, or that the frame goes over as a whole, and of which nothing was painted, is not to be seen either (the row of the log that
// had moved under the black bar: its box never came there again).
// Everything of the engine is read, and its dirty box widened, on the engine's own threads, inside the hooked routines. The
// observer's thread reads the control file and sets the switches; it never touches the game's memory.
// Opt-in: a program with .npa archives gets one thread that reads this process's control file
// (%TEMP%\MeguLit\draw\<pid>.txt, core/engine-draw.cjs) every 2 s; the image is searched and hooked only once the file says
// n2systemText=1 (draw.n2systemText, off in the kernel). x86 only.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include "MinHook.h"
#include "N2TextSig.h"
#include "N2Image.h"
#include "BodyAway.h"
namespace N2Text {
static N2TextSig::Result S;
static uintptr_t Base = 0;
static volatile LONG Armed = 0, Installed = 0, On = 0, Hide = 0;
static bool Tried = false, Leaving = false; // Leaving: switched off, the last hidden blocks not composed yet
static HWND(WINAPI *Front)() = GetForegroundWindow;
static CRITICAL_SECTION Lock;
static void *OrigReveal = nullptr, *OrigBlock = nullptr, *OrigClear = nullptr, *OrigDestroy = nullptr, *OrigStep = nullptr, *OrigFrame = nullptr;
enum { Out = 0x10000 }; // OnBlock's token: leave the block out
enum { MaxBlocks = 256, MaxPars = 32, Piece = 12, MaxChars = 600, StoppedMs = 300, Lead = 100, MenuMode = 0x190 };
// record fields (ints): the character, the glyph's offset from the pen and from the row's top, its advance, the font's height
enum { RecCode = 0, RecLeft = 1, RecTop = 2, RecAdvance = 5, RecHeight = 7 };
struct Par { int from, to; unsigned line; }; // to: past its last record, the empty records of line breaks inside it included
struct Block {
  uintptr_t layout, object, sprite; unsigned id; int nPars; Par pars[MaxPars];
  bool sent, hid, waiting, talk, again, asked, menu, behind; /* menu: the engine typed it while a menu had the screen; behind: a menu came in front of it */ int mark; // asked, mark: a page clear the engine still has to do (S.flat); mark: the record whose page break asks for it, or -1
  bool under; // another picture lies over it on the screen
  BodyAway::Absence turn; int vertical, alpha, log, run, iw, ih; long px, py; short q[8];
};
static Block Blocks[MaxBlocks]; // under Lock
// the objects of the live blocks and whether each is dialogue and may be hidden, read by the block gate without the lock
static volatile LONG_PTR Objects[MaxBlocks];
static volatile LONG Talk[MaxBlocks];
// the hide is on, the reader still has to draw the standing sentence: Ask = to be said, else the time it was said; 0 = nothing pending
enum : LONG { Ask = -1 };
static volatile LONG Pending[MaxBlocks];
static LONG Stamp() { const LONG t = (LONG)GetTickCount(); return t == 0 || t == Ask ? 1 : t; }
static bool Waiting(int i) { const LONG p = Pending[i]; return p && (p == Ask || GetTickCount() - (DWORD)p < Lead); }
// odd while the engine is inside the block's draw: it moves the sprite and swaps its transform for the outline copies there
static volatile LONG Drawing[MaxBlocks];
static unsigned NextId = 0, NextLine = 0;
// what a text that is not dialogue put into the picture when it was drawn last: a point of ink, the ground beside it, the channel that tells
// them apart best and by how much. n = 0: nothing known; painted: how many of the points looked at it changed. Only on the engine's thread,
// under Lock. Fresh: drawn since the last frame went to the screen; Inks: what is known to be on the screen, and where the block stood then
enum { MaxInk = 256, Points = 0x20000, Contrast = 32 };
struct Point { int ink, ground, shift, differ; };
struct Ink { int n, painted; bool drawn; short q[8]; Point p[MaxInk]; };
static Ink Inks[MaxBlocks], Fresh[MaxBlocks];
struct Picture { const DWORD *bits; int w, h; };
struct Part { int l, t, r, b, step; };
template <class T> static T Rd(uintptr_t at) { return *(const T *)at; }
static Block *Of(uintptr_t layout) { for (Block &b : Blocks) if (b.layout == layout) return &b; return nullptr; }
// what the engine keeps is followed as long as the hooks stand, so that a MeguLit that comes later (learning mode switched on again,
// MeguLit started again) finds the page it left; it is told only while somebody listens
template <class... A> static void Say(const char *format, A... args) { if (On) Msg::Log(format, args...); }
static void Drop(Block &b, const char *why) {
  if (!b.layout) return;
  Say("ToMe_DRAWRUN engine=n2system %s id=%u", why, b.id);
  InterlockedExchangePointer((void **)&Objects[&b - Blocks], nullptr); InterlockedExchange(&Pending[&b - Blocks], 0); Inks[&b - Blocks].n = 0; Fresh[&b - Blocks].drawn = false;
  b = {};
}
static void Place(const Block &b) {
  Say("ToMe_DRAWRUN engine=n2system xf id=%u v=%d a=%d log=%d talk=%d run=%d img=%dx%d pos=%ld,%ld scr=%ux%u q=%d,%d,%d,%d,%d,%d,%d,%d", b.id, b.vertical, b.alpha, b.log, b.talk ? 1 : 0, b.run && !b.behind ? 1 : 0, b.iw, b.ih, b.px, b.py, (unsigned)S.screenW, (unsigned)S.screenH, b.q[0], b.q[1], b.q[2], b.q[3], b.q[4], b.q[5], b.q[6], b.q[7]);
}
// a menu, the backlog or a dialog of the game has the screen
static bool Menu() { return Rd<long>(S.mode) == MenuMode; }
// the engine's own question before it draws the object
static bool Shown(uintptr_t object, uintptr_t sprite) {
  return Rd<unsigned char>(sprite + S.alpha) && Rd<long>(object + S.objShown) && !(Rd<long>(S.erased) && Rd<long>(object + S.objWindow));
}
// at the end of a frame: it has composed the place where the block stands on the screen
static bool Covered(const Block &b) {
  const long *box = (const long *)(uintptr_t)S.box;
  long l = b.q[0], t = b.q[1], r = l, d = t; for (int i = 1; i < 4; i++) { l = min(l, (long)b.q[2 * i]); r = max(r, (long)b.q[2 * i]); t = min(t, (long)b.q[2 * i + 1]); d = max(d, (long)b.q[2 * i + 1]); }
  return box[0] < r && box[2] > l && box[1] < d && box[3] > t;
}
static bool Picked(Picture &p) {
  const uintptr_t at = S.surface ? Rd<uintptr_t>(S.surface) : 0; if (!at) return false;
  p = {(const DWORD *)Rd<uintptr_t>(at + S.surfaceBits), Rd<int>(at + S.surfaceW), Rd<int>(at + S.surfaceH)};
  return p.bits && p.w == (int)S.screenW && p.h == (int)S.screenH;
}
static int Channel(DWORD c, int shift) { return (int)(c >> shift & 0xff); }
static DWORD Before[Points];
// the block is about to be drawn: the picture under it, as far as the engine is going to paint it
static bool Under(int i, uintptr_t object, Part &part) {
  const Block &b = Blocks[i]; Ink &ink = Fresh[i]; Picture p; if (!Installed || !b.layout || b.talk || b.object != object || !Picked(p)) return false;
  const uintptr_t xf = Rd<uintptr_t>(b.sprite + S.xform); if (!xf) return false;
  short q[8]; int l = p.w, t = p.h, r = 0, d = 0;
  for (int k = 0; k < 4; k++) { const short x = q[2 * k] = Rd<short>(xf + S.cornerX + 2 * k), y = q[2 * k + 1] = Rd<short>(xf + S.cornerY + 2 * k); l = min(l, (int)x); r = max(r, (int)x); t = min(t, (int)y); d = max(d, (int)y); }
  const long *box = (const long *)(uintptr_t)S.box; memcpy(ink.q, q, sizeof q); ink.n = ink.painted = 0; ink.drawn = true;
  l = max(l, max(0, (int)box[0])); t = max(t, max(0, (int)box[1])); r = min(r, min(p.w, (int)box[2] + 1)); d = min(d, min(p.h, (int)box[3] + 1)); if (l >= r || t >= d) return false;
  part = {l, t, r, d, 1 + (r - l) * (d - t) / Points};
  int n = 0; for (int y = t; y < d; y += part.step) { if (n + r - l > Points) { part.b = y; break; } memcpy(Before + n, p.bits + y * p.w + l, (r - l) * sizeof(DWORD)); n += r - l; }
  return true;
}
// it has been drawn: what differs now is its ink
static void Look(int i, const Part &a) {
  Ink &ink = Fresh[i]; Picture p; if (!Picked(p)) return;
  int row = 0, seen = 0, every = 1;
  for (int y = a.t; y < a.b; y += a.step, row += a.r - a.l) {
    int ground = -1;
    for (int x = a.l; x < a.r; x++) {
      const int at = y * p.w + x; const DWORD c = p.bits[at]; if (!((c ^ Before[row + x - a.l]) & 0xffffff)) { ground = at; continue; }
      ink.painted++;
      if (ground < 0) continue;
      Point o = {at, ground, 0, 0}; for (int s = 0; s < 24; s += 8) { const int v = Channel(c, s) - Channel(p.bits[ground], s); if (abs(v) > abs(o.differ)) { o.differ = v; o.shift = s; } }
      if (abs(o.differ) < Contrast || seen++ % every) continue;
      if (ink.n == MaxInk) { for (int k = 0; k < MaxInk / 2; k++) ink.p[k] = ink.p[2 * k]; ink.n /= 2; every *= 2; }
      ink.p[ink.n++] = o;
    }
  }
  if (ink.n < 8) ink.n = 0;
}
// the finished picture: how much of the ink's contrast is left in it. A veil over the whole scene (a fade) takes it away bit by bit
static bool Lost(int i) {
  const Ink &ink = Inks[i]; Picture p; if (!ink.n || !Picked(p)) return false;
  double left = 0, all = 0;
  for (int k = 0; k < ink.n; k++) { const Point &o = ink.p[k]; left += (double)o.differ * (Channel(p.bits[o.ink], o.shift) - Channel(p.bits[o.ground], o.shift)); all += (double)o.differ * o.differ; }
  return left * 4 <= all;
}
// it stands elsewhere than in the last frame that told something about it
static bool Moved(int i, bool drawn) { return memcmp(Inks[i].q, drawn ? Fresh[i].q : Blocks[i].q, sizeof Inks[i].q) != 0; }
// a frame goes to the screen: is the block to be seen in it
static bool Seen(int i) {
  Block &b = Blocks[i]; Ink &ink = Inks[i], &fresh = Fresh[i]; Picture p; const bool drawn = fresh.drawn; fresh.drawn = false; if (!Picked(p)) return true;
  int l = p.w, t = p.h, r = 0, d = 0; for (int k = 0; k < 4; k++) { l = min(l, (int)b.q[2 * k]); r = max(r, (int)b.q[2 * k]); t = min(t, (int)b.q[2 * k + 1]); d = max(d, (int)b.q[2 * k + 1]); }
  const long *box = (const long *)(uintptr_t)S.box; const bool whole = box[0] <= max(l, 0) && box[1] <= max(t, 0) && box[2] + 1 >= min(r, p.w) && box[3] + 1 >= min(d, p.h);
  if (whole || Moved(i, drawn)) {
    if (!drawn) { memcpy(ink.q, b.q, sizeof ink.q); ink.n = 0; return false; }
    ink = fresh; if (ink.painted < 8) { ink.n = 0; return false; }
    return !Lost(i);
  }
  if (ink.n) return !Lost(i);
  if (drawn && fresh.painted >= 8) { ink = fresh; return true; } // a part of it comes out
  return !b.under;
}
// the sprite's place and quad, reported when it is new or has changed. composed: a frame that goes to the screen now has gone over the block
static void Transform(Block &b, bool composed = false) {
  const LONG drawing = Drawing[&b - Blocks]; if (drawing & 1) return;
  const uintptr_t sp = b.sprite, xf = Rd<uintptr_t>(sp + S.xform), img = Rd<uintptr_t>(b.layout + S.image);
  if (!xf || !img) return;
  short q[8]; for (int i = 0; i < 4; i++) { q[2 * i] = Rd<short>(xf + S.cornerX + 2 * i); q[2 * i + 1] = Rd<short>(xf + S.cornerY + 2 * i); }
  const long px = Rd<long>(sp + S.spriteX), py = Rd<long>(sp + S.spriteY);
  int alpha = Shown(b.object, sp) && !b.under ? 1 : 0; const int vertical = !S.flat && Rd<long>(b.layout + S.vertical) ? 1 : 0, log = Rd<long>(b.layout + S.log) ? 1 : 0, iw = Rd<long>(img + S.imageW), ih = Rd<long>(img + S.imageH);
  if (Drawing[&b - Blocks] != drawing) return; // read across a draw: the next look reads it whole
  // off by the engine's own flags is not off the screen: CHAOS;HEAD switches its objects off at the end of every sentence, takes a picture of
  // the scene for the save slot and switches them on again. The text has left when a frame without it goes to the screen
  if (!alpha && b.alpha && !composed) alpha = 1;
  if (b.sent && !memcmp(q, b.q, sizeof q) && px == b.px && py == b.py && alpha == b.alpha && vertical == b.vertical && log == b.log && iw == b.iw && ih == b.ih) return;
  memcpy(b.q, q, sizeof q); b.px = px; b.py = py; b.alpha = alpha; b.vertical = vertical; b.log = log; b.iw = iw; b.ih = ih; b.sent = true;
  Place(b);
}
static bool Glyph(uintptr_t L, int k) { return k < (int)S.capacity && Rd<uintptr_t>(L + S.chars + (uintptr_t)k * S.stride + S.recSprite) != 0; }
// the script waits for a click somewhere in the text: the engine marks the records of the whole block when it lays it out
static bool Waits(uintptr_t L) { for (std::uint32_t k = 0; k < S.capacity; k++) if (Rd<long>(L + S.wait + 4 * k)) return true; return false; }
// a voiced prologue goes on by itself, by script between its characters: no click wait, but the engine logs it and the player's
// key for the text window takes it off with the window (the script's Request Hideable). The captions of a menu belong to no text window.
// 2026-12-25 (CHAOS;HEAD): nor do the rows of a chat log on the screen; an empty line after one gives it a click wait too, and it is in no backlog
static bool Dialogue(uintptr_t object, uintptr_t L) { const bool log = Rd<long>(L + S.log) != 0, window = Rd<long>(object + S.objWindow) != 0; return Waits(L) ? log || window : log && window; }
// a click wait or a page break stands at the record
static bool Stops(uintptr_t L, int k) { return k >= (int)S.capacity || Rd<long>(L + S.wait + 4 * (uintptr_t)k) || Rd<long>(L + S.pageBreak + 4 * (uintptr_t)k); }
// the character as Shift_JIS; two bytes in the two halves (core/n2system-draw.cjs glyphs) are a pair, or two single ones: the second
static DWORD Code(uintptr_t L, int k) {
  const DWORD c = Rd<DWORD>(L + S.chars + (uintptr_t)k * S.stride + 4 * RecCode), a = c >> 16; if (c < 0x10000) return c;
  return (a >= 0x81 && a <= 0x9f) || (a >= 0xe0 && a <= 0xfc) ? a << 8 | (c & 0xff) : c & 0xff;
}
// the script breaks its lines by hand, also inside a sentence (an empty record). The sentence goes on after the break unless it
// had ended there or the next line starts a paragraph of its own: with the indent or with an opening bracket
static bool Ended(DWORD c) { switch (c) { case 0x8142: case 0x8148: case 0x8149: case 0x8174: case 0x8176: case 0x8178: case 0x817a: case 0x2e: case 0x21: case 0x3f: return true; } return false; }
static bool Starts(DWORD c) { switch (c) { case 0x8140: case 0x20: case 0x8173: case 0x8175: case 0x8177: case 0x8179: return true; } return false; }
static int End(uintptr_t L, int from) {
  int to = from + 1;
  for (;;) {
    while (to - from < MaxChars && Glyph(L, to) && !Stops(L, to)) to++;
    if (to - from >= MaxChars || Glyph(L, to) || Stops(L, to) || Ended(Code(L, to - 1))) return to;
    int next = to + 1; while (next - to < 4 && !Glyph(L, next) && !Stops(L, next)) next++;
    if (!Glyph(L, next) || Stops(L, next) || Starts(Code(L, next))) return to;
    to = next + 1;
  }
}
static void Paragraph(Block &b, const Par &p) {
  static int at[MaxChars + 8]; // under Lock: the paragraph's records, line breaks left out
  const uintptr_t L = b.layout; int n = 0; const int hid = b.hid ? 1 : 0;
  for (int k = p.from; k < p.to && n < MaxChars + 8; k++) if (Glyph(L, k)) at[n++] = k;
  for (int f = 0; f < n; f += Piece) {
    char cells[Piece * 28 + 1], raw[Piece * 6 + 1]; size_t c = 0, r = 0;
    for (int k = f; k < n && k < f + Piece; k++) {
      const uintptr_t rec = L + S.chars + (uintptr_t)at[k] * S.stride, gs = Rd<uintptr_t>(rec + S.recSprite);
      const long x = Rd<long>(gs + S.spriteX) - Rd<long>(rec + 4 * RecLeft), y = Rd<long>(gs + S.spriteY) - Rd<long>(rec + 4 * RecTop);
      c += (size_t)sprintf_s(cells + c, sizeof cells - c, "%s%ld,%ld,%ld,%ld", k > f ? ";" : "", x, y, Rd<long>(rec + 4 * RecAdvance), Rd<long>(rec + 4 * RecHeight));
      r += (size_t)sprintf_s(raw + r, sizeof raw - r, "%06x", (unsigned)Rd<DWORD>(rec + 4 * RecCode) & 0xffffff);
    }
    Say("ToMe_DRAWRUN engine=n2system par id=%u line=%u at=%d n=%d hid=%d cells=%s raw=%s", b.id, p.line, f, n, hid, cells, raw);
  }
  for (int f = 0; f < n; f++) {
    const int k = at[f];
    const long start = Rd<long>(L + S.rubyStart + 4 * (uintptr_t)k), count = Rd<long>(L + S.rubyCount + 4 * (uintptr_t)k), base = Rd<long>(L + S.rubyBase + 4 * (uintptr_t)k);
    if (start < 0 || count <= 0 || count > 40 || base <= 0 || start + count > (long)S.capacity) continue;
    char raw[40 * 6 + 1]; size_t r = 0;
    for (long i = 0; i < count; i++) r += (size_t)sprintf_s(raw + r, sizeof raw - r, "%06x", (unsigned)Rd<DWORD>(L + S.rubyChars + (uintptr_t)(start + i) * S.stride) & 0xffffff);
    Say("ToMe_DRAWRUN engine=n2system ruby id=%u line=%u at=%d n=%ld raw=%s", b.id, p.line, f, base, raw);
  }
  // the font object of the layout: the sides, the colour of the glyphs, the colour of the sides
  if (S.sides) Say("ToMe_DRAWRUN engine=n2system look id=%u line=%u sides=%04x fill=%06x side=%06x", b.id, p.line, (unsigned)Rd<DWORD>(L + S.sides) & 0xffff, (unsigned)Rd<DWORD>(L + S.sides + 4) & 0xffffff, (unsigned)Rd<DWORD>(L + S.sides + 8) & 0xffffff);
  Say("ToMe_DRAWRUN engine=n2system end id=%u line=%u", b.id, p.line);
}
static void ClearUnsafe(uintptr_t layout) {
  Block *b = Of(layout); if (!b) return;
  b->nPars = 0; InterlockedExchange(&Pending[b - Blocks], 0);
  Say("ToMe_DRAWRUN engine=n2system clear id=%u", b->id);
}
// the engine of 2008 wipes the image inside its step: where the layout asks for it, or where the current record has a page break. It takes
// the request back as it does so; the page break's mark stays when it types that very character next (reveal: this call precedes the copy)
static void Wiped(Block &b, long cur, bool reveal) {
  if (!S.flat) return;
  const uintptr_t L = b.layout; const bool asks = Rd<long>(L + S.asked) >= 0, breaks = Rd<long>(L + S.pageBreak + 4 * (uintptr_t)cur) != 0;
  if ((b.asked && !asks) || (b.mark >= 0 && !Rd<long>(L + S.pageBreak + 4 * (uintptr_t)b.mark)) || (reveal && breaks)) if (b.nPars) ClearUnsafe(L);
  b.asked = asks; b.mark = breaks && !reveal ? (int)cur : -1;
}
// before the typewriter copies the glyph of [layout+cur]: a character outside the paragraphs on the page starts the next one
static void RevealUnsafe(uintptr_t object) {
  if (!Installed || !object) return;
  const uintptr_t L = Rd<uintptr_t>(object + S.objLayout), sprite = Rd<uintptr_t>(object + S.objSprite);
  if (!L || !sprite) return;
  const long cur = Rd<long>(L + S.cur); if (cur < 0 || cur >= (long)S.capacity) return;
  Block *b = Of(L);
  if (b && (b->object != object || b->sprite != sprite)) { Drop(*b, "gone"); b = nullptr; }
  if (!b) {
    for (Block &f : Blocks) if (!f.layout) { b = &f; break; }
    // full: the oldest text of a screen goes before any dialogue
    if (!b) { b = &Blocks[0]; for (Block &f : Blocks) if (f.talk != b->talk ? !f.talk : f.id < b->id) b = &f; Drop(*b, "gone"); }
    *b = {}; b->layout = L; b->object = object; b->sprite = sprite; b->id = ++NextId; b->run = 1; b->talk = Dialogue(object, L); b->mark = -1; b->turn.here(GetTickCount()); b->menu = Menu();
    InterlockedExchange(&Talk[b - Blocks], b->talk);
    InterlockedExchangePointer((void **)&Objects[b - Blocks], (void *)object);
  }
  Wiped(*b, cur, true);
  for (int i = 0; i < b->nPars; i++) if (cur >= b->pars[i].from && cur < b->pars[i].to) return;
  Transform(*b);
  if (!b->nPars) b->hid = Hide && b->talk;
  if (b->nPars == MaxPars) { memmove(b->pars, b->pars + 1, sizeof(Par) * (MaxPars - 1)); b->nPars--; }
  Par &p = b->pars[b->nPars++]; p.from = cur; p.to = End(L, cur); p.line = ++NextLine;
  Paragraph(*b, p);
}
static void DestroyUnsafe(uintptr_t slot) { if (!slot) return; const uintptr_t L = Rd<uintptr_t>(slot); if (!L) return; if (Block *b = Of(L)) Drop(*b, "gone"); }
static void __cdecl OnReveal(uintptr_t object) { EnterCriticalSection(&Lock); __try { RevealUnsafe(object); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock); }
static void FrameUnsafe() { if (Installed && Rd<long>(S.blitted)) for (Block &b : Blocks) if (b.layout && (b.alpha || b.under) && Rd<uintptr_t>(b.object + S.objLayout) == b.layout && Rd<uintptr_t>(b.object + S.objSprite) == b.sprite) {
  const int i = (int)(&b - Blocks); const bool over = Covered(b), was = b.under; if (!b.talk && S.surface && (over || Moved(i, Fresh[i].drawn))) b.under = !Seen(i);
  if (over || b.under != was) Transform(b, true); } }
static void __cdecl OnFrame() { EnterCriticalSection(&Lock); __try { FrameUnsafe(); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock); }
static void __cdecl OnClear(uintptr_t layout) { EnterCriticalSection(&Lock); __try { ClearUnsafe(layout); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock); }
static void __cdecl OnDestroy(uintptr_t slot) { EnterCriticalSection(&Lock); __try { DestroyUnsafe(slot); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock); }
static void Dirty(uintptr_t sprite) { const std::uint32_t fn = S.dirty; __asm { mov ecx,sprite } __asm { call fn } }
// the engine's turn for a text object, every frame while it types or waits for the click: the place the script gave it, and
// after the hide switch turned its quad goes into the frame's dirty box until the engine has composed it the new way
static DWORD GameThread = 0; // the thread the engine's turns come on
static void Announce(int i) {
  if (Pending[i] != Ask) return;
  Block &b = Blocks[i]; InterlockedExchange(&Pending[i], Stamp()); b.hid = true; for (int k = 0; k < b.nPars; k++) Paragraph(b, b.pars[k]);
}
static uintptr_t StepUnsafe(uintptr_t object) {
  const uintptr_t L = object ? Rd<uintptr_t>(object + S.objLayout) : 0; Block *b = Installed && L ? Of(L) : nullptr; if (!b) return 0;
  if (b->object != object || b->sprite != Rd<uintptr_t>(object + S.objSprite)) { Drop(*b, "gone"); return 0; }
  const long cur = Rd<long>(L + S.cur); const bool in = cur >= 0 && cur < (long)S.capacity;
  GameThread = GetCurrentThreadId(); b->turn.here(GetTickCount()); b->menu = Menu(); b->waiting = in && Rd<long>(L + S.wait + 4 * (uintptr_t)cur);
  if (in) Wiped(*b, cur, false);
  if (!b->run) { b->run = 1; Place(*b); }
  Transform(*b);
  const int i = (int)(b - Blocks); Announce(i);
  return b->again || b->hid != (Hide && b->talk) || (Pending[i] && !Waiting(i)) ? b->sprite : 0;
}
static void __cdecl OnStep(uintptr_t object) {
  uintptr_t again = 0;
  EnterCriticalSection(&Lock); __try { again = StepUnsafe(object); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock);
  if (again) Dirty(again); // the engine's own routine, on its thread and with nothing of ours held
}
// 0 = not a reported block; else its slot + 1, and Out = leave it out of the frame
static int __cdecl OnBlock(LONG_PTR object) {
  for (int i = 0; i < MaxBlocks; i++) if (Objects[i] == object) { InterlockedIncrement(&Drawing[i]); return (i + 1) | (Hide && Talk[i] && !Waiting(i) ? Out : 0); }
  return 0;
}
// the block has been composed: where it stands now, and whether it was left out. When that changed, its paragraphs are reported again
static void BlockDoneUnsafe(int i, bool left) {
  Block &b = Blocks[i]; if (!Installed || !b.layout || Rd<uintptr_t>(b.object + S.objLayout) != b.layout || Rd<uintptr_t>(b.object + S.objSprite) != b.sprite) return;
  Transform(b);
  if (!left && Hide && Pending[i]) { Announce(i); return; }
  InterlockedExchange(&Pending[i], 0);
  if (b.hid == left && !b.again) return;
  b.hid = left; b.again = false; for (int k = 0; k < b.nPars; k++) Paragraph(b, b.pars[k]);
}
static void OnBlockDone(int token) {
  const int i = (token & (Out - 1)) - 1; InterlockedIncrement(&Drawing[i]);
  EnterCriticalSection(&Lock); __try { BlockDoneUnsafe(i, (token & Out) != 0); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock);
}
static bool Beneath(int i, uintptr_t object, Part &part) { bool look = false; EnterCriticalSection(&Lock); __try { look = Under(i, object, part); } __except (EXCEPTION_EXECUTE_HANDLER) { look = false; } LeaveCriticalSection(&Lock); return look; }
static void Drawn(int i, const Part &part) { EnterCriticalSection(&Lock); __try { Look(i, part); } __except (EXCEPTION_EXECUTE_HANDLER) { Fresh[i].n = 0; } LeaveCriticalSection(&Lock); }
static int __cdecl NoBlit(void *, void *, void *, void *) { return 0; }
static void *const NoBlitAt = (void *)NoBlit;
static uintptr_t BlitSlot = 0; // S.objBlit
static int CallBlock(uintptr_t object) {
  if (S.flat) return ((int(__cdecl *)(uintptr_t))OrigBlock)(object);
  int drawn; __asm { mov eax,object } __asm { call dword ptr [OrigBlock] } __asm { mov drawn,eax } return drawn;
}
// a reported block's draw. Hidden: the object's blit routine is NoBlit for this one call; it gets its own back however the draw ends
static int __cdecl DrawBlock(uintptr_t object, int token) {
  void **slot = (void **)(object + BlitSlot), *own = *slot; int drawn = 0; const int i = (token & (Out - 1)) - 1; Part part; const bool look = !(token & Out) && !Talk[i] && Beneath(i, object, part);
  if (token & Out) *slot = NoBlitAt;
  __try { drawn = CallBlock(object); }
  __finally { if (token & Out) *slot = own; if (AbnormalTermination()) InterlockedIncrement(&Drawing[i]); }
  if (look) Drawn(i, part);
  OnBlockDone(token);
  return drawn;
}
static const DWORD Mxcsr = 0x1f80;
// at the entry: [esp] the return address, [esp+4] the first argument; after pushfd and pushad they are 36 bytes further
static __declspec(naked) void RevealGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    mov eax,[ebx+40]
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr Mxcsr
    cld
    push eax
    call OnReveal
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigReveal]
  }
}
static __declspec(naked) void StepGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    mov eax,[ebx+40]
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr Mxcsr
    cld
    push eax
    call OnStep
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigStep]
  }
}
static __declspec(naked) void DestroyGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    mov eax,[ebx+40]
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr Mxcsr
    cld
    push eax
    call OnDestroy
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigDestroy]
  }
}
static __declspec(naked) void ClearGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    mov eax,edi
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr Mxcsr
    cld
    push eax
    call OnClear
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigClear]
  }
}
static __declspec(naked) void FrameGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr Mxcsr
    cld
    call OnFrame
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigFrame]
  }
}
// the engine of 2008: the object in eax, pushad keeps it at the top
static __declspec(naked) void FlatRevealGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    mov eax,[ebx+28]
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr Mxcsr
    cld
    push eax
    call OnReveal
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigReveal]
  }
}
// the text block's draw: eax = the object, nothing on the stack; ecx and edx come back as they were
static __declspec(naked) void BlockGate() {
  __asm {
    push eax
    push ecx
    push edx
    push eax
    call OnBlock
    add esp,4
    test eax,eax
    jne reported
    pop edx
    pop ecx
    pop eax
    jmp dword ptr [OrigBlock]
  reported:
    push eax
    push dword ptr [esp+12]
    call DrawBlock
    add esp,8
    mov [esp+8],eax
    pop edx
    pop ecx
    pop eax
    ret
  }
}
// the engine of 2008: the draw of every object, cdecl; what is not a reported block goes straight on
static __declspec(naked) void ObjectGate() {
  __asm {
    push eax
    push ecx
    push edx
    push dword ptr [esp+16]
    call OnBlock
    add esp,4
    test eax,eax
    jne reported
    pop edx
    pop ecx
    pop eax
    jmp dword ptr [OrigBlock]
  reported:
    push eax
    push dword ptr [esp+20]
    call DrawBlock
    add esp,8
    add esp,12
    ret
  }
}
static bool Scan() {
  __try {
    const uintptr_t base = (uintptr_t)processStartAddress;
    N2TextSig::Seg segs[8]; const int ns = N2Image::Code(base, segs, 8); if (!ns) return false;
    Base = base; S = N2TextSig::Find(segs, ns);
  } __except (EXCEPTION_EXECUTE_HANDLER) { S = {}; S.why = "image unreadable"; }
  return S.ok;
}
// the game goes on: the time a block gets no turn counts only while it does. CHAOS;HEAD stood still for 380 ms at a click, and the sentence on
// the screen was taken for stopped, away for 80 ms and there again
static void Goes() {
  static DWORD last = 0; const DWORD now = GetTickCount(); if (!On || now == last || GetCurrentThreadId() != GameThread) return; last = now;
  EnterCriticalSection(&Lock); for (Block &b : Blocks) if (b.layout) b.turn.turn(now); LeaveCriticalSection(&Lock);
}
static bool Install() {
  if (Installed) return true; if (Tried) return false; Tried = true;
  if (!Scan()) { Msg::Log("ToMe_DRAWRUN engine=n2system off: %s", S.why); return false; }
  BlitSlot = S.objBlit;
  struct { std::uint32_t at; void *gate; void **orig; } hooks[] = {{S.reveal, S.flat ? (void *)FlatRevealGate : (void *)RevealGate, &OrigReveal}, {S.step, (void *)StepGate, &OrigStep}, {S.block, S.flat ? (void *)ObjectGate : (void *)BlockGate, &OrigBlock}, {S.clear, (void *)ClearGate, &OrigClear}, {S.destroy, (void *)DestroyGate, &OrigDestroy}, {S.frame, (void *)FrameGate, &OrigFrame}};
  for (auto &h : hooks) if (h.at) if (!N2Image::Executable(h.at) || MH_CreateHook((void *)(uintptr_t)h.at, h.gate, h.orig) != MH_OK) { Msg::Log("ToMe_DRAWRUN engine=n2system off: hook failed at %x", (unsigned)(h.at - Base)); return false; }
  for (auto &h : hooks) if (h.at) if (MH_EnableHook((void *)(uintptr_t)h.at) != MH_OK) { Msg::Log("ToMe_DRAWRUN engine=n2system off: hook failed at %x", (unsigned)(h.at - Base)); return false; }
  BodyAway::InstallPump(Goes);
  InterlockedExchange(&Installed, 1);
  Msg::Log("ToMe_DRAWRUN engine=n2system on: reveal=%x step=%x draw=%x clear=%x destroy=%x", (unsigned)(S.reveal - Base), (unsigned)(S.step - Base), (unsigned)(S.block - Base), (unsigned)(S.clear ? S.clear - Base : 0), (unsigned)(S.destroy - Base));
  return true;
}
// first line "#cfg ... [n2systemReader=<n>] n2systemText=1 [n2systemHide=1] ..."
static int Reader = 0; // the session that listens (n2systemReader=<n>)
static bool Token(const char *l, size_t n, const char *token) {
  const size_t t = strlen(token);
  for (size_t i = 4; i + t <= n; i++) if ((l[i - 1] == ' ' || l[i - 1] == '\t') && !memcmp(l + i, token, t) && (i + t == n || l[i + t] == ' ' || l[i + t] == '\t')) return true;
  return false;
}
static int Number(const char *l, size_t n, const char *key) {
  const size_t t = strlen(key); int v = 0;
  for (size_t i = 4; i + t <= n; i++) if (l[i - 1] == ' ' && !memcmp(l + i, key, t)) { for (i += t; i < n && l[i] >= '0' && l[i] <= '9' && v < 100000; i++) v = v * 10 + l[i] - '0'; return v; }
  return 0;
}
static void ReadControl(bool &on, bool &hide, int &reader) {
  on = hide = false; reader = 0;
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr); if (h == INVALID_HANDLE_VALUE) return;
  static unsigned char bytes[2048]; DWORD got = 0; BOOL ok = ReadFile(h, bytes, sizeof bytes, &got, nullptr); CloseHandle(h); if (!ok) return;
  static char text[2048]; size_t len = 0;
  if (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) { for (DWORD i = 2; i + 1 < got; i += 2) text[len++] = bytes[i + 1] || bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
  else { DWORD i = got >= 3 && bytes[0] == 0xef && bytes[1] == 0xbb && bytes[2] == 0xbf ? 3 : 0; for (; i < got; i++) text[len++] = bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
  size_t end = 0; while (end < len && text[end] != '\n') end++;
  if (end == len) return; // the first line is not complete yet
  if (end && text[end - 1] == '\r') end--;
  if (end < 5 || memcmp(text, "#cfg", 4) || (text[4] != ' ' && text[4] != '\t')) return;
  on = Token(text, end, "n2systemText=1"); hide = on && Token(text, end, "n2systemHide=1"); reader = Number(text, end, "n2systemReader=");
}
// the whole page is told from the start: a new session has heard nothing of it. Its paragraphs are new lines there
static void Again() {
  for (Block &b : Blocks) if (b.layout) { b.sent = false; b.again = true; for (int k = 0; k < b.nPars; k++) b.pars[k].line = ++NextLine; }
}
static void Gone() { for (Block &b : Blocks) if (b.layout) Say("ToMe_DRAWRUN engine=n2system gone id=%u", b.id); }
// the control file's switches as they are meant now. Off: what is hidden is shown first (the engine's turn asks for the frame), then
// nothing is said any more. On again, or another session: the engine's next turn tells the page that stands there, and composes it
static void Switch(bool on, bool hide, int reader) {
  EnterCriticalSection(&Lock);
  if (on) {
    const bool other = reader != Reader;
    if (On && other) Gone();
    if (!On || Leaving || other) Again();
    else if (hide && !Hide) for (Block &b : Blocks) if (b.layout && b.talk && b.nPars && !b.hid) InterlockedExchange(&Pending[&b - Blocks], Ask);
    Reader = reader; Leaving = false; InterlockedExchange(&On, 1); InterlockedExchange(&Hide, hide);
  } else if (On) {
    bool left = false; InterlockedExchange(&Hide, 0); Leaving = true;
    for (Block &b : Blocks) if (b.layout && b.hid) left = true;
    if (!left) { Gone(); InterlockedExchange(&On, 0); Leaving = false; }
  }
  LeaveCriticalSection(&Lock);
}
// the game's window is not in front: the engine may pause its loop there, which says nothing about its text
static bool Behind() { const HWND w = Front(); DWORD pid = 0; if (!w) return false; GetWindowThreadProcessId(w, &pid); return pid && pid != GetCurrentProcessId(); }
// the control file's switches, and the blocks the script has stopped at a click wait
static void Refresh(bool control) {
  if (control) {
    bool on, hide; int reader; ReadControl(on, hide, reader);
    if (!host_connected) on = hide = false;
    if (on && !Install()) on = false;
    if (!Installed) return;
    Switch(on, hide, reader);
  }
  if (!On) return;
  const bool behind = Behind();
  EnterCriticalSection(&Lock);
  const DWORD now = GetTickCount();
  if (behind) { for (Block &b : Blocks) b.turn.here(now); }
  else for (Block &b : Blocks) if (b.layout && b.sent && b.run && b.waiting && b.turn.gone(now, StoppedMs)) { b.run = 0; Place(b); }
  // also a text without a click wait, where the engine's turn ends with the text and tells nothing
  const bool menu = Menu();
  for (Block &b : Blocks) if (b.layout && b.sent && b.behind != (menu && !b.menu)) { b.behind = !b.behind; Place(b); }
  LeaveCriticalSection(&Lock);
}
static DWORD WINAPI Watch(void *) {
  DWORD last = GetTickCount() - 2000;
  for (;;) {
    const DWORD now = GetTickCount(); const bool control = now - last >= (DWORD)(Installed ? 250 : 2000);
    if (control) last = now;
    if (control || On) Refresh(control);
    Sleep(On ? 33 : Installed ? 250 : 2000);
  }
}
// enginecontrol.cpp checkengine, every game: only a program beside .npa archives gets the thread
static void Arm() {
  if (InterlockedExchange(&Armed, 1)) return;
  if (!Util::CheckFile(L"*.npa")) return;
  InitializeCriticalSection(&Lock);
  HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t);
}
}
#else
namespace N2Text { static void Arm() {} }
#endif

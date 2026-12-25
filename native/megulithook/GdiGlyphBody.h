// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody for a game the library knows no engine for, which has GDI rasterise its text one character at a time and puts the
// pictures on its screen itself (docs/engine-gdi-glyph.md). The program's own calls of GetGlyphOutline are watched (its import table, so
// GDI and everybody else's hooks stay as they are): one call that takes a picture is one character, whatever it is drawn with after that.
//   - which characters belong together: the same call, from the same depth of the stack, in the same size. A name, options and the
//     history come from other places of the program and stay the game's;
//   - the dialogue is the one that is typed. Its places are found once, on its first text of two rows or on two pages of one row
//     (GlyphPen.h), while the game still shows it: until then nothing here says a word and the game is read as before;
//   - what was found is kept for the next start of the game (EngineLearned.h): there the first page that begins where pages of the dialogue
//     begin, from the same call in the same size, is the dialogue. The same tells it again after a save was loaded or the game was begun
//     anew, when the text is written from another depth of the stack into another object (Joins);
//   - from the next page on the character the game gets is empty, and the reader is told where it would have stood.
//   - text written from somewhere else in one go, and another picture where the line stood: the history or a menu lies over it. The reader is
//     told that the dialogue is away, and that it is back when that picture is.
// Nothing of this runs in a game somebody knows (its engine, a seed, a calibration): the program's import is only changed once MeguLit asks
// for it (`glyphs=1` in the control file, core/engine-draw.cjs), and is given back when it no longer does or another layer has the dialogue.
// The game draws a character once: what was left out while the hide was on is not there when it goes off, the next page is the game's again.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <intrin.h>
#include "GlyphPen.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "EngineLearned.h"
namespace GdiGlyphBody {
using GlyphPen::Shot; using GlyphPen::Pen; using GlyphPen::Point;
typedef DWORD(WINAPI *OutlineFn)(HDC, UINT, UINT, LPGLYPHMETRICS, DWORD, LPVOID, const MAT2 *);
static OutlineFn RealA = nullptr, RealW = nullptr;
enum : unsigned long { Quiet = 250, Rest = 600, Opens = 1500 }; // Opens: how long after its text a history may take to be on the screen
enum : size_t { Tries = 400 };        // characters after which a text without a pen is left alone
struct Lane {                          // the characters of one call, one depth, one size
  uintptr_t back, sp; double cell, rise, tall; unsigned long last = 0; size_t total = 0, tried = 0; bool dead = false; int missed = 0;
  std::vector<int> bases; std::vector<Shot> shots; std::vector<Pen> pens; std::vector<std::vector<int>> twins; // twins: of each base, the words of the stack that pointed to the same all the time
};
struct Letter { long x, y, w, size; std::string text; unsigned run; size_t end = 0, kanji = 0; }; // end, kanji: of a reading whose place is not known, the characters it may belong to
struct Run { std::vector<Shot> shots; GlyphPen::Over over; std::vector<int> bases; unsigned page; unsigned long last; bool hidden = false; int tries = 0; unsigned long next = 0; };
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("gdi", BodyStream::Speak);
static std::vector<Lane> Lanes; static int Mine = -1;   // the lane of the dialogue
static bool Placed = false, Active = false, Fresh = false; static GlyphPen::Place Where; static int Width = 0, Height = 0;
static uintptr_t Object = 0; static int ObjectWord = -1; static GlyphPen::Rows Row; static bool Flat = false; // Flat: no text of two rows came yet
struct Seen_ { size_t start = 0; int lane = -1, missed = 0; GlyphPen::Slot x; GlyphPen::Place where; double y = 0; }; static Seen_ First; // the page of one row whose place was found first; y: the row's number on a first row
static BodyPage::Frame Now; static std::vector<Letter> Small; static Point Last{0, 0}; static wchar_t LastCh = 0; static bool Any = false;
static std::string Said; static unsigned long SaidAt = 0; static unsigned Pages = 0, Runs = 0; static size_t Taken = 0, Gaps = 0;
static std::vector<Run> Pending; static std::vector<GlyphPen::Pair> Pairs; static int Confirmed = 0; static double PairX = 0; static std::vector<int> SmallBases; static bool AfterSmall = false;
static volatile LONG Hide = 0, Named = 0, FoundOne = 0; static DWORD Drawer = 0; static HWND Window = nullptr;
static bool (*Look)(GlyphPen::Picture *) = nullptr;     // the window's picture (the self-test brings its own)
struct Under { long x, y; GlyphPen::Picture is; }; static Under Ground{}; static size_t GroundOf = 0; static bool Away = false; // what the game shows where the line stands
// where the dialogue's pages begin (the pen of their first character), and what of the caller's stands there every time
struct Begins { size_t n = 0; bool kept = false; /* the range is of an earlier start */ double x0 = 0, x1 = 0, y0 = 0, y1 = 0; std::vector<unsigned> steady;
  // The row may be two numbers: where a piece of text begins, and beside the pen the row within the piece. inner: that one, row0: what it is on
  // a page's first row, base: what the first of them is there
  GlyphPen::Slot inner; double row0 = 0, base = 0; }; static Begins Start;
struct Beside_ { std::vector<GlyphPen::Rows::One> all; size_t pages = 0; }; static Beside_ Beside; // the numbers beside the pen that stood still along every row and began every page the same
static double Held = 0; static bool Blind = false; // of the page's piece: how far under the first one it began. Blind: the dialogue's, but its numbers cannot be read
struct Mark { int word = -1; unsigned value = 0; }; static Mark Sign; // tells the dialogue from a text that begins at the same place
struct Writer { uintptr_t sp, object; }; static std::vector<Writer> Others_; static std::vector<std::vector<unsigned>> Aliens; // the ones that wrote such a text
static std::vector<unsigned> HeadWords; static size_t Written = 0; static unsigned long WroteAt = 0; // of the writer the dialogue has now
static bool Found = false;              // the page its places were found on is still there: the game draws it, and the reader is told its text
static bool Joined = false;             // this character begins a page, whatever else changed around it
// An object is known by the first word of the stack that points to it, and that one may only have been left there by an older call: from another
// place of the program it holds something else. The other words that pointed to it all the time are kept with it (Mend)
struct Twin { int base; std::vector<int> at; }; static std::vector<Twin> Twins; // base: of the lane's bases
struct Kept_ { std::vector<Twin> twins; bool on = false; uintptr_t back = 0; double cell = 0, rise = 0; Pen pen; std::vector<int> bases; GlyphPen::Place where; Begins start; Mark sign, by; std::vector<int> rubyBases; std::vector<GlyphPen::Pair> pairs; int w = 0, h = 0; };
static Kept_ Kept; static bool Looked = false, Drop = false, Changed = false; static int Elsewhere = 0, Strange = 0; static Point KeptLast{0, 0}; static bool KeptAny = false;
static size_t Astray = 0, AstraySteps = 0; static unsigned long AstrayAt = 0; // characters typed like the dialogue by somebody who is not known to be it
static unsigned long OtherAt = 0, BurstAt = 0; static int Others = 0;
template <class F> static int Alone(F f) { AcquireSRWLockExclusive(&Lock); int r = 0; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }

static BOOL CALLBACK Biggest(HWND w, LPARAM best) {
  RECT a, b; if (!IsWindowVisible(w) || !GetClientRect(w, &a)) return TRUE;
  HWND *to = (HWND *)best; if (!*to || (GetClientRect(*to, &b) && a.right * a.bottom > b.right * b.bottom)) *to = w;
  return TRUE;
}
static bool Client(int *w, int *h) {
  RECT r; if (!IsWindow(Window)) { Window = nullptr; EnumThreadWindows(Drawer, Biggest, (LPARAM)&Window); }
  if (!Window || !GetClientRect(Window, &r) || r.right < 100 || r.bottom < 100) return false;
  *w = r.right; *h = r.bottom; return true;
}
static bool Grab(GlyphPen::Picture *p, int x = 0, int y = 0, int w = 0, int h = 0) { // all of the window, or a part of it
  int all, high; if (!Client(&all, &high) || all > 4096 || high > 4096) return false; if (!w) { w = all; h = high; }
  HDC from = GetDC(Window); if (!from) return false;
  BITMAPINFO i{}; i.bmiHeader.biSize = sizeof i.bmiHeader; i.bmiHeader.biWidth = w; i.bmiHeader.biHeight = -h; i.bmiHeader.biPlanes = 1; i.bmiHeader.biBitCount = 32;
  void *bits = nullptr; HDC to = CreateCompatibleDC(from); HBITMAP b = CreateDIBSection(from, &i, DIB_RGB_COLORS, &bits, nullptr, 0); bool ok = false;
  if (to && b) {
    HGDIOBJ was = SelectObject(to, b); ok = BitBlt(to, 0, 0, w, h, from, x, y, SRCCOPY) != 0; GdiFlush();
    if (ok) { p->w = w; p->h = h; p->px.assign((unsigned *)bits, (unsigned *)bits + (size_t)w * h); }
    SelectObject(to, was);
  }
  if (b) DeleteObject(b); if (to) DeleteDC(to); ReleaseDC(Window, from); return ok;
}

// how many bytes of an object can be read, up to n: a small one may lie at the very end of its heap's memory
static size_t Readable(uintptr_t at, size_t n = GlyphPen::BaseWords * 4) {
  if (at < 0x10000 || (at & 3)) return 0;
  MEMORY_BASIC_INFORMATION m; if (!VirtualQuery((void *)at, &m, sizeof m) || m.State != MEM_COMMIT || (m.Protect & (PAGE_GUARD | PAGE_NOACCESS))) return 0;
  return (m.Protect & (PAGE_READWRITE | PAGE_WRITECOPY | PAGE_EXECUTE_READWRITE | PAGE_EXECUTE_WRITECOPY)) ? (std::min)(n, (size_t)((uintptr_t)m.BaseAddress + m.RegionSize - at)) : 0;
}
// the same for what a word of the stack points to. Under the stack's end is what calls that are over left there, and this very hook writes over it: no object
static size_t Holds(const unsigned *stack, uintptr_t at, size_t n = GlyphPen::BaseWords * 4) {
  return at < (uintptr_t)stack && at >= (uintptr_t)((NT_TIB *)NtCurrentTeb())->StackLimit ? 0 : Readable(at, n);
}
static size_t Deep(const unsigned *stack) { const size_t n = ((uintptr_t)((NT_TIB *)NtCurrentTeb())->StackBase - (uintptr_t)stack) / 4; return n < GlyphPen::StackWords ? n : GlyphPen::StackWords; }
// the objects the frames point to, chosen on a text's first character: the same places of the stack are looked at from then on
static std::vector<int> Bases(const unsigned *stack) {
  std::vector<int> out; std::vector<unsigned> had; const size_t n = Deep(stack);
  for (size_t i = 1; i < n && out.size() < GlyphPen::Bases; i++) {
    const unsigned p = stack[i]; if (p >= (uintptr_t)stack && p < (uintptr_t)(stack + n)) continue;
    if (std::find(had.begin(), had.end(), p) != had.end() || Holds(stack, p) < 16) continue;
    had.push_back(p); out.push_back((int)i);
  }
  return out;
}
static std::vector<unsigned> Words(const unsigned *stack, const std::vector<int> &bases) {
  std::vector<unsigned> w(GlyphPen::StackWords + bases.size() * GlyphPen::BaseWords, 0x7fffffff); const size_t n = Deep(stack);
  std::memcpy(w.data(), stack, n * 4);
  for (size_t b = 0; b < bases.size(); b++) if ((size_t)bases[b] < n) if (const size_t has = Holds(stack, stack[bases[b]])) std::memcpy(&w[GlyphPen::StackWords + b * GlyphPen::BaseWords], (void *)(uintptr_t)stack[bases[b]], has);
  return w;
}
static bool Raw(const unsigned *stack, const std::vector<int> &bases, int word, unsigned *v) {
  if (word < 0) return false;
  if (word < GlyphPen::StackWords) { if ((size_t)word >= Deep(stack)) return false; *v = stack[word]; return true; }
  const size_t b = (word - GlyphPen::StackWords) / GlyphPen::BaseWords, m = (word - GlyphPen::StackWords) % GlyphPen::BaseWords;
  if (b >= bases.size() || (size_t)bases[b] >= Deep(stack)) return false;
  const unsigned p = stack[bases[b]]; if (Holds(stack, p) < (m + 1) * 4) return false; *v = ((unsigned *)(uintptr_t)p)[m]; return true;
}
static bool Value(const unsigned *stack, const std::vector<int> &bases, GlyphPen::Slot s, double *v) {
  std::vector<unsigned> one(1);
  if (!Raw(stack, bases, s.word, &one[0])) return false;
  return GlyphPen::Read(one, {0, s.real}, v);
}

struct Call { wchar_t ch; UINT format; const GLYPHMETRICS *gm; DWORD size; unsigned char *buf; const unsigned *stack; double cell, rise, tall; unsigned long now; }; // of the font: its size, and what of it and of its whole cell stands over the foot of the row
static Shot Picture(const Call &c, const std::vector<int> &bases) {
  Shot s; s.ch = c.ch; s.inc = c.gm->gmCellIncX; s.ox = c.gm->gmptGlyphOrigin.x; s.oy = c.gm->gmptGlyphOrigin.y; s.bw = c.gm->gmBlackBoxX; s.bh = c.gm->gmBlackBoxY; s.at = c.now;
  s.levels = c.format == GGO_BITMAP ? 0 : c.format == GGO_GRAY2_BITMAP ? 4 : c.format == GGO_GRAY4_BITMAP ? 16 : 64; s.stride = s.levels ? (s.bw + 3) & ~3 : (s.bw + 31) / 32 * 4;
  const size_t n = (size_t)s.stride * s.bh; if (n && n <= c.size && n <= 65536) s.bits.assign(c.buf, c.buf + n);
  s.words = Words(c.stack, bases); return s;
}
// The words that pointed to one object on the lane's first character do not all do so for ever: some were only left there by an older call. Where
// they part, each goes on as a base of its own, whose past is the one they had in common
static void Part(const unsigned *stack, Lane &l) {
  const size_t n = Deep(stack); const auto at = [&](int i) { return (size_t)i < n ? stack[i] : 0; };
  if (l.twins.empty()) { for (int b : l.bases) { std::vector<int> t; for (size_t i = 1; i < n; i++) if (stack[i] == at(b)) t.push_back((int)i); l.twins.push_back(t); } return; }
  for (size_t b = 0; b < l.twins.size(); b++) {
    std::vector<int> left, away; for (int i : l.twins[b]) (at(i) == at(l.bases[b]) ? left : away).push_back(i);
    if (away.empty()) continue; l.twins[b] = left; if (l.bases.size() >= GlyphPen::Bases * 2) continue;
    l.bases.push_back(away[0]); l.twins.push_back(away); // parted further, if need be, when its turn comes
    for (Shot &s : l.shots) { const size_t from = GlyphPen::StackWords + b * GlyphPen::BaseWords; const std::vector<unsigned> had(s.words.begin() + from, s.words.begin() + from + GlyphPen::BaseWords); s.words.insert(s.words.end(), had.begin(), had.end()); }
  }
}
static void Learn(const Call &c) {
  Lane *l = nullptr; for (Lane &x : Lanes) if (x.back == c.stack[0] && x.sp == (uintptr_t)c.stack && x.cell == c.cell) l = &x;
  if (!l) { if (Lanes.size() >= 24) return; Lanes.push_back(Lane{c.stack[0], (uintptr_t)c.stack, c.cell, c.rise, c.tall}); l = &Lanes.back(); l->bases = Bases(c.stack); }
  l->total++; l->last = c.now; if (l->dead) return;
  if (l->pens.empty() && l->total > Tries) { l->dead = true; l->shots.clear(); return; }
  if (l->shots.size() >= GlyphPen::Most) l->shots.erase(l->shots.begin());
  Part(c.stack, *l);
  l->shots.push_back(Picture(c, l->bases));
}
// only the dialogue is typed
static bool Typed(const Lane &l) {
  if (l.shots.size() < GlyphPen::Enough) return false;
  const size_t from = l.shots.size() - GlyphPen::Enough; int steps = 0; for (size_t i = from + 1; i < l.shots.size(); i++) steps += l.shots[i].at != l.shots[i - 1].at;
  return steps >= 5 && l.shots.back().at - l.shots[from].at >= 150;
}
static bool AtOnce(const Lane &l) { size_t steps = 0; for (size_t i = 1; i < l.shots.size(); i++) steps += l.shots[i].at != l.shots[i - 1].at; return steps * 2 < l.shots.size(); }
static std::string Utf8(wchar_t c) { char b[8]; const int n = WideCharToMultiByte(CP_UTF8, 0, &c, 1, b, 8, nullptr, nullptr); return std::string(b, n > 0 ? n : 0); }

static void Readings() {
  Now.readings.clear();
  for (size_t i = 0; i < Small.size();) {
    size_t k = i; std::string text; long right = 0; for (; k < Small.size() && Small[k].run == Small[i].run; k++) { text += Small[k].text; right = Small[k].x + Small[k].w; }
    size_t from = 0, n = 0; if (Small[i].kanji) { n = (std::min)(Small[i].kanji, k - i); from = Small[i].end - n; } // right after them: no more of them than the reading has letters
    else for (size_t g = 0; g < Now.glyphs.size(); g++) {
      const BodyPage::Glyph &b = Now.glyphs[g]; const long middle = b.at.x + b.at.w / 2, down = b.at.y - Small[i].y;
      if (down > 0 && down <= b.size * 2 && middle >= Small[i].x - 3 && middle <= right + 3) { if (!n) from = g; n++; }
    }
    if (n) Now.readings.push_back({from, n, text}); i = k;
  }
}
static bool Fitting() { int w, h; return Look != nullptr || (Client(&w, &h) && w == Width && h == Height); }
static void Back() { if (Away) { Away = false; Msg::Log("ToMe_DRAWRUN engine=gdi window=1"); } }
// the dialogue is not where it was any more, or is somebody else's: the line goes, the game's text stays on the screen until its places are found again
static void Lose(const char *why) {
  Back(); if (Placed) { Page.leave(); Page.setHide(false); } Msg::Log("ToMe_DRAWRUN engine=gdi body off: %s", why);
  Beside = Beside_(); Held = 0; Mine = -1; Placed = Active = Fresh = Any = Joined = Found = false; First = Seen_(); Lanes.clear(); Said.clear(); Astray = AstraySteps = 0; Drop = true; Twins.clear();
}
static void Turn(unsigned long) {
  Back(); GroundOf = 0; BurstAt = 0; Found = false;
  if (!Said.empty()) { BodyStream::Speak(Said.c_str()); Said.clear(); }
  if (Placed) { Page.leave(); Fresh = true; Active = Hide && host_connected && Fitting(); Page.setHide(Active); }
  Now = BodyPage::Frame(); Now.width = Width; Now.height = Height; Now.rest = Rest; Small.clear(); Pages++;
}
// ---- what is kept for the next start
// a number's place: a word of the stack, or a word of the object a word of the stack points to
static std::string SlotText(GlyphPen::Slot s, const std::vector<int> &bases) {
  const int b = (s.word - GlyphPen::StackWords) / GlyphPen::BaseWords, m = (s.word - GlyphPen::StackWords) % GlyphPen::BaseWords;
  return (s.word < GlyphPen::StackWords ? std::to_string(s.word) : std::to_string(bases[b]) + ":" + std::to_string(m)) + (s.real ? "f" : "i");
}
static bool SlotOf(const std::string &text, std::vector<int> *bases, GlyphPen::Slot *s) {
  int a = -1, m = -1; char kind = 0, over = 0;
  if (sscanf_s(text.c_str(), "%d:%d%c%c", &a, &m, &kind, 1, &over, 1) == 3) {
    if (a < 1 || a >= GlyphPen::StackWords || m < 0 || m >= GlyphPen::BaseWords) return false;
    size_t b = std::find(bases->begin(), bases->end(), a) - bases->begin(); if (b == bases->size()) bases->push_back(a);
    s->word = GlyphPen::StackWords + (int)b * GlyphPen::BaseWords + m;
  } else if (sscanf_s(text.c_str(), "%d%c%c", &a, &kind, 1, &over, 1) == 2) { if (a < 0 || a >= GlyphPen::StackWords) return false; s->word = a; }
  else return false;
  s->real = kind == 'f'; return kind == 'f' || kind == 'i';
}
static bool Size(int *w, int *h) { if (!Look) return Client(w, h); GlyphPen::Picture p; if (!Look(&p)) return false; *w = p.w; *h = p.h; return true; }
static bool Below(double d, double em) { return d >= em * 0.8 && d <= em * 12; } // a piece of text under the one that stands there
// Does a page of the dialogue begin with this character
static bool Head(const unsigned *stack, const std::vector<int> &bases, const Pen &pen, double em, bool flat, const Begins &s, Mark sign, Point *p) {
  unsigned v; p->y = 0; if (!s.n || !Value(stack, bases, pen.x, &p->x)) return false;
  if (s.inner.word >= 0) { double z, y; if (!Value(stack, bases, s.inner, &z) || z != s.row0 || (Value(stack, bases, pen.y, &y) && Below(y - s.base, em))) return false; p->y = s.base; }
  else if (!flat && !Value(stack, bases, pen.y, &p->y)) return false;
  if (sign.word >= 0 && (!Raw(stack, bases, sign.word, &v) || v != sign.value)) return false;
  return p->x >= s.x0 - em * 0.6 && p->x <= s.x1 + em * 0.6 && (flat || (p->y >= s.y0 - 0.5 && p->y <= s.y1 + 0.5));
}
static std::vector<Twin> TwinsOf(const std::vector<unsigned> &w, const std::vector<int> &bases, const Pen &pen, bool flat) {
  std::vector<Twin> out; for (int s : {pen.x.word, flat ? -1 : pen.y.word}) {
    const int b = s < GlyphPen::StackWords ? -1 : (s - GlyphPen::StackWords) / GlyphPen::BaseWords; if (b < 0 || (size_t)b >= bases.size() || (!out.empty() && out[0].base == b)) continue;
    Twin t{b, {}}; for (int i = 1; i < GlyphPen::StackWords && t.at.size() < 12; i++) if (w[i] == w[bases[b]]) t.at.push_back(i);
    out.push_back(t);
  }
  return out;
}
static void Narrow(const std::vector<unsigned> &w, const std::vector<int> &bases) {
  for (Twin &t : Twins) { const size_t had = t.at.size(); t.at.erase(std::remove_if(t.at.begin(), t.at.end(), [&](int i) { return w[i] != w[bases[t.base]]; }), t.at.end()); if (t.at.size() != had) Changed = true; }
}
// no page begins where the numbers say: is it one through the other words that pointed to the same objects
static bool Mend(const unsigned *stack, std::vector<int> *bases, const std::vector<Twin> &twins, const Pen &pen, double em, bool flat, const Begins &s, Mark sign, Point *p) {
  if (twins.empty()) return false; const std::vector<int> was = *bases; const std::vector<int> none{-1};
  for (int a : twins[0].at) for (int b : twins.size() > 1 ? twins[1].at : none) {
    (*bases)[twins[0].base] = a; if (b >= 0) (*bases)[twins[1].base] = b;
    if (Head(stack, *bases, pen, em, flat, s, sign, p)) return true;
  }
  *bases = was; return false;
}
static bool Mended(const unsigned *stack, Lane &l, Point *p) {
  const std::vector<int> was = l.bases; if (!Mend(stack, &l.bases, Twins, l.pens[0], l.cell / l.pens[0].scale, Flat, Start, Sign, p)) return false;
  for (const Twin &t : Twins) if (was[t.base] == ObjectWord) { ObjectWord = l.bases[t.base]; Object = stack[ObjectWord]; break; }
  Changed = true; return true;
}
static void Begun(const Call &c, const Lane &l, Point p) {
  std::vector<unsigned> w = Words(c.stack, l.bases); Begins &s = Start; Narrow(w, l.bases);
  if (!s.n && s.kept) { s.n = 1; s.steady = w; }
  else if (!s.n++) { s.x0 = s.x1 = p.x; s.y0 = s.y1 = p.y; s.steady = w; Changed = true; }
  else {
    if (p.x < s.x0 || p.x > s.x1 || p.y < s.y0 || p.y > s.y1) Changed = true;
    s.x0 = (std::min)(s.x0, p.x); s.x1 = (std::max)(s.x1, p.x); s.y0 = (std::min)(s.y0, p.y); s.y1 = (std::max)(s.y1, p.y);
    if (s.steady.size() != w.size()) s.steady = w; else for (size_t i = 0; i < w.size(); i++) if (w[i] != s.steady[i]) s.steady[i] = 0x7fffffff;
  }
  if (!Aliens.empty() && s.n < 8) Changed = true;
  HeadWords = std::move(w);
}
// a small number (a size, a colour, a kind) that is the same on every page of the dialogue and another one in each text that begins at its place
static Mark Differs() {
  if (Start.n < 3) return Mark();
  for (size_t i = 1; i < Start.steady.size(); i++) {
    const unsigned v = Start.steady[i]; if (v >= 0x10000) continue; /* an address is another one at the next start */ bool apart = true;
    for (const std::vector<unsigned> &a : Aliens) apart = apart && i < a.size() && a[i] != v && a[i] < 0x10000;
    if (apart) return {(int)i, v};
  }
  return Mark();
}
static void Alien(const Writer &w, std::vector<unsigned> words) { if (Others_.size() < 16) Others_.push_back(w); if (Aliens.size() < 8) Aliens.push_back(std::move(words)); Changed = true; }
// who called the routine that has the character rasterised: of the places of the stack that are a call's of the program every time, the one whose
// call goes to where that routine begins, the nearest beginning before the place it is in now (what older calls left there went elsewhere).
// A name or a title drawn by somebody else with the same rasteriser has another one there
static Mark CallerIn(const std::vector<unsigned> &words, uintptr_t in, bool sure) { // sure: nothing where no such call is found
  const uintptr_t exe = (uintptr_t)GetModuleHandleW(nullptr); Mark near_, best; uintptr_t begins = 0;
  for (size_t i = 1; i < words.size() && i < (size_t)GlyphPen::StackWords; i++) { { const uintptr_t v = words[i]; if (v != 0x7fffffff && v > exe && v - exe < 0x8000000 && EngineLearned::Returns(EngineLearned::Offset(v))) {
    if (near_.word < 0) near_ = {(int)i, (unsigned)v}; const BYTE *p = (const BYTE *)v; if (p[-5] != 0xe8) continue;
    const uintptr_t to = v + *(const int *)(p - 4); if (to < in && in - to < 0x4000 && to > begins) { begins = to; best = {(int)i, (unsigned)v}; }
  } } }
  return best.word < 0 && !sure ? near_ : best;
}
static Mark Caller(bool sure = false) { return Mine < 0 ? Mark() : CallerIn(Start.steady, Lanes[Mine].back, sure); }
// one depth of the stack, two places of the program that call the routine from it: only what the last character's caller had drawn
static bool Sieve(Lane *l) {
  const Mark by = CallerIn(l->shots.back().words, l->back, true); if (by.word < 0) return false; const size_t had = l->shots.size();
  l->shots.erase(std::remove_if(l->shots.begin(), l->shots.end(), [&](const Shot &s) { return s.words[by.word] != by.value; }), l->shots.end());
  l->total -= had - l->shots.size(); return l->shots.size() != had;
}
static bool Calls(const unsigned *stack, Mark by) { return by.word > 0 && (size_t)by.word < Deep(stack) && stack[by.word] == by.value; }
static uintptr_t ObjectOf(const unsigned *stack) { return ObjectWord >= 0 && (size_t)ObjectWord < Deep(stack) ? stack[ObjectWord] : 0; }
// Written by the same call in the same size, from another depth of the stack into another object: a page that begins where the dialogue's do
// is the dialogue's, after a save was loaded or a new game was begun. A name may begin at the same number on a surface of its own: it stands
// there at once with the line, so of two texts within a quarter of a second one is not the dialogue, and is known from then on
static bool Joins(const Call &c, Lane &l) {
  Point p; const Writer w{(uintptr_t)c.stack, ObjectOf(c.stack)}; for (const Writer &o : Others_) if (o.sp == w.sp && (!o.object || o.object == w.object)) return false;
  if (!Calls(c.stack, Caller()) || (!Head(c.stack, l.bases, l.pens[0], l.cell / l.pens[0].scale, Flat, Start, Sign, &p) && !Mended(c.stack, l, &p))) return false;
  if (Any && c.now - WroteAt < Quiet) {
    if (Written >= (size_t)GlyphPen::Enough) { Alien(w, Words(c.stack, l.bases)); return false; }
    Alien({l.sp, Object}, HeadWords); Begins again; again.inner = Start.inner; again.row0 = Start.row0; again.base = Start.base; Start = again; Sign = Mark();
  }
  l.sp = w.sp; if (Object || ObjectWord >= 0) Object = w.object; Written = 0; Joined = true; return true;
}
static std::string KnownText() {
  if (Mine < 0 || !Placed || !Start.n || Flat) return ""; // which number is the row's is not known yet
  const Lane &l = Lanes[Mine]; const Pen &p = l.pens[0]; char b[200]; const Mark by = Caller(); if (by.word < 0) return "none"; Mark sign = Sign; if (!Aliens.empty() && sign.word < 0) { sign = Differs(); if (sign.word < 0) return "none"; }
  std::string s = "v=1 at=" + EngineLearned::Offset(l.back) + " by=" + std::to_string(by.word) + "," + EngineLearned::Offset(by.value);
  snprintf(b, sizeof b, " cell=%.3f,%.3f,%d", l.cell, l.rise, p.scale); s += b; s += " x=" + SlotText(p.x, l.bases); s += " y=" + SlotText(p.y, l.bases);
  snprintf(b, sizeof b, " win=%d,%d to=%d,%d,%06x from=%.2f,%.2f,%.2f,%.2f", Width, Height, Where.dx, Where.dy, Where.rgb & 0xffffff, Start.x0, Start.x1, Start.y0, Start.y1); s += b;
  for (const Twin &t : Twins) { std::string at; for (int i : t.at) if (i != l.bases[t.base]) at += (at.empty() ? "" : ".") + std::to_string(i); if (!at.empty()) s += (&t == &Twins[0] ? " twin=" : " twin2=") + std::to_string(l.bases[t.base]) + "," + at; }
  if (sign.word >= 0) { snprintf(b, sizeof b, ",%u", sign.value); s += " sign=" + SlotText({sign.word, false}, l.bases) + b; }
  if (Start.inner.word >= 0) { snprintf(b, sizeof b, ",%.2f", Start.row0); s += " row=" + SlotText(Start.inner, l.bases) + b; }
  if (Confirmed >= 2 && !Pairs.empty()) s += " ruby=" + SlotText(Pairs[0].x, SmallBases) + "," + SlotText(Pairs[0].y, SmallBases) + "," + std::to_string(Pairs[0].down);
  return s;
}
static bool Comes(const std::string &t, Kept_ *k) {
  using namespace EngineLearned; int dx, dy; unsigned rgb; char over = 0; k->back = Returns(Word(t, "at"));
  if (!k->back || sscanf_s(Word(t, "cell").c_str(), "%lf,%lf,%d%c", &k->cell, &k->rise, &k->pen.scale, &over, 1) != 3 || k->cell < 4 || k->cell > 2000 || k->pen.scale < 1 || k->pen.scale > 16) return false;
  if (sscanf_s(Word(t, "win").c_str(), "%d,%d%c", &k->w, &k->h, &over, 1) != 2 || sscanf_s(Word(t, "to").c_str(), "%d,%d,%x%c", &dx, &dy, &rgb, &over, 1) != 3) return false;
  { const std::string by = Word(t, "by"); const size_t i = by.find(','); if (i == std::string::npos) return false; k->by = {std::atoi(by.c_str()), (unsigned)Returns(by.substr(i + 1))}; if (k->by.word < 1 || k->by.word >= GlyphPen::StackWords || !k->by.value) return false; }
  Begins &s = k->start; if (sscanf_s(Word(t, "from").c_str(), "%lf,%lf,%lf,%lf%c", &s.x0, &s.x1, &s.y0, &s.y1, &over, 1) != 4) return false; s.n = 1;
  if (!SlotOf(Word(t, "x"), &k->bases, &k->pen.x)) return false; if (!SlotOf(Word(t, "y"), &k->bases, &k->pen.y)) return false;
  k->where.found = true; k->where.dx = dx; k->where.dy = dy; k->where.rgb = rgb & 0xffffff;
  for (const char *name : {"twin", "twin2"}) {
    const std::string w = Word(t, name); const size_t i = w.find(','); if (i == std::string::npos) continue; const auto b = std::find(k->bases.begin(), k->bases.end(), std::atoi(w.c_str())); if (b == k->bases.end()) continue;
    Twin n{(int)(b - k->bases.begin()), {*b}}; for (size_t j = i; j != std::string::npos && n.at.size() < 12; j = w.find('.', j + 1)) { const int v = std::atoi(w.c_str() + j + 1); if (v > 0 && v < GlyphPen::StackWords) n.at.push_back(v); } k->twins.push_back(n);
  }
  const std::string sign = Word(t, "sign"), ruby = Word(t, "ruby"), row = Word(t, "row"); GlyphPen::Slot a;
  if (!row.empty()) { const size_t at = row.find(','); if (at == std::string::npos || !SlotOf(row.substr(0, at), &k->bases, &s.inner)) return false; s.row0 = std::strtod(row.c_str() + at + 1, nullptr); s.base = s.y0; }
  if (!sign.empty()) { const size_t at = sign.find(','); if (at == std::string::npos || !SlotOf(sign.substr(0, at), &k->bases, &a)) return false; k->sign = {a.word, (unsigned)std::strtoul(sign.c_str() + at + 1, nullptr, 10)}; }
  if (!ruby.empty()) { const size_t i = ruby.find(','), j = ruby.find(',', i + 1); GlyphPen::Pair q; if (i != std::string::npos && j != std::string::npos && SlotOf(ruby.substr(0, i), &k->rubyBases, &q.x) && SlotOf(ruby.substr(i + 1, j - i - 1), &k->rubyBases, &q.y)) { q.down = std::atoi(ruby.c_str() + j + 1); k->pairs.push_back(q); } }
  return k->on = true;
}
// before a place was found in this start: is this the page the kept one is of. What the game does otherwise is counted, and the kept is dropped
static bool Known(const Call &c) {
  if (!Kept.on || c.stack[0] != Kept.back || !Calls(c.stack, Kept.by)) return false;
  Point p; int w = 0, h = 0; const double em = Kept.cell / Kept.pen.scale;
  if (std::fabs(c.cell - Kept.cell) > 0.01 || std::fabs(c.rise - Kept.rise) > 0.01) { if (++Strange >= 80) Drop = true; return false; }
  if (!Head(c.stack, Kept.bases, Kept.pen, em, false, Kept.start, Kept.sign, &p) && !Mend(c.stack, &Kept.bases, Kept.twins, Kept.pen, em, false, Kept.start, Kept.sign, &p)) {
    double x, y = 0; const bool read = Value(c.stack, Kept.bases, Kept.pen.x, &x) && Value(c.stack, Kept.bases, Kept.start.inner.word >= 0 ? Kept.start.inner : Kept.pen.y, &y); const Point q{x, y};
    if (!read) { if (++Strange >= 80) Drop = true; return false; }
    if ((!KeptAny || GlyphPen::Turns(KeptLast, q, em)) && ++Elsewhere >= 3) Drop = true;
    KeptLast = q; KeptAny = true; return false;
  }
  if (!Size(&w, &h) || w != Kept.w || h != Kept.h) { Drop = true; return false; } // the places are of a window of another size
  if (!EngineBody::Take("gdi")) return false;
  Lanes.clear(); Lanes.push_back(Lane{c.stack[0], (uintptr_t)c.stack, c.cell, c.rise, c.tall}); Lane &l = Lanes.back(); l.bases = Kept.bases; l.pens = {Kept.pen}; l.last = c.now;
  Row = GlyphPen::Rows(); Flat = false; Twins = Kept.twins; Beside = Beside_(); Held = 0;
  First = Seen_(); Where = Kept.where; Width = w; Height = h; Start = Kept.start; Start.n = 0; Start.kept = true; Sign = Kept.sign; SmallBases = Kept.rubyBases; Pairs = Kept.pairs; Confirmed = Pairs.empty() ? 0 : 2;
  if (Kept.pen.x.word >= GlyphPen::StackWords) { ObjectWord = Kept.bases[(Kept.pen.x.word - GlyphPen::StackWords) / GlyphPen::BaseWords]; Object = c.stack[ObjectWord]; }
  Mine = 0; Placed = true; Any = Kept.on = false; Said.clear(); InterlockedExchange(&FoundOne, 1);
  Msg::Log("ToMe_DRAWRUN engine=gdi body on: as in the start before, moved %d,%d", Where.dx, Where.dy); return true;
}
// the row of the character at x, as if one number said it
static bool RowOf(const unsigned *stack, const Lane &l, double x, double em, double *y, double *held) {
  const Pen &pen = l.pens[0]; double v, z; *y = 0; if (Flat) return true; const bool back = !Any || x <= Last.x, read = Value(stack, l.bases, pen.y, &v);
  if (Start.inner.word >= 0) {
    if (!Value(stack, l.bases, Start.inner, &z)) return false;
    if (back) *held = read && Below(v - Start.base, em) ? v - Start.base : 0; // it holds something else in some parts of the program: then the piece is the page's first
    *y = Start.base + *held + z - Start.row0; return true;
  }
  if (read) { *y = v; return true; }
  if (!Placed || !Any || !Start.n || Beside.all.empty()) return false;
  *y = back ? Start.y0 : Last.y; return true; // what is beside the pen tells the rows (Further)
}
// The pen went back and its row's number stood still: does one beside the pen step down by a row, that never moved before? Then this is a further
// row of the page, not a new page
static bool Further(const unsigned *stack, const Lane &l, const Point &p, double em) {
  if (!Placed || Start.inner.word >= 0) return false; const int x = l.pens[0].x.word; double v; const bool back = Any && p.x < Last.x - em / 3, still = Any && std::fabs(p.y - Last.y) < em / 2;
  if (Beside.all.empty()) {
    if (Any && !back) return false; Beside.pages = 0; const int from = x < GlyphPen::StackWords ? 0 : x - (x - GlyphPen::StackWords) % GlyphPen::BaseWords, to = x < GlyphPen::StackWords ? GlyphPen::StackWords : from + GlyphPen::BaseWords;
    for (int w = (std::max)(from, x - 4); w <= x + 4 && w < to; w++) for (int real = 0; real < 2; real++) { const GlyphPen::Slot s{w, real != 0}; if (w != x && w != l.pens[0].y.word && Value(stack, l.bases, s, &v)) Beside.all.push_back({s, v}); }
    return false;
  }
  if (back && still && !Flat && Beside.pages >= 2) for (const GlyphPen::Rows::One &o : Beside.all) if (Value(stack, l.bases, o.slot, &v) && v - o.first >= em * 0.8 && v - o.first <= em * 3.5) {
    Start.inner = o.slot; Start.row0 = o.first; Start.base = Start.y0; Changed = true; return true;
  }
  Beside.all.erase(std::remove_if(Beside.all.begin(), Beside.all.end(), [&](const GlyphPen::Rows::One &o) { return !Value(stack, l.bases, o.slot, &v) || v != o.first; }), Beside.all.end());
  if (back) Beside.pages++; return false;
}
// a character of the dialogue; true: the game is not to draw it
static bool Take(const Call &c, Lane &l) {
  Pen &pen = l.pens[0]; const double em = l.cell / pen.scale; Point p{0, 0}; Blind = false; if (!Value(c.stack, l.bases, pen.x, &p.x) || !RowOf(c.stack, l, p.x, em, &p.y, &Held)) { Blind = true; return false; }
  bool turn = false; Taken++; Written++; WroteAt = c.now;
  const bool joined = Joined; Joined = false;
  if (joined) { // the stack around it is another one now: what stands still there may still be the row's number, what differs says nothing about a row
    turn = true; if (!Row.known && Row.all.size()) { Row.still(Words(c.stack, l.bases)); if (Row.all.empty()) { Lose("no number is the row's"); return false; } }
  } else if (Start.inner.word < 0 && Row.all.size() && Any && p.x < Last.x - em / 3) {
    turn = !Row.turned(Words(c.stack, l.bases), em); if (Row.all.empty()) { Lose("no number is the row's"); return false; }
    if (Row.known) {
      const double was = Flat ? 0 : First.y, is = Row.all[0].first; pen.y = Row.all[0].slot; Twins = TwinsOf(Words(c.stack, l.bases), l.bases, pen, false); if (!Value(c.stack, l.bases, pen.y, &p.y)) { Blind = true; return false; }
      Where.dy -= (int)std::floor(is) - (int)std::floor(was); Last.y += is - was; First.y = is; if (Flat) { Start.y0 = Start.y1 = is; Changed = true; } Flat = false;
    }
  }
  if (Any && c.ch == LastCh && p.x == Last.x && p.y == Last.y) return Active; // drawn once more at one place
  if (Further(c.stack, l, p, em)) { turn = false; RowOf(c.stack, l, p.x, em, &p.y, &Held); }
  const bool row = Any && std::fabs(p.y - Last.y) < em / 2;
  if (!Any || turn || GlyphPen::Turns(Last, p, em) || (row && p.x == Last.x)) { Turn(c.now); if (Placed) Begun(c, l, p); } // two letters at one place: pages of one letter each
  else if (!row) { if (!Placed || Found) Said += '\n'; }
  else if (p.x - Last.x > em * 1.6) { // it keeps the pictures it had before, and does not ask for them again: not every character comes this way
    Gaps++; if (Taken > 60 && Gaps * 5 > Taken) { Lane done = l; done.dead = true; done.shots.clear(); Lose("characters kept by the game"); Lanes.push_back(done); return false; }
    if (Placed && !Now.glyphs.empty()) { const BodyPage::Glyph &g = Now.glyphs.back(); Now.glyphs.push_back({{g.at.x + g.at.w, g.at.y, g.at.w, "\xE3\x80\x80"}, g.size, g.rgb}); }
  }
  Last = p; LastCh = c.ch; Any = true; AfterSmall = false;
  if (c.ch >= 0xe000 && c.ch < 0xf900) return false; // the reader has no picture for it
  if (!Placed || Found) { Said += Utf8(c.ch); SaidAt = c.now; return false; }
  if (!Fresh) return false; // the page the places were read from is the game's own to its end
  const long size = std::lround(em), x = (long)std::floor(p.x) + Where.dx, y = (long)std::floor(p.y) + Where.dy - std::lround(l.rise / pen.scale);
  Now.glyphs.push_back({{x, y, (std::max)(1L, (long)c.gm->gmCellIncX / pen.scale), Utf8(c.ch)}, size, Where.rgb});
  Readings(); Page.show(Now, c.now); return Active;
}
// one reading seen in the picture is enough where all that fitted it say the same place now; else a second one decides
static bool Agree(const unsigned *stack) {
  double x = 0, y = 0, a, b;
  for (size_t i = 0; i < Pairs.size(); i++) {
    if (!Value(stack, SmallBases, Pairs[i].x, &a) || !Value(stack, SmallBases, Pairs[i].y, &b)) return false;
    if (!i) { x = a; y = b; } else if (a != x || b != y || Pairs[i].down != Pairs[0].down) return false;
  }
  return !Pairs.empty();
}
static bool Kanji(const std::string &c) { return c.size() == 3 && (((unsigned char)c[0] >= 0xe4 && (unsigned char)c[0] <= 0xe9) || c == "\xE3\x80\x85"); }
static void Remember_(const Call &c, const Lane &l, double left, double em, bool hidden) {
  if (SmallBases.empty()) SmallBases = Bases(c.stack);
  if (Pending.empty() || Pending.back().page != Pages || Pending.back().hidden != hidden || c.now - Pending.back().last > Quiet || Pending.back().over.right != Last.x) {
    if (Pending.size() >= 4) return;
    Pending.push_back({{}, {left, Last.x, Last.y, em, Where.dx, Where.dy, l.pens[0].scale, (int)std::lround((l.tall - c.tall) / l.pens[0].scale)}, SmallBases, Pages, c.now, hidden});
  }
  Run &r = Pending.back(); r.last = c.now; if (r.shots.size() < 16) r.shots.push_back(Picture(c, SmallBases));
}
// small characters while the dialogue is written: its readings
static bool TakeSmall(const Call &c, Lane &l) {
  const double em = l.cell / l.pens[0].scale; if (!AfterSmall) { Runs++; AfterSmall = true; }
  if (Confirmed == 1 && Agree(c.stack)) { Confirmed = 2; Changed = true; }
  double x, y; if (Confirmed >= 2 && !Flat && Fresh && Value(c.stack, SmallBases, Pairs[0].x, &x) && Value(c.stack, SmallBases, Pairs[0].y, &y) && y <= Last.y - em * 0.2 && y >= Last.y - em * 1.8) {
    const long size = std::lround(c.cell / l.pens[0].scale);
    Small.push_back({(long)x + Where.dx, (long)y + Where.dy - Pairs[0].down - std::lround(c.rise / l.pens[0].scale), (std::max)(1L, (long)c.gm->gmCellIncX / l.pens[0].scale), size, Utf8(c.ch), Runs});
    Readings(); if (!Now.glyphs.empty()) Page.show(Now, c.now); return Active;
  }
  // kana right after a kanji of the page that is being typed: its reading, wherever the game puts it
  size_t kanji = 0; while (kanji < Now.glyphs.size() && Kanji(Now.glyphs[Now.glyphs.size() - 1 - kanji].at.text)) kanji++;
  if (Fresh && kanji && c.ch >= 0x3041 && c.ch <= 0x30ff && c.now - WroteAt < 500) {
    if (!Flat) Remember_(c, l, (double)Now.glyphs[Now.glyphs.size() - kanji].at.x - Where.dx, em, true);
    Small.push_back({0, 0, 0, std::lround(c.cell / l.pens[0].scale), Utf8(c.ch), Runs, Now.glyphs.size(), kanji}); Readings(); Page.show(Now, c.now); return Active;
  }
  if (!Flat && Confirmed < 2) Remember_(c, l, 0, em, false);
  return false;
}
static bool Belongs(const Call &c, const Lane &l) {
  return c.stack[0] == l.back && c.cell == l.cell && ((uintptr_t)c.stack == l.sp || (Object && (size_t)ObjectWord < Deep(c.stack) && c.stack[ObjectWord] == Object));
}
static bool Goes(const unsigned *stack, const Lane &l, double em) { // on from the last character
  Point p{0, 0}; double held = Held; if (!Any || !Value(stack, l.bases, l.pens[0].x, &p.x) || !RowOf(stack, l, p.x, em, &p.y, &held)) return false;
  return Flat || std::fabs(p.y - Last.y) < em / 2 ? p.x >= Last.x && p.x - Last.x <= em * 1.6 : !GlyphPen::Turns(Last, p, em);
}
// Two places of the program can call the routine from one depth of the stack: a name's is not the dialogue's unless it goes on where the
// dialogue stands, or begins where its pages do (a page may be typed by one call and finished by another)
static bool Elses(const Call &c, const Lane &l) {
  if (!Placed || (uintptr_t)c.stack != l.sp) return false; const Mark by = Caller(true); if (by.word < 0 || Calls(c.stack, by)) return false;
  Point p{0, 0}; const Pen &pen = l.pens[0]; const double em = l.cell / pen.scale; if (Head(c.stack, l.bases, pen, em, Flat, Start, Sign, &p)) return false;
  return !Goes(c.stack, l, em);
}
static bool Seen(const Call &c) {
  Drawer = GetCurrentThreadId(); if (!host_connected) return false;
  if (Mine < 0 && !Known(c)) { Learn(c); return false; }
  Lane &l = Lanes[Mine]; const bool own = (Belongs(c, l) && !Elses(c, l)) || (Placed && c.stack[0] == l.back && c.cell == l.cell && Joins(c, l));
  Blind = false; if (own) { Point p; const double em = l.cell / l.pens[0].scale; if (Placed && !Joined && !Twins.empty() && !Goes(c.stack, l, em) && !Head(c.stack, l.bases, l.pens[0], em, Flat, Start, Sign, &p)) Mended(c.stack, l, &p);
    const bool taken = Take(c, l); if (Mine >= 0 && !Placed) Learn(c); if (!Blind || !Placed) { Astray = AstraySteps = 0; return taken; } }
  if (Placed && Any && c.cell <= l.cell * 0.7 && c.now - Page.grown < 2000) return TakeSmall(c, l);
  // typed in the dialogue's size, character after character, and none of it is known to be the dialogue: it goes on somewhere else (another
  // box, another part of the program). Names, options and the history are there at once
  if (Placed && c.cell == l.cell) {
    bool alien = false; for (const Writer &o : Others_) alien |= o.sp == (uintptr_t)c.stack; if (c.now - AstrayAt > 1500) Astray = AstraySteps = 0;
    { if (Astray++ && c.now != AstrayAt) AstraySteps++; AstrayAt = c.now; if (Astray >= 8 && AstraySteps >= 5) {
      if (alien) { Others_.erase(std::remove_if(Others_.begin(), Others_.end(), [&](const Writer &o) { return o.sp == (uintptr_t)c.stack; }), Others_.end()); Aliens.clear(); Astray = AstraySteps = 0; Changed = true; return false; } // no name is typed: from its next page on it is the dialogue
      Lose(Blind ? "its numbers cannot be read any more" : c.stack[0] == l.back ? "typed by the same routine, not where the pages begin" : "typed by another routine"); Learn(c); if (!Lanes.empty()) Lanes.back().total++; /* it did not begin here */ return false; } }
  }
  if (c.now - OtherAt > 300) Others = 0; OtherAt = c.now; if (++Others >= 8) BurstAt = c.now; return false;
}
static void On(HDC dc, wchar_t ch, UINT format, const GLYPHMETRICS *gm, DWORD size, void *buf, const MAT2 *m, DWORD got, const unsigned *stack) {
  const DWORD last = GetLastError(); const UINT kind = format & ~(UINT)GGO_UNHINTED; TEXTMETRICW t;
  if (buf && gm && got != GDI_ERROR && ch && (kind == GGO_BITMAP || (kind >= GGO_GRAY2_BITMAP && kind <= GGO_GRAY8_BITMAP)) && GetTextMetricsW(dc, &t)) {
    const double k = m ? m->eM11.value + m->eM11.fract / 65536.0 : 1.0;
    const Call c{ch, kind, gm, size, (unsigned char *)buf, stack, (t.tmHeight - t.tmInternalLeading) * k, (t.tmAscent - t.tmInternalLeading) * k, t.tmAscent * k, GetTickCount()};
    if (Alone([&] { return (int)Seen(c); })) memset(buf, 0, got < size ? got : size);
  }
  SetLastError(last);
}
static __declspec(noinline) DWORD WINAPI OutlineA(HDC dc, UINT ch, UINT format, LPGLYPHMETRICS gm, DWORD size, LPVOID buf, const MAT2 *m) {
  const DWORD r = RealA(dc, ch, format, gm, size, buf, m); if (!buf || (format & GGO_GLYPH_INDEX)) return r;
  char s[2] = {(char)(ch >> 8), (char)ch}; wchar_t w[2] = {}; const bool two = (ch & 0xff00) != 0;
  if (MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, two ? s : s + 1, two ? 2 : 1, w, 2) == 1) On(dc, w[0], format, gm, size, buf, m, r, (const unsigned *)_AddressOfReturnAddress());
  return r;
}
static __declspec(noinline) DWORD WINAPI OutlineW(HDC dc, UINT ch, UINT format, LPGLYPHMETRICS gm, DWORD size, LPVOID buf, const MAT2 *m) {
  const DWORD r = RealW(dc, ch, format, gm, size, buf, m); if (!buf || (format & GGO_GLYPH_INDEX) || ch > 0xffff) return r;
  On(dc, (wchar_t)ch, format, gm, size, buf, m, r, (const unsigned *)_AddressOfReturnAddress()); return r;
}

static std::string (*Remembered)() = [] { return EngineLearned::Find("gdi"); }; // the self-test brings its own
// one round of the watcher: places are looked for while the text rests on the screen; the game never waits for the search
static void Search(unsigned long now) {
  Lane l; int at = -1; std::vector<Run> runs; unsigned page = 0;
  Alone([&] {
    if (Mine >= 0 && Placed) {
      // the character is in the picture when the game has painted, not when it was handed over: looked for more than once
      for (size_t i = 0; i < Pending.size();) { Run &r = Pending[i]; if (r.page != Pages) { Pending.erase(Pending.begin() + i); continue; } if (now - r.last >= 60 && (int)(now - r.next) >= 0) { r.next = now + 200; r.tries++; runs.push_back(r); if (r.hidden || r.tries >= 8) { Pending.erase(Pending.begin() + i); continue; } } i++; }
      page = Pages; return 0; }
    for (size_t i = 0; i < Lanes.size() && at < 0; i++) {
      Lane &x = Lanes[i]; if (x.dead || (Mine >= 0 && (int)i != Mine) || x.total == x.tried || x.shots.size() < GlyphPen::Enough || now - x.last < Quiet) continue;
      x.tried = x.total; if (Mine >= 0 || Typed(x)) { l = x; at = (int)i; }
    }
    return 0;
  });
  GlyphPen::Picture p;
  for (const Run &r : runs) {
    p = GlyphPen::Picture(); if (r.page != page || (!r.hidden && !(Look ? Look(&p) : Grab(&p)))) continue; // what was left out is in no picture: its numbers have to do
    std::vector<GlyphPen::Pair> left = GlyphPen::Small(p, r.shots, r.over, Pairs.empty() ? nullptr : &Pairs); double x = 0;
    if (left.empty() || !GlyphPen::Read(r.shots[0].words, left[0].x, &x)) continue;
    Alone([&] { if (!Confirmed || x != PairX) { Pairs = left; PairX = x; Confirmed++; Changed = true; Msg::Log("ToMe_DRAWRUN engine=gdi readings placed (%d)", (int)left.size()); }
      for (size_t i = 0; i < Pending.size(); i++) if (Pending[i].page == r.page && !Pending[i].hidden && Pending[i].last == r.last) Pending.erase(Pending.begin() + i--); return 0; });
  }
  if (at < 0) return;
  std::vector<Pen> flat, pens = GlyphPen::Solve(l.shots, &flat); bool sieved = false; if (pens.empty() && flat.empty() && (sieved = Sieve(&l))) pens = GlyphPen::Solve(l.shots, &flat); if (pens.empty() && flat.empty()) return;
  GlyphPen::Place best; Pen pen = pens.empty() ? flat[0] : pens[0]; const bool seen = Look ? Look(&p) : Grab(&p); bool tried = false;
  if (seen) for (const Pen &q : pens) {
    const double em = l.cell / q.scale; size_t from = 0; bool rows = false; for (size_t i = 1; i < q.at.size(); i++) if (GlyphPen::Turns(q.at[i - 1], q.at[i], em)) from = i;
    for (size_t i = from + 1; i < q.at.size(); i++) rows |= q.at[i].y > q.at[i - 1].y + em / 2;
    if (!rows || q.at.size() - from < 8) continue; // one row says nothing about the step to the next
    tried = true; const GlyphPen::Place w = GlyphPen::Locate(p, l.shots, q, from); if (w.found && w.score > best.score + 0.02) { best = w; pen = q; }
  }
  // no text of two rows yet: a page of one row says where the row stands, and one more page that it always does
  Seen_ first = First; if (first.lane != at) first = Seen_(); GlyphPen::Rows rows; bool one = false;
  if (seen && !best.found) for (const Pen &q : flat) {
    size_t from = 0; for (size_t i = 1; i < q.at.size(); i++) if (q.at[i].x < q.at[i - 1].x) from = i;
    // a page begins after a wait; a row that goes on at the pace of the typing is the second one of its page, and the place would be a row too low
    if (from ? l.shots[from].at - l.shots[from - 1].at < 100 : l.total != l.shots.size()) continue;
    const size_t start = l.total - q.at.size() + from; // of all its characters, the first of this page
    if (first.lane < 0) { if (q.at.size() - from >= 8) { const GlyphPen::Place w = GlyphPen::Locate(p, l.shots, q, from); if (w.found && w.score > first.where.score + 0.02) { first.where = w; first.x = q.x; first.start = start; } } continue; }
    if (first.x.word != q.x.word || first.x.real != q.x.real || first.start == start) continue;
    if (!GlyphPen::Stands(p, l.shots, q, from, first.where)) { if (++first.missed >= 4) first = Seen_(); break; }
    const size_t back = l.total - first.start; std::vector<Shot> since(l.shots.end() - (std::min)(back, l.shots.size()), l.shots.end());
    rows.learn(since); if (!rows.all.empty()) { best = first.where; pen = q; one = true; } break;
  }
  if (first.where.found && first.lane < 0) first.lane = at;
  Alone([&] {
    Lane &x = Lanes[at]; if (x.total != x.tried) return 0; // it went on meanwhile: the picture may be of the next page
    if (sieved) { x.shots = l.shots; x.total = x.tried = l.total; }
    if (first.lane == at || First.lane == at) First = first;
    if (!best.found && (first.lane >= 0 || pens.empty())) return 0;
    if (!EngineBody::Take("gdi")) { Lanes.clear(); return 0; } // another layer has the dialogue: Watch gives the program its import back
    // pages of one row each have more numbers that look like a pen: the picture decides. Only a text whose picture cannot be had is taken for its words alone
    if (!best.found && Mine < 0 && (!tried || ++x.missed < 4)) return 0;
    if (Mine < 0) { x.pens = {pen}; Any = false; Mine = at; InterlockedExchange(&FoundOne, 1); Msg::Log("ToMe_DRAWRUN engine=gdi body: text at %x size %d/%d", (unsigned)x.back, (int)x.cell, pen.scale); }
    if (!best.found) return 0;
    Start = Begins(); Beside = Beside_(); Held = 0; Sign = Mark(); Kept.on = false; Others_.clear(); Aliens.clear(); Written = 0;
    x.pens = {pen}; Flat = one; Row = rows; First = first; Where = best; Width = p.w; Height = p.h; Placed = true; Fresh = false; Said.clear();
    Last = pen.at.back(); LastCh = x.shots.back().ch; Any = true;
    if (pen.x.word >= GlyphPen::StackWords) { ObjectWord = x.bases[(pen.x.word - GlyphPen::StackWords) / GlyphPen::BaseWords]; Object = x.shots.back().words[ObjectWord]; }
    size_t page0 = 0; // where the pages it was found on begin
    for (size_t i = 0; i < pen.at.size(); i++) if (i ? (one ? pen.at[i].x < pen.at[i - 1].x : GlyphPen::Turns(pen.at[i - 1], pen.at[i], x.cell / pen.scale)) : x.total == x.shots.size()) {
      const Point &b = pen.at[i]; Begins &s = Start; if (!s.n++) { s.x0 = s.x1 = b.x; s.y0 = s.y1 = b.y; } else { s.x0 = (std::min)(s.x0, b.x); s.x1 = (std::max)(s.x1, b.x); s.y0 = (std::min)(s.y0, b.y); s.y1 = (std::max)(s.y1, b.y); }
      s.steady = HeadWords = x.shots[i].words; page0 = i; s.n = 1; Changed = true;
    }
    // of the last page only: a name written from the same depth of the stack may be among the ones before it
    for (size_t k = page0; k < x.shots.size(); k++) for (size_t i = 0; i < Start.steady.size() && i < x.shots[k].words.size(); i++) if (x.shots[k].words[i] != Start.steady[i]) Start.steady[i] = 0x7fffffff;
    // a text of the same call and size, there at once within a quarter of a second of this one: a name, not the dialogue from another place of the program (that one is typed). One of another caller is told apart by that already
    const Mark by = Caller(); for (const Lane &o : Lanes) if (&o != &x && o.back == x.back && o.cell == x.cell && !o.shots.empty() && AtOnce(o) && (by.word < 0 || o.shots[0].words[by.word] == by.value)) {
      bool near_ = false; for (const Shot &a : o.shots) for (const Shot &b : x.shots) near_ |= a.at - b.at < Quiet || b.at - a.at < Quiet;
      if (near_) { std::vector<unsigned> words(o.shots[0].words.begin(), o.shots[0].words.begin() + GlyphPen::StackWords); Alien({o.sp, 0}, words); }
    }
    if (!x.shots.empty()) Twins = TwinsOf(x.shots.back().words, x.bases, pen, one); for (size_t k = page0; k < x.shots.size(); k++) Narrow(x.shots[k].words, x.bases);
    // its text goes to the reader: the stream is known by the time the next page is left out, not two seconds into that page
    for (size_t k = page0; k < x.shots.size(); k++) {
      const Point &b = pen.at[k]; if (k > page0) { const Point &a = pen.at[k - 1]; if (a.x == b.x && a.y == b.y && x.shots[k].ch == x.shots[k - 1].ch) continue; if (b.y > a.y + x.cell / pen.scale / 2) Said += '\n'; }
      Said += Utf8(x.shots[k].ch);
    }
    Found = true; SaidAt = x.shots.back().at; Written = x.shots.size(); WroteAt = x.shots.back().at; Joined = false;
    Msg::Log("ToMe_DRAWRUN engine=gdi body on: moved %d,%d agrees %d%%", best.dx, best.dy, (int)(best.score * 100));
    for (Lane &o : Lanes) { o.shots.clear(); o.shots.shrink_to_fit(); }
    return 0;
  });
}
// what the game shows where the line stands, once the line rests; and after somebody else's text, whether that is still there
static void Cover(unsigned long now) {
  int x0 = Width, y0 = Height, x1 = 0, y1 = 0, does = 0; unsigned page = 0; size_t n = 0;
  Alone([&] {
    if (!Placed || !Fresh || Now.glyphs.empty()) return 0;
    for (const BodyPage::Glyph &g : Now.glyphs) { x0 = (std::min)(x0, (int)g.at.x); y0 = (std::min)(y0, (int)g.at.y); x1 = (std::max)(x1, (int)(g.at.x + g.at.w)); y1 = (std::max)(y1, (int)(g.at.y + g.size)); }
    page = Pages; n = Now.glyphs.size(); const bool other = BurstAt && now - BurstAt <= Opens;
    if (Away || (other && GroundOf)) { does = 2; x0 = Ground.x; y0 = Ground.y; x1 = x0 + Ground.is.w; y1 = y0 + Ground.is.h; } else if (!other && GroundOf != n && now - Page.grown >= Quiet) does = 1;
    return 0;
  });
  x0 = (std::max)(x0, 0); y0 = (std::max)(y0, 0); x1 = (std::min)(x1, Width); y1 = (std::min)(y1, Height); if (!does || x1 - x0 < 4 || y1 - y0 < 4) return;
  GlyphPen::Picture p;
  if (!Look) { if (!Grab(&p, x0, y0, x1 - x0, y1 - y0)) return; }
  else { GlyphPen::Picture all; if (!Look(&all)) return; p.w = x1 - x0; p.h = y1 - y0; for (int y = y0; y < y1; y++) p.px.insert(p.px.end(), &all.px[(size_t)y * all.w + x0], &all.px[(size_t)y * all.w + x0] + p.w); }
  Alone([&] {
    if (page != Pages) return 0;
    if (does == 1) { if (Now.glyphs.size() == n && !(BurstAt && now - BurstAt <= Opens)) { Ground = {x0, y0, p}; GroundOf = n; } return 0; }
    size_t other = 0; for (size_t i = 0; i < p.px.size(); i++) other += GlyphPen::Apart(p.px[i], Ground.is.px[i]) > 24;
    if (!Away && other * 20 > p.px.size() * 7) { Away = true; Msg::Log("ToMe_DRAWRUN engine=gdi window=0"); }
    else if (Away && other * 20 < p.px.size() * 3) { Back(); BurstAt = 0; }
    return 0;
  });
}
static void Round(bool asked, unsigned long now) {
  if (host_connected && !Looked && Mine < 0) { Kept_ k; const std::string t = Remembered(); if (!t.empty()) { Looked = true; if (Comes(t, &k)) Alone([&] { Kept = k; InterlockedExchange(&FoundOne, 1); return 0; }); else EngineLearned::Forget("gdi"); } }
  Search(now); Cover(now); std::string known;
  if (Alone([&] { const bool drop = Drop; Drop = false; if (drop) Kept.on = false; return (int)drop; })) { // the game does otherwise now: it is learned again, and the game's own text is on the screen until then
    MeguLitGdiHide::EngineHides = false; InterlockedExchange(&Hide, 0); EngineBody::Lost("gdi"); EngineLearned::Forget("gdi");
  }
  Alone([&] { if (Changed) { known = KnownText(); Changed = known.empty(); } return 0; }); if (!known.empty()) EngineLearned::Say("gdi", known);
  if (host_connected && FoundOne && !InterlockedExchange(&Named, 1)) { BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=gdi found"); }
  const bool ready = Placed || Kept.on; if (ready) EngineBody::Ready("gdi", true);
  if (InterlockedExchange(&Hide, asked && ready) != (LONG)(asked && ready) && asked && ready) BodyStream::Undrawn("gdi");
  Alone([&] {
    if (!Hide && Active) { Back(); Page.leave(); Active = Fresh = false; Page.setHide(false); } // what was left out is not on the screen: the next page is the game's
    Page.tick(now); if (!Said.empty() && now - SaidAt >= Rest) { BodyStream::Speak(Said.c_str()); Said.clear(); }
    return 0;
  });
}
// the program's own imports: nobody else's calls, and no other hook is touched. was: where the real one is kept; none: it is put back
static bool Import(HMODULE exe, const char *name, void *to, void **was) {
  BYTE *b = (BYTE *)exe; const IMAGE_NT_HEADERS *nt = (IMAGE_NT_HEADERS *)(b + ((IMAGE_DOS_HEADER *)b)->e_lfanew); const IMAGE_DATA_DIRECTORY &d = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT];
  if (!d.VirtualAddress) return false; void *real = (void *)GetProcAddress(GetModuleHandleW(L"gdi32.dll"), name); if (!real) return false;
  for (IMAGE_IMPORT_DESCRIPTOR *i = (IMAGE_IMPORT_DESCRIPTOR *)(b + d.VirtualAddress); i->Name; i++) {
    if (_stricmp((char *)b + i->Name, "gdi32.dll")) continue;
    for (void **t = (void **)(b + i->FirstThunk); *t; t++) if (*t == (was ? real : to)) { if (was) *was = real; DWORD old; if (!VirtualProtect(t, 4, PAGE_READWRITE, &old)) return false; InterlockedExchangePointer(t, was ? to : real); VirtualProtect(t, 4, old, &old); return true; }
  }
  return false;
}
static bool Install() { __try { const HMODULE exe = GetModuleHandleW(nullptr); const bool a = Import(exe, "GetGlyphOutlineA", (void *)OutlineA, (void **)&RealA), w = Import(exe, "GetGlyphOutlineW", (void *)OutlineW, (void **)&RealW); return a || w; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static void Remove() { __try { const HMODULE exe = GetModuleHandleW(nullptr); Import(exe, "GetGlyphOutlineA", (void *)OutlineA, nullptr); Import(exe, "GetGlyphOutlineW", (void *)OutlineW, nullptr); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static bool In = false;
// line: the control file's first line. A program without the import has nothing changed and is asked no more
static bool Step(const std::string &line, unsigned long now) {
  const bool want = EngineBody::GlyphWatch(line) && !EngineBody::Others("gdi");
  if (want && !In) { Alone([] { Any = false; return 0; }); if (!(In = Install())) return false; }
  if (In) Round(want && EngineBody::Control(), now);
  if (!want && In) { Remove(); In = false; }
  return !EngineBody::Others("gdi");
}
static DWORD WINAPI Watch(void *) {
  for (;; Sleep(100)) { unsigned char raw[512]; const size_t n = host_connected ? EngineBody::File(raw, sizeof raw) : 0; if (!Step(EngineBody::FirstLine(raw, n), GetTickCount())) return 0; }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { EngineBody::Renew(); InterlockedExchange(&Named, 0); return; } // a new bridge is told again (Round)
  // nothing is changed before MeguLit asks for it
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace GdiGlyphBody { static void Arm() {} }
#endif

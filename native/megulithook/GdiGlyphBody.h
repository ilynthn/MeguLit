// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody for a game the library knows no engine for, which has GDI rasterise its text one character at a time and puts the
// pictures on its screen itself (docs/engine-gdi-glyph.md). The program's own calls of GetGlyphOutline are watched (its import table, so
// GDI and everybody else's hooks stay as they are): one call that takes a picture is one character, whatever it is drawn with after that.
//   - which characters belong together: the same call, from the same depth of the stack, in the same size. A name, options and the
//     history come from other places of the program and stay the game's;
//   - the dialogue is the one that is typed. Its places are found once, on its first text of two rows or on two pages of one row
//     (GlyphPen.h), while the game still shows it: until then nothing here says a word and the game is read as before;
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
namespace GdiGlyphBody {
using GlyphPen::Shot; using GlyphPen::Pen; using GlyphPen::Point;
typedef DWORD(WINAPI *OutlineFn)(HDC, UINT, UINT, LPGLYPHMETRICS, DWORD, LPVOID, const MAT2 *);
static OutlineFn RealA = nullptr, RealW = nullptr;
enum : unsigned long { Quiet = 250, Rest = 600, Opens = 1500 }; // Opens: how long after its text a history may take to be on the screen
enum : size_t { Tries = 400 };        // characters after which a text without a pen is left alone
struct Lane {                          // the characters of one call, one depth, one size
  uintptr_t back, sp; double cell, rise, tall; unsigned long last = 0; size_t total = 0, tried = 0; bool dead = false; int missed = 0;
  std::vector<int> bases; std::vector<Shot> shots; std::vector<Pen> pens;
};
struct Letter { long x, y, w, size; std::string text; unsigned run; };
struct Run { std::vector<Shot> shots; GlyphPen::Over over; std::vector<int> bases; unsigned page; unsigned long last; };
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

static bool Readable(uintptr_t at, size_t n) {
  if (at < 0x10000 || (at & 3)) return false;
  MEMORY_BASIC_INFORMATION m; if (!VirtualQuery((void *)at, &m, sizeof m) || m.State != MEM_COMMIT || (m.Protect & (PAGE_GUARD | PAGE_NOACCESS))) return false;
  return (m.Protect & (PAGE_READWRITE | PAGE_WRITECOPY | PAGE_EXECUTE_READWRITE | PAGE_EXECUTE_WRITECOPY)) && at + n <= (uintptr_t)m.BaseAddress + m.RegionSize;
}
static size_t Deep(const unsigned *stack) { const size_t n = ((uintptr_t)((NT_TIB *)NtCurrentTeb())->StackBase - (uintptr_t)stack) / 4; return n < GlyphPen::StackWords ? n : GlyphPen::StackWords; }
// the objects the frames point to, chosen on a text's first character: the same places of the stack are looked at from then on
static std::vector<int> Bases(const unsigned *stack) {
  std::vector<int> out; std::vector<unsigned> had; const size_t n = Deep(stack);
  for (size_t i = 1; i < n && out.size() < GlyphPen::Bases; i++) {
    const unsigned p = stack[i]; if (p >= (uintptr_t)stack && p < (uintptr_t)(stack + n)) continue;
    if (std::find(had.begin(), had.end(), p) != had.end() || !Readable(p, GlyphPen::BaseWords * 4)) continue;
    had.push_back(p); out.push_back((int)i);
  }
  return out;
}
static std::vector<unsigned> Words(const unsigned *stack, const std::vector<int> &bases) {
  std::vector<unsigned> w(GlyphPen::StackWords + bases.size() * GlyphPen::BaseWords, 0x7fffffff); const size_t n = Deep(stack);
  std::memcpy(w.data(), stack, n * 4);
  for (size_t b = 0; b < bases.size(); b++) if ((size_t)bases[b] < n && Readable(stack[bases[b]], GlyphPen::BaseWords * 4)) std::memcpy(&w[GlyphPen::StackWords + b * GlyphPen::BaseWords], (void *)(uintptr_t)stack[bases[b]], GlyphPen::BaseWords * 4);
  return w;
}
static bool Value(const unsigned *stack, const std::vector<int> &bases, GlyphPen::Slot s, double *v) {
  std::vector<unsigned> one(1);
  if (s.word < GlyphPen::StackWords) { if ((size_t)s.word >= Deep(stack)) return false; one[0] = stack[s.word]; }
  else { const size_t b = (s.word - GlyphPen::StackWords) / GlyphPen::BaseWords, m = (s.word - GlyphPen::StackWords) % GlyphPen::BaseWords; const unsigned p = stack[bases[b]]; if (!Readable(p, GlyphPen::BaseWords * 4)) return false; one[0] = ((unsigned *)(uintptr_t)p)[m]; }
  return GlyphPen::Read(one, {0, s.real}, v);
}

struct Call { wchar_t ch; UINT format; const GLYPHMETRICS *gm; DWORD size; unsigned char *buf; const unsigned *stack; double cell, rise, tall; unsigned long now; }; // of the font: its size, and what of it and of its whole cell stands over the foot of the row
static Shot Picture(const Call &c, const std::vector<int> &bases) {
  Shot s; s.ch = c.ch; s.inc = c.gm->gmCellIncX; s.ox = c.gm->gmptGlyphOrigin.x; s.oy = c.gm->gmptGlyphOrigin.y; s.bw = c.gm->gmBlackBoxX; s.bh = c.gm->gmBlackBoxY; s.at = c.now;
  s.levels = c.format == GGO_BITMAP ? 0 : c.format == GGO_GRAY2_BITMAP ? 4 : c.format == GGO_GRAY4_BITMAP ? 16 : 64; s.stride = s.levels ? (s.bw + 3) & ~3 : (s.bw + 31) / 32 * 4;
  const size_t n = (size_t)s.stride * s.bh; if (n && n <= c.size && n <= 65536) s.bits.assign(c.buf, c.buf + n);
  s.words = Words(c.stack, bases); return s;
}
static void Learn(const Call &c) {
  Lane *l = nullptr; for (Lane &x : Lanes) if (x.back == c.stack[0] && x.sp == (uintptr_t)c.stack && x.cell == c.cell) l = &x;
  if (!l) { if (Lanes.size() >= 24) return; Lanes.push_back(Lane{c.stack[0], (uintptr_t)c.stack, c.cell, c.rise, c.tall}); l = &Lanes.back(); l->bases = Bases(c.stack); }
  l->total++; l->last = c.now; if (l->dead) return;
  if (l->pens.empty() && l->total > Tries) { l->dead = true; l->shots.clear(); return; }
  if (l->shots.size() >= GlyphPen::Most) l->shots.erase(l->shots.begin());
  l->shots.push_back(Picture(c, l->bases));
}
// only the dialogue is typed
static bool Typed(const Lane &l) {
  if (l.shots.size() < GlyphPen::Enough) return false;
  const size_t from = l.shots.size() - GlyphPen::Enough; int steps = 0; for (size_t i = from + 1; i < l.shots.size(); i++) steps += l.shots[i].at != l.shots[i - 1].at;
  return steps >= 5 && l.shots.back().at - l.shots[from].at >= 150;
}
static std::string Utf8(wchar_t c) { char b[8]; const int n = WideCharToMultiByte(CP_UTF8, 0, &c, 1, b, 8, nullptr, nullptr); return std::string(b, n > 0 ? n : 0); }

static void Readings() {
  Now.readings.clear();
  for (size_t i = 0; i < Small.size();) {
    size_t k = i; std::string text; long right = 0; for (; k < Small.size() && Small[k].run == Small[i].run; k++) { text += Small[k].text; right = Small[k].x + Small[k].w; }
    size_t from = 0, n = 0;
    for (size_t g = 0; g < Now.glyphs.size(); g++) {
      const BodyPage::Glyph &b = Now.glyphs[g]; const long middle = b.at.x + b.at.w / 2, down = b.at.y - Small[i].y;
      if (down > 0 && down <= b.size * 2 && middle >= Small[i].x - 3 && middle <= right + 3) { if (!n) from = g; n++; }
    }
    if (n) Now.readings.push_back({from, n, text}); i = k;
  }
}
static bool Fitting() { int w, h; return Look != nullptr || (Client(&w, &h) && w == Width && h == Height); }
static void Back() { if (Away) { Away = false; Msg::Log("ToMe_DRAWRUN engine=gdi window=1"); } }
static void Turn(unsigned long) {
  Back(); GroundOf = 0; BurstAt = 0;
  if (!Said.empty()) { BodyStream::Speak(Said.c_str()); Said.clear(); }
  if (Placed) { Page.leave(); Fresh = true; Active = Hide && host_connected && Fitting(); Page.setHide(Active); }
  Now = BodyPage::Frame(); Now.width = Width; Now.height = Height; Now.rest = Rest; Small.clear(); Pages++;
}
// a character of the dialogue; true: the game is not to draw it
static bool Take(const Call &c, Lane &l) {
  Pen &pen = l.pens[0]; Point p{0, 0}; if (!Value(c.stack, l.bases, pen.x, &p.x) || (!Flat && !Value(c.stack, l.bases, pen.y, &p.y))) return false;
  const double em = l.cell / pen.scale; bool turn = false; Taken++;
  if (Row.all.size() && Any && p.x < Last.x - em / 3) {
    turn = !Row.turned(Words(c.stack, l.bases), em); if (Row.all.empty()) { if (Placed) { Page.leave(); Page.setHide(false); } Mine = -1; Placed = Active = false; return false; }
    if (Row.known) {
      const double was = Flat ? 0 : First.y, is = Row.all[0].first; pen.y = Row.all[0].slot; if (!Value(c.stack, l.bases, pen.y, &p.y)) return false;
      Where.dy -= (int)std::floor(is) - (int)std::floor(was); Last.y += is - was; First.y = is; Flat = false;
    }
  }
  if (Any && c.ch == LastCh && p.x == Last.x && p.y == Last.y) return Active; // drawn once more at one place
  const bool row = Any && std::fabs(p.y - Last.y) < em / 2;
  if (!Any || turn || GlyphPen::Turns(Last, p, em) || (row && p.x == Last.x)) Turn(c.now); // two letters at one place: pages of one letter each
  else if (!row) { if (!Placed) Said += '\n'; }
  else if (p.x - Last.x > em * 1.6) { // it keeps the pictures it had before, and does not ask for them again: not every character comes this way
    Gaps++; if (Taken > 60 && Gaps * 5 > Taken) { Msg::Log("ToMe_DRAWRUN engine=gdi body off: characters kept by the game"); l.dead = true; if (Placed) { Page.leave(); Page.setHide(false); } Mine = -1; Placed = Active = false; return false; }
    if (Placed && !Now.glyphs.empty()) { const BodyPage::Glyph &g = Now.glyphs.back(); Now.glyphs.push_back({{g.at.x + g.at.w, g.at.y, g.at.w, "\xE3\x80\x80"}, g.size, g.rgb}); }
  }
  Last = p; LastCh = c.ch; Any = true; AfterSmall = false;
  if (c.ch >= 0xe000 && c.ch < 0xf900) return false; // the reader has no picture for it
  if (!Placed) { Said += Utf8(c.ch); SaidAt = c.now; return false; }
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
// small characters while the dialogue is written: its readings
static bool TakeSmall(const Call &c, Lane &l) {
  if (Flat) return false; // over which row is not known yet
  const double em = l.cell / l.pens[0].scale; if (!AfterSmall) { Runs++; AfterSmall = true; }
  if (Confirmed == 1 && Agree(c.stack)) Confirmed = 2;
  if (Confirmed >= 2) {
    double x, y; if (!Value(c.stack, SmallBases, Pairs[0].x, &x) || !Value(c.stack, SmallBases, Pairs[0].y, &y) || y > Last.y - em * 0.2 || y < Last.y - em * 1.8 || !Fresh) return false;
    const long size = std::lround(c.cell / l.pens[0].scale);
    Small.push_back({(long)x + Where.dx, (long)y + Where.dy - Pairs[0].down - std::lround(c.rise / l.pens[0].scale), (std::max)(1L, (long)c.gm->gmCellIncX / l.pens[0].scale), size, Utf8(c.ch), Runs});
    Readings(); if (!Now.glyphs.empty()) Page.show(Now, c.now); return Active;
  }
  if (SmallBases.empty()) SmallBases = Bases(c.stack);
  if (Pending.empty() || Pending.back().page != Pages || c.now - Pending.back().last > Quiet || Pending.back().over.right != Last.x) {
    if (Pending.size() >= 4) return false;
    Pending.push_back({{}, {0, Last.x, Last.y, em, Where.dx, Where.dy, l.pens[0].scale, (int)std::lround((l.tall - c.tall) / l.pens[0].scale)}, SmallBases, Pages, c.now});
  }
  Run &r = Pending.back(); r.last = c.now; if (r.shots.size() < 16) r.shots.push_back(Picture(c, SmallBases)); return false;
}
static bool Belongs(const Call &c, const Lane &l) {
  return c.stack[0] == l.back && c.cell == l.cell && ((uintptr_t)c.stack == l.sp || (Object && (size_t)ObjectWord < Deep(c.stack) && c.stack[ObjectWord] == Object));
}
static bool Seen(const Call &c) {
  Drawer = GetCurrentThreadId(); if (!host_connected) return false;
  if (Mine < 0) { Learn(c); return false; }
  Lane &l = Lanes[Mine]; const bool own = Belongs(c, l);
  if (own) { const bool taken = Take(c, l); if (Mine >= 0 && !Placed) Learn(c); return taken; }
  if (Placed && Any && c.cell <= l.cell * 0.7 && c.now - Page.grown < 2000) return TakeSmall(c, l);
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

// one round of the watcher: places are looked for while the text rests on the screen; the game never waits for the search
static void Search(unsigned long now) {
  Lane l; int at = -1; std::vector<Run> runs; unsigned page = 0;
  Alone([&] {
    if (Mine >= 0 && Placed) { if (!Pending.empty() && now - Pending.back().last >= 60) { runs.swap(Pending); page = Pages; } return 0; }
    for (size_t i = 0; i < Lanes.size() && at < 0; i++) {
      Lane &x = Lanes[i]; if (x.dead || (Mine >= 0 && (int)i != Mine) || x.total == x.tried || x.shots.size() < GlyphPen::Enough || now - x.last < Quiet) continue;
      x.tried = x.total; if (Mine >= 0 || Typed(x)) { l = x; at = (int)i; }
    }
    return 0;
  });
  GlyphPen::Picture p;
  for (const Run &r : runs) {
    if (r.page != page || !(Look ? Look(&p) : Grab(&p))) continue;
    std::vector<GlyphPen::Pair> left = GlyphPen::Small(p, r.shots, r.over, Pairs.empty() ? nullptr : &Pairs); double x = 0;
    if (left.empty() || !GlyphPen::Read(r.shots[0].words, left[0].x, &x)) continue;
    Alone([&] { if (!Confirmed || x != PairX) { Pairs = left; PairX = x; Confirmed++; Msg::Log("ToMe_DRAWRUN engine=gdi readings placed (%d)", (int)left.size()); } return 0; });
  }
  if (at < 0) return;
  std::vector<Pen> flat, pens = GlyphPen::Solve(l.shots, &flat); if (pens.empty() && flat.empty()) return;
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
    if (first.lane == at || First.lane == at) First = first;
    if (!best.found && (first.lane >= 0 || pens.empty())) return 0;
    if (!EngineBody::Take("gdi")) { Lanes.clear(); return 0; } // another layer has the dialogue: Watch gives the program its import back
    // pages of one row each have more numbers that look like a pen: the picture decides. Only a text whose picture cannot be had is taken for its words alone
    if (!best.found && Mine < 0 && (!tried || ++x.missed < 4)) return 0;
    if (Mine < 0) { x.pens = {pen}; Any = false; Mine = at; InterlockedExchange(&FoundOne, 1); Msg::Log("ToMe_DRAWRUN engine=gdi body: text at %x size %d/%d", (unsigned)x.back, (int)x.cell, pen.scale); }
    if (!best.found) return 0;
    x.pens = {pen}; Flat = one; Row = rows; First = first; Where = best; Width = p.w; Height = p.h; Placed = true; Fresh = false; Said.clear();
    Last = pen.at.back(); LastCh = x.shots.back().ch; Any = true;
    if (pen.x.word >= GlyphPen::StackWords) { ObjectWord = x.bases[(pen.x.word - GlyphPen::StackWords) / GlyphPen::BaseWords]; Object = x.shots.back().words[ObjectWord]; }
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
  Search(now); Cover(now);
  if (host_connected && FoundOne && !InterlockedExchange(&Named, 1)) { BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=gdi found"); }
  if (Placed) EngineBody::Ready("gdi", true);
  if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("gdi");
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
  const bool want = line.find(" glyphs=1 ") != std::string::npos && !EngineBody::Others("gdi");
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

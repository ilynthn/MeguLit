// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody for a game of any engine that rasterises a character once (TextOut into a picture of its own), keeps the picture and
// from then on only pastes it on the screen it composes in memory. Blanking the TextOut (MeguLitGdiHide.h) would leave a hole in the kept
// picture for good, so nothing is done there. Known by what the game does, never by its name or engine:
//   1. while it still rasterises, every caller up the stack that was handed the character is noted (Sites);
//   2. characters come up again without a TextOut (MeguLitGdiHide CameAgain), in a game MeguLit asks it for (glyphs=1): those callers are watched (Gate). The one that changes a DIB of
//      the game without a TextOut inside is the paste; where it was changed says which arguments are the place (Solve);
//   3. the pastes that follow the text of the stream being read are the dialogue. The paste runs as ever, then what it changed is taken off
//      the DIB again (Sheet). The kept pictures are never touched, names, options and menus stay the game's. A
//      backlog drawn from the same text is known by the lines it shows again somewhere else (Again), and is given back to the game;
//   4. the hide goes off (Alt+H, learning mode, MeguLit closed or crashed): what was taken off is put back at once, on the game's thread.
// core/profiles/engines/keptglyphs.cjs, docs/engine-kept-glyphs-embed.md, selftest/keptglyphs.cpp
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <algorithm>
#include <cstdint>
#include <string>
#include <vector>
#include "MinHook.h"
#include "BodyPage.h"
#include "MeguLitGdiHide.h"
#include "EngineBodyControl.h"
#include "EngineLearned.h"
#include "EngineBodyThread.h"
#include "DirectMouse.h"
namespace KeptGlyphs {
enum { Args = 8, Kinds = 5, Gates = 10, Nested = 12 };
static const char *const Name = "keptglyphs";
static SRWLOCK Lock = SRWLOCK_INIT;
struct Held { Held() { AcquireSRWLockExclusive(&Lock); } ~Held() { ReleaseSRWLockExclusive(&Lock); } };

// full width and half width forms of a letter are one letter: a game may draw either for what its script says
static wchar_t Fold(wchar_t c) { return c >= 0xff01 && c <= 0xff5e ? (wchar_t)(c - 0xfee0) : c; }
static bool Blank(wchar_t c) { return c <= 0x20 || c == 0x3000 || c == 0x200b; }
static bool Kana(wchar_t c) { return c >= 0x3041 && c <= 0x30ff; }
static wchar_t Sjis(unsigned char a, unsigned char b) {
  const char raw[2] = {(char)a, (char)b}; wchar_t w[2] = {};
  return MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, raw, IsDBCSLeadByteEx(932, a) ? 2 : 1, w, 2) == 1 ? w[0] : 0;
}
// the ways an argument can be a character: its code (two byte orders, UTF-16), or a pointer to it (CP932, UTF-16)
static wchar_t Read(DWORD v, int kind) {
  __try {
    switch (kind) {
    case 0: return v > 0xffff || v < 0x20 ? 0 : v < 0x100 ? Sjis((BYTE)v, 0) : Sjis((BYTE)(v >> 8), (BYTE)v);
    case 1: return v > 0xffff || v < 0x100 ? 0 : Sjis((BYTE)v, (BYTE)(v >> 8));
    case 2: return v > 0xffff || v < 0x20 ? 0 : (wchar_t)v;
    case 3: return v < 0x10000 ? 0 : Sjis(((const BYTE *)v)[0], ((const BYTE *)v)[1]);
    default: return v < 0x10000 ? 0 : *(const wchar_t *)v;
    }
  } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}

// ---- 1. who was handed the character
struct Site { DWORD at; int tries; wchar_t last; int hit[Args][Kinds]; };
static std::vector<Site> Sites; static DWORD CodeFrom = 0, CodeTo = 0;
static void Code() {
  if (CodeTo) return;
  const BYTE *base = (const BYTE *)GetModuleHandleW(nullptr); const auto *nt = (const IMAGE_NT_HEADERS *)(base + ((const IMAGE_DOS_HEADER *)base)->e_lfanew);
  const auto *s = IMAGE_FIRST_SECTION(nt); CodeFrom = ~0u; DWORD to = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++) if (s[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) { CodeFrom = (std::min)(CodeFrom, (DWORD)base + s[i].VirtualAddress); to = (std::max)(to, (DWORD)base + s[i].VirtualAddress + s[i].Misc.VirtualSize); }
  CodeTo = to ? to : 1;
}
static DWORD Called(DWORD back) { // the function a direct call returned from; 0: this is no return address
  if (back < CodeFrom + 5 || back >= CodeTo) return 0;
  __try { if (*(const BYTE *)(back - 5) != 0xe8) return 0; const DWORD to = back + *(const LONG *)(back - 4); return to >= CodeFrom && to < CodeTo ? to : 0; } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}
static volatile LONG Outs = 0; // characters rasterised so far
static bool Learns = false, Closed = false; // watching for the paste; given up
// The paste as an earlier start of the game had it (Comes): Trusted until a line of this one was seen to go by it; Wrong: it did not
static bool Trusted = false, Stored = false; static volatile LONG Wrong = 0; static int Unseen = 0;
static void Rasterised(wchar_t c, const DWORD *stack) {
  InterlockedIncrement(&Outs); Held lock; if ((Learns && !Trusted) || Closed) return;
  Code(); const DWORD *end = (const DWORD *)((NT_TIB *)NtCurrentTeb())->StackBase; if (end > stack + 0x1000) end = stack + 0x1000;
  std::vector<DWORD> met;
  for (const DWORD *p = stack; p + 1 + Args < end; p++) {
    const DWORD to = Called(*p); if (!to || std::find(met.begin(), met.end(), to) != met.end()) continue;
    met.push_back(to); Site *s = nullptr; for (Site &x : Sites) if (x.at == to) s = &x;
    if (!s) { if (Sites.size() >= 64) continue; Sites.push_back({to}); s = &Sites.back(); }
    if (s->last == c) continue; // drawn several times for one picture
    s->last = c; s->tries++;
    for (int i = 0; i < Args; i++) for (int k = 0; k < Kinds; k++) if (Fold(Read(p[1 + i], k)) == Fold(c)) s->hit[i][k]++;
  }
}

// ---- the DIB the game composes its screen in
struct Dib { BYTE *bits; int w, h, pitch, unit; };
static bool DibOf(DWORD v, Dib *d) {
  if (v < 0x10000) return false;
  const DWORD type = GetObjectType((HGDIOBJ)v); HGDIOBJ o = type == OBJ_BITMAP ? (HGDIOBJ)v : type == OBJ_MEMDC ? GetCurrentObject((HDC)v, OBJ_BITMAP) : nullptr;
  DIBSECTION s; if (!o || GetObjectW(o, sizeof s, &s) != sizeof s || !s.dsBm.bmBits) return false;
  *d = {(BYTE *)s.dsBm.bmBits, s.dsBm.bmWidth, std::abs(s.dsBm.bmHeight), s.dsBm.bmWidthBytes, s.dsBm.bmBitsPixel / 8};
  return d->w >= 320 && d->h >= 200 && d->w <= 8192 && d->h <= 8192 && d->unit >= 2 && d->unit <= 4;
}
struct Where { int arg, off; }; // argument (Args: this), offset in the object it points to (-1: the argument itself)
static DWORD Value(const DWORD *a, Where w) { __try { return w.off < 0 ? a[w.arg] : *(const DWORD *)(a[w.arg] + w.off); } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; } }
static std::vector<Where> Dibs(const DWORD *a) {
  std::vector<Where> out; std::vector<BYTE *> bits; Dib d;
  for (int i = 0; i <= Args && out.size() < 4; i++) for (int o = -1; o < 0x600 && out.size() < 4; o += o < 0 ? 1 : 4) {
    if (o >= 0 && a[i] < 0x10000) break;
    if (DibOf(Value(a, {i, o}), &d) && std::find(bits.begin(), bits.end(), d.bits) == bits.end()) { bits.push_back(d.bits); out.push_back({i, o}); }
  }
  return out;
}

// ---- 2. the callers watched until one is the paste
struct Sample { DWORD a[Args]; RECT ink; wchar_t c[Args][Kinds]; }; // c: what each argument is as a character of the text; 0: none
struct Gate { DWORD at; int arg, kind; std::vector<Where> dibs; size_t dib; std::vector<Sample> samples; int calls; DWORD sig; };
static Gate Gated[Gates]; static int Count = 0; static Gate *volatile Paste = nullptr;
static struct { int x, y, size; bool flip; } Place;
static bool Solve(Gate *g, int height) {
  size_t most = 0; for (int i = 0; i < Args; i++) for (int k = 0; k < Kinds; k++) { size_t n = 0; for (const Sample &s : g->samples) n += s.c[i][k] != 0; if (n > most) { most = n; g->arg = i; g->kind = k; } }
  if (most < 6 || most * 10 < g->samples.size() * 6) return false;
  std::vector<Sample> all; std::vector<wchar_t> chars;
  for (const Sample &s : g->samples) if (const wchar_t c = s.c[g->arg][g->kind]) { all.push_back(s); if (std::find(chars.begin(), chars.end(), c) == chars.end()) chars.push_back(c); }
  if (chars.size() < 4) return false;
  auto fits = [&](int i, auto edge, int *kinds) {
    std::vector<DWORD> v; for (const Sample &s : all) { const long d = edge(s) - (long)s.a[i]; if (d < -8 || d > 64) return false; if (std::find(v.begin(), v.end(), s.a[i]) == v.end()) v.push_back(s.a[i]); }
    *kinds = (int)v.size(); return true;
  };
  for (int flip = 0; flip < 2; flip++) for (int x = 0; x < Args; x++) {
    int n = 0; if (!fits(x, [](const Sample &s) { return s.ink.left; }, &n) || n < 3) continue;
    auto top = [&](const Sample &s) { return flip ? height - s.ink.bottom : s.ink.top; };
    int y = -1, best = 0; for (int i = 0; i < Args; i++) if (i != x && fits(i, top, &n) && n + (i == x + 1) > best) { best = n + (i == x + 1); y = i; }
    if (y < 0) continue;
    long size = 0; for (const Sample &s : all) size = (std::max)({size, s.ink.right - (long)s.a[x], top(s) + (s.ink.bottom - s.ink.top) - (long)s.a[y]});
    if (size < 8 || size > 128) continue;
    Place = {x, y, (int)size, flip != 0}; return true;
  }
  return false;
}

// ---- 3. the dialogue on the DIB: what every paste changed, taken off and put back as often as the player wants
struct Dot { DWORD at, old, now; };
struct Sheet {
  Dib on = {}; std::vector<Dot> dots, tips; bool off = false; // off: taken off; tips: one full pixel of each character
  // A pixel of the ground under a character with the last bit of its blue turned: nobody sees it, and it is gone when the game paints the
  // place anew, which is how an emptied window is told from one whose text was taken off
  struct Mark { DWORD at, ground; }; std::vector<Mark> marks;
  DWORD get(DWORD at) const { DWORD v = 0; memcpy(&v, on.bits + at, on.unit); return v; }
  void set(DWORD at, DWORD v) const { memcpy(on.bits + at, &v, on.unit); }
  void show() { if (!off) return; for (const Mark &m : marks) if (get(m.at) == (m.ground ^ 1)) set(m.at, m.ground); for (const Dot &d : dots) if (get(d.at) == d.old) set(d.at, d.now); off = false; }
  void hide() { if (off) return; for (size_t i = dots.size(); i--;) if (get(dots[i].at) == dots[i].now) set(dots[i].at, dots[i].old); for (const Mark &m : marks) if (get(m.at) == m.ground) set(m.at, m.ground ^ 1); off = true; }
  // the first paste of a character: marks on its ground, unless that is one plain colour a game may use for "nothing here"
  void mark(size_t from) {
    if (from >= dots.size()) return;
    bool key = true; for (size_t i = from; i < dots.size() && key; i++) { key = dots[i].old == dots[from].old; for (int b = 0; b < (std::min)(on.unit, 3); b++) { const BYTE v = (BYTE)(dots[i].old >> (b * 8)); key = key && (!v || v == 0xff); } }
    if (key) return;
    const size_t step = (std::max)((size_t)1, (dots.size() - from) / 8);
    for (size_t i = from; i < dots.size(); i += step) if (std::none_of(dots.begin(), dots.begin() + from, [&](const Dot &d) { return d.at == dots[i].at; })) marks.push_back({dots[i].at, dots[i].old});
  }
  bool stands() const {
    size_t n = 0;
    if (!off) { for (const Dot &d : tips) n += get(d.at) == d.now; return n * 2 >= tips.size(); }
    if (marks.size() < 6) return true;
    for (const Mark &m : marks) n += get(m.at) == (m.ground ^ 1);
    return n * 10 >= marks.size() * 6;
  }
  void drop() { dots.clear(); tips.clear(); marks.clear(); off = false; }
};
static bool Stands(const Sheet &s) { __try { return s.stands(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static void Silent(const char *) {} // the text comes from the game's own stream
static Sheet Paper; static BodyPage::Page Page(Name, Silent); static std::vector<BodyPage::Glyph> Cells; static size_t Away = 0; // ticks without the page
static std::wstring Want; static size_t Next = 0; static DWORD FedAt = 0, PastedAt = 0; static bool Whole = false; static ThreadParam Tp{};
static volatile LONG Hide = 0; static bool New = false; static DWORD Thread = 0; static bool Late = false; // Late: the paste was found in the middle of a line. It stays the game's to its end: the reader has no place for it yet, and taken off it was on nobody's screen for up to 1.8 s

// The backlog comes through the same text and the same paste. What tells it from dialogue: a line that was read already, drawn again within one
// go, at another place than it had then (an engine's page that comes back stands where it stood). Such a page is the game's: all of it is put
// back, and the rest of that text is left alone. Where it began is remembered, so the next page of the log is known by its first character
struct Read_ { std::wstring text; POINT at; };
static std::vector<Read_> Past; static std::vector<POINT> Logs_; static std::wstring Said; static size_t Burst = 0; static DWORD BurstAt = 0; static bool Loose = false, Over = false; // Over: the reader was told that the game's text window is away
enum { Told_ = 64, Long_ = 6, Go = 1000 };
static bool Close(POINT a, POINT b) { return std::labs(a.x - b.x) <= Place.size * 2 && std::labs(a.y - b.y) <= Place.size / 2; }
static void Remember() {
  if (Loose || Burst >= Cells.size() || Said.size() - Burst < Long_) return;
  Read_ r = {Said.substr(Burst), {Cells[Burst].at.x, Cells[Burst].at.y}}; if (!Past.empty() && Past.back().text == r.text) Past.pop_back();
  Past.push_back(r); if (Past.size() > Told_) Past.erase(Past.begin());
}
static bool Again(DWORD now) {
  const POINT from = {Cells[Burst].at.x, Cells[Burst].at.y};
  if (Cells.size() == Burst + 1) { BurstAt = now; return std::any_of(Logs_.begin(), Logs_.end(), [&](POINT p) { return Close(p, from); }); }
  if (now - BurstAt > Go) return false;
  for (const Read_ &r : Past) {
    const size_t n = r.text.size(); if (Said.size() - Burst < n || Said.compare(Said.size() - n, n, r.text)) continue;
    const BodyPage::Glyph &g = Cells[Said.size() - n]; if (Close(r.at, {g.at.x, g.at.y})) continue;
    if (std::none_of(Past.begin(), Past.end(), [&](const Read_ &p) { return Close(p.at, from); })) Logs_.push_back(from);
    return true;
  }
  return false;
}

// ---- kept from one start of the game to the next (EngineLearned.h): the first sentence of the next one is hidden from its first character
static int CanvasW = 0, CanvasH = 0, CanvasUnit = 0;
static bool Within(uint64_t v) { const BYTE *b = (const BYTE *)GetModuleHandleW(nullptr); return v >= (DWORD)b && v < (DWORD)b + ((const IMAGE_NT_HEADERS *)(b + ((const IMAGE_DOS_HEADER *)b)->e_lfanew))->OptionalHeader.SizeOfImage; }
// the first bytes of a function, before a hook is on it; an address in them by its distance, as the program may be loaded elsewhere
static DWORD Sig(DWORD at) {
  DWORD h = 2166136261u; __try { for (int i = 0; i < 16;) { DWORD v; memcpy(&v, (const BYTE *)at + i, 4); if (Within(v)) { v -= (DWORD)GetModuleHandleW(nullptr); i += 4; } else { v &= 255; i++; } h = (h ^ v) * 16777619u; } } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; } return h;
}
static std::string Told_At(uint64_t v) { char b[32]; if (Within(v)) return "m" + EngineLearned::Offset((uintptr_t)v); snprintf(b, sizeof b, "n%llx", (unsigned long long)v); return b; } // a place in the program moves with it
static bool At_Told(const std::string &w, uint64_t *v) { char *end = nullptr; if (w.size() < 2 || (w[0] != 'm' && w[0] != 'n')) return false; *v = std::strtoull(w.c_str() + 1, &end, 16) + (w[0] == 'm' ? (DWORD)GetModuleHandleW(nullptr) : 0); return !*end; }
static std::string Known() {
  const Gate &g = *Paste; const Where &d = g.dibs[g.dib % g.dibs.size()]; char b[256];
  snprintf(b, sizeof b, " sig=%08lx char=%d,%d dib=%d,%d pen=%d,%d,%d,%d canvas=%d,%d,%d", g.sig, g.arg, g.kind, d.arg, d.off, Place.x, Place.y, Place.size, Place.flip ? 1 : 0, CanvasW, CanvasH, CanvasUnit);
  return "v=1 at=" + EngineLearned::Offset(g.at) + b + " text=" + Told_At(Tp.addr) + "," + Told_At(Tp.ctx) + "," + Told_At(Tp.ctx2);
}
// 1: it is this program's; 0: the code is not there (yet: a packed program unfolds itself first); -1: it is no such record
static int Comes(const std::string &t, Gate *g) {
  using EngineLearned::Word; char over = 0; int flip = 0; Where d = {}; ThreadParam tp{}; const std::string text = Word(t, "text"); const size_t i = text.find(','), j = text.find(',', i + 1); uint64_t a, b, c;
  if (sscanf_s(Word(t, "sig").c_str(), "%lx%c", &g->sig, &over, 1) != 1 || !g->sig || sscanf_s(Word(t, "char").c_str(), "%d,%d%c", &g->arg, &g->kind, &over, 1) != 2 || sscanf_s(Word(t, "dib").c_str(), "%d,%d%c", &d.arg, &d.off, &over, 1) != 2 ||
      sscanf_s(Word(t, "pen").c_str(), "%d,%d,%d,%d%c", &Place.x, &Place.y, &Place.size, &flip, &over, 1) != 4 || sscanf_s(Word(t, "canvas").c_str(), "%d,%d,%d%c", &CanvasW, &CanvasH, &CanvasUnit, &over, 1) != 3) return -1;
  if (g->arg < 0 || g->arg >= Args || g->kind < 0 || g->kind >= Kinds || d.arg < 0 || d.arg > Args || d.off < -1 || d.off >= 0x600 || Place.x < 0 || Place.x >= Args || Place.y < 0 || Place.y >= Args || Place.size < 8 || Place.size > 128) return -1;
  if (i == std::string::npos || j == std::string::npos || !At_Told(text.substr(0, i), &a) || !At_Told(text.substr(i + 1, j - i - 1), &b) || !At_Told(text.substr(j + 1), &c)) return -1;
  g->at = (DWORD)EngineLearned::Code(Word(t, "at")); if (!g->at) return -1; if (Sig(g->at) != g->sig) return 0;
  Place.flip = flip != 0; g->dibs = {d}; g->dib = 0; tp.processId = GetCurrentProcessId(); tp.addr = a; tp.ctx = b; tp.ctx2 = c; Tp = tp; return 1;
}

// the stream the reader follows, a character or a sentence at a time, before the game draws it
static bool Follows(const ThreadParam &tp) { return Paste && Tp == tp; }
static void Line(const ThreadParam &tp, const std::wstring &text) {
  Held lock; const DWORD now = GetTickCount(); if (!(Tp == tp) || now - FedAt > 400 || Next >= Want.size()) { if (now - FedAt > 400) { if (Trusted && std::count_if(Want.begin(), Want.end(), [](wchar_t c) { return !Blank(c); }) >= 3 && ++Unseen >= 2) InterlockedExchange(&Wrong, 1); Remember(); Late = Loose = false; Burst = Cells.size(); } Want.clear(); Next = 0; }
  Tp = tp; FedAt = now; Whole = text.size() > 1; Want += text; if (Want.size() > 2048) { Want.erase(0, Want.size() - 2048); Next = 0; }
}
// the paste draws the next character of the text; a few the game shows otherwise (a reading, a mark) are passed over
static bool Expected(wchar_t c, wchar_t *as) {
  if (Late) return false;
  for (size_t k = Next, other = 0, kana = 0; k < Want.size(); k++) {
    if (Blank(Want[k])) continue;
    if (Fold(Want[k]) == Fold(c)) { *as = Want[k]; Next = k + 1; return true; }
    if (Kana(Want[k]) ? ++kana > 12 : ++other > 3) return false;
  }
  return false;
}
static void Clear() { Page.leave(); Cells.clear(); Said.clear(); Burst = 0; Paper.drop(); Away = 0; }
static void Told(DWORD now) {
  BodyPage::Frame f; f.glyphs = Cells; New = now - PastedAt < 20 && Cells.size() > Page.size() + 1;
  if (New) f.glyphs.pop_back(); // perhaps only its shadow is there yet, in the shadow's colour
  f.width = Paper.on.w; f.height = Paper.on.h; f.rest = Whole && Next >= Want.size() ? 100 : 600; Page.setHide(Paper.off); Page.show(f, now);
}

// ---- the watched calls: in, and out again
struct Call { DWORD *slot, back; Gate *gate; DWORD a[Args + 1]; Dib on; std::vector<BYTE> was; RECT part; LONG outs; Sample what; int cell; bool learn; };
static std::vector<Call> Calls;
static void Copy(Call &k) {
  const int n = (k.part.right - k.part.left) * k.on.unit, h = k.part.bottom - k.part.top; k.was.resize(n * h);
  for (int y = 0; y < h; y++) memcpy(&k.was[y * n], k.on.bits + (k.part.top + y) * k.on.pitch + k.part.left * k.on.unit, n);
}
template <class F> static void Changed(const Call &k, F f) {
  const int n = (k.part.right - k.part.left) * k.on.unit;
  for (int y = k.part.top; y < k.part.bottom; y++) {
    const BYTE *a = &k.was[(y - k.part.top) * n], *b = k.on.bits + y * k.on.pitch + k.part.left * k.on.unit; if (!memcmp(a, b, n)) continue;
    for (int x = 0; x < n; x += k.on.unit) if (memcmp(a + x, b + x, k.on.unit)) { DWORD was = 0, is = 0; memcpy(&was, a + x, k.on.unit); memcpy(&is, b + x, k.on.unit); f(k.part.left + x / k.on.unit, y, was, is); }
  }
}
static bool Enter(int index, DWORD *slot, DWORD self) {
  Gate &g = Gated[index]; Held lock; if (Closed || (Paste && Paste != &g)) return false;
  if (!Thread) Thread = GetCurrentThreadId(); if (Thread != GetCurrentThreadId()) return false;
  while (!Calls.empty() && Calls.back().slot <= slot) Calls.pop_back(); // left without a return
  if (Calls.size() >= Nested) return false;
  Call k = {slot, slot[0], &g}; memcpy(k.a, slot + 1, Args * 4); k.a[Args] = self; k.outs = Outs; k.cell = -1;
  if (!Paste) {
    if (g.samples.size() >= 64 || g.calls > 400) return false; g.calls++;
    bool any = false; for (int i = 0; i < Args; i++) for (int d = 0; d < Kinds; d++) { const wchar_t c = Read(k.a[i], d); any |= (k.what.c[i][d] = c && !Blank(c) && Want.find(c) != std::wstring::npos ? c : 0) != 0; }
    if (!any) return false;
    if (g.dibs.empty()) g.dibs = Dibs(k.a);
    if (g.dibs.empty() || !DibOf(Value(k.a, g.dibs[g.dib % g.dibs.size()]), &k.on)) return false;
    k.learn = true; k.part = {0, 0, k.on.w, k.on.h}; GdiFlush(); Copy(k);
  } else {
    const wchar_t c = Read(k.a[g.arg], g.kind); if (!c || Blank(c)) return false;
    const long x = (long)k.a[Place.x], y = (long)k.a[Place.y], size = Place.size, slack = (std::max)(2l, size / 3); const DWORD now = GetTickCount(); wchar_t as = 0;
    if (!DibOf(Value(k.a, g.dibs[g.dib % g.dibs.size()]), &k.on) || x < -size || y < -size || x >= k.on.w || y >= k.on.h) return false;
    auto near_ = [&](const BodyPage::Glyph &g, long by) { return std::labs(g.at.x - x) <= by && std::labs(g.at.y - y) <= by; };
    if (Loose) return false;
    const size_t was = Next;
    if (!Cells.empty() && Next && Next <= Want.size() && Fold(Want[Next - 1]) == Fold(c) && near_(Cells.back(), slack)) { k.cell = (int)Cells.size() - 1; Cells.back().at.x = x; Cells.back().at.y = y; } // its outline or shadow came first
    else if (Expected(c, &as)) {
      const bool over = std::any_of(Cells.begin(), Cells.end(), [&](const BodyPage::Glyph &g) { return near_(g, size * 3 / 5); });
      if (!Cells.empty() && (over || Paper.on.bits != k.on.bits || (now - PastedAt > 100 && !Stands(Paper)))) Clear();
      if (Cells.size() >= 1500) { Next = was; return false; }
      char u[8]; const int n = WideCharToMultiByte(CP_UTF8, 0, &as, 1, u, sizeof u, nullptr, nullptr); if (n <= 0) return false;
      Cells.push_back({{x, y, as < 0x100 ? size / 2 : size, std::string(u, n)}, size, 0xffffff}); k.cell = (int)Cells.size() - 1; Said += Fold(as);
    } else return false;
    if (Trusted && (k.on.w != CanvasW || k.on.h != CanvasH || k.on.unit != CanvasUnit || (Cells.size() > 6 && Paper.tips.empty()))) { InterlockedExchange(&Wrong, 1); return false; }
    Unseen = 0;
    Paper.on = k.on; PastedAt = now; Paper.show();
    if (k.cell == (int)Cells.size() - 1 && Again(now)) { Clear(); Loose = true; if (!Over) Msg::Log("ToMe_DRAWRUN engine=%s window=0", Name); Over = true; return false; }
    const long m = (std::max)(8l, size / 2), top = Place.flip ? k.on.h - y - size : y;
    k.part = {(std::max)(0l, x - m), (std::max)(0l, top - m), (std::min)((long)k.on.w, x + size + m), (std::min)((long)k.on.h, top + size + m)};
    if (k.part.right <= k.part.left || k.part.bottom <= k.part.top) return false;
    GdiFlush(); Copy(k);
  }
  Calls.push_back(std::move(k)); return true;
}
static void Failed(const char *why);
static void Learn(const Call &k) {
  Gate &g = *k.gate; Sample s = k.what; memcpy(s.a, k.a, sizeof s.a); s.ink = {LONG_MAX, LONG_MAX, -1, -1};
  Changed(k, [&](long x, long y, DWORD, DWORD) { s.ink = {(std::min)(s.ink.left, x), (std::min)(s.ink.top, y), (std::max)(s.ink.right, x + 1), (std::max)(s.ink.bottom, y + 1)}; });
  if (s.ink.right < 0) { g.dib++; return; }
  if (k.outs != Outs || s.ink.right - s.ink.left > 128 || s.ink.bottom - s.ink.top > 128) return; // rasterised in this call
  g.samples.push_back(s); if (!Solve(&g, k.on.h)) return;
  if (!EngineBody::Take(Name)) { Failed("another layer has the dialogue"); return; }
  CanvasW = k.on.w; CanvasH = k.on.h; CanvasUnit = k.on.unit; Paste = &g; Late = true; Msg::Log("ToMe_DRAWRUN engine=%s body on: paste %x canvas %dx%dx%d x=%d y=%d size=%d", Name, g.at, k.on.w, k.on.h, k.on.unit * 8, Place.x, Place.y, Place.size);
}
// a thin letter has no pixel of the full colour: it is the colour of the one before it
static bool Alike(DWORD a, DWORD b) { for (int i = 0; i < 24; i += 8) if (std::abs((long)(a >> i & 255) - (long)(b >> i & 255)) > 16) return false; return true; }
static void Leave(Call &k) {
  if (k.learn) { if (!Paste) Learn(k); return; }
  const size_t from = Paper.dots.size(); long best = 0; Dot tip = {}; const bool first = k.cell == (int)Paper.tips.size();
  Changed(k, [&](long x, long y, DWORD was, DWORD is) {
    const Dot d = {(DWORD)(y * k.on.pitch + x * k.on.unit), was, is}; Paper.dots.push_back(d);
    long far_ = 0; for (int b = 0; b < k.on.unit * 8; b += 8) far_ += std::abs((long)((was >> b) & 255) - (long)((is >> b) & 255)); if (far_ > best) { best = far_; tip = d; }
  });
  if (best) {
    if (first) { Paper.tips.push_back(tip); Paper.mark(from); } else if (k.cell >= 0 && k.cell < (int)Paper.tips.size()) Paper.tips[k.cell] = tip;
    if (k.on.unit >= 3 && k.cell >= 0) Cells[k.cell].rgb = k.cell && Alike(tip.now, Cells[k.cell - 1].rgb) ? Cells[k.cell - 1].rgb : tip.now & 0xffffff;
  }
  if (Hide && host_connected) Paper.hide(); // MeguLit gone just now: the line on its way is the game's already
  New = true; // said by the next Tick: its outline may come before the letter itself, in another colour
}
static void Failed(const char *why) { Closed = true; Hide = 0; Msg::Log("ToMe_DRAWRUN engine=%s body off: %s", Name, why); }
static void Safely(Call &k) { __try { Leave(k); } __except (EXCEPTION_EXECUTE_HANDLER) { Failed("canvas gone"); } }
static bool Entered(int index, DWORD *slot, DWORD self) { __try { return Enter(index, slot, self); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
// after a callee took its arguments off the stack the watched call is the one nearest below; what lies deeper was left without a return
static DWORD __cdecl Left(DWORD *stack) {
  const DWORD error = GetLastError(); DWORD back = 0; Call k; bool found = false; Held lock;
  while (!Calls.empty() && Calls.back().slot < stack) { k = std::move(Calls.back()); Calls.pop_back(); found = true; }
  if (found) { back = k.back; GdiFlush(); Safely(k); }
  SetLastError(error); return back;
}
static __declspec(naked) void Back() { __asm {
  push 0
  pushfd
  pushad
  cld
  mov ebp, esp
  sub esp, 528
  and esp, -16
  fxsave [esp]
  lea eax, [ebp + 40]
  mov ebx, esp
  push eax
  call Left
  mov esp, ebx
  mov [ebp + 36], eax
  fxrstor [esp]
  mov esp, ebp
  popad
  popfd
  ret
} }
static void __cdecl Came(int index, DWORD *slot, DWORD self) { const DWORD error = GetLastError(); if (Entered(index, slot, self)) slot[0] = (DWORD)(uintptr_t)&Back; SetLastError(error); }
static void *Real[Gates] = {};
static __declspec(naked) void Common() { __asm { // the number of the door lies over the return address
  pushfd
  pushad
  cld
  mov ebp, esp
  sub esp, 528
  and esp, -16
  fxsave [esp]
  mov ebx, esp
  push dword ptr [ebp + 24]
  lea eax, [ebp + 40]
  push eax
  push dword ptr [ebp + 36]
  call Came
  mov esp, ebx
  mov eax, [ebp + 36]
  mov eax, [Real + eax * 4]
  mov [ebp + 36], eax
  fxrstor [esp]
  mov esp, ebp
  popad
  popfd
  ret
} }
#define KEPT_DOOR(n) static __declspec(naked) void Door##n() { __asm push n __asm jmp Common }
KEPT_DOOR(0) KEPT_DOOR(1) KEPT_DOOR(2) KEPT_DOOR(3) KEPT_DOOR(4) KEPT_DOOR(5) KEPT_DOOR(6) KEPT_DOOR(7) KEPT_DOOR(8) KEPT_DOOR(9)
#undef KEPT_DOOR
static void (*const Doors[Gates])() = {Door0, Door1, Door2, Door3, Door4, Door5, Door6, Door7, Door8, Door9};

// characters are shown again without being rasterised: from here on their callers are watched
static volatile LONG Repeated = 0, Named = 0;
static void Kept() { InterlockedExchange(&Repeated, 1); }
static void Install() {
  std::vector<DWORD> to; // the ones seen with the character in hand first, then the others: an argument's place may have been used for something else by then
  { Held lock; Learns = true;
    for (int turn = 0; turn < 2; turn++) for (const Site &s : Sites) {
      int most = 0; for (int i = 0; i < Args; i++) for (int k = 0; k < Kinds; k++) most = (std::max)(most, s.hit[i][k]);
      if (s.tries >= 4 && to.size() < Gates && (most * 10 >= s.tries * 8) == !turn) to.push_back(s.at);
    } }
  for (DWORD at : to) {
    void *p = (void *)(uintptr_t)at; Gate *was = nullptr; for (int i = 0; i < Count; i++) if (Gated[i].at == at) was = &Gated[i];
    if (was) { const DWORD sig = was->sig; { Held lock; *was = {at}; was->sig = sig; } MH_EnableHook(p); continue; } // it had been taken for the paste, wrongly
    if (Count >= Gates) break; Gated[Count] = {at}; Gated[Count].sig = Sig(at);
    if (MH_CreateHook(p, (void *)Doors[Count], &Real[Count]) == MH_OK) { if (MH_EnableHook(p) == MH_OK) Count++; else MH_RemoveHook(p); }
  }
  Msg::Log("ToMe_DRAWRUN engine=%s watch: %d of %d callers", Name, Count, (int)Sites.size());
  if (!Count) { Held lock; Learns = false; Sites.clear(); } // nobody was handed the character often enough yet
}
// the paste an earlier start found: watched before the first sentence, which goes with the rest
static void Recall(const std::string &t) {
  static int looks = 0; static bool done = false; if (done) return;
  Gate g = {}; const int is = Comes(t, &g); if (!is && ++looks < 100) return;
  done = true; void *p = (void *)(uintptr_t)g.at;
  if (is <= 0 || !EngineBody::Take(Name) || MH_CreateHook(p, (void *)Doors[0], &Real[0]) != MH_OK) { EngineLearned::Forget(Name); Msg::Log("ToMe_DRAWRUN engine=%s what was kept does not fit", Name); return; }
  { Held lock; Gated[0] = g; Count = 1; Learns = Trusted = true; Late = false; Paste = &Gated[0]; }
  MH_EnableHook(p); Msg::Log("ToMe_DRAWRUN engine=%s body on: paste %x as an earlier start found it", Name, g.at);
}
// the game does otherwise now: the paste is looked for as at the first start, and the game's own text is on the screen until then
static void Flip();
static void Relearn() {
  { Held lock; InterlockedExchange(&Hide, 0); if (!Cells.empty()) Flip(); Clear(); Paste = nullptr; Learns = Trusted = false; Late = Loose = false; Unseen = 0; InterlockedExchange(&Wrong, 0); }
  for (int i = 0; i < Count; i++) MH_DisableHook((void *)(uintptr_t)Gated[i].at);
  MeguLitGdiHide::EngineHides = false; EngineBody::Lost(Name); EngineLearned::Forget(Name); InterlockedExchange(&Named, 0);
}
// The one way to a hook in the game: MeguLit asks for it (EngineBody::GlyphWatch, as for GdiGlyphBody.h), and the game shows characters again without
// rasterising them. Not asked, or no more before the paste was found (a diff came in): the functions are the game's alone. line: the control file's first
static void Look(const std::string &line) {
  static bool open = true; const bool may = EngineBody::GlyphWatch(line);
  if (Paste || Closed) return;
  if (Learns) { if (may != open) { open = may; for (int i = 0; i < Count; i++) open ? MH_EnableHook((void *)(uintptr_t)Gated[i].at) : MH_DisableHook((void *)(uintptr_t)Gated[i].at); } return; }
  if (!may || EngineBody::ReadySaid) return; // an engine whose own layer has the text needs none of this
  bool again = Repeated != 0; if (!again) { AcquireSRWLockShared(&MeguLitGdiHide::Lock); again = MeguLitGdiHide::CameAgain(GetTickCount()); ReleaseSRWLockShared(&MeguLitGdiHide::Lock); }
  if (again) { open = true; Install(); }
}
static std::string (*Remembered)() = [] { return EngineLearned::Find(Name); }; // the self-test brings its own
static void Asked() { unsigned char raw[512]; const size_t n = host_connected ? EngineBody::File(raw, sizeof raw) : 0; const std::string line = EngineBody::FirstLine(raw, n); if (!Learns && !Closed && EngineBody::GlyphWatch(line) && !EngineBody::ReadySaid) { const std::string t = Remembered(); if (!t.empty()) Recall(t); } Look(line); }
static void Rest() { for (int i = 0; i < Count; i++) if (&Gated[i] != Paste) MH_DisableHook((void *)(uintptr_t)Gated[i].at); } // the others are the game's alone again
// ---- 4. the hide goes on or off while a page stands: between two messages of the game
static void Flip() { __try { if (Paper.off && !Hide) Paper.show(); else if (!Paper.off && Hide) Paper.hide(); } __except (EXCEPTION_EXECUTE_HANDLER) { Failed("canvas gone"); } }
static BOOL CALLBACK Largest(HWND w, LPARAM to) { RECT a, b; HWND &best = *(HWND *)to; if (IsWindowVisible(w) && GetClientRect(w, &a) && (!best || (GetClientRect(best, &b) && a.right * a.bottom > b.right * b.bottom))) best = w; return TRUE; }
static void Turn() {
  { Held lock; if (!Calls.empty() || Cells.empty()) return; GdiFlush(); Flip(); Told(GetTickCount()); }
  HWND w = nullptr; EnumThreadWindows(GetCurrentThreadId(), Largest, (LPARAM)&w); if (w) RedrawWindow(w, nullptr, nullptr, RDW_INVALIDATE | RDW_UPDATENOW | RDW_NOERASE);
}
static volatile LONG Tells = 0; // a line went by the paste: it is told, to be kept (outside the lock)
static void Tell() { if (InterlockedExchange(&Tells, 0) && Paste) EngineLearned::Say(Name, Known()); }
static bool Tick(DWORD now) { // true: the page is to be turned
  Held lock; if (!Calls.empty()) return false;
  if (Cells.empty()) { Page.setHide(Hide != 0); return false; }
  if (!Stands(Paper)) { if (++Away == 3) Page.gone(); return false; } // the window was emptied, or something lies over it
  // text that begins where no line ever began, still being pasted: it may be the backlog, which only a line further down tells
  if (New && !Past.empty() && now - PastedAt < 150 && now - BurstAt < Go && Burst < Cells.size() && std::none_of(Past.begin(), Past.end(), [&](const Read_ &p) { return Close(p.at, {Cells[Burst].at.x, Cells[Burst].at.y}); })) return false;
  if (Over) { Over = false; Msg::Log("ToMe_DRAWRUN engine=%s window=1", Name); }
  if (New || Away >= 3) Told(now);
  if ((Trusted || !Stored) && !New && Paper.tips.size() >= 4 && Paper.tips.size() * 2 >= Cells.size()) { Trusted = false; Stored = true; InterlockedExchange(&Tells, 1); }
  Away = 0; Page.tick(now); return Paper.off != (Hide != 0);
}
static DWORD WINAPI Watch(void *) {
  DWORD looked = 0; bool asked = false, rested = false;
  for (;; Sleep(Paste ? 15 : 100)) {
    if (!Paste && !Closed && EngineBody::Others(Name)) Failed("another layer has the dialogue");
    if (Closed) { if (!Paste) Rest(); if (Paper.off && !Cells.empty()) { __try { Turn(); } __except (EXCEPTION_EXECUTE_HANDLER) {} } return 0; }
    if (!Paste) Asked();
#ifdef DIRECT_MOUSE_HOOK
    if (Hide) DirectMouse::Arm(); // games of these years read the mouse through DirectInput: a click on a word turned the page as well
#endif
    if (!Paste) continue;
    if (Wrong) { Relearn(); rested = false; continue; }
    if (!rested) { rested = true; Rest(); }
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=%s found", Name);
    EngineBody::Ready(Name, true);
    const DWORD now = GetTickCount(); if (now - looked >= 100) { looked = now; asked = EngineBody::Control(); }
    asked = asked && host_connected; // MeguLit was closed or killed: the line is given back at this look, not at the next one of the file
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) { MeguLitGdiHide::EngineHides = true; Msg::Log("MeguLit_SRCHIDE hit engine=%s stream=%llx:%llx:%llx n=1", Name, (unsigned long long)Tp.addr, (unsigned long long)Tp.ctx, (unsigned long long)Tp.ctx2); }
    if (Tick(now)) EngineBody::OnGameThread(Thread, Turn);
    Tell();
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { InterlockedExchange(&Named, 0); return; }
  MeguLitGdiHide::Rasterised = Rasterised; MeguLitGdiHide::Repeated = Kept; MeguLitGdiHide::LineOf = Line; MeguLitGdiHide::Followed = Follows;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace KeptGlyphs { static void Arm() {} }
#endif

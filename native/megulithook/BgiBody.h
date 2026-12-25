// SPDX-License-Identifier: GPL-3.0-or-later
// BGI / Ethornell: the message window's dialogue left undrawn, and where each of its characters goes (draw.engineBody,
// docs/engine-bgi-embed.md). BgiDraw.h hands over every glyph node the layout links and every chain the engine frees. A chain
// whose nodes the typewriter draws one by one (BgiBodySig.h) is a dialogue message; names, options, menus and the backlog are
// drawn and freed in one go and never come here, so they stay the game's.
//   - the first node the typewriter draws gives the text layer's place on the screen, and with it the place of the whole chain;
//   - its glyphs are drawn fully transparent (the typewriter's own first fade step), so timing, voice and click waits are the game's.
//   - the pictures of the page's hidden glyphs are kept until the engine empties the layer: when the hide is withdrawn they are drawn
//     where they belong, on the game's own thread, and the rest of a message still being typed is typed for all to see.
//   - from the first hide on the page is followed while the game draws it too: what the layer looked like under each glyph is kept, so the
//     line standing there is left out at once when the hide comes back (EngineBodyStanding.h).
// Records (MESSAGE_SIZE caps a line at 500 bytes; the readings of a message come before its characters):
//   ToMe_DRAWRUN engine=bgi ruby=<message> at=<first character> n=<characters> text=<reading, UTF-8>
//   ToMe_DRAWRUN engine=bgi body=<message> at=<characters before this record> canvas=<w>,<h> size=<glyph height> color=<aarrggbb>
//     [edge=<rrggbb>: the outline its glyph pictures carry] pen=<x,y,w;...> text=<UTF-8, one character a pen>
//   ToMe_DRAWRUN engine=bgi shown=<message> at= ... the same for a message the game draws itself while the reader waits (the skip key)
//   ToMe_DRAWRUN engine=bgi restored=<message>    the page up to that message is the game's own again
//   ToMe_DRAWRUN engine=bgi cleared=<message>     the engine emptied the text layer; the page may have been the game's own (a skip, the hide off)
//   ToMe_DRAWRUN engine=bgi window=0|1            the message window left the screen with its text still in it (its Hide button, a scene) or is back
#pragma once
#include <windows.h>
#include <intrin.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <utility>
#include <vector>
#include "MinHook.h"
#include "BgiDrawSig.h"
#include "BgiBodySig.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
#include "EngineBodyStanding.h"
namespace BgiBody {
struct Cell { std::uintptr_t node; long x, y; unsigned code; };
static const size_t MaxCells = 2000, MaxNodes = 6000;
static BgiBodySig::Other Build; static bool Own = false; // another generation of the engine: its text drawing is a method of the window
static BgiBodySig::Hit Sig; static std::uintptr_t Text = 0; // the code section
static bool Found = false; static volatile LONG Installed = 0, Hide = 0;
static void *DrawOriginal = nullptr; void *ClearOriginal = nullptr;
static std::vector<Cell> Open; static unsigned OpenColor = 0; static bool Over = false;    // the chain being laid out (or finished, and not drawn yet)
static std::vector<std::uintptr_t> Shown;                       // every node of the message being typed, readings included
static bool Hidden = false; static unsigned Serial = 0; static std::uintptr_t Window = 0; static bool Typed = false; // the window's page has text on it, hidden or not

static std::uintptr_t Next(std::uintptr_t node) { return *(const std::uintptr_t *)(node + (Own ? Build.next : 0x44)); }
static std::string Utf8(const char *sjis, int bytes) {
  wchar_t w[256]; char u[768]; int n = MultiByteToWideChar(932, 0, sjis, bytes, w, 256); if (n <= 0) return std::string();
  int m = WideCharToMultiByte(CP_UTF8, 0, w, n, u, sizeof u, nullptr, nullptr); return m > 0 ? std::string(u, m) : std::string();
}
static std::string CharOf(unsigned code) { unsigned char b[2]; int n = BgiDrawSig::CharBytes(code & 0xffff, b); std::string s = Utf8((const char *)b, n); return s.empty() || (unsigned char)s[0] < 0x21 ? std::string(" ") : s; }
// a node the layout linked after `prev`: the engine puts mark nodes between glyphs, so `prev` may be a few links after ours
static bool Follows(std::uintptr_t prev) {
  std::uintptr_t at = Open.back().node;
  for (int i = 0; i < 16 && at; i++) { if (at == prev) return true; at = Next(at); }
  return false;
}
static void OnLink(std::uintptr_t node, std::uintptr_t prev, unsigned code, unsigned color, long x, long y) {
  Typed = true;
  if (Open.empty() || !Follows(prev)) { Open.clear(); Over = false; OpenColor = color | 0xff000000u; }
  if (Open.size() < MaxCells) Open.push_back({node, x, y, code}); else Over = true;
}
static bool Reaches(std::uintptr_t head, std::uintptr_t node) {
  std::uintptr_t at = head;
  for (size_t i = 0; i < MaxNodes && at; i++) { if (at == node) return true; at = Next(at); }
  return false;
}
// the engine frees a chain: its nodes are no longer ours to look at (what they drew stays on the layer)
static void OnFree(std::uintptr_t head) {
  if (!Open.empty() && Reaches(head, Open.front().node)) Open.clear();
  if (!Shown.empty() && Reaches(head, Shown.front())) Shown.clear();
}
static bool Screen(int *w, int *h) {
  std::uintptr_t display = *(const std::uintptr_t *)(std::uintptr_t)Sig.display; if (!display) return false;
  std::uintptr_t updates = *(const std::uintptr_t *)(display + 0x14); if (!updates) return false;
  std::uintptr_t screen = *(const std::uintptr_t *)(updates + Sig.screen); if (!screen) return false;
  const long *r = (const long *)(screen + 0x18);
  *w = r[2] + 1; *h = r[3] + 1;
  return !r[0] && !r[1] && *w >= 320 && *w <= 8192 && *h >= 240 && *h <= 8192;
}
static bool ScreenSafe(int *w, int *h) { __try { return Screen(w, h); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Take(std::uintptr_t node, std::vector<Cell> *cells) {
  if (Open.empty()) return false;
  bool mine = false; std::vector<std::uintptr_t> all; std::uintptr_t at = Open.front().node;
  for (size_t i = 0; i < MaxNodes && at; i++) { all.push_back(at); if (at == node) mine = true; at = Next(at); }
  if (!mine) return false;
  for (Cell &c : Open) { c.x = *(const long *)(c.node + 0x10); c.y = *(const long *)(c.node + 0x14); } // a centred row is moved after it is laid out
  Shown.swap(all); cells->swap(Open); Open.clear(); return true;
}
// everything the reader needs to draw the message is there: every character can be read, its picture has a size, none was left out
static bool Whole(const std::vector<Cell> &cells) {
  if (Over) return false;
  long size = 0;
  for (const Cell &c : cells) {
    unsigned char b[2]; const int n = BgiDrawSig::CharBytes(c.code & 0xffff, b);
    if (!EngineBody::Readable((const char *)b, n)) return false;
    const long high = *(const long *)(c.node + 0x2c); if (high > size) size = high;
  }
  return size > 0 && size < 1000;
}
/* A character's picture can be wider than its step (this font's outline doubles it): the reader is told the step. It is where the next
   character on the row stands; the last one of a row has the step the others with a picture that wide have, in this message or an earlier one */
static std::vector<std::pair<long, long>> Steps;
static long StepTo(const std::vector<Cell> &cells, size_t i) {
  return i + 1 < cells.size() && cells[i + 1].y == cells[i].y && cells[i + 1].x > cells[i].x ? cells[i + 1].x - cells[i].x : 0;
}
static void Learn(const std::vector<Cell> &cells) {
  for (size_t i = 0; i < cells.size(); i++) {
    const long wide = *(const long *)(cells[i].node + 0x28), step = StepTo(cells, i); size_t k = 0;
    if (!step || step > wide) continue;
    while (k < Steps.size() && Steps[k].first != wide) k++;
    if (k == Steps.size()) Steps.push_back({wide, step}); else Steps[k].second = step;
  }
  if (Steps.size() > 64) Steps.erase(Steps.begin(), Steps.end() - 64);
}
static long Wide(const std::vector<Cell> &cells, size_t i) {
  const long wide = *(const long *)(cells[i].node + 0x28), step = StepTo(cells, i);
  if (step) return step < wide ? step : wide;
  for (const auto &s : Steps) if (s.first == wide) return s.second;
  return wide;
}
// the reading the engine sets over a node and how wide its base is; a build that keeps it elsewhere loses the reading, not the line
static int ReadingOf(std::uintptr_t node, char *to, int room, long *wide) {
  __try {
    const int at = Own ? Build.reading : 0x38; const char *from = *(const char *const *)(node + at); *wide = *(const long *)(node + at + 4); int n = 0;
    if (!from || *wide <= 0 || *wide > 4096) return 0;
    while (n < room && from[n]) { to[n] = from[n]; n++; }
    return n && n < room && MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, to, n, nullptr, 0) > 0 ? n : 0;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}
/* A build that does not say the text's colour: it is in the pictures. Of the two solid colours most of the ink has, the outline is the one
   that stands beside clear pixels more often */
static unsigned InkOf(const std::vector<Cell> &cells) {
  __try {
    static struct { unsigned n, rim, r, g, b; } bin[512]; memset(bin, 0, sizeof bin);
    for (size_t i = 0; i < cells.size() && i < 12; i++) {
      const DWORD *p = (const DWORD *)(cells[i].node + 0x20);
      if (!p[0] || p[5] != 4 || p[2] < 3 || p[3] < 3 || p[2] > 400 || p[3] > 400 || p[1] < p[2] * 4 || p[1] > 16000) continue;
      for (DWORD y = 1; y + 1 < p[3]; y++) for (DWORD x = 1; x + 1 < p[2]; x++) {
        const unsigned char *c = (const unsigned char *)p[0] + y * p[1] + x * 4; if (c[3] < 0xe0) continue;
        auto &t = bin[(c[2] >> 5) << 6 | (c[1] >> 5) << 3 | c[0] >> 5]; t.n++; t.r += c[2]; t.g += c[1]; t.b += c[0];
        t.rim += c[-1] < 0x80 || c[7] < 0x80 || c[3 - (int)p[1]] < 0x80 || c[3 + p[1]] < 0x80;
      }
    }
    int a = 0, b = -1; for (int k = 1; k < 512; k++) if (bin[k].n > bin[a].n) a = k;
    for (int k = 0; k < 512; k++) if (k != a && bin[k].n * 5 > bin[a].n && (b < 0 || bin[k].n > bin[b].n)) b = k;
    if (b >= 0 && (unsigned long long)bin[b].rim * bin[a].n < (unsigned long long)bin[a].rim * bin[b].n) a = b;
    const auto &t = bin[a]; return t.n ? 0xff000000u | (t.r / t.n) << 16 | (t.g / t.n) << 8 | t.b / t.n : 0xffffffffu;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return 0xffffffffu; }
}
/* The outline is part of a glyph's picture (32 bits a pixel, blue first): the solid pixels that are clearly not the text colour, when one
   colour of them makes up a fair part of the message's ink. -1: no outline, or pictures of another format */
static long EdgeOf(const std::vector<Cell> &cells) {
  __try {
    static struct { unsigned n, r, g, b; } bin[512]; memset(bin, 0, sizeof bin); unsigned solid = 0;
    const int fill[3] = {(int)(OpenColor & 255), (int)(OpenColor >> 8 & 255), (int)(OpenColor >> 16 & 255)};
    for (size_t i = 0; i < cells.size() && i < 12; i++) {
      const DWORD *p = (const DWORD *)(cells[i].node + 0x20);
      if (!p[0] || p[5] != 4 || !p[2] || !p[3] || p[2] > 400 || p[3] > 400 || p[1] < p[2] * 4 || p[1] > 16000) return -1;
      for (DWORD y = 0; y < p[3]; y++) for (DWORD x = 0; x < p[2]; x++) {
        const unsigned char *c = (const unsigned char *)p[0] + y * p[1] + x * 4;
        if (c[3] < 0x80) continue; // an outline can be drawn weaker than the text (70% in one game)
        solid++; int far_ = 0; for (int k = 0; k < 3; k++) { const int d = abs((int)c[k] - fill[k]); if (d > far_) far_ = d; }
        if (far_ < 0x60) continue;
        auto &t = bin[(c[2] >> 5) << 6 | (c[1] >> 5) << 3 | c[0] >> 5]; t.n++; t.r += c[2]; t.g += c[1]; t.b += c[0];
      }
    }
    int best = 0; for (int k = 1; k < 512; k++) if (bin[k].n > bin[best].n) best = k;
    const auto &t = bin[best]; if (!t.n || t.n * 10 < solid) return -1;
    return (long)((t.r / t.n) << 16 | (t.g / t.n) << 8 | t.b / t.n);
  } __except (EXCEPTION_EXECUTE_HANDLER) { return -1; }
}
/* How tall a character stands. The 2015 build's pictures are half as tall again as its font (42 for 28), the character at the top and clear
   pixels below it: the height told is the font's, which is the step of a full-width character, with the outline above and below it */
static bool Tops = false; // this build is that one, or its pictures are such
/* 2026-12-25 (1.647, pictures 51 tall for a font of 34; the line stood 7 px below the game's): a build whose pictures are half as tall again is one of
   these when a character about as tall as the font (a kanji, not a dash or a small kana) stands with its feet inside the font's height. One
   that reaches below says that the pictures are used to the bottom, and that stays */
static bool Deep = false, Fixed = false; // Fixed: the build itself says so
static void Feet(const std::vector<Cell> &cells) {
  if (Own || Fixed || Deep) return;
  __try {
    long step = 0; for (size_t i = 0; i < cells.size(); i++) if ((cells[i].code & 0xffff) > 0xff) step = max(step, Wide(cells, i));
    if (step < 8) return;
    for (size_t i = 0; i < cells.size() && i < 24; i++) {
      const DWORD *p = (const DWORD *)(cells[i].node + 0x20);
      if (!p[0] || p[5] != 4 || !p[2] || p[2] > 400 || p[3] > 400 || p[1] < p[2] * 4 || p[1] > 16000 || (long)p[3] * 5 < step * 7) continue;
      long top = -1, foot = -1;
      for (long y = 0; y < (long)p[3]; y++) for (DWORD x = 0; x < p[2]; x++) if (((const unsigned char *)p[0])[y * p[1] + x * 4 + 3] >= 0x80) { if (top < 0) top = y; foot = y; break; }
      if (foot < 0 || (foot - top + 1) * 4 < step * 3) continue;
      if (foot >= step + 2) { Deep = true; Tops = false; return; }
      Tops = true;
    }
  } __except (EXCEPTION_EXECUTE_HANDLER) {}
}
static long Tall(const std::vector<Cell> &cells, long high, bool edged) {
  long step = 0;
  if (Tops) for (size_t i = 0; i < cells.size(); i++) if ((cells[i].code & 0xffff) > 0xff) step = max(step, Wide(cells, i));
  const long tall = step + (edged ? 2 : 0); return step > 0 && tall < high ? tall : high;
}
static EngineBody::Records Told{"bgi"};
static volatile LONG Follow = 0, Shows = 0, Repeat = 0; static bool Known = false, Skipped = false; // Known: the message being typed was measured; Shows: the game draws a page we know; Skipped: with the skip key held, the reader has it as the game's
static bool Follows() { if (Hide) InterlockedExchange(&Follow, 1); return (Hide || EngineBody::Waits) && host_connected || Follow; }
static void Say(const std::vector<Cell> &cells, long dx, long dy, int w, int h) {
  const char *kind = Hidden ? "body" : EngineBody::Waits && host_connected ? "shown" : nullptr; if (!Hidden) Skipped |= kind != nullptr;
  long size = 0; Learn(cells); if (Own && Build.late) OpenColor = InkOf(cells);
  char edge[16] = ""; { const long c = EdgeOf(cells); if (c >= 0) sprintf_s(edge, " edge=%06lx", c); }
  for (size_t i = 0; i < cells.size(); i++) {
    const long high = *(const long *)(cells[i].node + 0x2c); if (high > size) size = high;
    char reading[200]; long wide = 0; const int bytes = ReadingOf(cells[i].node, reading, sizeof reading, &wide);
    if (!bytes) continue;
    size_t n = 1; while (i + n < cells.size() && cells[i + n].y == cells[i].y && cells[i + n].x < cells[i].x + wide) n++;
    std::string text = Utf8(reading, bytes);
    char head[48]; sprintf_s(head, "at=%u n=%u text=", (unsigned)i, (unsigned)n);
    if (!text.empty() && text.size() <= 300) Told.say(kind, Serial, true, head + text);
  }
  size = Tall(cells, size, edge[0] != 0);
  for (size_t i = 0; i < cells.size();) {
    char head[120]; sprintf_s(head, "at=%u canvas=%d,%d size=%ld color=%08x%s pen=", (unsigned)i, w, h, size, OpenColor, edge);
    std::string pens, text;
    for (int k = 0; k < 16 && i < cells.size(); k++, i++) {
      char pen[48]; sprintf_s(pen, "%s%ld,%ld,%ld", k ? ";" : "", cells[i].x + dx, cells[i].y + dy, Wide(cells, i));
      pens += pen; text += CharOf(cells[i].code);
    }
    Told.say(kind, Serial, false, head + pens + " text=" + text);
  }
}
typedef int(__stdcall *DrawFn)(std::uintptr_t window, long *out, long x, long y, std::uintptr_t image, int mode, int fade);
typedef int(__fastcall *OwnDrawFn)(std::uintptr_t window, int, long *out, long x, long y, std::uintptr_t image, int mode, int fade);
static int CallDraw(std::uintptr_t window, long *out, long x, long y, std::uintptr_t image, int mode, int fade) {
  return Own ? ((OwnDrawFn)DrawOriginal)(window, 0, out, x, y, image, mode, fade) : ((DrawFn)DrawOriginal)(window, out, x, y, image, mode, fade);
}
// the other generations: the message as it is laid out is the dialogue stream (BgiDraw.h opens it). The text hooks there are blank the glyphs
// themselves, or repeat them in the order they were first needed
static void(__cdecl *Voice)(const char *) = nullptr;
static void Tell(const std::vector<Cell> &cells) { if (!Voice || cells.empty()) return; std::string text; for (const Cell &c : cells) text += CharOf(c.code); Voice(text.c_str()); }
static std::vector<Cell> Waiting; static int Width = 0, Height = 0; // the message whose place is not known yet
static bool Followed = false;                                    // this glyph belongs to a message that was measured
static bool Before(std::uintptr_t window, std::uintptr_t image) {
  const std::uintptr_t node = image - 0x20; bool ours = false;
  for (std::uintptr_t n : Shown) if (n == node) { ours = true; break; }
  if (!ours) {
    std::vector<Cell> cells;
    if (!Take(node, &cells)) return false;
    const bool known = Follows() && Whole(cells) && ScreenSafe(&Width, &Height);
    Known = known; Hidden = Hide && host_connected && known; // the whole message is hidden, or none of it
    if (known) { Serial++; Waiting.swap(cells); } else { Waiting.clear(); Tell(cells); }
    Window = window;
  }
  Followed = Known; return Hidden;
}
static void After(const long *out, long x, long y) {
  if (Waiting.empty()) return;
  std::vector<Cell> cells; cells.swap(Waiting); Learn(cells); Feet(cells);
  Say(cells, out[0] - x, out[1] - y, Width, Height); Tell(cells);
}
// what a hidden glyph looks like: the engine's picture {pixels, bytes a row, width, height, format, bytes a pixel}, its pixels copied (the
// node is freed when the message is done), and the arguments it was drawn with
struct Kept { std::uintptr_t image; long x, y; DWORD picture[6]; std::vector<unsigned char> bits; };
static std::vector<Kept> Page; static volatile LONG Owed = 0; static volatile DWORD Thread = 0;
static std::uintptr_t Vtable = 0, Layer = 0; // of the window the page was typed into: another object at its address is not it
static const size_t MaxPage = 2000;
static std::vector<EngineBody::Patch> Drew; static bool Missed = false; // Missed: the game drew a glyph whose place on the layer could not be kept
static void Forget() { Page.clear(); Drew.clear(); Told.rows.clear(); Missed = Skipped = false; InterlockedExchange(&Owed, 0); InterlockedExchange(&Shows, 0); InterlockedExchange(&Repeat, 0); }
// the text layer is a picture like a glyph's, inside the window object
static bool Look(std::uintptr_t window, EngineBody::Surface *to) {
  __try {
    const DWORD *p = (const DWORD *)(window + Sig.layer); *to = {}; to->plane[0] = {(unsigned char *)p[0], (int)p[1], (int)p[2], (int)p[3], (int)p[5]};
    return p[0] && p[5] >= 1 && p[5] <= 4 && p[2] && p[3] && p[2] <= 8192 && p[3] <= 8192 && p[1] >= p[2] * p[5];
  } __except (EXCEPTION_EXECUTE_HANDLER) { *to = {}; return false; }
}
static EngineBody::Patch *Under(std::uintptr_t window, long x, long y, const DWORD *picture, std::uintptr_t image) {
  for (size_t i = Drew.size(); i-- > 0;) if (Drew[i].key == image && Drew[i].screen[0] == x && Drew[i].screen[1] == y) return &Drew[i]; // the next step of its fade
  EngineBody::Surface s; EngineBody::Patch p{};
  if (Drew.size() < 2000 && Look(window, &s) && picture[2] < 1000 && picture[3] < 1000) {
    p.page = window; p.w = s.plane[0].w; p.h = s.plane[0].h; p.key = image; p.screen[0] = x; p.screen[1] = y; p.at = EngineBody::Clip(s.plane[0], {(int)x, (int)y, (int)picture[2], (int)picture[3]});
    if (p.at.w <= 0 || p.at.h <= 0) return nullptr; // nothing of it is on the layer
    if (EngineBody::Read(s, p.at, p.under)) { EngineBody::Clean(Drew, &p); Drew.push_back(std::move(p)); return &Drew.back(); }
  }
  Missed = true; return nullptr;
}
/* the window's own picture is made of its frame and the text layer: a glyph's drawing puts its part together again, and so does the clear for
   all of it, right after it has emptied the layer:  [add esp,8] ; [mov ecx,esi] ; [pop esi] ; call or jmp COMPOSE, the window in esi and ecx */
static std::uintptr_t ComposeAt() {
  __try {
    const unsigned char *b = (const unsigned char *)(Text + Sig.clear[0]); int i = 5; while (i < 16 && b[i] != 0xe8) i++;
    if (i == 16) return 0;
    i += 5; if (b[i] == 0x83 && b[i + 1] == 0xc4) i += 3; if (b[i] == 0x8b && b[i + 1] == 0xce) i += 2; if (b[i] == 0x5e) i++;
    return b[i] == 0xe8 || b[i] == 0xe9 ? (std::uintptr_t)(b + i + 5) + *(const std::int32_t *)(b + i + 1) : 0;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; }
}
static std::uintptr_t ComposeFn = 0;                            // read before the clear is hooked
static void Compose(std::uintptr_t window) {
  const std::uintptr_t compose = ComposeFn;
  __asm {
    push esi
    mov esi, window
    mov ecx, esi
    call compose
    pop esi
  }
}
static long OffX = 0, OffY = 0;                                 // from the layer to the screen
static void After(EngineBody::Patch *p, const long *out, long x, long y) { EngineBody::Surface s; OffX = out[0] - x; OffY = out[1] - y; if (p && !(Look(p->page, &s) && EngineBody::Read(s, p->at, p->text))) Missed = true; }
static bool SameWindow(std::uintptr_t window) { __try { return *(const std::uintptr_t *)window == Vtable && *(const std::uintptr_t *)(window + Sig.layer) == Layer; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static void Keep(std::uintptr_t window, long x, long y, std::uintptr_t image) {
  for (size_t i = Page.size(); i-- > 0;) if (Page[i].image == image && Page[i].x == x && Page[i].y == y) return; // the next step of its fade: a whole message can fade in at once
  const DWORD *p = (const DWORD *)image; const DWORD bytes = p[1] * p[3];
  if (Page.size() >= MaxPage || !p[0] || !p[3] || p[3] > 1000 || p[1] > 16000) return;
  Vtable = *(const std::uintptr_t *)window; Layer = *(const std::uintptr_t *)(window + Sig.layer); Thread = GetCurrentThreadId();
  Page.push_back({image, x, y, {p[0], p[1], p[2], p[3], p[4], p[5]}, std::vector<unsigned char>((const unsigned char *)p[0], (const unsigned char *)p[0] + bytes)});
  InterlockedExchange(&Owed, 1);
}
static void Identify(std::uintptr_t window) { __try { Vtable = *(const std::uintptr_t *)window; Layer = *(const std::uintptr_t *)(window + Sig.layer); Thread = GetCurrentThreadId(); } __except (EXCEPTION_EXECUTE_HANDLER) { Vtable = 0; } }
static void KeepSafe(std::uintptr_t window, long x, long y, std::uintptr_t image) { __try { Keep(window, x, y, image); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void Report(std::uintptr_t window, const long *changed) {
  if (Own) { // window->method(rect) ; display->update(what it says)
    const DWORD what = ((DWORD(__fastcall *)(std::uintptr_t, int, const long *))*(const std::uintptr_t *)(Vtable + Sig.plane))(window, 0, changed);
    const std::uintptr_t to = *(const std::uintptr_t *)(std::uintptr_t)Sig.display, update = Text + Sig.update;
    __asm {
      mov esi, esp
      mov ecx, to
      push what
      call update
      mov esp, esi
    }
    return;
  }
  const DWORD plane = ((DWORD(__fastcall *)(std::uintptr_t, int))*(const std::uintptr_t *)(Vtable + Sig.plane))(window, 0);
  const DWORD display = *(const DWORD *)(std::uintptr_t)Sig.display; const std::uintptr_t update = Text + Sig.update;
  __asm {
    mov ecx, plane
    push display
    mov eax, changed
    call update
  }
}
static void Refresh(const long *all, bool compose) { __try { if (compose) Compose(Window); Report(Window, all); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void Widen(long *all, long left, long top, long right, long bottom) { all[0] = min(all[0], left); all[1] = min(all[1], top); all[2] = max(all[2], right); all[3] = max(all[3], bottom); }
static void Widen(long *all, const EngineBody::Patch &p) { Widen(all, p.at.x + OffX, p.at.y + OffY, p.at.x + p.at.w + OffX, p.at.y + p.at.h + OffY); }
static int DrawSafe(long *out, const Kept &k) { __try { return CallDraw(Window, out, k.x, k.y, (std::uintptr_t)k.picture, 1, 0); } __except (EXCEPTION_EXECUTE_HANDLER) { return -1; } }
static void __cdecl GiveBack() {
  if (!Owed || Hide && host_connected) return;
  long all[4] = {LONG_MAX, LONG_MAX, LONG_MIN, LONG_MIN}; bool any = false, back = false; std::vector<Kept> page; page.swap(Page);
  InterlockedExchange(&Owed, 0); InterlockedExchange(&Repeat, 0); Hidden = false;
  if (SameWindow(Window)) {
    for (EngineBody::Patch &p : Drew) if (EngineBody::PutOn(p, Look)) { any = back = true; Widen(all, p); }
    for (Kept &k : page) {
      long out[4] = {}; k.picture[0] = (DWORD)k.bits.data(); EngineBody::Patch *p = Under(Window, k.x, k.y, k.picture, k.image);
      if (DrawSafe(out, k)) { Missed = true; continue; }
      After(p, out, k.x, k.y); any = true; Widen(all, out[0], out[1], out[2], out[3]);
    }
    InterlockedExchange(&Shows, 1);
  } else Forget();
  if (any) Refresh(all, back);
  Msg::Log("ToMe_DRAWRUN engine=bgi restored=%u", Serial);
}
// the hide is on again and the game's own line stands there: it is left out now, not from the next one on
static void __cdecl TakeBack() {
  if (!Shows || !(Hide && host_connected)) return;
  InterlockedExchange(&Shows, 0);
  const char *why = !ComposeFn ? "no compose" : Missed ? "a glyph is not known" : Skipped ? "" : Drew.empty() ? "" : !Waiting.empty() || !SameWindow(Window) ? "another window" : EngineBody::TakeOff(Drew, Look) ? nullptr : "another picture";
  if (why) { if (*why) Msg::Log("ToMe_DRAWRUN engine=bgi body kept: %s", why); return; } // the line stays the game's, the next one is left out
  long all[4] = {LONG_MAX, LONG_MAX, LONG_MIN, LONG_MIN}; for (const EngineBody::Patch &p : Drew) Widen(all, p);
  Hidden = Known; InterlockedExchange(&Owed, 1); InterlockedExchange(&Repeat, 0); Refresh(all, true); Told.again();
}
// from the thread that reads the control file
static void SayAgain() { if (Owed && Hide) Told.again(); }
static void Return() {
  if (!(Hide && host_connected)) {
    static bool said = false; if (!Owed) return;
    if (EngineBody::OnGameThread(Thread, GiveBack)) said = false; else if (!said) { said = true; Msg::Log("ToMe_DRAWRUN engine=bgi body waits: the game takes no message"); }
    return;
  }
  if (Shows) EngineBody::OnGameThread(Thread, TakeBack);
  if (InterlockedExchange(&Repeat, 0) && Owed) EngineBody::OnGameThread(Thread, SayAgain);
}
static bool BeforeSafe(std::uintptr_t window, std::uintptr_t image) { __try { return Before(window, image); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static void AfterSafe(const long *out, long x, long y) { __try { After(out, x, y); } __except (EXCEPTION_EXECUTE_HANDLER) { Hidden = false; } } // not said: the rest stays the game's
/* The window itself: the engine fades it to fully transparent and back, and draws no glyph for that. What the engine asks before it draws a
   window (BgiBodySig.h ShownAt) is asked of the one the dialogue was typed into: with every glyph, so the window is said to be back before
   the line in it, and from the thread that reads the control file. Away is said only of a window that was seen standing */
static std::uintptr_t Box = 0, BoxKind = 0; static volatile LONG BoxStood = 0, BoxSaid = 0; // BoxSaid: 0 nothing yet, 1 standing, 2 away
static bool Asks(std::uintptr_t kind) { for (int i = 0; i < 16; i++) if (((const std::uintptr_t *)kind)[i] == Text + Sig.shown) return true; return false; }
static int Standing() { // -1: not a window we know
  __try {
    if (!Box || *(const std::uintptr_t *)Box != BoxKind) return -1;
    const auto at = [](int i) { return *(const DWORD *)(Box + Sig.seen[i]); };
    return at(0) && at(1) && (Sig.seen[2] < 0 || !at(2)) && at(3) < 0x100 && (Sig.seen[4] < 0 || at(4));
  } __except (EXCEPTION_EXECUTE_HANDLER) { return -1; }
}
static void LookAtBox() {
  if (!host_connected || !Follows()) return;
  const int on = Standing(); if (on < 0) return;
  if (on) InterlockedExchange(&BoxStood, 1); else if (!BoxStood) return;
  const LONG now = on ? 1 : 2; if (InterlockedExchange(&BoxSaid, now) != now) Msg::Log("ToMe_DRAWRUN engine=bgi window=%d", on);
}
static void TypedInto(std::uintptr_t window) {
  if (Sig.shown < 0) return;
  __try {
    const std::uintptr_t kind = *(const std::uintptr_t *)window;
    if (window != Box || kind != BoxKind) { const bool known = Asks(kind); InterlockedExchange(&BoxStood, 0); BoxKind = kind; Box = known ? window : 0; }
  } __except (EXCEPTION_EXECUTE_HANDLER) { Box = 0; }
  LookAtBox();
}
// only the typewriters type a message; whatever else draws a glyph (a name, an option, the backlog) keeps it
static bool Typewriter(std::uintptr_t ret) { for (int i = 0; i < Sig.calls; i++) if (ret == Text + Sig.call[i] + 5) return true; return false; }
static int Drawn(std::uintptr_t ret, std::uintptr_t window, long *out, long x, long y, std::uintptr_t image, int mode, int fade) {
  Followed = false; const std::uintptr_t last = Window; const bool typed = Typewriter(ret), hidden = typed && BeforeSafe(window, image); if (typed) TypedInto(window);
  if (Window != last && !(Drew.empty() && Page.empty())) Missed = true; // a page over two windows
  const bool own = !hidden && Followed && mode == 1; EngineBody::Patch *drew = nullptr;
  if (hidden && mode == 1) KeepSafe(window, x, y, image);
  if (own) { Identify(window); drew = Under(window, x, y, (const DWORD *)image, image); }
  const int r = CallDraw(window, out, x, y, image, mode, hidden && mode == 1 ? 0x100 : fade);
  if (own) { if (!r) After(drew, out, x, y); else Missed = true; InterlockedExchange(&Shows, 1); }
  if (!Waiting.empty() && !r) AfterSafe(out, x, y);
  return r;
}
static int __stdcall DrawHook(std::uintptr_t window, long *out, long x, long y, std::uintptr_t image, int mode, int fade) { return Drawn((std::uintptr_t)_ReturnAddress(), window, out, x, y, image, mode, fade); }
static int __fastcall OwnDrawHook(std::uintptr_t window, int, long *out, long x, long y, std::uintptr_t image, int mode, int fade) { return Drawn((std::uintptr_t)_ReturnAddress(), window, out, x, y, image, mode, fade); }
static void OnClear(std::uintptr_t window) {
  if (window != Window) return;
  Forget();
  if (!Typed) return;
  Typed = false; Msg::Log("ToMe_DRAWRUN engine=bgi cleared=%u", Serial);
}
static int ClearRegister = 0; // the register that holds the window, as pushad stores it
static void __cdecl ClearHit(const DWORD *regs) { __try { OnClear(regs[7 - ClearRegister]); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static const DWORD PlainMxcsr = 0x1f80;
static __declspec(naked) void ClearGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr PlainMxcsr
    cld
    push ebx
    call ClearHit
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [ClearOriginal]
  }
}
/* The other generations: the instruction that links a node after the last one, and the function that frees a chain. Early: esi = node,
   edx = last, the character and the colour in stack slots. Late: edi = node, eax = last, the character stands in UTF-16 where a slot of the
   frame points (told as CP932, the text of these games; one that has no code there keeps the message the game's) */
static void *LinkOriginal = nullptr, *RowsOriginal = nullptr, *FreeOriginal = nullptr;
static void __cdecl LinkHit(const DWORD *regs) {
  __try {
    const unsigned char *esp = (const unsigned char *)regs + 36; unsigned code; const std::uintptr_t node = regs[Build.late ? 0 : 1];
    if (Build.late) {
      const wchar_t c = **(const wchar_t *const *)(regs[2] + Build.ch); unsigned char b[2] = {}; BOOL lost = FALSE;
      const int n = WideCharToMultiByte(932, WC_NO_BEST_FIT_CHARS, &c, 1, (char *)b, 2, nullptr, &lost);
      code = lost || n < 1 ? 0xffffu : n == 1 ? b[0] : (unsigned)b[0] << 8 | b[1];
    } else code = *(const unsigned *)(esp + Build.ch);
    OnLink(node, regs[Build.late ? 7 : 5], code, Build.late ? 0xffffffu : *(const unsigned *)(esp + Build.color), *(const long *)(node + 0x10), *(const long *)(node + 0x14));
  } __except (EXCEPTION_EXECUTE_HANDLER) {}
}
static __declspec(naked) void LinkGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr PlainMxcsr
    cld
    push ebx
    call LinkHit
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [LinkOriginal]
  }
}
static void __cdecl RowsHit(const DWORD *regs) {
  __try {
    const unsigned char *esp = (const unsigned char *)regs + 36; const std::uintptr_t node = regs[2];
    OnLink(node, regs[5], *(const unsigned *)(esp + Build.ch2), *(const unsigned *)(esp + Build.color2), *(const long *)(node + 0x10), *(const long *)(node + 0x14));
  } __except (EXCEPTION_EXECUTE_HANDLER) {}
}
static __declspec(naked) void RowsGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr PlainMxcsr
    cld
    push ebx
    call RowsHit
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [RowsOriginal]
  }
}
static void FreeSafe(std::uintptr_t head) { __try { OnFree(head); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void __cdecl EarlyFree(std::uintptr_t head) { FreeSafe(head); ((void(__cdecl *)(std::uintptr_t))FreeOriginal)(head); }
static void __fastcall LateFree(std::uintptr_t head, int) { FreeSafe(head); ((void(__fastcall *)(std::uintptr_t, int))FreeOriginal)(head, 0); }
static bool InstallOther() {
  static bool in = false; if (in) return true;
  void *link = (void *)(Text + Build.link), *free = (void *)(Text + Build.free);
  if (MH_CreateHook(link, (void *)LinkGate, &LinkOriginal) != MH_OK || MH_CreateHook(free, Build.late ? (void *)LateFree : (void *)EarlyFree, &FreeOriginal) != MH_OK ||
      MH_EnableHook(free) != MH_OK || MH_EnableHook(link) != MH_OK) {
    MH_RemoveHook(link); MH_RemoveHook(free); Found = false; Msg::Log("ToMe_DRAWRUN engine=bgi body off: hook failed"); return false;
  }
  if (void *rows = Build.link2 < 0 ? nullptr : (void *)(Text + Build.link2)) if (MH_CreateHook(rows, (void *)RowsGate, &RowsOriginal) == MH_OK) MH_EnableHook(rows);
  return in = true;
}
static bool FindOther(const unsigned char *code, size_t size) { Text = (std::uintptr_t)code; Own = BgiBodySig::FindOther(code, size, &Sig, &Build); return Found = Own; }
static bool FindIn(const unsigned char *code, size_t size) { Text = (std::uintptr_t)code; Found = BgiBodySig::Find(code, size, &Sig) && Sig.clears == 1; return Found; }
static bool Install() {
  if (Installed) return true;
  if (!Found || (Own && !InstallOther())) return false;
  void *draw = (void *)(Text + Sig.draw), *clear = (void *)(Text + Sig.clear[0]);
  Tops = Fixed = !Own && BgiBodySig::ColorInEcx((const unsigned char *)clear); Deep = false; ClearRegister = ((const unsigned char *)clear)[1] & 7; ComposeFn = ComposeAt();
  if (MH_CreateHook(draw, Own ? (void *)OwnDrawHook : (void *)DrawHook, &DrawOriginal) != MH_OK || MH_CreateHook(clear, (void *)ClearGate, &ClearOriginal) != MH_OK ||
      MH_EnableHook(clear) != MH_OK || MH_EnableHook(draw) != MH_OK) {
    MH_RemoveHook(draw); MH_RemoveHook(clear); Found = false; Msg::Log("ToMe_DRAWRUN engine=bgi body off: hook failed"); return false;
  }
  InterlockedExchange(&Installed, 1); Msg::Log("ToMe_DRAWRUN engine=bgi body on: draw %p layer %x clear %p", draw, Sig.layer, clear);
  return true;
}
// the dialogue goes to the engine as the script wrote it: a blank answer in its place would lay out nothing
static bool Keeps() { return Installed && (Hide || EngineBody::Waits); }
// a CP932 answer with nothing to read in it (spaces of either width, line ends, the engine's own marks: \x05 opens a text that goes on on the
// page, and its blanks laid out in place of サクラノ詩's second sentences took them off the screen)
static bool Blank(const std::string &s) {
  for (size_t i = 0; i < s.size(); i++) {
    if ((unsigned char)s[i] == 0x81 && i + 1 < s.size() && s[i + 1] == 0x40) { i++; continue; }
    if ((unsigned char)s[i] > ' ') return false;
  }
  return true;
}
}

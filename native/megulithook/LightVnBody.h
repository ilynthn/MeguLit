// SPDX-License-Identifier: GPL-3.0-or-later
// Light.vn, a game nobody calibrated (draw.engineBody, control file "srcHide=<mask> body=1"; docs/engine-lightvn-embed.md): the
// characters of the dialogue are not drawn, and each one's place goes to the reader (LightVnText.h, BodyPage.h). The engine draws every
// text box again each frame, so nothing is kept back: the frame after the hide went off, or MeguLit is gone, has the line whole.
#pragma once
#ifdef _WIN64
#include <windows.h>
#include <cmath>
#include <cstring>
#include "MinHook.h"
#include "BodyPage.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
#include "EngineLearned.h"
#include "LightVnText.h"
namespace LightVnBody {
typedef unsigned char u8;
// a text box is drawn: buffer, box, first character, how many, ms since the typing began (-1: whole)
typedef void (*DrawBox)(void *, void *, int, int, int);
// one character is drawn: with the box's state (four pointers, the opacity on the stack) in newer builds, without it in older ones
typedef void (*DrawWith)(void *letter, void *state, void *glyph, const float *matrix, float alpha);
typedef void (*DrawBare)(void *letter, void *glyph, const float *matrix, float alpha);
typedef BOOL (WINAPI *Swap)(void *, void *); typedef void (WINAPI *GetInt)(unsigned, int *);
static u8 *BoxAt = nullptr, *EdgeAt = nullptr, *FillAt = nullptr; static bool With = false; static const char *Why = "";
static DrawBox Box = nullptr; static void *Edge = nullptr, *Fill = nullptr; static Swap Flip = nullptr; static GetInt Get = nullptr;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("lightvn", BodyStream::Speak); static LightVnText::Boxes Boxes; static LightVnText::Card Card; static LightVnText::Kept Options; static int View[2] = {};
static volatile LONG Hide = 0, Named = 0; static bool Installed = false;
// the box being drawn now, on the game's thread
static void *Now = nullptr; static bool Leave = false, Typing = false; static std::vector<LightVnText::Ink> Ink; static float Alpha = 0;
static std::vector<BodyPage::Glyph> Placed; static std::vector<BodyPage::Reading> Readings; static unsigned Idle = 0; static bool Odd = false, OddPage = false; static int Told = 0; static size_t Count = 0; static bool First = false;
// where the dialogue begins, from an earlier start of the game (EngineLearned.h), on a canvas of Of[0] x Of[1]; Places: this run's own, to be kept
static LightVnText::Ink Known{}; static int Of[2] = {}; static std::string Places;

static u8 *Through(u8 *p) { for (int i = 0; i < 4 && *p == 0xe9; i++) p += 5 + *(int *)(p + 1); return p; } // a build linked with jump tables
static bool Routine(u8 *p, u8 **from, u8 **to) {
  DWORD64 base; RUNTIME_FUNCTION *f = RtlLookupFunctionEntry((DWORD64)p, &base, nullptr); if (!f) return false;
  *to = (u8 *)base + f->EndAddress;
  for (;;) { u8 *u = (u8 *)base + f->UnwindData; if (!(u[0] >> 3 & UNW_FLAG_CHAININFO)) break; f = (RUNTIME_FUNCTION *)(u + 4 + 2 * ((u[2] + 1) & ~1)); }
  *from = (u8 *)base + f->BeginAddress; return true;
}
// the routine that draws one character ends with the call that puts it on the screen, then the check of its stack
static u8 *Last(u8 *p) {
  u8 *from, *to, *call[2] = {}; p = Through(p); if (!Routine(p, &from, &to) || from != p) return nullptr;
  u8 *text = (u8 *)GetModuleHandleW(nullptr); const DWORD size = ((IMAGE_NT_HEADERS *)(text + ((IMAGE_DOS_HEADER *)text)->e_lfanew))->OptionalHeader.SizeOfImage;
  for (u8 *b = from; b + 5 <= to; b++) if (*b == 0xe8) { u8 *t = b + 5 + *(int *)(b + 1); if (t < text || t >= text + size) continue; call[0] = call[1]; call[1] = t; b += 4; }
  return call[0] ? Through(call[0]) : nullptr;
}
// the routine around `at` draws a box if it has two loops over the characters, the edge and the letter: is it seen at all (al), and if so, draw it
static bool Draws(u8 *at) {
  u8 *from, *to, *draws[2] = {}; int n = 0, with = 0; if (!Routine(at, &from, &to)) return false;
  for (u8 *p = from; p + 64 < to; p++) if (p[0] == 0x0f && p[1] == 0xb6 && p[2] == 0xd8 && p[3] == 0x84 && p[4] == 0xc0)
    for (u8 *q = p + 5; q < p + 48; q++) if (q[0] == 0x48 && q[1] == 0x8b && q[2] == 0x0f && q[3] == 0xe8) {
      if (n == 2) return false;
      for (u8 *r = p + 5; r < q; r++) if (r[0] == 0x44 && r[1] == 0x8b && r[2] == 0xcb) { with++; break; }
      draws[n++] = q + 8 + *(int *)(q + 4); break;
    }
  if (n != 2 || with == 1) return false;
  With = with == 2; BoxAt = from; EdgeAt = Last(draws[0]); FillAt = Last(draws[1]); return true;
}
static bool Locate() {
  u8 *base = (u8 *)GetModuleHandleW(nullptr); auto nt = (IMAGE_NT_HEADERS *)(base + ((IMAGE_DOS_HEADER *)base)->e_lfanew); auto s = IMAGE_FIRST_SECTION(nt);
  static const wchar_t name[] = L"RenderTextbox. name"; const size_t named = sizeof name - sizeof(wchar_t); u8 *said = nullptr;
  for (int i = 0; i < nt->FileHeader.NumberOfSections && !said; i++) if (!(s[i].Characteristics & IMAGE_SCN_MEM_EXECUTE) && s[i].Misc.VirtualSize > named)
    for (u8 *p = base + s[i].VirtualAddress, *e = p + s[i].Misc.VirtualSize - named; p < e && (p = (u8 *)memchr(p, 'R', e - p)); p++) if (!memcmp(p, name, named)) { said = p; break; }
  if (!said) return false; // another engine
  // what else names the text only hands it on
  Why = "no text box draw"; int boxes = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++) if (s[i].Characteristics & IMAGE_SCN_MEM_EXECUTE)
    for (u8 *p = base + s[i].VirtualAddress, *e = p + s[i].Misc.VirtualSize - 7; p < e && (p = (u8 *)memchr(p, 0x48, e - p)); p++) if (p[1] == 0x8d && (p[2] & 0xc7) == 5 && p + 7 + *(int *)(p + 3) == said && Draws(p)) boxes++;
  if (boxes != 1 || !EdgeAt || !FillAt || EdgeAt == FillAt) return false;
  Why = "no screen"; const HMODULE gl = GetModuleHandleW(L"libGLESv2.dll"); if (!gl) return false;
  Get = (GetInt)GetProcAddress(gl, "glGetIntegerv"); if (!Get) return false;
  Why = ""; return true;
}
static bool LocateSafe() { __try { return Locate(); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static bool Read(const void *from, void *to, size_t n) { __try { memcpy(to, from, n); return true; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
// the letter's picture: its size in pixels, then its place in the font's sheet (0..1)
static bool Picture(const u8 *letter, int *w, int *h) {
  for (int at = 0x60; at <= 0xa0; at += 8) {
    const u8 *p; struct { int w, h; float u, v, du, dv; } g;
    if (!Read(letter + at, &p, sizeof p) || (uintptr_t)p < 0x10000 || !Read(p + 0x40, &g, sizeof g)) continue;
    if (g.w > 0 && g.h > 0 && g.w < 1024 && g.h < 1024 && g.u >= 0 && g.u <= 1 && g.v >= 0 && g.v <= 1 && g.du > 0 && g.du <= 1 && g.dv > 0 && g.dv <= 1) { *w = g.w; *h = g.h; return true; }
  }
  return false;
}
static void Letter(const u8 *letter, const float *m, float alpha) {
  struct { wchar_t ch; u8 pad[22]; int size; int bold; float color[4]; } l; float t[16]; int view[4] = {}, w = 0, h = 0;
  static_assert(offsetof(decltype(l), size) == 0x18 && offsetof(decltype(l), color) == 0x20, "a letter");
  if (!Read(letter, &l, sizeof l) || !Read(m, t, sizeof t) || l.ch < 0x20 || l.size <= 0 || l.size > 512) return;
  if (l.ch >= 0xd800 && l.ch < 0xf900) Odd = true; // the reader does not have it: the page stays the game's
  Get(0x0ba2, view); if (view[2] < 320 || view[3] < 240) return;
  const bool ink = Picture(letter, &w, &h); if (!ink) { w = h = l.size; if (l.ch == 0x20 || l.ch == 0x3000) return; }
  const double q = t[15] + t[3] * w / 2 + t[7] * h / 2; if (!(std::fabs(q) > 1e-6)) return;
  const double x0 = t[12] / q, y0 = t[13] / q, x1 = (t[12] + t[0] * w + t[4] * h) / q, y1 = (t[13] + t[1] * w + t[5] * h) / q;
  const double L = (x0 + 1) / 2 * view[2], R = (x1 + 1) / 2 * view[2]; double T = (1 - y0) / 2 * view[3], B = (1 - y1) / 2 * view[3];
  if (B < T) { T = view[3] - T; B = view[3] - B; } // drawn upside down into a picture that is turned over later
  if (R <= L || B <= T) return;
  unsigned rgb = EngineBody::NoColor; bool fine = true; for (int i = 0; i < 3; i++) if (!(l.color[i] >= 0 && l.color[i] <= 1.001f)) fine = false;
  if (fine) rgb = (unsigned)(l.color[0] * 255 + .5) << 16 | (unsigned)(l.color[1] * 255 + .5) << 8 | (unsigned)(l.color[2] * 255 + .5);
  if (Told < 12 && l.ch >= 0x3000) { Told++; Msg::Log("ToMe_DRAWRUN engine=lightvn letter=%x size=%d picture=%d,%d at=%d,%d,%d,%d view=%d,%d,%d,%d", l.ch, l.size, ink ? w : 0, h, (int)L, (int)T, (int)R, (int)B, view[0], view[1], view[2], view[3]); }
  Alpha = alpha;
  Ink.push_back({l.ch, L, T, R, B, (B - T) * l.size / h, rgb});
}
static std::string Placed_(const LightVnText::Ink &i, int w, int h) { char b[200]; snprintf(b, sizeof b, "v=1 at=%.1f,%.1f,%.1f,%.1f em=%.1f canvas=%d,%d", i.left, i.top, i.right, i.bottom, i.em, w, h); return b; }
static bool Recall(const std::string &t) {
  LightVnText::Ink i{}; int w = 0, h = 0; if (sscanf_s(t.c_str(), "v=1 at=%lf,%lf,%lf,%lf em=%lf canvas=%d,%d", &i.left, &i.top, &i.right, &i.bottom, &i.em, &w, &h) != 7) return false;
  if (w < 320 || h < 240 || !(i.em > 4 && i.em < h) || !(i.right > i.left && i.bottom > i.top)) return false;
  Known = i; Of[0] = w; Of[1] = h; return true;
}
// the text the reader draws: the dialogue, or a page of its own
static bool Body(const void *box) { return box && (box == Boxes.dialogue || box == Card.box); }
// the first letter of a box, before it is drawn
static void Opens(const u8 *letter, const float *matrix, float alpha) {
  First = false; const size_t n = Ink.size(); Letter(letter, matrix, alpha); if (Ink.size() == n) { First = true; return; } // a blank: the next one
  int view[4] = {}; Get(0x0ba2, view);
  if (!Boxes.dialogue && Known.em > 0 && std::abs((double)view[2] / Of[0] - (double)view[3] / Of[1]) < .02) {
    const double k = (double)view[3] / Of[1]; Boxes.rows = {Known.ch, Known.left * k, Known.top * k, Known.right * k, Known.bottom * k, Known.em * k, 0}; Boxes.sure = true;
  }
  if (Boxes.takes(Now, Ink.back(), Count, Typing, GetTickCount())) { OddPage = false; Leave = true; }
  Ink.resize(n);
}
static void Begin(void *box, size_t count, bool typing) {
  Now = box; Typing = typing; Count = count; First = !Body(box); Ink.clear(); Odd = false; Leave = false;
  if (!Hide || !host_connected) return;
  Leave = Body(box) && !OddPage;
}
static void End() {
  const DWORD now = GetTickCount(); void *box = Now; Now = nullptr; int view[4] = {}; Get(0x0ba2, view);
  Boxes.drawn(box, Ink.size(), Typing, now, Ink.empty() ? nullptr : &Ink.front(), LightVnText::Head(Ink));
  Card.drawn(box, Ink, !Typing && !Odd && box != Boxes.dialogue && !Boxes.all.count(box));
  if (!Body(box)) {
    if ((Boxes.dialogue || Boxes.rows.em > 0) && !Typing && !Odd && Alpha > .5f) { std::string text; for (const LightVnText::Ink &i : Ink) text += LightVnText::Utf8(i.ch); Options.box(Ink, text, box, Boxes.all.count(box) > 0); View[0] = view[2]; View[1] = view[3]; }
    if (Ink.empty() || Placed.empty()) return;
    const BodyPage::Reading r = LightVnText::Over(Ink, Placed); if (!r.n) return;
    for (const BodyPage::Reading &o : Readings) if (o.at == r.at) return;
    Readings.push_back(r); return;
  }
  if (Places.empty() && Boxes.sure && box == Boxes.dialogue && Typing && Ink.size() >= LightVnText::Long && LightVnText::Whole(Ink[0].ch) && !Odd) { // a bracket stands to the right of where letters begin
    const double k = Of[1] ? (double)view[3] / Of[1] : 0; const LightVnText::Boxes was{{}, nullptr, {0, Known.left * k, Known.top * k, Known.right * k, Known.bottom * k, Known.em * k, 0}};
    Places = was.begins(Ink[0]) ? "known" : Placed_(Ink[0], view[2], view[3]);
  }
  Idle = 0; OddPage = Odd; Page.setHide(Leave && !Odd);
  if (Ink.empty()) { Placed.clear(); Readings.clear(); if (Page.size()) { if (Alpha < .9f) Page.gone(); else Page.leave(); } return; }
  BodyPage::Frame f; f.width = view[2]; f.height = view[3]; f.rest = Typing ? 600 : 80; LightVnText::Place(Ink, &f.glyphs);
  if (Placed.size() > f.glyphs.size() || (!Placed.empty() && Placed[0].at.text != f.glyphs[0].at.text)) Readings.clear();
  Placed = f.glyphs; f.readings = Readings; Page.show(f, now);
}
template <class F> static void Alone(F f) { AcquireSRWLockExclusive(&Lock); __try { f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); }
static void BoxGate(void *buffer, void *box, int first, int count, int ms) {
  void *outer = Now; Alone([&] { Begin(box, count > 0 ? (size_t)count : 0, ms != -1); });
  Box(buffer, box, first, count, ms);
  Alone([] { End(); }); Now = outer;
}
// a small letter over the dialogue's rows is left out with it; the first frame knows it from the frame before
static bool Skip(const u8 *letter, const float *matrix, float alpha, bool fill) {
  bool skip = false;
  Alone([&] {
    if (!Now) return;
    if (First && Hide && host_connected) Opens(letter, matrix, alpha);
    if (fill) Letter(letter, matrix, alpha);
    skip = Leave && !Odd;
    if (!skip && Hide && host_connected && Page.hide && !Body(Now) && !Placed.empty()) {
      const size_t n = Ink.size(); if (!fill) Letter(letter, matrix, alpha);
      if (Ink.size() > (fill ? 0 : n)) { std::vector<LightVnText::Ink> one{Ink.back()}; skip = LightVnText::Over(one, Placed).n > 0; }
      if (!fill) Ink.resize(n);
    }
  });
  return skip;
}
static void EdgeWith(void *l, void *s, void *g, const float *m, float a) { if (!Skip((u8 *)l, m, a, false)) ((DrawWith)Edge)(l, s, g, m, a); }
static void FillWith(void *l, void *s, void *g, const float *m, float a) { if (!Skip((u8 *)l, m, a, true)) ((DrawWith)Fill)(l, s, g, m, a); }
static void EdgeBare(void *l, void *g, const float *m, float a) { if (!Skip((u8 *)l, m, a, false)) ((DrawBare)Edge)(l, g, m, a); }
static void FillBare(void *l, void *g, const float *m, float a) { if (!Skip((u8 *)l, m, a, true)) ((DrawBare)Fill)(l, g, m, a); }
// frames go by and the dialogue is in none of them: a menu lies over it, or the scene is over
static BOOL WINAPI Shown(void *display, void *surface) {
  Alone([] {
    Card.frame();
    if (Page.size() && ++Idle == 6) { Page.gone(); Placed.clear(); Readings.clear(); }
    const DWORD now = GetTickCount(); const auto d = Boxes.all.find(Boxes.dialogue); const size_t before = Options.said.size();
    const bool other = Options.frame(d != Boxes.all.end() && now - d->second.drawn < LightVnText::Gone && Page.size(), now, Page.size() ? (long)Page.pages : (long)Page.pages - 1, &Boxes);
    if (Options.line) { Boxes.stand(Options.line, now); OddPage = false; }
    if (!Boxes.dialogue) Options.said.clear(); // a title's menu, with the place known from an earlier start
    else if (other) {
      for (size_t i = 0; i < before; i++) Msg::Log("ToMe_ENGINE_TEXT engine=lightvn ev=gone id=k%u", (unsigned)i);
      for (size_t i = 0; i < Options.said.size(); i++) { const auto &o = Options.said[i]; Msg::Log("ToMe_ENGINE_TEXT engine=lightvn ev=kept id=k%u box=%ld,%ld,%ld,%ld canvas=%dx%d text=%s", (unsigned)i, o.x, o.y, o.w, o.h, View[0], View[1], o.text.c_str()); }
    }
  });
  return Flip(display, surface);
}
static bool Install() {
  void *swap = (void *)GetProcAddress(GetModuleHandleW(L"libEGL.dll"), "eglSwapBuffers");
  return swap && MH_CreateHook(BoxAt, (void *)BoxGate, (void **)&Box) == MH_OK && MH_CreateHook(EdgeAt, With ? (void *)EdgeWith : (void *)EdgeBare, &Edge) == MH_OK &&
    MH_CreateHook(FillAt, With ? (void *)FillWith : (void *)FillBare, &Fill) == MH_OK && MH_CreateHook(swap, (void *)Shown, (void **)&Flip) == MH_OK &&
    MH_EnableHook(EdgeAt) == MH_OK && MH_EnableHook(FillAt) == MH_OK && MH_EnableHook(swap) == MH_OK && MH_EnableHook(BoxAt) == MH_OK;
}
static std::string (*Remembered)() = [] { return EngineLearned::Find("lightvn"); }; // the self-test brings its own
static DWORD WINAPI Watch(void *) {
  // the program is loaded before its graphics library
  for (int i = 0; !LocateSafe(); i++) { if (!*Why) return 0; if (std::strcmp(Why, "no screen") || i > 300) { Msg::Log("ToMe_DRAWRUN engine=lightvn body off: %s", Why); return 0; } Sleep(100); }
  for (;; Sleep(100)) {
    // the library may have no name for the engine of this game: its profile asks for this layer
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=lightvn found");
    const bool asked = EngineBody::Control();
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=lightvn body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=lightvn body on: %s", With ? "with state" : "bare");
    }
    if (!Installed) continue;
    static int looks = 0; if (asked && !Known.em && !Boxes.dialogue && looks < 100) { looks++; const std::string t = Remembered(); if (!t.empty()) Alone([&] { Recall(t); }); }
    std::string places; Alone([&] { if (Places != "known") places = Places; }); if (!places.empty()) EngineLearned::Say("lightvn", places);
    EngineBody::Ready("lightvn", Boxes.dialogue != nullptr || Card.box != nullptr || Known.em > 0);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("lightvn");
    Alone([] { Page.tick(GetTickCount()); });
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { InterlockedExchange(&Named, 0); EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace LightVnBody { static void Arm() {} }
#endif

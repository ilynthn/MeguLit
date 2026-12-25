// SPDX-License-Identifier: GPL-3.0-or-later
// A HorkEye game nobody calibrated (draw.engineBody; docs/engine-horkeye-embed.md): the message is a string object the engine draws
// again every frame, one picture a character. It is not drawn, and each character's place goes to the reader; the hide goes off and the
// next frame has it back. HorkEyeText.h finds the object.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <d3d9.h>
#include "MinHook.h"
#include "HorkEyeText.h"
#include "BodyAway.h"
#include "BodyStream.h"
#include "EngineBodyControl.h"
namespace HorkEyeBody {
typedef void (__fastcall *Draw)(BYTE *, void *);
static HorkEyeText::Hit Hit; static Draw Original = nullptr; static bool Installed = false; static volatile LONG Hide = 0, Named = 0;
static SRWLOCK Lock = SRWLOCK_INIT; static BodyPage::Page Page("horkeye", BodyStream::Speak);
static std::vector<BodyPage::Reading> Readings; static bool Known = false; static BodyAway::Absence Gone;
enum : DWORD { Blank = 40, // ms: the script can set the line anew, and the object is drawn empty for one frame before it has the same text again
  Away = 150 }; // ms the game goes on without the message being drawn: the window was put away
template <class F> static bool Alone(F f) { AcquireSRWLockExclusive(&Lock); bool r = false; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
// the corners are pixels of what is drawn to now: the game's own picture, stretched to the window or the screen only afterwards
static bool Canvas(int *w, int *h) {
  IDirect3DDevice9 *d = *(IDirect3DDevice9 **)(uintptr_t)Hit.device; IDirect3DSurface9 *s = nullptr; D3DSURFACE_DESC p{};
  if (!d || FAILED(d->GetRenderTarget(0, &s)) || !s) return false;
  const bool ok = SUCCEEDED(s->GetDesc(&p)); s->Release(); *w = (int)p.Width; *h = (int)p.Height;
  return ok && *w >= 320 && *h >= 240;
}
// The colour the message is written in. The engine paints it into each character's picture, the letters of a sentence read before in a paler run of
// colours than the others (2026-12-25), and nothing of the string object names it. One colour for a message, from all its pictures at once: it does
// not change while the characters come.
static struct { unsigned long long key = 0; unsigned rgb = EngineBody::NoColor; int tries = 0; } Written;
static bool Picture(IDirect3DTexture9 *t, int border, unsigned *rgb, int *off) {
  D3DSURFACE_DESC d{}; D3DLOCKED_RECT r{}; if (!t || t->GetType() != D3DRTYPE_TEXTURE || FAILED(t->GetLevelDesc(0, &d)) || d.Format != D3DFMT_A8R8G8B8 || d.Width > 1024 || d.Height > 1024) return false;
  if (FAILED(t->LockRect(0, &r, nullptr, D3DLOCK_READONLY | D3DLOCK_NO_DIRTY_UPDATE))) return false;
  const bool ok = HorkEyeText::Ink((const unsigned char *)r.pBits, r.Pitch, (int)d.Width, (int)d.Height, border, rgb, off); t->UnlockRect(0); return ok;
}
static unsigned Colour(const BYTE *count) {
  using namespace HorkEyeText; const int n = *(const int *)count; const WORD *codes = *(const WORD *const *)(count + Codes);
  IDirect3DTexture9 *const *pictures = *(IDirect3DTexture9 *const *const *)(count + Pictures); if (!pictures || n <= 0 || n > 2000) return EngineBody::NoColor;
  unsigned long long key = 1469598103934665603ull; auto mix = [&](unsigned long long v) { key = (key ^ v) * 1099511628211ull; };
  mix((uintptr_t)pictures[0]); mix((uintptr_t)pictures[n - 1]); for (int i = 0; i < n; i++) mix(codes[i]);
  if (Written.key != key) { Written.key = key; Written.rgb = EngineBody::NoColor; Written.tries = 0; }
  if (Written.rgb != EngineBody::NoColor || Written.tries >= 20) return Written.rgb;
  Written.tries++; int best = 1 << 20;
  for (int i = 0; i < n && best; i++) { unsigned c; int off; if (Picture(pictures[i], *(const int *)(count + Edge) + *(const int *)(count + Shadow), &c, &off) && off < best) { best = off; Written.rgb = c | 0xff000000; } }
  return Written.rgb;
}
// the characters shown so far; false: one the reader does not have
static bool Read(const BYTE *count, bool spaced, std::vector<BodyPage::Glyph> *out) {
  using namespace HorkEyeText;
  const int n = *(const int *)(count + Shown), letter = *(const int *)(count + Letter); if (n <= 0) return true;
  if (n > 2000 || letter < 4 || letter > 512) return false;
  const WORD *codes = *(const WORD *const *)(count + Codes); const float *const *quads = *(const float *const *const *)(count + Quads);
  const unsigned written = Colour(count);
  const float in = .5f + *(const int *)(count + Edge) + *(const int *)(count + Shadow); // the picture has a border for the letter's edge and shadow
  for (int i = 0; i < n; i++) {
    const WORD c = codes[i]; const char raw[2] = {(char)(c > 0xff ? c >> 8 : c), (char)c}; const int bytes = c > 0xff ? 2 : 1; wchar_t w[2]; char u[8];
    if (!EngineBody::Readable(raw, bytes) || MultiByteToWideChar(932, 0, raw, bytes, w, 2) != 1) return false;
    const int k = WideCharToMultiByte(CP_UTF8, 0, w, 1, u, sizeof u, nullptr, nullptr);
    /* what a letter's picture is multiplied by (the corners are x, y, z, w, colour, u, v): a sentence read before is written paler this way
       (2026-12-25). White says nothing: the colour is the picture's own */
    const unsigned tint = *(const unsigned *)&quads[i][4] | 0xff000000;
    const BodyPage::Glyph g{{(long)(quads[i][0] + in + .5f), (long)(quads[i][1] + in + .5f), bytes == 2 ? letter : letter / 2, std::string(u, k)}, letter, tint == 0xffffffff || tint == 0xff000000 ? written : tint};
    if (spaced) Add(out, g); else out->push_back(g);
  }
  return true;
}
// true: not drawn
static bool Line(const BYTE *count) {
  const DWORD now = GetTickCount(); Gone.here(now); BodyPage::Frame f;
  const bool whole = Read(count, true, &f.glyphs) && Canvas(&f.width, &f.height), leave = whole && Hide && host_connected;
  Page.setHide(leave);
  if (!whole) { Readings.clear(); Page.leave(); return leave; }
  if (f.glyphs.empty()) { Readings.clear(); Page.show(f, now); return leave; }
  if (Page.size() && !Page.follows(f)) Readings.clear();
  Known = true; f.rest = *(const int *)(count + HorkEyeText::Shown) >= *(const int *)count ? 80 : 600; f.readings = Readings; Page.show(f, now);
  return leave;
}
static bool Ruby(const BYTE *count) {
  if (!Page.size()) return false;
  std::vector<BodyPage::Glyph> tiny; std::vector<BodyPage::Reading> r; if (!Read(count, false, &tiny)) return false;
  const bool all = HorkEyeText::Readings(tiny, Page.page.glyphs, &r); Readings = r; return all && Page.hide;
}
static void __fastcall Gate(BYTE *self, void *edx) {
  const unsigned at = (unsigned)(uintptr_t)self;
  if (at == Hit.line ? Alone([&] { return Line(self + Hit.count); }) : at == Hit.ruby && Alone([&] { return Ruby(self + Hit.count); })) return;
  Original(self, edx);
}
static void Turn() { Alone([] { Gone.turn(GetTickCount()); return false; }); }
static bool Install() { BodyAway::InstallPump(Turn); void *p = (void *)(uintptr_t)Hit.draw; return MH_CreateHook(p, (void *)Gate, (void **)&Original) == MH_OK && MH_EnableHook(p) == MH_OK; }
static void Tick(DWORD now) { Alone([&] { if (Page.size() && Gone.gone(now, Away)) { Page.gone(); Readings.clear(); } else Page.tick(now); return false; }); }
static bool Locate() { __try { Hit = HorkEyeText::Find(CodePattern::Loaded()); } __except (EXCEPTION_EXECUTE_HANDLER) { Hit.draw = 0; } return Hit.draw != 0; }
static DWORD WINAPI Watch(void *) {
  for (Page.blank = Blank;; Sleep(Installed ? 30 : 100)) {
    if (host_connected && !InterlockedExchange(&Named, 1)) Msg::Log("ToMe_DRAWRUN engine=horkeye found");
    static DWORD looked = 0; const DWORD now = GetTickCount(); static bool asked = false; if (now - looked >= 100) { looked = now; asked = EngineBody::Control(); }
    if (asked && !Installed) {
      if (!Install()) { Msg::Log("ToMe_DRAWRUN engine=horkeye body off: hook failed"); return 0; }
      Installed = true; BodyStream::Open(); Msg::Log("ToMe_DRAWRUN engine=horkeye body on: draw %x line %x ruby %x", Hit.draw, Hit.line, Hit.ruby);
    }
    if (!Installed) continue;
    if (Known) EngineBody::Ready("horkeye", true);
    if (InterlockedExchange(&Hide, asked) != (LONG)asked && asked) BodyStream::Undrawn("horkeye");
    Tick(now);
  }
}
static void Arm() {
  static volatile LONG once = 0;
  if (InterlockedExchange(&once, 1)) { InterlockedExchange(&Named, 0); EngineBody::Renew(); if (Installed) BodyStream::Open(); return; }
  if (!Locate()) return;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace HorkEyeBody { static void Arm() {} }
#endif

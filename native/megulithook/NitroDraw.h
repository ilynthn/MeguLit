// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw, Nitroplus system.dll (docs/engine-nitroplus-draw.md; template: RealliveDraw.h). Every glyph of every text
// window goes through one routine of system.dll (NitroDrawSig.h), called once for the shadow and once for the glyph.
// The hook sits on its first instruction; there the stack holds the caller's return address and the seven arguments.
// One record a run (the glyphs one window draws on one row, the shadow pass left out):
//   ToMe_DRAWRUN engine=nitroplus run=N site=<rva> role=<line|log|-> win=<window> n= x0= y0= x1= y1= [hid=1] acp=<code page> raw=<two bytes per glyph, hex>
// acp = GetACP() of the game. system.dll advances with _ismbblead, so the process code page decides what one pen position is:
//   936 (started without a Japanese locale): A1..DF are lead bytes, the engine takes two bytes and two half-width kana share
//       one position; both bytes of the record belong to it;
//   932: a half-width kana is one byte and one position; the second byte of the record is only a look at the next glyph.
// The reader (core/nitroplus-draw.cjs) drops that second byte by the code page reported here.
// Source hide (draw.sourceHide, control file srcHide=<mask>: 1 line): a glyph of the dialogue is drawn as the full-width
// space: the character pointer on the stack is swapped for a static 81 40 before the routine reads it, for the shadow and
// for the glyph, so the routine only measures it (its own blank path). The game's script, its layout, its pen and its
// backlog stay the original's; nothing is written into the game's memory.
// Opt-in: nothing is hooked until MeguLit's control file %TEMP%\MeguLit\draw\<pid>.txt says roles=1 (draw.roles) or
// srcHide=<mask>. system.dll is loaded by the game after it starts; it is looked for every 2 s until it is there. x86 only.
#pragma once
#include "ControlWait.h"
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include "MinHook.h"
#include "NitroDrawSig.h"
namespace NitroDraw {
static void *Orig = nullptr;
static NitroDrawSig::Result Sig;
static uintptr_t Base = 0;
static volatile LONG Armed = 0, Found = 0, Installed = 0, Observing = 0, HideMask = 0, Hidden = 0;
static volatile LONG Surface = 0, LogSurface = 0, RubyShadow = 0, RubyLetter = 0, RedrawShadow = 0, RedrawLetter = 0;
// The game frees the backlog bitmap on RETURN without repainting the current page.
static HGDIOBJ LogBitmap = nullptr; // under Lock
enum { Backlog = 1 };
static bool Blocked = false, Missing = false;
static CRITICAL_SECTION Lock;
alignas(4) static const char Space[4] = {(char)0x81, (char)0x40, 0, 0};
// ---- the run records ----
// The game's thread only copies bytes into the current run (under Lock, no call out: the APIs a record needs to be written
// are hooked by LunaHook's own text hooks, and Msg::Log talks to the host). A finished run waits in Done; the watcher
// thread takes the finished runs out under Lock and writes them after it let go of it.
struct RunRec { DWORD site, win; long x0, y0, x1, last; int n, role; bool hid; unsigned char bytes[160]; };
enum { MaxDone = 64 };
static RunRec Cur = {}, Done[MaxDone]; static int NDone = 0; static DWORD RunTick = 0; static unsigned Run = 0;
static void Finish() { if (Cur.n && NDone < MaxDone) Done[NDone++] = Cur; Cur.n = 0; }
static void Observe(DWORD site, DWORD win, int role, const unsigned char *ch, long x, long y, bool hid) {
  bool same = Cur.n && win == Cur.win && site == Cur.site && role == Cur.role && y == Cur.y0 && x >= Cur.last;
  if (!same) { Finish(); Cur.site = site; Cur.win = win; Cur.hid = hid; Cur.x0 = Cur.x1 = x; Cur.y0 = y; Cur.role = role; }
  // An indent is not hidden, the following text is. The second byte is
  // copied either way; acp= says whether the engine consumed it.
  Cur.hid |= hid;
  Cur.bytes[2 * Cur.n] = ch[0];
  Cur.bytes[2 * Cur.n + 1] = ch[0] >= 0x80 ? ch[1] : 0;
  Cur.n++; Cur.last = x; if (x > Cur.x1) Cur.x1 = x; RunTick = GetTickCount();
  if (Cur.n >= 80) Finish();
}
// the watcher thread: the finished runs (and the current one when the game drew nothing for 150 ms, or `all`), written outside Lock
static RunRec Out[MaxDone + 1];
static void Drain(bool all) {
  int n = 0;
  EnterCriticalSection(&Lock);
  BITMAP bm = {};
  const bool closed = LogBitmap && (all || !GetObjectW(LogBitmap, sizeof bm, &bm));
  if (closed) LogBitmap = nullptr;
  if (Cur.n && (closed || all || GetTickCount() - RunTick > 150)) Finish();
  memcpy(Out, Done, NDone * sizeof *Done); n = NDone; NDone = 0;
  LeaveCriticalSection(&Lock);
  for (int i = 0; i < n; i++) {
    const RunRec &r = Out[i];
    static const char hex[] = "0123456789abcdef";
    char raw[321];
    for (int j = 0; j < 2 * r.n; ++j) {
      raw[2*j] = hex[r.bytes[j] >> 4]; raw[2*j+1] = hex[r.bytes[j] & 15];
    }
    raw[4*r.n] = 0;
    Msg::Log("ToMe_DRAWRUN engine=nitroplus run=%u site=%x role=%s win=%x n=%d x0=%ld y0=%ld x1=%ld y1=%ld%s acp=%u raw=%s", ++Run, (unsigned)(r.site - (DWORD)Base),
             r.role == NitroDrawSig::S_LINE ? "line" : r.role == Backlog ? "log" : "-", (unsigned)r.win, r.n, r.x0, r.y0, r.x1, r.y0, r.hid ? " hid=1" : "", (unsigned)GetACP(), raw);
  }
  if (closed) Msg::Log("ToMe_DRAWRUN engine=nitroplus run=%u log=closed", ++Run);
}
static volatile LONG HitSite = 0;
static void ReportHit(DWORD site) { if (InterlockedIncrement(&Hidden) == 1) InterlockedExchange(&HitSite, (LONG)site); }
static void SayHit() {
  const LONG site = InterlockedExchange(&HitSite, 0);
  if (site) Msg::Log("ToMe_DRAWRUN engine=nitroplus hidden: the first dialogue glyph left undrawn, site=%x", (unsigned)((DWORD)site - (DWORD)Base));
}
// a = the stack at the routine's entry: a[0] the return address, a[1..7] the arguments
static void HandleUnsafe(DWORD *a) {
  const DWORD site = a[0];
  const int at = NitroDrawSig::SiteIndex(Sig, site);
  if (at < 0) return;
  const unsigned char *ch = (const unsigned char *)(uintptr_t)a[NitroDrawSig::ArgChar];
  if (!ch) return;
  const DWORD win = a[NitroDrawSig::ArgWindow];
  int role = Sig.siteRole[at];
  const LONG surface = Surface;
  const DWORD offset = site - (DWORD)Base;
  const bool ruby = surface && site < Sig.branch && offset && (offset == (DWORD)RubyShadow || offset == (DWORD)RubyLetter);
  // Startup notices use the same typewriter but a different text bitmap.
  // Only the measured dialogue surface owns the body and its ruby.
  // Instant redraw (LOAD or returning from settings) shares its two
  // sites with both choices and history. Only the bitmap tells them apart.
  const bool redraw = surface && offset && (offset == (DWORD)RedrawShadow || offset == (DWORD)RedrawLetter);
  const LONG logSurface = LogSurface, mask = HideMask;
  HGDIOBJ bitmap = nullptr;
  if (surface && (role == NitroDrawSig::S_LINE || ruby || (redraw && (mask & 1)))) {
    BITMAP bm = {};
    bitmap = GetCurrentObject((HDC)(uintptr_t)a[NitroDrawSig::ArgHdc], OBJ_BITMAP);
    if (!GetObjectW(bitmap, sizeof bm, &bm)) return;
    if (role == NitroDrawSig::S_LINE || ruby) {
      if (bm.bmWidth != (surface >> 16) || bm.bmHeight != (surface & 0xffff)) return;
    } else if (bm.bmWidth == (surface >> 16) && bm.bmHeight == (surface & 0xffff)) {
      role = NitroDrawSig::S_LINE;
    } else if (logSurface && bm.bmWidth == (logSurface >> 16) && bm.bmHeight == (logSurface & 0xffff)) {
      role = Backlog;
    }
  }
  const bool hide = (role == NitroDrawSig::S_LINE || role == Backlog || ruby) && (mask & 1) && NitroDrawSig::Visible(ch);
  if (!ruby && Observing && a[NitroDrawSig::ArgColour] != NitroDrawSig::ShadowColour) {
    EnterCriticalSection(&Lock);
    __try {
      if (role == Backlog) LogBitmap = bitmap;
      Observe(site, win, role, ch, (long)a[NitroDrawSig::ArgX], (long)a[NitroDrawSig::ArgY], hide);
    } __finally { LeaveCriticalSection(&Lock); }
  }
  if (hide) { a[NitroDrawSig::ArgChar] = (DWORD)(uintptr_t)Space; if (role == 0) ReportHit(site); }
}
static void __cdecl OnDraw(DWORD *a) { __try { HandleUnsafe(a); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static const DWORD Mxcsr = 0x1f80;
static __declspec(naked) void Gate() {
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
    lea eax,[ebx+36]
    push eax
    call OnDraw
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [Orig]
  }
}
// system.dll once it is loaded: false while it is not there (looked for again), and when its routine is not this one
static bool FindModule() {
  HMODULE m = GetModuleHandleA("system.dll");
  if (!m) return false;
  uintptr_t base = (uintptr_t)m;
  auto dos = (IMAGE_DOS_HEADER *)base; auto nt = (IMAGE_NT_HEADERS *)(base + dos->e_lfanew); auto sec = IMAGE_FIRST_SECTION(nt);
  NitroDrawSig::Seg segs[8]; int ns = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections && ns < 8; i++, sec++) {
    if (!(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
    segs[ns].va = (std::uint32_t)(base + sec->VirtualAddress); segs[ns].b = (const unsigned char *)(base + sec->VirtualAddress); segs[ns].n = sec->Misc.VirtualSize; ns++;
  }
  Base = base;
  Sig = NitroDrawSig::Find(segs, ns);
  if (!Sig.ok) { Msg::Log("ToMe_DRAWRUN engine=nitroplus off: %s", Sig.why); Missing = true; return false; }
  return true;
}
static bool Install() {
  if (Installed) return true; if (Blocked) return false;
  if (MH_CreateHook((void *)(uintptr_t)Sig.glyph, (void *)Gate, &Orig) != MH_OK || MH_EnableHook((void *)(uintptr_t)Sig.glyph) != MH_OK) {
    Blocked = true; Msg::Log("ToMe_DRAWRUN engine=nitroplus off: hook failed at %x", (unsigned)(Sig.glyph - Base)); return false;
  }
  InterlockedExchange(&Installed, 1);
  char sites[NitroDrawSig::MaxSites * 11 + 1] = ""; size_t used = 0;
  for (int i = 0; i < Sig.nSites && used + 12 < sizeof sites; i++) used += (size_t)sprintf_s(sites + used, sizeof sites - used, "%s%x%s", i ? "," : "", (unsigned)(Sig.site[i] - Base), Sig.siteRole[i] == NitroDrawSig::S_LINE ? ":l" : "");
  Msg::Log("ToMe_DRAWRUN engine=nitroplus on: glyph %x typewriter %x sites=%s", (unsigned)(Sig.glyph - Base), Sig.branch ? (unsigned)(Sig.branch - Base) : 0u, sites);
  return true;
}
static bool LoadControl(NitroDrawSig::Control &c) {
  c = NitroDrawSig::Control{};
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr); if (h == INVALID_HANDLE_VALUE) return false;
  static unsigned char bytes[4096]; DWORD got = 0; BOOL ok = ReadFile(h, bytes, sizeof bytes, &got, nullptr); CloseHandle(h); if (!ok) return false;
  static char text[4096]; size_t len = 0;
  if (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) { for (DWORD i = 2; i + 1 < got; i += 2) text[len++] = bytes[i + 1] || bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
  else { DWORD i = got >= 3 && bytes[0] == 0xef && bytes[1] == 0xbb && bytes[2] == 0xbf ? 3 : 0; for (; i < got; i++) text[len++] = bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
  return NitroDrawSig::ParseControl(text, len, c);
}
static void Refresh() {
  NitroDrawSig::Control c; bool ok = LoadControl(c);
  bool roles = ok && (c.roles || c.runs); LONG hide = ok ? c.hide : 0;
  if ((roles || hide) && Install()) {
    InterlockedExchange(&Surface, c.surface);
    InterlockedExchange(&LogSurface, c.logSurface);
    InterlockedExchange(&RedrawShadow, c.redraw[0]);
    InterlockedExchange(&RedrawLetter, c.redraw[1]);
    InterlockedExchange(&RubyShadow, c.ruby[0]);
    InterlockedExchange(&RubyLetter, c.ruby[1]);
    InterlockedExchange(&Observing, roles ? 1 : 0);
    InterlockedExchange(&HideMask, hide);
  } else {
    InterlockedExchange(&HideMask, 0);
    InterlockedExchange(&Observing, 0);
  }
  if (!Observing && Installed) Drain(true);
}
static DWORD WINAPI Watch(void *) {
  DWORD last = GetTickCount() - 2000; int looks = 0; ControlWait::Poll file;
  for (;;) {
    DWORD now = GetTickCount();
    if (!Found) {
      if (now - last >= 2000) {
        last = now; bool f = false;
        __try { f = FindModule(); } __except (EXCEPTION_EXECUTE_HANDLER) { Missing = true; }
        if (Missing || (!f && ++looks >= 30)) return 0;
        if (f) InterlockedExchange(&Found, 1);
      }
    } else if (file.due(Installed ? 250 : 2000)) Refresh();
    if (Observing) Drain(false);
    SayHit();
    ControlWait::Pause(Observing ? 50 : 250);
  }
}
// enginecontrol.cpp checkengine, every game: a game without system.dll costs a GetModuleHandle every 2 s for a minute
static void Arm() {
  if (InterlockedExchange(&Armed, 1)) return;
  InitializeCriticalSection(&Lock);
  HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t);
}
}
#else
namespace NitroDraw { static void Arm() {} }
#endif

// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw, RealLive (docs/engine-reallive-embed.md; template: SiglusDraw.h). Every character of every text area is
// drawn by one routine, found by its shape (RealliveDrawSig.h; RealLive 1.3.5.4 and 1.4.8.8 both match). The hook sits
// 0x30 bytes into it (LunaHook's own "RealLive" text hook is on its first instruction and has read the character by
// then). There the caller's return address tells which text layout draws, the stack holds the character (a big-endian
// Shift-JIS number), the pen and the surface drawn into.
// The message window's and the name window's callers are told apart by what they draw into (RealliveDrawSig.h: the
// typewriter is the line, the live name window the name; the page drawn again and its name, which also draw the
// backlog page, have no structural role). On a measured build RealliveRows.h separates those pages by palette and
// surface. The control file's
// "#role <call site rva>=<role>" lines (draw.viaRoles of the version diff; line | name | choice | system) name the
// others or override.
// One record a run (the characters one caller draws into one surface on one row):
//   ToMe_DRAWRUN engine=reallive run=N site=<rva> role=<role|-> kind=<type|page|string|name|pgname|-> dst=<surface> n= x0= y0= x1= y1= [hid=1] text=
// Source hide (draw.sourceHide, control file srcHide=<mask>: 1 line, 2 name, 4 choice, 8 system): a character of a
// caller whose role is in the mask is drawn as U+3000 (0x8140): the argument on the stack is swapped before the
// routine reads it. The engine's own strings, its layout, the backlog and the text LunaHook reports stay the original's.
// The first hidden character of the dialogue is reported, again for another text stream, else at most once a second:
//   MeguLit_SRCHIDE hit engine=reallive stream=<routine>:<return address - image base>:<the hook's esp + 0Ch> n=<count>
// which is the key of the text stream LunaHook's own "RealLive" hook (Reallive.cpp, on the routine's first instruction,
// split by esp, context = the return address) gives these characters: its split is 4 below the entry's esp (live 1.3.5.4:
// upstream's dialogue stream 415b00:9a595:19fd80 while the entry's esp was 19fd84). HookBridge makes that stream hide-only (MeguLit
// draws the line, nothing is written back). The text streams themselves are upstream's, whatever the control file says.
// draw.engineBody (control file "srcHide=<mask> body=1", a game nobody calibrated): RealliveBody.h leaves the dialogue undrawn and
// says where each character goes; the window comes from RealliveBodySig.h ("ready" once it is found, nothing hidden without it).
// Opt-in: nothing is hooked until MeguLit's control file %TEMP%\MeguLit\draw\<pid>.txt says roles=1 (draw.roles) or
// srcHide=<mask> or realliveLogHide=1 with a matching layout. The control file is read every 2 s, every 250 ms once
// the hook is in. x86 only.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include <string>
#include "MinHook.h"
#include "RealliveDrawSig.h"
#include "RealliveRows.h"
#include "RealliveBody.h"
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
#include "DirectMouse.h"
namespace RealliveDraw {
static void *OrigHook = nullptr;
static RealliveDrawSig::Result Sig;
static uintptr_t ImageBase = 0;
static volatile LONG Armed = 0, Prepared = 0, Installed = 0, Observing = 0, HideMask = 0, Hidden = 0;
static DWORD HitTick = 0;
static RealliveRows::Page Page;
static volatile LONG Placing = 0;
static RealliveBodySig::Result Window; static RealliveBody::Page Body; static volatile LONG Bodying = 0; // draw.engineBody: a build nobody measured
static bool Blocked = false;
static CRITICAL_SECTION Lock;
enum { R_NONE = -1, R_LINE, R_NAME, R_CHOICE, R_SYSTEM };
static const char *const RoleName[] = {"line", "name", "choice", "system"};
// call site rva -> role, from the control file (under Lock; the hook reads a snapshot)
struct SiteRole { DWORD rva; int role; };
static SiteRole Roles[RealliveDrawSig::MaxSites]; static volatile LONG NRoles = 0;
static int RoleOfSite(DWORD siteVa) {
  DWORD rva = siteVa - (DWORD)ImageBase; LONG n = NRoles;
  for (LONG i = 0; i < n && i < RealliveDrawSig::MaxSites; i++) if (Roles[i].rva == rva) return Roles[i].role;
  int s = RealliveDrawSig::SiteRole(Sig, siteVa);
  return s == RealliveDrawSig::S_LINE ? R_LINE : s == RealliveDrawSig::S_NAME ? R_NAME : R_NONE;
}
static const char *KindName(DWORD siteVa) { static const char *const n[] = {"-", "type", "page", "string", "name", "pgname"}; return n[RealliveDrawSig::SiteKind(Sig, siteVa)]; }
// the hit report: the upstream text stream of a hidden dialogue character (at the hook esp is 0x10 below the entry)
static DWORD HitRet = 0, HitSplit = 0;
static void ReportHit(DWORD ret, DWORD split) {
  LONG n = InterlockedIncrement(&Hidden); DWORD now = GetTickCount();
  if (n != 1 && ret == HitRet && split == HitSplit && now - HitTick < 1000) return;
  HitTick = now; HitRet = ret; HitSplit = split;
  Msg::Log("MeguLit_SRCHIDE hit engine=reallive stream=%x:%x:%x n=%ld", (unsigned)Sig.draw, (unsigned)(ret - (DWORD)ImageBase), (unsigned)split, n);
}
// the current run (under Lock)
static DWORD RunSite = 0, RunDst = 0, RunTick = 0; static long X0, Y0, X1, Y1, LastX; static int RunRole = R_NONE, RunChars = 0; static bool RunHid = false;
static unsigned Run = 0; static std::string RunText;
static void ResetRun() { RunSite = RunDst = RunTick = 0; RunChars = 0; RunRole = R_NONE; RunHid = false; RunText.clear(); }
static std::string Utf8(unsigned ch) {
  char sj[3]; int n = 0; if (ch > 0xff) { sj[n++] = (char)(ch >> 8); sj[n++] = (char)ch; } else sj[n++] = (char)ch;
  wchar_t w[4]; int k = MultiByteToWideChar(932, 0, sj, n, w, 4); if (k <= 0) return "?";
  char u[16]; int m = WideCharToMultiByte(CP_UTF8, 0, w, k, u, sizeof u, nullptr, nullptr); return std::string(u, m > 0 ? m : 0);
}
static void Flush() {
  if (!RunChars) return;
  for (char &c : RunText) if (c == '\r' || c == '\n' || c == '\t') c = ' ';
  if (RunText.size() > 240) { size_t cut = 240; while (cut > 0 && ((unsigned char)RunText[cut] & 0xc0) == 0x80) cut--; RunText.resize(cut); }
  Msg::Log("ToMe_DRAWRUN engine=reallive run=%u site=%x role=%s kind=%s dst=%x n=%d x0=%ld y0=%ld x1=%ld y1=%ld%s text=%s", ++Run, (unsigned)(RunSite - (DWORD)ImageBase),
           RunRole >= 0 ? RoleName[RunRole] : "-", KindName(RunSite), (unsigned)RunDst, RunChars, X0, Y0, X1, Y1, RunHid ? " hid=1" : "", RunText.c_str());
  ResetRun();
}
static void Observe(DWORD site, int role, DWORD dst, unsigned ch, long x, long y, bool hid) {
  bool same = RunChars && site == RunSite && dst == RunDst && y == Y0 && x >= LastX;
  if (!same) { Flush(); RunSite = site; RunDst = dst; RunRole = role; RunHid = hid; X0 = X1 = x; Y0 = Y1 = y; }
  RunText += Utf8(ch); RunChars++; LastX = x; if (x > X1) X1 = x; RunTick = GetTickCount();
  if (RunChars >= 80) Flush();
}
static bool DrawRow(DWORD site, unsigned ch, unsigned char *esp, bool hide) {
  return Page.draw((DWORD)ImageBase, site, RealliveDrawSig::SiteKind(Sig, site), esp, ch, Utf8(ch), hide);
}
static DWORD BodyThread = 0; // the one that draws the text
static bool DrawBody(DWORD site, unsigned ch, unsigned char *esp) { // the gate's pushad stands right below the flags: edi first
  BodyThread = GetCurrentThreadId(); return Body.draw(RealliveDrawSig::SiteKind(Sig, site), esp, (const DWORD *)(esp - 36), ch, Utf8(ch));
}
// at the hook: esp points 0x10 below the routine's entry. 1 = the character on the stack was swapped for a blank
static void HandleUnsafe(unsigned char *esp) {
  DWORD site = RealliveDrawSig::SiteOf(Sig, *(const DWORD *)(esp + RealliveDrawSig::RetAtHook));
  if (!site) return;
  unsigned ch = *(const unsigned *)(esp + RealliveDrawSig::ChAtHook) & 0xffff;
  int role = RoleOfSite(site); LONG mask = HideMask;
  bool hide = role >= 0 && (mask >> role & 1) && ch != 0x8140 && ch != 0x20 && ch > 0x1f;
  if (Observing || Placing || Bodying) {
    EnterCriticalSection(&Lock);
    __try {
      if (Placing) {
        bool place = DrawRow(site, ch, esp, hide);
        hide = place && ch != 0x8140 && ch != 0x20 && ch > 0x1f;
      }
      else if (Bodying) {
        const bool ours = DrawBody(site, ch, esp);
        hide = ours && ch != 0x8140 && ch != 0x20 && ch > 0x1f;
      }
      if (Observing) Observe(site, role, *(const DWORD *)(esp + RealliveDrawSig::DstAtHook), ch, *(const long *)(esp + RealliveDrawSig::XAtHook), *(const long *)(esp + RealliveDrawSig::YAtHook), hide);
    } __finally { LeaveCriticalSection(&Lock); }
  }
  if (hide) {
    *(unsigned *)(esp + RealliveDrawSig::ChAtHook) = 0x8140;
    // the first hidden character of the dialogue tells the host the line is hidden (HookBridge makes the message
    // window's stream hide-only and the reader draws the line), then at most once a second
    if (role == R_LINE) ReportHit(*(const DWORD *)(esp + RealliveDrawSig::RetAtHook), (DWORD)(uintptr_t)(esp + RealliveDrawSig::RetAtHook - 4));
  }
}
static void __cdecl OnDraw(unsigned char *esp) { __try { HandleUnsafe(esp); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static const DWORD ObserverMxcsr = 0x1f80;
static __declspec(naked) void DrawGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    lea eax,[ebx+36]
    push eax
    call OnDraw
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigHook]
  }
}
// the hide went off: what was left undrawn on the page is drawn by the game's own routine, with the arguments it was called with
static void DrawOwed() {
  std::vector<RealliveBody::Call> all; EnterCriticalSection(&Lock); all.swap(Body.owed); LeaveCriticalSection(&Lock);
  typedef void(__cdecl *Drawer)(DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD, DWORD); const Drawer draw = (Drawer)(uintptr_t)Sig.draw;
  if (all.empty()) return;
  for (const auto &c : all) draw(c.a[0], c.a[1], c.a[2], c.a[3], c.a[4], c.a[5], c.a[6], c.a[7], c.a[8], c.a[9], c.a[10], c.a[11]);
  typedef void(__cdecl *Repaint)(int, int, int, int); // the surface alone is not the screen
  ((Repaint)(uintptr_t)Window.repaint)(0, 0, *(const int *)(uintptr_t)Window.width, *(const int *)(uintptr_t)Window.height);
}
// the hide came on again over a page the game drew: its characters are taken off the engine's surfaces, and the page is ours at once
static void Wipe() {
  EnterCriticalSection(&Lock); const bool any = Body.blank; __try { if (any) Body.wipe(); } __finally { LeaveCriticalSection(&Lock); }
  typedef void(__cdecl *Repaint)(int, int, int, int);
  if (any) ((Repaint)(uintptr_t)Window.repaint)(0, 0, *(const int *)(uintptr_t)Window.width, *(const int *)(uintptr_t)Window.height);
}
static void WipeSeh() { __try { Wipe(); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static void DrawOwedSeh() { __try { DrawOwed(); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static bool FindInImage(uintptr_t base) {
  auto dos = (IMAGE_DOS_HEADER *)base; auto nt = (IMAGE_NT_HEADERS *)(base + dos->e_lfanew); auto sec = IMAGE_FIRST_SECTION(nt);
  RealliveDrawSig::Seg segs[8]; int ns = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections && ns < 8; i++, sec++) {
    if (!(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
    segs[ns].va = (std::uint32_t)(base + sec->VirtualAddress); segs[ns].b = (const unsigned char *)(base + sec->VirtualAddress); segs[ns].n = sec->Misc.VirtualSize; ns++;
  }
  Sig = RealliveDrawSig::Find(segs, ns);
  if (!Sig.ok) { Msg::Log("ToMe_DRAWRUN engine=reallive off: %s", Sig.why); return false; }
  Window = RealliveBodySig::Find(segs, ns, Sig); Body.sig = &Window;
  if (!Window.ok) Msg::Log("ToMe_DRAWRUN engine=reallive body off: %s", Window.why);
  return true;
}
static bool Install() {
  if (Installed) return true; if (Blocked) return false;
  if (MH_CreateHook((void *)(uintptr_t)Sig.hook, (void *)DrawGate, &OrigHook) != MH_OK || MH_EnableHook((void *)(uintptr_t)Sig.hook) != MH_OK) {
    Blocked = true; Msg::Log("ToMe_DRAWRUN engine=reallive off: hook failed at %x", Sig.hook - (unsigned)ImageBase); return false;
  }
  InterlockedExchange(&Installed, 1);
  char sites[RealliveDrawSig::MaxSites * 11 + 1] = ""; size_t used = 0;
  static const char *const mark[] = {"", ":t", ":p", ":s", ":n", ":g"}; // type, page, string, name, pgname
  for (int i = 0; i < Sig.nSites && used + 11 < sizeof sites; i++) used += (size_t)sprintf_s(sites + used, sizeof sites - used, "%s%x%s", i ? "," : "", Sig.site[i] - (unsigned)ImageBase, mark[Sig.siteKind[i]]);
  Msg::Log("ToMe_DRAWRUN engine=reallive on: draw %x hook %x sites=%s", Sig.draw - (unsigned)ImageBase, Sig.hook - (unsigned)ImageBase, sites);
  return true;
}
// ---- control file: first line "#cfg ... roles=1 ... srcHide=<n>", then "#role <hex rva>=<role>" lines ----
struct Control { bool roles, log, table, body; RealliveRows::Layout layout; LONG hide; SiteRole map[RealliveDrawSig::MaxSites]; int n; };
static int RoleId(const char *s, size_t n) { for (int i = 0; i < 4; i++) if (strlen(RoleName[i]) == n && !memcmp(RoleName[i], s, n)) return i; return R_NONE; }
// text = the file as ASCII lines (a UTF-16LE file's units above 0x7e become '?'); false = no usable #cfg line
static bool ParseControl(const char *text, size_t length, Control &c) {
  c.roles = c.log = c.table = c.body = false; c.hide = 0; c.n = 0;
  bool seenTable = false, seenLog = false;
  size_t pos = 0; bool first = true, ok = false;
  while (pos < length) {
    size_t end = pos; while (end < length && text[end] != '\n') end++;
    if (end == length) break; // a line without its line end is not complete yet
    size_t stop = end > pos && text[end - 1] == '\r' ? end - 1 : end; const char *l = text + pos; size_t n = stop - pos; pos = end + 1;
    if (first) {
      first = false;
      if (n < 5 || memcmp(l, "#cfg", 4) || (l[4] != ' ' && l[4] != '\t')) return false;
      bool seenRoles = false, seenHide = false;
      for (size_t i = 4; i < n;) {
        while (i < n && (l[i] == ' ' || l[i] == '\t')) i++;
        size_t start = i; while (i < n && l[i] != ' ' && l[i] != '\t') i++;
        size_t size = i - start; const char *t = l + start;
        if (size >= 6 && !memcmp(t, "roles=", 6)) { if (seenRoles) return false; seenRoles = true; c.roles = size == 7 && t[6] == '1'; }
        else if (size == 6 && !memcmp(t, "body=1", 6)) c.body = true;
        else if (size >= 16 && !memcmp(t, "realliveLogHide=", 16)) {
          if (seenLog || size != 17 || (t[16] != '0' && t[16] != '1')) return false;
          seenLog = true;
          c.log = t[16] == '1';
        }
        else if (size >= 7 && !memcmp(t, "srcHide", 7)) {
          if (seenHide || size < 9 || size > 10 || t[7] != '=' || (size == 10 && t[8] == '0')) return false; seenHide = true; LONG m = 0;
          for (size_t k = 8; k < size; k++) { if (t[k] < '0' || t[k] > '9') return false; m = m * 10 + (t[k] - '0'); }
          if (m > 15) return false; c.hide = m;
        }
      }
      ok = true; continue;
    }
    if (n >= 16 && !memcmp(l, "#table reallive ", 16)) {
      if (seenTable) return false;
      seenTable = true;
      c.table = c.layout.parse(l + 16, l + n);
    }
    if (n > 6 && !memcmp(l, "#role ", 6)) {
      size_t eq = 6; while (eq < n && l[eq] != '=') eq++;
      if (eq == n || eq == 6 || eq - 6 > 8) continue;
      DWORD rva = 0; bool hex = true;
      for (size_t k = 6; k < eq; k++) { char ch = l[k]; int v = ch >= '0' && ch <= '9' ? ch - '0' : ch >= 'a' && ch <= 'f' ? ch - 'a' + 10 : -1; if (v < 0) { hex = false; break; } rva = rva << 4 | (DWORD)v; }
      int role = RoleId(l + eq + 1, n - eq - 1);
      if (hex && role >= 0 && c.n < RealliveDrawSig::MaxSites) { c.map[c.n].rva = rva; c.map[c.n].role = role; c.n++; }
    }
  }
  return ok;
}
static bool LoadControl(Control &c) {
  c.roles = c.log = c.table = c.body = false; c.hide = 0; c.n = 0; if (!host_connected) return false;
  wchar_t tmp[MAX_PATH], file[MAX_PATH + 64]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr); if (h == INVALID_HANDLE_VALUE) return false;
  static unsigned char bytes[8192]; DWORD got = 0; BOOL ok = ReadFile(h, bytes, sizeof bytes, &got, nullptr); CloseHandle(h); if (!ok) return false;
  static char text[8192]; size_t len = 0;
  if (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) { for (DWORD i = 2; i + 1 < got; i += 2) text[len++] = bytes[i + 1] || bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
  else { DWORD i = got >= 3 && bytes[0] == 0xef && bytes[1] == 0xbb && bytes[2] == 0xbf ? 3 : 0; for (; i < got; i++) text[len++] = bytes[i] > 0x7e ? '?' : (char)bytes[i]; }
  return ParseControl(text, len, c);
}
static void RefreshControl() {
  static Control c; bool ok = LoadControl(c);
  bool roles = ok && c.roles; LONG hide = ok ? c.hide : 0;
  bool rows = ok && (c.log || (hide & 3)) && c.table && c.layout.matches(Sig, (DWORD)ImageBase);
  // body: the dialogue at the places the engine's window gives. A window this build's code did not show: nothing is hidden
  bool body = ok && c.body && (hide & 1) && !rows && Window.ok;
  if (ok && c.body && !rows && !Window.ok) hide = 0;
  if ((roles || hide || rows) && Install()) {
    EnterCriticalSection(&Lock);
    for (int i = 0; i < c.n; i++) Roles[i] = c.map[i];
    InterlockedExchange(&NRoles, c.n);
    if (!roles && Observing) ResetRun();
    InterlockedExchange(&Observing, roles ? 1 : 0);
    Page.configure(rows ? &c.layout : nullptr, hide, c.log);
    InterlockedExchange(&Placing, rows ? 1 : 0);
    Body.configure(body ? hide : 0);
    InterlockedExchange(&Bodying, body || (Bodying && !hide && !rows) ? 1 : 0); // off for now: the page is still followed
    InterlockedExchange(&HideMask, hide);
    LeaveCriticalSection(&Lock);
  } else {
    InterlockedExchange(&HideMask, 0);
    if (Installed) {
      EnterCriticalSection(&Lock);
      InterlockedExchange(&Observing, 0);
      InterlockedExchange(&Placing, 0);
      Page.configure(nullptr, 0, false);
      Body.configure(0);
      ResetRun();
      LeaveCriticalSection(&Lock);
    }
  }
}
static void FlushIdle() {
  EnterCriticalSection(&Lock);
  DWORD now = GetTickCount();
  if (Observing && RunChars && now - RunTick > 150) Flush();
  if (Placing) Page.flush(now);
  if (Bodying) Body.flush(now);
  LeaveCriticalSection(&Lock);
}
static DWORD WINAPI Watch(void *stop) {
  ControlWait::Poll file;
  for (;;) {
#ifdef DIRECT_MOUSE_HOOK
    if (Installed) DirectMouse::ArmKeys(); // RealLive asks GetKeyboardState for its buttons: a press on an option MeguLit drew over
#endif
    if (file.due(Installed || Window.ok ? 250 : 2000)) { EngineBody::Ready("reallive", Window.ok); RefreshControl(); if (Body.blank) EngineBody::OnGameThread(BodyThread, WipeSeh); if (!Body.owed.empty()) EngineBody::OnGameThread(BodyThread, DrawOwedSeh); } // not taken (the game is busy): owed until it is, or until its page is gone
    if (Observing || Placing || Bodying) FlushIdle();
    DWORD delay = Placing || Bodying ? 16 : Observing ? 50 : Installed || Window.ok ? 250 : 2000; if (ControlWait::Pause(delay, (HANDLE)stop)) return 0;
  }
}
// Reallive::attach_function calls this; never fails the engine. false: the routine is not in this build (RealliveMaxBody.h looks next). The image is read here, before LunaHook's own hook goes
// on the routine's first instruction (it is inserted later, at the first GetGlyphOutlineA).
static bool Arm(uintptr_t imageBase) {
  if (InterlockedExchange(&Armed, 1)) { EngineBody::Renew(); return Prepared != 0; } // the next MeguLit in the same game
  ImageBase = imageBase;
  __try { if (!FindInImage(imageBase)) return false; } __except (EXCEPTION_EXECUTE_HANDLER) { return false; }
  InterlockedExchange(&Prepared, 1);
  InitializeCriticalSection(&Lock);
  HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t);
  return true;
}
}
#endif

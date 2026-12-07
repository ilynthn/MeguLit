// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw, GDI draw sites at run time (docs/engine-draw-native.md "其余原生引擎"; signatures in DrawSitesSig.h).
// After engine detection (enginecontrol.cpp checkengine) every signature is looked up in its module: the module's import
// table gives the API's IAT slot, the code is scanned for `call dword ptr [slot]` with the signature's bytes before it, and
// a signature that matches exactly `count` times is kept. Nothing is hooked until MeguLit's control file
// %TEMP%\MeguLit\draw\<pid>.txt says roles=1 (draw.roles of the game's diff); a watcher thread checks it every 2 s.
// Then each kept site gets a MinHook detour on its call instruction: the detour reads the API's arguments from the stack
// (they are already pushed), records the character(s) and the pen, and continues into the game's own call unchanged.
// One record a run of text drawn from one site and one caller:
//   ToMe_DRAWRUN engine=<id> site=<k> via=<rva>/<rva> run=N n=<chars> x0= y0= x1= y1= size=<font height> fargs=<4 hex> text=<UTF-8, cut at 120 bytes>
// x / y are the pen on the engine's text canvas (DC coordinates, not the screen); GetGlyphOutline sites have no pen (-1).
// via = the return addresses (module RVAs) of the function holding the site and of its caller (EBP frame: frame=1), or of the
// function alone (no frame: frame = the bytes from the API's first argument up to that function's return address); fargs = that
// function's first four arguments when the run starts (a glyph routine is often given the pen). The callers tell dialogue, name
// and choice routines apart (learned per game from the runs' texts and the hook streams).
// Source hide (2026-12-08, draw.sourceHide; docs/engine-avg32-embed.md): the control file's srcHide=<mask> (1 line, 2 name,
// 4 choice, 8 system) with "#role <via rva>[,<caller rva>]=<role>" lines (draw.viaRoles of the version diff). A TextOut /
// ExtTextOut call of a site whose caller chain has a role in the mask is given the count 0: the game's own call draws
// nothing, its string, its pen and everything it does after the call stay as they were. Such a run carries hid=1.
// x86 only (naked gate); a 64-bit build compiles it out.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include <string>
#include "MinHook.h"
#include "DrawSitesSig.h"
namespace DrawSites {
enum Api { A_TextOutA, A_TextOutW, A_ExtTextOutA, A_ExtTextOutW, A_DrawTextA, A_DrawTextW, A_GGOA, A_GGOW, A_None };
static Api ApiOf(const char *n) {
  static const char *names[] = { "TextOutA", "TextOutW", "ExtTextOutA", "ExtTextOutW", "DrawTextA", "DrawTextW", "GetGlyphOutlineA", "GetGlyphOutlineW" };
  for (int i = 0; i < 8; i++) if (!strcmp(n, names[i])) return (Api)i;
  return A_None;
}
struct Live { uintptr_t at, base; int sig; Api api; bool on; };
static const int MaxSites = 16;
static Live Sites[MaxSites]; static int NSites = 0;
extern "C" void *DrawSitesOriginal[MaxSites] = {};
static volatile LONG Armed = 0, Installed = 0, Observing = 0, HideMask = 0;
static const DWORD ObserverMxcsr = 0x1f80;
// caller chain -> role, from the control file ("#role <via1 rva>[,<via2 rva>]=<role>"); role = the bit number of srcHide
struct ViaRole { DWORD via1, via2; int role; };
static ViaRole ViaRoles[16]; static volatile LONG NViaRoles = 0;
static bool RunHid = false;
static int RoleOfVia(DWORD via1, DWORD via2) {
  LONG n = NViaRoles;
  for (LONG i = 0; i < n && i < 16; i++) if (ViaRoles[i].via1 == via1 && (!ViaRoles[i].via2 || ViaRoles[i].via2 == via2)) return ViaRoles[i].role;
  return -1;
}
static bool Looked[64]; // a signature whose module was there and was scanned (found or not)
static CRITICAL_SECTION Lock;
// the current run
static int RunSite = -1; static DWORD RunVia1 = 0, RunVia2 = 0, RunTick = 0; static long X0, Y0, X1, Y1, LastX, LastY, Size;
static int RunChars = 0; static unsigned Run = 0; static std::string RunText;
// the enclosing function's first four arguments at the latest call, and at the run's first character (the pen is often one of them)
static DWORD FArgs[4], RunArgs[4];
static void SetObserving(bool enabled) {
  EnterCriticalSection(&Lock);
  InterlockedExchange(&Observing, enabled ? 1 : 0);
  if (!enabled) { RunChars = 0; RunText.clear(); RunSite = -1; }
  LeaveCriticalSection(&Lock);
}

static std::string Utf8W(const wchar_t *w, int n) {
  if (n <= 0) return std::string();
  int m = WideCharToMultiByte(CP_UTF8, 0, w, n, nullptr, 0, nullptr, nullptr); if (m <= 0) return std::string();
  std::string r(m, '\0'); WideCharToMultiByte(CP_UTF8, 0, w, n, &r[0], m, nullptr, nullptr); return r;
}
static std::string Utf8A(const char *s, int n) {
  if (n <= 0) return std::string();
  int k = MultiByteToWideChar(932, 0, s, n, nullptr, 0); if (k <= 0) return std::string();
  std::wstring w(k, L'\0'); MultiByteToWideChar(932, 0, s, n, &w[0], k); return Utf8W(w.data(), k);
}
static void FlushLocked() {
  if (!InterlockedCompareExchange(&Observing, 0, 0)) { RunChars = 0; RunText.clear(); return; }
  if (!RunChars) return;
  std::string t = RunText;
  if (t.size() > 120) { size_t cut = 120; while (cut > 0 && ((unsigned char)t[cut] & 0xc0) == 0x80) cut--; t.resize(cut); }
  for (char &c : t) if (c == '\r' || c == '\n') c = ' ';
  const Live &s = Sites[RunSite];
  Msg::Log("ToMe_DRAWRUN engine=%s site=%d via=%lx/%lx run=%u n=%d x0=%ld y0=%ld x1=%ld y1=%ld size=%ld fargs=%lx,%lx,%lx,%lx%s text=%s", DrawSitesSig::Sigs[s.sig].id, RunSite,
           RunVia1 ? (unsigned long)(RunVia1 - s.base) : 0ul, RunVia2 ? (unsigned long)(RunVia2 - s.base) : 0ul, Run, RunChars, X0, Y0, X1, Y1, Size,
           (unsigned long)RunArgs[0], (unsigned long)RunArgs[1], (unsigned long)RunArgs[2], (unsigned long)RunArgs[3], RunHid ? " hid=1" : "", t.c_str());
  RunChars = 0; RunText.clear();
}
static void AddLocked(int k, DWORD via1, DWORD via2, long x, long y, long size, const std::string &text, int chars, bool hid) {
  if (text.empty()) return;
  if (!InterlockedCompareExchange(&Observing, 0, 0)) return;
  DWORD now = GetTickCount();
  bool same = RunChars && k == RunSite && via1 == RunVia1 && hid == RunHid && now - RunTick < 1000 &&
              (x < 0 ? LastX < 0 : (y == LastY && x >= LastX && x - LastX <= (Size > 0 ? Size : 32) * 4));
  if (!same) { FlushLocked(); Run++; RunSite = k; RunVia1 = via1; RunVia2 = via2; RunHid = hid; X0 = X1 = x; Y0 = Y1 = y; Size = size; memcpy(RunArgs, FArgs, sizeof RunArgs); }
  if (x < X0) X0 = x; if (y < Y0) Y0 = y; if (x > X1) X1 = x; if (y > Y1) Y1 = y; if (size > Size) Size = size;
  RunText += text; RunChars += chars; LastX = x; LastY = y; RunTick = now;
  if (RunText.size() > 2000) FlushLocked();
}
// a stack word, 0 when it cannot be read (a caller without a frame pointer leaves anything in EBP)
static DWORD Peek(DWORD p) { __try { return p ? *(const DWORD *)p : 0; } __except (EXCEPTION_EXECUTE_HANDLER) { return 0; } }
static long FontHeight(HDC dc) { TEXTMETRICW tm; return dc && GetTextMetricsW(dc, &tm) ? tm.tmHeight : 0; }
static int CountChars(const std::string &u) { int n = 0; for (unsigned char c : u) if ((c & 0xc0) != 0x80) n++; return n; }
// the detour body: k = site, a = the API's arguments on the game's stack, ebp = the game's EBP at the call
static void OnCall(int k, DWORD *a, DWORD ebp) {
  {
    const bool observing = InterlockedCompareExchange(&Observing, 0, 0) != 0; const LONG mask = HideMask;
    if (!observing && !mask) return;
    if (k < 0 || k >= NSites) return;
    const Live &s = Sites[k]; DWORD via1 = 0, via2 = 0;
    int fr = DrawSitesSig::Sigs[s.sig].frame; DWORD ret = 0;
    if (fr == 1 && ebp) { ret = ebp + 4; DWORD up = Peek(ebp); if (up > ebp && up - ebp < 0x10000) via2 = Peek(up + 4); /* the caller may keep no frame: its EBP is then anything */ }
    else if (fr >= 8) ret = (DWORD)a + (DWORD)fr; /* no frame: the return address sits a fixed distance above the API's arguments */
    if (ret) { via1 = Peek(ret); for (int i = 0; i < 4; i++) FArgs[i] = Peek(ret + 4 + 4 * i); } else for (int i = 0; i < 4; i++) FArgs[i] = 0;
    HDC dc = (HDC)a[0]; long x = -1, y = -1; std::string t;
    switch (s.api) {
    case A_TextOutA: x = (long)a[1]; y = (long)a[2]; t = Utf8A((const char *)a[3], (int)a[4]); break;
    case A_TextOutW: x = (long)a[1]; y = (long)a[2]; t = Utf8W((const wchar_t *)a[3], (int)a[4]); break;
    case A_ExtTextOutA: if (a[3] & ETO_GLYPH_INDEX) return; x = (long)a[1]; y = (long)a[2]; t = Utf8A((const char *)a[5], (int)a[6]); break;
    case A_ExtTextOutW: if (a[3] & ETO_GLYPH_INDEX) return; x = (long)a[1]; y = (long)a[2]; t = Utf8W((const wchar_t *)a[5], (int)a[6]); break;
    case A_DrawTextA: { const RECT *r = (const RECT *)a[3]; int n = (int)a[2]; const char *p = (const char *)a[1]; if (n < 0) n = (int)strlen(p); if (r) { x = r->left; y = r->top; } t = Utf8A(p, n); break; }
    case A_DrawTextW: { const RECT *r = (const RECT *)a[3]; int n = (int)a[2]; const wchar_t *p = (const wchar_t *)a[1]; if (n < 0) n = (int)wcslen(p); if (r) { x = r->left; y = r->top; } t = Utf8W(p, n); break; }
    case A_GGOA: { /* every call of the signed site counts, a size query too (Softpal's one site is one: cb 0) */ UINT c = a[1]; char b[2]; int n = 0; if (c > 0xff) { b[0] = (char)(c >> 8); b[1] = (char)c; n = 2; } else { b[0] = (char)c; n = 1; } t = Utf8A(b, n); break; }
    case A_GGOW: { wchar_t w = (wchar_t)a[1]; t = Utf8W(&w, 1); break; }
    default: return;
    }
    // the source hide: this caller chain's role is in the mask -> the game's own call gets the count 0 and draws nothing
    bool hid = false;
    if (mask && (s.api == A_TextOutA || s.api == A_TextOutW || s.api == A_ExtTextOutA || s.api == A_ExtTextOutW)) {
      int role = RoleOfVia(via1 ? via1 - (DWORD)s.base : 0, via2 ? via2 - (DWORD)s.base : 0);
      DWORD &count = a[s.api == A_TextOutA || s.api == A_TextOutW ? 4 : 6];
      if (role >= 0 && (mask >> role & 1) && count) { count = 0; hid = true; }
    }
    if (observing) AddLocked(k, via1, via2, x, y, FontHeight(dc), t, CountChars(t), hid);
  }
}
// Observer faults are swallowed; the original call still receives the game's arguments, untouched unless the source hide
// set this call's count to 0.
extern "C" void __cdecl DrawSitesOnCall(int k, DWORD *a, DWORD ebp) {
  // Revocation waits for an in-flight read; SEH must also release the lock on a bad game pointer.
  EnterCriticalSection(&Lock);
  __try { __try { OnCall(k, a, ebp); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
  __finally { LeaveCriticalSection(&Lock); }
}
// common gate, reached from a per-site stub `push k; jmp Gate` placed by MinHook on the call instruction: the API's
// arguments are on the stack, nothing of the call has run yet
static __declspec(naked) void Gate() {
  __asm {
    pushfd
    pushad
    mov ebx, esp
    sub esp, 527
    and esp, 0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    push dword ptr [ebx + 8]     // EBP saved by pushad
    lea ecx, [ebx + 40]          // the API's arguments (past the 32 bytes of pushad, flags, k)
    push ecx
    push dword ptr [ebx + 36]    // k
    call DrawSitesOnCall
    add esp, 12
    fxrstor [esp]
    mov esp, ebx
    popad
    popfd
    xchg eax, [esp]              // eax = k, the slot keeps the game's eax
    mov eax, DrawSitesOriginal[eax * 4]
    xchg eax, [esp]              // eax back, the slot = where the site's own call continues
    ret
  }
}
static void *Stub(int k) {
  unsigned char *p = (unsigned char *)VirtualAlloc(nullptr, 16, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE); if (!p) return nullptr;
  p[0] = 0x68; memcpy(p + 1, &k, 4); p[5] = 0xe9; LONG rel = (LONG)((uintptr_t)&Gate - ((uintptr_t)p + 10)); memcpy(p + 6, &rel, 4);
  FlushInstructionCache(GetCurrentProcess(), p, 16); return p;
}
// the module's IAT slots of `api` (gdi32 / user32 imports by name)
static int Slots(uintptr_t base, const char *api, std::uint32_t *out, int max) {
  auto dos = (IMAGE_DOS_HEADER *)base; auto nt = (IMAGE_NT_HEADERS *)(base + dos->e_lfanew);
  auto &dir = nt->OptionalHeader.DataDirectory[IMAGE_DIRECTORY_ENTRY_IMPORT]; if (!dir.VirtualAddress) return 0;
  int n = 0;
  for (auto d = (IMAGE_IMPORT_DESCRIPTOR *)(base + dir.VirtualAddress); d->Name && n < max; d++) {
    DWORD names = d->OriginalFirstThunk ? d->OriginalFirstThunk : d->FirstThunk;
    auto th = (IMAGE_THUNK_DATA32 *)(base + names);
    for (int i = 0; th[i].u1.AddressOfData && n < max; i++) {
      if (th[i].u1.Ordinal & IMAGE_ORDINAL_FLAG32) continue;
      auto ibn = (IMAGE_IMPORT_BY_NAME *)(base + th[i].u1.AddressOfData);
      if (!strcmp((const char *)ibn->Name, api)) out[n++] = (std::uint32_t)(base + d->FirstThunk + i * 4);
    }
  }
  return n;
}
// a packed module (UPX: Air, AVG32 in avg32_cn) describes only the packer's own imports in its header; the real import table is
// rebuilt in memory at the same place. Its slots are found by value: every call dword ptr [X] (FF 15) with X inside the module
// whose dword is the API's address
static int SlotsByValue(uintptr_t base, const char *api, std::uint32_t *out, int max) {
  FARPROC f = nullptr; const char *dlls[] = { "gdi32.dll", "user32.dll" };
  for (const char *d : dlls) { HMODULE h = GetModuleHandleA(d); if (h && (f = GetProcAddress(h, api))) break; }
  if (!f) return 0;
  auto nt = (IMAGE_NT_HEADERS *)(base + ((IMAGE_DOS_HEADER *)base)->e_lfanew); uintptr_t end = base + nt->OptionalHeader.SizeOfImage;
  auto sec = IMAGE_FIRST_SECTION(nt); int n = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++, sec++) {
    if (!(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
    const unsigned char *c = (const unsigned char *)(base + sec->VirtualAddress); size_t size = sec->Misc.VirtualSize;
    for (size_t k = 0; k + 6 <= size; k++) {
      if (c[k] != 0xff || c[k + 1] != 0x15) continue;
      std::uint32_t x; memcpy(&x, c + k + 2, 4); if (x < base || x + 4 > end) continue;
      if (Peek(x) != (DWORD)(uintptr_t)f) continue;
      bool seen = false; for (int j = 0; j < n; j++) if (out[j] == x) seen = true;
      if (!seen && n < max) out[n++] = x;
    }
  }
  return n;
}
static void Look(int sig) {
  const auto &g = DrawSitesSig::Sigs[sig];
  if (sig >= 64 || Looked[sig]) return;
  HMODULE m = g.module[0] ? GetModuleHandleA(g.module) : GetModuleHandleA(nullptr); if (!m) return; /* not loaded yet: looked for again */
  Looked[sig] = true;
  uintptr_t base = (uintptr_t)m; std::uint32_t slots[8]; int ns = Slots(base, g.api, slots, 8); Api api = ApiOf(g.api);
  if (!ns) ns = SlotsByValue(base, g.api, slots, 8); /* a packed module: its header lists the packer's imports only */
  if (!ns || api == A_None) return;
  auto nt = (IMAGE_NT_HEADERS *)(base + ((IMAGE_DOS_HEADER *)base)->e_lfanew); auto sec = IMAGE_FIRST_SECTION(nt);
  size_t at[MaxSites]; uintptr_t found[MaxSites]; int total = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections; i++, sec++) {
    if (!(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
    int n = DrawSitesSig::Find((const unsigned char *)(base + sec->VirtualAddress), sec->Misc.VirtualSize, slots, ns, g.pre, at, MaxSites);
    for (int j = 0; j < n && j < MaxSites && total + j < MaxSites; j++) found[total + j] = base + sec->VirtualAddress + at[j];
    total += n;
  }
  if (total != g.count) { if (total) Msg::Log("ToMe_DRAWRUN engine=%s off: %d sites match (want %d)", g.id, total, g.count); return; }
  for (int j = 0; j < total && NSites < MaxSites; j++) Sites[NSites++] = { found[j], base, sig, api, false };
  Msg::Log("ToMe_DRAWRUN engine=%s found: %d site(s) of %s", g.id, total, g.api);
}
// every found site not hooked yet (sites of a DLL loaded later come after the first ones)
static void Install() {
  InterlockedExchange(&Installed, 1);
  for (int k = 0; k < NSites; k++) {
    if (Sites[k].on) continue; Sites[k].on = true;
    void *stub = Stub(k);
    if (!stub || MH_CreateHook((void *)Sites[k].at, stub, &DrawSitesOriginal[k]) != MH_OK || MH_EnableHook((void *)Sites[k].at) != MH_OK) {
      Msg::Log("ToMe_DRAWRUN engine=%s off: hook failed at %p", DrawSitesSig::Sigs[Sites[k].sig].id, (void *)Sites[k].at); continue; }
    Msg::Log("ToMe_DRAWRUN engine=%s on: site %d call %p (rva %lx)", DrawSitesSig::Sigs[Sites[k].sig].id, k, (void *)Sites[k].at, (unsigned long)(Sites[k].at - Sites[k].base));
  }
}
static bool Pending() { for (int i = 0; i < DrawSitesSig::SigCount && i < 64; i++) if (!Looked[i]) return true; return false; }
static void LookAll() { __try { for (int i = 0; i < DrawSitesSig::SigCount; i++) Look(i); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static bool RolesFromControl(const unsigned char *bytes, size_t length) {
  char line[256]; size_t used = 0, pos = 0; bool wide = false, complete = false;
  if (length >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) { wide = true; pos = 2; }
  else if (length >= 2 && bytes[0] == '#' && !bytes[1]) wide = true;
  else if (length >= 3 && bytes[0] == 0xef && bytes[1] == 0xbb && bytes[2] == 0xbf) pos = 3;
  while (pos < length && used < sizeof(line) - 1) {
    if (wide && (pos + 1 >= length || bytes[pos + 1])) return false;
    unsigned char c = bytes[pos]; pos += wide ? 2 : 1;
    if (c == '\r' || c == '\n') { complete = true; break; }
    if (c != '\t' && (c < 32 || c > 126)) return false;
    line[used++] = (char)c;
  }
  if (!complete || used < 5 || memcmp(line, "#cfg", 4) || (line[4] != ' ' && line[4] != '\t')) return false;
  line[used] = 0; bool found = false, enabled = false;
  for (size_t i = 4; i < used;) {
    while (i < used && (line[i] == ' ' || line[i] == '\t')) i++;
    size_t start = i; while (i < used && line[i] != ' ' && line[i] != '\t') i++;
    if (i - start >= 6 && !memcmp(line + start, "roles=", 6)) {
      if (found) return false;
      found = true; enabled = i - start == 7 && line[start + 6] == '1';
    }
  }
  return found && enabled;
}
// srcHide=<0..15> of the first line and the "#role <hex rva>[,<hex rva>]=<role>" lines; text = the file as ASCII lines.
// Anything odd (the key twice, not a number, out of range, no #cfg line) = no hide.
static const char *const HideRoleName[] = { "line", "name", "choice", "system" };
static LONG HideFromControl(const char *text, size_t length, ViaRole *map, int *count) {
  *count = 0; LONG mask = 0; bool first = true, seen = false; size_t pos = 0;
  while (pos < length) {
    size_t end = pos; while (end < length && text[end] != '\n') end++;
    if (end == length) break;
    size_t stop = end > pos && text[end - 1] == '\r' ? end - 1 : end; const char *l = text + pos; size_t n = stop - pos; pos = end + 1;
    if (first) {
      first = false;
      if (n < 5 || memcmp(l, "#cfg", 4) || (l[4] != ' ' && l[4] != '\t')) return 0;
      for (size_t i = 4; i < n;) {
        while (i < n && (l[i] == ' ' || l[i] == '\t')) i++;
        size_t start = i; while (i < n && l[i] != ' ' && l[i] != '\t') i++;
        size_t size = i - start; const char *t = l + start;
        if (size >= 7 && !memcmp(t, "srcHide", 7)) {
          if (seen || size < 9 || size > 10 || t[7] != '=' || (size == 10 && t[8] == '0')) return 0; seen = true;
          for (size_t k = 8; k < size; k++) { if (t[k] < '0' || t[k] > '9') return 0; mask = mask * 10 + (t[k] - '0'); }
          if (mask > 15) return 0;
        }
      }
      continue;
    }
    if (n > 6 && !memcmp(l, "#role ", 6) && *count < 16) {
      size_t eq = 6; while (eq < n && l[eq] != '=') eq++;
      if (eq == n) continue;
      DWORD v[2] = { 0, 0 }; int k = 0; bool hex = eq > 6;
      for (size_t i = 6; i < eq && hex; i++) {
        char ch = l[i];
        if (ch == ',') { if (++k > 1) hex = false; continue; }
        int d = ch >= '0' && ch <= '9' ? ch - '0' : ch >= 'a' && ch <= 'f' ? ch - 'a' + 10 : -1; if (d < 0) hex = false; else v[k] = v[k] << 4 | (DWORD)d;
      }
      int role = -1; for (int r = 0; r < 4; r++) if (strlen(HideRoleName[r]) == n - eq - 1 && !memcmp(HideRoleName[r], l + eq + 1, n - eq - 1)) role = r;
      if (hex && v[0] && role >= 0) { map[*count].via1 = v[0]; map[*count].via2 = v[1]; map[*count].role = role; (*count)++; }
    }
  }
  return seen ? mask : 0;
}
static LONG ControlHide = 0; static ViaRole ControlRoles[16]; static int ControlRoleCount = 0;
static bool RolesAsked() {
  ControlHide = 0; ControlRoleCount = 0;
  wchar_t tmp[MAX_PATH]; DWORD n = GetTempPathW(MAX_PATH, tmp); if (!n || n >= MAX_PATH) return false;
  wchar_t path[MAX_PATH + 64]; swprintf_s(path, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
  HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
  if (h == INVALID_HANDLE_VALUE) return false;
  static unsigned char buf[4096]; DWORD got = 0; BOOL ok = ReadFile(h, buf, sizeof(buf), &got, nullptr); CloseHandle(h);
  if (!ok) return false;
  static char text[4096]; size_t len = 0;
  if (got >= 2 && buf[0] == 0xff && buf[1] == 0xfe) { for (DWORD i = 2; i + 1 < got; i += 2) text[len++] = buf[i + 1] || buf[i] > 0x7e ? '?' : (char)buf[i]; }
  else { DWORD i = got >= 3 && buf[0] == 0xef && buf[1] == 0xbb && buf[2] == 0xbf ? 3 : 0; for (; i < got; i++) text[len++] = buf[i] > 0x7e ? '?' : (char)buf[i]; }
  ControlHide = HideFromControl(text, len, ControlRoles, &ControlRoleCount);
  return RolesFromControl(buf, got < 512 ? got : 512);
}
static void RefreshControl() {
  const bool roles = RolesAsked(); const LONG hide = ControlHide;
  if (NSites && (roles || hide)) Install();
  const bool installed = InterlockedCompareExchange(&Installed, 0, 0) != 0;
  if (installed && hide) {
    EnterCriticalSection(&Lock);
    for (int i = 0; i < ControlRoleCount; i++) ViaRoles[i] = ControlRoles[i];
    InterlockedExchange(&NViaRoles, ControlRoleCount);
    LeaveCriticalSection(&Lock);
  }
  InterlockedExchange(&HideMask, installed ? hide : 0);
  SetObserving(roles && installed);
}
static void FlushIdle() {
  EnterCriticalSection(&Lock);
  __try {
    __try { if (RunChars && GetTickCount() - RunTick > 250) FlushLocked(); }
    __except (EXCEPTION_EXECUTE_HANDLER) { RunChars = 0; RunText.clear(); }
  } __finally { LeaveCriticalSection(&Lock); }
}
static DWORD WINAPI Watch(void *) {
  DWORD checked = 0; unsigned scans = 0;
  for (;;) {
    DWORD now = GetTickCount();
    if (!scans || now - checked >= (DWORD)(InterlockedCompareExchange(&Installed, 0, 0) ? 250 : 2000)) {
      // DLL discovery expires after an hour; permission checks continue for the process lifetime.
      if (scans < 1800 && Pending()) LookAll();
      if (scans < 1800) scans++;
      RefreshControl(); checked = now;
    }
    FlushIdle();
    Sleep(300);
  }
}
// called once from checkengine (enginecontrol.cpp) whatever engine matched; never fails the engine
static void Arm() {
  if (InterlockedExchange(&Armed, 1)) return;
  InitializeCriticalSection(&Lock);
  LookAll();
  if (!NSites && !Pending()) return; /* nothing of this game, nothing to wait for */
  HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t);
}
}
#else
namespace DrawSites { static void Arm() {} }
#endif

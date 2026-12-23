// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw, Nitroplus N2System (docs/engine-n2system.md): the typewriter's text blocks, read where the engine itself
// keeps them, and left out of the picture when MeguLit asks for it. The routines are found by their shape (N2TextSig.h).
//
// The script lays a text block out once: one record per character with its glyph's place in the block's own image, a table
// of click waits and one of page breaks. The typewriter copies one glyph a step into that image; the image is one sprite of
// the scene, composed in software, turned and moved by the script (a vertical block is laid out as rows and its sprite
// turned a quarter). So the observer reports, per block, the sprite's screen quad and, per paragraph (the characters
// between two click waits), every character's cell in the block's image. core/n2system-draw.cjs puts the two together.
//   ToMe_DRAWRUN engine=n2system on: reveal=<rva> draw=<rva> clear=<rva> destroy=<rva>       (draw: the text blocks' own draw routine)
//   ToMe_DRAWRUN engine=n2system off: <why>
//   ToMe_DRAWRUN engine=n2system xf id=<block> v=<0|1> a=<0|1> img=<w>x<h> pos=<x>,<y> scr=<w>x<h> q=<x0>,<y0>,<x1>,<y1>,<x2>,<y2>,<x3>,<y3>
//       v: the block's font is a vertical one; a: the sprite's alpha is not 0; pos: the sprite's place; scr: the screen the engine composes for; q: the block's quad on it
//   ToMe_DRAWRUN engine=n2system par id=<block> line=<n> at=<k> n=<count> hid=<0|1> cells=<x>,<y>,<w>,<h>;... raw=<6 hex digits a character>
//       a paragraph in pieces of at most 12 characters, k = the piece's first character; cells in the block's image:
//       x the pen, y the row's top, w the glyph's advance, h the font's height; raw: the engine's character numbers
//   ToMe_DRAWRUN engine=n2system ruby id=<block> line=<n> at=<k> n=<base characters> raw=<...>
//   ToMe_DRAWRUN engine=n2system end id=<block> line=<n>          the paragraph is complete
//   ToMe_DRAWRUN engine=n2system clear id=<block>                 the engine wiped the block's image (a new page)
//   ToMe_DRAWRUN engine=n2system gone id=<block>                  the block was freed
// Hide (control file n2systemHide=1): a reported block is left out when the scene is composed. The engine draws a text block
// through the object's blit routine (the script's blend mode picks it); while the block's own draw routine runs, that slot
// holds a routine that draws nothing and says so, as the engine's own do for alpha 0, and gets its value back when the draw
// returns. Nothing else of the game is touched: the image still holds the game's text, click waits, page breaks, voices,
// the backlog and saves work on it, and with hide off the next composed frame shows it again.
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
namespace N2Text {
static N2TextSig::Result S;
static uintptr_t Base = 0;
static volatile LONG Armed = 0, Installed = 0, On = 0, Hide = 0;
static bool Tried = false;
static CRITICAL_SECTION Lock;
static void *OrigReveal = nullptr, *OrigBlock = nullptr, *OrigClear = nullptr, *OrigDestroy = nullptr;
enum { MaxBlocks = 8, MaxPars = 32, Piece = 12 };
// record fields (ints): the character, the glyph's offset from the pen and from the row's top, its advance, the font's height
enum { RecCode = 0, RecLeft = 1, RecTop = 2, RecAdvance = 5, RecHeight = 7 };
struct Par { int from, to; unsigned line; };
struct Block {
  uintptr_t layout, object, sprite; unsigned id; int nPars; Par pars[MaxPars];
  bool sent; int vertical, alpha, iw, ih; long px, py; short q[8];
};
static Block Blocks[MaxBlocks]; // under Lock
static volatile LONG_PTR Objects[MaxBlocks]; // the objects of the live blocks, read by the block gate without the lock
static volatile LONG Composed[MaxBlocks], Redraw[MaxBlocks];
// odd while the engine is inside the block's draw: it moves the sprite and swaps its transform for the outline copies there
static volatile LONG Drawing[MaxBlocks];
static unsigned NextId = 0, NextLine = 0;
template <class T> static T Rd(uintptr_t at) { return *(const T *)at; }
static Block *Of(uintptr_t layout) { for (Block &b : Blocks) if (b.layout == layout) return &b; return nullptr; }
static void Drop(Block &b, const char *why) {
  if (!b.layout) return;
  Msg::Log("ToMe_DRAWRUN engine=n2system %s id=%u", why, b.id);
  InterlockedExchangePointer((void **)&Objects[&b - Blocks], nullptr);
  b = {};
}
// the sprite's place and quad, reported when it is new or has changed
static void Transform(Block &b) {
  const LONG drawing = Drawing[&b - Blocks]; if (drawing & 1) return;
  const uintptr_t sp = b.sprite, xf = Rd<uintptr_t>(sp + S.xform), img = Rd<uintptr_t>(b.layout + S.image);
  if (!xf || !img) return;
  short q[8]; for (int i = 0; i < 4; i++) { q[2 * i] = Rd<short>(xf + S.cornerX + 2 * i); q[2 * i + 1] = Rd<short>(xf + S.cornerY + 2 * i); }
  const long px = Rd<long>(sp + S.spriteX), py = Rd<long>(sp + S.spriteY);
  const int alpha = Rd<unsigned char>(sp + S.alpha) ? 1 : 0, vertical = Rd<long>(b.layout + S.vertical) ? 1 : 0, iw = Rd<long>(img + S.imageW), ih = Rd<long>(img + S.imageH);
  if (Drawing[&b - Blocks] != drawing) return; // read across a draw: the next look reads it whole
  if (b.sent && !memcmp(q, b.q, sizeof q) && px == b.px && py == b.py && alpha == b.alpha && vertical == b.vertical && iw == b.iw && ih == b.ih) return;
  memcpy(b.q, q, sizeof q); b.px = px; b.py = py; b.alpha = alpha; b.vertical = vertical; b.iw = iw; b.ih = ih; b.sent = true;
  Msg::Log("ToMe_DRAWRUN engine=n2system xf id=%u v=%d a=%d img=%dx%d pos=%ld,%ld scr=%ux%u q=%d,%d,%d,%d,%d,%d,%d,%d", b.id, vertical, alpha, iw, ih, px, py, (unsigned)S.screenW, (unsigned)S.screenH, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]);
}
static void Paragraph(Block &b, const Par &p) {
  const uintptr_t L = b.layout; const int n = p.to - p.from, hid = Hide ? 1 : 0;
  for (int at = 0; at < n; at += Piece) {
    char cells[Piece * 28 + 1], raw[Piece * 6 + 1]; size_t c = 0, r = 0;
    for (int k = at; k < n && k < at + Piece; k++) {
      const uintptr_t rec = L + S.chars + (uintptr_t)(p.from + k) * S.stride, gs = Rd<uintptr_t>(rec + S.recSprite);
      const long x = Rd<long>(gs + S.spriteX) - Rd<long>(rec + 4 * RecLeft), y = Rd<long>(gs + S.spriteY) - Rd<long>(rec + 4 * RecTop);
      c += (size_t)sprintf_s(cells + c, sizeof cells - c, "%s%ld,%ld,%ld,%ld", k > at ? ";" : "", x, y, Rd<long>(rec + 4 * RecAdvance), Rd<long>(rec + 4 * RecHeight));
      r += (size_t)sprintf_s(raw + r, sizeof raw - r, "%06x", (unsigned)Rd<DWORD>(rec + 4 * RecCode) & 0xffffff);
    }
    Msg::Log("ToMe_DRAWRUN engine=n2system par id=%u line=%u at=%d n=%d hid=%d cells=%s raw=%s", b.id, p.line, at, n, hid, cells, raw);
  }
  for (int k = p.from; k < p.to; k++) {
    const long start = Rd<long>(L + S.rubyStart + 4 * (uintptr_t)k), count = Rd<long>(L + S.rubyCount + 4 * (uintptr_t)k), base = Rd<long>(L + S.rubyBase + 4 * (uintptr_t)k);
    if (start < 0 || count <= 0 || count > 40 || base <= 0 || start + count > (long)S.capacity) continue;
    char raw[40 * 6 + 1]; size_t r = 0;
    for (long i = 0; i < count; i++) r += (size_t)sprintf_s(raw + r, sizeof raw - r, "%06x", (unsigned)Rd<DWORD>(L + S.rubyChars + (uintptr_t)(start + i) * S.stride) & 0xffffff);
    Msg::Log("ToMe_DRAWRUN engine=n2system ruby id=%u line=%u at=%d n=%ld raw=%s", b.id, p.line, k - p.from, base, raw);
  }
  Msg::Log("ToMe_DRAWRUN engine=n2system end id=%u line=%u", b.id, p.line);
}
// before the typewriter copies the glyph of [layout+cur]: a character outside the paragraphs on the page starts the next one
static void RevealUnsafe(uintptr_t object) {
  if (!On || !object) return;
  const uintptr_t L = Rd<uintptr_t>(object + S.objLayout), sprite = Rd<uintptr_t>(object + S.objSprite);
  if (!L || !sprite) return;
  const long cur = Rd<long>(L + S.cur); if (cur < 0 || cur >= (long)S.capacity) return;
  Block *b = Of(L);
  if (b && (b->object != object || b->sprite != sprite)) { Drop(*b, "gone"); b = nullptr; }
  if (!b) {
    for (Block &f : Blocks) if (!f.layout) { b = &f; break; }
    if (!b) { b = &Blocks[0]; for (Block &f : Blocks) if (f.id < b->id) b = &f; Drop(*b, "gone"); }
    *b = {}; b->layout = L; b->object = object; b->sprite = sprite; b->id = ++NextId;
    InterlockedExchangePointer((void **)&Objects[b - Blocks], (void *)object);
  }
  for (int i = 0; i < b->nPars; i++) if (cur >= b->pars[i].from && cur < b->pars[i].to) return;
  int to = cur + 1;
  while (to < (int)S.capacity && to - cur < 600 && Rd<uintptr_t>(L + S.chars + (uintptr_t)to * S.stride + S.recSprite) &&
         !Rd<long>(L + S.wait + 4 * (uintptr_t)to) && !Rd<long>(L + S.pageBreak + 4 * (uintptr_t)to)) to++;
  if (b->nPars == MaxPars) { memmove(b->pars, b->pars + 1, sizeof(Par) * (MaxPars - 1)); b->nPars--; }
  Par &p = b->pars[b->nPars++]; p.from = cur; p.to = to; p.line = ++NextLine;
  Transform(*b); Paragraph(*b, p);
}
static void ClearUnsafe(uintptr_t layout) {
  Block *b = Of(layout); if (!b) return;
  b->nPars = 0;
  Msg::Log("ToMe_DRAWRUN engine=n2system clear id=%u", b->id);
}
static void DestroyUnsafe(uintptr_t slot) { if (!slot) return; const uintptr_t L = Rd<uintptr_t>(slot); if (!L) return; if (Block *b = Of(L)) Drop(*b, "gone"); }
static void __cdecl OnReveal(uintptr_t object) { EnterCriticalSection(&Lock); __try { RevealUnsafe(object); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock); }
static void __cdecl OnClear(uintptr_t layout) { EnterCriticalSection(&Lock); __try { ClearUnsafe(layout); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock); }
static void __cdecl OnDestroy(uintptr_t slot) { EnterCriticalSection(&Lock); __try { DestroyUnsafe(slot); } __except (EXCEPTION_EXECUTE_HANDLER) {} LeaveCriticalSection(&Lock); }
// 0 = not a reported block; else its slot + 1, and 0x100 = leave it out of the frame
static int __cdecl OnBlock(LONG_PTR object) {
  for (int i = 0; i < MaxBlocks; i++) if (Objects[i] == object) { InterlockedIncrement(&Drawing[i]); return (i + 1) | (Hide ? 0x100 : 0); }
  return 0;
}
static void __cdecl OnBlockDone(int token) { const int i = (token & 0xff) - 1; InterlockedIncrement(&Drawing[i]); InterlockedIncrement(&Composed[i]); }
static int __cdecl NoBlit(void *, void *, void *, void *) { return 0; }
static void *const NoBlitAt = (void *)NoBlit;
static uintptr_t BlitSlot = 0; // S.objBlit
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
// the text block's draw: eax = the object, nothing on the stack. A reported block's draw is bracketed (Drawing); hidden: the
// object's blit routine is NoBlit for this one call
static __declspec(naked) void BlockGate() {
  __asm {
    push 0
    pushfd
    pushad
    push eax
    call OnBlock
    add esp,4
    mov [esp+36],eax
    popad
    popfd
    cmp dword ptr [esp],0
    jne reported
    lea esp,[esp+4]
    jmp dword ptr [OrigBlock]
  reported:
    push esi
    push edi
    mov esi,eax
    test dword ptr [esp+8],0x100
    jz shown
    mov edi,dword ptr [BlitSlot]
    add edi,esi
    push dword ptr [edi]
    push dword ptr [NoBlitAt]
    pop dword ptr [edi]
    mov eax,esi
    call dword ptr [OrigBlock]
    pop dword ptr [edi]
    jmp done
  shown:
    mov eax,esi
    call dword ptr [OrigBlock]
  done:
    mov edi,eax
    push dword ptr [esp+8]
    call OnBlockDone
    add esp,4
    mov eax,edi
    pop edi
    pop esi
    lea esp,[esp+4]
    ret
  }
}
static bool Scan() {
  __try {
    const uintptr_t base = (uintptr_t)processStartAddress; auto dos = (IMAGE_DOS_HEADER *)base;
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) return false;
    auto nt = (IMAGE_NT_HEADERS32 *)(base + dos->e_lfanew); auto sec = IMAGE_FIRST_SECTION(nt);
    N2TextSig::Seg segs[8]; int ns = 0;
    for (int i = 0; i < nt->FileHeader.NumberOfSections && ns < 8; i++, sec++) {
      if (!(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE) || !sec->Misc.VirtualSize) continue;
      segs[ns].va = (std::uint32_t)(base + sec->VirtualAddress); segs[ns].b = (const unsigned char *)(base + sec->VirtualAddress); segs[ns].n = sec->Misc.VirtualSize; ns++;
    }
    Base = base; S = N2TextSig::Find(segs, ns);
  } __except (EXCEPTION_EXECUTE_HANDLER) { S = {}; S.why = "image unreadable"; }
  return S.ok;
}
static bool Install() {
  if (Installed) return true; if (Tried) return false; Tried = true;
  if (!Scan()) { Msg::Log("ToMe_DRAWRUN engine=n2system off: %s", S.why); return false; }
  BlitSlot = S.objBlit;
  struct { std::uint32_t at; void *gate; void **orig; } hooks[] = {{S.reveal, (void *)RevealGate, &OrigReveal}, {S.block, (void *)BlockGate, &OrigBlock}, {S.clear, (void *)ClearGate, &OrigClear}, {S.destroy, (void *)DestroyGate, &OrigDestroy}};
  for (auto &h : hooks) if (MH_CreateHook((void *)(uintptr_t)h.at, h.gate, h.orig) != MH_OK) { Msg::Log("ToMe_DRAWRUN engine=n2system off: hook failed at %x", (unsigned)(h.at - Base)); return false; }
  for (auto &h : hooks) if (MH_EnableHook((void *)(uintptr_t)h.at) != MH_OK) { Msg::Log("ToMe_DRAWRUN engine=n2system off: hook failed at %x", (unsigned)(h.at - Base)); return false; }
  InterlockedExchange(&Installed, 1);
  Msg::Log("ToMe_DRAWRUN engine=n2system on: reveal=%x draw=%x clear=%x destroy=%x", (unsigned)(S.reveal - Base), (unsigned)(S.block - Base), (unsigned)(S.clear - Base), (unsigned)(S.destroy - Base));
  return true;
}
// first line "#cfg ... n2systemText=1 [n2systemHide=1] ..."
static bool Token(const char *l, size_t n, const char *token) {
  const size_t t = strlen(token);
  for (size_t i = 4; i + t <= n; i++) if ((l[i - 1] == ' ' || l[i - 1] == '\t') && !memcmp(l + i, token, t) && (i + t == n || l[i + t] == ' ' || l[i + t] == '\t')) return true;
  return false;
}
static void ReadControl(bool &on, bool &hide) {
  on = hide = false;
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
  on = Token(text, end, "n2systemText=1"); hide = on && Token(text, end, "n2systemHide=1");
}
static void Dirty(uintptr_t sprite) { const std::uint32_t fn = S.dirty; __asm { mov ecx,sprite } __asm { call fn } }
// the control file's switches, and every block's sprite as the script moves, turns, shows and hides it
static void Refresh(bool control) {
  if (control) {
    bool on, hide; ReadControl(on, hide);
    if (on && !Install()) on = false;
    if (!Installed) return;
    EnterCriticalSection(&Lock);
    __try {
      const bool was = Hide != 0;
      if (!on && On) for (Block &b : Blocks) Drop(b, "gone");
      InterlockedExchange(&On, on); InterlockedExchange(&Hide, on && hide);
      // the switch turned: every block's paragraphs are reported again with the new state, and its place is composed again
      if (on && was != (on && hide)) for (Block &b : Blocks) if (b.layout) { for (int i = 0; i < b.nPars; i++) Paragraph(b, b.pars[i]); InterlockedExchange(&Redraw[&b - Blocks], Composed[&b - Blocks] + 1); }
    } __except (EXCEPTION_EXECUTE_HANDLER) {}
    LeaveCriticalSection(&Lock);
  }
  if (!On) return;
  EnterCriticalSection(&Lock);
  for (Block &b : Blocks) if (b.layout) {
    const int i = (int)(&b - Blocks);
    __try {
      if (Rd<uintptr_t>(b.object + S.objLayout) != b.layout || Rd<uintptr_t>(b.object + S.objSprite) != b.sprite) { Drop(b, "gone"); continue; }
      Transform(b);
      // until the engine has composed the block once more, its quad is added to the frame's dirty box
      if (Redraw[i]) { if (Composed[i] - Redraw[i] >= 0) InterlockedExchange(&Redraw[i], 0); else Dirty(b.sprite); }
    } __except (EXCEPTION_EXECUTE_HANDLER) { Drop(b, "gone"); }
  }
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

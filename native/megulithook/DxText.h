// SPDX-License-Identifier: GPL-3.0-or-later
// DxLib's string draw (DxTextSig.h) with the reader's side of it: what a call is about to draw, character by character with its place,
// and the call turned into its own "only measure" form when the character is the reader's. The library then still answers with the
// size, so the game's own layout does not change. Used by WolfBody.h and DxLibBody.h; at most one of them is in a game.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdlib>
#include <map>
#include <string>
#include <utility>
#include <vector>
#include "BodyAway.h"
#include "MinHook.h"
#include "DxTextSig.h"
#include "EngineBodyRows.h"
namespace DxText {
struct Char { std::string text; std::string raw; long x, w; int row; bool odd; }; // odd: no letter the reader has
struct Call { DWORD *regs, *args; const BYTE *xmm3; }; // regs as pushad left them: edi esi ebp esp ebx edx ecx eax
struct Piece { DWORD font; long x, y, size; unsigned rgb; int width, height; std::vector<Char> chars; long line; const Call *call; };
static DxTextSig::Hit Hit; static void *Original = nullptr;
static bool (*Take)(const Piece &) = nullptr;   // true: this call draws nothing

static const DWORD PlainMxcsr = 0x1f80;
// the routine itself, with a copy of a call's arguments
static __declspec(naked) int __cdecl Invoke(const DWORD *, int, DWORD, DWORD, const void *) {
  __asm {
    push ebp
    mov ebp, esp
    push ebx
    push esi
    push edi
    mov ecx, [ebp + 12]
    lea edx, [ecx * 4]
    sub esp, edx
    mov esi, [ebp + 8]
    mov edi, esp
    cld
    rep movsd
    mov eax, [ebp + 24]
    movups xmm3, [eax]
    mov ecx, [ebp + 16]
    mov edx, [ebp + 20]
    call dword ptr [Original]
    lea esp, [ebp - 12]
    pop edi
    pop esi
    pop ebx
    pop ebp
    ret
  }
}
static bool Measure(const Call &c, const std::string &raw, SIZE *size) {
  const DxTextSig::Abi &a = *Hit.abi; const int n = (int)a.clean / 4; DWORD args[40]; wchar_t text[512];
  if (raw.size() + 2 > sizeof text) return false;
  memcpy(args, c.args, a.clean); memcpy(text, raw.data(), raw.size()); memset((BYTE *)text + raw.size(), 0, 2);
  size->cx = size->cy = 0;
  args[a.str] = (DWORD)(uintptr_t)text; args[a.len] = (DWORD)(raw.size() / (a.wide ? 2 : 1)); args[a.size] = (DWORD)(uintptr_t)size;
  if (!a.regs) args[a.flag] = 0;
  Invoke(args, n, a.regs ? 0 : c.regs[6], c.regs[5], c.xmm3);
  return size->cx >= 0 && size->cx < 8192 && size->cy > 0 && size->cy < 1024;
}
// one character's size in one font, asked of the library once
static std::map<std::pair<DWORD, std::string>, SIZE> Sizes;
static bool SizeOf(const Call &c, DWORD font, const std::string &raw, SIZE *size) {
  const auto key = std::make_pair(font, raw); const auto at = Sizes.find(key);
  if (at != Sizes.end()) { *size = at->second; return true; }
  if (!Measure(c, raw, size)) return false;
  if (Sizes.size() > 20000) Sizes.clear();
  Sizes[key] = *size; return true;
}
static std::string Utf8(const wchar_t *w, int n) { char u[16]; const int k = WideCharToMultiByte(CP_UTF8, 0, w, n, u, sizeof u, nullptr, nullptr); return std::string(u, k > 0 ? k : 0); }
// Text that is blended (half transparent, or faded in) the library first draws on a small picture of its own, at 0,0, and then pastes that
// picture. Where the text goes only the call the game made knows: DrawStringToHandle(x, y, text, color, font, ...), further up the stack.
// The size of the screen is what the library may draw in outside such a call (Area).
static SIZE Canvas = {0, 0};
static void Area() { __try { if (const RECT *r = (const RECT *)(uintptr_t)Hit.area) if (!r->left && !r->top && r->right >= 320 && r->right <= 8192 && r->bottom >= 240 && r->bottom <= 8192) Canvas = {r->right, r->bottom}; } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static const DWORD *Blended(const Call &c) {
  const DxTextSig::Abi &a = *Hit.abi; const DWORD *v = c.args; if (!Canvas.cx || a.regs || v[a.x] || v[a.y]) return nullptr;
  const DWORD *p = v + a.clean / 4, *end = (const DWORD *)((const NT_TIB *)NtCurrentTeb())->StackBase; if (end - p > 0x100) end = p + 0x100;
  for (; p + 5 <= end; p++) if (p[2] == v[a.str] && p[3] == v[a.color] && p[4] == v[a.font] && std::labs((long)p[0]) < 8192 && std::labs((long)p[1]) < 8192) return p;
  return nullptr;
}
static bool Read(const Call &c, Piece *p) {
  const DxTextSig::Abi &a = *Hit.abi; const DWORD *v = c.args;
  const RECT *clip = (const RECT *)(uintptr_t)v[a.clip]; const BYTE *s = (const BYTE *)(uintptr_t)v[a.str];
  if (!clip || !s || clip->left || clip->top) return false;
  p->width = clip->right; p->height = clip->bottom;
  const DWORD *own = p->width < 320 ? Blended(c) : nullptr; if (own) { p->width = Canvas.cx; p->height = Canvas.cy; }
  if (p->width < 320 || p->width > 8192 || p->height < 240 || p->height > 8192) return false;
  p->font = v[a.font]; p->rgb = v[a.color] & 0xffffff;
  if (own) { p->x = (long)own[0]; p->y = (long)own[1]; }
  else if (a.whole < 0 || v[a.whole]) { p->x = a.regs ? (long)c.regs[5] : (long)v[a.x]; p->y = (long)v[a.y]; }
  else { float x, y; if (a.regs) memcpy(&x, c.xmm3, 4); else memcpy(&x, v + a.xf, 4); memcpy(&y, v + a.yf, 4); p->x = (long)x; p->y = (long)y; }
  const int unit = a.wide ? 2 : 1; const long given = (long)v[a.len]; const size_t most = given >= 0 && given < 2000 ? (size_t)given : 2000;
  // the height of the font's letters: a kana fills its cell, the cell of an outlined or spaced font can be higher
  SIZE kana; if (!SizeOf(c, p->font, a.wide ? std::string("\x42\x30", 2) : std::string("\x82\xa0", 2), &kana)) return false;
  p->line = kana.cy; p->size = kana.cx < kana.cy && kana.cx * 5 >= kana.cy * 4 ? kana.cx : kana.cy;
  long x = 0; int row = 0;
  for (size_t i = 0; i < most;) {
    wchar_t w[3] = {}; int units = 1, wn = 1;
    if (a.wide) { memcpy(w, s + i * 2, 2); if (!w[0]) break; if (w[0] >= 0xd800 && w[0] < 0xdc00 && i + 1 < most) { memcpy(w + 1, s + i * 2 + 2, 2); units = wn = 2; } }
    else {
      if (!s[i]) break;
      units = ((s[i] >= 0x81 && s[i] <= 0x9f) || (s[i] >= 0xe0 && s[i] <= 0xfc)) && i + 1 < most && s[i + 1] ? 2 : 1;
      wn = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, (const char *)s + i, units, w, 2);
    }
    const std::string raw((const char *)s + i * unit, units * unit); i += units;
    if (w[0] == L'\n') { x = 0; row++; continue; }
    if (w[0] == L'\r') continue;
    Char ch; SIZE size; if (!SizeOf(c, p->font, raw, &size)) return false;
    ch.odd = wn <= 0 || w[0] < 0x20 || (w[0] >= 0xe000 && w[0] < 0xf900); ch.text = ch.odd ? " " : Utf8(w, wn); ch.raw = raw; ch.x = x; ch.w = size.cx; ch.row = row;
    x += size.cx; p->chars.push_back(ch);
  }
  return !p->chars.empty();
}
static bool SeenIn(const Call &c) {
  const DxTextSig::Abi &a = *Hit.abi; DWORD *flag = a.regs ? &c.regs[6] : &c.args[a.flag];
  if (!*flag || !Take) return false;
  Piece p; p.call = &c; if (!Read(c, &p) || !Take(p)) return false;
  *flag = 0; return true;
}
static void __cdecl Seen(DWORD *regs, const BYTE *fx) { __try { SeenIn({regs, regs + 10, fx + 208}); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
static __declspec(naked) void Gate() {
  __asm {
    pushfd
    pushad
    mov ebx, esp
    sub esp, 527
    and esp, 0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr PlainMxcsr
    cld
    mov eax, esp
    push eax
    push ebx
    call Seen
    add esp, 8
    fxrstor [esp]
    mov esp, ebx
    popad
    popfd
    jmp dword ptr [Original]
  }
}
// a call kept to be made later after all, on the game's own thread
struct Later { DWORD args[40]; DWORD ecx, edx; BYTE xmm3[16]; std::string raw; RECT clip; };
static Later Keep(const Piece &p) {
  Later l; memcpy(l.args, p.call->args, Hit.abi->clean); l.ecx = p.call->regs[6]; l.edx = p.call->regs[5]; memcpy(l.xmm3, p.call->xmm3, 16);
  for (const Char &c : p.chars) l.raw += c.raw;
  l.clip = *(const RECT *)(uintptr_t)l.args[Hit.abi->clip]; return l;
}
static void Draw(Later &l) {
  const DxTextSig::Abi &a = *Hit.abi; wchar_t text[512] = {}; SIZE size; if (l.raw.size() + 2 > sizeof text) return;
  memcpy(text, l.raw.data(), l.raw.size());
  l.args[a.str] = (DWORD)(uintptr_t)text; l.args[a.len] = (DWORD)(l.raw.size() / (a.wide ? 2 : 1)); l.args[a.clip] = (DWORD)(uintptr_t)&l.clip;
  if (l.args[a.size]) l.args[a.size] = (DWORD)(uintptr_t)&size;
  Invoke(l.args, (int)a.clean / 4, l.ecx, l.edx, l.xmm3);
}
// where the characters of a piece stand on the canvas
static std::vector<EngineBody::Cell> Cells(const Piece &p) {
  std::vector<EngineBody::Cell> out;
  for (const Char &c : p.chars) out.push_back({p.x + c.x, p.y + c.row * p.line + (p.line - p.size) / 2, c.w, c.text});
  return out;
}
static bool Install(bool (*take)(const Piece &)) {
  void *at = (void *)(uintptr_t)Hit.at; Take = take;
  return MH_CreateHook(at, (void *)Gate, &Original) == MH_OK && MH_EnableHook(at) == MH_OK;
}

using BodyAway::Pump; using BodyAway::InstallPump; // the main loop of every DxLib game looks for window messages once a frame
static HWND Window = nullptr;
static BOOL CALLBACK Biggest(HWND w, LPARAM best) {
  RECT a, b; if (!IsWindowVisible(w) || !GetClientRect(w, &a)) return TRUE;
  HWND *to = (HWND *)best; if (!*to || (GetClientRect(*to, &b) && a.right * a.bottom > b.right * b.bottom)) *to = w;
  return TRUE;
}
// drawn on a surface of another shape than the window, the text goes to the screen some other way: its place there is not known
static bool OnScreen(int width, int height) {
  RECT r; if (!IsWindow(Window)) { Window = nullptr; EnumThreadWindows(GetCurrentThreadId(), Biggest, (LPARAM)&Window); }
  if (!Window || !GetClientRect(Window, &r) || !r.right || !r.bottom) return false;
  const double a = (double)width / height, b = (double)r.right / r.bottom; return a / b < 1.03 && b / a < 1.03;
}
static bool Foreground() { DWORD pid = 0; GetWindowThreadProcessId(GetForegroundWindow(), &pid); return pid == GetCurrentProcessId(); }
}
#endif

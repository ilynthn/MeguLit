// SPDX-License-Identifier: GPL-3.0-or-later
// PONScripter (draw.engineBody for a game of the NScripter family nobody calibrated; docs/engine-nscripter-embed.md, PonscripterBodySig.h).
// This interpreter paints with FreeType into pictures of its own: nothing goes through Windows' text calls. The message has a picture to
// itself, laid over the scene in every frame.
//   - hidden = each character goes to that picture with a clip rectangle off it, so the picture stays empty. The text buffer, the pen, the
//     waits and the log are the game's own;
//   - each character is said at its pen, in the box of its font size (how far down the row the box is comes from the drawn characters);
//   - the picture emptied with the pen at the start is a new page; emptied with the pen still there is a menu or the log taking its place;
//   - the picture drawn again from the page's text (after a menu) is hidden like the first time; from another page's text (the log) it is
//     the game's;
//   - the hide goes off, or MeguLit is gone: the game draws the page again itself, by the calls it has for this (restoreTextBuffer, textshow).
// A page with a character the reader cannot draw (an alternate glyph of the game's font) and vertical text are the game's.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdint>
#include "PonscripterBodySig.h"
#ifndef PONSCRIPTER_SELFTEST
#include "NScripterText.h"
#endif
#include "EngineBodyControl.h"
#include "EngineBodyThread.h"
#include "BodyPage.h"
#include "BodyStream.h"
namespace PonscripterBody {
struct Letter { BodyPage::Glyph glyph; int size; };
static PonscripterBodySig::Hit Hit; static bool Installed = false;
static volatile LONG Hide = 0, Again = 0;
static SRWLOCK Lock = SRWLOCK_INIT; // everything below
static BodyPage::Page Page("nscripter", BodyStream::Speak);
static std::vector<Letter> Letters;           // the page as the game has it now, at the pens
static size_t Before = 0;                     // of them, on the page when it went away
static uintptr_t Label = 0, Font = 0, Picture = 0, Buffer = 0; static DWORD Thread = 0;
static int Width = 0, Height = 0;
static const char *Script = nullptr;           // the character being typed, in the script
// Coming: the page is about to be drawn again; Left: this page was left off its picture; Stale: a page from before this bridge
static bool Typing = false, Coming = false, Mine = false, Foreign = false, Left = false, Stale = false;
static unsigned long At = 0, Rest = 600;      // when the last character came; how long until the text is whole
static bool Measuring = false; static int Pen = 0, Size = 0; static std::vector<int> Lifts; // the character being drawn; the box above or below its pen
static const int Off[4] = {30000, 30000, 1, 1}; // off every picture, as the rectangle of SDL 2 and as the shorter one of SDL 1

// one thread at a time, and never the game's end over an address that is not what it was taken for
template <class F> static bool Alone(F f) { AcquireSRWLockExclusive(&Lock); bool r = false; __try { r = f(); } __except (EXCEPTION_EXECUTE_HANDLER) {} ReleaseSRWLockExclusive(&Lock); return r; }
struct Held { Held() { AcquireSRWLockExclusive(&Lock); } ~Held() { ReleaseSRWLockExclusive(&Lock); } };
template <class T> static T Get(uintptr_t p) { return *(const T *)p; }
static uintptr_t Current() { return Get<uintptr_t>(Label + Hit.buffer + (Hit.language ? 4 * Get<uintptr_t>(Label + Hit.language) : 0)); }
static bool Shown() { return Get<int>(Label + Hit.mode) == 1 && (Get<int>(Label + Hit.shows) & 8); }
static bool Wanted() { return Hide && host_connected && !Foreign; }
static std::string Utf8(unsigned c) { const wchar_t w = (wchar_t)c; char u[4]; return std::string(u, WideCharToMultiByte(CP_UTF8, 0, &w, 1, u, sizeof u, nullptr, nullptr)); }
// the bytes of the character `c` at p, in the script's own code; 0: neither
static int Bytes(const char *p, unsigned c) {
  for (UINT page : {(UINT)CP_UTF8, 932u}) {
    const unsigned char b = (unsigned char)*p; wchar_t w[2];
    const int n = page == CP_UTF8 ? b < 0x80 ? 1 : b < 0xe0 ? 2 : 3 : IsDBCSLeadByteEx(932, b) ? 2 : 1;
    if (MultiByteToWideChar(page, MB_ERR_INVALID_CHARS, p, n, w, 2) == 1 && w[0] == c) return n;
  }
  return 0;
}
// ms after which the text that goes on at p is whole: at once before a click wait; the next line of the script may follow a line's end
static unsigned long Until(const char *p) {
  for (;;) {
    const unsigned char c = (unsigned char)*p;
    if (c == '@' || c == '\\') return 0;
    if (!c || c == '\n') return 120;
    if (c >= 0x17 && c <= 0x1e) p += 3; else if (c == 0x1f) p += 2; else if (c >= 0x10 && c < 0x17) p++; // a font's commands in the text
    else if (c == '!' && p[1] == 's') { p += 2; if (*p == 'd') p++; else while (*p >= '0' && *p <= '9') p++; }
    else return 600;
  }
}
static int Lift(int size) { if (Lifts.empty()) return 0; std::vector<int> v = Lifts; std::sort(v.begin(), v.end()); return v[v.size() / 2] * size / 1000; }
static BodyPage::Frame Framed(size_t n) {
  BodyPage::Frame f; f.width = Width; f.height = Height; f.rest = Rest;
  for (size_t i = 0; i < n; i++) {
    BodyPage::Glyph g = Letters[i].glyph; const int y = g.at.y;
    if (i + 1 < Letters.size() && Letters[i + 1].glyph.at.y == y && Letters[i + 1].glyph.at.x > g.at.x) g.at.w = Letters[i + 1].glyph.at.x - g.at.x;
    g.at.y = y + Lift(Letters[i].size); f.glyphs.push_back(g);
  }
  return f;
}
static void Say(unsigned long now) {
  if (Letters.empty()) return;
  if (Before) { BodyPage::Frame f = Framed(Before < Letters.size() ? Before : Letters.size()); f.rest = 0; Before = 0; Page.show(f, now); } // the page that was away, not a new text
  Page.show(Framed(Letters.size()), now);
}
static void Empty(bool over) {
  if (Letters.size() && (over || Page.size())) Say(GetTickCount());
  if (over) { Page.leave(); Before = 0; Page.away = false; Foreign = false; } else { if (Page.size()) Before = Page.size(); Page.gone(); }
  Letters.clear();
}
// drawChar(text, font, flush, lookback, surface, picture, clip): lookback = this is the message being typed
static void OnLetter(hook_context *s, HookParam *, TextBuffer *, uintptr_t *) {
  Alone([&] {
    Typing = (s->stack[4] & 0xff) && s->stack[5] && s->stack[6]; if (!Typing) return false;
    Label = s->ecx; Font = s->stack[2]; Picture = s->stack[6]; Script = (const char *)s->stack[1]; Thread = GetCurrentThreadId();
    Width = Get<int>(s->stack[5] + 8); Height = Get<int>(s->stack[5] + 12);
    Buffer = Current(); return Mine = true;
  });
}
static bool Wide(unsigned c) { return c >= 0x2e80 && !(c >= 0xff61 && c <= 0xffdc); }
// drawGlyph(surface, font, colour, character, x, y, shadow, picture, clip, box); no surface: the page is drawn again
static void Glyph(hook_context *s) {
  if (!Label || s->ecx != Label || s->stack[8] != Picture) return;
  const bool again = !s->stack[1]; const unsigned c = s->stack[4] & 0xffff;
  if (again ? !Mine : !Typing || s->stack[0] < Hit.letter || s->stack[0] >= Hit.letterEnd) return;
  const uintptr_t font = s->stack[2]; int size = Get<int>(font + 0x10); if (!size) size = Get<int>(font + 0xc);
  if (Get<unsigned char>(font + 0x14) || size < 8 || size > 200 || (c >= 0xd800 && c < 0xf900)) Foreign = true;
  if (!again && Letters.empty()) { Left = Wanted(); Before = 0; }
  if (Left) s->stack[9] = (uintptr_t)Off;
  if (s->stack[7] & 0xff) return; // its shadow
  At = GetTickCount(); Pen = (int)s->stack[6]; Size = size; Measuring = Lifts.size() < 9 && ((c >= 0x4e00 && c < 0xa000) || (c >= 0x3042 && c < 0x30f0));
  if (c < 0x20 || size < 8 || size > 200) return;
  float x; std::memcpy(&x, &s->stack[5], 4); const unsigned char *ink = (const unsigned char *)s->stack[3];
  Letters.push_back({{{(long)(x + .5f), Pen, Wide(c) ? size : size / 2, Utf8(c)}, size, (unsigned)(ink[0] << 16 | ink[1] << 8 | ink[2])}, size});
  if (!again) { const int n = Bytes(Script, c); Rest = n ? Until(Script + n) : 600; }
}
static void OnGlyph(hook_context *s, HookParam *, TextBuffer *, uintptr_t *) { Alone([&] { Glyph(s); return true; }); }
// blendText(surface, x, y, ..): where the character's own picture goes. A kanji stands in the middle of its box
static void OnBlend(hook_context *s, HookParam *, TextBuffer *, uintptr_t *) {
  Alone([&] {
    if (!Measuring || s->ecx != Picture) return false;
    Measuring = false; const int h = Get<int>(s->stack[1] + 12); if (h * 10 >= Size * 7) Lifts.push_back(((int)s->stack[3] - Pen) * 1000 / Size + (h - Size) * 500 / Size);
    return true;
  });
}
static void OnFill(hook_context *s, HookParam *, TextBuffer *, uintptr_t *) {
  Alone([&] {
    if (!Label || s->ecx != Picture || ((s->stack[1] | s->stack[2] | s->stack[3] | s->stack[4]) & 0xff)) return false;
    if (Coming) Coming = false; else Empty(!Get<int>(Font + 4) && !Get<int>(Font + 8));
    return true;
  });
}
static void OnRestore(hook_context *s, HookParam *, TextBuffer *, uintptr_t *) {
  Alone([&] {
    if (!Label || s->ecx != Label) return false;
    Coming = true; Typing = false; Mine = Current() == Buffer;
    if (Mine) { Letters.clear(); Left = Wanted(); Stale = false; Rest = 0; At = GetTickCount(); } else Empty(false);
    return true;
  });
}
static bool Install() {
  bool ok = true;
  auto hook = [&](unsigned at, const char *name, void (*fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *)) { HookParam h; h.address = at; h.type = USING_STRING | CODEC_UTF8 | NO_CONTEXT; h.text_fun = fun; ok = ok && NewHook(h, name); };
  // first what tells a page from a menu, last what hides
  hook(Hit.restore, "PonscripterBack", OnRestore); hook(Hit.fill, "PonscripterClear", OnFill); hook(Hit.letter, "PonscripterChar", OnLetter); hook(Hit.blend, "PonscripterInk", OnBlend); hook(Hit.glyph, "PonscripterGlyph", OnGlyph);
  return ok && BodyStream::Open();
}
// the interpreter was built with a stack of 16 byte steps
static void Call(unsigned f, uintptr_t self) {
  __asm {
    push ebx
    mov ebx, esp
    mov ecx, self
    mov eax, f
    and esp, -16
    sub esp, 12
    push 0
    call eax
    mov esp, ebx
    pop ebx
  }
}
static void Repaint() { __try { Call(Hit.restore, Label); Call(Hit.show, Label); } __except (EXCEPTION_EXECUTE_HANDLER) {} }
// -> the page on the screen is not drawn the way it is wanted now
static bool Look(unsigned long now) {
  return Alone([&] {
    Page.setHide(Wanted()); if (!Label) return false;
    if (!Shown()) { if (Page.size()) { Before = Page.size(); Page.gone(); } return false; }
    if (Mine && Letters.size() && (Typing || now - At > 30) && !(Lifts.empty() && Rest && now - At < Rest)) Say(now);
    return Left != Wanted() && Current() == Buffer && (Letters.size() || Stale) && Get<int>(Buffer + 0x10) > 0;
  });
}
// after a repaint was asked for. MeguLit gone: no hook is left to say the page is drawn, so one the game's thread took is done. One it did
// not take (a load, a transition) is asked for again at the next look, as while MeguLit is there
static void Asked(bool taken) { Held held; if (!host_connected && taken) { Left = false; Stale = false; } }
static DWORD WINAPI Watch(void *) {
  DWORD looked = 0; bool failed = false, asked = false;
  for (;; Sleep(15)) {
    if (InterlockedExchange(&Again, 0)) { Held held; Installed = failed = false; Page.leave(); Page.away = false; Letters.clear(); Before = 0; Left = false; Stale = true; }
    const DWORD now = GetTickCount();
    if (now - looked >= 100 || !host_connected) {
      looked = now; bool on = false, hide = false, placed = false; unsigned roles = 0; NScripterTextSig::Pin pin;
      asked = host_connected && NScripterText::ReadControl(&on, &pin, &hide, &roles, &placed) && on && placed && (roles & NScripterTextSig::Body);
      EngineBody::Ready("nscripter", true, true);
      if (asked && !Installed && !failed) { Installed = Install(); failed = !Installed; Msg::Log(Installed ? "ToMe_NSCRIPTER on: glyph=%x char=%x restore=%x" : "ToMe_NSCRIPTER off: hooks not installed (glyph=%x char=%x restore=%x)", Hit.glyph, Hit.letter, Hit.restore); }
      const LONG want = asked && hide && Installed;
      if (InterlockedExchange(&Hide, want) != want) { if (want) BodyStream::Undrawn("nscripter"); }
    }
    if (!Look(now)) continue;
    Asked(EngineBody::OnGameThread(Thread, Repaint));
  }
}
static bool Locate() { __try { return PonscripterBodySig::Find(CodePattern::Loaded(), &Hit); } __except (EXCEPTION_EXECUTE_HANDLER) { return false; } }
static void Arm() {
  static volatile LONG once = 0; static bool found = false;
  if (InterlockedExchange(&once, 1)) { if (found) { EngineBody::Renew(); InterlockedExchange(&Again, 1); } return; }
  if (!(found = Locate())) return;
  if (HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr)) CloseHandle(t);
}
}
#else
namespace PonscripterBody { static void Arm() {} }
#endif

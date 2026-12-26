// SPDX-License-Identifier: GPL-3.0-or-later
// Leaf (WHITE ALBUM2): the dialogue is hidden where its characters are drawn, not in the game's strings.
//
// The hook on the script's string (Leaf.cpp EmbedLeaf) used to put blanks in the string's place. Everything the game makes of that string
// then held blanks: the message on screen, the game's own backlog and, with them, the save. A save made with the hide on opened with an
// empty message in the game without MeguLit (2026-12-26). Now the string stays as it is. The game lays the message out anew for every frame
// from the text of its slot 0; the routine that puts one character of it on the screen does nothing while the line is hidden. So the text, the
// typewriter, the wait for the click, the backlog and the save are the game's own, and the original is back in the next frame once the hide
// is off or MeguLit is gone.
//   set(text, mode)     a new message: slot 0, and the text goes into the buffer the save is made from
//   append(text, mode)  the rest of a message after a click (\k)
//   glyph(sprite, ...)  one character on the screen; the sprite comes by value, the number of its text slot at +0x50
// A loaded save sets its message without the script: the line is said to the text stream from here, the way the script's string would be
// (`loaded=`: it may be one the reader had before). `window=0|1` says that the game goes on without the message (the save page, a film) and
// that it is back, so the reader leaves and comes back with it. Both are read by core/engine-body.cjs.
#pragma once
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <string>
#include "CodePattern.h"
#include "BodyAway.h"
bool MeguLitHostHides(uintptr_t address); // embed_util.cc: the host is there and hides through this hook
namespace LeafBody {
namespace Sig {
static const char *const Glyph = "0fbf442454 8b942410010000 6bc034 0fbe88{front} 2b942408010000 3bca74";
static const char *const Set = "53 55 8b6c240c 56 57 6a00 55 e8???????? 8bd0 e8???????? 48 50 e8???????? a1???????? 83c40c 6a01 8bc8 8d3495???????? 8d3c95???????? 8d1c95???????? "
  "0fb6d4 0fb605???????? 81e1ff000000 51 8b0e 52 0fb617 50 0fb603 81e1ff000000 833d????????00 51 52 50 6a01 6a28 6a20 6a0e 6a00 7406 6a0f 6a28 eb04 6a04 6a1c 6a1c 55 6a00 68c4010000 e8";
static const char *const Append = "56 57 e8???????? 48 50 e8???????? 68???????? 68{body} e8{>join} 8b742418 56 68{body} e8{>join} 56 68???????? e8{>join}";
struct Found { unsigned glyph = 0, set = 0, append = 0, slots = 0; };
inline bool Find(const CodePattern::Image &m, Found *to) {
  CodePattern::Fields f; Found r;
  if (!m.text || !CodePattern::Find(m, Glyph, &f, &r.glyph) || !CodePattern::Find(m, Set, &f, &r.set) || !CodePattern::Find(m, Append, &f, &r.append)) return false;
  r.slots = f.get("front") - 3; if (!m.has(r.slots, 0x34)) return false; // one byte of a slot is what the glyph routine reads there
  *to = r; return true;
}
}
// what became of a string of the script: hidden, or left to the game. A line that came while the hide was off is hidden once it is on again;
// one that the host was asked about and said no to stays the game's. A late answer is not a no: the reader shows the line all the same
struct State {
  struct Heard { std::string text; bool ours, fresh; } heard[16] = {}; int next = 0; // fresh: no message was made of it yet
  bool hidden = false;
  void hear(const char *text, bool ours) { heard[next] = Heard{text, ours, true}; next = (next + 1) % 16; }
  void answer(const char *text, bool ours) { for (int i = 1; i <= 16; i++) { Heard &h = heard[(next + 16 - i) % 16]; if (h.fresh && h.text == text) { h.ours = ours; return; } } }
  void late() { Heard &h = heard[(next + 15) % 16]; if (h.fresh) h.ours = true; } // the last one heard: the game's thread waited for it
  bool take(const char *text, bool *ours) { for (int i = 1; i <= 16; i++) { Heard &h = heard[(next + 16 - i) % 16]; if (h.fresh && h.text == text) { h.fresh = false; *ours = h.ours; return true; } } return false; }
};
static State Now;
static uintptr_t Hook = 0;                    // EmbedLeaf's address
static void (*Speak)(const char *) = nullptr; // says a line to EmbedLeaf's stream
static volatile LONG On = 0;                  // the three hooks are in
static bool Blank(const char *s, size_t n) {
  for (size_t i = 0; i < n && s[i]; i++) {
    if (s[i] == ' ' || s[i] == '\n' || s[i] == '\r') continue;
    if (s[i] == '\\' && i + 1 < n && (s[i + 1] == 'n' || s[i + 1] == 'k')) { i++; continue; }
    if ((unsigned char)s[i] == 0x81 && i + 1 < n && s[i + 1] == '@') { i++; continue; } // the full-width space
    return false;
  }
  return true;
}
// EmbedLeaf's hook: the script's string goes by. asked: the host hides, so it is about to be asked
static void Heard(const char *text) { if (On && text) Now.hear(text, !MeguLitHostHides(Hook)); }
// the host's answer to it -> true: nothing is to be written into the game
static bool Answered(const char *text, const char *answer, size_t size) {
  if (!On || !text) return false;
  const bool blank = Blank(answer, size); Now.answer(text, blank); return blank;
}
static void Late() { if (On) Now.late(); }
// a message is set. It did not come from the script: a loaded save has it, and the stream has to hear it
static void Begins(const char *text) {
  bool ours = false;
  if (!Now.take(text, &ours) && !Blank(text, std::strlen(text)) && Speak) { Msg::Log("ToMe_DRAWRUN engine=leaf loaded=1"); Speak(text); Now.take(text, &ours); }
  Now.hidden = ours;
}
static void Grows(const char *text) { bool ours = false; if (Now.take(text, &ours) && ours) Now.hidden = true; }
// is the message on the screen? A character of it was put there, or the game went on without one
struct Window {
  enum { Unseen = 200 };
  BodyAway::Absence gone; bool shown = false;
  bool seen(DWORD now) { gone.here(now); const bool came = !shown; shown = true; return came; }
  bool turned(DWORD now) { gone.turn(now); if (!shown || gone.without <= Unseen) return false; shown = false; return true; }
};
static Window Box;
static bool __cdecl Undrawn() {
  if (Box.seen(GetTickCount())) Msg::Log("ToMe_DRAWRUN engine=leaf window=1");
  return Now.hidden && MeguLitHostHides(Hook);
}
// the game's main loop. It stands still while another program is in front, and the message stands with it
static void Turn() {
  static DWORD last = 0, pid = 0; const DWORD now = GetTickCount(); if (now - last < 10) return; last = now;
  GetWindowThreadProcessId(GetForegroundWindow(), &pid); if (pid != GetCurrentProcessId()) { Box.gone.turned = now; return; }
  if (Box.turned(now)) Msg::Log("ToMe_DRAWRUN engine=leaf window=0");
}
#ifndef LEAF_BODY_NO_HOOK
typedef int(__cdecl *Setter)(const char *, int);
static Setter Set_ = nullptr, Append_ = nullptr; static void *Glyph_ = nullptr;
static int __cdecl OnSet(const char *text, int mode) { if (text) Begins(text); return Set_(text, mode); }
static int __cdecl OnAppend(const char *text, int mode) { if (text) Grows(text); return Append_(text, mode); }
static __declspec(naked) void OnGlyph() {
  __asm {
    cmp word ptr [esp + 54h], 0
    jne draw
    pushad
    call Undrawn
    test al, al
    popad
    jne none
  draw:
    jmp dword ptr [Glyph_]
  none:
    ret
  }
}
// WHITE ALBUM2 runs without data execution prevention and leaves two pages of its own code as plain data; MinHook takes no hook there
static void Runs(void *at) {
  MEMORY_BASIC_INFORMATION is; DWORD was;
  if (VirtualQuery(at, &is, sizeof is) && is.Protect == PAGE_READWRITE) VirtualProtect(at, 16, PAGE_EXECUTE_READWRITE, &was);
}
static bool Install(const CodePattern::Image &m) {
  static volatile LONG once = 0; if (InterlockedExchange(&once, 1)) return On != 0; // engine detection runs again for the next MeguLit
  Sig::Found f; if (!Sig::Find(m, &f)) { Msg::Log("LEAF_BODY off: no message routines of a known shape"); return false; }
  const struct { unsigned at; void *to; void **was; } hooks[] = {{f.set, (void *)&OnSet, (void **)&Set_}, {f.append, (void *)&OnAppend, (void **)&Append_}, {f.glyph, (void *)&OnGlyph, &Glyph_}};
  for (const auto &h : hooks) Runs((void *)(uintptr_t)h.at);
  for (const auto &h : hooks) if (const int why = MH_CreateHook((void *)(uintptr_t)h.at, h.to, h.was)) { Msg::Log("LEAF_BODY off: no hook at %x (%d)", h.at, why); return false; }
  for (const auto &h : hooks) if (MH_EnableHook((void *)(uintptr_t)h.at) != MH_OK) { for (const auto &u : hooks) MH_DisableHook((void *)(uintptr_t)u.at); Msg::Log("LEAF_BODY off: the hook at %x stays out", h.at); return false; }
  BodyAway::InstallPump(Turn); InterlockedExchange(&On, 1); Msg::Log("LEAF_BODY on: set=%x append=%x glyph=%x", f.set, f.append, f.glyph); return true;
}
static void Arm(uintptr_t hook, void (*speak)(const char *)) {
  Hook = hook; Speak = speak;
  __try { Install(CodePattern::Loaded()); } __except (EXCEPTION_EXECUTE_HANDLER) { Msg::Log("LEAF_BODY off: unreadable"); }
}
#endif
}

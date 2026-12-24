// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on rUGP (RugpBody.h): the places are found in the bytes of a real build, and the real detours work on a stand-in
// message box that types, empties, scrolls and paints its page again as the engine's does. Exit code = failures.
#include "stub/BodyObserver.h"
#include "../RugpBody.h"
#include "rugpbody-snippets.h"
static bool Located(size_t without, RugpBodySig::Hit *h) {
  static std::vector<unsigned char> image; image.assign(0x80000, 0x90);
  for (size_t i = 0; i < sizeof Pieces / sizeof *Pieces; i++) if (i != without) for (const char *s = Pieces[i].hex; *s; s += 2) image[Pieces[i].at - 0x10000000 + (s - Pieces[i].hex) / 2] = (unsigned char)std::strtoul(std::string(s, 2).c_str(), nullptr, 16);
  *h = RugpBodySig::Find({image.data(), 0x10000000, 0x80000, 0x10001000, 0x70000}); return !*h->why;
}
struct Picture { BYTE at[0x30]; void **table; DWORD none[5]; short w, h; } static Pic;
static BYTE Box[0x400], Other[0x400], Font[0x80]; static WORD Text[256]; static unsigned Start = 0; static std::vector<unsigned> Drawn; static int Painted = 0;
static const short Whole[4] = {0, 0, 1024, 600};
static int __fastcall Draw(void *, void *, int, int, const short *clip, short *inked, unsigned ch, const DWORD *) { memset(inked, 0, 8); if (clip[2] > 0) Drawn.push_back(ch); return ch == 0x8141 ? 12 : 24; }
static const BYTE *__fastcall Object(DWORD, void *) { return Font; }
static RugpBody::ObjectFn Import = Object;
static void __fastcall Invalidate(BYTE *, void *, BYTE *) { Painted++; }
static __declspec(naked) void __cdecl TypeOne(BYTE *, void *, unsigned, const DWORD *) { __asm {
  push ebp
  mov ebp, esp
  sub esp, 8
  push esi
  push ebx
  mov esi, [ebp + 8]
  mov ecx, [ebp + 12]
  push [ebp + 20]
  push [ebp + 16]
  lea edx, [ebp - 8]
  push edx
  push offset Whole
  mov dx, word ptr [esi + 0x15e]
  push edx
  mov dx, word ptr [esi + 0x15c]
  push edx
  mov eax, [ecx]
  call dword ptr [eax + 0x40]
  movsx ebx, word ptr [esi + 0x52]
  add word ptr [esi + 0x15c], ax
  pop ebx
  pop esi
  mov esp, ebp
  pop ebp
  ret
} }
static __declspec(naked) void __cdecl PaintOne(BYTE *, void *, unsigned, const DWORD *) { __asm {
  push ebp
  mov ebp, esp
  sub esp, 8
  push esi
  mov esi, [ebp + 8]
  mov ecx, [ebp + 12]
  push [ebp + 20]
  push [ebp + 16]
  lea edx, [ebp - 8]
  push edx
  push offset Whole
  mov dx, word ptr [esi + 0x15e]
  push edx
  mov dx, word ptr [esi + 0x15c]
  push edx
  mov eax, [ecx]
  call dword ptr [eax + 0x40]
  add word ptr [esi + 0x15c], ax
  mov eax, dword ptr [esi + 0x284]
  pop esi
  mov esp, ebp
  pop ebp
  ret
} }
static unsigned SiteOf(void *f) { BYTE *p = (BYTE *)f; if (*p == 0xe9) p += 5 + *(int *)(p + 1); while (p[0] != 0xff || p[1] != 0x50 || p[2] != 0x40) p++; return (unsigned)(uintptr_t)p; }
static DWORD &D(BYTE *box, unsigned at) { return *(DWORD *)(box + at); }
static short &S(BYTE *box, unsigned at) { return *(short *)(box + at); }
static const DWORD Style[4] = {1, 0xffe0c080, 0, 0};
static int Top = 40;
static void Home(BYTE *box) { S(box, 0x15c) = 40; S(box, 0x15e) = (short)Top; D(box, 0x284) = 0; }
static bool One(BYTE *box, unsigned code, bool typed) {
  if (code == 1) { S(box, 0x15c) = 40; S(box, 0x15e) += 30; return true; }
  if (code < 0x1f) return code == 5;
  if (code == 0x8140) S(box, 0x15c) += 24; else (typed ? TypeOne : PaintOne)(box, &Pic.table, code, Style);
  D(box, 0x284)++; return true;
}
// types up to the next wait
static void Type(BYTE *box, size_t most = 1000) { while (most-- && D(box, 0x26c) < D(box, 0x268)) { const unsigned code = Text[(D(box, 0x26c) & 0x1ff) / 2]; D(box, 0x26c) += 2; if (!One(box, code, true)) return; } }
static void Say(BYTE *box, std::vector<WORD> codes) { for (WORD c : codes) { Text[(D(box, 0x268) & 0x1ff) / 2] = c; D(box, 0x268) += 2; } }
static size_t Paint(BYTE *box) { Drawn.clear(); Home(box); for (unsigned at = Start; at < D(box, 0x26c); at += 2) One(box, Text[(at & 0x1ff) / 2], false); return Drawn.size(); }
static void Empty(BYTE *box) { Start = D(box, 0x26c); Home(box); }
static void Later(int ticks = 1) { using namespace RugpBody; for (int i = 0; i < ticks; i++) { Alone([] { Tick(); return 0; }); if (i + 1 < ticks || ticks == 1) Sleep(70); } Alone([] { Tick(); return 0; }); }
static std::string Spoken; static int Spoke = 0; static void __cdecl Keep(const char *s) { Spoken = s; Spoke++; }
static bool Listen() { void *was; return MH_CreateHook((void *)&BodyStream::Speak, (void *)Keep, &was) == MH_OK && MH_EnableHook((void *)&BodyStream::Speak) == MH_OK; }
static void Switch(bool on) { RugpBody::Hide = on; RugpBody::Repaint(); }
int main() {
  RugpBodySig::Hit h; const bool found = Located((size_t)-1, &h);
  Check(found && h.typed == 0x10017978 && h.again == 0x10017c29 && h.typedBox == 6 && h.againBox == 6 && h.index == 0x284 && h.log == 0x19c && h.hidden == 0x3c && h.next == 0x26c && h.end == 0x268 && h.stream == 0x234 && h.top == 0x52 && h.rect == 0x58 && h.invalidate == 0x38 && h.object == 0x10078c34 && h.picture == 0x30 && h.draw == 0x40, "every place is found in a real build");
  if (!found) printf("  %s\n", h.why);
  bool none = true; for (size_t i = 0; i < sizeof Pieces / sizeof *Pieces; i++) if (i != 4) { RugpBodySig::Hit g; none &= !Located(i, &g); }
  Check(none, "any part missing: nothing is hooked");
  static void *Drawing[0x20], *BoxTable[0x20]; Drawing[0x40 / 4] = (void *)Draw; BoxTable[0x38 / 4] = (void *)Invalidate; Pic.table = Drawing; Pic.w = 1024; Pic.h = 600; S(Font, 0x60) = 24;
  for (BYTE *b : {Box, Other}) { D(b, 0) = (DWORD)(uintptr_t)BoxTable; D(b, 0x238) = (DWORD)(uintptr_t)Text; D(b, 0x244) = 0x1ff; S(b, 0x52) = 30; Home(b); }
  h.typed = SiteOf((void *)TypeOne); h.again = SiteOf((void *)PaintOne); h.object = (unsigned)(uintptr_t)&Import; RugpBody::Hit = h;
  Check(MH_Initialize() == MH_OK && RugpBody::Install() && Listen(), "the detours are in");

  Say(Box, {0x82a0, 0x82a2, 0x8141, 2}); Type(Box); Check(Drawn.size() == 3 && !Logged("typing="), "not asked: the game draws its line");
  Later(); Check(Logged("shown=", "text=あい、") && Spoken == "あい、", "and the line still goes to the reader"); Logs.clear();
  Switch(true); Check(Painted == 1 && Logged("body=", "canvas=1024,600 size=24 color=ffe0c080 pen=40,40,24;64,40,24;88,40,12 text=あい、"), "hide on: the line that stands there is said and the box painted again");
  Check(Paint(Box) == 0, "without it"); Logs.clear();
  // a page of several sentences, each with its own click
  Drawn.clear(); Say(Box, {1, 0x8140, 0x82a4, 0x82a6, 4}); Type(Box); Later();
  Check(Drawn.empty() && Logged("body=", "pen=64,70,24;88,70,24 text=うえ") && Spoken == "うえ", "the next sentence on the page is a message of its own");
  Check(!Logged("cleared=") && Paint(Box) == 0, "the sentences before it stay on the reader's page"); Logs.clear();
  Say(Box, {0x82a8, 0x82a9, 3}); Type(Box, 1); Sleep(70); Later(); Check(!Logged("body="), "a slow line is not cut: its next character is there already"); Type(Box); Later();
  Check(Logged("body=", "text=おか") && Spoken == "おか", "said when its click comes");
  // the box scrolls its text for good
  Logs.clear(); const int spoke = Spoke; Top = 10; Check(Paint(Box) == 0, "scrolled: still undrawn"); Later(3);
  Check(Logged("cleared=") && Logged("body=", "pen=64,40,24;88,40,24 text=うえ") && !Logged("text=あい、") && Spoke == spoke, "the reader's page goes with it, without the row that left the box, and nothing is read twice"); Top = 40;
  // emptied: a choice comes, or the next page
  Logs.clear(); Empty(Box); Later(3); Check(Logged("cleared="), "an emptied box takes the reader's page away");
  Say(Box, {0x82a0, 0x82a2, 2}); Type(Box); Later(); Logs.clear(); Empty(Box); Say(Box, {0x82a0, 0x82a2, 0x82a4, 2}); Type(Box); Later();
  Check(Spoken == "あいう" && Logged("cleared=") && Logged("body=", "at=0 "), "a new page that begins like the last one is a new page");
  // Alt+H
  Logs.clear(); Switch(false); Check(Logged("cleared=") && Paint(Box) == 3, "hide off: the game draws the whole page again");
  Switch(true); Check(Paint(Box) == 0 && Logged("body=", "text=あいう"), "on again: undrawn, and said again");
  host_connected = false; Check(Paint(Box) == 3, "MeguLit went away: the game draws its text"); host_connected = true;
  // the log, in the same box
  Logs.clear(); const int before = Spoke; Box[0x19c] = 1; Check(Paint(Box) == 3 && Logged("cleared="), "the log of the game stays the game's");
  Box[0x19c] = 0; Paint(Box); Check(Paint(Box) == 0, "closed: undrawn again"); Later(); Check(Logged("body=", "text=あいう") && Spoke == before, "the line is back, and not a new one");
  Logs.clear(); D(Box, 0x3c) = 2; Later(); Check(Logged("cleared="), "the box is put away: so is the reader's page"); D(Box, 0x3c) = 0; Paint(Box); Later(); Check(Logged("body=", "text=あいう") && Spoke == before, "and comes back with it");
  // a list of choices is painted by the same routine and never types
  Drawn.clear(); PaintOne(Other, &Pic.table, 0x82a0, Style); Check(Drawn.size() == 1, "a box that does not type stays the game's");
  // a character the reader does not have
  Empty(Box); Later(3); Drawn.clear(); Say(Box, {0x82a0, 0xf040, 2}); Type(Box); RugpBody::Repaint(); Check(Paint(Box) == 2, "a page with a character the reader does not have stays the game's");
  Empty(Box); Later(3); Drawn.clear(); Say(Box, {0x82a2, 2}); Type(Box); Check(Drawn.empty(), "the next page is the reader's again");
  D(Box, 0) = 0; Later(); Check(!RugpBody::Box, "the box is gone: it is left alone");
  return Result();
}

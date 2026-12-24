// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on MED (MedBody.h): the real detours on a stand-in message page with the engine's arrays and calling convention (the
// first three arguments in eax, edx, ecx). Exit code = failures.
#include "stub/BodyObserver.h"
#include "../MedBody.h"
static int Count, Kind[64], X[64], Y[64], Row[64], Color[64], Fade[64], Own[64], Left[3] = {240, 50, 8}, Top[3] = {540, 40, 2}, Tight, RowHeight = 36, Font = 24, Step = 26, Raise = 2, Width = 1280, Height = 720;
static DWORD Lines = 0x1234; static int Alpha = -1;
static __declspec(naked) void PutStub() { __asm {   // code eax, colour edx, x ecx, fade and y on the stack
  push ebx
  mov ebx, Count
  mov X[ebx * 4], ecx
  mov Color[ebx * 4], edx
  mov ecx, [esp + 8]
  mov Fade[ebx * 4], ecx
  mov ecx, [esp + 12]
  mov Y[ebx * 4], ecx
  mov Own[ebx * 4], 0
  mov Kind[ebx * 4], 0
  inc Count
  pop ebx
  ret 8 } }
static __declspec(naked) void Big() { __asm {   // the same, with a size of its own in place of the fade
  push ebx
  mov ebx, Count
  mov X[ebx * 4], ecx
  mov Color[ebx * 4], edx
  mov ecx, [esp + 8]
  mov Own[ebx * 4], ecx
  mov ecx, [esp + 12]
  mov Y[ebx * 4], ecx
  mov Fade[ebx * 4], 0
  mov Kind[ebx * 4], 0
  inc Count
  pop ebx
  ret 8 } }
static __declspec(naked) void Layout() { __asm { mov Count, 0
  xor eax, eax
  xor eax, eax
  ret } }
static __declspec(naked) void Draw() { __asm { mov Alpha, eax
  xor eax, eax
  xor eax, eax
  ret } }
// add is called from two places (the script's text, a page laid out again), big from two (a loud word, a reading): the address after each
static DWORD Back[4];
#define CALL(name, to, n) static __declspec(naked) void __cdecl name(int, int, int, int, int) { __asm { __asm mov Back[n * 4], offset after##n __asm mov eax, [esp + 4] __asm mov edx, [esp + 8] __asm mov ecx, [esp + 12] __asm push [esp + 20] __asm push [esp + 20] __asm call to __asm after##n: __asm ret } }
CALL(Typed, PutStub, 0) CALL(Again, PutStub, 1) CALL(Loud, Big, 2) CALL(Reading, Big, 3)
static __declspec(naked) void __cdecl LayoutCall(DWORD) { __asm { mov edx, [esp + 4]
  mov eax, 0ffffffh
  jmp Layout } }
static __declspec(naked) void __cdecl DrawCall(int) { __asm { mov eax, [esp + 4]
  jmp Draw } }
static int Frame(int alpha = 255) { Alpha = -1; DrawCall(alpha); return Alpha; }
static std::string Spoken; static int Said = 0; static void __cdecl Keep(const char *s) { Spoken = s; Said++; }
static bool Listen() { void *was; return MH_CreateHook((void *)&BodyStream::Speak, (void *)Keep, &was) == MH_OK && MH_EnableHook((void *)&BodyStream::Speak) == MH_OK; }
static void Rest() { MedBody::Page.tick(GetTickCount() + 150); }
static unsigned A(const void *p) { return (unsigned)(uintptr_t)p; }
static void Type(const std::vector<int> &codes, int fade = 0, int row = 0) { for (size_t i = 0; i < codes.size(); i++) Typed(codes[i], 0xffe0c0, 26 * (int)i, fade, 12 + row * 36); }
int main() {
  Typed(0x82a0, 0, 0, 0, 0); Again(0x82a0, 0, 0, 0, 0); Loud(0x82a0, 0, 0, 0, 0); Reading(0x82a0, 0, 0, 0, 0); Count = 0;
  MedBodySig::Hit &h = MedBody::Hit; h.add = A(&PutStub); h.big = A(&Big); h.layout = A(&Layout); h.draw = A(&Draw); h.typed = Back[0]; h.reading = Back[3]; h.lines = A(&Lines);
  h.count = A(&Count); h.kind = A(Kind); h.x = A(X); h.y = A(Y); h.row = A(Row); h.color = A(Color); h.fade = A(Fade); h.size = A(Own); h.tight = A(&Tight); h.rowHeight = A(&RowHeight);
  h.font = A(&Font); h.step = A(&Step); h.raise = A(&Raise); h.width = A(&Width); h.height = A(&Height); for (int i = 0; i < 3; i++) { h.left[i] = A(Left + i); h.top[i] = A(Top + i); }
  Type({0x82a9});
  Check(MH_Initialize() == MH_OK && MedBody::Install() && Listen(), "the detours are in");
  MedBody::Hide = 1; Check(Frame() == 255 && Logs.empty(), "a page that stood there before stays the game's");
  Count = 0; Frame(); Type({0x82a0, 0x82a2}); Type({0x82a4}, 255); X[2] = 52;
  Check(Frame() == 0 && Logged("typing=", "at=0 canvas=1280,720 size=24 color=ffffe0c0 pen=298,598,24;324,598,24 text=あい"), "the page is not drawn, the letters that appeared are told at their places");
  Fade[2] = 0; Frame(); Rest(); Check(Logged("body=", "text=あいう") && Spoken == "あいう", "the whole message once its last letter is there");
  Logs.clear(); Count = 0; Frame(); Check(Logged("cleared="), "the page turns or a choice opens: the reader's line goes at once");
  // nothing hidden: the game's own line is told too, or what the reader wrote beside it would stay in the empty window
  MedBody::Hide = 0; Logs.clear(); Type({0x82a0, 0x82a2}); Check(Frame() == 255, "hide off: the game draws"); Rest(); Check(Logged("shown=", "text=あい"), "its line is told");
  Count = 0; Frame(); Check(Logged("cleared="), "and that it went");
  MedBody::Hide = 1; Type({0x82a0, 0x82a2}); Frame(); Rest(); MedBody::Hide = 0; Logs.clear(); Check(Frame() == 255 && Logged("cleared="), "hide off while a line stands: the next frame has it"); MedBody::Hide = 1; Check(Frame() == 0, "and on again");
  host_connected = false; Check(Frame() == 255, "MeguLit went away: the game draws its text"); host_connected = true; Frame();
  // the history lays out other lines with the same routines, then the message's own page comes back
  Logs.clear(); const int before = Said; LayoutCall(0x9999); Again(0x82a6, 0, 0, 0, 12); Check(Frame() == 255 && Logged("cleared="), "the history stays the game's"); Rest();
  LayoutCall(Lines); Again(0x82a0, 0xffe0c0, 0, 0, 12); Again(0x82a2, 0xffe0c0, 26, 0, 12); Check(Frame() == 0, "back from it the message is hidden again"); Rest();
  Check(Said == before && Logged("body=", "text=あい"), "and is not read twice");
  // a reading stands before its word; a loud word has its own size
  Count = 0; Frame(); Logs.clear(); Kind[0] = 1; Count = 1; Reading(0x82b3, 0, 0, 10, 0); Reading(0x82a2, 0, 10, 10, 0); Reading(0x82ab, 0, 20, 10, 0); Reading(0x82f1, 0, 30, 10, 0);
  Typed(0x8dc5, 0xffffff, 0, 0, 12); Typed(0x8bdf, 0xffffff, 26, 0, 12); Typed(0x8e9e, 0xffffff, 52, 0, 12); Loud(0x82a0, 0xffffff, 78, 48, 0); Check(Frame() == 0, "hidden"); Rest();
  Check(Logged("ruby=", "at=0 n=2 text=さいきん") && Logged("body=", "text=最近時") && Logged("body=", "size=48"), "the reading goes over its word, a command between the letters is none");
  Count = 0; Frame(); Type({0x82a0, 0xf040}); Check(Frame() == 255, "a page with a letter the reader does not have stays the game's");
  Count = 0; Frame(); Type({0x82a0}); Width = 0; Check(Frame() == 255, "so does one whose place is not known"); Width = 1280; Frame(); Logs.clear(); Check(Frame(40) == 0 && Logged("cleared="), "the window fades out: the reader's line goes with it");
  return Result();
}

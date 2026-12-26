// SPDX-License-Identifier: GPL-3.0-or-later
// MED: what stands in the message window (MedText.h), and the real detours (MedBody.h) on stand-in routines with the engine's register
// arguments. With a program as argument it only says whether the table is found there. Exit code = failures.
#include "stub/BodyObserver.h"
#include <fstream>
#include <iterator>
#include "../MedBody.h"
static int Count = 0, Start = 0, X[2000], Y[2000], Rows[2000], Color[2000], Size[2000], Kind[2000], Fade[2000], Ox = 100, Oy = 500, Zero = 0, Pitch = 36, LetterSize = 18, Area[4] = {0, 0, 1280, 720}, Alpha = -1, Ink = 0xffffff;
static __declspec(naked) void FakeDraw() { __asm {
  push ebp
  mov ebp, esp
  mov Alpha, eax
  pop ebp
  ret
} }
static __declspec(naked) void FakeAdd() { __asm {
  push ebp
  mov ebp, esp
  mov eax, Count
  inc Count
  pop ebp
  ret
} }
static __declspec(naked) void FakeSized() { __asm {
  push ebp
  mov ebp, esp
  mov eax, Count
  nop
  inc Count
  pop ebp
  ret
} }
static int Code = 0;
static __declspec(naked) void Scenario() { __asm {
  push ebp
  mov ebp, esp
  push Code
  mov edx, dword ptr [Ink]
  mov eax, [ebp - 4]
  call FakeAdd
  leave
  ret
} }
static __declspec(naked) void Reading() { __asm {
  push ebp
  mov ebp, esp
  push Code
  mov edx, dword ptr [Ink]
  mov eax, [ebp - 4]
  call FakeSized
  leave
  ret
} }
static __declspec(naked) void Elsewhere() { __asm {
  push ebp
  mov ebp, esp
  push Code
  mov edx, [ebp - 4]
  mov eax, [ebp - 4]
  call FakeAdd
  leave
  ret
} }
static unsigned Message = 0, Another = 0;
// the engine's routine that fills the table from a text, here one character; its callers give it the message or a text of their own
static __declspec(naked) void Fill() { __asm {
  push ebp
  mov ebp, esp
  push Code
  mov edx, [ebp - 4]
  mov eax, [ebp - 4]
  call FakeAdd
  leave
  ret
} }
static __declspec(naked) void Loads() { __asm {
  mov edx, dword ptr [Message]
  mov eax, dword ptr [Ink]
  call Fill
  ret
} }
static __declspec(naked) void Example() { __asm {
  mov edx, dword ptr [Another]
  or eax, -1
  call Fill
  ret
} }
static __declspec(naked) void Draws() { __asm {
  push ebp
  mov ebp, esp
  mov eax, 200
  nop
  call FakeDraw
  pop ebp
  ret
} }
static __declspec(naked) void Sample() { __asm {
  mov eax, 255
  call FakeDraw
  ret
} }
static void Put(void (*how)(), int code, int x, int y, int size = 0, int fade = 0) {
  const int i = Count; X[i] = x; Y[i] = y; Rows[i] = 1; Color[i] = 0xffffff; Size[i] = size; Fade[i] = fade; Kind[i] = !size && code >= 0x829f && code <= 0x82f1 ? code - 0x829d : 0; Code = code; how();
}
static int Program(const char *file) {
  std::ifstream in(file, std::ios::binary); std::vector<char> d((std::istreambuf_iterator<char>(in)), {}); auto nt = (IMAGE_NT_HEADERS32 *)(d.data() + ((IMAGE_DOS_HEADER *)d.data())->e_lfanew); auto s = IMAGE_FIRST_SECTION(nt);
  std::vector<unsigned char> m(nt->OptionalHeader.SizeOfImage); for (int i = 0; i < nt->FileHeader.NumberOfSections; i++) memcpy(m.data() + s[i].VirtualAddress, d.data() + s[i].PointerToRawData, min(s[i].SizeOfRawData, s[i].Misc.VirtualSize));
  const unsigned va = nt->OptionalHeader.ImageBase; const MedText::Hit h = MedText::Find({m.data(), va, (unsigned)m.size(), va + s[0].VirtualAddress, s[0].Misc.VirtualSize});
  printf("draw %x add %x sized %x count %x start %x kind %x fade %x letter %x lower %x area %x message %x\n", h.draw, h.add, h.sized, h.count, h.start, h.kind, h.fade, h.letter, h.lower, h.area, h.message); return h.draw ? 0 : 1;
}
#define A(v) ((unsigned)(uintptr_t)&(v))
int main(int argc, char **argv) {
  if (argc > 1) return Program(argv[1]);
  using namespace MedBody; MH_Initialize();
  Hit.draw = A(FakeDraw); Hit.add = A(FakeAdd); Hit.sized = A(FakeSized); Hit.count = A(Count); Hit.start = A(Start); Hit.x = A(X); Hit.y = A(Y); Hit.rows = A(Rows); Hit.color = A(Color); Hit.size = A(Size); Hit.kind = A(Kind); Hit.fade = A(Fade);
  Hit.ox[0] = A(Ox); Hit.ox[1] = Hit.ox[2] = Hit.oy[1] = Hit.oy[2] = Hit.close = Hit.lower = A(Zero); Hit.oy[0] = A(Oy); Hit.pitch = A(Pitch); Hit.letter = A(LetterSize); Hit.area = A(Area); Hit.message = A(Message);
  Check(Install(), "hooked");
  Put(Scenario, 0x93fa, 0, 12); Put(Scenario, 0x967b, 26, 12); Put(Reading, 0x82c9, 4, 0, 10); Put(Scenario, 0x82cd, 52, 12);
  Draws(); Check(Alpha == 200, "not asked for: the game draws its own line");
  Hide = 1; Draws(); Check(Alpha == 0, "asked for: the line is drawn, and not to be seen");
  Sleep(100); Tick(GetTickCount()); Check(Logged("body=", "canvas=1280,720 size=24 color=ffffffff pen=100,518,24;126,518,24;152,518,24"), "each character is said with its place");
  Check(Logged("ruby=", "text=\xE3\x81\xAB"), "small letters over the row are a reading");
  Sample(); Check(Alpha == 255, "the sample line of the settings stays the game's");
  const int wait = Count; Kind[wait] = 1; Fade[wait] = 1; Count++; Put(Scenario, 0x82e0, 78, 12); Logs.clear(); Draws(); Sleep(100); Tick(GetTickCount()); Check(!Logged("body="), "what stands after a wait is not said before the click");
  Fade[wait] = 0; Draws(); Sleep(100); Tick(GetTickCount()); Check(Logged("body=", "178,518,24"), "and is after it");
  Hide = 0; Draws(); Check(Alpha == 200 && Logged("cleared="), "the hide goes off: the same line is back in the next frame");
  Hide = 1; Draws(); Logs.clear(); Gone.drawn -= 200; Tick(GetTickCount()); Check(Logged("cleared="), "another screen: the reader's line goes too");
  auto pump = [] { MSG m; PeekMessageW(&m, nullptr, 0, 0, PM_NOREMOVE); };
  pump(); Draws(); Logs.clear(); Sleep(300); Tick(GetTickCount()); pump(); Draws(); Check(!Logged("cleared="), "the game stands still for a moment, its main loop too: the line stays");
  for (int i = 0; i < 16; i++) { pump(); Sleep(20); } Tick(GetTickCount()); Check(Logged("cleared="), "the main loop goes on without the message: the line goes");
  Count = 0; Put(Elsewhere, 0x93fa, 0, 12); Draws(); Check(Alpha == 200, "text that is not the scenario's stays the game's");
  Count = 0; Put(Example, 0x93fa, 0, 12); Draws(); Check(Alpha == 200, "nor is a text another screen fills the table with");
  Count = 0; Logs.clear(); Put(Loads, 0x93fa, 0, 12); Put(Loads, 0x967b, 26, 12); Draws(); Sleep(100); Tick(GetTickCount());
  Check(Alpha == 0 && Logged("body=", "pen=100,518,24;126,518,24"), "a save is loaded: the page the engine puts back from the message it keeps is the story's");
  return Result();
}

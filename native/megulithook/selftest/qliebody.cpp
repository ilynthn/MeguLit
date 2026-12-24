// SPDX-License-Identifier: GPL-3.0-or-later
// QLIE: the letters of a message picture and their places (QlieText.h), and the real detours (QlieBody.h) on stand-in routines with the
// engine's register arguments. With a program as argument it only says whether the routines are found there. Exit code = failures.
#include "stub/BodyObserver.h"
#include <fstream>
#include <iterator>
#include "../QlieBody.h"
static int Seen = 0;
static __declspec(naked) void FakeAdd() { __asm {
  push ebp
  mov ebp, esp
  mov eax, 1
  pop ebp
  ret
} }
static __declspec(naked) void FakeClear() { __asm {
  push ebp
  mov ebp, esp
  mov eax, 2
  pop ebp
  ret
} }
static __declspec(naked) void FakeText() { __asm {
  push ebp
  mov ebp, esp
  mov eax, 3
  pop ebp
  ret 28
} }
static __declspec(naked) void FakeQuad() { __asm {
  push ebp
  mov ebp, esp
  inc Seen
  pop ebp
  ret 34h
} }
static __declspec(naked) void Theirs() { __asm {
  mov eax, 1
  ret
} }
static __declspec(naked) void Wide() { __asm {
  mov eax, 924
  ret
} }
static __declspec(naked) void High() { __asm {
  mov eax, 304
  ret
} }
static void Call(void *f, const void *object) { __asm {
  mov eax, object
  call f
} }
static void Write(const void *picture, int x, int y, int em, const wchar_t *s) {
  static wchar_t held[8][40]; static int turn = 0; wchar_t *h = held[turn++ & 7]; *(int *)h = (int)wcslen(s); wcscpy_s(h + 2, 30, s); const wchar_t *t = h + 2; void *f = (void *)FakeText;
  __asm {
    push t
    push em
    push em
    push 0ffffffh
    push 0
    push 0
    push 0
    mov ecx, y
    mov edx, x
    mov eax, picture
    call f
  }
}
static void Lay(const void *texture) {
  // as a 1280x720 game gave them: from the middle of the screen, y up
  static const float corner[16] = {-390, -230, 0, 1, 534, -230, 0, 1, 534, -534, 0, 1, -390, -534, 0, 1}; const float *c = corner; void *f = (void *)FakeQuad;
  __asm {
    push 0
    push 0
    push texture
    push 0
    push 0
    push 0
    push 0
    push 0
    push 0
    push 0
    push 0
    push 0
    push 0
    mov ecx, c
    call f
  }
}
static int Program(const char *file) {
  std::ifstream in(file, std::ios::binary); std::vector<char> d((std::istreambuf_iterator<char>(in)), {}); auto nt = (IMAGE_NT_HEADERS32 *)(d.data() + ((IMAGE_DOS_HEADER *)d.data())->e_lfanew); auto s = IMAGE_FIRST_SECTION(nt);
  std::vector<unsigned char> m(nt->OptionalHeader.SizeOfImage); for (int i = 0; i < nt->FileHeader.NumberOfSections; i++) memcpy(m.data() + s[i].VirtualAddress, d.data() + s[i].PointerToRawData, min(s[i].SizeOfRawData, s[i].Misc.VirtualSize));
  const unsigned va = nt->OptionalHeader.ImageBase; const QlieText::Hit h = QlieText::Find({m.data(), va, (unsigned)m.size(), va + s[0].VirtualAddress, s[0].Misc.VirtualSize});
  printf("add %x clear %x text %x quad %x screen %x picture %x state %x width %x height %x\n", h.add, h.clear, h.text, h.quad, h.screen, h.picture, h.state, h.width, h.height); return h.add ? 0 : 1;
}
#define A(v) ((unsigned)(uintptr_t)&(v))
int main(int argc, char **argv) {
  if (argc > 1) return Program(argv[1]);
  using namespace QlieBody; MH_Initialize(); static int screen[2] = {1280, 720}, *to = screen; static BYTE line[64], name[64], a, b; *(BYTE **)line = &a; *(BYTE **)name = &b;
  Hit = {A(FakeAdd), A(FakeClear), A(FakeText), A(FakeQuad), A(to), 0, 8, A(Wide), A(High)}; void *theirs = nullptr; Check(MH_CreateHook((void *)FakeAdd, (void *)Theirs, &theirs) == MH_OK && MH_EnableHook((void *)FakeAdd) == MH_OK, "the engine's text hook is there first"); Check(Install(), "hooked"); auto frame = [&] { Seen = 0; Lay(&a); Lay(&b); };
  Hide = 1; line[8] = 1; Call((void *)FakeClear, line); Call((void *)FakeClear, name); Write(&b, 0, 0, 24, L"\x5c11\x5e74");
  frame(); Check(Seen == 2, "nothing is known yet: the game draws everything");
  const wchar_t *text = L"\x6c5f\x306f\x9759\x304b\x3060\x3063\x305f\x3002"; for (int i = 0; i < 8; i++) { const wchar_t c[2] = {text[i], 0}; Write(&a, i * 26, 10, 24, c); frame(); }
  Check(Boxes.dialogue == &a, "the message that is typed out is the dialogue"); Write(&a, 4, 0, 10, L"\x3048"); frame(); Check(Seen == 1, "its picture is not laid on the screen, the name's is");
  line[8] = 0; frame(); Sleep(100); Tick(GetTickCount()); Check(Logged("body=", "canvas=1280,720 size=24 color=ffffffff pen=250,600,24;276,600,24"), "each letter is said with its place on the screen, not the engine's place from its middle");
  Check(Logged("ruby=", "at=0 n=1 text=\xE3\x81\x88"), "small letters over the row are a reading");
  BodyStream::Undrawn("qlie"); Check(MeguLitGdiHide::EngineHides, "the glyphs are kept by the game: the GDI hide takes none away, or the backlog would miss them");
  frame(); Logs.clear(); Sleep(250); Tick(GetTickCount()); frame(); Check(!Logged("cleared=") && Page.size(), "the game stands still for a moment and draws nothing at all: the line stays");
  for (int i = 0; i < 12; i++) { Lay(&b); Sleep(20); } Tick(GetTickCount()); Check(Logged("cleared="), "the game goes on drawing without the message: its window was put away");
  frame(); Logs.clear(); Sleep(1100); Tick(GetTickCount()); Check(Logged("cleared="), "nothing drawn for a second: the line does not stay on another screen");
  frame(); Hide = 0; frame(); Check(Seen == 2 && Logged("cleared="), "the hide goes off: the same line is back in the next frame, none of its letters missing");
  Hide = 1; frame(); Logs.clear(); Call((void *)FakeClear, line); frame(); Check(Logged("cleared="), "the message is emptied: the reader's line goes too");
  Write(&a, 0, 10, 24, L"\xe000"); frame(); Check(Seen == 2, "a letter the reader does not have: the message stays the game's");
  return Result();
}

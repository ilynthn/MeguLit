// SPDX-License-Identifier: GPL-3.0-or-later
/* YU-RIS, the hidden message drawn again (YurisRedraw.h):
   1. the layer's fields, the font and the blitter on the bytes of four builds (whose layer objects differ).
   2. a stand-in for the engine's blitter with its calling convention (the character in EAX, two values in EDX / ECX, the rest on the
      caller's stack): what was drawn blank comes back as the engine would have drawn it, goes again, and a layer that is no longer the
      same one is left alone.
   3. from another thread: the drawing thread does it at its next window message, also when the hooks are about to go.
   Exit code = failures. */
#include "../YurisRedraw.h"
#include <cstdio>
#include <string>
using namespace YurisRedraw;
static int Failures = 0;
static void Check(bool ok, const std::string &what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what.c_str()); if (!ok) Failures++; }
static std::vector<unsigned char> Bytes(const char *hex) {
  std::vector<unsigned char> v; for (size_t i = 0; hex[i] && hex[i + 1]; i += 2) { unsigned b; sscanf_s(hex + i, "%2x", &b); v.push_back((unsigned char)b); }
  return v;
}
struct Build { const char *name, *loop, *writer; std::uint32_t font; int changed, pixels, width; };
static const Build Builds[] = {
  {"0.500", "8d04378b2d3c255a008b14ad50255a008954240c8b14ad70255a00895424108b14ad90255a00895424140fb69548255a00885424188b5424588954241c895c24208b54245c895424240fbe9540255a00895424288b94248c0000008954242c8b14adb0255a008b0cadd0255a00",
   "5756555383ec648bf18bea8bbc24840000008b84249c0000008b5034c68266020000018b04bd40e377008b9a70020000895c24108b9a580200008b8a5c0200008bd0c1fa02c1ea1d", 0x5a253c, 0x266, 0x270, 0x258},
  {"0.450", "8d04378b2d3c155a008b14ad50155a008954240c8b14ad70155a00895424108b14ad90155a00895424140fb69548155a00885424188b5424588954241c895c24208b54245c895424240fbe9540155a00895424288b94248c0000008954242c8b14adb0155a008b0cadd0155a00",
   "5756555383ec648bf18bea8bbc24840000008b84249c0000008b5034c64276018b04bd40d377008b9a80000000895c24108b5a688b4a6c8bd0c1fa02c1ea1d03d0c1fa038954244c", 0x5a153c, 0x76, 0x80, 0x68},
  {"byte tables first", "8d042f8b3544255b000fb69ee8255b00885c240c0fb696f0255b00885424108b14b548255b00895424148b14b568255b00895424188b14b588255b008954241c0fb696f8255b00885424208b542454895424248b54243c895424288b9424880000008954242c0fbe9600265b00895424308b94248c000000895424348b14b5a8255b008b0cb5c8255b00",
   "5756555381ecf80000008bf18bca8bac24200100008b8424380100008b7834c6477e018b04adc0b478008b9f90000000899c24f40000008b5f708b7f748bd0c1fa02c1ea1d03d0c1fa03895424488b84", 0x5b2544, 0x7e, 0x90, 0x70},
  {"byte tables first, a larger layer", "8d042f8b3544f55c000fb69ee8f55c00885c240c0fb696f0f55c00885424108b14b548f55c00895424148b14b568f55c00895424188b14b588f55c008954241c0fb696f8f55c00885424208b542458895424248b54243c895424288b9424880000008954242c0fbe9600f65c00895424308b94248c000000895424348b14b5a8f55c008b0cb5c8f55c00",
   "5756555381ecf80000008bf18bca8bac24200100008b8424380100008b7834c68786000000018b04ad40de7a008b9f90000000899c24f40000008b5f788b7f7c8bd0c1fa02c1ea1d03d0c1fa03895424", 0x5cf544, 0x86, 0x90, 0x78},
};
// the loop with its call, the blitter with two calls (the first to a function that is not the writer), the writer
static std::vector<unsigned char> Code(const Build &b, size_t *call, size_t *blit) {
  std::vector<unsigned char> code(0x400, 0x90); auto loop = Bytes(b.loop), writer = Bytes(b.writer);
  memcpy(code.data() + 0x20, loop.data(), loop.size()); *call = 0x20 + loop.size(); *blit = 0x140;
  auto jump = [&](size_t at, size_t to) { code[at] = 0xe8; std::int32_t rel = (std::int32_t)(to - at - 5); memcpy(code.data() + at + 1, &rel, 4); };
  jump(*call, *blit); jump(*blit + 0x20, 0x380); jump(*blit + 0x40, 0x200); memcpy(code.data() + 0x200, writer.data(), writer.size());
  code.resize(0x600, 0x90);
  return code;
}
#ifdef _M_IX86
static const int W = 64, H = 32, CELL = 8;
static std::uint32_t Pixels[W * H]; static unsigned char Layer[0x300], Node[0x40]; static std::uint32_t FontNow = 3; static int Draws = 0;
static void __cdecl Engine(const unsigned char *text, std::uint32_t c, std::uint32_t d, const std::uint32_t *frame) {
  Draws++;
  unsigned char *layer; std::uint32_t *pixels; memcpy(&layer, (void *)(uintptr_t)(frame[11] + 0x34), 4); memcpy(&pixels, layer + Fields.pixels, 4);
  layer[Fields.changed] = 1;
  bool blank = text[0] == 0x81 && text[1] == 0x40;
  for (int y = 0; y < CELL; y++) for (int x = 0; x < CELL; x++) pixels[(frame[9] + y) * W + frame[8] + x] = blank ? 0 : 0xff000000u | text[0] << 8 | text[1] | (c + d + FontNow) << 16;
}
static __declspec(naked) void Blit() {
  __asm {
    push ebx
    push esi
    push edi
    push ebp
    lea ebx, [esp + 20]
    push ebx
    push edx
    push ecx
    push eax
    call Engine
    add esp, 16
    pop ebp
    pop edi
    pop esi
    pop ebx
    mov eax, 8
    mov ecx, 0x11111111
    mov edx, 0x22222222
    ret
  }
}
static const unsigned char Blank[] = {0x81, 0x40, 0};
static const char Line[] = "\x82\xa0\x82\xa2\x82\xa4";
static void Letter(int i, bool hidden) { // the glyph loop's call for the i-th character, as YurisMessage.h hands it over
  std::uint32_t regs[9] = {}, stack[16] = {}; regs[5] = 5; regs[6] = 7;
  stack[8] = 4 + i * CELL; stack[9] = 6; stack[11] = (std::uint32_t)(uintptr_t)Node;
  const unsigned char *ch = (const unsigned char *)Line + i * 2;
  Add(regs, stack, ch, 2, Blank, (std::uint32_t)(uintptr_t)Node, 100 + i * CELL, 200, CELL, CELL);
  Engine(hidden ? Blank : ch, 7, 5, stack);
}
// the same, on the r-th row of a page of several messages (rows 10 pixels apart)
static void Row(int r, bool hidden) {
  for (int i = 0; i < 3; i++) {
    std::uint32_t regs[9] = {}, stack[16] = {}; regs[5] = 5; regs[6] = 7;
    stack[8] = 4 + i * CELL; stack[9] = 2 + r * 10; stack[11] = (std::uint32_t)(uintptr_t)Node;
    const unsigned char *ch = (const unsigned char *)Line + i * 2;
    Add(regs, stack, ch, 2, Blank, (std::uint32_t)(uintptr_t)Node, 100 + i * CELL, 200 + r * 10, CELL, CELL);
    Engine(hidden ? Blank : ch, 7, 5, stack);
  }
}
static std::vector<std::uint32_t> Now() { return std::vector<std::uint32_t>(Pixels, Pixels + W * H); }
static void Fresh() { for (int i = 0; i < W * H; i++) Pixels[i] = i % 7 ? 0 : 0x00102030; memset(Layer, 0, sizeof Layer); memset(Node, 0, sizeof Node);
  std::uint32_t at = (std::uint32_t)(uintptr_t)Layer, px = (std::uint32_t)(uintptr_t)Pixels; int w = W, h = H;
  memcpy(Node + 0x34, &at, 4); memcpy(Layer + Fields.pixels, &px, 4); memcpy(Layer + Fields.width, &w, 4); memcpy(Layer + Fields.height, &h, 4); }
static size_t Told = 0;
static HANDLE Ready1; static volatile LONG Stop = 0;
static DWORD WINAPI Game(void *) { // a drawing thread with its message loop
  MSG m; PeekMessageW(&m, nullptr, 0, 0, PM_NOREMOVE); Fresh(); Begin(); for (int i = 0; i < 3; i++) Letter(i, true);
  SetEvent(Ready1);
  while (!Stop) { while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) DispatchMessageW(&m); Sleep(2); }
  return 0;
}
#endif
int main() {
  for (const auto &b : Builds) {
    size_t call, blit; auto code = Code(b, &call, &blit); std::string n = b.name; const std::uintptr_t va = 0x401000;
    Fields = Layout(); Blitter = 0; Font = 0;
    Check(Find(code.data(), code.size(), va, va + call, 0x20) && Blitter == va + blit && Font == b.font, n + ": the blitter and the current font");
    Check(Fields.changed == b.changed && Fields.pixels == b.pixels && Fields.width == b.width && Fields.height == b.width + 4, n + ": the layer's fields");
    Fields = Layout(); Blitter = 0;
    Check(!Find(code.data(), code.size(), va, va + call, 0x34) && !Ready(), n + ": arguments beyond what is kept, no redraw");
    auto other = code; other[0x200 + 0x1c] = 0x90;
    Check(!Find(other.data(), other.size(), va, va + call, 0x20), n + ": a writer that does not mark its layer, no redraw");
    auto font = code; font[0x20 + 3] = 0x8d; bool none = !Find(font.data(), font.size(), va, va + call, 0x20);
    Check(none, n + ": no current font before the call, no redraw");
    Check(!Ready(), n + ": nothing is set by a refused build");
  }
#ifdef _M_IX86
  { size_t call, blit; auto code = Code(Builds[0], &call, &blit); Find(code.data(), code.size(), 0x401000, 0x401000 + call, 0x20); }
  Blitter = (std::uintptr_t)Blit; Font = (std::uint32_t)(uintptr_t)&FontNow;
  Hidden = [](const std::vector<Call> &calls) { Told = calls.size(); };
  // what the engine draws by itself, and what it draws blank
  Fresh(); Begin(); Calls.clear(); for (int i = 0; i < 3; i++) Letter(i, false); const auto real = Now();
  Fresh(); for (int i = 0; i < 3; i++) Letter(i, true); const auto blank = Now(); Check(real != blank, "the two pictures differ");
  Fresh(); Begin(); for (int i = 0; i < 3; i++) Letter(i, true);
  FontNow = 9; Layer[Fields.changed] = 0; Wanted = 1; Sync();
  Check(Now() == real && Layer[Fields.changed] == 1 && FontNow == 9, "shown: the layer is as the engine draws it, in the line's font, and marked changed");
  FontNow = 3; int before = Draws; Sync(); Check(Draws == before, "shown already: nothing is drawn twice");
  Pixels[0] = 0x55555555; Wanted = 0; Told = 0; Sync();
  Check(Now() == blank && Told == 3, "hidden again: the layer is as it was, and the places are told anew");
  Wanted = 1; Sync(); Check(Now() == real, "and shown again");
  // a message that began while the hide was off, one character still to come
  Fresh(); Begin(); Letter(0, false); Letter(1, false); Wanted = 0; Sync(); Letter(2, true);
  Check(Now() == blank, "a line begun in sight: hidden while it stands, its last character too");
  Wanted = 1; Sync(); Check(Now() == real, "and all three come back");
  // the layer is not the same one any more
  auto touched = [&](const char *what) { Fresh(); Wanted = 0; Begin(); for (int i = 0; i < 3; i++) Letter(i, true); return std::string("left alone: ") + what; };
  { std::string n = touched("another picture in the layer"); std::uint32_t spare = 0x20000; memcpy(Layer + Fields.pixels, &spare, 4); Wanted = 1; Sync(); Check(Now() == blank, n); }
  { std::string n = touched("no layer in the node"); memset(Node + 0x34, 0, 4); Wanted = 1; Sync(); Check(Now() == blank, n); }
  { std::string n = touched("the hooks were away meanwhile"); Forget(); Wanted = 1; Sync(); Check(Now() == blank && Calls.empty(), n); }
  { std::string n = touched("a new message began"); Begin(); Wanted = 1; Sync(); Check(Now() == blank, n); }
  // a page of three messages (the script does not clear its layer between them): the whole page comes back and goes again
  {
    Fresh(); for (int r = 0; r < 3; r++) Row(r, false); const auto page = Now();
    Fresh(); for (int r = 0; r < 3; r++) Row(r, true); const auto none = Now();
    Fresh(); Row(0, false); const auto first = Now();
    auto start = [](bool show) { Calls.clear(); Layers.clear(); Wanted = show; Shown = show; Drawn = show; Fresh(); };
    start(false); for (int r = 0; r < 3; r++) { Begin(); Row(r, true); }
    Wanted = 1; Sync(); Check(Now() == page, "a page of three messages: all three come back, not only the last");
    Told = 0; Wanted = 0; Sync(); Check(Now() == none && Told == 3, "and all three go again; the places told are the last message's");
    start(true); for (int r = 0; r < 3; r++) { Begin(); Row(r, false); }
    Wanted = 0; Sync(); Check(Now() == none, "a page drawn in sight: hidden whole");
    Wanted = 1; Sync(); Check(Now() == page, "and shown whole again");
    // the page started again: the next message's first character lands where an earlier one stood
    start(false); Begin(); Row(0, true); Begin(); Row(0, true);
    Check(Calls.size() == 3, "a page started again: the earlier message's calls go");
    Wanted = 1; Sync(); Check(Now() == first, "and only the new message comes back");
  }
  // from another thread
  Wanted = 0; Drawn = 0; Shown = false; Thread = 0; Begin();
  Ready1 = CreateEventW(nullptr, FALSE, FALSE, nullptr); HANDLE t = CreateThread(nullptr, 0, Game, nullptr, 0, nullptr); WaitForSingleObject(Ready1, 5000);
  Leave(3000); Check(Drawn == 1 && Now() == real && !Hook && !Inside, "before the hooks go, the drawing thread puts the line back");
  Stop = 1; WaitForSingleObject(t, 5000); CloseHandle(t);
#endif
  printf("yuris redraw: %d failure(s)\n", Failures);
  return Failures;
}

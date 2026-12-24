// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on Silky's (SilkyBody.h): the real detours on a stand-in engine that does what the engine does. A message is drawn once,
// letter by letter, onto a canvas nobody sees, and copied from there into the window; the window is a layer with a switch and an opacity.
// What counts is what the window shows. Exit code = failures.
#include "stub/BodyObserver.h"
#include <intrin.h>
#include "../SilkyBody.h"
using namespace SilkyBody;
enum { W = 640, H = 480, High = 160, Surface = 0x120, BlitAt = 0x48, FillAt = 0xdc, OverAt = 0xb0 };
// a canvas; `inner` is the one that holds the picture, as a layer's own canvas object points to another
struct Board { void **table; int pad[5]; Board *inner; std::vector<unsigned> *bits; };
static std::vector<unsigned> &Bits(void *c) { Board *b = (Board *)c; return b->inner ? *b->inner->bits : *b->bits; }
static __declspec(noinline) void __fastcall BlitC(void *to, void *, int x, int y, int w, int h, void *from, int fx, int fy, int) {
  auto &a = Bits(to); auto &b = Bits(from);
  for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) if (y + j < High && x + i < W && fy + j < High && fx + i < W) a[(y + j) * W + x + i] = b[(fy + j) * W + fx + i];
}
static __declspec(noinline) void __fastcall OverC(void *to, void *, int x, int y, int w, int h, void *from, int fx, int fy) {
  auto &a = Bits(to); auto &b = Bits(from);
  for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) if (y + j < High && x + i < W && fy + j < High && fx + i < W && b[(fy + j) * W + fx + i]) a[(y + j) * W + x + i] = b[(fy + j) * W + fx + i];
}
static void *LastFill = nullptr;
static __declspec(noinline) void __fastcall FillC(void *to, void *, int x, int y, int w, int h, unsigned argb, int) {
  LastFill = _ReturnAddress(); auto &a = Bits(to); for (int j = y; j < y + h && j < High; j++) for (int i = x; i < x + w && i < W; i++) a[j * W + i] = argb;
}
static void *Table[64];
static std::vector<unsigned> HiddenBits(W * High), BoxBits(W * High), OtherBits(W * High);
static Board Inner{Table, {}, nullptr, &HiddenBits}, Outer{Table, {}, &Inner, nullptr}, BoxInner{Table, {}, nullptr, &BoxBits}, OtherInner{Table, {}, nullptr, &OtherBits};
static std::vector<unsigned> PastBits(W * High); static Board PastInner{Table, {}, nullptr, &PastBits}, PastOuter{Table, {}, &PastInner, nullptr}; // the history's own
struct Sheet { Layer head; char gap[Surface - sizeof(Layer)]; Board board; };
static Sheet Message{{(void *)&Table, 1, 1, 0, 300, W, H, 255.f}, {}, {Table, {}, &BoxInner, nullptr}}, Log{{(void *)&Table, 2, 1, 0, 0, W, H, 255.f}, {}, {Table, {}, &OtherInner, nullptr}};
static int FontObject[2] = {0, 32}; static void *LastReturn = nullptr;
static __declspec(noinline) void __cdecl LetterC(const int *font, int ch, int x, int y, unsigned, unsigned, void *canvas, int) {
  auto &a = Bits(canvas); for (int j = 0; j < font[1]; j++) for (int i = 0; i < font[1]; i++) if (y + j < High && x + i < W) a[(y + j) * W + x + i] = ch;
}
static __declspec(naked) void LetterStub() { __asm {
  push ebp
  mov ebp, esp
  push dword ptr [ebp + 32]
  push dword ptr [ebp + 28]
  push dword ptr [ebp + 24]
  push dword ptr [ebp + 20]
  push dword ptr [ebp + 16]
  push dword ptr [ebp + 12]
  push dword ptr [ebp + 8]
  push ecx
  call LetterC
  add esp, 32
  pop ebp
  ret 28 } }
// the string routine: its frame is what the letter's caller is known by
static __declspec(naked) void __cdecl StringOf(int, int, int, unsigned, unsigned, void *, int) { __asm {
  push ebp
  mov ebp, esp
  mov eax, [ebp + 4]
  mov LastReturn, eax
  push dword ptr [ebp + 32]
  push dword ptr [ebp + 28]
  push dword ptr [ebp + 24]
  push dword ptr [ebp + 20]
  push dword ptr [ebp + 16]
  push dword ptr [ebp + 12]
  push dword ptr [ebp + 8]
  lea ecx, FontObject
  call LetterStub
  pop ebp
  ret } }
static void(__cdecl *volatile Do)(int, int, int, unsigned, unsigned, void *, int) = StringOf;
static __declspec(noinline) void Scenario(int ch, int x, int y, void *canvas) { Do(ch, x, y, 0xffffe0c0, 0xff000000, canvas, 3); }
static __declspec(noinline) void Menu(int ch, int x, int y, void *canvas) { Do(ch, x, y, 0xffffffff, 0, canvas, 0); LastReturn = nullptr; }
template <class F> static F Slot(void *canvas, int at) { return (F)(*(void ***)canvas)[at / 4]; }
static void Blit(void *to, int x, int y, int w, int h, void *from) { Slot<CopyPart>(to, BlitAt)(to, nullptr, x, y, w, h, from, x, y, 1); }
static void Wipe(void *canvas) { Slot<FillPart>(canvas, FillAt)(canvas, nullptr, 0, 0, W, High, 0, 1); }
static void Say(const wchar_t *text, int y = 20, int x = 100) { for (int i = 0; text[i]; i++) Scenario(text[i], x + i * 36, y, &Inner); }
static volatile int Lines = 0; // a call that is the last thing done would be a jump
static __declspec(noinline) void Turned() { Wipe(&Outer); Lines--; }                 // the player went on: the canvas nobody sees is wiped, the window is not yet
static __declspec(noinline) void Begun() { Wipe(&Message.board); Lines++; }          // the new line begins
static void Typed(int n, int y = 20, int from = 0) { for (int i = from; i < n; i++) Blit(&Message.board, 100 + i * 36, y - 12, 36, 44, &Outer); }
static std::wstring View(int n, int y = 20, const std::vector<unsigned> &bits = BoxBits) { std::wstring s; for (int i = 0; i < n; i++) { const unsigned c = bits[(y + 16) * W + 100 + i * 36 + 16]; s += c ? (wchar_t)c : L'_'; } return s; }
static std::string Spoken; static void __cdecl Keep(const char *s) { Spoken = s; }
static bool Listen() { void *was; return MH_CreateHook((void *)&BodyStream::Speak, (void *)Keep, &was) == MH_OK && MH_EnableHook((void *)&BodyStream::Speak) == MH_OK; }
static std::vector<unsigned char> Bytes(const char *hex) { std::vector<unsigned char> b; for (; *hex; hex++) if (*hex != ' ') { b.push_back((unsigned char)std::strtoul(std::string(hex, 2).c_str(), nullptr, 16)); hex++; } return b; }
static void Signature() {
  std::vector<unsigned char> code(0x1000, 0xcc);
  const auto put = [&](int at, const char *hex) { const auto b = Bytes(hex); std::copy(b.begin(), b.end(), code.begin() + at); };
  const auto call = [&](int at, int to) { const int d = to - (at + 5); code[at] = 0xe8; std::memcpy(&code[at + 1], &d, 4); };
  put(0x100, "8d45a0 50 56 e800000000 837d0c00 753b"); call(0x105, 0x400);                                                         // the scenario's string
  put(0x4a0, "ff764c 03c1 8b0d4cf85200 ff7630 ff762c 52 50 53 e800000000"); call(0x4b4, 0x800);                                    // a letter of it
  put(0x700, "ff764c 03c1 8b0d4cf85200 ff7630 ff762c 52 50 53 e800000000"); call(0x714, 0x800);
  put(0x800, "55 8bec 83ec14 8b4520 53 56 8b751c 57 8bf9 8945f4");
  put(0x8e0, "6a00 6a00 51 ff75fc 8bce 53 ff7510 ff750c ff90b0000000 5f 5e 5b 8be5 5d c21c00");
  put(0x900, "6a01 6a00 8b500c 81c120010000 2b5004 6a00 53 8b31 52 6800050000 6a00 6a00 ff5648");
  put(0xa00, "6a01 6a00 8b500c 81c120010000 2b5004 52 6800050000 8b31 6a00 6a00 ff96dc000000");
  const CodePattern::Image m{code.data(), 0x401000, 0x1000, 0x401000, 0x1000};
  const auto twice = [&] { return SilkyBodySig::Find(m).why; };
  Check(!CodePattern::Words(m, 0x12345678).size() && *twice(), "two letter calls, and the scenario's is not the only one: nothing is touched");
  std::fill(code.begin() + 0x700, code.begin() + 0x720, (unsigned char)0xcc);
  const SilkyBodySig::Hit h = SilkyBodySig::Find(m);
  Check(!*h.why && h.letter == 0x401800 && h.said == 0x40110a && h.surface == 0x120 && h.wiped == 0x401a22 && h.blit == BlitAt && h.fill == FillAt && h.over == OverAt, "the routines and numbers are found by their shape");
  put(0x200, "8d45a0 50 56 e800000000 837d0c00 753b"); call(0x205, 0x400);
  Check(*SilkyBodySig::Find(m).why != 0, "two scenario calls that look alike: nothing is touched");
}
int main() {
  Signature();
  Table[BlitAt / 4] = (void *)BlitC; Table[FillAt / 4] = (void *)FillC; Table[OverAt / 4] = (void *)OverC;
  Hit.surface = Surface; Hit.blit = BlitAt; Hit.fill = FillAt; Hit.over = OverAt; Hit.letter = (unsigned)(uintptr_t)&LetterStub;
  Scenario(L'試', 0, 0, &Inner); Said = (uintptr_t)LastReturn; Wipe(&Inner); Begun(); Hit.wiped = (unsigned)(uintptr_t)LastFill;
  Check(MH_Initialize() == MH_OK && Install() && Listen(), "the detour is in");
  Turned(); Say(L"夜の庭だ。"); Begun(); Typed(5);
  Check(View(5) == L"夜の庭だ。" && !Logged("body="), "not asked: the game shows its line, nothing is hidden");
  Page.tick(GetTickCount() + 200); Check(Spoken == "夜の庭だ。", "and the line is read from it");
  Turned(); Say(L"静かな夜、"); Begun(); Typed(5); Page.tick(GetTickCount() + 200);
  Hide = 1; Turn(); Check(View(5) == L"_____" && Logged("body="), "the hide comes on while a line stands: the line leaves the window and the reader has it");
  Logs.clear(); Turned();
  Check(!Logged("cleared="), "the player goes on: until the new line begins the old one stands, the reader's as well as the game's");
  Say(L"庭の夜、"); Say(L"静かだ。", 64);
  Check(!Logged("typing=") && !Logged("cleared="), "the new line is drawn out of sight: the reader still has the old one alone");
  Begun(); Check(Logged("cleared="), "the window is wiped: the old line is gone from the reader before the new one comes");
  Typed(1); Page.tick(GetTickCount() + 200);
  Check(View(4) == L"____" && View(4, 64) == L"____" && Spoken == "庭の夜、\n静かだ。", "the first letter of the new one: the whole message is told, none of it is in the window");
  Check(Logged("body=", "canvas=640,480 size=32 color=ffffe0c0 pen=100,320,36;136,320,36;172,320,36;"), "with its places on the screen, size and colour");
  Typed(4); Hide = 0; Turn();
  Check(View(4) == L"庭の夜、" && View(4, 64) == L"静かだ。" && FontObject[1] == 32, "the hide goes off (Alt+H, MeguLit closed or crashed): the line in the window is whole again");
  Turned(); Say(L"次の庭"); Begun(); Typed(3); Check(View(3) == L"次の庭", "and so are later ones");
  Hide = 1; Turned(); Say(L"庭の夜、"); Begun(); Typed(2); Hide = 0; Turn(); Typed(4, 20, 2);
  Check(View(4) == L"庭の夜、", "switched off in the middle of the typing: whole as well");
  Hide = 1; Turned(); Hide = 0; Turn(); Check(View(4) == L"庭の夜、", "between two lines nothing is lost either");
  Hide = 1; Turned(); Say(L"庭の夜、"); Begun(); Typed(4); Turned(); Hide = 0; Turn(); Check(View(4) == L"庭の夜、", "the canvas behind is wiped, the window still has its line: that line comes back");
  Hide = 1; Turned(); Say(L"庭の夜、"); Begun(); Typed(4); FontObject[1] = 32;
  Menu(L'選', 100, 20, &OtherInner); Check(View(1, 20, OtherBits) == L"選", "a text of a menu, a choice or the history: the game's");
  Turned(); Say(L"月の庭。"); Begun(); Typed(4); Page.tick(GetTickCount() + 200); Logs.clear(); Spoken.clear();
  Wipe(&PastOuter); for (int i = 0; i < 4; i++) Scenario(L"昔の話。"[i], 100 + i * 36, 20, &PastInner);
  Blit(&Log.board, 0, 0, W, High, &PastOuter); Scenario(L'月', 100, 64, &PastInner); Blit(&Log.board, 0, 0, W, High, &PastOuter); Page.tick(GetTickCount() + 200);
  Check(View(4, 20, OtherBits) == L"昔の話。" && View(1, 64, OtherBits) == L"月" && Spoken.empty() && !Logged("body=") && !Logged("typing="), "the history, written by the scenario's routine onto a canvas of its own: the game shows it, the reader does not read it");
  Wipe(&PastOuter); Wipe(&Log.board); Scenario(L'選', 100, 20, &PastInner); Slot<LayPart>(&Log.board, OverAt)(&Log.board, nullptr, 0, 0, W, High, &PastOuter, 0, 0);
  Check(View(1, 20, OtherBits) == L"選", "an option, laid onto its button: the game shows it");
  Message.head.visible = 0; Look(); Message.head.visible = 1; Look(); Page.tick(GetTickCount() + 200);
  Check(View(4) == L"____" && Logged("body=", "text=月の庭。"), "back from the history: the line is on its place again");
  Hide = 0; Turn(); Check(View(4) == L"月の庭。", "and the game has it back when the hide goes off"); Hide = 1;
  Turned(); Say(L"庭\xe000夜"); Begun(); Typed(3); Check(View(3) == L"庭\xe000夜", "a character the reader does not have: the page stays the game's");
  Turned(); Say(L"静かな庭"); FontObject[1] = 12; Scenario(L'に', 100 + 3 * 36 + 2, 8, &Inner); Scenario(L'わ', 100 + 3 * 36 + 16, 8, &Inner); FontObject[1] = 32;
  Logs.clear(); Begun(); Typed(4); Page.tick(GetTickCount() + 200);
  Check(Spoken == "静かな庭" && Logged("ruby=", "at=3 n=1 text=にわ"), "the engine's reading goes to its character, not into the line");
  Logs.clear(); Message.head.opacity = 60.f; Look(); Check(Logged("cleared=") && Logged("window=0"), "the window fades out for a menu: the reader's line goes with it");
  Message.head.visible = 0; Look(); Logs.clear(); Message.head.visible = 1; Message.head.opacity = 255.f; Look(); Page.tick(GetTickCount() + 200);
  Check(Logged("body=", "text=静") && Logged("window=1"), "it comes back as it was: so does the line");
  Turned(); Say(L"続き"); Begun(); Typed(2); Page.tick(GetTickCount() + 200); Logs.clear(); Say(L"だ。", 20, 100 + 2 * 36); Typed(4, 20, 2); Page.tick(GetTickCount() + 200);
  Check(Spoken == "だ。" && !Logged("cleared="), "text added to a page that stands goes on with it");
  host_connected = false; Turned(); Say(L"庭の夜、"); Begun(); Typed(4); Check(View(4) == L"庭の夜、", "nobody listens: the game shows its text");
  return Result();
}

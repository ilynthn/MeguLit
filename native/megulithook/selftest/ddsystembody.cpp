// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on DDSystem (DDSystemBody.h): the real detours on a stand-in engine that does what the engine does. A character is
// rasterised once and its picture is kept; a row is drawn into a picture of its own and copied into the message window in slices. What
// counts is what the window shows. Exit code = failures.
#include "stub/BodyObserver.h"
#include "../DDSystemBody.h"
using namespace DDSystemBody;
enum { Cell = 24, Wide = 20, W = 640, H = 480 };
struct Surface { Picture p{}; std::vector<DWORD> bits; Surface(int w, int h) : bits(w * h) { p.bits = (BYTE *)bits.data(); p.width = w; p.height = h; p.stride = w * 4; } };
static std::map<wchar_t, DWORD> Kept; static int Rasterised = 0;
static BYTE White[3] = {255, 128, 0}; static const BYTE *Colour = White;
// the text layout's draw: every character is one pixel pattern of its own here (its code, in every pixel of its cell)
static void __cdecl DrawC(const int *object, int x, int y, const int *font, const wchar_t *text) {
  if (!Kept.count(*text)) { Kept[*text] = 0xff000000u | *text; Rasterised++; }
  Picture *p = (Picture *)(uintptr_t)object[1];
  for (int j = 0; j < font[1]; j++) for (int i = 0; i < font[6]; i++) if (x + i < p->width && y + j < p->height) ((DWORD *)p->bits)[(y + j) * p->width + x + i] = Kept[*text];
}
static __declspec(naked) void DrawStub() { __asm { nop
  nop
  nop
  nop
  nop
  mov eax, esp
  push dword ptr [eax + 12]
  push dword ptr [eax + 8]
  push dword ptr [eax + 4]
  push edx
  push ecx
  call DrawC
  add esp, 20
  ret } }
static void __cdecl CopyC(Sprite *s, int dx, const Part *p) {
  for (int j = 0; j < p->dh; j++) for (int i = 0; i < p->dw; i++) {
    const DWORD c = ((DWORD *)p->from->bits)[(p->sy + j) * p->from->width + p->sx + i]; if (c >> 24) ((DWORD *)s->picture->bits)[(p->dy + j) * s->picture->width + dx + i] = c; }
}
static __declspec(naked) void CopyStub() { __asm { nop
  nop
  nop
  nop
  nop
  lea eax, [esp + 4]
  push eax
  push edx
  push ecx
  call CopyC
  add esp, 12
  mov eax, 1
  ret } }
static __declspec(naked) void __cdecl CallDraw(const int *, int, int, const int *, const wchar_t *) { __asm { push ebp
  mov ebp, esp
  push dword ptr [ebp + 24]
  push dword ptr [ebp + 20]
  push dword ptr [ebp + 16]
  mov ecx, [ebp + 8]
  mov edx, [ebp + 12]
  call DrawStub
  add esp, 12
  pop ebp
  ret } }
static __declspec(naked) void __cdecl CallCopy(Sprite *, int, Part) { __asm { push ebp
  mov ebp, esp
  push esi
  lea esi, [ebp + 16]
  push dword ptr [esi + 36]
  push dword ptr [esi + 32]
  push dword ptr [esi + 28]
  push dword ptr [esi + 24]
  push dword ptr [esi + 20]
  push dword ptr [esi + 16]
  push dword ptr [esi + 12]
  push dword ptr [esi + 8]
  push dword ptr [esi + 4]
  push dword ptr [esi]
  mov ecx, [ebp + 8]
  mov edx, [ebp + 12]
  call CopyStub
  add esp, 40
  pop esi
  pop ebp
  ret } }
static void(__cdecl *volatile DoDraw)(const int *, int, int, const int *, const wchar_t *) = CallDraw; static void(__cdecl *volatile DoCopy)(Sprite *, int, Part) = CallCopy;

static Surface Screen(W, 160), Other(W, H), Frame(W, 160), Rows1(400, 36), Rows2(400, 36);
static Sprite Message{&Screen.p, 1, {}, 0, 320}, History{&Other.p, 1, {}, 0, 0}; static Sprite *First = &History;
static int ScreenW = W, ScreenH = H; static const int Font[10] = {0, Cell, 0, 0, 0, 0, Wide, 0, Wide, 36}, Small[10] = {0, 10, 0, 0, 0, 0, 10, 0, 10, 36};
static void Text(Surface &row, const wchar_t *line, const wchar_t *reading = nullptr, int over = 0) {
  std::fill(row.bits.begin(), row.bits.end(), 0); const int object[2] = {2, (int)(uintptr_t)&row.p};
  for (int i = 0; line[i]; i++) { const wchar_t one[2] = {line[i], 0}; DoDraw(object, 2 + i * Wide, 12, Font, one); }
  for (int i = 0; reading && reading[i]; i++) { const wchar_t one[2] = {reading[i], 0}; DoDraw(object, 2 + over * Wide + i * 10, 0, Small, one); }
}
static void Clear() { DoCopy(&Message, 100, {40, 440, 100, &Frame.p, 100, 40, 440, 100, 0xff, 0xffffffff}); }
static void Type(Surface &row, int y, int n, int from = 0) { for (int x = from; x < n * Wide + 2; x += 6) DoCopy(&Message, 100 + x, {y, 6, 36, &row.p, x, 0, 6, 36, 0xfe, 0xffffffff}); }
static std::wstring View(Surface &s, int x, int y, int n) { std::wstring out; for (int i = 0; i < n; i++) { const DWORD c = s.bits[(y + 20) * s.p.width + x + 2 + i * Wide + Wide / 2]; out += c == 0xff000001 ? L'_' : (wchar_t)c; } return out; }
static std::string Spoken; static void __cdecl Keep(const char *s) { Spoken = s; }
static bool Listen() { void *was; return MH_CreateHook((void *)&BodyStream::Speak, (void *)Keep, &was) == MH_OK && MH_EnableHook((void *)&BodyStream::Speak) == MH_OK; }
// a function of the real program as it stands in memory, with its numbers
static std::vector<unsigned char> Bytes(const char *hex) { std::vector<unsigned char> b; for (; *hex; hex++) if (*hex != ' ') { b.push_back((unsigned char)std::strtoul(std::string(hex, 2).c_str(), nullptr, 16)); hex++; } return b; }
static void Signature() {
  std::vector<unsigned char> code(0x400, 0xcc);
  const auto put = [&](int at, const char *hex) { const auto b = Bytes(hex); std::copy(b.begin(), b.end(), code.begin() + at); };
  put(0x10, "8b3d14174800 85ff 0f8480020000 84c9 741f ff3578384800 8b1d84234500 ff35a4404b00");
  put(0x80, "a114174800 8b5618 33c9 85c0 740f 90 395018 7f09 8bc8 8b4034 85c0");
  put(0x100, "55 8bec 83ec1c a1b0f14700 33c5 8945fc 53 56 8bf1 57 8b1e 8b7d14 8955e8 85db 7466 85ff 7462 8b4d28 8b452c 84c9 7504 85c0 7954");
  put(0x200, "55 8bec 83ec14 a1b0f14700 33c5 8945fc 8b01 53 8b5d10 57 8b7d0c 83f807 757e 56 8b7104 6aff 8b0e 68ff000000 ff353c574b00 57 53 ff7508 e8b466feff");
  CodePattern::Image m{code.data(), 0x401000, 0x400, 0x401000, 0x400}; DDSystemBodySig::Hit h = DDSystemBodySig::Find(m);
  Check(!*h.why && h.draw == 0x401200 && h.blit == 0x401100 && h.list == 0x481714 && h.width == 0x4b40a4 && h.height == 0x483878, "the routines and numbers are found by their shape");
  put(0x300, "55 8bec 83ec14 a1b0f14700 33c5 8945fc 8b01 53 8b5d10 57 8b7d0c 83f807 757e 56 8b7104 6aff 8b0e 68ff000000 ff353c574b00 57 53 ff7508 e8b466feff");
  Check(*DDSystemBodySig::Find(m).why != 0, "two that look alike: nothing is touched");
}
int main() {
  Signature();
  std::fill(Frame.bits.begin(), Frame.bits.end(), 0xff000001u); Screen.bits = Frame.bits; std::fill(Other.bits.begin(), Other.bits.end(), 0xff000001u); History.next = &Message;
  Hit.list = (unsigned)(uintptr_t)&First; Hit.width = (unsigned)(uintptr_t)&ScreenW; Hit.height = (unsigned)(uintptr_t)&ScreenH; Color = &Colour;
  Check(MH_Initialize() == MH_OK && MH_CreateHook((void *)DrawStub, (void *)DrawGate, &Draw) == MH_OK && MH_CreateHook((void *)CopyStub, (void *)CopyGate, &Copy) == MH_OK && MH_EnableHook(MH_ALL_HOOKS) == MH_OK && Listen(), "the detours are in");
  Clear(); Text(Rows1, L"夜の庭だ。"); Type(Rows1, 40, 5);
  Check(View(Screen, 100, 40, 5) == L"夜の庭だ。" && !Logged("body="), "not asked: the game shows its line, nothing is hidden");
  Hide = 1; Check(View(Screen, 100, 40, 5) == L"夜の庭だ。", "the hide comes on: the line on the screen stays the game's");
  Logs.clear(); Clear(); Text(Rows1, L"庭の夜、"); Text(Rows2, L"静かだ。"); Type(Rows1, 40, 2);
  Check(View(Screen, 100, 40, 4) == L"____" && Logged("typing=", "at=0 canvas=640,480 size=20 color=ffff8000 pen=102,374,20 text=庭") && Logged("typing=", "at=1 canvas=640,480 size=20 color=ffff8000 pen=122,374,20 text=の"), "the next line: not in the window, and each typed character's place is told");
  Type(Rows1, 40, 4, 42); Type(Rows2, 76, 4); Page.tick(GetTickCount() + 150);
  Check(View(Screen, 100, 40, 4) == L"____" && View(Screen, 100, 76, 4) == L"____" && Spoken == "庭の夜、\n静かだ。", "the whole message of two rows is read, none of it is in the window");
  Hide = 0; GiveBack();
  Check(View(Screen, 100, 40, 4) == L"庭の夜、" && View(Screen, 100, 76, 4) == L"静かだ。" && Logged("cleared="), "the hide goes off (Alt+H, MeguLit closed or crashed): the line on the screen is whole again");
  Clear(); Text(Rows1, L"夜の庭の夜、"); Type(Rows1, 40, 6);
  Check(View(Screen, 100, 40, 6) == L"夜の庭の夜、" && Rasterised == 8, "later lines have no holes: the engine's kept characters were never touched");
  Hide = 1; Clear(); Text(Rows1, L"庭の夜、"); Type(Rows1, 40, 2); Hide = 0; GiveBack(); Type(Rows1, 40, 4, 42);
  Check(View(Screen, 100, 40, 4) == L"庭の夜、", "switched off in the middle of the typing: whole as well");
  Hide = 1; Text(Rows2, L"庭の夜、"); DoCopy(&History, 10, {10, 400, 36, &Rows2.p, 0, 0, 400, 36, 0xff, 0});
  Check(View(Other, 10, 10, 4) == L"庭の夜、", "the history, copied whole into another sprite, stays the game's");
  Clear(); Text(Rows1, L"庭\xe000夜"); Type(Rows1, 40, 3); Check(View(Screen, 100, 40, 3) == L"庭\xe000夜", "a character the reader does not have: the page stays the game's");
  Clear(); Text(Rows1, L"庭の夜、"); Text(Rows2, L"だ\xe000"); Type(Rows1, 40, 4); Type(Rows2, 76, 2);
  Check(View(Screen, 100, 40, 4) == L"庭の夜、" && View(Screen, 100, 76, 2) == L"だ\xe000", "also when it comes in the second row");
  Logs.clear(); Clear(); Text(Rows1, L"静かな庭", L"にわ", 3); Type(Rows1, 40, 4); Page.tick(GetTickCount() + 150);
  Check(Spoken == "静かな庭" && Logged("ruby=", "at=3 n=1 text=にわ"), "the engine's reading goes to its character, not into the line");
  Logs.clear(); Message.visible = 0; Look(); Check(Logged("cleared="), "the window put away: the reader's line goes with it");
  Hide = 0; Whole = false; GiveBack(); Check(!Whole && View(Screen, 100, 40, 4) == L"____", "switched off meanwhile: owed until the window is back");
  Message.visible = 1; Look(); GiveBack(); Check(Whole && View(Screen, 100, 40, 4) == L"静かな庭", "then the game's line is whole");
  host_connected = false; Hide = 1; Clear(); Text(Rows1, L"庭の夜、"); Type(Rows1, 40, 4); Check(View(Screen, 100, 40, 4) == L"庭の夜、", "nobody listens: the game shows its text");
  return Result();
}

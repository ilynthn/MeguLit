// SPDX-License-Identifier: GPL-3.0-or-later
// HorkEye: the shape of the string draw (HorkEyeText.h), and the real detour (HorkEyeBody.h) on a stand-in string object. Exit code = failures.
#include "stub/BodyObserver.h"
#include "../HorkEyeBody.h"
static int Drew = 0;
static __declspec(noinline) void __fastcall Fake(BYTE *self, void *) { if (*(int *)(self + HorkEyeBody::Hit.count)) Drew++; }
struct Text {
  BYTE body[0x100] = {}; WORD codes[32] = {}; float quad[32][28] = {}; float *quads[32];
  Text(int letter) { BYTE *c = body + 0x80; for (int i = 0; i < 32; i++) quads[i] = quad[i]; *(void **)(c - 0x64) = codes; *(void **)(c - 0x20) = quads; *(int *)(c - 0x4c) = letter; *(int *)(c - 0x3c) = 2; *(int *)(c - 0x44) = 1; }
  int &count() { return *(int *)(body + 0x80); } int &shown() { return *(int *)(body + 0x84); }
  void put(WORD c, float x, float y) { const int i = count()++; codes[i] = c; quad[i][0] = x - 3.5f; quad[i][1] = y - 3.5f; shown() = count(); }
};
static HRESULT __stdcall Params(void *, D3DPRESENT_PARAMETERS *p) { p->BackBufferWidth = 1920; p->BackBufferHeight = 1080; return 0; } // the screen, not what the game draws to
static HRESULT __stdcall Desc(void *, D3DSURFACE_DESC *p) { p->Width = 1280; p->Height = 720; return 0; }
static ULONG __stdcall Free(void *) { return 0; }
static void *ChainTable[10] = {nullptr, nullptr, (void *)Free, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, (void *)Params}, *Chain = ChainTable;
static void *TargetTable[14] = {nullptr, nullptr, (void *)Free, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, nullptr, (void *)Desc}, *Surface = TargetTable;
static HRESULT __stdcall Target(void *, DWORD, void **s) { *s = &Surface; return 0; }
static HRESULT __stdcall Swap(void *, UINT, void **c) { *c = &Chain; return 0; }
// a character's picture: a letter of two pixels of edge and one of shadow, white at the top and paler to the foot
static DWORD Pixels[32][32]; static HRESULT Locked = 0;
static D3DRESOURCETYPE __stdcall Kind(void *) { return D3DRTYPE_TEXTURE; }
static HRESULT __stdcall Level(void *, UINT, D3DSURFACE_DESC *p) { p->Format = D3DFMT_A8R8G8B8; p->Width = p->Height = 32; return 0; }
static HRESULT __stdcall Open(void *, UINT, D3DLOCKED_RECT *r, const RECT *, DWORD) { r->Pitch = 128; r->pBits = Pixels; return Locked; }
static HRESULT __stdcall Close(void *, UINT) { return 0; }
static void *PictureTable[22] = {}, *Letter = PictureTable;
static void Paint(DWORD foot) {
  memset(Pixels, 0, sizeof Pixels); for (int y = 2; y < 30; y++) for (int x = 8; x < 24; x++) Pixels[y][x] = 0xff102040;
  for (int y = 4; y < 27; y++) for (int x = 10; x < 21; x++) Pixels[y][x] = y < 10 ? 0xffffffff : foot;
}
static void *DeviceTable[40] = {}, *Device = DeviceTable, *DeviceAt = &Device;
static void Shape() {
  static BYTE code[0x400]; memset(code, 0x90, sizeof code);
  auto hex = [&](int at, const char *s) { for (; *s; s++) if (*s != ' ') { code[at++] = (BYTE)strtoul(std::string(s, 2).c_str(), nullptr, 16); s++; } };
  hex(0x100, "57 8B F9 83 BF 7C 8F 09 00 00 0F 84 02 01 00 00 A1 14 C6 7C 00 56 6A 00 50 8B 10 FF 92 AC 01 00 00");
  hex(0x1bf, "39 B7 80 8F 09 00 7E 4A"); hex(0x1d0, "8B 87 2C 8F 09 00 8B 0D 14 C6 7C 00 FF 34 B0"); hex(0x1ea, "8B 87 5C 8F 09 00 8B 0D 14 C6 7C 00 6A 1C FF 34 B0");
  hex(0x300, "B9 D8 5B 86 00 E8 F6 FD FF FF B9 38 7B 99 00 E8 EC FD FF FF");
  const CodePattern::Image m{code, 0x400000, sizeof code, 0x400000, sizeof code}; HorkEyeText::Hit h = HorkEyeText::Find(m);
  Check(h.draw == 0x400100 && h.line == 0x865bd8 && h.ruby == 0x997b38 && h.count == 0x98f7c && h.device == 0x7cc614, "the draw, the message and its readings are found");
  code[0x1c1] = 0x84; Check(!HorkEyeText::Find(m).draw, "an object laid out in another way is left alone");
}
int main() {
  Shape(); DeviceTable[14] = (void *)Swap; DeviceTable[38] = (void *)Target; MH_Initialize();
  using namespace HorkEyeBody; Text line(24), ruby(10), other(24);
  Hit = {(unsigned)(uintptr_t)&Fake, (unsigned)(uintptr_t)&DeviceAt, 0x80, (unsigned)(uintptr_t)line.body, (unsigned)(uintptr_t)ruby.body}; Check(Install(), "hooked");
  void (__fastcall *volatile draw)(BYTE *, void *) = Fake; auto frame = [&] { Drew = 0; draw(line.body, nullptr); draw(ruby.body, nullptr); };
  line.put(0x8d61, 100, 500); line.put(0x8edf, 126, 500); line.put(0x82cd, 178, 500); other.put(0x82cd, 10, 10); // 江射 (a space) は
  ruby.put(0x82a6, 105, 488); ruby.put(0x82b5, 125, 488);
  frame(); Check(Drew == 2, "not asked for: the game draws its own line");
  Hide = 1; frame(); Check(Drew == 0, "asked for: neither the line nor its readings are drawn");
  Drew = 0; draw(other.body, nullptr); Check(Drew == 1, "every other string stays the game's");
  frame(); Sleep(100); Tick(GetTickCount()); Check(Logged("body=", "canvas=1280,720 size=24") && Logged("body=", "100,500,24;126,500,24;150,500,28;178,500,24"), "each character is said with its place, the space too");
  Check(Logged("ruby=", "at=0 n=2 text=\xE3\x81\x88\xE3\x81\x97"), "the reading is said over its kanji");
  Hide = 0; frame(); Check(Drew == 2 && Logged("cleared="), "the hide goes off: the same line is back in the next frame");
  Hide = 1; frame(); Logs.clear(); Gone.drawn -= 200; Tick(GetTickCount()); Check(Logged("cleared="), "the window is put away: the reader's line goes too");
  auto pump = [] { MSG m; PeekMessageW(&m, nullptr, 0, 0, PM_NOREMOVE); };
  pump(); frame(); Logs.clear(); Sleep(300); Tick(GetTickCount()); pump(); frame(); Check(!Logged("cleared="), "the game stands still for a moment, its main loop too: the line stays");
  for (int i = 0; i < 16; i++) { pump(); Sleep(20); } Tick(GetTickCount()); Check(Logged("cleared="), "the main loop goes on without the message: the line goes");
  line.count() = line.shown() = 0; frame(); Sleep(60); frame(); Logs.clear(); line.put(0x8d61, 100, 500); line.put(0x8edf, 126, 500); for (int i = 0; i < 2; i++) *(unsigned *)&line.quad[i][4] = 0xffd8c8ff;
  frame(); Sleep(100); frame(); Tick(GetTickCount()); Check(Logged("body=", "color=ffd8c8ff"), "a sentence read before is written in another colour: it is said");
  PictureTable[10] = (void *)Kind; PictureTable[17] = (void *)Level; PictureTable[19] = (void *)Open; PictureTable[20] = (void *)Close; void *pictures[32]; for (void *&p : pictures) p = &Letter; *(void **)(line.body + 0x80 - 0x50) = pictures;
  auto again = [&](DWORD foot, WORD c) { line.count() = line.shown() = 0; frame(); Sleep(60); frame(); Logs.clear(); Paint(foot); line.put(0x8d61, 100, 500); line.put(c, 126, 500); for (int i = 0; i < 2; i++) *(unsigned *)&line.quad[i][4] = 0xffffffff; frame(); Sleep(100); frame(); Tick(GetTickCount()); };
  again(0xffd4d8e8, 0x8edf); Check(Logged("body=", "color=ffd4d8e8"), "the colour is in the characters' pictures: the letter's own, not its edge's");
  again(0xffffffff, 0x82cd); Check(Logged("body=", "color=-"), "the next sentence is white, as one with no colour to tell");
  Locked = E_FAIL; again(0xffd4d8e8, 0x8edf); Check(Logged("body=", "color=-"), "a picture that cannot be read says nothing"); Locked = 0;
  line.put(0xf040, 204, 500); frame(); Check(Drew >= 1, "a character the reader does not have: the line stays the game's");
  return Result();
}

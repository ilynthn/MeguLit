// SPDX-License-Identifier: GPL-3.0-or-later
/* AliceSoft System4 observer (AliceDrawSig.h, AliceDraw.h), 32-bit, no game:
   1. the control file: aliceText / aliceHide and the two "#alice" lines; an incomplete line asks for nothing;
   2. a library's routine found by the library's name in a synthetic image, refused when the function count differs or
      the name leads to two routines;
   3. which drawn text is the message's: in order, blanks passed over, a piece that was never drawn dropped, a page drawn
      again, any other text refused;
   4. the gates on a stand-in parts library: a message character is placed and reported; hidden, it is kept at alpha 0
      while the script is answered the alpha it set; a button's part is never touched; showing the game's text again and
      switching off give every part its alpha back;
   5. a stand-in SACT library: the first message string is held back before MeguLit has a line, stays held once it has, and
      is drawn into its sprite as the game asked when no line comes or the user wants the game's text;
   6. a stand-in message window of the 2018 generation: the class tables by name, a character where the draw call's matrix puts
      it, ruby passed over, the draw call's alpha 0 only while hidden, a page that grows, a new page, a window drawn no more.
   7. a stand-in sprite library of 2007 to 2010; 8. the CharSprite functions of the exes of 2010 to 2012: found by name, the
      character's own square out of the font's line, a sprite the script lets go; MeguLit ended from outside, its file left behind.
   In 4 to 6 also a choice: a text the script names as one is told with its place while it is on the screen, and never touched.
   Exit code = failures. */
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <map>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
namespace Msg { void Log(const char *f, ...) { char b[1400]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); } }
namespace Util { bool CheckFile(const wchar_t *) { return true; } }
bool host_connected = true;
#include "../AliceDraw.h"
using namespace AliceDrawSig;

static int Failures = 0, Checks = 0;
static void Check(bool ok, const std::string &what) { Checks++; if (!ok) { printf("FAIL %s\n", what.c_str()); Failures++; } }
static bool Logged(const char *part) { for (auto &l : Logs) if (l.find(part) != std::string::npos) return true; return false; }

static const char Yes[] = "\x82\xcd\x82\xa2", YesUtf8[] = "text=\xe3\x81\xaf\xe3\x81\x84";   // はい, a caption

// ---- 2. a synthetic image ----
static void Put32(std::vector<uint8_t> &b, size_t at, uint32_t v) { memcpy(&b[at], &v, 4); }
struct Image { std::vector<uint8_t> code, data; uint32_t codeVa = 0x401000, dataVa = 0x500000; };
// a library routine at `at` with `count` functions; long: cmp eax,imm32, else cmp eax,imm8
static void Routine(Image &m, size_t at, int count, bool frame, int pushes = 0, int slot = -1)
{
  size_t i = at;
  for (int k = 0; k < pushes; k++) m.code[i++] = (uint8_t)(0x51 + k);
  if (pushes) { const uint8_t p[] = {0x8b, 0x44, 0x24, (uint8_t)(slot < 0 ? 4 + 4 * pushes : slot)}; memcpy(&m.code[i], p, sizeof p); i += sizeof p; }
  else if (frame) { const uint8_t p[] = {0x55, 0x8b, 0xec, 0x8b, 0x45, 0x08}; memcpy(&m.code[i], p, sizeof p); i += sizeof p; }
  else { const uint8_t p[] = {0x8b, 0x44, 0x24, 0x04}; memcpy(&m.code[i], p, sizeof p); i += sizeof p; }
  if (count > 128) { m.code[i++] = 0x3d; Put32(m.code, i, (uint32_t)count - 1); i += 4; }
  else { m.code[i++] = 0x83; m.code[i++] = 0xf8; m.code[i++] = (uint8_t)(count - 1); }
  m.code[i++] = 0x0f; m.code[i++] = 0x87; Put32(m.code, i, 0x100); i += 4;
  m.code[i++] = 0xff; m.code[i++] = 0x24; m.code[i++] = 0x85; Put32(m.code, i, 0x480000);
}
// `mov edx, offset name ; ... ; mov eax, offset routine ; ret` at `at`
static void Resolver(Image &m, size_t at, uint32_t name, uint32_t routine)
{
  m.code[at] = 0xba; Put32(m.code, at + 1, name);
  const uint8_t mid[] = {0x8b, 0xce, 0xe8, 0x10, 0x00, 0x00, 0x00, 0x84, 0xc0, 0x74, 0x07};
  memcpy(&m.code[at + 5], mid, sizeof mid);
  m.code[at + 16] = 0xb8; Put32(m.code, at + 17, routine);
  m.code[at + 21] = 0x5e; m.code[at + 22] = 0xc3;
}
static uint32_t Name(Image &m, size_t at, const char *name) { memcpy(&m.data[at], name, strlen(name)); return m.dataVa + (uint32_t)at; }
static uint32_t Found(const Image &m, const char *name, int count)
{
  const Seg code = {m.codeVa, m.code.data(), (uint32_t)m.code.size()}, data = {m.dataVa, m.data.data(), (uint32_t)m.data.size()};
  return FindCall(&code, 1, data, name, count);
}

// ---- 4. a stand-in parts library ----
struct Text { virtual const char *Get() { return p; } const char *p; };
static std::map<int, int> Alpha;                         // what the "engine" holds
static std::map<int, std::string> Shown;
static std::vector<int> Released;
static int PlaceX = 100;
static std::map<int, bool> Hidden;                       // a message window: its picture 9000 and the mark 9001 beside the text
static std::map<int, int> Kept;                          // the alphas of the last scene the game wrote down
static bool __cdecl FakeParts(int fn, void **argv, void *ret)
{
  if (fn == 557 || fn == 558 || fn == 561) { Kept = Alpha; return true; }
  const int id = (int)(intptr_t)argv[0];
  if (id == 9000 || id == 9001)
    switch (fn)
    {
    case 90: *(float *)ret = id == 9000 ? 60.0f : 200.0f; return true;
    case 91: *(float *)ret = id == 9000 ? 540.0f : 560.0f; return true;
    case 100: *(int *)ret = id == 9000 ? 700 : 20; return true;
    case 101: *(int *)ret = id == 9000 ? 180 : 20; return true;
    }
  switch (fn)
  {
  case 102: Hidden[id] = !argv[1]; return true;
  case 103: *(int *)ret = !Hidden[id]; return true;
  case 152: *(int *)ret = 8000; return true;
  case 409: Shown[id] = ((Text *)argv[1])->Get(); if (!Alpha.count(id)) Alpha[id] = 255; *(int *)ret = 1; return true;
  case 106: Alpha[id] = (int)(intptr_t)argv[1]; return true;
  case 107: *(int *)ret = Alpha[id]; return true;
  case 0: Released.push_back(id); Alpha.erase(id); Shown.erase(id); return true;
  case 90: *(float *)ret = (float)(PlaceX + (id >= 6000 ? id % 100 : id - 5000) * 28); return true;
  case 91: *(float *)ret = id < 6000 ? 560.0f : (float)((id < 7000 ? 560 : 40) + id % 1000 / 100 * 36); return true;   // 6000: rows of a message; 7000: rows from the top of the screen
  case 100: *(int *)ret = Alpha.count(id) ? 28 : 0; return true;
  case 101: *(int *)ret = Alpha.count(id) ? 30 : 0; return true;
  }
  return true;
}
static std::vector<std::string> Logged2;
static bool __cdecl FakeLog(int fn, void **argv, void *) { if (fn == 1) Logged2.push_back(((Text *)argv[0])->Get()); return true; }
static bool Parts(int fn, int a, intptr_t b = 0, intptr_t c = 0, int *ret = nullptr)
{
  void *argv[4] = {(void *)(intptr_t)a, (void *)b, (void *)c, nullptr};
  int r = 0;
  const bool ok = AliceDraw::Gate<K_PARTS>(fn, argv, ret ? ret : &r);
  return ok;
}
static void Say(const char *text) { Text t; t.p = text; void *argv[2] = {&t, (void *)(intptr_t)0}; int r = 0; AliceDraw::Gate<K_LOG>(1, argv, &r); }
static void Draw(int id, const char *text) { Text t; t.p = text; Parts(409, id, (intptr_t)&t, 1); }
static void Frames(int n) { for (int i = 0; i < n; i++) { Sleep(20); int r = 0; Parts(107, 1, 0, 0, &r); } }

// the message routine and the menu routine of a System 3.x game, each over the shared helpers that draw one character
static HDC PenDc;
__declspec(noinline) static int Byte2(int x, int y, const char *s) { const int r = AliceDraw::Gdi::OnTextOut(PenDc, x, y, s, s[1] ? 2 : 1); return r + 1; }
__declspec(noinline) static int Style(int x, int y, const char *s) { return Byte2(x, y, s) + 1; }
__declspec(noinline) static int MessageChar(int x, int y, const char *s) { return Style(x, y, s) + 2; }
__declspec(noinline) static int MenuChar(int x, int y, const char *s) { return Style(x, y, s) + 3; }

// ---- 5. a stand-in SACT library: a sprite is the text drawn into it and where its pen stands ----
struct FontValues { virtual int A() { return 0; } virtual int B() { return 0; } virtual int C() { return 0; } virtual int *Get(int) { return v; } int v[13]; };
struct Sprite { int x = 0, y = 0; std::string ink; std::vector<int> font; };
static std::map<int, Sprite> Sprites;
static int SprX(int sp) { return Sprites[sp].x; }
static int SprY(int sp) { return Sprites[sp].y; }
static int SprLeft(int) { return 40; }
static int SprTop(int) { return 300; }
static int SprPos(int sp, void *x, void *y) { Sprites[sp].x = (int)(intptr_t)x; Sprites[sp].y = (int)(intptr_t)y; return 1; }
static int SprClear(int sp) { Sprites[sp] = Sprite(); return 1; }
static int SprFrame() { return 1; }
static int SprLog(int, void *) { return 1; }
static Sprite *Drawing;
static int AsksMore = 0;   // 1: this build also asks the font's second function; 2: it fails halfway through a string
static int SprDraw(int sp, void *text, void *font)
{
  const char *s = AliceDraw::Str(text); const int *v = AliceDraw::Sact::FontValues(font);
  Drawing = &Sprites[sp]; Drawing->font.assign(v, v + 13);
  if (AsksMore == 1) ((FontValues *)font)->B();
  for (int n = 0; *s; s += 2) { if (AsksMore == 2 && n++) RaiseException(0xE0000001, 0, 0, nullptr); Drawing->ink.append(s, 2); Drawing->x += v[3]; }   // glyphs kept from before: no GDI call to be seen
  return 1;
}

// ---- 7. a stand-in sprite library of 2007 to 2010 (section 4's sprites, by name) ----
void (*MeguLitVmMessage)(const char *, size_t) = nullptr;
volatile LONG MeguLitVmHooked = 0;
static FARPROC TextHookAt = nullptr; static int (__cdecl *TextHookNext)(int, void *) = nullptr; static int TextHookSaw = 0;   // LunaHook's hook on the sprite call
static int __cdecl TextHookGate(int sp, void *t) { TextHookSaw++; return TextHookNext(sp, t); }
void RemoveHook(uint64_t addr, int) { if (TextHookAt && addr == (uintptr_t)TextHookAt) { MH_DisableHook((void *)TextHookAt); MH_RemoveHook((void *)TextHookAt); TextHookAt = nullptr; } }
static int Role2(int fn, int a, int b = 0) { void *argv[4] = {(void *)(intptr_t)a, (void *)(intptr_t)b, nullptr, nullptr}; union { int i; float f; } r; r.i = 0; FakeParts(fn, argv, &r); return fn == 90 || fn == 91 ? (int)r.f : r.i; }
static int S7Text(int sp, void *t) { return Role2(409, sp, (int)(intptr_t)t); }
static std::map<int, int> DashWide;   // what a line drawn for dashes was given, where the places leave room for it (6000 on)
static int S7Dash(int sp, int w, int) { if (sp >= 6000) DashWide[sp] = w; if (!Alpha.count(sp)) Alpha[sp] = 255; return 1; }
static int S7SetRate(int sp, int v) { Role2(106, sp, v); return 1; }
static int S7Rate(int sp) { return Role2(107, sp); }
static int S7Delete(int sp) { Role2(0, sp); return 1; }
static int S7All() { Alpha.clear(); Shown.clear(); return 1; }
static int S7X(int sp) { return Role2(90, sp); }
static int S7Y(int sp) { return Role2(91, sp); }
static int S7W(int sp) { if (DashWide.count(sp)) return DashWide[sp]; return Role2(100, sp); }
static int S7H(int sp) { return Role2(101, sp); }
static int S7Frame() { return 1; }
struct Layer { int z; bool show, alpha; int at; };   // `at`: what its alpha map says everywhere
static std::map<int, Layer> Layers;
static int S7Count() { return (int)Layers.size(); }
static int S7Using(int sp) { return Layers.count(sp) != 0; }
static int S7Show(int sp) { return Layers[sp].show; }
static int S7Z(int sp) { return Layers[sp].z; }
static int S7Method(int) { return 0; }
static int S7HasAlpha(int sp) { return Layers[sp].alpha; }
static int S7AlphaAt(int sp, int, int) { return Layers[sp].at; }
static int S7PageX(int sp) { return sp == 9000 ? 0 : S7X(sp); }
static int S7PageY(int sp) { return sp == 9000 ? 0 : S7Y(sp); }
static int S7PageW(int sp) { return sp == 9000 ? 800 : S7W(sp); }
static int S7PageH(int sp) { return sp == 9000 ? 600 : S7H(sp); }
static int S7PageRate(int sp) { return sp == 9000 ? 255 : S7Rate(sp); }
static void CoverCalls(bool on)
{
  namespace C = AliceDraw::Covers;
  C::Using = S7Using; C::Show = S7Show; C::Z = S7Z; C::Method = S7Method; C::ExistAlpha = S7HasAlpha; C::AlphaAt = S7AlphaAt;
  C::X = S7PageX; C::Y = S7PageY; C::W = S7PageW; C::H = S7PageH; C::Rate = S7PageRate; C::Count = on ? S7Count : nullptr;
}

// ---- 6. a stand-in message window of the 2018 generation ----
struct Raw { uint8_t b[0x220] = {}; void Set(size_t at, const void *p) { memcpy(b + at, &p, 4); } void Int(size_t at, int v) { memcpy(b + at, &v, 4); } };
struct Run2 { Raw r; std::vector<Raw *> glyphs; std::string text; };
static std::vector<Run2 *> List;
static Raw Text2, Frame2, State2, Holder2, Window2, Call2;
static std::vector<int> Alphas;
static void __cdecl SeenGlyph(const uint8_t *param) { Alphas.push_back(*(const int *)(param + 0xa4)); }
static __declspec(naked) void EngineGlyph() { __asm { mov eax, [esp + 8] } __asm { push eax } __asm { call SeenGlyph } __asm { add esp, 4 } __asm { ret 0x14 } }
static void GlyphCall(const void *glyph, const void *param, float x, float y)
{
  __asm
  {
    movss xmm3, x
    push 0
    push 0
    push y
    push param
    push glyph
    call AliceDraw::View::OnGlyph
  }
}
static void SetRuns(const std::vector<std::string> &texts)
{
  List.clear();
  static Raw image;
  for (auto &t : texts)
  {
    Run2 *run = new Run2; run->text = t; run->text.reserve(32);
    memset(run->r.b, 0, sizeof run->r.b);
    run->r.Set(4, run->text.c_str()); run->r.Int(0x14, (int)t.size()); run->r.Int(0x18, 32);
    if (t != "\n") for (size_t i = 0; i < t.size(); i += 2) { Raw *g = new Raw; g->Set(0, &image); g->b[0x16] = 1; g->Int(0x2c, 24); g->Int(0x30, 26); run->glyphs.push_back(g); }
    run->r.Set(0xb4, run->glyphs.data()); run->r.Set(0xb8, run->glyphs.data() + run->glyphs.size());
    List.push_back(run);
  }
  Text2.Set(0x9c, List.data()); Text2.Set(0xa0, List.data() + List.size());
}
static int __fastcall EngineDraw(uint8_t *, void *, uint8_t *param)
{
  static Raw ruby;
  volatile float x = 0, y = 0;   // the calls below use the registers the compiler would keep them in
  for (auto *run : List)
  {
    if (run->text == "\n") { x = 0; y += 30; continue; }
    for (auto *g : run->glyphs) { GlyphCall(g, param, x, y); GlyphCall(&ruby, param, x, y - 10); x += 25; }
  }
  return 1;
}
static int __fastcall EngineUpdate(uint8_t *, void *, int, int, int, int) { return 1; }

// ---- 8. the CharSprite functions of 2010 to 2012 (section 4's sprites) ----
struct Values { virtual int A() { return 0; } virtual int B() { return 0; } virtual int C() { return 0; } virtual void *Get(int i) { return p[i]; } void *p[5]; };
static int C8Descent(int *v) { *v = 6; return 1; }
static int C8Width(void *t, int *v) { const char *s = ((Text *)t)->Get(); *v = s[1] ? 33 : 15; return 1; }
static void C8Char(int id, void *t, void *) { Role2(409, id, (int)(intptr_t)t); }
static void C8Pos(int, int, int) {}
static void C8Rate(int id, int v) { Role2(106, id, v); }
static std::map<int, int> C8Up;
static void C8Show(int id, int v) { C8Up[id] = v; }
static int C8Clear() { return 1; }
static int C8Saved = -1;
static int C8Save(int) { C8Saved = Alpha[1]; return 1; }
static void C8Add(void *) {}

int main()
{
  /* 1. control file */
  {
    const char *full = "#cfg roles=0 embed=0 zh=1 aliceText=1 aliceHide=1\r\n"
                       "#alice parts PartsEngine n=563 text=409 alpha=106 getalpha=107 release=0 x=90f y=91f w=100 h=101\r\n"
                       "#alice log AnteaterADVEngine n=20 add=1\r\n";
    Control c;
    Check(ParseControl(full, strlen(full), c) && c.on && c.hide && !c.trace, "aliceText and aliceHide are read");
    Check(c.lib[K_PARTS].set && !strcmp(c.lib[K_PARTS].name, "PartsEngine") && c.lib[K_PARTS].count == 563, "the parts library");
    Check(c.lib[K_PARTS].fn[R_TEXT] == 409 && c.lib[K_PARTS].fn[R_ALPHA] == 106 && c.lib[K_PARTS].fn[R_GETALPHA] == 107 && c.lib[K_PARTS].fn[R_RELEASE] == 0, "its function numbers");
    Check(c.lib[K_PARTS].fn[R_X] == 90 && c.lib[K_PARTS].real[R_X] && c.lib[K_PARTS].real[R_Y] && !c.lib[K_PARTS].real[R_W] && c.lib[K_PARTS].fn[R_H] == 101, "which answers are floats");
    Check(c.lib[K_LOG].set && !strcmp(c.lib[K_LOG].name, "AnteaterADVEngine") && c.lib[K_LOG].fn[R_ADD] == 1, "the log library");
    const char *off = "#cfg roles=0 embed=0 zh=1\r\n#alice log AnteaterADVEngine n=20 add=1\r\n";
    Check(ParseControl(off, strlen(off), c) && !c.on && !c.hide, "a control file without aliceText asks for nothing");
    const char *partial = "#cfg roles=0 aliceText=1\r\n#alice parts PartsEngine n=563 text=409 alpha=106\r\n#alice log AnteaterADVEngine n=20 add=20\r\n";
    Check(ParseControl(partial, strlen(partial), c) && c.on && !c.lib[K_PARTS].set && !c.lib[K_LOG].set, "a library line without every function, or with a number past the count, is not taken");
    const char *none = "#alice log AnteaterADVEngine n=20 add=1\r\n";
    Check(!ParseControl(none, strlen(none), c) && !c.lib[K_LOG].set, "no #cfg line: nothing");
    const char *similar = "#cfg roles=0 aliceText=10 aliceHide=11\r\n";
    Check(ParseControl(similar, strlen(similar), c) && !c.on && !c.hide, "a longer value is not the switch");
    char choices[80]; sprintf_s(choices, "#cfg aliceText=1\r\n#alice choices %04x0001\r\n", CaptionHash((const uint8_t *)Yes, 4));
    Check(!IsCaption(Yes, 4) && ParseControl(choices, strlen(choices), c) && IsCaption(Yes, 4), "the captions of the game's choices");
    Check(IsCaption("\x81\x40\x82\xcd\x82\xa2 ", 7) && !IsCaption("\x82\xcd", 2) && !IsCaption("\x81\x40", 2) && !IsCaption("", 0), "with its indent, and only whole");
  }
  /* 2. the routine by the library's name */
  {
    Image m; m.code.assign(0x4000, 0xcc); m.data.assign(0x1000, 0);
    const uint32_t parts = Name(m, 0x10, "PartsEngine"), log = Name(m, 0x40, "AnteaterADVEngine"), twice = Name(m, 0x80, "SealEngine");
    Name(m, 0xc0, "PartsEngineEx");
    Routine(m, 0x1000, 563, true); Routine(m, 0x1100, 20, false); Routine(m, 0x1200, 336, true); Routine(m, 0x1300, 336, true);
    Resolver(m, 0x100, parts, m.codeVa + 0x1000); Resolver(m, 0x140, log, m.codeVa + 0x1100);
    Resolver(m, 0x180, twice, m.codeVa + 0x1200); Resolver(m, 0x1c0, twice, m.codeVa + 0x1300);
    Check(Found(m, "PartsEngine", 563) == m.codeVa + 0x1000, "the parts routine (frame pointer, 32-bit compare)");
    Check(Found(m, "AnteaterADVEngine", 20) == m.codeVa + 0x1100, "the log routine (no frame, 8-bit compare)");
    Check(Found(m, "PartsEngine", 562) == 0, "another function count is another build of the library: refused");
    Check(Found(m, "SealEngine", 336) == 0, "a name that leads to two routines: refused");
    Check(Found(m, "TapirEngine", 464) == 0, "a library the image does not name");
    Check(Found(m, "PartsEngineEx", 563) == 0, "a longer name is another library");
    const uint32_t pushed = Name(m, 0x100, "GUIEngine"), second = Name(m, 0x140, "AnteaterADVLogList");
    Routine(m, 0x1400, 365, false, 1); Routine(m, 0x1500, 15, false, 1, 12);
    Resolver(m, 0x200, pushed, m.codeVa + 0x1400); Resolver(m, 0x240, second, m.codeVa + 0x1500);
    Check(Found(m, "GUIEngine", 365) == m.codeVa + 0x1400, "the number read after the routine saved a register");
    Check(Found(m, "AnteaterADVLogList", 15) == 0, "a routine that switches on its second argument is another interface: refused");
  }
  /* 3. which text is the message's */
  {
    Queue q = {};
    const char *a = "\x81\x75\x82\xa0\x81\x40\x82\xa2\n\x82\xa4\x81\x76"; // 「あ　い\nう」
    const unsigned first = Push(q, (const uint8_t *)a, (int)strlen(a), 0);
    unsigned m = 0; int i = -1;
    Check(Take(q, (const uint8_t *)"\x81\x75", 2, &m, &i) && m == first && i == 0, "the first character");
    Check(!Take(q, (const uint8_t *)"\x82\xa2", 2, &m, &i), "a character out of order is not the message's");
    Check(Take(q, (const uint8_t *)"\x82\xa0", 2, &m, &i) && i == 1, "the next one");
    Check(Take(q, (const uint8_t *)"\x82\xa2", 2, &m, &i) && i == 2, "the full-width blank between them is passed over");
    Check(Take(q, (const uint8_t *)"\x82\xa4\x81\x76", 4, &m, &i) && i == 3, "a line break is passed over; two characters in one part");
    Check(!Take(q, (const uint8_t *)"OK", 2, &m, &i), "a button's label");
    const unsigned second = Push(q, (const uint8_t *)"\x82\xa9", 2, 0), third = Push(q, (const uint8_t *)"\x82\xab\x82\xad", 4, 0);
    Check(Take(q, (const uint8_t *)"\x82\xab", 2, &m, &i) && m == third && i == 0 && second != third, "a piece that was never drawn is dropped for the one being drawn");
    Check(Take(q, (const uint8_t *)"\x82\xad", 2, &m, &i) && m == third && i == 1, "and its next character follows");
    Check(Take(q, (const uint8_t *)"\x82\xab", 2, &m, &i) && m == third && i == 0, "the page drawn again starts the piece over");
    Check(!Take(q, (const uint8_t *)"\x81\x40", 2, &m, &i), "a blank part is nobody's");
  }
  /* 4. the gates */
  {
    InitializeCriticalSection(&AliceDraw::Lock);
    Control c;
    const char *full = "#cfg aliceText=1\r\n#alice parts PartsEngine n=563 text=409 alpha=106 getalpha=107 release=0 x=90f y=91f w=100 h=101 font=276 ink=279 save=557 saveback=558 saveone=561 back=560 backend=552\r\n#alice log AnteaterADVEngine n=20 add=1\r\n";
    ParseControl(full, strlen(full), c);
    AliceDraw::H[K_PARTS].lib = c.lib[K_PARTS]; AliceDraw::H[K_PARTS].orig = FakeParts;
    AliceDraw::H[K_LOG].lib = c.lib[K_LOG]; AliceDraw::H[K_LOG].orig = FakeLog;
    InterlockedExchange(&AliceDraw::Installed, 1);

    // learning mode switched on again, or MeguLit started again, while the game runs: the new reader has heard nothing yet
    {
      Control r{}; const char *again = "#cfg roles=0 aliceReader=41 aliceText=1\r\n";
      Check(ParseControl(again, strlen(again), r) && r.on && r.reader == 41, "the session's number is read");
      Check(AliceDraw::Welcome(r), "the first reader is taken at once");
      AliceDraw::State("ToMe_DRAWRUN engine=alicesoft on: %s", "test");
      InterlockedExchange(&AliceDraw::On, 1);
      Logs.clear();
      Check(AliceDraw::Welcome(r) && Logs.empty(), "the same reader is told nothing twice");
      r.reader = 42;
      Check(!AliceDraw::Welcome(r) && Logs.empty(), "another reader: what is observed is let go first");
      InterlockedExchange(&AliceDraw::On, 0);
      Check(AliceDraw::Welcome(r) && Logged("on: test"), "then it is told that the game is read");
      Logs.clear();
    }

    // off: everything passes
    Say("\x82\xa0\x82\xa2"); Draw(5000, "\x82\xa0");
    Check(Logged2.size() == 1 && Shown[5000] == "\x82\xa0" && AliceDraw::NP == 0, "switched off, the calls pass and nothing is kept");

    // on, the game's text shown
    InterlockedExchange(&AliceDraw::On, 1);
    auto call = [](int fn, std::vector<int> a) { void *argv[12] = {}; for (size_t i = 0; i < a.size(); i++) argv[i] = (void *)(intptr_t)a[i]; int r = 0; AliceDraw::Gate<K_PARTS>(fn, argv, &r); };
    call(276, {5000, 0, 30, 80, 24, 20, 0, 0, 0, 0, 0, 1}); call(276, {5000, 0, 30, 9, 9, 9, 0, 0, 0, 0, 0, 2});   // at rest, under the cursor
    Say("\x82\xa0\x82\xa2"); // あい
    Draw(5000, "\x82\xa0"); Draw(5001, "\x82\xa2"); Draw(7000, "OK");
    call(279, {5001, 80, 24, 20, 1});
    Check(AliceDraw::NP == 2 && Alpha[5000] == 255 && Alpha[7000] == 255, "two message characters are known; nothing is hidden while the game's text is shown");
    Frames(3); AliceDraw::Drain();
    Check(Logged("c=501814 text=\xe3\x81\x82\xe3\x81\x84"), "both characters are told in the colour the script set, before the text or after it");
    Check(Logged("ev=msg m=1 win=0 text=\xe3\x81\x82\xe3\x81\x84"), "the piece is reported");
    Check(Logged("ev=g m=1 hid=0 g=5000:0:1:100:560:28:30,5001:1:1:128:560:28:30 c=501814 text=\xe3\x81\x82\xe3\x81\x84"), "both characters with the boxes the engine gave them");
    Check(!Logged("7000"), "the button's part is never reported");

    // a choice
    Draw(5010, Yes); Frames(14); AliceDraw::Drain();
    Check(Logged("ev=opt i=0 n=1 at=380:560:28:30 ") && Logged(YesUtf8), "a choice is told with its place");
    Logs.clear(); Frames(14); AliceDraw::Drain();
    Check(!Logged("ev=opt"), "and once, while it stays");
    InterlockedExchange(&AliceDraw::Hide, 1); Frames(14);
    Check(Alpha[5010] == 255, "hiding the message leaves it alone");
    InterlockedExchange(&AliceDraw::Hide, 0); Parts(106, 5010, 0); Frames(14); AliceDraw::Drain();
    Check(Logged("ev=opt i=0 n=0"), "faded out by the game it is gone");
    Parts(0, 5010); Released.clear();

    // the reader hides the game's text
    Logs.clear();
    InterlockedExchange(&AliceDraw::Hide, 1);
    Frames(2); AliceDraw::Drain();
    Check(Alpha[5000] == 0 && Alpha[5001] == 0 && Alpha[7000] == 255, "hidden: the message's parts are at alpha 0, the button is not");
    Check(Logged("ev=hid v=1"), "and the reader is told");
    Parts(106, 5000, 200);
    int got = -1; Parts(107, 5000, 0, 0, &got);
    Check(Alpha[5000] == 0 && got == 200, "the script's fade does not show the character, and reads back what it set");
    Parts(106, 7000, 128);
    Check(Alpha[7000] == 128, "the button's alpha is the script's");
    for (const int fn : {557, 558, 561})
    {
      Kept.clear(); Parts(fn, 0);
      Check(Kept[5000] == 200 && Kept[5001] == 255 && Alpha[5000] == 0 && Alpha[5001] == 0, "a saved game, the back scene's picture of the page and a saved part hold the text in sight, the screen does not");
    }
    Say("\x82\xa4"); Draw(5002, "\x82\xa4");
    Check(Alpha[5002] == 0, "a character drawn while hidden never shows");
    Frames(3); AliceDraw::Drain();
    Check(Logged("ev=g m=2 hid=1 g=5002:0:1:156:560:28:30"), "and is reported as hidden");

    // the back scene screen in front of it
    Logs.clear(); Parts(560, 0); Frames(3); AliceDraw::Drain();
    Check(Logged("ev=gone ids=5000,5001,5002") && !Logged("ev=g "), "the back scene screen: the sentence behind it is told as gone, not drawn over the older page");
    Check(Alpha[5000] == 0 && AliceDraw::NP == 3, "and stays held");
    Logs.clear(); Parts(560, 0); Frames(3); AliceDraw::Drain();
    Check(!Logged("ev="), "leafing on in it says nothing");
    Parts(552, 0); Frames(3); AliceDraw::Drain();
    Check(Logged("g=5000:0:1:") && Logged("g=5002:0:1:"), "closed, the sentence is told again with its places");

    // the page ends
    Logs.clear();
    Parts(0, 5001); AliceDraw::Drain();
    Check(Logged("ev=gone ids=5001") && Released.size() == 1 && AliceDraw::NP == 2, "a released part is gone");
    Draw(5002, "Save");
    Check(Alpha[5002] == 255 && AliceDraw::NP == 1, "a part the game reuses for other text is the game's again");

    // the user shows the game's text
    InterlockedExchange(&AliceDraw::Hide, 0);
    Frames(2);
    Check(Alpha[5000] == 200, "shown again: the alpha the script asked for");

    // MeguLit goes away while hiding
    InterlockedExchange(&AliceDraw::Hide, 1);
    Frames(2);
    Check(Alpha[5000] == 0, "hidden again");
    InterlockedExchange(&AliceDraw::On, 0);
    Frames(1); AliceDraw::Drain();
    Check(Alpha[5000] == 200 && AliceDraw::NP == 0 && Logged("ev=reset"), "switched off: every part has its alpha back and nothing is kept");

    // the script starts over (back to the title): its parts are gone without a release
    InterlockedExchange(&AliceDraw::On, 1); InterlockedExchange(&AliceDraw::Hide, 1);
    Say("\x82\xa0\x82\xa2"); Draw(5000, "\x82\xa0"); Draw(5001, "\x82\xa2"); Frames(3); AliceDraw::Drain(); Logs.clear();
    Alpha.erase(5000); Alpha.erase(5001); Frames(14); AliceDraw::Drain();
    Check(Logged("ev=gone ids=") && AliceDraw::NP == 0, "parts the engine no longer has are gone, though nobody released them");
    InterlockedExchange(&AliceDraw::On, 0); Frames(1); AliceDraw::Drain();

    // the first line of a game: MeguLit is to hide the game's text and has no line yet
    Logs.clear(); InterlockedExchange(&AliceDraw::Hide, 0); InterlockedExchange(&AliceDraw::Hold, 1); InterlockedExchange(&AliceDraw::On, 1);
    Frames(2); Alpha[5000] = 255;
    Say("\x82\xa0\x82\xa2"); Draw(5000, "\x82\xa0");
    Check(Alpha[5000] == 0 && Alpha[7000] == 128, "the first line is held back from its first character on, nothing else is");
    Frames(3); AliceDraw::Drain();
    Check(Logged(" hid=1 g=5000:0:1:"), "and told as hidden, so MeguLit can draw it");
    InterlockedExchange(&AliceDraw::Hide, 1); InterlockedExchange(&AliceDraw::Hold, 0); Frames(80);
    Check(Alpha[5000] == 0, "MeguLit has the line: it stays hidden");
    InterlockedExchange(&AliceDraw::Hide, 0); InterlockedExchange(&AliceDraw::Hold, 1); Frames(80);
    Check(Alpha[5000] == 255, "MeguLit took no line within a moment: the game shows it");
    Say("\x82\xa4"); Alpha[5002] = 255; Draw(5002, "\x82\xa4"); Frames(2);
    Check(Alpha[5002] == 255, "and the ones after it");
    InterlockedExchange(&AliceDraw::Hide, 1); Frames(2);
    Check(Alpha[5000] == 0 && Alpha[5002] == 0, "until it has one");
    InterlockedExchange(&AliceDraw::On, 0); InterlockedExchange(&AliceDraw::Hide, 0); InterlockedExchange(&AliceDraw::Hold, 0); Frames(1); AliceDraw::Drain();

    // the window put away with its text
    {
      Control w{}; const char *shows = "#cfg aliceText=1\r\n#alice parts PartsEngine n=563 text=409 alpha=106 getalpha=107 release=0 x=90f y=91f w=100 h=101 show=103 parent=152 setshow=102\r\n#alice log AnteaterADVEngine n=20 add=1\r\n";
      ParseControl(shows, strlen(shows), w); AliceDraw::H[K_PARTS].lib = w.lib[K_PARTS];
      Alpha.clear(); InterlockedExchange(&AliceDraw::On, 1); InterlockedExchange(&AliceDraw::Hide, 1);
      auto page = [] { Say("\x82\xa0\x82\xa2"); Draw(5000, "\x82\xa0"); Draw(5001, "\x82\xa2"); Frames(3); AliceDraw::Drain(); Logs.clear(); };
      auto clear = [] { Parts(0, 5000); Parts(0, 5001); };
      page(); Parts(102, 9001, 0); clear(); Frames(3); AliceDraw::Drain();
      Check(Logged("ev=gone") && !Logged("ev=shut"), "a page turned: the mark beside the text goes, the window stays, nothing is said");
      Parts(102, 9001, 1); page(); clear(); Parts(102, 9000, 0); AliceDraw::Drain();
      Check(Logged("ev=gone") && Logged("ev=shut"), "the picture under the text goes after it: the window is closed");
      page(); clear(); Parts(102, 9000, 0); Frames(3); AliceDraw::Drain();
      Check(!Logged("ev=shut"), "a picture that was out of sight already is not the window of this text");
      Parts(102, 9000, 1); page(); Parts(102, 9000, 0); AliceDraw::Drain();
      Check(!Logged("ev=shut"), "nothing is said while the text stands");
      clear(); AliceDraw::Drain();
      Check(Logged("ev=shut"), "and the window is closed when the text follows");
      Parts(102, 9000, 1); page(); Parts(102, 9000, 0); Parts(102, 9000, 1); clear(); AliceDraw::Drain();
      Check(!Logged("ev=shut"), "a window put away and brought back is open");
      InterlockedExchange(&AliceDraw::On, 0); InterlockedExchange(&AliceDraw::Hide, 0); Frames(1); AliceDraw::Drain();
    }
  }
  // 5. System 3.x: characters drawn with GDI into a screen bitmap, shown with BitBlt (a window that is never shown)
  {
    namespace G = AliceDraw::Gdi;
    Control c;
    const char *gdi = "#cfg roles=0 aliceText=1\r\n#alice gdi System3 n=1\r\n";
    Check(ParseControl(gdi, strlen(gdi), c) && c.on && c.lib[K_GDI].set && !c.lib[K_PARTS].set, "the GDI line is read");
    G::RealTextOut = TextOutA; G::RealBitBlt = BitBlt; G::RealStretchBlt = StretchBlt;
    InitializeCriticalSection(&G::Guard);
    InterlockedExchange(&G::Ready, 1);
    // Rance 1's free release keeps its screen as 640x400 with 8 bits a pixel, rows from the top; GetObject says nothing of
    // which way the rows run (it always answers with a positive height), so both ways are drawn here
    struct { long h; int bits; const char *what; } kinds[] = {{480, 32, "rows from the bottom, 32 bits"}, {-400, 8, "rows from the top, 8 bits"}};
    for (auto &kind : kinds)
    {
      Logs.clear(); G::NextId = 0;
      InterlockedExchange(&AliceDraw::On, 1); InterlockedExchange(&AliceDraw::Hide, 0);
      const long high = kind.h < 0 ? -kind.h : kind.h;
      struct { BITMAPINFOHEADER h; RGBQUAD c[256]; } bi = {};
      bi.h.biSize = sizeof bi.h; bi.h.biWidth = 640; bi.h.biHeight = kind.h; bi.h.biPlanes = 1; bi.h.biBitCount = (WORD)kind.bits;
      for (int i = 0; i < 256; i++) bi.c[i].rgbRed = bi.c[i].rgbGreen = bi.c[i].rgbBlue = (BYTE)i;
      bi.c[200] = RGBQUAD{0, 255, 255, 0};   // yellow
      void *bits = nullptr;
      HDC mem = CreateCompatibleDC(nullptr);
      HBITMAP bm = CreateDIBSection(mem, (BITMAPINFO *)&bi, DIB_RGB_COLORS, &bits, nullptr, 0);
      SelectObject(mem, bm);
      HFONT font = CreateFontA(24, 0, 0, 0, FW_NORMAL, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, NONANTIALIASED_QUALITY, FIXED_PITCH, "MS Gothic");
      SelectObject(mem, font); SetBkMode(mem, TRANSPARENT); SetTextColor(mem, RGB(255, 255, 255));
      const size_t all = (size_t)640 * high * kind.bits / 8;
      memset(bits, 0x30, all);
      std::vector<uint8_t> clean((uint8_t *)bits, (uint8_t *)bits + all);
      HWND win = CreateWindowExA(0, "STATIC", "", WS_POPUP, 0, 0, 640, high, nullptr, nullptr, nullptr, nullptr);
      HDC screen = GetDC(win);
      G::OnBitBlt(screen, 0, 0, 640, high, mem, 0, 0, SRCCOPY);
      Check(G::Shown == 1 && G::NG == 0, "the first blit to the window is seen");
      PenDc = mem;
      MessageChar(101, 301, "\x82\xa0");   // the shadow
      MessageChar(100, 300, "\x82\xa0");
      MessageChar(124, 300, "\x81\x40");   // a blank
      MessageChar(148, 300, "A");
      GdiFlush();
      std::vector<uint8_t> drawn((uint8_t *)bits, (uint8_t *)bits + all);
      AliceDraw::Drain();
      char want[160];
      sprintf_s(want, "ev=c hid=0 s=%08x sw=640 sh=%ld g=1:101:301:24:24,2:100:300:24:24,3:148:300:12:24 c=ffffff text=\xe3\x81\x82\xe3\x81\x82" "A", G::NG ? G::G[0].site : 0, high);
      Check(G::NG == 3 && drawn != clean && Logged(want), kind.what);
      auto cover = [&]() { return G::Cover(screen, mem, 0, 0, 640, (int)high, 0, 0, 640, (int)high); };
      Check(!cover(), "shown: the bitmap is left alone");
      InterlockedExchange(&AliceDraw::Hide, 1);
      Check(!cover(), "hiding, and no window is known to hold dialogue: every character stays");
      char window[160];
      Control place;
      sprintf_s(window, "#cfg roles=0 aliceText=1 aliceHide=1\r\n#alice gdi System3 n=1\r\n#alice window x=100 y=300 w=90 h=25 site=%08x\r\n", G::G[0].site);
      Check(ParseControl(window, strlen(window), place) && place.wins == 1 && place.win[0].w == 90 && place.win[0].site == G::G[0].site, "the dialogue window is read");
      Logs.clear();
      G::Tick(place); AliceDraw::Drain();
      Check(Logged("ev=c hid=1 "), "what is on screen is reported again, hidden now");
      const bool covered = cover();
      GdiFlush();
      Check(covered && !memcmp(bits, clean.data(), all), "hidden: for the blit the bitmap is as it was before the characters, the shadow too");
      if (covered) G::Uncover(mem);
      Check(!memcmp(bits, drawn.data(), all) && G::NG == 3, "after the blit the game's own pixels are back");
      G::OnBitBlt(screen, 0, 0, 640, high, mem, 0, 0, SRCCOPY);
      Check(!memcmp(bits, drawn.data(), all), "a whole blit leaves the bitmap unchanged");
      // a menu and a status line beside it: another routine, another place
      MenuChar(164, 300, "\x82\xa2"); MessageChar(400, 20, "\x82\xa2");
      Check(G::NG == 5 && G::G[3].site != G::G[0].site && G::G[4].site == G::G[0].site, "the menu's routine is told from the message's");
      Check(!G::G[3].in && !G::G[4].in, "neither is hidden: the menu inside the window's place, the status line outside it");
      MessageChar(100, 330, "\x82\xa2");
      Check(!G::G[5].in, "a character that does not go on from a dialogue character is not taken along");
      G::OnBitBlt(screen, 0, 0, 640, high, mem, 0, 0, SRCCOPY);
      while (G::NG > 3) G::Drop(G::NG - 1);
      memcpy(bits, drawn.data(), all); AliceDraw::Drain();
      MessageChar(196, 300, "\x82\xa2"); MessageChar(100, 330, "\x82\xa2");
      Check(G::NG == 5 && G::G[3].in && G::G[4].in, "a longer row and one more row go on from the dialogue: hidden from their first showing");
      MessageChar(196, 330, "\x82\xa2"); MessageChar(400, 330, "\x82\xa2");
      Check(G::G[5].in && !G::G[6].in, "past blanks in the next row: the dialogue's where a row above reaches across them, else not");
      while (G::NG > 3) G::Drop(G::NG - 1);
      memcpy(bits, drawn.data(), all); AliceDraw::Drain();
      G::OnBitBlt(mem, 0, 0, 10, 10, mem, 20, 20, SRCCOPY);
      Check(G::NG == 3, "a copy inside the game's own bitmaps is not a showing");
      Logs.clear();
      memset(bits, 0x30, all);   // the game cleared its window
      G::OnBitBlt(screen, 0, 0, 640, high, mem, 0, 0, SRCCOPY);
      AliceDraw::Drain();
      Check(G::NG == 0 && Logged("ev=gone ids=3,2,1") && !memcmp(bits, clean.data(), all), "cleared by the game: the characters are gone and nothing is put back");
      MessageChar(100, 300, "\x82\xa2");
      // a window that shows only the upper half of the bitmap (Rance 1), then the lower half
      SetWindowPos(win, nullptr, 0, 0, 640, high / 2, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE); AliceDraw::Drain(); Logs.clear();
      G::OnBitBlt(screen, 0, 0, 640, high / 2, mem, 0, 0, SRCCOPY); AliceDraw::Drain();
      sprintf_s(want, " sw=640 sh=%ld g=", high / 2);
      Check(Logged(want) && Logged(":100:300:24:24"), "places are told in the part of the bitmap the window shows");
      Logs.clear(); G::OnBitBlt(screen, 0, 0, 640, high / 2, mem, 0, high / 2, SRCCOPY); AliceDraw::Drain();
      Check(G::Part.y == high / 2 && Logged(":100:60:24:24") == (high == 480), "and move with it");
      // before MeguLit has a line. A game never seen: no window is known
      SetWindowPos(win, nullptr, 0, 0, 640, high, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE);
      auto start = [&](const Control &c) { while (G::NG) G::Drop(G::NG - 1); memset(bits, 0x30, all); G::NFree = 0; G::Tick(c); G::OnBitBlt(screen, 0, 0, 640, high, mem, 0, 0, SRCCOPY); AliceDraw::Drain(); Logs.clear(); };
      auto gone = [&]() { const bool c = cover(); GdiFlush(); const bool r = c && !memcmp(bits, clean.data(), all); if (c) G::Uncover(mem); return r; };
      Control none = {}; none.on = none.hold = true;
      InterlockedExchange(&AliceDraw::Hide, 0); InterlockedExchange(&AliceDraw::Hold, 1);
      start(none);
      SetTextColor(mem, RGB(255, 255, 0));
      MessageChar(100, 300, "\x82\xa0"); MessageChar(124, 300, "\x82\xa2");
      Check(gone(), "no window known yet: a new character waits out of sight");
      AliceDraw::Drain();
      Check(Logged("ev=c hid=0 ") && Logged(" c=ffff00 text="), "it is told as the game's own, in the colour it has on the screen");
      G::Tick(place); AliceDraw::Drain();
      Check(gone() && Logged("ev=c hid=1 "), "MeguLit names the window in time: not seen for a moment, and told as hidden");
      start(none);
      MenuChar(164, 300, "\x82\xa2");
      Check(gone(), "a menu waits as well");
      Sleep(450); G::Tick(none);
      Check(!cover(), "nobody claimed it: it is the game's");
      MenuChar(188, 300, "\x82\xa2");
      Check(!cover(), "and its routine does not wait a second time");
      // the same game started again: its window is known before its first character
      start(place);
      MessageChar(100, 300, "\x82\xa0"); AliceDraw::Drain();
      Check(gone() && Logged("ev=c hid=1 "), "a window from the last start: the first character is hidden and told as hidden");
      MenuChar(164, 330, "\x82\xa2");
      Check(!gone(), "the menu beside it shows at once");
      G::Drop(G::NG - 1); Sleep(1550); Logs.clear(); G::Tick(place); AliceDraw::Drain();
      Check(!cover() && Logged("ev=c hid=0 "), "MeguLit took no line: the game's text is back");
      InterlockedExchange(&AliceDraw::Hold, 0); InterlockedExchange(&AliceDraw::Hide, 1); G::Tick(place);
      Check(cover(), "MeguLit has its line: hidden"); G::Uncover(mem);
      InterlockedExchange(&AliceDraw::On, 0);
      Logs.clear();
      G::OnBitBlt(screen, 0, 0, 640, high, mem, 0, 0, SRCCOPY);
      AliceDraw::Drain();
      Check(G::NG == 0 && Logged("ev=reset"), "switched off: nothing is kept");
      G::NWin = 0;
      ReleaseDC(win, screen); DestroyWindow(win); DeleteDC(mem); DeleteObject(bm); DeleteObject(font);
    }
  }
  /* 5. the first string of a SACT game */
  {
    namespace S = AliceDraw::Sact;
    S::TextDraw = SprDraw; S::AddString = SprLog; S::SetTextPos = SprPos; S::FrameUpdate = SprFrame; S::TextClear = S::Delete = SprClear;
    S::TextPosX = SprX; S::TextPosY = SprY; S::PosX = SprLeft; S::PosY = SprTop;
    PenDc = CreateCompatibleDC(nullptr);
    const std::string first = "\x82\xa0\x82\xa2", second = "\x82\xa4\x82\xa6", blank = "\x81\x40\x81\x40";
    FontValues font; for (int i = 0; i < 13; i++) font.v[i] = i == 3 ? 24 : i < 3 ? 64 >> i : 100 + i;   // sact_text_metrics_t: red, green, blue, size, weight, face, ...
    auto say = [&](const std::string &s, int sp) { Text t; t.p = s.c_str(); S::OnAddString(0, &t); S::OnTextDraw(sp, &t, &font); };
    auto mode = [](LONG hide, LONG hold) { InterlockedExchange(&AliceDraw::Hide, hide); InterlockedExchange(&AliceDraw::Hold, hold); };
    InterlockedExchange(&AliceDraw::On, 1); AliceDraw::Q = Queue{}; AliceDraw::Drain(); Logs.clear();
    mode(0, 1);
    say(first, 7); S::OnFrame(); AliceDraw::Drain();
    Check(Sprites[7].ink == blank && Logged("ev=g m=1 hid=1 g=1:0:1:40:300:24:24,"), "held: the first string is not drawn, and is told with its place");
    Check(Logged(" c=402010 text="), "and in the colour the game asked for");
    mode(1, 0); Sleep(1600); S::OnFrame();
    Check(Sprites[7].ink == blank, "MeguLit has the line: it stays held");
    Sprites[7].ink.clear(); mode(0, 0); S::OnFrame(); AliceDraw::Drain();
    Check(Sprites[7].ink == first && Sprites[7].x == 48 && Logged("ev=hid v=0"), "the user shows the game's text: the string is drawn, the pen is where the game left it");
    Check(Sprites[7].font == std::vector<int>(font.v, font.v + 13), "with the font the game asked for");
    S::OnTextClear(7); mode(0, 1);
    say(first, 7); say(second, 7); Sprites[7].ink.clear();
    S::OnFrame(); Check(Sprites[7].ink.empty(), "MeguLit has not taken the line yet: a moment is waited");
    Sleep(1600); S::OnFrame();
    Check(Sprites[7].ink == first + second && Sprites[7].x == 96, "no line came: both strings are drawn, in order");
    Sprites[7].ink.clear(); say(first, 7);
    Check(Sprites[7].ink == first, "after that nothing is held until MeguLit has a line");
    mode(1, 0); Sprites[7].ink.clear(); say(first, 7);
    Check(Sprites[7].ink == blank, "MeguLit has a line: hidden from the next string on");
    S::OnTextClear(7); mode(0, 0); S::OnFrame();
    Check(Sprites[7].ink.empty(), "a sprite the game cleared gets nothing back");
    Text button; button.p = second.c_str(); mode(1, 0); S::OnTextDraw(9, &button, &font);
    Check(Sprites[9].ink == second, "a string that is not the message's is drawn as ever");
    S::OnTextClear(7); mode(1, 0); say(first, 7); say(second, 7); AliceDraw::Drain(); Logs.clear();
    AsksMore = 2; mode(0, 0); Sprites[7].ink.clear(); S::OnFrame(); AsksMore = 0; AliceDraw::Drain();
    Check(Sprites[7].x == 96 && !S::Any(false) && Logged("could not be drawn"), "drawing back fails halfway: the pen is where the game left it");
    mode(1, 0); S::OnTextClear(7); say(first, 7);
    Check(Sprites[7].ink == first, "after a failure the game's text is not held any more");
    S::Broken = false; S::OnTextClear(7); mode(0, 1); AsksMore = 1; AliceDraw::Drain(); Logs.clear();
    say(first, 7); say(second, 7); AsksMore = 0; AliceDraw::Drain();
    Check(Sprites[7].ink == first + second && Sprites[7].x == 96 && !S::Any(false), "a library that asks for more than was kept: the first string is drawn by the game's own call, never missing");
    Check(Logged("hid=0") && !Logged("hid=1") && Logged("could not be drawn"), "and it is told as shown");
    S::Broken = false;
    // the user shows the game's text and hides it again, over and over
    S::OnTextClear(7); mode(1, 0); say(first, 7); say(second, 7); mode(0, 0); S::OnFrame(); AliceDraw::Drain(); Logs.clear();
    mode(1, 0); S::OnFrame(); AliceDraw::Drain();
    Check(Sprites[7].ink.empty() && Sprites[7].x == 96 && Logged("ev=hid v=1"), "hidden again: the line that was brought back is taken off the screen, the pen stays");
    mode(0, 0); S::OnFrame();
    Check(Sprites[7].ink == first + second && Sprites[7].x == 96, "and shown again: whole, each character once");
    S::OnTextClear(7); say(first, 7); AliceDraw::Drain(); Logs.clear(); mode(1, 0); S::OnFrame(); AliceDraw::Drain();
    Check(Sprites[7].ink.empty() && Logged("ev=hid v=1"), "a line drawn before MeguLit had it is hidden once it has");
    mode(0, 0); S::OnFrame(); Check(Sprites[7].ink == first, "and comes back");
    S::OnTextClear(7); S::OnTextDraw(7, &button, &font); say(first, 7); AliceDraw::Drain(); Logs.clear(); mode(1, 0); S::OnFrame(); AliceDraw::Drain();
    Check(Sprites[7].ink == second + first && !Logged("ev=hid v=1"), "a sprite with other text of the game in it is not emptied");
    S::OnTextClear(7); say(first, 7); InterlockedExchange(&AliceDraw::On, 0); S::OnFrame();
    Check(Sprites[7].ink == blank + first, "MeguLit is closed: the game has its text");
    // S48: the game goes on without MeguLit, and MeguLit opens again over a line that stands
    auto alone = [&](const std::string &s, int sp, int y = 0) { Text t; t.p = s.c_str(); if (y) { Sprites[sp].x = 0; Sprites[sp].y = y; } S::OnTextDraw(sp, &t, &font); };
    mode(0, 0); S::OnFrame(); S::OnTextClear(7); alone(first, 7); alone(second, 7); alone(second, 7, 30); alone(second, 9); S::OnFrame();
    { font.v[3] = 10; alone(first, 7, 60); font.v[3] = 24; }
    AliceDraw::Drain(); Logs.clear(); Check(Sprites[7].ink == first + second + second + first, "without MeguLit the game draws its text itself");
    InterlockedExchange(&AliceDraw::On, 1); mode(0, 1); S::OnFrame(); AliceDraw::Drain();
    { int rows = 0; for (auto &l : Logs) if (l.find("ev=msg ") != std::string::npos) rows++;
      Check(rows == 2 && Logged(":0:1:40:300:24:24,") && Logged(":3:1:112:300:24:24 ") && Logged(":0:1:40:330:24:24,"), "opened again: the line that stands is told at once, row by row, where it is; its ruby and other texts are not"); }
    Logs.clear(); mode(1, 0); S::OnFrame(); AliceDraw::Drain();
    Check(Sprites[7].ink.empty() && Logged("ev=hid v=1"), "and hidden once MeguLit has it");
    mode(0, 0); S::OnFrame(); Check(Sprites[7].ink == first + second + second + first && Sprites[9].ink.size() >= second.size(), "the user shows it: whole again");
    Logs.clear(); S::OnTextClear(7); mode(1, 0); say(second, 7); AliceDraw::Drain();
    Check(Logged("ev=gone ids=") && Logged("hid=1") && Sprites[7].ink == blank, "the next line is hidden from its first string on");
    InterlockedExchange(&AliceDraw::On, 0); S::OnFrame(); S::OnDelete(7); alone(first, 7); AliceDraw::Drain(); Logs.clear();
    InterlockedExchange(&AliceDraw::On, 1); mode(1, 0); S::OnFrame(); say(second, 7); mode(0, 0); S::OnFrame(); mode(1, 0); S::OnFrame();
    Check(Sprites[7].ink == first + blank + second, "a text it does not know is never emptied");
    // the game opens its settings over the message and closes them
    S::OnTextClear(7); mode(1, 0); say(first, 7); AliceDraw::Drain(); Logs.clear();
    CoverCalls(true); Layers = {{7, {50, true, true, 0}}, {9000, {10000, true, false, 0}}};
    S::OnFrame(); AliceDraw::Drain();
    Check(Logged("ev=gone ids="), "a settings page in front of the message: its characters are not on the screen");
    Logs.clear(); Layers.erase(9000); Sleep(120); S::OnFrame(); AliceDraw::Drain();
    Check(Logged("hid=1") && Logged(":0:1:40:300:24:24,") && !Logged("ev=gone"), "the page is closed: they are back, still hidden, where they were");
    CoverCalls(false);
    // a message drawn one character a call, then a caption drawn the same way elsewhere that has the message's first character in it
    S::OnTextClear(7); S::OnTextClear(9); mode(1, 0); AliceDraw::Drain(); Logs.clear();
    auto draw = [&](const char *c, int sp) { Text t; t.p = c; S::OnTextDraw(sp, &t, &font); };
    { Text t; t.p = first.c_str(); S::OnAddString(0, &t); } draw("\x82\xa0", 7); draw("\x82\xa2", 7);
    S::OnTextClear(7); AliceDraw::Drain(); Logs.clear();
    Sprites[9].ink.clear(); draw("\x82\xa4", 9); draw("\x82\xa0", 9); draw("\x82\xa6", 9); AliceDraw::Drain();
    Check(Sprites[9].ink == "\x82\xa4\x82\xa0\x82\xa6" && !Logged("ev=g "), "a caption with the last message's first character in it stays the game's, whole");
    Sprites[7].ink.clear(); draw("\x82\xa0", 7); draw("\x82\xa2", 7); AliceDraw::Drain();
    Check(Sprites[7].ink == blank && Logged("ev=g ") && Logged("hid=1"), "the message's own window draws it again: still the message");
    // the game skips: many pages come and go before the watcher's next round, the last one stays
    S::OnTextClear(7); AliceDraw::Drain(); Logs.clear();
    for (int page = 0; page < 700; page++) { S::OnTextClear(7); say(first, 7); }
    AliceDraw::Drain();
    { int last = S::G[0].id, g = 0; char want[40]; sprintf_s(want, " g=%d:0:1:", last); for (auto &l : Logs) if (l.find("ev=g ") != std::string::npos) g++;
      Check(S::NG == 2 && g == 1 && Logged(want), "skipped pages are not told, the one that stays is"); }
    Logs.clear(); S::OnTextClear(7); AliceDraw::Drain();
    Check(Logged("ev=gone ids="), "and its end is");
    // a choice, drawn while the message is hidden
    auto look = [] { for (int k = 0; k < 3; k++) { Sleep(110); S::OnFrame(); } AliceDraw::Drain(); };
    Logs.clear(); Sprites[11] = Sprite(); draw(Yes, 11); look();
    Check(Sprites[11].ink == Yes && Logged("ev=opt i=0 n=1 at=40:300:48:24 ") && Logged(YesUtf8), "a choice is drawn by the game and told with its place");
    Logs.clear(); S::OnDelete(11); look();
    Check(Logged("ev=opt i=0 n=0"), "its sprite deleted, it is gone");
    // drawn into one sprite, copied to the one the game shows
    S::TextCopy = [](int to, int from) { Sprites[to] = Sprites[from]; return 1; };
    Logs.clear(); Sprites[11] = Sprite(); draw(Yes, 11); S::OnTextCopy(12, 11); S::OnDelete(11); look();
    Check(Logged("ev=opt i=0 n=1 at=40:300:48:24 ") && Logged(YesUtf8), "a choice copied to another sprite is told where the copy stands");
    Logs.clear(); S::OnDelete(12); look();
    Check(Logged("ev=opt i=0 n=0"), "the copy deleted, it is gone");
    // a character a call
    Logs.clear(); Sprites[13] = Sprite(); draw("\x82\xcd", 13); draw("\x82\xa2", 13); look();
    Check(Logged("ev=opt i=0 n=1 at=40:300:48:24 ") && Logged(YesUtf8), "a choice drawn one character a call is told whole");
    Logs.clear(); draw("\x82\xa6", 13); look();
    Check(Logged("ev=opt i=0 n=0"), "with more after it in the row it is another text");
    S::OnDelete(13);
    // the same library without a log: the script machine says the message
    S::OnTextClear(7); AliceDraw::Q = Queue{}; S::FromVm = true; AliceDraw::Drain(); Logs.clear(); mode(0, 1);
    Sprites[9].ink.clear(); S::OnTextDraw(9, &button, &font); AliceDraw::Drain();
    Check(Sprites[9].ink == second && Logs.empty(), "the title's menu is the game's: drawn, and nothing is told");
    AliceDraw::VmSaid(first.c_str(), first.size()); { Text t; t.p = first.c_str(); S::OnTextDraw(7, &t, &font); } AliceDraw::Drain();
    Check(Sprites[7].ink == blank && Logged("on: the script machine") && Logged("ev=msg m=1") && Logged("ev=g m=1 hid=1"), "the first message is told with its text and place, and held");
    // S48: the numbers of a card that still waits under the picture, then the sentence
    S::OnTextClear(7); AliceDraw::Drain(); Logs.clear(); S::ScreenW = 800; S::ScreenH = 300; mode(1, 0);
    AliceDraw::VmSaid(second.c_str(), second.size()); AliceDraw::VmSaid(first.c_str(), first.size());
    Sprites[14] = Sprite(); S::OnTextDraw(14, &button, &font); S::ScreenH = 600; { Text t; t.p = first.c_str(); S::OnTextDraw(7, &t, &font); } AliceDraw::Drain();
    Check(Sprites[14].ink == second && !Logged("ev=g m=2 "), "what is drawn outside the picture is not the message's: the game keeps it, and it is not read into the sentence");
    Check(Logged("ev=g m=3 hid=1"), "the sentence after it is");
    S::OnTextClear(14); S::ScreenW = S::ScreenH = 0;
    S::FromVm = false; AliceDraw::VmProven = false;
    InterlockedExchange(&AliceDraw::On, 0); mode(0, 0); S::Forget(0, true);
    DeleteDC(PenDc);
  }
  /* 6. the message window of the 2018 generation */
  {
    namespace V = AliceDraw::View;
    // the class tables as a compiler writes them
    std::vector<uint8_t> mem(0x400, 0xee); const uint32_t va = 0x600000;
    const char *name = ".?AVCTextSprite@partsengine@@"; memcpy(&mem[0x108], name, strlen(name) + 1);
    auto locator = [&](size_t at, uint32_t offset, uint32_t table) { Put32(mem, at, 0); Put32(mem, at + 4, offset); Put32(mem, at + 8, 0); Put32(mem, at + 12, va + 0x100); Put32(mem, at + 16, va + 0x300); Put32(mem, table - 4, va + (uint32_t)at); };
    locator(0x200, 8, 0x344); locator(0x220, 0, 0x364);
    const Seg seg = {va, mem.data(), (uint32_t)mem.size()};
    Check(ClassTable(&seg, 1, name) == va + 0x364, "the class's own table is found by its name, not the one of a second base");
    Check(!ClassTable(&seg, 1, ".?AVCGUIMessageWindowView@partsengine@@"), "a name that is not there leads nowhere");

    InitializeCriticalSection(&V::Guard);
    V::Draw = EngineDraw; V::Update = EngineUpdate; V::Glyph = (void *)&EngineGlyph; V::Ready = 1;
    V::SpriteTable = 0x1234; V::WindowTable = 0x5678; Text2.Int(0, 0x1234); Window2.Int(0, 0x5678);
    Window2.Set(0xa4, Holder2.b); Holder2.Set(0x74, State2.b);
    // the camera of a 1920x1080 game (Rance X): 179.137 pixels a unit
    { const float camera[][2] = {{0x164, 20}, {0x174, 960}, {0x178, 540}, {0x184, 10}, {0x190, 2.67949f}, {0x194, 1.50721f}}; for (auto &c : camera) *(float *)(Holder2.b + (int)c[0]) = c[1]; }
    State2.Set(0x44, Frame2.b); Frame2.Set(0x80, Text2.b);
    float *m = (float *)(Call2.b + 8); m[0] = m[5] = m[10] = m[15] = 1; m[12] = 200 / 179.137f; m[13] = -600 / 179.137f; Call2.Int(0xa4, 230);
    auto frame = [&](int n = 1) { while (n--) { V::OnUpdate(Window2.b, nullptr, 0, 0, 0, 0); V::OnDraw(Text2.b, nullptr, Call2.b); } AliceDraw::Drain(); };
    const std::string a = "\x82\xa0", i = "\x82\xa2", u = "\x82\xa4";
    AliceDraw::Hide = 0; AliceDraw::Hold = 0; InterlockedExchange(&AliceDraw::On, 1); AliceDraw::Drain(); Logs.clear();
    SetRuns({a + i, "\n", u}); frame(2);
    Check(Logged("ev=view w=1920 h=1080"), "the picture's size is told once, before the first character");
    Check(Logged("0:1:200:600:24:26") && Logged("1:1:225:600:24:26") && Logged("0:1:200:630:24:26"), "every character is told where the draw call's matrix puts it, row by row");
    Check(Alphas.size() == 12 && Alphas[0] == 230 && Logged("hid=0"), "shown: the engine draws with its own alpha, ruby is passed over");
    Alphas.clear(); Logs.clear(); InterlockedExchange(&AliceDraw::Hide, 1); frame();
    Check(Alphas[0] == 0 && *(int *)(Call2.b + 0xa4) == 230 && Logged("ev=hid v=1"), "hidden: alpha 0 for the length of the draw call only");
    Logs.clear(); SetRuns({a + i, "\n", u + a}); frame(2);
    Check(!Logged("ev=gone") && Logged("1:1:225:630") && !Logged("0:1:200:600"), "a page that grows tells only what is new");
    Logs.clear(); SetRuns({i}); frame(2);
    Check(Logged("ev=gone") && Logged("0:1:200:600"), "another text is a new page");
    Logs.clear(); Alphas.clear(); InterlockedExchange(&AliceDraw::Hide, 0); InterlockedExchange(&AliceDraw::Hold, 1); SetRuns({u}); frame(2);
    Check(Alphas.back() == 230 && Logged("ev=hid v=0"), "MeguLit has no line, or the user wants the game's text: shown from the next frame");
    Logs.clear(); Sleep(600); V::Tick(); AliceDraw::Drain();
    Check(Logged("ev=gone"), "a window that is drawn no more has no characters");
    // a choice: another text sprite, in the same scene
    {
      Raw other; SetRuns({Yes}); other.Set(0x9c, List.data()); other.Set(0xa0, List.data() + List.size());
      Logs.clear(); Alphas.clear(); InterlockedExchange(&AliceDraw::Hide, 1);
      for (int k = 0; k < 3; k++) { V::OnDraw(other.b, nullptr, Call2.b); Sleep(110); V::OnDraw(other.b, nullptr, Call2.b); V::Tick(); } AliceDraw::Drain();
      Check(Logged("ev=opt i=0 n=1 at=200:590:49:36 ") || Logged("ev=opt i=0 n=1 at=200:600:49:26 "), "a choice is told with its place");
      Check(Alphas.back() == 230, "and stays the game's while the message is hidden");
      Logs.clear(); Sleep(350); V::Tick(); Sleep(110); V::Tick(); AliceDraw::Drain();
      Check(Logged("ev=opt i=0 n=0"), "drawn no more, it is gone");
      InterlockedExchange(&AliceDraw::Hide, 0);
    }
    Text2.Int(0, 0x9999); SetRuns({a}); Logs.clear(); frame(2);
    Check(!Logged("ev=g "), "a window that does not lead to a text sprite tells nothing");
    Check(!Logged(" off: "), "after it led there once, a window without text for a while is no reason to give up");
    V::Led = 0; V::Since = 0; frame(); Check(!Logged(" off: "), "a window that never led to its text: a moment is waited");
    Sleep(2100); frame(2);
    Check(Logged(" off: the message window does not lead to its text"), "then the text streams are the source again");
    InterlockedExchange(&AliceDraw::On, 0); InterlockedExchange(&AliceDraw::Hold, 0); V::Tick(); V::Ready = 0;
  }
  /* 7. a sprite a character (2007 to 2010) */
  {
    namespace S = AliceDraw::Stoat;
    S::SetText = S7Text; S::SetRate = S7SetRate; S::Rate = S7Rate; S::Delete = S7Delete; S::DeleteAll = S7All; S::Frame = S7Frame;
    S::PosX = S7X; S::PosY = S7Y; S::Width = S7W; S::Height = S7H;
    for (int r = 0; r < R_COUNT; r++) AliceDraw::H[K_PARTS].lib.fn[r] = r;
    for (int r = 0; r < R_COUNT; r++) AliceDraw::H[K_PARTS].lib.real[r] = false;
    AliceDraw::H[K_PARTS].orig = S::Named;
    AliceDraw::NP = 0; AliceDraw::Applied = 0; AliceDraw::Hide = 0; AliceDraw::Q = Queue{}; Alpha.clear(); PlaceX = 100;
    InterlockedExchange(&AliceDraw::On, 1); AliceDraw::Drain(); Logs.clear();
    auto text = [](int sp, const char *s) { Text t; t.p = s; return S::OnSetText(sp, &t); };
    auto frames = [](int n) { for (int i = 0; i < n; i++) { Sleep(20); S::OnFrame(); } AliceDraw::Drain(); };
    const char *a = "\x82\xa0", *i = "\x82\xa2", *line = "\x82\xa0\n\x82\xa2";
    AliceDraw::VmSaid("\x81\x79\x82\xa0\x81\x7a\n", 7);
    text(5100, i); frames(3);
    Check(Logs.empty(), "no message's character has a sprite yet: nothing is told, the game keeps its text streams");
    AliceDraw::VmSaid(line, 5); text(5000, a); text(5001, i); frames(3);
    Check(Logged("on: the script machine") && Logged("ev=msg m=2") && !Logged("ev=msg m=1") && Logged("5000:0:1:100:560:28:30") && Logged("5001:1:1:128:560:28:30"), "the message and its characters are told, the speaker's plate is not taken for them");
    Logs.clear(); InterlockedExchange(&AliceDraw::Hide, 1); frames(2);
    Check(Alpha[5000] == 0 && Alpha[5001] == 0 && Alpha[5100] == 255, "hidden: only the message's sprites");
    Check(S::OnSetRate(5000, 128) == 1 && Alpha[5000] == 0 && S::OnRate(5000) == 128, "the script is answered what it set");
    InterlockedExchange(&AliceDraw::Hide, 0); frames(2);
    Check(Alpha[5000] == 128 && Alpha[5001] == 255, "shown again as the script wants them");
    // a choice: its characters set one by one, among others
    AliceDraw::LookLoose = S::LookRows; Logs.clear();
    text(5010, "\x82\xcd"); text(5011, i); text(5020, a); text(5021, i); frames(20);
    Check(Logged("ev=opt i=0 n=1 at=380:560:56:30 ") && Logged(YesUtf8) && Alpha[5010] == 255, "a choice's row is told with its place");
    Logs.clear(); S::OnDelete(5010); S::OnDelete(5011); S::OnDelete(5020); S::OnDelete(5021); frames(20);
    Check(Logged("ev=opt i=0 n=0"), "its sprites deleted, it is gone");
    // the log: the message's characters again in sprites of their own, while the message's still stand
    text(5200, a); text(5201, i); frames(3);
    Check(!Logged("5200:") && !Logged("5201:") && !Logged("ev=gone"), "the log over the message: its characters are not the message's");
    // the game opens a page over its message, closes it, and the player hides the window
    S::PosX = S7PageX; S::PosY = S7PageY; S::Width = S7PageW; S::Height = S7PageH; S::Rate = S7PageRate;
    CoverCalls(true);
    Layers = {{5000, {50, true, true, 0}}, {5001, {50, true, true, 0}}, {9000, {40, true, false, 0}}};
    Logs.clear(); frames(8); Check(!Logged("ev=gone"), "the window behind the message covers nothing");
    Layers[9000] = {10000, true, true, 90}; frames(8); Check(!Logged("ev=gone"), "nor does a sprite in front that can be seen through");
    Layers[9000] = {10000, true, false, 0}; frames(8); Check(Logged("ev=gone ids=5000,5001"), "a settings page in front of the message: its characters are not on the screen");
    Logs.clear(); Layers.erase(9000); frames(10); Check(Logged("5000:0:1:") && Logged("5001:1:1:") && !Logged("ev=gone"), "the page is closed: they are back");
    Logs.clear(); Layers[5000].show = Layers[5001].show = false; frames(8); Check(Logged("ev=gone ids=5000,5001"), "the window is hidden: gone");
    Layers[5000].show = Layers[5001].show = true; frames(10); CoverCalls(false); S::Rate = S7Rate;
    // the buttons beside the message are the sprites the script asks about the pointer
    CoverCalls(true); S::PtIn = S::PtInRect = [](int, int, int) { return 0; };
    Layers = {{5000, {50, true, true, 0}}, {5001, {50, true, true, 0}}, {5030, {60, true, true, 0}}, {5031, {60, false, true, 0}}, {9000, {40, true, false, 0}}};
    Logs.clear(); for (int sp : {5030, 5031, 9000}) S::OnPtIn(sp, 0, 0); frames(16);
    { char want[80]; sprintf_s(want, "ev=btn i=0 n=1 at=%d:%d:%d:%d", S7PageX(5030), S7PageY(5030), S7PageW(5030), S7PageH(5030));
      Check(Logged(want), "a button the script watches is told with its place; a hidden one and the message's own window are not"); }
    Logs.clear(); Layers[5030].show = false; frames(16); Check(Logged("ev=btn i=0 n=0"), "the button is put away: told");
    CoverCalls(false);
    Logs.clear(); S::OnDelete(5000); S::OnDeleteAll(); AliceDraw::Drain();
    Check(Logged("ev=gone ids=5000,5001") && AliceDraw::NP == 0, "sprites that are deleted are gone");
    // two dashes in a row are one sprite, set by its size: they are the message's, and what follows them is still found
    InterlockedExchange(&AliceDraw::Hide, 1); S::SetDash = S7Dash; Logs.clear();
    AliceDraw::VmSaid("\x81\x69\x81\x5c\x81\x5c\x82\xa0\x81\x5c\x81\x5c\x81\x42", 14);
    text(5000, "\x81\x69"); S::OnSetDash(5001, 56, 30); text(5002, a); S::OnSetDash(5003, 56, 30); text(5004, "\x81\x42"); frames(3);
    Check(Alpha[5000] == 0 && Alpha[5001] == 0 && Alpha[5002] == 0 && Alpha[5003] == 0 && Alpha[5004] == 0, "a line drawn for dashes does not end the sentence: all of it is hidden");
    Check(Logged("5001:1:2:") && Logged("5002:3:1:") && Logged("5003:4:2:") && Logged("5004:6:1:"), "and told, the dashes as the two characters they stand for");
    S::OnSetDash(5300, 56, 30); frames(2); Check(Alpha[5300] == 255, "a line drawn elsewhere stays the game's");
    S::OnDeleteAll(); AliceDraw::Drain();
    // S49: a look back at the scene before draws another sentence with some of the page's characters in it, all at once, then the page again
    AliceDraw::Restart = S::Never;
    // (the look back deletes the page's characters one by one, the last first)
    auto back = [] { while (!Alpha.empty()) S::OnDelete(Alpha.rbegin()->first); };
    const char *open = "\x81\x75", *chi = "\x88\xe1", *u = "\x82\xa4", *so = "\x82\xbb", *q = "\x81\x48", *close = "\x81\x76";
    AliceDraw::VmSaid("\x81\x75\x88\xe1\x82\xa4\x81\x48\x81\x76", 10); text(5000, open); text(5001, chi); text(5002, u); text(5003, q); text(5004, close); frames(3);
    Logs.clear(); back(); text(5000, open); text(5001, so); text(5002, chi); text(5003, u); text(5004, close); frames(3);
    Check(!Logged("ev=g ") && Alpha[5000] == 255 && Alpha[5002] == 255 && Alpha[5003] == 255, "the scene before a page of one row is the game's own picture");
    S::OnDeleteAll();
    AliceDraw::VmSaid("\x81\x75\x88\xe1\x82\xa4", 6); AliceDraw::VmSaid("\x81\x40\x81\x5c\x81\x5c\x81\x48\x81\x76", 10);
    auto page = [&] { text(5000, open); text(5001, chi); text(5002, u); S::OnSetDash(5003, 56, 30); text(5005, q); text(5006, close); };
    page(); frames(3); Check(Alpha[5000] == 0 && Alpha[5006] == 0, "a page of two rows is hidden");
    Logs.clear(); back(); text(5000, open); text(5001, so); text(5002, chi); text(5003, u); text(5004, close); frames(3);
    Check(!Logged("ev=g ") && Alpha[5000] == 255 && Alpha[5002] == 255 && Alpha[5003] == 255 && Alpha[5004] == 255, "the scene before is the game's own picture: none of its characters is taken for the page's");
    back(); page(); text(5007, u); frames(3); Check(Alpha[5000] == 255, "nor is a sentence that only begins like the page");
    Logs.clear(); back(); page(); frames(3);
    Check(Alpha[5000] == 0 && Alpha[5002] == 0 && Alpha[5003] == 0 && Alpha[5006] == 0 && Logged("5000:0:1:") && Logged("5003:0:2:") && Logged("5006:3:1:"), "back at the page: both of its rows are hidden and told again");
    // S49: a saved game read back deletes every sprite at once and draws its sentence with no message of the script machine
    auto loaded = [&] { text(6000, open); text(6001, so); S::OnSetDash(6002, 56, 30); text(6004, u); text(6100, chi); text(6101, q); text(6102, close); };
    auto log = [&] { for (int row = 7000; row < 7500; row += 100) { text(row, open); text(row + 1, so); text(row + 2, q); text(row + 3, close); } };
    Logs.clear(); S::OnDeleteAll(); log(); frames(4); Check(!Logged("ev=msg") && !Logged("ev=g ") && Alpha[7000] == 255, "the log page is not read as a sentence");
    Logs.clear(); S::OnDeleteAll(); text(7000, so); loaded(); frames(4);
    Check(Alpha[6000] == 0 && Alpha[6002] == 0 && Alpha[6004] == 0 && Alpha[6100] == 0 && Alpha[6102] == 0 && Alpha[7000] == 255, "a saved game is read back: the sentence it stands at is hidden, both rows of it");
    Check(Logged("ev=msg") && Logged("6000:0:1:") && Logged("6002:2:2:") && Logged("6004:4:1:") && Logged("6100:0:1:") && Logged("6102:2:1:"), "and told with its characters");
    Logs.clear(); back(); AliceDraw::VmSaid(a, 2); text(5000, a); frames(3); Check(Alpha[5000] == 0 && Logged("5000:0:1:"), "the next message goes on as ever");
    // the same before the session has shown a sentence
    auto fresh = [] { S::OnDeleteAll(); AliceDraw::Q = Queue{}; S::Rows = 0; S::MsgAt = {}; AliceDraw::VmProven = false; S::OnDeleteAll(); AliceDraw::Drain(); Logs.clear(); };
    fresh(); loaded(); frames(4); Check(Alpha[6000] == 0 && Alpha[6102] == 0 && Logged("on: the script machine") && Logged("ev=msg") && Logged("6102:2:1:"), "the session begins with a saved game: its sentence is hidden and told");
    fresh(); loaded(); text(7000, so); frames(4); Check(Alpha[6000] == 255 && !Logged("ev=msg"), "with other writing on the screen nothing says which is the sentence: left alone");
    fresh(); text(7000, so); text(7001, u); frames(4); Check(Alpha[7000] == 255 && !Logged("ev=msg"), "nor is a title a sentence");
    S::OnDeleteAll(); AliceDraw::VmProven = true; AliceDraw::Drain();
    Logs.clear(); InterlockedExchange(&AliceDraw::Hide, 1); AliceDraw::VmSaid(a, 2); text(5000, a); InterlockedExchange(&AliceDraw::On, 0); S::OnFrame();
    Check(Alpha[5000] == 255 && AliceDraw::NP == 0, "MeguLit is gone: the sprites are given back with the next frame");
    AliceDraw::Hide = 0;
    /* the library itself, with LunaHook's own hook on SP_SetTextSprite */
    HMODULE lib = LoadLibraryA("StoatSpriteEngine.dll");
    Check(lib != nullptr, "the stand-in sprite library is there");
    if (lib)
    {
      auto setText = (int(__cdecl *)(int, void *))GetProcAddress(lib, "SP_SetTextSprite");
      MH_Initialize();
      ModuleReturn::Start([](const ModuleReturn::Said &) {});
      TextHookAt = (FARPROC)setText;
      MH_CreateHook((void *)setText, (void *)&TextHookGate, (void **)&TextHookNext); MH_EnableHook((void *)setText);
      Control c = {}; c.lib[K_SPRITE].set = true; strcpy_s(c.lib[K_SPRITE].name, "StoatSpriteEngine");
      AliceDraw::VmProven = false; AliceDraw::NP = 0; AliceDraw::Q = Queue{}; AliceDraw::Failed = false;
      Text t; t.p = a;
      Check(!S::Install(c) && setText(1, &t) == 1 && TextHookSaw == 1, "no script machine found: the game's only text hook is left alone");
      MeguLitVmHooked = 1;
      Check(S::Install(c) && !TextHookAt, "the script machine is hooked: the sprite call is taken over");
      InterlockedExchange(&AliceDraw::On, 1); AliceDraw::Drain(); Logs.clear();
      MeguLitVmMessage(line, 5); setText(5000, &t); AliceDraw::Drain();
      Check(Logged("on: the script machine") && Logged("ev=msg"), "a character the game sets is seen through the library's own export");
      // S49: on its way to the title the game unloads its libraries and loads them again, at another address
      for (int round = 0; round < 2; round++)
      {
        void *was = (void *)lib; FreeLibrary(lib);
        void *taken = round ? VirtualAlloc(was, 0x1000, MEM_RESERVE, PAGE_NOACCESS) : nullptr;
        lib = LoadLibraryA("StoatSpriteEngine.dll");
        Check(lib && (round ? taken && (void *)lib != was : true), round ? "the library is loaded again somewhere else" : "the library is loaded again");
        setText = (int(__cdecl *)(int, void *))GetProcAddress(lib, "SP_SetTextSprite");
        auto frame = (int(__cdecl *)())GetProcAddress(lib, "Update");
        auto rate = (int(__cdecl *)(int))GetProcAddress(lib, "SP_GetBlendRate");
        Logs.clear(); frame(); AliceDraw::Drain();
        Check(Logged("ev=gone") && AliceDraw::NP == 0, "the characters of before went with it");
        AliceDraw::Hide = 1; Logs.clear(); MeguLitVmMessage(line, 5); setText(5000, &t); for (int n = 0; n < 4; n++) { Sleep(20); frame(); } AliceDraw::Drain();
        Check(Logged("ev=msg") && Logged("5000:0:1:") && S::Rate(5000) == 0 && rate(5000) == 255, "the first message after that is read and hidden as before");
        AliceDraw::Hide = 0; frame();
      }
      InterlockedExchange(&AliceDraw::On, 0);
    }
  }
  {
    // ---- 8 ----
    namespace C = AliceDraw::Chars;
    Image m; m.code.assign(0x9000, 0x90); m.data.assign(0x400, 0);
    const uint32_t show = Name(m, 0x10, "SetShow"), only = Name(m, 0x40, "SP_Only");
    Resolver(m, 0x1000, show, 0x403000); Resolver(m, 0x6000, show, 0x404000); Resolver(m, 0x6100, only, 0x405000);
    const Seg code = {m.codeVa, m.code.data(), (uint32_t)m.code.size()}, data = {m.dataVa, m.data.data(), (uint32_t)m.data.size()};
    uint32_t where = 0;
    Check(FindNamed(&code, 1, data, "SP_Only", 0, &where) == 0x405000 && where, "a function is found by its name");
    Check(FindNamed(&code, 1, data, "SetShow", 0) == 0, "a name two libraries have is refused without a neighbour");
    Check(FindNamed(&code, 1, data, "SetShow", where) == 0x404000, "of two, the one beside its own library's others");

    Alpha.clear(); Shown.clear(); Released.clear(); AliceDraw::NP = 0; AliceDraw::Q = Queue{}; AliceDraw::Applied = 0; AliceDraw::LookLoose = nullptr; AliceDraw::Restart = nullptr;
    for (int r = 0; r < R_COUNT; r++) AliceDraw::H[K_PARTS].lib.fn[r] = AliceDraw::H[K_LOG].lib.fn[r] = r;
    AliceDraw::H[K_PARTS].orig = C::Named;
    C::SetChar = C8Char; C::SetPos = C8Pos; C::SetRate = C8Rate; C::Rate = S7Rate; C::SetShow = C8Show; C::Delete = S7Delete; C::Drop = S7Delete;
    C::Clear = C8Clear; C::Save = C8Save; C::Frame = S7Frame; C::AddText = C8Add; C::Width = C8Width; C::Descent = C8Descent;
    int size = 40, type = 0, rgb[3] = {255, 128, 0}; float bold = 0, edge = 1.5f;
    Values ink; for (int i = 0; i < 3; i++) ink.p[i] = &rgb[i];
    Values font; font.p[0] = &type; font.p[1] = &size; font.p[2] = &ink; font.p[3] = &bold; font.p[4] = &edge;
    auto put = [&](int id, const char *s, int x) { Text t; t.p = s; int w = 0; C::OnWidth(&t, &w); C::OnSetChar(id, &t, &font); C::OnSetPos(id, x, 586); C::OnSetRate(id, 255); };
    auto frames = [&](int n) { for (int i = 0; i < n; i++) { Sleep(20); C::OnFrame(); } AliceDraw::Drain(); };
    InterlockedExchange(&AliceDraw::Hide, 1); InterlockedExchange(&AliceDraw::On, 1);
    Text line; line.p = "\x82\xcd\x82\xa2"; C::OnAddText(&line);
    Logs.clear(); put(1, "\x82\xcd", 100); put(2, "\x82\xa2", 133); frames(20);
    // the line is 40 high, the character 33 wide: 2 of edge around it. It stands on 586+2+40-6, and its square of 33 reaches 4 below that
    Check(Logged(":102:593:33:33") && Logged(":135:593:33:33"), "a character's square is told without the font's line spacing and its edge");
    Check(Logged("c=ff8000"), "with the colour of the font");
    Check(Alpha[1] == 0 && C::OnRate(1) == 255, "it is out of sight and the script is answered its own alpha");
    C::OnSave(0); Check(C8Saved == 255 && Alpha[1] == 0, "a saved game holds the character as the script shows it");
    Logs.clear(); C::OnSetShow(1, 0); C::OnSetShow(2, 0); frames(2); Check(Logged("ev=gone ids=1,2"), "a window put away takes its line along");
    Logs.clear(); C::OnSetShow(1, 1); C::OnSetShow(2, 1); frames(20); Check(Logged(":102:593:33:33"), "and it is told again when it comes back");
    Logs.clear(); C::OnDrop(2); frames(2); Check(Logged("ev=gone ids=2") && AliceDraw::NP == 1, "a sprite the script lets go is gone");

    // MeguLit ended from outside: the file still asks for hiding, nobody is there
    char dir[MAX_PATH], was[MAX_PATH] = "", path[MAX_PATH + 64]; GetTempPathA(MAX_PATH, dir); GetEnvironmentVariableA("TMP", was, MAX_PATH);
    strcat_s(dir, "megulit-alicedraw\\t"); CreateDirectoryA(dir, nullptr); SetEnvironmentVariableA("TMP", dir);
    sprintf_s(path, "%s\\MeguLit", dir); CreateDirectoryA(path, nullptr); strcat_s(path, "\\draw"); CreateDirectoryA(path, nullptr);
    sprintf_s(path, "%s\\MeguLit\\draw\\%lu.txt", dir, GetCurrentProcessId());
    FILE *file = nullptr; fopen_s(&file, path, "wb"); if (file) { fputs("#cfg roles=0 aliceText=1 aliceHide=1\r\n#alice chars ChipmunkSpriteEngine n=123\r\n", file); fclose(file); }
    Control c; AliceDraw::On = 0; AliceDraw::Asked(c);
    Check(AliceDraw::Asked(c), "the file asks and MeguLit is there");
    host_connected = false; Check(!AliceDraw::Asked(c), "MeguLit is gone, its file is not: nothing is asked for"); host_connected = true;
    DeleteFileA(path); SetEnvironmentVariableA("TMP", was);
    C::OnFrame(); Check(Alpha[1] == 255 && AliceDraw::NP == 0, "and the characters are given back with the next frame");
    AliceDraw::Hide = 0;
  }
  printf("%d checks, %d failures\n", Checks, Failures);
  return Failures;
}

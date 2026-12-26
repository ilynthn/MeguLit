// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on DxLib and Wolf RPG Editor: the rules that find the routines (DxTextSig.h, WolfBodySig.h) on a program put together
// here, and the real detours (DxText.h, WolfBody.h, DxLibBody.h) on a stand-in library and message window. Exit code = failures.
#include "stub/BodyObserver.h"
#include <intrin.h>
#include <new>
#include "../WolfBody.h"
#include "../DxLibBody.h"

// ---- a program: 'string' is called four times, 'window' four times in a row of update/draw pairs, 'other' has the same shape and fewer arguments
struct Program {
  std::vector<unsigned char> b = std::vector<unsigned char>(0x6000, 0xcc); enum { Va = 0x400000, Text = 0x1000, End = 0x5000, Say = 0x5100, Name = 0x5200 };
  size_t at = 0x3000;
  void put(std::initializer_list<int> v) { for (int x : v) b[at++] = (unsigned char)x; }
  void call(int flag, unsigned to, unsigned clean) {
    put({0x90, 0x90, 0x6a, flag, 0xe8}); const unsigned rel = to - (unsigned)(at + 4); memcpy(&b[at], &rel, 4); at += 4;
    put({0x90}); if (clean < 0x80) put({0x83, 0xc4, (int)clean}); else { put({0x81, 0xc4}); memcpy(&b[at], &clean, 4); at += 4; }
  }
  // the GCC way (a game built with the library's MinGW package): every argument written with mov, the first one last, the place of
  // the text as two floats in the 4th and 5th (xy); after the call at most the caller's own room is freed (room: an add esp of that size)
  void gcc(int flag, unsigned to, unsigned args, unsigned room, bool xy) {
    for (unsigned d = args - 4; d; d -= 4) if (xy && (d == 12 || d == 16)) put({0xd9, 0x5c, 0x24, (int)d}); else put({0xc7, 0x44, 0x24, (int)d, 0, 0, 0, 0});
    put({0xc7, 0x04, 0x24, flag, 0, 0, 0, 0xe8}); const unsigned rel = to - (unsigned)(at + 4); memcpy(&b[at], &rel, 4); at += 4;
    if (room) { put({0x81, 0xc4}); memcpy(&b[at], &room, 4); at += 4; put({0x5b, 0xc3}); }
  }
  explicit Program(bool calls = true) {
    for (unsigned f : {0x1200u, 0x1300u, 0x1400u}) b[f] = 0x55;
    memcpy(&b[Say], "Can't Draw Message.", 20); memcpy(&b[Name], "\x82\x63\x82\x77\x83\x89\x83\x43\x83\x75\x83\x89\x83\x8a", 15);
    const unsigned say = Va + Say; b[0x1290] = 0x68; memcpy(&b[0x1291], &say, 4);
    for (int i = 0; i < 0x40; i++) put({0x90});
    if (!calls) return;
    for (int k = 0; k < 4; k++) call(k & 1, 0x1400, 0x48);
    for (int k = 0; k < 4; k++) call(k & 1, 0x1300, 0x30);
  }
  void windows() { for (int k = 0; k < 4; k++) call(k & 1, 0x1200, 4); }
  CodePattern::Image image() const { return {b.data(), Va, (unsigned)b.size(), Va + Text, End - Text}; }
};
static void Signatures() {
  Program p; p.windows(); CodePattern::Image m = p.image(); auto calls = DxTextSig::Calls(m); unsigned say = 0;
  DxTextSig::Hit d = DxTextSig::Find(m, calls); Check(DxTextSig::Library(m) && d.at == 0x401400 && d.abi && d.abi->clean == 0x48, "the string draw is found by its arguments");
  Check(WolfBodySig::Wolf(m, &say) && say == 0x405100, "the program says it is a Wolf RPG Editor game");
  const WolfBodySig::Hit w = WolfBodySig::Find(m, calls, say);
  Check(w.draw == 0x401200 && w.render > w.update && w.update > 0x403000, "the message window's two calls are the first pair");
  p.windows(); m = p.image(); calls = DxTextSig::Calls(m); Check(!WolfBodySig::Find(m, calls, say).draw, "two places that fit: nothing is taken over");
  Program q; for (int k = 0; k < 4; k++) q.call(k & 1, 0x1200, 0x54); m = q.image(); Check(!DxTextSig::Find(m, DxTextSig::Calls(m)).at, "two string draws: nothing is taken over");
  Program g(false); for (int k = 0; k < 5; k++) g.gcc(k & 1, 0x1400, 0x80, k < 2 ? 0x8c : 0, true); for (int k = 0; k < 3; k++) g.gcc(k & 1, 0x1300, 0x34, 0, false);
  m = g.image(); d = DxTextSig::Find(m, DxTextSig::Calls(m));
  Check(d.at == 0x401400 && d.abi && d.abi->clean == 0x80, "built with MinGW: the stores before the call tell the arguments, not the add esp after it; a helper without the place is not it");
}

// ---- a stand-in library (the 18 arguments of the older versions) and a game's screen
static std::string Screen;
static __declspec(noinline) int __cdecl Library(int draw, int, int, int, int, int, int, int, const char *text, DWORD, int, const RECT *, int, DWORD, int, int len, int, SIZE *size) {
  if (len < 0) len = (int)strlen(text);
  if (size) { size->cx = len * 12; size->cy = 24; }
  if (draw) Screen.append(text, len);
  return 0;
}
static decltype(&Library) volatile LibraryCall = &Library;
static const RECT Canvas = {0, 0, 640, 480};
static void Print(const char *s, int x, int y) { SIZE size; LibraryCall(1, x, y, 0, 0, 0, 0, 0, s, 0xffffff, 0, &Canvas, 0, 7, 0, (int)strlen(s), 0, &size); }
struct Window { int head; std::string text; size_t shown; int x, y; uintptr_t back; };
static __declspec(noinline) int __fastcall DrawWindow(Window *w, int, int render) {
  if (!w->back && render) w->back = (uintptr_t)_ReturnAddress();
  if (render) for (size_t i = 0; i < w->shown; i += 2) Print(w->text.substr(i, 2).c_str(), w->x + (int)i * 12, w->y);
  return 1;
}
static decltype(&DrawWindow) volatile DrawWindowCall = &DrawWindow;
static Window Message = {0, "\x82\xa0\x82\xa2\x82\xa4", 2, 40, 360, 0}, Options = {0, "\x82\xa9\x82\xab", 4, 200, 200, 0}; // あいう, かき (CP932)
static __declspec(noinline) void Loop() { DrawWindowCall(&Message, 0, 0); DrawWindowCall(&Message, 0, 1); DrawWindowCall(&Options, 0, 0); DrawWindowCall(&Options, 0, 1); }
static void Scene() { Screen.clear(); Loop(); }

// what a text hook on the stream reads: the text at the moment it is said
static std::string Spoken; static void __cdecl Keep(const char *s) { Spoken = s; }
static bool Listen() { void *was; return MH_CreateHook((void *)&BodyStream::Speak, (void *)Keep, &was) == MH_OK && MH_EnableHook((void *)&BodyStream::Speak) == MH_OK; }
static void Wolf() {
  Scene(); Check(Screen == "\x82\xa0\x82\xa9\x82\xab", "the stand-in game draws");
  WolfBody::Hit.draw = (unsigned)(uintptr_t)&DrawWindow; WolfBody::Hit.render = (unsigned)Message.back; DxText::Hit.at = (unsigned)(uintptr_t)&Library; DxText::Hit.abi = DxTextSig::AbiOf(0x48);
  Check(MH_Initialize() == MH_OK && WolfBody::Install() && Listen(), "the detours are in");
  Scene(); Check(Screen == "\x82\xa0\x82\xa9\x82\xab" && !Logged("engine=wolf"), "not asked: the game's own picture, nothing told");
  WolfBody::Hide = 1; Scene(); Check(Screen == "\x82\xa9\x82\xab", "asked: the message is not drawn, the options are");
  Check(Logged("typing=", "canvas=640,480 size=24 color=ffffffff pen=40,360,24 text=あ"), "its first character's place is told at once");
  Message.shown = 6; Scene(); Sleep(150); Scene();
  Check(Screen == "\x82\xa9\x82\xab" && Logged("body=", "pen=40,360,24;64,360,24;88,360,24 text=あいう"), "the whole message with all its places");
  Check(Spoken == "あいう", "its text goes to the stream");
  Logs.clear(); WolfBody::Hide = 0; Scene(); Check(Screen == "\x82\xa0\x82\xa2\x82\xa4\x82\xa9\x82\xab" && Logged("cleared="), "hide off: the next picture has the text again");
  WolfBody::Hide = 1; host_connected = false; Scene(); Check(Screen.size() == 10, "MeguLit went away: the game draws its text"); host_connected = true;
  Message.text = "\x82\xa0\xf0\x40\x82\xa4"; Scene(); Scene(); Check(Screen.compare(0, 6, Message.text) == 0, "a page with a character the reader does not have stays the game's"); // a user-defined character
  unsigned cw = 0; __asm { fnstcw word ptr cw }
  Check((cw & 0xffff) == 0x27f || (cw & 0xffff) == 0x37f, "the game's floating point state is its own");
}
// a game that leaves its message window empty and types its dialogue as pictures of text, half transparent: the library draws each
// character at 0,0 of a small picture of its own and pastes that where DrawStringToHandle was told (a build of 2010)
static RECT Area = {0, 0, 640, 480};
static __declspec(noinline) int __cdecl DrawStringToHandle(int x, int y, const char *s, DWORD color, int font, int edge, int vertical) {
  const RECT was = Area; SIZE size; LibraryCall(0, 0, 0, 0, 0, 0, 0, 0, s, 0, 0, nullptr, 0, font, 0, -1, 0, &size);
  RECT clip = {0, 0, 24, 26}; Area = clip; LibraryCall(1, 0, 0, 0, 0, 0, 0, 0, s, color, 0, &clip, 1, font, edge, -1, vertical, &size); Area = was;
  return x + y;
}
static decltype(&DrawStringToHandle) volatile Blend = &DrawStringToHandle;
static __declspec(noinline) void Pictures(const std::string &line) {
  Screen.clear(); for (size_t i = 0; i < line.size(); i += 2) Blend(54 + (int)i * 12, 394, line.substr(i, 2).c_str(), 0xffffffff, 7, 0, 0);
  Loop(); Sleep(16);
}
static void TextPictures() {
  using namespace WolfBody;
  Message.text = "\x82\xa0\x82\xa2\x82\xa4"; Message.shown = 0; Page.leave(); Talks = false; Letters.clear(); DxText::Hit.area = (unsigned)(uintptr_t)&Area; Options.shown = 0;
  DxText::Window = CreateWindowExA(0, "STATIC", "", WS_POPUP, 0, 0, 640, 480, nullptr, nullptr, nullptr, nullptr);
  Pictures(""); Logs.clear(); Spoken.clear(); bool shown = false; const std::string line = "\x82\xa9\x82\xab\x82\xad\x82\xaf\x82\xb1"; // かきくけこ
  for (size_t n = 2; n <= line.size(); n += 2) for (int k = 0; k < 2; k++) { Pictures(line.substr(0, n)); shown |= !Screen.empty(); }
  for (int i = 0; i < 50; i++) { Pictures(line); shown |= !Screen.empty(); }
  Check(!shown, "dialogue typed as pictures of text is not drawn, from its first character");
  Check(Logged("engine=wolf body=", "canvas=640,480 size=24 color=ffffffff pen=54,394,24;78,394,24;102,394,24;126,394,24;150,394,24 text=かきくけこ"), "each character's place is where the game wanted it, not where the library's small picture has it");
  Check(Spoken == "かきくけこ", "its text goes to the stream");
  Logs.clear(); for (int i = 0; i < 8; i++) Pictures(""); Check(Logged("cleared="), "the picture is gone: so is the reader's line");
  Hide = 0; Pictures(line); Check(Screen == line, "hide off: the game's pictures again"); Hide = 1;
  // where the window speaks, pictures of text are never touched, typed or not
  Lane.~Lane(); new (&Lane) DxTextLane::Lane(Page); Message.shown = 6; Pictures(""); Message.shown = 0; shown = true;
  for (size_t n = 2; n <= line.size(); n += 2) { Pictures(line.substr(0, n)); shown &= Screen == line.substr(0, n); }
  Check(shown, "a game that speaks in its message window keeps its pictures of text");
  DestroyWindow(DxText::Window); DxText::Window = nullptr;
}
static void DxLib() {
  DxText::Take = DxLibBody::Take; DxText::Pump = nullptr; Logs.clear(); DxLibBody::Hide = 1;
  Screen.clear(); Print("\x82\xa0", 40, 360); Check(Screen == "\x82\xa0", "drawn for a window of another shape (here: none), the text stays the game's");
  // a window of the canvas' shape that nobody sees; the game draws its first character once and goes on to wait for messages
  DxLibBody::Window = CreateWindowExA(0, "STATIC", "", WS_POPUP, 0, 0, 640, 480, nullptr, nullptr, nullptr, nullptr);
  Screen.clear(); Print("\x82\xa2", 40, 400); Check(Screen.empty(), "the first character that may be the dialogue is held");
  DxLibBody::OnFrame(); Sleep(80); DxLibBody::OnFrame(); Check(Screen == "\x82\xa2", "not drawn again by the game, it is drawn after all, with the game's own arguments");
  Print("\x82\xa4", 64, 400); Check(Screen == "\x82\xa2\x82\xa4", "the next one on that row is the game's at once");
  DestroyWindow(DxLibBody::Window);
}
int main() { Signatures(); Wolf(); TextPictures(); DxLib(); return Result(); }

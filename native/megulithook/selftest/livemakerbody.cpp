// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on LiveMaker (LiveMakerBody.h): the real detours on a stand-in message component with the engine's object layout (a
// list of pages, a page of rows, a row of characters, all asked through their class tables). Exit code = failures.
#include "stub/BodyObserver.h"
#include "../LiveMakerBody.h"
static __declspec(naked) void Count() { __asm { mov eax, [eax + 4]
  ret } }
static __declspec(naked) void Item() { __asm { mov eax, [eax + edx * 4 + 8]
  ret } }
#define FIELD(name, at) static __declspec(naked) void name() { __asm mov eax, [eax + at] __asm ret }
FIELD(W, 0x60) FIELD(H, 0x64) FIELD(Ink, 0x68) FIELD(Code, 0x6c) FIELD(X, 0x70) FIELD(Y, 0x74) FIELD(Opacity, 0x78)
static std::vector<DWORD *> Seen;
static void __cdecl DrawC(DWORD *g) { Seen.push_back(g); }
static __declspec(naked) void DrawStub() { __asm { push eax
  call DrawC
  add esp, 4
  xor eax, eax
  ret } }
static DWORD P(const void *p) { return (DWORD)(uintptr_t)p; }
enum { DrawSlot = 0x108, OpacitySlot = 0xe0 };
static DWORD GlyphClass[0x80], ListClass[8], CanvasClass[0x20], BoxClass[8], Shared[0x20], Canvas[4];
struct Glyph { DWORD at[0x20]; };
struct Row { DWORD table = P(ListClass), n = 0, item[16] = {}; };
struct Box { DWORD at[0x40] = {}; Row page, row; DWORD list[1] = {}, pages[3] = {}; Glyph glyph[16] = {}; };
static void __cdecl PaintC(Box *b) {
  for (DWORD i = 0; i < b->row.n; i++) if (b->glyph[i].at[0x78 / 4]) LiveMakerBody::Virtual((const BYTE *)&b->glyph[i], DrawSlot, 0);
}
static __declspec(naked) void PaintStub() { __asm { push eax
  call PaintC
  add esp, 4
  ret } }
static __declspec(naked) void __cdecl PaintCall(Box *) { __asm { mov eax, [esp + 4]
  jmp PaintStub } }
static void(__cdecl *volatile Paint)(Box *) = PaintCall;
static void Fill(Box &b, const std::vector<int> &codes, size_t shown, int linked = -1) {
  b.at[0] = P(BoxClass); b.at[0xc4 / 4] = P(b.pages); b.at[0xc8 / 4] = 0; b.at[0x30 / 4] = 1; b.pages[1] = P(b.list); b.pages[2] = 1; b.list[0] = P(&b.page);
  b.page.n = 1; b.page.item[0] = P(&b.row); b.row.n = (DWORD)codes.size();
  for (size_t i = 0; i < codes.size(); i++) {
    DWORD *g = b.glyph[i].at; memset(g, 0, sizeof b.glyph[i]); g[0] = P(GlyphClass); g[1] = P(Shared); g[0x40 / 4] = 0; g[0x48 / 4] = 24; // the picture's rectangle: left 0, right 24
    g[0x60 / 4] = 24; g[0x64 / 4] = 24; g[0x68 / 4] = 0x0000ff; g[0x6c / 4] = codes[i]; g[0x70 / 4] = 40 + 24 * (DWORD)i; g[0x74 / 4] = 360; g[0x78 / 4] = i < shown ? 255 : 0; g[0x28 / 4] = (int)i == linked;
    b.row.item[i] = P(&b.glyph[i]);
  }
}
// what a text hook on the stream reads: the text at the moment it is said
static std::string Spoken; static void __cdecl Keep(const char *s) { Spoken = s; }
static bool Listen() { void *was; return MH_CreateHook((void *)&BodyStream::Speak, (void *)Keep, &was) == MH_OK && MH_EnableHook((void *)&BodyStream::Speak) == MH_OK; }
static size_t Drawn(Box &b) { Seen.clear(); Paint(&b); return Seen.size(); }
// the parts of the routine that measures a character, as two builds have them: they hold the style in another register
static bool Measured(std::vector<unsigned char> code) {
  code.resize(0x200); LiveMakerBodySig::Hit h; const unsigned at = P(code.data());
  return LiveMakerBodySig::Measure({code.data(), at, 0x200, at, 0x200}, &h) && h.size == 0x14 && h.baseSize == 4 && h.border == 0x28 && h.shadow == 0x2c && h.baseBorder == 0x90 && h.baseShadow == 0x94;
}
// the game's window on one thread; an animated picture on another, which paints the box once and then waits for its next frame
static volatile LONG Asked = 0; static DWORD AskedOn = 0; static HANDLE Frame;
static void Ask() { AskedOn = GetCurrentThreadId(); InterlockedIncrement(&Asked); }
static DWORD WINAPI WindowOwner(void *) {
  HWND window = CreateWindowA("STATIC", "", WS_POPUP | WS_VISIBLE | WS_DISABLED, -4000, -4000, 640, 480, nullptr, nullptr, nullptr, nullptr); MSG m;
  while (GetMessageA(&m, nullptr, 0, 0) > 0) DispatchMessageA(&m);
  DestroyWindow(window); return 0;
}
static DWORD WINAPI PictureThread(void *box) { MSG m; PeekMessageA(&m, nullptr, 0, 0, PM_NOREMOVE); Drawn(*(Box *)box); SetEvent(Frame); Sleep(3000); return 0; }
int main() {
  Check(Measured({0x85, 0xdb, 0x74, 8, 0x8b, 0x43, 0x14, 0x89, 0x47, 4, 0xeb, 5, 0x33, 0xc0, 0x89, 0x47, 4, 0x83, 0x7f, 4, 0, 0x75, 9, 0x8b, 0x46, 0x10, 0x8b, 0x40, 4, 0x89, 0x47, 4,
      0x83, 0x7b, 0x28, 0, 0x7d, 0x1d, 0x8b, 0x46, 0x10, 0x8b, 0x80, 0x90, 0, 0, 0, 3, 0xc0, 1, 7, 0x83, 0x7b, 0x2c, 0, 0x7d, 0x19, 0x8b, 0x46, 0x10, 0x8b, 0x80, 0x94, 0, 0, 0, 1, 7}), "the size, outline and shadow are read out of the measuring routine");
  Check(Measured({0x85, 0xf6, 0x74, 8, 0x8b, 0x46, 0x14, 0x89, 0x47, 4, 0xeb, 5, 0x33, 0xc0, 0x89, 0x47, 4, 0x83, 0x7f, 4, 0, 0x75, 9, 0x8b, 0x43, 0x10, 0x8b, 0x40, 4, 0x89, 0x47, 4,
      0x83, 0x7e, 0x28, 0, 0x7d, 0x1d, 0x8b, 0x43, 0x10, 0x8b, 0x80, 0x90, 0, 0, 0, 3, 0xc0, 1, 7, 0x83, 0x7e, 0x2c, 0, 0x7d, 0x19, 0x8b, 0x43, 0x10, 0x8b, 0x80, 0x94, 0, 0, 0, 1, 7}), "also in the build that swapped the registers");
  ListClass[2] = P(&Count); ListClass[3] = P(&Item); CanvasClass[0x34 / 4] = 0; BoxClass[0] = 0;
  GlyphClass[0x10 / 4] = P(&W); GlyphClass[0x14 / 4] = P(&H); GlyphClass[0x30 / 4] = P(&Ink); GlyphClass[0x58 / 4] = P(&Code); GlyphClass[0x78 / 4] = P(&X); GlyphClass[0x7c / 4] = P(&Y);
  GlyphClass[OpacitySlot / 4] = P(&Opacity); GlyphClass[DrawSlot / 4] = P(&DrawStub);
  static DWORD Picture[0x20]; Picture[0] = P(CanvasClass); Picture[0x60 / 4] = 640; Picture[0x64 / 4] = 480; CanvasClass[0x34 / 4] = P(&W); CanvasClass[0x30 / 4] = P(&H); Shared[0x34 / 4] = P(Picture);
  LiveMakerBodySig::Hit &h = LiveMakerBody::Hit; h.page = P(BoxClass); h.draw = P(&DrawStub); h.paint = P(&PaintStub); h.drawSlot = DrawSlot; h.opacity = OpacitySlot; h.pages = 0xc4; h.at = 0xc8; h.clip = 0x40; h.shown = 0x30; h.parent = 0x34; h.decor = 0x20; h.ruby = 0x10; h.link = 0x28; h.linkText = 0;
  h.size = 0x14; h.border = 0x28; h.shadow = 0x2c; h.baseSize = 4; h.baseBorder = 0x50; h.baseShadow = 0x54; Shared[1] = 24;
  static Box name, box;
  Check(MH_Initialize() == MH_OK && LiveMakerBody::Install() && Listen(), "the detours are in");
  Fill(name, {0x82a9, 0x82ab}, 2); Fill(box, {0x82a0, 0x82a2, 0x82a4}, 1);
  Check(Drawn(box) == 1 && !Logged("engine=livemaker"), "not asked: the game draws, nothing is told");
  LiveMakerBody::Hide = 1; Check(Drawn(name) == 2, "a component whose text never appears one by one stays the game's");
  Check(Drawn(box) == 0 && Logged("typing=", "at=0 canvas=640,480 size=24 color=ffff0000 pen=40,360,24 text=あ"), "the typed character is not drawn, its place is told");
  Fill(box, {0x82a0, 0x82a2, 0x82a4}, 3); Drawn(box); LiveMakerBody::Page.tick(GetTickCount() + 150);
  Check(Logged("body=", "text=あいう") && Spoken == "あいう", "the whole message once its last character is there");
  Logs.clear(); LiveMakerBody::Hide = 0; Check(Drawn(box) == 3 && Logged("cleared="), "hide off: the game draws it again");
  LiveMakerBody::Hide = 1; host_connected = false; Check(Drawn(box) == 3, "MeguLit went away: the game draws its text"); host_connected = true;
  Fill(box, {0x82a0, 0x82a2, 0x82a4}, 3, 2); Check(Drawn(box) == 1 && Seen[0] == box.glyph[2].at, "a character with a link (a choice) stays the game's");
  Fill(box, {0x82a0, 0xf040}, 2); Check(Drawn(box) == 2, "a page with a character the reader does not have stays the game's");
  // the log of the game, shown in the same box: two earlier lines at once
  const std::vector<int> one = {0x82a0, 0x82a2, 0x82a4, 0x82a6, 0x82a8, 0x82a9}, two = {0x82ab, 0x82ad, 0x82af, 0x82b1, 0x82b3, 0x82b5}, now = {0x82b7, 0x82b9, 0x82bb};
  for (const std::vector<int> &line : {one, two, now}) { Fill(box, line, 1); Drawn(box); Fill(box, line, line.size()); Drawn(box); LiveMakerBody::Page.tick(GetTickCount() + 150); }
  std::vector<int> both = one; both.insert(both.end(), two.begin(), two.end());
  Logs.clear(); Spoken.clear(); Fill(box, both, both.size());
  Check(Drawn(box) == both.size() && !Logged("typing=") && !Logged("body=") && Spoken.empty(), "the log in the box of the dialogue stays the game's, from its first painting");
  Fill(box, now, now.size()); Check(Drawn(box) == 0, "back on the line it is hidden again"); LiveMakerBody::Page.tick(GetTickCount() + 150);
  Check(Logged("body=", "text=すせそ") && Spoken.empty(), "and drawn by the reader, not read a second time");
  // the log in a component of its own, with characters that are not shown yet
  static Box journal; both.push_back(0x82bd); Fill(journal, both, both.size() - 1); Logs.clear();
  Check(Drawn(journal) == both.size() - 1 && !Logged("typing="), "a log of its own component stays the game's too");
  Logs.clear(); Check(Drawn(box) == 0, "the box of the dialogue is still known when the log is closed"); LiveMakerBody::Page.tick(GetTickCount() + 150);
  Check(Logged("body=", "text=すせそ"), "and the reader has its line again");
  // a proportional font with an outline: a name in brackets, its kanji with a reading, so its box begins higher
  Shared[0x54 / 4] = 1; static DWORD style[0x10] = {}; style[0x14 / 4] = 20; style[0x28 / 4] = 1; style[0x2c / 4] = (DWORD)-1; style[0x10 / 4] = P("\x82\xa9");
  static DWORD plain[0x10] = {}; plain[0x14 / 4] = 20; plain[0x28 / 4] = 1; plain[0x2c / 4] = (DWORD)-1;
  Fill(box, {0x8179, 0x8a7e, 0x817a}, 3); for (int i = 0; i < 3; i++) { DWORD *g = box.glyph[i].at; const bool read = i == 1; g[0x20 / 4] = P(read ? style : plain); g[0x60 / 4] = read ? 23 : 13; g[0x64 / 4] = read ? 33 : 23; g[0x74 / 4] = read ? 350 : 360; }
  Logs.clear(); Drawn(box); LiveMakerBody::Page.tick(GetTickCount() + 150);
  Check(Logged("body=", "size=20 color=ffff0000 pen=41,361,10;65,361,20;89,361,10"), "every letter has the size of its font, and stands on the row, not in the room for the reading");
  Check(Spoken.find('\n') == std::string::npos, "it is one row");
  Check(LiveMakerBody::OnScreen((const BYTE *)&box), "the box is on the screen"); box.at[0x30 / 4] = 0; Check(!LiveMakerBody::OnScreen((const BYTE *)&box), "put away it is not");
  // Alt+H after an animated picture painted the box: its line stood nowhere for 1 to 3 seconds
  Fill(box, now, now.size()); LiveMakerBody::Box = (BYTE *)&box; LiveMakerBody::Hit.invalidate = P(&Ask); Frame = CreateEventA(nullptr, FALSE, FALSE, nullptr);
  DWORD window = 0; HANDLE w = CreateThread(nullptr, 0, WindowOwner, nullptr, 0, &window); Sleep(200);
  HANDLE t = CreateThread(nullptr, 0, PictureThread, &box, 0, nullptr); WaitForSingleObject(Frame, 2000);
  Check(LiveMakerBody::AskAgain() && Asked == 1 && AskedOn == window, "the line is asked for again on the thread of the game's window, whoever painted it last");
  PostThreadMessageA(window, WM_QUIT, 0, 0); WaitForSingleObject(w, 2000); WaitForSingleObject(t, 4000);
  return Result();
}

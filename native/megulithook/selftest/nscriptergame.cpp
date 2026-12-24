// SPDX-License-Identifier: GPL-3.0-or-later
// NScripterText.h against a small interpreter that draws the way nscr.exe does: one character a call, a cell a character, its own line
// breaking, the page cleared by putting column and row back to 0. What the player sees is the interpreter's picture (nothing of a
// piece MeguLit took, all of a piece it did not) and the places the reader is given. x86: the hooks of these builds are 32-bit.
#include <windows.h>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
struct hook_context { uintptr_t _eflags, edi, esi, ebp, esp, ebx, edx, ecx, eax, eflags, stack[16]; };
struct TextBuffer { uint8_t data[4000]; size_t size; void from(const std::string &s) { size = s.size(); memcpy(data, s.data(), size); } };
struct HookParam
{
  uint64_t address = 0, type = 0;
  void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *) = nullptr;
  void (*embed_fun)(hook_context *, TextBuffer, HookParam *) = nullptr;
};
enum : uint64_t { USING_STRING = 1, EMBED_ABLE = 2, NO_CONTEXT = 4 };
namespace Engine { enum { ScenarioRole = 1 }; }
namespace Util { inline bool CheckFile(const wchar_t *) { return false; } }
static bool host_connected = true;
static uintptr_t processStartAddress = 0;
static std::vector<std::string> Records;
static volatile LONG Gave = 0; // the page was given back
namespace Msg { inline void Log(const char *f, ...) { char s[4096]; va_list a; va_start(a, f); vsnprintf(s, sizeof s, f, a); va_end(a); if (strstr(s, "gave the page back")) InterlockedExchange(&Gave, 1); Records.push_back(s); } }
static std::vector<uint64_t> Hooks;
static int Refuse = -1; // the hook that cannot be installed
static bool NewHook(HookParam p, const char *) { if (Refuse >= 0 && !Refuse--) return false; Hooks.push_back(p.address); return true; }
static void RemoveHook(uint64_t at, int) { for (size_t i = 0; i < Hooks.size(); i++) if (Hooks[i] == at) { Hooks.erase(Hooks.begin() + i); return; } }
// GDI on a machine where the first text of a font stands still: every font that another thread than the game's draws with for the
// first time costs so many ms
static DWORD Game = GetCurrentThreadId(), FirstUse = 0;
static BOOL WINAPI DrawText1(HDC dc, int x, int y, LPCSTR s, int n)
{
  static LOGFONTA used[32]; static int count = 0;
  if (FirstUse && GetCurrentThreadId() != Game)
  {
    LOGFONTA lf = {}; GetObjectA(GetCurrentObject(dc, OBJ_FONT), sizeof lf, &lf);
    bool seen = false;
    for (int i = 0; i < count && !seen; i++) seen = !memcmp(&used[i], &lf, sizeof lf);
    if (!seen) { if (count < 32) used[count++] = lf; Sleep(FirstUse); }
  }
  return TextOutA(dc, x, y, s, n);
}
#define TextOutA DrawText1
#include "../NScripterText.h"
using namespace NScripterText;

static int Failures = 0;
static void Check(bool ok, const char *what) { printf("%s %s\n", ok ? "PASS" : "FAIL", what); Failures += !ok; }
static int Col, Row, PitchX = 26, PitchY = 30, OriginX = 24, OriginY = 24, CanvasW = 640, CanvasH = 480, FontH = 26, Tate, Cols = 4;
static HDC Screen;
static bool LeavesSpaces = false;
static int RubyRoom = 0, TallRows = 0; // the script's rubyon: characters at the bottom of their rows
// `bridge`: the answer for the piece; empty = blanks (hide it)
static void Play(const char *piece, const char *bridge = "")
{
  hook_context s = {}; s.stack[1] = (uintptr_t)piece;
  static TextBuffer text; text.size = 0; uintptr_t role = 0;
  Show(&s, nullptr, &text, &role);
  if (role) { TextBuffer reply; reply.from(*bridge ? bridge : std::string(text.size, ' ')); Answer(&s, reply, nullptr); }
  if (RubyRoom) Raise(nullptr, nullptr, nullptr, nullptr); // where the routine takes the font's height off the row's
  NScripterTextSig::Tok t[256];
  const int n = NScripterTextSig::Tokens((const uint8_t *)piece, strlen(piece), t, 256);
  for (int i = 0; i < n; i++)
  {
    if (t[i].kind != NScripterTextSig::Char) continue;
    const char *c = piece + t[i].at;
    hook_context g = {}; g.esi = (uintptr_t)&TextOutA;
    Glyph<0>(&g, nullptr, nullptr, nullptr);
    auto draw = (decltype(&TextOutA))g.esi;
    if (!(LeavesSpaces && !memcmp(c, "\x81\x40", 2)))
      for (int bold = 0; bold < 2; bold++) draw(Screen, Col * PitchX + OriginX, Row * PitchY + OriginY + (RubyRoom ? PitchY - FontH : 0), c, 2);
    if (++Col >= Cols) { Col = 0; Row++; }
  }
}
static void Clear() { Col = Row = 0; }
static void Wipe() { RECT r = {0, 0, 640, 480}; FillRect(Screen, &r, (HBRUSH)GetStockObject(BLACK_BRUSH)); }
static int Lit(int x0 = 0, int y0 = 0, int x1 = 640, int y1 = 480)
{
  GdiFlush(); int k = 0;
  for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) k += GetPixel(Screen, x, y) != 0;
  return k;
}
static std::string Spoke(const char *kind) // every record of a kind, one a line
{
  std::string all;
  for (auto &r : Records) if (r.find(std::string("engine=nscripter ") + kind) != std::string::npos) all += r.substr(r.find(kind)) + "\n";
  return all;
}
static HWND Shown;
static DWORD WINAPI Watcher(void *stop) { while (!*(volatile LONG *)stop) Tend(true); return 0; }
static void Control(const wchar_t *dir, const std::string &tokens) // what core/engine-draw.cjs writes for this process
{
  const std::string line = "#cfg roles=0 " + tokens + "\r\n";
  const std::wstring text = L"\xfeff" + std::wstring(line.begin(), line.end());
  HANDLE f = CreateFileW((std::wstring(dir) + L"\\MeguLit\\draw\\" + std::to_wstring(GetCurrentProcessId()) + L".txt").c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, CREATE_ALWAYS, 0, nullptr);
  DWORD wrote = 0; WriteFile(f, text.data(), (DWORD)text.size() * 2, &wrote, nullptr); CloseHandle(f);
}
static void Fresh() { Records.clear(); Wipe(); }

int main()
{
  Screen = CreateCompatibleDC(nullptr);
  BITMAPINFO bi = {}; bi.bmiHeader = {sizeof(BITMAPINFOHEADER), 640, -480, 1, 32, BI_RGB};
  void *bits = nullptr; SelectObject(Screen, CreateDIBSection(Screen, &bi, DIB_RGB_COLORS, &bits, nullptr, 0));
  SelectObject(Screen, CreateFontA(-26, 0, 0, 0, FW_BOLD, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, NONANTIALIASED_QUALITY, FIXED_PITCH, ""));
  SetBkMode(Screen, TRANSPARENT); SetTextColor(Screen, RGB(255, 255, 255));
  auto at = [](int &v) { return (uint32_t)(uintptr_t)&v; };
  F = {};
  for (uint8_t c : NScripterTextSig::Controls) F.command[c] = true;
  F.show = 0x401000; F.end = 0x402000; F.ruby = 0x403000; F.rubyGlyph = 0x403100; F.draws = 2; F.raise = 0x401080;
  F.draw[0].at = 0x401100; F.draw[0].reg = 6; F.draw[1].at = 0x401200; F.draw[1].reg = 6;
  F.pen.col = at(Col); F.pen.row = at(Row); F.pen.pitchX = at(PitchX); F.pen.pitchY = at(PitchY); F.pen.originX = at(OriginX); F.pen.originY = at(OriginY);
  F.pen.canvasW = at(CanvasW); F.pen.canvasH = at(CanvasH); F.pen.fontH = at(FontH); F.pen.tate = at(Tate);
  C.cell = 0x404000; C.select = 0x405000;

  // ---- installed as a whole or not at all ----
  const int all = F.draws + 4;
  bool whole = true;
  for (int i = 0; i < all; i++) { Hooks.clear(); Refuse = i; HasChoice = false; whole = !Install() && Hooks.empty() && whole; }
  Check(whole, "whichever hook cannot be installed, the ones before it are taken out again");
  Hooks.clear(); Refuse = all + 1; HasChoice = true;
  Check(Install() && !HasChoice && (int)Hooks.size() == all, "a menu whose second hook fails leaves the dialogue working and no hook of its own");
  Hooks.clear(); Refuse = -1; HasChoice = true;
  Check(Install() && HasChoice && (int)Hooks.size() == all + 2, "installed");

  // ---- a game nobody calibrated ----
  On = 1; SourceHide = 1; PlacedOnly = 1;
  const char six[] = "(\x89\x46\x92\x88/\x82\xbb\x82\xe7)\x82\xa9\x82\xe7\x97\x88\x82\xbd@"; // 宇宙から来た, 宇宙 read そら
  Fresh(); Play(six);
  Check(!Lit(), "the game draws nothing of a piece whose places are known");
  Check(Spoke("ruby=") == "ruby=1 at=0 n=2 text=\xe3\x81\x9d\xe3\x82\x89\n", "the script's reading, on its own characters");
  Check(Spoke("body=") == "body=1 at=0 canvas=640,480 size=26 color=ffffffff pen=24,24,26;50,24,26;76,24,26;102,24,26;24,54,26;50,54,26 text="
                         "\xe5\xae\x87\xe5\xae\x99\xe3\x81\x8b\xe3\x82\x89\xe6\x9d\xa5\xe3\x81\x9f\n",
        "a piece longer than a row: every character in the cell the game put it, on both rows");
  Check(Spoke("typing=").find("typing=1 at=5 canvas=640,480 size=26 color=ffffffff pen=50,54,26 text=\xe3\x81\x9f\n") != std::string::npos, "each character is said as it is typed");
  Turned();
  Check(Spoke("cleared=").empty(), "the page stays while the game waits for a click");
  Fresh(); Play("#ff0000\x82\xa0\x82\xa2\\");
  Check(Spoke("cleared=").empty() && Spoke("body=") == "body=2 at=0 canvas=640,480 size=26 color=ffff0000 pen=76,54,26;102,54,26 text=\xe3\x81\x82\xe3\x81\x84\n",
        "the next piece goes on in the same page, in the script's colour");
  Clear(); Turned();
  Check(Spoke("cleared=") == "cleared=2\n", "the page leaves as soon as the game clears it");
  Turned();
  Check(Spoke("cleared=") == "cleared=2\n", "said once");
  LeavesSpaces = true; Ink = RGB(255, 255, 255);
  Fresh(); Play("\x81\x40\x82\xa0\x82\xa2\\");
  Check(!Lit() && Spoke("body=") == "body=3 at=0 canvas=640,480 size=26 color=ffffffff pen=50,24,26;76,24,26 text=\xe3\x81\x82\xe3\x81\x84\n",
        "a build that does not draw spaces: the indent is kept by the cells");
  LeavesSpaces = false; Clear();
  Fresh(); Play("OK\x82\xa0\\");
  Check(Spoke("cleared=") == "cleared=3\n" && Spoke("body=") == "body=4 at=0 canvas=640,480 size=26 color=ffffffff pen=24,24,13;37,24,13;50,24,26 text=OK\xe3\x81\x82\n",
        "two half-width characters share their cell; the page before is said gone first");

  // rubyon: 6 pixels between the row's height and the font's, all of it above the character
  Clear(); RubyRoom = 1; Fresh(); Play("\x82\xa0\x82\xa2\\");
  Check(!Lit() && Spoke("body=") == "body=5 at=0 canvas=640,480 size=26 color=ffffffff pen=24,28,26;50,28,26 text=\xe3\x81\x82\xe3\x81\x84\n",
        "a script that leaves room for ruby: the characters are where the game puts them, at the bottom of the row");
  F.grow = at(TallRows); TallRows = 1; Clear(); Fresh(); Play("\x82\xa0\x82\xa2\\");
  Check(Lit() > 60 && Spoke("body=").empty() && Spoke("typing=").empty(), "rows that grow with their ruby: not guessed, the game keeps its text");
  TallRows = 0; RubyRoom = 0;

  // the game's own text window: a menu, the backlog, save and load take it away with the page still on it
  int window = 1, textHidden = 0;
  W.shown = at(window); W.hidden = at(textHidden);
  Clear(); Fresh(); Play("\x82\xa0\x82\xa2\\"); Turned();
  window = 0; Turned();
  Check(Spoke("window=").empty(), "a window taken down for one look is a picture change");
  Turned(); Turned();
  Check(Spoke("window=") == "window=0\n" && Spoke("cleared=").empty(), "the window is away: said once, the page itself stands");
  Check(!GiveBack(true), "and the page is not painted over the menu when the hide goes off meanwhile");
  window = 1; Turned(); Turned();
  Check(Spoke("window=") == "window=0\nwindow=1\n", "back with the window");
  Records.clear(); textHidden = 1; Turned(); Turned(); textHidden = 0; Turned();
  Check(Spoke("window=") == "window=0\nwindow=1\n", "texthide takes the text alone: the same for the reader");
  Records.clear(); window = 0; Turned(); Turned(); Clear(); Play("\x82\xa0\x82\xa2\\");
  Check(Spoke("window=") == "window=0\nwindow=1\n", "a new piece brings the reader back before its first character");
  Records.clear(); Turned(); Turned();
  Check(Spoke("window=").empty(), "the game has not put its window up for that piece yet: not away again");
  window = 1; Turned(); W = {};

  // whatever the reader cannot place or draw stays on screen, drawn by the game
  Clear(); Tate = 1; Fresh(); Play("\x82\xa0\x82\xa2\\");
  Check(Lit() > 60 && Spoke("body=").empty() && Spoke("typing=").empty(), "vertical text: the game's own characters stay on screen");
  Tate = 0; Clear(); Fresh(); Play("\x82\xa0\xf0\x40\\");
  Check(Lit(24, 24, 50, 54) > 30 && Spoke("body=").empty() && Spoke("typing=").empty(), "a character of the game's own font: the whole piece stays the game's");
  Clear(); Fresh(); Play("\x82\xa0\x82\xa2\\", "\x82\xa0\x82\xa2");
  Check(Lit() > 60 && Spoke("body=").empty(), "the bridge gives the piece back: drawn by the game, not a second time by the reader");
  Clear(); SourceHide = 0; Fresh(); Play("\x82\xa0\x82\xa2\\");
  Check(Lit() > 60 && Spoke("body=").empty(), "the hide switched off: drawn by the game");
  F.pen.pitchX = 0; SourceHide = 1; Fresh(); Play("\x82\xa0\x82\xa2\\");
  Check(Lit() > 60, "a build whose pen was not found: drawn by the game");
  F.pen.pitchX = at(PitchX);

  // ---- a game with a seed: hidden as before, nothing new for the reader, but the page can be given back ----
  PlacedOnly = 0; Clear(); Fresh(); Play(six);
  Check(!Lit() && Spoke("body=").empty() && Spoke("typing=").empty(), "a calibrated game: hidden, its place is the seed's");
  NScripterGive::Pen pen;
  NScripterGive::Draw(Page, Page.count, Screen, 640, 480, pen);
  Check(Page.count == 6 && Lit(24, 24, 128, 54) > 120 && Lit(24, 54, 76, 84) > 60, "and the page is given back at the game's own cells when the hide goes off");
  Clear(); Turned();
  Check(!Page.count && Spoke("cleared=").empty(), "a page the game cleared is not given back");
  Clear(); RubyRoom = 1; Fresh(); Play("\x82\xa0\x82\xa2\\");
  Check(Page.count == 2 && Page.marks[0].y == 28, "given back where the game would have put it, room for ruby or not");
  RubyRoom = 0;

  // ---- a game whose window is painted again and again (an animated cursor), the page given back meanwhile ----
  // pixels of a window are only there on the desktop that is shown: on CI's machine, never on somebody's screen
  if (GetEnvironmentVariableA("CI", nullptr, 0))
  {
    Shown = CreateWindowExA(WS_EX_NOACTIVATE | WS_EX_TOPMOST, "STATIC", "", WS_POPUP | WS_VISIBLE, 0, 0, 640, 480, nullptr, nullptr, nullptr, nullptr);
    HDC dc = GetDC(Shown);
    RECT r; GetClientRect(Shown, &r);
    PageWindow = Shown;
    volatile LONG stop = 0; int seen = 0;
    HANDLE t = CreateThread(nullptr, 0, Watcher, (void *)&stop, 0, nullptr);
    Sleep(400);
    for (int i = 0; i < 20; i++)
    {
      FillRect(dc, &r, (HBRUSH)GetStockObject(BLACK_BRUSH)); GdiFlush();
      Sleep(60);
      bool lit = false;
      for (int y = 24; y < 54 && !lit; y++) for (int x = 24; x < 76 && !lit; x++) { const COLORREF c = GetPixel(dc, x, y); lit = c && c != CLR_INVALID; }
      seen += lit;
      Sleep(40);
    }
    stop = 1; WaitForSingleObject(t, 2000);
    printf("on screen %d of 20 looks\n", seen);
    Check(seen >= 17, "the text given back does not blink while the game paints over it ten times a second");
  }
  else printf("SKIP the page given back in a window: CI only\n");

  // ---- the drawing of the page given back stands still in GDI (a font used for the first time) ----
  wchar_t temp[MAX_PATH]; GetTempPathW(MAX_PATH, temp);
  const std::wstring dir = std::wstring(temp) + L"megulit-nscripter-" + std::to_wstring(GetCurrentProcessId());
  for (auto sub : {L"", L"\\MeguLit", L"\\MeguLit\\draw"}) CreateDirectoryW((dir + sub).c_str(), nullptr);
  SetEnvironmentVariableW(L"TMP", dir.c_str());
  PageWindow = nullptr; Page.count = 0;
  Control(dir.c_str(), "nscripterRoles=3 nscripterPlaced=1");
  Start(); Sleep(600);
  Clear(); Wipe(); Play("\x82\xa0\x82\xa2\\");
  const bool original = Lit() > 60;
  AcquireSRWLockExclusive(&PageLock); // held by the drawing as long as it takes
  Sleep(300);
  Control(dir.c_str(), "nscripterRoles=3 nscripterPlaced=1 nscripterHide=1");
  Sleep(700);
  const bool reached = SourceHide != 0;
  ReleaseSRWLockExclusive(&PageLock);
  Clear(); Wipe(); Play("\x82\xa0\x82\xa2\\");
  Check(original && reached && !Lit(), "hidden again while the page given back is still being drawn: the next line is not the game's");

  // ---- the same first use of a font, now with a page the player asks to see (Alt+H) ----
  HWND hidden = CreateWindowExA(WS_EX_NOACTIVATE, "STATIC", "", WS_POPUP, 0, 0, 640, 480, nullptr, nullptr, nullptr, nullptr);
  auto page = [&](const char *piece) { Clear(); Turned(); Play(piece); AcquireSRWLockExclusive(&PageLock); PageWindow = hidden; ReleaseSRWLockExclusive(&PageLock); };
  FirstUse = 1500; FontH = 25;
  page("\x82\xa0\x82\xa2\\");
  Sleep(2500); // the player reads the line
  InterlockedExchange(&Gave, 0);
  Control(dir.c_str(), "nscripterRoles=3 nscripterPlaced=1");
  DWORD since = GetTickCount();
  while (!InterlockedCompareExchange(&Gave, 0, 0) && GetTickCount() - since < 4000) Sleep(10);
  const DWORD waited = GetTickCount() - since;
  printf("given back after %lu ms\n", waited);
  Check(waited < 1000, "the original is back at once, however long GDI takes for the first text of its font");
  Control(dir.c_str(), "nscripterRoles=3 nscripterPlaced=1 nscripterHide=1"); Sleep(500);
  FontH = 24; page("\x82\xa0\x82\xa2\\"); // a font not used yet
  Control(dir.c_str(), "nscripterRoles=3 nscripterPlaced=1"); Sleep(600); // it is being drawn for the first time now
  since = GetTickCount(); Play("\x82\xa0\x82\xa2\\"); const DWORD held = GetTickCount() - since;
  printf("the game's next piece took %lu ms\n", held);
  Check(held < 300, "the game goes on meanwhile");
  FirstUse = 0; DestroyWindow(hidden);
  DeleteFileW((dir + L"\\MeguLit\\draw\\" + std::to_wstring(GetCurrentProcessId()) + L".txt").c_str());
  for (auto sub : {L"\\MeguLit\\draw", L"\\MeguLit", L""}) RemoveDirectoryW((dir + sub).c_str());
  printf("NScripter game: %d failure(s)\n", Failures);
  return Failures;
}

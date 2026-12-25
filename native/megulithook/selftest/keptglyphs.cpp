// SPDX-License-Identifier: GPL-3.0-or-later
// KeptGlyphs.h on a stand-in for a game that rasterises a character once and pastes its picture from then on (Dark Blue: a text object, a
// glyph store, a paste that blends the letter on an 800x600 DIB, first its shadow, then the letter), with the real detours and the real
// verdict of MeguLitGdiHide.h. Exit code = failures.
#include <windows.h>
#include <algorithm>
#include <atomic>
#include <cstdarg>
#include <cstdint>
#include <cstdio>
#include <map>
#include <process.h>
#include <string>
#include <vector>
struct ThreadParam { bool operator==(ThreadParam o) const { return processId == o.processId && addr == o.addr && ctx == o.ctx && ctx2 == o.ctx2; } DWORD processId; uint64_t addr, ctx, ctx2; };
enum : uint64_t { CODEC_UTF16 = 1, CODEC_UTF32 = 2, CODEC_UTF8 = 4, EMBED_ABLE = 8 };
enum : uintptr_t { F_TextOutA = 1, F_TextOutW = 2, F_ExtTextOutA = 4, F_ExtTextOutW = 8, F_DrawTextA = 16, F_DrawTextW = 32, F_DrawTextExA = 64, F_DrawTextExW = 128 };
struct HookParam { uint64_t type; UINT codepage; };
struct TextBuffer { BYTE data[4096]; size_t size; };
struct CommonSharedMem { UINT codepage; } Shared{932}, *commonsharedmem = &Shared;
bool check_embed_able(const ThreadParam &) { return true; }
static bool host_connected = true;
static std::vector<std::string> Logs, AllLogs;
namespace Msg { static void Log(const char *f, ...) { char b[1200]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); Logs.push_back(b); AllLogs.push_back(b); } }
void attachFunction(uintptr_t) {}
#include "../KeptGlyphs.h"
static int Failures = 0;
static void Check(bool ok, const char *s) { printf("%s %s\n", ok ? "PASS" : "FAIL", s); if (!ok) Failures++; }
static bool Logged(const char *a, const char *b = "") { for (const std::string &l : Logs) if (l.find(a) != std::string::npos && l.find(b) != std::string::npos) return true; return false; }

// ---- the game
#define KEEP __declspec(noinline)
static bool Keeps = true; static int Rastered = 0;
struct Surface { char head[0x28]; HDC dc; char body[0x90]; DWORD color; DWORD *bits; };
static Surface Screen; static HDC Letters; static DWORD *LetterBits; static std::map<int, std::vector<BYTE>> Store;
static KEEP BOOL Out(HDC dc, int x, int y, const char *s, int n) { return MeguLitGdiHide::SkipA(dc, s, n, "TextOutA") ? TRUE : TextOutA(dc, x, y, s, n); }
static KEEP void __fastcall Raster(void *, void *, int code, const char *s, int size, std::vector<BYTE> *to) {
  Rastered++; memset(LetterBits, 0, 64 * 64 * 4); for (int i = 0; i < 3; i++) Out(Letters, 0, 0, s, 2); GdiFlush();
  to->resize(size * size); for (int i = 0; i < size * size; i++) (*to)[i] = (BYTE)LetterBits[(i / size) * 64 + i % size];
}
static KEEP const BYTE *__fastcall Letter(void *self, void *, int code, const char *s) { std::vector<BYTE> &v = Store[code]; if (v.empty() || !Keeps) Raster(self, nullptr, code, s, 22, &v); return v.data(); }
static KEEP void PasteAt(Surface *to, int x, int y, const char *s, int bytes) {
  for (int k = 0; k < bytes / 2; k++, x += 22, s += 2) {
    const BYTE *g = Letter(&Store, nullptr, (BYTE)s[0] << 8 | (BYTE)s[1], s);
    for (int i = 0; i < 22 * 22; i++) if (g[i]) { DWORD &p = to->bits[(y + i / 22) * 800 + x + i % 22]; DWORD v = 0; for (int b = 0; b < 24; b += 8) { const int o = p >> b & 255, c = to->color >> b & 255; v |= (DWORD)(o + (c - o) * g[i] / 255) << b; } p = v; }
  }
}
struct Window { int x, y; };
static KEEP void DrawOne(Window *w, const char *s) { Screen.color = 0x101010; PasteAt(&Screen, w->x + 1, w->y + 1, s, 2); Screen.color = 0xf0f0e0; PasteAt(&Screen, w->x, w->y, s, 2); }
static KEEP void DrawText_(Window *w, const char *s) { for (int left = w->x; *s; s += 2) { if (!memcmp(s, "\r\n", 2)) { w->x = left; w->y += 31; continue; } if (memcmp(s, "\x81\x40", 2)) DrawOne(w, s); w->x += 23; } }
static void Ground(int y0 = 0, int y1 = 600) { for (int i = y0 * 800; i < y1 * 800; i++) Screen.bits[i] = 0x203040 + (i * 7 % 13) * 0x010203; } // the game paints its window anew

static std::string Sjis(const wchar_t *w) { char b[512]; const int n = WideCharToMultiByte(932, 0, w, -1, b, sizeof b, nullptr, nullptr); return n > 0 ? b : ""; }
static const ThreadParam Stream{GetCurrentProcessId(), 0x436c70, 0, 0};
static void Feed(const wchar_t *text) { const std::string s = Sjis(text); HookParam hp{0, 0}; static TextBuffer b; b.size = s.size(); memcpy(b.data, s.data(), s.size()); MeguLitGdiHide::Feed(Stream, hp, b); }
static void Settle() { MeguLitGdiHide::LastFeed -= 1000; MeguLitGdiHide::LineAt -= 1000; for (auto &d : MeguLitGdiHide::DrawnAt) d.second -= 1000; KeptGlyphs::FedAt -= 1000; }
static bool Even(int y0, int y1) { std::vector<DWORD> now(Screen.bits + y0 * 800, Screen.bits + y1 * 800); Ground(y0, y1); int off = 0; for (size_t i = 0; i < now.size(); i++) off += ((now[i] ^ Screen.bits[y0 * 800 + i]) & ~1u) != 0; memcpy(Screen.bits + y0 * 800, now.data(), now.size() * 4); return !off; }
static std::vector<DWORD> Part(int y0, int y1) { return std::vector<DWORD>(Screen.bits + y0 * 800, Screen.bits + y1 * 800); }
static void Say(const wchar_t *text, int x = 40, int y = 480) { Settle(); Ground(470, 560); Feed(text); Window w{x, y}; DrawText_(&w, Sjis(text).c_str()); Sleep(40); KeptGlyphs::Tick(GetTickCount()); }
static void Quiet() { Sleep(120); KeptGlyphs::Tick(GetTickCount()); KeptGlyphs::Tell(); }

static HDC Picture(int w, int h, DWORD **bits) {
  BITMAPINFO i = {}; i.bmiHeader = {sizeof(BITMAPINFOHEADER), w, -h, 1, 32, BI_RGB}; HDC dc = CreateCompatibleDC(nullptr); SelectObject(dc, CreateDIBSection(dc, &i, DIB_RGB_COLORS, (void **)bits, nullptr, 0)); return dc;
}
static void Mode(DWORD mode) {
  static MeguLitGdiHide::WatchMode *v = nullptr; if (!v) { wchar_t n[64]; swprintf_s(n, L"Local\\MeguLitGdiWatch-%lu", GetCurrentProcessId()); v = (MeguLitGdiHide::WatchMode *)MapViewOfFile(CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, 12, n), FILE_MAP_WRITE, 0, 0, 12); v->magic = 0x5747474D; v->version = 1; }
  v->mode = mode;
}
static const char *const Watched = "#cfg v=1 glyphs=1 "; static std::string Asked_ = Watched; // the control file's first line
static std::string Text;
static void Rests() { MeguLitGdiHide::LastFeed -= 1000; MeguLitGdiHide::LineAt -= 1000; for (auto &d : MeguLitGdiHide::DrawnAt) d.second -= 1000; KeptGlyphs::Look(Asked_); } // the line stood a while
static const wchar_t *Lines[] = {L"「私も、最後に君に伝えておこう」", L"その男は、革張りの椅子に腰掛けながら、青年へと向けて\r\nそう口を開いた。", L"青年は、その言葉の意味を考えながら、男の顔を見た。", L"「君にだって、私達と同じになる可能性はある」", L"男の言葉は、青年の胸に重く響いた。"};

int main(int argc, char **argv) {
  setvbuf(stdout, nullptr, _IONBF, 0); using namespace KeptGlyphs; const std::string way = argc > 1 ? argv[1] : ""; Keeps = way != "redraw"; MH_Initialize();
  Screen.dc = Picture(800, 600, &Screen.bits); Letters = Picture(64, 64, &LetterBits); Ground(); Mode(MeguLitGdiHide::Watch);
  SelectObject(Letters, CreateFontW(22, 0, 0, 0, 400, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, ANTIALIASED_QUALITY, FIXED_PITCH, L"MS Gothic")); SetTextColor(Letters, 0xffffff); SetBkMode(Letters, TRANSPARENT);
  MeguLitGdiHide::Rasterised = Rasterised; MeguLitGdiHide::Repeated = Kept; MeguLitGdiHide::LineOf = Line; MeguLitGdiHide::Followed = Follows;
  Feed(L"「"); // the stream is chosen
  if (way == "seeded") { // a game with a seed keeps its characters' pictures as well: not one function of it is hooked
    Asked_ = "#cfg v=1 srcHide=1 body=1 "; for (int turn = 0; turn < 2; turn++) for (const wchar_t *l : Lines) { Say(l); Rests(); }
    Check(MeguLitGdiHide::Kept > 0 && !Count && !Learns, "MeguLit did not ask for it: nothing is hooked, whatever the game does");
    Asked_ = Watched; Say(Lines[0]); Rests(); Check(Count > 0, "asked: its callers are watched");
    Asked_ = "#cfg v=1 "; Rests(); const int before = Gated[0].calls; Say(Lines[1]); Check(!Paste && Gated[0].calls == before, "a diff came in before the paste was found: the functions are the game's alone again");
    return printf("%d failure(s)\n", Failures), Failures;
  }
  if (way == "again" || way == "wrong") { // the next start of the same program
    char t[1200] = {}; GetEnvironmentVariableA("KEPT_LEARNED", t, sizeof t); Text = std::string(t) + ' '; const std::string kept = Text;
    if (way == "wrong") { const size_t at = Text.find("canvas=800"); if (at != std::string::npos) Text.replace(at, 10, "canvas=640"); }
    Recall(Text); Check(Paste && Count == 1 && !Logged("does not fit"), "the paste is watched before the game says a word"); Hide = 1; Logs.clear();
    Settle(); Ground(470, 560); { const std::string s = Sjis(Lines[0]); HookParam hp{0, 0}; static TextBuffer b; b.size = s.size(); memcpy(b.data, s.data(), s.size()); MeguLitGdiHide::Overheard(Stream, hp, b); Window w{40, 480}; DrawText_(&w, s.c_str()); Sleep(40); KeptGlyphs::Tick(GetTickCount()); } // no stream is chosen yet
    if (way == "again") {
      Check(Even(470, 560) && Logged("typing=", "pen=40,480,"), "the first sentence is hidden from its first character on, and its places are told"); Quiet();
      Check(!Trusted && Logged("learned v=1 at=") && !Logged("learned none"), "it went by what was kept, which stays"); Say(Lines[1]); Check(Even(470, 560), "and the next one");
      if (Failures) for (const std::string &l : AllLogs) printf("  log %s\n", l.c_str());
      return printf("%d failure(s)\n", Failures), Failures;
    }
    Check(!Even(470, 560) && Wrong && !Logged("typing="), "another canvas than was kept: the game's text stays"); Relearn();
    Check(!Paste && !Learns && Logged("engine=keptglyphs learned none") && !EngineBody::Others("gdi"), "what was kept is dropped, and nobody has the dialogue");
    for (int turn = 0; turn < 2 && !Paste; turn++) for (int i = 1; i < 5 && !Paste; i++) { Say(Lines[i]); Rests(); }
    Check(Paste && Paste->at == (DWORD)(uintptr_t)&PasteAt, "and the paste is found again"); Hide = 1; Say(Lines[1]); Quiet(); Check(Even(470, 560) && Logged("learned v=1 at="), "hidden again, and kept anew");
    return printf("%d failure(s)\n", Failures), Failures;
  }
  if (way == "second") EngineBody::Take("gdi"); // a layer that was first (GdiGlyphBody.h) keeps the game
  Say(Lines[0]); Rests(); Say(Lines[1]); Rests(); if (Keeps) Check(Learns && !Paste, "the second line shows characters again without rasterising them: their callers are watched from then on");
  Say(Lines[2]);
  if (Keeps && way != "second") { // the reader has no place for the line the paste was found in: it stays on the screen, and the next one is hidden from its first character
    Quiet(); Check(Paste != nullptr, "the third line shows which one is the paste"); const std::vector<DWORD> third = Part(470, 560);
    Hide = 1; Tick(GetTickCount()); Turn(); Check(!Even(470, 560) && Part(470, 560) == third && !Logged("body=") && !Logged("typing="), "the hide comes on: that line stays the game's, whole");
    Logs.clear(); Say(Lines[3]); Check(Even(470, 560) && Logged("typing=", "pen=40,480,"), "the line after it is hidden, and has its places"); Hide = 0; Tick(GetTickCount()); Turn();
  }
  Rests(); for (int i = 3; i < 5; i++) { Say(Lines[i]); Rests(); }
  if (!Keeps) { // a game that rasterises every time: the way MeguLitGdiHide.h hides it is left to work, nothing here is switched on
    Check(!Repeated && !Learns && !Paste, "a game that draws every character anew is not watched");
    return printf("%d failure(s)\n", Failures), Failures;
  }
  if (way == "second") {
    for (int i = 0; i < 3; i++) Say(Lines[i]);
    Check(!Paste && Closed && Logged("body off: another layer") && !Logged("body on") && !Logged("found"), "another layer has the dialogue already: this one stops");
    return printf("%d failure(s)\n", Failures), Failures;
  }
  Say(Lines[0]); Say(Lines[1]);
  Check(EngineBody::Owner == std::string("keptglyphs") && !EngineBody::Take("gdi"), "from here on no other layer takes this game");
  Check(MeguLitGdiHide::Kept > 0 && Learns, "characters came up again without being rasterised: their callers are watched");
  Check(Paste && Paste->at == (DWORD)(uintptr_t)&PasteAt && Place.x == 1 && Place.y == 2 && Place.size >= 19 && Place.size <= 24, "the paste, its place and its size are found by what they do to the picture");
  Rest(); Gate *const paste = Paste;
  if (!Paste) return printf("%d failure(s)\n", Failures), Failures;
  Logs.clear(); Say(Lines[2]); Quiet(); Check(!Even(470, 560) && Logged("shown=", "pen=40,480,") && !Logged("typing="), "nothing is hidden yet: the game draws its line, and its places are known");
  const std::vector<DWORD> seen = Part(470, 560); const int rastered = Rastered;
  Hide = 1; Logs.clear(); Check(Tick(GetTickCount()), "the hide goes on while a line stands"); Turn(); Check(Even(470, 560) && Logged("body=", "pen=40,480,"), "that line goes at once");
  Hide = 0; Logs.clear(); Tick(GetTickCount()); Turn(); Check(Part(470, 560) == seen && Logged("cleared=") , "the hide goes off: the line is back, pixel for pixel");
  Hide = 1; Turn(); Logs.clear(); Say(Lines[1]); Check(Even(470, 560), "a hidden line leaves the picture as it was without it");
  Check(Logged("typing=", "pen=40,480,22;63,480,22;86,480,22"), "each character is said with the place the game gave it");
  Check(Logged("typing=", ",511,"), "the second row is where the game put it"); Quiet(); Check(Logged("body=", "\xE3\x81\x9D\xE3\x81\xAE\xE7\x94\xB7"), "at rest it is a message");
  Logs.clear(); Say(L"　青年は、男の顔を見た。"); Check(Logged("typing=", "pen=63,480,"), "a line set in by a blank begins where the game begins it");
  Check(Logged("cleared="), "the line before is over"); Check(Rastered - rastered < 12, "kept pictures are used on");
  { Window w{100, 100}; DrawText_(&w, Sjis(L"青年の言葉").c_str()); Check(!Even(90, 130), "text the stream did not bring (a menu, the backlog) stays the game's"); }
  Hide = 0; Tick(GetTickCount()); Turn(); Say(Lines[0]); Check(!Even(470, 560) && [&] { const std::vector<DWORD> is = Part(470, 560); Ground(470, 560); Paste = nullptr; Closed = true; Window w{40, 480}; DrawText_(&w, Sjis(Lines[0]).c_str()); const bool same = Part(470, 560) == is; Closed = false; Paste = &Gated[0]; for (int i = 0; i < Count; i++) if (Gated[i].at == (DWORD)(uintptr_t)&PasteAt) Paste = &Gated[i]; return same; }(), "shown again, every kept picture is whole: no holes from the hidden lines");
  Hide = 1; Say(Lines[3]); Quiet(); Logs.clear(); const std::vector<DWORD> gone = Part(470, 560); Ground(470, 560); for (int i = 0; i < 4; i++) Tick(GetTickCount());
  Check(Logged("cleared="), "the game empties its window: the reader's line goes"); Hide = 0; Check(!Tick(GetTickCount()) && Even(470, 560), "and a hide that goes off then puts nothing on the empty window");
  Hide = 1; Logs.clear(); memcpy(Screen.bits + 470 * 800, gone.data(), gone.size() * 4); Tick(GetTickCount()); Tick(GetTickCount()); Quiet(); Check(Logged("body=") || Logged("typing="), "the window comes back from under a menu: so does the line");
  // MeguLit is killed: its pipe is gone at once, the hide is asked for until the next look at the control file. A line that comes in between is the game's
  host_connected = false; Say(Lines[2]); Check(!Even(470, 560), "MeguLit gone: the line the game draws just then is on the screen, whole"); Hide = 0; Tick(GetTickCount()); const std::vector<DWORD> left = Part(470, 560); Turn(); Check(Part(470, 560) == left, "and stays as it is");
  host_connected = true; Hide = 1; Check(Tick(GetTickCount()), "MeguLit is started again"); Turn(); Check(Even(470, 560), "and the line is taken off again");
  // the backlog: the same text, the same paste, elsewhere, with lines read before
  Say(Lines[0]); Quiet(); Say(Lines[3]); Quiet(); const std::vector<DWORD> talk = Part(470, 560);
  auto log = [&](const std::wstring &text) { Settle(); Ground(); const std::vector<DWORD> bare = Part(0, 200); Feed(text.c_str()); Window w{32, 13}; DrawText_(&w, Sjis(text.c_str()).c_str()); const std::vector<DWORD> is = Part(0, 200);
    Hide = 0; KeptGlyphs::Clear(); Ground(); Paste = nullptr; Closed = true; w = {32, 13}; DrawText_(&w, Sjis(text.c_str()).c_str()); Closed = false; Paste = paste; Hide = 1; return is != bare && is == Part(0, 200); };
  Check(Even(470, 560) && log(std::wstring(Lines[0]) + L"\r\n\r\n" + Lines[3]), "the game's backlog is the game's: every character of it is on the picture"); Check(Logged("window=0"), "the reader is told that the dialogue is away");
  Check(log(L"「言葉の意味を考えながら」"), "so is the next page of it, whatever it says");
  Logs.clear(); Ground(); Say(Lines[3]); Quiet(); Check(Even(470, 560) && talk == Part(470, 560) && Logged("window=1") && Logged("body=", "pen=40,480,"), "back from it, the line is hidden and said again");
  std::string learned; for (const std::string &l : AllLogs) if (l.find(" learned v=1 ") != std::string::npos) learned = l.substr(l.find("v=1 ")); Check(!learned.empty(), "what was found is told, to be kept"); printf("  %s\n", learned.c_str());
  if (!learned.empty()) { SetEnvironmentVariableA("KEPT_LEARNED", learned.c_str()); fflush(stdout); for (const char *next : {"again", "wrong"}) Check(_spawnl(_P_WAIT, argv[0], argv[0], next, nullptr) == 0, next); }
  if (Failures) for (const std::string &l : Logs) printf("  log %s\n", l.c_str());
  printf("%d failure(s)\n", Failures); return Failures;
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Self-test for the "does the game keep its characters' pictures" verdict of ..\MeguLitGdiHide.h (LineOver / DrawsAnew), the part
// that decides whether single characters may be left out of a game whose text places are still read off its picture (GdiWatch).
// A game that draws every character anew must not be judged a keeper because a line drew a few characters as one string (a name
// plate, 「…？」, the rest of a line after a click) or because one line was not drawn at all; a game that really keeps its pictures
// (DDSystem) must still be judged so. Build: like run-gdihide.cmd with gdihide-verdict.cpp. Exit code = failures.
#include "GdiHideFixture.h"
#include <map>
#include <vector>

static int failures = 0;
static void Check(bool ok, const char *name)
{
  printf("%s %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok)
    failures++;
}
static bool SkipW(HDC dc, const std::wstring &s) { return MeguLitGdiHide::Skip(dc, s.c_str(), (int)s.size(), "TextOutW"); }
static void Reset()
{
  MeguLitGdiHide::DrawnAt.clear(), MeguLitGdiHide::Known.clear();
  MeguLitGdiHide::Repeats = MeguLitGdiHide::Kept = 0, MeguLitGdiHide::Keeps = false;
}
// One line on screen: `whole` = how many leading characters the game draws in one call (0: every character alone); `skip` = the game
// shows the line without any GDI call this time. A keeper draws a character only the first time it meets it.
struct Game
{
  bool keeps;
  std::map<wchar_t, bool> kept; // character -> has a picture (false: the hole)
  std::wstring show(HDC dc, const std::wstring &line, size_t whole, bool skip)
  {
    std::wstring screen;
    if (skip)
      return line;
    size_t i = 0;
    if (whole > 1)
    {
      bool hidden = SkipW(dc, line.substr(0, whole));
      for (; i < whole; i++)
        screen += hidden ? L'_' : line[i];
    }
    for (; i < line.size(); i++)
    {
      wchar_t c = line[i];
      if (!keeps || !kept.count(c))
        kept[c] = !SkipW(dc, std::wstring(1, c));
      screen += kept[c] ? c : L'_';
    }
    return screen;
  }
};

int main()
{
  HDC dc = CreateCompatibleDC(nullptr);
  SelectObject(dc, CreateFontW(26, 0, 0, 0, 400, 0, 0, 0, SHIFTJIS_CHARSET, 0, 0, 0, 0, L"MS Gothic"));
  wchar_t name[64];
  swprintf_s(name, L"Local\\MeguLitGdiWatch-%lu", GetCurrentProcessId());
  HANDLE m = CreateFileMappingW(INVALID_HANDLE_VALUE, nullptr, PAGE_READWRITE, 0, 12, name);
  auto *watch = (DWORD *)MapViewOfFile(m, FILE_MAP_WRITE, 0, 0, 12);
  watch[0] = 0x5747474D, watch[1] = 1, watch[2] = 1;
  Sleep(1100); // the DLL looks for the mapping at most once a second
  const std::vector<std::wstring> script = {L"夜の庭はとても静かだ。", L"庭の奥で猫が鳴いた。", L"猫はとても小さかった。", L"夜の奥から声がした。", L"静かな声だった。"};
  std::wstring all;
  for (auto &l : script)
    all += l;
  DWORD ctx = 100;
  // a player reads a line for a while: more than BeforeFeed between one line's draws and the next line's text
  const DWORD Pause = MeguLitGdiHide::BeforeFeed + 300;
  // learn = mode 1 (the game draws every line itself), then mode 2 (single characters only when the game draws them anew)
  auto play = [&](Game &game, DWORD mode, int wholeAt, size_t whole, int skipAt) {
    std::wstring screen;
    watch[2] = mode;
    for (int i = 0; i < (int)script.size(); i++)
    {
      Sleep(Pause);
      FeedChars({1, 0x7000, ctx, 0}, script[i].c_str());
      screen += game.show(dc, script[i], i == wholeAt ? whole : 0, i == skipAt);
    }
    Sleep(Pause); // the next feed closes the last line
    return screen;
  };
  const std::wstring holes(all.size(), L'_');
  {
    Reset(), ctx++;
    Game g{false};
    play(g, 1, 1, 2, -1); // the second line: 庭の drawn as one string, every other character alone
    std::wstring s = play(g, 2, -1, 0, -1);
    Check(!MeguLitGdiHide::Keeps, "a draw-anew game whose second line drew two characters as one string is not judged a keeper");
    Check(s == holes, "and its later lines are left out");
  }
  {
    Reset(), ctx++;
    Game g{false};
    play(g, 1, 1, 3, -1); // 「…？」-like: the first three characters as one string
    play(g, 1, 3, 2, -1);
    std::wstring s = play(g, 2, -1, 0, -1);
    Check(!MeguLitGdiHide::Keeps && s == holes, "strings in two lines (name plate, 「…？」) are no sign of a kept picture");
  }
  {
    Reset(), ctx++;
    Game g{false};
    play(g, 1, -1, 0, 2); // the third line reached the reader but the game drew none of it (shown at once, another way)
    std::wstring s = play(g, 2, -1, 0, -1);
    Check(!MeguLitGdiHide::Keeps && s == holes, "a line the game drew none of says nothing about kept pictures");
  }
  {
    Reset(), ctx++;
    Game g{true};
    Check(play(g, 1, -1, 0, -1) == all, "a keeper while its places are learned: every line whole");
    Check(MeguLitGdiHide::Keeps, "a game that keeps its characters' pictures is still judged so");
    Check(play(g, 2, -1, 0, -1) == all, "and it is never given a hole to keep");
  }
  {
    Reset(), ctx++;
    Game g{true};
    play(g, 1, 1, 2, -1); // a keeper whose second line starts with a string (a name plate drawn whole each time)
    Check(MeguLitGdiHide::Keeps && play(g, 2, -1, 0, -1) == all, "a keeper with a string in a line is still a keeper");
  }
  UnmapViewOfFile(watch);
  CloseHandle(m);
  printf("%d failure(s)\n", failures);
  return failures;
}

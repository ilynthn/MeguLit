// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// What an engine reader that lays the dialogue out by characters says, and which texts it takes for the dialogue: shared by the Unity
// components (UnityLines.h) and the Artemis text layers (ArtemisLines.h). The wire is described in UnityLines.h, the reading side is
// core/unity-lines.cjs. Included after LunaHook's Msg::Log; one copy per engine file.
#include <algorithm>
#include <cwchar>
#include <string>
#include <vector>

namespace LineReport
{
  struct Told { std::wstring signature; unsigned page = 0; };
  static std::vector<std::wstring> Read16; // the last sentences told

  static void Gone(const wchar_t *role, Told &told)
  {
    if (told.signature.empty()) return;
    told.signature.clear();
    Msg::Log(L"ToMe_UNITYLINE gone\t%ls\t%u", role, told.page);
  }
  static void Tell(const wchar_t *role, Told &told, unsigned page, bool hidden, int sw, int sh, int em, int colour, const std::vector<std::wstring> &cells)
  {
    wchar_t head[128];
    swprintf_s(head, L"%ls\t%u\t%d\t%d\t%d\t%d\t%06x", role, page, hidden ? 1 : 0, sw, sh, em, colour < 0 ? 0xffffff : colour);
    std::wstring signature = head;
    for (auto &c : cells) signature += c;
    if (told.signature == signature) return;
    if (told.page != page) Gone(role, told);
    told.signature = signature; told.page = page;
    for (size_t at = 0; at < cells.size();)
    {
      const size_t start = at;
      std::wstring chunk;
      while (at < cells.size() && chunk.size() + cells[at].size() < 320) chunk += cells[at++];
      Msg::Log(L"ToMe_UNITYLINE cells\t%ls\t%u\t%u\t%ls", head, (unsigned)start, (unsigned)cells.size(), chunk.c_str());
    }
  }

  static bool Dash(wchar_t c) { return c == 0x2014 || c == 0x2015 || c == 0x2500; }
  /* 「――ま――き―」: a voice drawn out or cut off. The same dashes on both ends and none between them only frame a caption. */
  static bool Drawn(const std::wstring &s)
  {
    size_t from = 0, to = s.size();
    while (from < to && Dash(s[from])) from++;
    while (to > from && Dash(s[to - 1])) to--;
    const size_t before = from, after = s.size() - to;
    for (size_t i = from; i < to; i++) if (Dash(s[i])) return true;
    return before != after && before + after >= 2;
  }
  static bool Dialogue(const std::wstring &s)
  {
    bool kana = false, sentence = false;
    int letters = 0;
    for (wchar_t c : s)
    {
      const bool k = c >= 0x3041 && c <= 0x30fe;
      kana = kana || k;
      if (k || (c >= 0x3400 && c <= 0x9fff)) letters++;
      if (wcschr(L"。、！？…「『（", c)) sentence = true;
    }
    return kana && (sentence || letters >= 10 || Drawn(s));
  }
  /* a silence, a cry, one quoted word (「……」, 「！？」, 「愛」): not enough to know the text of the lines by, a line where they are known to stand */
  static bool Voiced(const std::wstring &s)
  {
    for (wchar_t c : s) if (wcschr(L"。！？!?…‥「『（", c) || Dash(c)) return true;
    return false;
  }
  /* any words at all, 「これは」 or 「兄弟」 without a mark behind them: a line too, where the lines are known to stand */
  static bool Worded(const std::wstring &s)
  {
    for (wchar_t c : s) if ((c >= 0x3041 && c <= 0x30fe) || (c >= 0x3400 && c <= 0x9fff)) return true;
    return Voiced(s);
  }
  static std::wstring Flat(std::wstring s)
  {
    s.erase(std::remove_if(s.begin(), s.end(), [](wchar_t c) { return c == L'\n' || c == L'\r' || c == L' ' || c == L'　'; }), s.end());
    return s;
  }
  /* 「…してください」, not the polite past of a character's line (「お越しくださいました」) */
  static bool Asks(const std::wstring &s)
  {
    for (size_t at = s.find(L"ください"); at != std::wstring::npos; at = s.find(L"ください", at + 1)) if (s.compare(at + 4, 2, L"まし") && s.compare(at + 4, 2, L"ます")) return true;
    return false;
  }
  /* A question of the game's own windows (「セーブしますか？」), or its log (a text with a sentence in it that was just read): neither is
     the dialogue. Asked only of a component that is not known as one: a character's question is said where the lines are. */
  static bool Logged(const std::wstring &s)
  {
    for (auto &read : Read16) if (read.size() >= 6 && s.find(read) != std::wstring::npos) return true;
    return false;
  }
  static bool SystemText(const std::wstring &shown)
  {
    const std::wstring s = Flat(shown);
    if (s.empty() || s.back() == L'？' || s.back() == L'?' || Asks(s)) return true;
    return Logged(s);
  }
  static void Remember(const std::wstring &shown)
  {
    const std::wstring s = Flat(shown);
    if (!Read16.empty() && s.find(Read16.back()) == 0) { Read16.back() = s; return; }
    Read16.push_back(s);
    if (Read16.size() > 16) Read16.erase(Read16.begin());
  }
}

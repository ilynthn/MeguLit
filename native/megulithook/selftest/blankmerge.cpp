// SPDX-License-Identifier: GPL-3.0-or-later
// Replay for ..\MeguLitBlankMerge.h (hide.rawBlank) outside a game: real LunaHook filters of write-back hooks that write straight into
// the engine's string, the line as the engine holds it, the hidden copy HookBridge answers for the filtered line
// (EmbedTextPolicy.Hide: one blank per drawn character, ASCII ' ', the rest U+3000), and what the engine gets back.
// --old writes the answer as upstream does (the filtered line, blank): the engine's codes are lost and the replay fails.
// Build and run: run-blankmerge.cmd (prints PASS/FAIL per case, exit code = failures).
#include "../MeguLitBlankMerge.h"
#include <cstdio>
#include <regex>

static int failures = 0;
static bool oldWrite = false;
static void Check(bool ok, const char *name)
{
  printf("%s %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok)
    failures++;
}
static std::wstring Sub(const std::wstring &s, const wchar_t *re, const wchar_t *to = L"") { return std::regex_replace(s, std::wregex(re), to); }
/* HookBridge's answer for a filtered line (EmbedTextPolicy.Blank) */
static std::wstring Hide(const std::wstring &shown)
{
  std::wstring out = shown;
  for (auto &c : out)
    if (c != L'\n' && c != L' ' && c != 0x3000)
      c = c < 0x80 ? L' ' : (wchar_t)0x3000;
  return out;
}
/* what the engine reads back: the merged line, or (--old, or no proof) the answer itself */
static std::wstring Written(const std::wstring &raw, const std::wstring &shown, const std::wstring &answer, const std::function<std::wstring(const std::wstring &)> &filter)
{
  if (oldWrite)
    return answer;
  std::wstring merged = MeguLitBlankMerge::Merge(raw, shown, answer, filter);
  return merged.empty() ? answer : merged;
}
static bool NoJapanese(const std::wstring &s)
{
  for (wchar_t c : s)
    if (c >= 0x3041 && c <= 0x9FFF)
      return false;
  return true;
}

/* LunaHook engine32/CodeX.cpp, the EMBED_AFTER_NEW hook (Liar-soft codeX RScript): ruby, ^d waits and every ^x code taken out */
static std::wstring CodeX(const std::wstring &s)
{
  auto r = Sub(s, LR"(\|(.*?)\[(.*?)\])", L"$1");
  r = Sub(r, LR"(\^d\d)");
  return Sub(r, LR"(\^\w)");
}
/* LunaHook engine32/CodeX.cpp CodeXFilter (the EMBED_AFTER_OVERWRITE hooks): ^n turned into a line break, ruby taken out */
static std::wstring CodeXOverwrite(const std::wstring &s)
{
  std::wstring r = s;
  for (size_t at; (at = r.find(L"^n")) != std::wstring::npos;)
    r.replace(at, 2, L"\n");
  if (!r.empty() && r[0] == L'\n')
    r = r.substr(1);
  return Sub(r, LR"(\|(.+?)\[(.+?)\])", L"$1");
}
/* LunaHook engine32/FVP.cpp EmbedFVP (EMBED_AFTER_NEW): [x|y] keeps y */
static std::wstring Fvp(const std::wstring &s) { return Sub(s, LR"(\[.+?\|(.+?)\])", L"$1"); }

static void CodeXLine()
{
  const std::wstring raw = L"「今日は^d1いい|天気[てんき]だね」^n^m";
  const std::wstring shown = CodeX(raw);
  Check(shown == L"「今日はいい天気だね」", "CodeX: the filter gives the reader the plain line");
  std::wstring got = Written(raw, shown, Hide(shown), CodeX);
  Check(got.find(L"^d1") != std::wstring::npos, "CodeX: the wait code stays in the engine's string");
  Check(got.size() >= 4 && got.substr(got.size() - 4) == L"^n^m", "CodeX: the line break and page codes stay");
  Check(got.find(L"|") != std::wstring::npos && got.find(L"[") != std::wstring::npos, "CodeX: the ruby keeps its place in the layout");
  Check(NoJapanese(got), "CodeX: nothing Japanese is left for the engine to draw (ruby reading blanked too)");
  Check(got.size() == raw.size(), "CodeX: the merged line has the engine string's length, character for character");
  Check(MeguLitBlankMerge::Equivalent(CodeX(got), Hide(shown)), "CodeX: the engine's string, filtered again, is the reader's hidden line");
}
static void FvpRuby()
{
  const std::wstring raw = L"[漢字|かんじ]を読む";
  const std::wstring shown = Fvp(raw);
  std::wstring got = Written(raw, shown, Hide(shown), Fvp);
  Check(got.size() == raw.size() && got[0] == L'[' && got.find(L'|') == 3 && got.find(L']') == 7, "FVP: the ruby markup stays, so the engine lays the line out as before");
  Check(NoJapanese(got), "FVP: base and reading are blank");
}
static void WaitDigitBeforeTextDigit()
{
  /* a code ending in a digit right before a drawn digit: the earliest place would blank the code's digit; the latest place is right */
  const std::wstring raw = L"^d11個";
  const std::wstring shown = CodeX(raw);
  std::wstring got = Written(raw, shown, Hide(shown), CodeX);
  Check(got == L"^d1 \x3000", "a drawn digit after a wait code is blanked, the code keeps its digit");
}
static void TransformingFilter()
{
  /* CodeXFilter turns ^n into a line break: the reader's line is not a piece of the engine's string, so no merge (the answer as before) */
  const std::wstring raw = L"あいう^nえお";
  const std::wstring shown = CodeXOverwrite(raw);
  Check(MeguLitBlankMerge::Merge(raw, shown, Hide(shown), CodeXOverwrite).empty(), "a filter that rewrites a code is not merged");
}
static void OnlyHides()
{
  const std::wstring raw = L"「はい^d1」";
  const std::wstring shown = CodeX(raw);
  Check(MeguLitBlankMerge::Merge(raw, shown, L"「好的」", CodeX).empty(), "an answer that is not a blank copy is never merged");
  Check(MeguLitBlankMerge::Merge(raw, shown, shown, CodeX).empty(), "an answer that hides nothing is not merged");
  Check(MeguLitBlankMerge::Merge(shown, shown, Hide(shown), CodeX).empty(), "a line the filter left as it was needs no merge");
}
static void NarrowBlank()
{
  const std::wstring raw = L"ｱｲ^d1ウ";
  const std::wstring shown = CodeX(raw);
  std::wstring got = Written(raw, shown, Hide(shown), CodeX);
  Check(got == L"  ^d1\x3000", "a half-width kana keeps a half-width blank (one byte in Shift-JIS)");
}
static void FilterRefuses()
{
  /* the proof: when the blanked string no longer filters to the answer (a code made of drawn characters), nothing is merged */
  auto filter = [](const std::wstring &s) { return Sub(s, LR"(＃[ぁ-ん]+＃)"); };
  const std::wstring raw = L"＃あ＃いう";
  const std::wstring shown = filter(raw);
  Check(MeguLitBlankMerge::Merge(raw, shown, Hide(shown), filter).empty(), "a code of drawn characters that blanking would break is not merged");
}

int main(int argc, char **argv)
{
  oldWrite = argc > 1 && std::string(argv[1]) == "--old";
  CodeXLine();
  FvpRuby();
  WaitDigitBeforeTextDigit();
  TransformingFilter();
  OnlyHides();
  NarrowBlank();
  FilterRefuses();
  printf("%d failure(s)\n", failures);
  return failures;
}

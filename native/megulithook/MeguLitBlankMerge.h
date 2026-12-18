// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
/* MeguLit 2026-12-15 (engine embed, hide.rawBlank): the write-back of a hook that writes its line straight into the engine's string
   (EMBED_AFTER_NEW / EMBED_AFTER_OVERWRITE) is built from the line after the hook's own filter. Whatever the filter took out of the
   engine's string before the bridge saw it (CodeX ^d waits and ^x codes, FVP [base|reading] ruby, voice and colour codes) was
   missing from the string the engine got back: the hidden line lost its waits, its voice and its layout.

   Merge puts the bridge's hidden line back into the string the hook read before its filter: every character that reached the
   bridge takes the bridge's answer at its place, a character the filter took out stays as it was when it is ASCII (an engine code)
   and is blanked when it is drawn text (a ruby reading). It returns a string only when the hook's own filter, run on that result,
   gives exactly the bridge's answer again (one blank counts as another), so the engine reads the same codes and draws nothing the
   reader shows; otherwise the caller writes the answer as before.

   Each blank keeps the width of the character it replaces (one byte stays one byte in Shift-JIS), so the merged string has the
   byte length of the original: EMBED_AFTER_OVERWRITE writes it in place without cutting the line.

   The bridge asks for it per line by putting Marker in front of its answer (native/HookBridge.cs, hide.rawBlank); the hook takes the
   marker off every answer, whatever its write path, so the engine never gets it. */
#include <string>
#include <vector>
#include <functional>

namespace MeguLitBlankMerge
{
  /* a private-use character no engine string carries: the first character of an answer that asks for the merge */
  const wchar_t Marker = 0xE0FF;

  inline bool Blank(wchar_t c) { return c == L' ' || c == 0x3000; }
  inline bool Narrow(wchar_t c) { return c < 0x80 || (c >= 0xFF61 && c <= 0xFF9F); }
  inline wchar_t BlankFor(wchar_t c) { return Narrow(c) ? L' ' : (wchar_t)0x3000; }
  /* drawn text a filter may take out (a ruby reading); ASCII and controls are engine codes */
  inline bool Drawn(wchar_t c) { return c >= 0x80 && !Blank(c) && c != 0xFEFF; }
  inline bool Surrogate(wchar_t c) { return c >= 0xD800 && c <= 0xDFFF; }
  inline bool Same(wchar_t a, wchar_t b) { return a == b || (Blank(a) && Blank(b)); }
  inline bool Equivalent(const std::wstring &a, const std::wstring &b)
  {
    if (a.size() != b.size())
      return false;
    for (size_t i = 0; i < a.size(); i++)
      if (!Same(a[i], b[i]))
        return false;
    return true;
  }

  /* where each character of shown sits in raw, in order: the earliest place (forward) or the latest (backward); empty when shown is
     not a subsequence of raw */
  inline std::vector<size_t> Align(const std::wstring &raw, const std::wstring &shown, bool forward)
  {
    std::vector<size_t> at(shown.size());
    if (shown.empty() || shown.size() > raw.size())
      return {};
    if (forward)
    {
      size_t j = 0;
      for (size_t i = 0; i < shown.size(); i++)
      {
        while (j < raw.size() && raw[j] != shown[i])
          j++;
        if (j == raw.size())
          return {};
        at[i] = j++;
      }
    }
    else
    {
      size_t j = raw.size();
      for (size_t i = shown.size(); i-- > 0;)
      {
        while (j > 0 && raw[j - 1] != shown[i])
          j--;
        if (j == 0)
          return {};
        at[i] = --j;
      }
    }
    return at;
  }

  /* raw: the hook's string before its filter; shown: after it (what the bridge saw); answer: the bridge's hidden copy of shown;
     filter: the hook's own filter on a string. Empty = no proof, write the answer as before. */
  inline std::wstring Merge(const std::wstring &raw, const std::wstring &shown, const std::wstring &answer, const std::function<std::wstring(const std::wstring &)> &filter)
  {
    if (raw == shown || answer.size() != shown.size() || shown.empty() || !filter)
      return {};
    bool hides = false;
    for (size_t i = 0; i < shown.size(); i++)
    {
      if (answer[i] == shown[i])
        continue;
      if (!Blank(answer[i]))
        return {}; /* the bridge only ever hides; anything else is not merged */
      hides = true;
    }
    if (!hides)
      return {};
    for (wchar_t c : raw)
      if (Surrogate(c))
        return {};
    for (int pass = 0; pass < 2; pass++)
    {
      std::vector<size_t> at = Align(raw, shown, pass == 0);
      if (at.empty())
        continue;
      std::wstring out = raw;
      std::vector<bool> kept(raw.size(), false);
      for (size_t i = 0; i < at.size(); i++)
      {
        kept[at[i]] = true;
        if (Blank(answer[i]) && !Blank(shown[i]))
          out[at[i]] = BlankFor(raw[at[i]]);
      }
      for (size_t j = 0; j < raw.size(); j++)
        if (!kept[j] && Drawn(raw[j]))
          out[j] = BlankFor(raw[j]);
      if (Equivalent(filter(out), answer))
        return out;
    }
    return {};
  }

  /* the string a hook read before its filter, for the line its thread is sending now (texthook.cc), and whether the write-back of
     that line is the merged string of the same byte length (embed_util.cc) */
  struct Raw
  {
    std::string bytes;
    bool set = false;
    bool exact = false;
  };
  inline Raw &Snapshot()
  {
    static thread_local Raw raw;
    return raw;
  }
  /* the hooks whose own string is what the engine draws from: no text function, no embed function, written straight back */
  inline bool Wanted(bool embedAble, bool direct, bool hasFilter, bool hasTextFun, bool hasEmbedFun, bool usingString)
  {
    return embedAble && direct && hasFilter && !hasTextFun && !hasEmbedFun && usingString;
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-23: from the glyphs a Unity text component laid out to one cell per character (UnityLines.h reads the glyphs).
// A cell is the square of the font size a character stands in, in the component's own units (y up). TextMeshPro says where each
// character starts, ends and has its baseline. uGUI and Utage only keep the four corners of the ink, which for 「。」 or 「ゃ」 is a
// speck in a corner of its cell: the cells of such characters follow from their neighbours in the row.
// No Unity or LunaHook types here: selftest/unitylines.cpp runs it on its own.
#include <algorithm>
#include <cmath>
#include <cwchar>
#include <map>
#include <string>
#include <vector>

namespace UnityLineCells
{
  struct Cell { float x0, y0, x1, y1; wchar_t c; bool reading; int colour = -1; }; // colour: seven bits of alpha over rrggbb, -1 unknown
  struct Ink { float x0, y0, x1, y1; wchar_t c; bool reading; bool drawn; int colour = -1; };
  // a vertex colour as r, g, b, a
  inline int Colour(const unsigned char *c) { return (c[3] >> 1) << 24 | c[0] << 16 | c[1] << 8 | c[2]; }

  /* The colour of a line and of its characters that differ from it: first the line's, then one per cell, -1 where the line's holds.
     A character that is not shown yet, in a line that has shown ones, has none. */
  inline std::vector<int> Tints(const std::vector<Cell> &cells, int first)
  {
    std::vector<int> out{first};
    std::map<int, int> count;
    bool shown = false;
    for (auto &c : cells) if (c.colour >= 0 && !c.reading && c.colour >> 24 >= 0x40) shown = true;
    for (auto &c : cells)
    {
      const bool own = c.colour >= 0 && !c.reading && c.c != L'\n' && !(shown && c.colour >> 24 < 0x40);
      out.push_back(own ? c.colour & 0xffffff : -1);
      if (own) count[out.back()]++;
    }
    if (count.size() < 2) { for (size_t i = 1; i < out.size(); i++) out[i] = -1; return out; }
    int most = 0;
    for (auto &c : count) if (c.second > most) { most = c.second; out[0] = c.first; }
    for (size_t i = 1; i < out.size(); i++) if (out[i] == out[0]) out[i] = -1;
    return out;
  }
  /* The colours that are told. A game that reveals its text by recolouring it, or a word that glows, changes them on every frame:
     a change counts once it has stood for a moment. */
  struct TintPace
  {
    std::wstring text;
    std::vector<int> last, told;
    unsigned long long since = 0;
    const std::vector<int> &Look(const std::wstring &shown, const std::vector<int> &now, unsigned long long at)
    {
      if (shown != text || now.size() != told.size()) { text = shown; last = told = now; since = at; }
      else if (now != last) { last = now; since = at; }
      else if (at - since >= 120) told = last;
      return told;
    }
  };

  // Characters whose ink does not sit in the middle of their cell
  inline bool Aside(wchar_t c)
  {
    static const std::wstring marks = L"、。，．・：；「」『』（）〔〕［］【】〈〉《》｛｝“”‘’゛゜´｀ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ々〝〟…‥—―～〜";
    return marks.find(c) != std::wstring::npos;
  }
  inline bool Narrow(wchar_t c) { return c < 0x2000 || (c >= 0xff61 && c <= 0xff9f); }
  inline bool Blank(wchar_t c) { return c == L' ' || c == L'\t' || c == L'　' || c == L' '; }
  inline float Middle(std::vector<float> &v)
  {
    std::nth_element(v.begin(), v.begin() + v.size() / 2, v.end());
    return v[v.size() / 2];
  }

  // The size the characters really have. A font may draw them smaller than the font size asked for (a 30 pixel font whose kanji stand
  // 25 pixels apart): cells of the full size would overlap. What tells is how far apart full-width characters stand, kanji before
  // kana, as long as their ink has room in that. 0: too few of them in this text to say.
  inline float Body(const std::vector<Ink> &inks, float em)
  {
    std::vector<float> kanji, full, face;
    auto han = [](wchar_t c) { return c >= 0x4e00 && c <= 0x9fff; };
    auto whole = [](const Ink &k) { return k.drawn && !k.reading && !Narrow(k.c) && !Aside(k.c) && !Blank(k.c); };
    for (size_t i = 1; i < inks.size(); i++)
    {
      const Ink &a = inks[i - 1], &b = inks[i];
      if (!whole(a) || !whole(b)) continue;
      const float step = (b.x0 + b.x1 - a.x0 - a.x1) / 2;
      if (step < em * .5f || step > em * 1.5f || std::fabs(b.y0 + b.y1 - a.y0 - a.y1) > em) continue;
      full.push_back(step);
      if (han(a.c) && han(b.c)) kanji.push_back(step);
      face.push_back((std::max)(b.x1 - b.x0, b.y1 - b.y0));
    }
    auto &steps = kanji.size() >= 2 ? kanji : full;
    if (steps.size() < 2 || (kanji.size() < 2 && steps.size() < 4)) return 0;
    const float step = Middle(steps);
    return step > em * .96f || Middle(face) > step ? em : step;
  }
  // One size per text component and font size: a line too short to tell has the size of the ones before it
  struct BodySizes
  {
    std::map<std::pair<const void *, int>, float> known;
    float Of(const void *component, const std::vector<Ink> &inks, float em)
    {
      const auto key = std::make_pair(component, (int)std::lround(em));
      const float now = Body(inks, em);
      auto was = known.find(key);
      if (now <= 0) return was == known.end() ? em : was->second;
      if (was != known.end() && std::fabs(was->second - now) < em * .06f) return was->second;
      if (known.size() > 64) known.clear();
      return known[key] = now;
    }
  };

  // Glyph ink in reading order (blanks with drawn=false) -> cells. em: the font size in the same units. A row nothing was drawn in
  // (text cut off below the box) gives no cells.
  inline std::vector<Cell> FromInk(const std::vector<Ink> &inks, float em)
  {
    std::vector<Cell> cells;
    if (!(em > 0)) return cells;
    for (size_t at = 0; at < inks.size();)
    {
      if (inks[at].c == L'\n') { cells.push_back({0, 0, 0, 0, L'\n', false}); at++; continue; }
      // one row: until the ink jumps back to the left, or a line break
      size_t end = at;
      float right = -1e30f;
      for (; end < inks.size() && inks[end].c != L'\n'; end++)
      {
        if (!inks[end].drawn) continue;
        if (inks[end].x0 < right - em * 1.5f) break;
        right = (std::max)(right, inks[end].x1);
      }
      std::vector<float> middles, any;
      for (size_t i = at; i < end; i++)
      {
        if (!inks[i].drawn) continue;
        const float y = (inks[i].y0 + inks[i].y1) / 2;
        any.push_back(y);
        if (!Narrow(inks[i].c) && !Aside(inks[i].c)) middles.push_back(y);
      }
      if (any.empty()) { at = end; continue; }
      const float y = middles.empty() ? Middle(any) : Middle(middles);
      std::vector<Cell> row(end - at);
      std::vector<bool> known(end - at, false);
      for (size_t i = 0; i < row.size(); i++)
      {
        const Ink &k = inks[at + i];
        row[i] = {0, y - em / 2, 0, y + em / 2, k.c, k.reading, k.colour};
        if (!k.drawn || (Aside(k.c) && !Narrow(k.c))) continue;
        const float x = (k.x0 + k.x1) / 2;
        row[i].x0 = Narrow(k.c) ? k.x0 : x - em / 2;
        row[i].x1 = Narrow(k.c) ? k.x1 : x + em / 2;
        known[i] = true;
      }
      // the rest: after the cell on the left, else before the one on the right, else where its ink is
      auto width = [&](size_t i) { return Narrow(row[i].c) ? em / 2 : em; };
      for (size_t i = 1; i < row.size(); i++)
        if (!known[i] && known[i - 1]) { row[i].x0 = row[i - 1].x1; row[i].x1 = row[i].x0 + width(i); known[i] = true; }
      for (size_t i = row.size(); i-- > 0;)
      {
        if (known[i]) continue;
        if (i + 1 < row.size() && known[i + 1]) { row[i].x1 = row[i + 1].x0; row[i].x0 = row[i].x1 - width(i); known[i] = true; }
        else if (inks[at + i].drawn) { row[i].x0 = inks[at + i].x0; row[i].x1 = row[i].x0 + width(i); known[i] = true; }
      }
      for (size_t i = 1; i < row.size(); i++)
        if (!known[i] && known[i - 1]) { row[i].x0 = row[i - 1].x1; row[i].x1 = row[i].x0 + width(i); known[i] = true; }
      for (size_t i = 0; i < row.size(); i++) if (known[i]) cells.push_back(row[i]);
      at = end;
    }
    return cells;
  }

  // uGUI rich text: marks each character of `text` that UnityEngine.UI.Text takes for a tag and does not show
  inline std::vector<bool> Tags(const std::wstring &text)
  {
    std::vector<bool> tag(text.size(), false);
    static const wchar_t *names[] = {L"b", L"i", L"size", L"color", L"material", L"quad"};
    for (size_t i = 0; i < text.size(); i++)
    {
      if (text[i] != L'<') continue;
      const size_t close = text.find(L'>', i);
      if (close == std::wstring::npos) break;
      size_t from = i + 1;
      if (from < close && text[from] == L'/') from++;
      size_t to = from;
      while (to < close && ((text[to] >= L'a' && text[to] <= L'z') || (text[to] >= L'A' && text[to] <= L'Z'))) to++;
      const std::wstring name = text.substr(from, to - from);
      bool known = false;
      for (auto n : names) if (!_wcsicmp(n, name.c_str())) known = true;
      if (!known) continue;
      for (size_t k = i; k <= close; k++) tag[k] = true;
      i = close;
    }
    return tag;
  }

  // TextMeshPro rich text: every tag it knows begins with a letter, a slash or a colour's # and holds no other <
  inline std::vector<bool> TmpTags(const std::wstring &text)
  {
    std::vector<bool> tag(text.size(), false);
    for (size_t i = 0; i + 1 < text.size(); i++)
    {
      const wchar_t c = text[i + 1];
      if (text[i] != L'<' || !((c >= L'a' && c <= L'z') || (c >= L'A' && c <= L'Z') || c == L'/' || c == L'#')) continue;
      const size_t close = text.find_first_of(L"<>", i + 1);
      if (close == std::wstring::npos || text[close] != L'>' || close - i > 128) continue;
      for (size_t k = i; k <= close; k++) tag[k] = true;
      i = close;
    }
    return tag;
  }

  // Which quad of a uGUI mesh belongs to which character. Unity up to 2018 makes one quad per character of the text, tags and
  // blanks included, and one more at the end; later versions only for what is drawn. -1: this character has no quad.
  // An empty result: the count fits none of them (the text was cut off, or an effect added quads).
  inline std::vector<int> Quads(const std::wstring &text, bool rich, int quads)
  {
    const auto tag = rich ? Tags(text) : std::vector<bool>(text.size(), false);
    auto drawn = [&](size_t i) { return !tag[i] && !Blank(text[i]) && text[i] != L'\n' && text[i] != L'\r'; };
    int shown = 0, ink = 0;
    for (size_t i = 0; i < text.size(); i++) { if (!tag[i]) shown++; if (drawn(i)) ink++; }
    const int all = (int)text.size();
    const int kind = quads == ink ? 0 : quads == all || quads == all + 1 ? 1 : quads == shown || quads == shown + 1 ? 2 : -1;
    std::vector<int> out;
    if (kind < 0 || quads <= 0) return out;
    int at = 0;
    for (size_t i = 0; i < text.size(); i++)
    {
      const bool counts = kind == 1 || (kind == 2 && !tag[i]) || (kind == 0 && drawn(i));
      out.push_back(counts && drawn(i) ? at : -1);
      if (counts) at++;
    }
    return out;
  }

  // When a component's text may be told. A typewriter sets the text once per character: such a page is told when it has been
  // quiet for a while, any other one as soon as it stood still for two looks.
  struct Pace
  {
    std::wstring text;       // what the component showed at the last look, without its line breaks (a typewriter's last word can still move to the next row)
    std::wstring last;       // the last look's text and places
    std::wstring read;       // the text last told
    bool typed = false;      // it grew by a character or two at a time
    bool typist = true;      // the pages of this component are typed; until one stood whole at its first look
    unsigned page = 0;       // a new number whenever the text is not the last one going on
    unsigned long long grew = 0, still = 0, told = 0;
    /* The text on screen may be undrawn: it was told as it stands, or this component sets a page whole and it is told in a moment.
       A page being typed is the game's until then, so that one of the two always shows the words. */
    bool Hides() const { return read == text || (!typist && !typed); }
    static bool Closed(const std::wstring &s)
    {
      static const std::wstring marks = L"。！？!?」』）)♪】〉》";
      const size_t e = s.find_last_not_of(L" \n　");
      return e != std::wstring::npos && marks.find(s[e]) != std::wstring::npos;
    }
    // true: tell it now
    bool Look(std::wstring shown, const std::wstring &signature, unsigned long long now, unsigned &pages)
    {
      shown.erase(std::remove(shown.begin(), shown.end(), L'\n'), shown.end());
      /* the mark a game sets behind its text while it waits for a click */
      const size_t words = shown.find_last_not_of(L"▼▽▾▿▶▷►");
      if (words != std::wstring::npos) shown.resize(words + 1);
      if (shown != text)
      {
        const bool grows = !text.empty() && shown.size() > text.size() && !shown.compare(0, text.size(), text);
        const bool blinks = !shown.empty() && shown.size() < text.size() && text.size() - shown.size() <= 2 && !text.compare(0, shown.size(), shown); // a wait mark after the text
        if (blinks) { if (read == text) read = shown; }
        /* one or two characters are the start of a typed page only where pages are typed: 「私…」 in a window that sets its pages
           whole was left to the game for 350 ms, and the player saw the game's own line before ours. It is undrawn at once, and told
           when a typewriter would have set its next letter */
        else if (!grows) { page = ++pages; typed = typist && shown.size() <= 2; }
        else if (shown.size() - text.size() <= 3) typed = true;
        if (grows && typed) typist = true;
        text = shown; grew = now;
      }
      const bool moved = signature != last;
      if (moved) { last = signature; still = now; }
      const unsigned long long quiet = now - grew, wait = !typed ? (typist || text.size() > 2 ? 0ull : 60ull) : Closed(text) ? 150ull : 350ull;
      if (quiet < wait) return false;
      if (!moved && now > still) { if (!typed) typist = false; read = text; return true; }
      /* a text that never stands still (its window sways or shakes) is told now and then: covered and never told, nobody would draw it */
      if (quiet < wait + 300 || now - told < 250) return false;
      told = now; read = text;
      return true;
    }
  };
}

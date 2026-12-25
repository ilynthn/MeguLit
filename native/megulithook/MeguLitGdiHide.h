// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLit: hide the game's own dialogue when the game draws it through GDI and the stream MeguLit reads cannot write
// back (a per-character or read-only hook, e.g. one on std::wstring::push_back while the engine renders the built line
// with TextOutW into a DIB). Engine-agnostic: the host switches the selected dialogue stream on
// (Luna_UseEmbed) even when the hook is not EMBED_ABLE; every text that stream delivers is kept here as the current
// and previous line, and any TextOut/ExtTextOut/DrawText call whose string is part of those lines is not drawn.
// Short kana-only strings in a clearly smaller font right after a hidden line (ruby) are dropped with it.
// Name plates, per engine (2026-11-29, 群友 on a Ciel game: 「人名也会被隐藏」; owner: 分引擎): an engine whose hook text starts with
// the speaker in brackets (Ciel: 【隼人】「もう、大丈夫なのか？」, the plate drawn by the same TextOutA calls) declares it in its profile
// (hide.nameChannel 'inline', hide.nameBrackets '【】'); HookBridge hands the declared pair to this DLL once (Local\MeguLitNameSpan-<pid>,
// see Brackets). Only then the leading bracketed name is read the way the reader splits it (core/hook-native.cjs splitSpeaker: 1 to 16
// characters, blanks and line breaks around it, then a quote or nothing; anything else leaves the line whole), the draws of that name in
// order are the plate's and stay drawn, and the rest of the line is what the draws are matched against (so a plate character the line
// itself also has, 隼人 named in the line or 人 in 人が多い, is still the plate's). Without a declaration: unchanged.
// A game whose text places are still read off its own picture (core/layout-learn.cjs, handed over in Local\MeguLitGdiWatch-<pid>): while
// the game is to draw its line itself nothing is left out here, and afterwards a single character is left out only once the game was seen
// to draw it anew for every line. One that draws each character once and keeps the picture would keep the hole: every later line, also one
// the game shows itself, would miss that character until the game is started again (DDSystem). A whole string is no kept character, and
// its characters were drawn anew: a name plate, 「…？」 drawn as one string or the rest of a line drawn at once after a click are no sign
// of a kept picture. Only a line the game was seen to draw counts, and the verdict "keeps" takes a few kept characters, not one.
// The first hidden string of each line is reported as "MeguLit_GDIHIDE" so the host can mark the stream hide-only.
#pragma once
#include "MeguLitGdiHideFlags.h"
#include <map>
#include <set>
#include <intrin.h>
void attachFunction(uintptr_t _hook_font_flag);
namespace MeguLitGdiHide
{
  inline SRWLOCK Lock = SRWLOCK_INIT;
  inline std::wstring Current, Previous;
  inline ThreadParam Tp{};
  inline DWORD LastFeed = 0, LastHide = 0;
  inline long Line = 0, Reported = -1, HiddenHeight = 0;
  inline std::atomic<bool> Attached = false;
  // Set by solvefont: an EMBED_ABLE hook asked for the font hijack, so the GDI functions also switch fonts.
  inline bool FontWanted = false;
  // The first strings seen after arming are logged (fn, length, first character, decision), so a game whose text never matches can be diagnosed from the log.
  inline std::atomic<long> Seen = 0;
  constexpr DWORD NewLineGap = 400, ArmedFor = 60000, SingleCharWindow = 3000, RubyWindow = 3000;
  constexpr size_t MaxLine = 2048;
  // CharsInOrder (MeguLitGdiHideFlags.h): one place in the current line per font height (the name plate's characters never
  // move the dialogue's place): where the last single character drawn under that height was found (-1 = nowhere yet), and
  // that character.
  // steps: places in a row this height walked along the line; only a height that walked three is the dialogue's (the plate's
  // height walks a place or two of a name the line mentions, 京梅さんは…, and never hides by order)
  struct Order { long height = 0, line = -1, pos = -1, steps = 0; wchar_t last = 0; DWORD used = 0; };
  inline Order Orders[4];
  constexpr long Walked = 3; // places in a row along the line before a height counts as the dialogue's
  // the height's place moves to k: one step more when k goes on from the place (a few characters on at most), else a new walk
  inline bool Placed(Order *o, long k)
  {
    if (o->pos >= 0 && k > o->pos && k <= o->pos + 16)
      o->steps++;
    else if (k != o->pos)
      o->steps = 1;
    o->pos = k;
    return o->steps >= Walked;
  }
  // this height walked the current line (the dialogue's font), Lock held
  inline bool WalkedHeight(long height, long line)
  {
    for (auto &x : Orders)
      if (x.height == height && x.line == line && x.steps >= Walked)
        return true;
    return false;
  }

  inline bool Blank(wchar_t c) { return c <= 0x20 || c == 0x3000 || c == 0x200b; }

  // Local\MeguLitGdiWatch-<pid> {magic 'MGGW', version 1, mode} (native/HookBridge.cs SyncGdiWatch). Free: a game with known places,
  // everything as before. Watch: the game draws its line itself. Careful: single characters only when they are drawn anew every time.
  enum : DWORD { Free = 0, Watch = 1, Careful = 2 };
#pragma pack(push, 4)
  struct WatchMode
  {
    DWORD magic, version, mode, kept; // kept: KeptGlyphs.h may look for the paste (a game nobody calibrated); 0 = not said
  };
#pragma pack(pop)
  inline volatile const WatchMode *ModeView = nullptr;
  inline DWORD ModeTried = 0;
  inline DWORD Mode()
  {
    if (!ModeView)
    {
      DWORD now = GetTickCount();
      if (ModeTried && now - ModeTried < 1000)
        return Free;
      ModeTried = now ? now : 1;
      wchar_t name[64];
      swprintf_s(name, L"Local\\MeguLitGdiWatch-%lu", GetCurrentProcessId());
      HANDLE m = OpenFileMappingW(FILE_MAP_READ, FALSE, name);
      if (!m)
        return Free;
      void *v = MapViewOfFile(m, FILE_MAP_READ, 0, 0, sizeof(WatchMode));
      if (v && InterlockedCompareExchangePointer((PVOID *)&ModeView, v, NULL) != NULL)
        UnmapViewOfFile(v);
      CloseHandle(m);
      if (!ModeView)
        return Free;
    }
    return ModeView->magic == 0x5747474D && ModeView->version == 1 ? ModeView->mode : Free;
  }
  inline bool MayWatch() { return Mode() != Free && ModeView && ModeView->kept == 1; }
  // which characters the game drew one by one, and whether those an earlier line had were drawn again for a later one (Lock held)
  inline std::map<wchar_t, DWORD> DrawnAt;
  inline std::set<wchar_t> Known;
  inline DWORD LineAt = 0;
  inline long Repeats = 0, Kept = 0;
  inline bool Keeps = false;
  constexpr long EnoughRepeats = 8, EnoughKept = 3; // one or two odd characters (one the hook reads but the game shows otherwise) are no kept picture
  constexpr DWORD BeforeFeed = 500; // the text hook may speak a little after the game drew the line
  inline bool DrawnNow(std::map<wchar_t, DWORD>::const_iterator at) { return at != DrawnAt.end() && (LONG)(at->second + BeforeFeed - LineAt) >= 0; }
  inline bool LineOver()
  {
    // a line the game drew none of (shown another way, skipped, or not on screen) says nothing about kept pictures
    bool drawn = false;
    for (wchar_t c : Current)
      if (!Blank(c) && DrawnNow(DrawnAt.find(c)))
      {
        drawn = true;
        break;
      }
    std::set<wchar_t> seen;
    for (wchar_t c : Current)
    {
      if (!drawn || Blank(c) || !seen.insert(c).second)
        continue;
      auto at = DrawnAt.find(c);
      if (Known.count(c))
      {
        Repeats++;
        if (!DrawnNow(at))
          Kept++;
      }
      else if (at != DrawnAt.end())
        Known.insert(c);
    }
    if (Keeps || Kept < EnoughKept || Kept * 10 <= (Repeats > EnoughRepeats ? Repeats : EnoughRepeats))
      return false;
    return Keeps = true;
  }
  // the same count for the line that stands, before the next one comes: false while it may still be drawn
  inline bool CameAgain(DWORD now)
  {
    if (now - LastFeed <= BeforeFeed + 100)
      return false;
    bool drawn = false;
    long repeats = 0, kept = 0;
    std::set<wchar_t> seen;
    for (const auto &d : DrawnAt)
      if (now - d.second <= BeforeFeed)
        return false;
    for (wchar_t c : Current)
    {
      if (Blank(c) || !seen.insert(c).second)
        continue;
      const bool anew = DrawnNow(DrawnAt.find(c));
      drawn = drawn || anew;
      if (Known.count(c))
      {
        repeats++;
        kept += !anew;
      }
    }
    return drawn && Kept + kept >= 2 && (Kept + kept) * 2 >= Repeats + repeats;
  }
  inline bool DrawsAnew() { return !Keeps && Repeats >= EnoughRepeats && Kept * 10 <= Repeats; }

  // KeptGlyphs.h (32-bit): a game that keeps its characters' pictures has its line taken off where it pastes them. It is told of each
  // character rasterised (with the stack above the call), of the stream's text, and when characters came up again without a TextOut
  inline void (*volatile Rasterised)(wchar_t c, const DWORD *stack) = nullptr;
  inline void (*volatile Repeated)() = nullptr;
  inline void (*volatile LineOf)(const ThreadParam &tp, const std::wstring &text) = nullptr;
  inline bool (*volatile Followed)(const ThreadParam &tp) = nullptr;

  inline std::wstring Decode(const HookParam &hp, const TextBuffer &buff)
  {
    if (hp.type & CODEC_UTF16)
      return std::wstring((const wchar_t *)buff.data, buff.size / 2);
    if (hp.type & CODEC_UTF32)
    {
      std::wstring out;
      for (size_t i = 0; i + 4 <= buff.size; i += 4)
      {
        char32_t c = *(const char32_t *)(buff.data + i);
        if (c >= 0x10000)
        {
          c -= 0x10000;
          out += (wchar_t)(0xd800 + (c >> 10));
          out += (wchar_t)(0xdc00 + (c & 0x3ff));
        }
        else
          out += (wchar_t)c;
      }
      return out;
    }
    UINT cp = (hp.type & CODEC_UTF8) ? CP_UTF8 : (hp.codepage ? hp.codepage : (commonsharedmem && commonsharedmem->codepage ? commonsharedmem->codepage : 932));
    int n = MultiByteToWideChar(cp, 0, (LPCSTR)buff.data, (int)buff.size, nullptr, 0);
    std::wstring out(n > 0 ? n : 0, L'\0');
    if (n > 0)
      MultiByteToWideChar(cp, 0, (LPCSTR)buff.data, (int)buff.size, &out[0], n);
    return out;
  }

  // Called by TextHook::Send for a hook that is not EMBED_ABLE and not switched on just now.
  __declspec(noinline) inline void Overheard(const ThreadParam &tp, const HookParam &hp, const TextBuffer &buff)
  {
    if (Followed && Followed(tp))
      LineOf(tp, Decode(hp, buff));
  }

  // Called by TextHook::Send for a hook that is not EMBED_ABLE, only when the host switched its thread on.
  inline void Feed(const ThreadParam &tp, const HookParam &hp, const TextBuffer &buff)
  {
    // TextHook::Send has already reported this text. Replacing the selected
    // draw API from its own callback would wait in RemoveHookCode for this
    // very Send to return. Keep direct draw streams read-only, including
    // manual selections, without consuming the first real dialogue feed.
    if (tp.addr == (uintptr_t)TextOutA || tp.addr == (uintptr_t)TextOutW ||
        tp.addr == (uintptr_t)ExtTextOutA || tp.addr == (uintptr_t)ExtTextOutW ||
        tp.addr == (uintptr_t)DrawTextA || tp.addr == (uintptr_t)DrawTextW ||
        tp.addr == (uintptr_t)DrawTextExA || tp.addr == (uintptr_t)DrawTextExW)
      return;
    std::wstring text = Decode(hp, buff);
    if (text.empty())
      return;
    DWORD now = GetTickCount();
    bool keeps = false;
    const bool counts = Mode() != Free;
    AcquireSRWLockExclusive(&Lock);
    if (!(Tp == tp) || now - LastFeed > NewLineGap)
    {
      if (counts)
        keeps = LineOver();
      LineAt = now;
      Previous = Current;
      Current.clear();
      Line++;
    }
    Tp = tp;
    LastFeed = now;
    Current += text;
    if (Current.size() > MaxLine)
      Current.erase(0, Current.size() - MaxLine);
    const bool again = counts && Kept >= 2 && Kept * 2 >= Repeats;
    ReleaseSRWLockExclusive(&Lock);
    if (again && Repeated)
      Repeated();
    if (LineOf)
      LineOf(tp, text);
    if (keeps)
      Msg::Log("MeguLit_GDIHIDE keeps glyphs kept=%ld of=%ld", Kept, Repeats);
    if (!Attached.exchange(true))
    {
      attachFunction(F_TextOutA | F_TextOutW | F_ExtTextOutA | F_ExtTextOutW | F_DrawTextA | F_DrawTextW | F_DrawTextExA | F_DrawTextExW);
      Msg::Log("MeguLit_GDIHIDE armed version=2"); // version marker: tools/native-stale.cjs checks both hook DLLs carry it
    }
  }

  // The engine's declared name brackets (profile hide.nameBrackets via HookBridge): {magic 'MGNB', version 1, open, close}. Looked up
  // at most once a second until the host made it; open == 0 = no declaration.
#pragma pack(push, 4)
  struct NameSpan
  {
    DWORD magic, version;
    wchar_t open, close;
  };
#pragma pack(pop)
  inline volatile const NameSpan *SpanView = nullptr;
  inline DWORD SpanTried = 0;
  inline bool Brackets(wchar_t &open, wchar_t &close)
  {
    if (!SpanView)
    {
      DWORD now = GetTickCount();
      if (SpanTried && now - SpanTried < 1000)
        return false;
      SpanTried = now ? now : 1;
      wchar_t name[64];
      swprintf_s(name, L"Local\\MeguLitNameSpan-%lu", GetCurrentProcessId());
      HANDLE m = OpenFileMappingW(FILE_MAP_READ, FALSE, name);
      if (!m)
        return false;
      void *v = MapViewOfFile(m, FILE_MAP_READ, 0, 0, sizeof(NameSpan));
      if (!v || InterlockedCompareExchangePointer((PVOID *)&SpanView, v, NULL) != NULL)
      {
        if (v)
          UnmapViewOfFile(v);
        CloseHandle(m);
      }
      if (!SpanView)
        return false;
    }
    const volatile NameSpan *s = SpanView;
    if (s->magic != 0x424E474D || s->version != 1 || !s->open || !s->close)
      return false;
    open = s->open;
    close = s->close;
    return true;
  }
  // The line's leading bracketed name and the rest, split the way the reader splits it (core/hook-native.cjs splitSpeaker): blanks and line
  // breaks before and after; a name of 1 to 16 characters with no bracket or line break inside; then a quote or nothing. Otherwise false:
  // the whole line is the line's (an unclosed bracket, 【注意】この作品は…).
  inline bool Split(const std::wstring &line, wchar_t open, wchar_t close, std::wstring &name, std::wstring &body)
  {
    name.clear();
    body = line;
    size_t i = 0;
    while (i < line.size() && Blank(line[i]))
      i++;
    if (i >= line.size() || line[i] != open)
      return false;
    size_t j = i + 1;
    while (j < line.size() && j <= i + 17 && line[j] != close && line[j] != open && line[j] != L'\n' && line[j] != L'\r')
      j++;
    if (j >= line.size() || line[j] != close || j == i + 1 || j > i + 17)
      return false;
    size_t k = j + 1;
    while (k < line.size() && Blank(line[k]))
      k++;
    if (k < line.size() && line[k] != L'「' && line[k] != L'『' && line[k] != L'（' && line[k] != L'(')
      return false;
    name = line.substr(i + 1, j - i - 1);
    body = line.substr(k);
    return true;
  }
  // the plate's walk through the current line's name (Lock held exclusive)
  inline long NameLine = -1;
  inline size_t NamePos = 0;
  inline long NameHeight = 0, BodyInNameHeight = -1; // the line whose dialogue was drawn in the plate's height (then no plate is drawn again) // the plate's font height, when the engine's in-order switch measures it (CharsInOrder)
  inline bool Kana(wchar_t c) { return (c >= 0x3041 && c <= 0x309f) || (c >= 0x30a0 && c <= 0x30ff); }

  // The drawn string is part of the line; ruby readings the stream carries inline (類たぐい for 類 with the reading
  // たぐい) may be left out of the drawn string, so short kana runs of the line may be skipped between characters.
  inline bool PartOf(const std::wstring &line, const std::wstring &drawn)
  {
    if (line.find(drawn) != std::wstring::npos)
      return true;
    if (drawn.size() < 2)
      return false;
    for (size_t i = 0; i + drawn.size() <= line.size(); i++)
    {
      if (line[i] != drawn[0])
        continue;
      size_t j = 1, k = i + 1, gap = 0;
      while (j < drawn.size() && k < line.size())
      {
        if (line[k] == drawn[j])
        {
          j++;
          k++;
          gap = 0;
        }
        else if (Kana(line[k]) && gap < 12)
        {
          gap++;
          k++;
        }
        else
          break;
      }
      if (j == drawn.size())
        return true;
    }
    return false;
  }

  // CharsInOrder (Lock held exclusive): `c`, drawn under `height`, continues `text` (the current line, without its declared speaker) in
  // order from that height's place: the character there drawn again (shadow, then body), or the next one past copies of it (a run
  // such as ああああ or ――――), up to three other characters and twelve kana (an inline ruby reading, as PartOf) skipped; or two
  // characters drawn one after the other that stand side by side in the line; or the line's first character (the page drawn again).
  // Moves the place on a match; `resync` (inside SingleCharWindow, where the line itself decides) moves it to the next place of `c`
  // even out of order.
  inline bool InOrder(const std::wstring &text, wchar_t c, long height, long line, bool resync, DWORD now)
  {
    Order *o = nullptr;
    for (auto &x : Orders)
      if (x.height == height && x.line == line)
        o = &x;
    if (!o)
    {
      o = &Orders[0];
      for (auto &x : Orders)
        if (x.used < o->used)
          o = &x;
      *o = Order{height, line};
    }
    o->used = now;
    wchar_t last = o->last;
    o->last = c;
    if (text.empty())
      return false;
    long pos = o->pos;
    if (pos >= 0 && (size_t)pos < text.size() && text[pos] == c)
      return o->steps >= Walked; // the same character again (shadow, then body)
    if (pos >= 0 && (size_t)pos < text.size())
    {
      wchar_t run = text[pos];
      for (size_t k = (size_t)pos + 1, other = 0, kana = 0; k < text.size(); k++)
      {
        if (text[k] == c)
        {
          return Placed(o, (long)k);
        }
        if (text[k] == run)
          continue;
        if (Kana(text[k]) ? ++kana > 12 : ++other > 3)
          break;
      }
    }
    if (last && pos >= 0)
      for (size_t k = (size_t)pos + 1; k < text.size() && k <= (size_t)pos + 6; k++)
        if (text[k] == c && text[k - 1] == last)
        {
          return Placed(o, (long)k);
        }
    size_t first = 0;
    while (first < text.size() && Blank(text[first]))
      first++;
    if (first < text.size() && text[first] == c)
    {
      bool walked = o->steps >= Walked; // the page drawn again from its start: a height that walked the line still is the dialogue's
      o->pos = (long)first;
      o->steps = walked ? Walked : 1;
      return walked;
    }
    if (resync)
    {
      size_t k = text.find(c, (size_t)(pos + 1));
      if (k == std::wstring::npos)
        k = text.find(c);
      if (k != std::wstring::npos)
        Placed(o, (long)k);
    }
    return false;
  }

  // True when the string drawn now belongs to the selected dialogue line and must not be drawn.
  inline bool Skip(HDC hdc, const wchar_t *s, int n, const char *fn)
  {
    if (!Attached || !s || n <= 0 || (EngineHides && !Rasterised))
      return false;
    int b = 0, e = n;
    while (b < e && Blank(s[b]))
      b++;
    while (e > b && Blank(s[e - 1]))
      e--;
    if (b >= e)
      return false;
    std::wstring drawn(s + b, e - b);
    DWORD now = GetTickCount();
    const DWORD mode = Mode();
    if (drawn.size() == 1 && mode != Free && Rasterised)
      Rasterised(drawn[0], (const DWORD *)_AddressOfReturnAddress());
    if (EngineHides)
      return false;
    bool leave = mode == Watch;
    if (mode != Free)
    {
      AcquireSRWLockExclusive(&Lock);
      for (wchar_t c : drawn) // a whole string draws its characters anew as well
        if (!Blank(c))
          DrawnAt[c] = now;
      if (drawn.size() == 1)
        leave = leave || !DrawsAnew();
      ReleaseSRWLockExclusive(&Lock);
    }
    ThreadParam tp;
    bool hit = false, ruby = false;
    long line, height = 0;
    wchar_t open = 0, close = 0;
    bool named = Brackets(open, close), plate = false;
    // the engine's switch (Ciel): a single character drawn after the time window is still hidden when it continues the line in order;
    // its height keeps the name plate's characters apart from the dialogue's place
    bool inOrder = CharsInOrder && drawn.size() == 1;
    if (inOrder)
    {
      TEXTMETRICW tm;
      if (hdc && GetTextMetricsW(hdc, &tm))
        height = tm.tmHeight;
    }
    bool exclusive = named || inOrder;
    if (exclusive)
      AcquireSRWLockExclusive(&Lock);
    else
      AcquireSRWLockShared(&Lock);
    tp = Tp;
    line = Line;
    bool armed = now - LastFeed < ArmedFor;
    if (armed)
    {
      std::wstring name, body, previousName, previousBody;
      if (named) // the engine declared its name brackets: the plate's name is not part of the line
      {
        bool has = Split(Current, open, close, name, body);
        Split(Previous, open, close, previousName, previousBody);
        if (NameLine != line)
          NameLine = line, NamePos = 0;
        if (has && NamePos < name.size() && name.compare(NamePos, drawn.size(), drawn) == 0)
        {
          NamePos += drawn.size(), plate = true; // the plate, drawn in order (a character or the whole name per call)
          if (height > 0)
            NameHeight = height;
        }
        else if (has && drawn == name)
          plate = true; // the whole plate drawn again
        else if (has && height > 0 && height == NameHeight && drawn.size() == 1 && NamePos > 0 && NamePos <= name.size() && name[NamePos - 1] == drawn[0] &&
                 BodyInNameHeight != line && !WalkedHeight(height, line))
          plate = true; // the plate's last character drawn again (shadow, then body)
        else if (has && height > 0 && height == NameHeight && BodyInNameHeight != line && !WalkedHeight(height, line) && name.compare(0, drawn.size(), drawn) == 0)
          NamePos = drawn.size(), plate = true; // the plate drawn again from its start in its own font (a menu closed), never the dialogue's
        if (!plate && height > 0 && height == NameHeight)
          BodyInNameHeight = line; // the dialogue in the plate's height: from here on a character of the name is the line's
        if (!plate)
          hit = (drawn.size() > 1 || now - LastFeed < SingleCharWindow) && (PartOf(body, drawn) || PartOf(previousBody, drawn));
      }
      else
        hit = (drawn.size() > 1 || now - LastFeed < SingleCharWindow) &&
              (PartOf(Current, drawn) || PartOf(Previous, drawn));
      if (inOrder && !plate && check_embed_able(tp))
      {
        bool fresh = now - LastFeed < SingleCharWindow;
        if (InOrder(named ? body : Current, drawn[0], height, line, fresh && hit, now) && !fresh)
          hit = true;
      }
      if (!hit && drawn.size() <= 10 && now - LastHide < RubyWindow && HiddenHeight > 0 &&
          std::all_of(drawn.begin(), drawn.end(), Kana))
        ruby = true;
    }
    if (exclusive)
      ReleaseSRWLockExclusive(&Lock);
    else
      ReleaseSRWLockShared(&Lock);
    if (plate)
      return false;
    if (Seen < 12 && now - LastFeed < ArmedFor)
    {
      Seen++;
      Msg::Log("MeguLit_GDIHIDE seen fn=%s n=%d first=%04x hit=%d ruby=%d on=%d", fn, (int)drawn.size(), (unsigned)drawn[0], (int)hit, (int)ruby, (int)check_embed_able(tp));
    }
    if (leave || !armed || !(hit || ruby) || !check_embed_able(tp))
      return false;
    TEXTMETRICW tm;
    if (!height && hdc && GetTextMetricsW(hdc, &tm))
      height = tm.tmHeight;
    if (ruby && !(height > 0 && height * 10 < HiddenHeight * 7))
      return false;
    bool report = false;
    AcquireSRWLockExclusive(&Lock);
    LastHide = now;
    if (hit && height > 0)
      HiddenHeight = height;
    if (hit && Reported != line)
    {
      Reported = line;
      report = true;
    }
    ReleaseSRWLockExclusive(&Lock);
    if (report)
      Msg::Log("MeguLit_GDIHIDE hit fn=%s size=%ld n=%d", fn, height, (int)drawn.size());
    return true;
  }

  // Character blanking (E578 live: an engine that draws its dialogue from bitmap font atlases makes no GDI text call).
  // A per-character hook that reads its UTF-16 character straight from a stack argument hands the engine that very
  // character; when the host switched that stream on, the engine gets a blank of the same width instead, so it lays
  // the line out unchanged and draws nothing. ASCII stays (script markup such as ruby tags), controls stay.
  inline long BlankLine = -1;
  inline wchar_t BlankFor(wchar_t c)
  {
    if (c < 0x80 || c == 0x3000 || (c >= 0xd800 && c <= 0xdfff) || (c >= 0xfe00 && c <= 0xfe0f))
      return c;
    if (c >= 0xff61 && c <= 0xffdc)
      return L' ';
    return 0x3000;
  }
  // Called after Feed for the same character; returns the character to hand back to the engine.
  inline wchar_t BlankChar(wchar_t c)
  {
    wchar_t b = BlankFor(c);
    if (b == c || Mode() == Watch)
      return c;
    bool report = false;
    AcquireSRWLockExclusive(&Lock);
    if (BlankLine != Line)
    {
      BlankLine = Line;
      report = Reported != Line;
      Reported = Line;
    }
    ReleaseSRWLockExclusive(&Lock);
    if (report)
      Msg::Log("MeguLit_GDIHIDE hit fn=charblank size=0 n=1");
    return b;
  }

  inline bool SkipA(HDC hdc, const char *s, int n, const char *fn)
  {
    if (!Attached || !s)
      return false;
    if (n < 0)
      n = (int)strlen(s);
    if (n <= 0)
      return false;
    UINT cp = commonsharedmem && commonsharedmem->codepage ? commonsharedmem->codepage : 932;
    int m = MultiByteToWideChar(cp, 0, s, n, nullptr, 0);
    if (m <= 0)
      return false;
    std::wstring w(m, L'\0');
    MultiByteToWideChar(cp, 0, s, n, &w[0], m);
    return Skip(hdc, w.c_str(), m, fn);
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-08 (yuzu, ときめきメモリアル Girl's Side 4th Heart: hide mode left the game's own text on screen). A Switch game draws its text
// with its own renderer inside the emulated machine, so the GDI, glyph and GPU hide layers on the emulator process never see a
// glyph of it. The LunaHook yuzu hook already holds the guest string the game is about to draw; the only place the original can
// be hidden is that string. Streams listed here are write-back streams (EMBED_ABLE): the bridge answers each line with its
// blanked form (EmbedTextPolicy.Hide / Mark: every visible character becomes a blank or a mark, everything else kept, same
// length) and the answer is laid over the guest string in place. The string keeps its length and every character the hook's
// filter changed or dropped (line breaks, escapes), so nothing is reallocated and the game's own layout and typewriter run as
// before. Any other answer (a translation) is never written: guest memory cannot hold a longer string, and the game's font
// cannot be assumed to draw it.
// The string can be the game's own copy of the script line, read again later (a load, a replay, the backlog): which strings were
// written and their originals are kept by GuestText.h (MeguLitGuest::Session, one owner for every emulator); this file is the
// yuzu side of it: which setters are written, how a blanked answer is paired with the guest characters, and the running title.
// Pure logic: no LunaHook type is used here, so selftest/yuzuguest.cpp drives this exact code outside the emulator.
#include <windows.h>
#include <algorithm>
#include <cctype>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace MeguLitYuzu
{
  // This process's draw control file (%TEMP%\MeguLit\draw\<pid>.txt, UTF-16LE with BOM, written by core/engine-draw.cjs).
  inline bool ReadControl(std::wstring &control)
  {
    wchar_t tmp[MAX_PATH], path[MAX_PATH + 64];
    DWORD n = GetTempPathW(MAX_PATH, tmp);
    if (!n || n >= MAX_PATH)
      return false;
    swprintf_s(path, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
    HANDLE file = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (file == INVALID_HANDLE_VALUE)
      return false;
    wchar_t buf[4096];
    DWORD got = 0;
    bool ok = ReadFile(file, buf, sizeof(buf), &got, nullptr) && got % sizeof(wchar_t) == 0;
    CloseHandle(file);
    if (!ok)
      return false;
    control.assign(buf, got / sizeof(wchar_t));
    return control.rfind(L"\ufeff#cfg ", 0) == 0;
  }

  // The setter's two arguments are independent. Only a complete #names
  // record in this process's draw control authorizes replacing the label.
  inline bool ReplaceName()
  {
    std::wstring control;
    return ReadControl(control) && control.find(L"\r\n#names\r\n") != std::wstring::npos;
  }

  // The Switch layer's source.yuzuUnitySetters (core/profiles/engines/yuzu.cjs): the control file's "#yuzuunity" line. It asks for
  // the generic Unity text setters (UnityTextSetters.h, GuestIl2cpp.h TextSetters); YuzuEngine.cpp looks for them only in a title
  // the table has no row for and whose diff names no method of its own.
  inline bool UnitySettersWanted(const std::wstring &control)
  {
    return control.find(L"\r\n#yuzuunity\r\n") != std::wstring::npos;
  }

  // A Unity title whose dialogue goes through a method of its own instead of a TMPro / uGUI setter: the game's own diff names it
  // (draw.yuzuGuestMethods, one control-file line each: "#yuzumethod <title ID>:<namespace>.<class>.<method>@<x register>[/center]").
  // The method is found by name in the IL2CPP runtime's records (GuestIl2cpp.h Method), so a line holds for every version of the title.
  // The namespace may be empty (".Class.Method"); `arg` is the register that holds the System.String. `/center`: x0 is the TextMeshPro
  // component the line goes into, and whether that component is centred (TMP_Text.m_HorizontalAlignment, found by name too) is
  // reported with each line, so the reader can draw it where the game does (core/yuzu-placement.cjs). One component may draw both
  // the dialogue box and centred lines: the game turns its alignment, not the method's arguments (2026-12-18, measured live).
  struct GuestMethod
  {
    uint64_t title = 0;
    std::string space, klass, name;
    int arg = -1;
    bool center = false;
    bool operator==(const GuestMethod &o) const
    {
      return title == o.title && space == o.space && klass == o.klass && name == o.name && arg == o.arg && center == o.center;
    }
  };
  inline bool ParseGuestMethod(const std::wstring &text, GuestMethod &out)
  {
    if (text.size() < 16 + 1 + 4 + 2 || text.size() > 200 || text[16] != L':')
      return false;
    size_t at = text.rfind(L'@');
    if (at == std::wstring::npos || at < 17 || !(text.size() == at + 2 || text.compare(at + 2, std::wstring::npos, L"/center") == 0))
      return false;
    uint64_t title = 0;
    for (size_t i = 0; i < 16; i++)
    {
      wchar_t c = text[i];
      int d = c >= L'0' && c <= L'9' ? c - L'0' : c >= L'A' && c <= L'F' ? c - L'A' + 10 : -1;
      if (d < 0)
        return false;
      title = title << 4 | (uint64_t)d;
    }
    auto reg = [](wchar_t c)
    { return c >= L'0' && c <= L'7' ? c - L'0' : -1; };
    int arg = reg(text[at + 1]);
    if (arg < 0)
      return false;
    std::string path;
    for (size_t i = 17; i < at; i++)
    {
      wchar_t c = text[i];
      if (!(c == L'.' || c == L'_' || (c >= L'0' && c <= L'9') || (c >= L'A' && c <= L'Z') || (c >= L'a' && c <= L'z')))
        return false;
      path += (char)c;
    }
    size_t last = path.rfind('.');
    size_t second = last == std::string::npos || last == 0 ? std::string::npos : path.rfind('.', last - 1);
    if (second == std::string::npos)
      return false;
    GuestMethod m;
    m.title = title;
    m.space = path.substr(0, second);
    m.klass = path.substr(second + 1, last - second - 1);
    m.name = path.substr(last + 1);
    m.arg = arg;
    m.center = text.size() > at + 2;
    auto ident = [](const std::string &s)
    { return !s.empty() && !std::isdigit((unsigned char)s[0]) && s.find('.') == std::string::npos; };
    if (!ident(m.klass) || !ident(m.name))
      return false;
    if (!m.space.empty())
    {
      size_t from = 0;
      for (size_t dot; (dot = m.space.find('.', from)) != std::string::npos; from = dot + 1)
        if (!ident(m.space.substr(from, dot - from)))
          return false;
      if (!ident(m.space.substr(from)))
        return false;
    }
    out = m;
    return true;
  }
  // the #yuzumethod lines of a control file that name `title`
  inline std::vector<GuestMethod> GuestMethodsOf(const std::wstring &control, uint64_t title)
  {
    std::vector<GuestMethod> out;
    const std::wstring tag = L"\r\n#yuzumethod ";
    for (size_t at = control.find(tag); at != std::wstring::npos; at = control.find(tag, at + 1))
    {
      size_t from = at + tag.size(), end = control.find(L"\r\n", from);
      if (end == std::wstring::npos)
        break;
      GuestMethod m;
      if (ParseGuestMethod(control.substr(from, end - from), m) && m.title == title && std::find(out.begin(), out.end(), m) == out.end() && out.size() < 8)
        out.push_back(m);
    }
    return out;
  }

  // The two label renderers (normal and focused) both receive a temporary
  // UTF-8 copy at widget+0x40. Neither the command text nor the game's
  // separate array of prompt strings is a display buffer.
  constexpr uint32_t ChoiceLabel = 0x8004a9dc, ChoiceFocus = 0x8004a70c;
  constexpr uint64_t AdvTitle = 0x01005F700DC56000ull;
  constexpr const char *AdvVersion = "1.0.0";
  struct ChoiceList
  {
    uint64_t window = 0, prompts = 0;
    int count = 0;
    int Index(uint64_t widget, uint64_t source, uint64_t copy) const
    {
      // Five or more items use a paged layout and different widget order.
      if (!window || !prompts || window == prompts || count < 2 || count > 4 || copy <= widget || copy - widget != 0x40 ||
          source < prompts || source - prompts >= 0xc8ull * count || (source - prompts) % 0xc8)
        return -1;
      int index = (int)((source - prompts) / 0xc8);
      return widget >= window && widget - window == 8 + 0x8e8ull * index ? index : -1;
    }
  };


  // Direct UTF-8 rows whose two arguments disagree with the pinned reader table.
  // Corrections are conditional on the original row as well as the running game.
  // tools/emu-readcode-table.cjs reads these same rows for the published table.
  struct Utf8Argument
  {
    uint64_t title;
    const char *version;
    uint32_t em;
    int previous, arg;
    char role;
  };
  inline const Utf8Argument *Utf8Row(uint64_t title, const char *version, uint32_t em, int previous)
  {
    static const Utf8Argument corrections[] = {
        {0x01005F700DC56000ull, "1.0.0", 0x800141d0, 2, 0, 't'}, // message
        {0x01005F700DC56000ull, "1.0.0", 0x8004ce20, 0, 2, 'n'}, // speaker
        // Display copies only. The command row remains read-only.
        {AdvTitle, AdvVersion, ChoiceLabel, 21, 21, 'o'},
        {AdvTitle, AdvVersion, ChoiceFocus, 21, 21, 'o'},
    };
    for (const auto &row : corrections)
      if (row.em == em && row.previous == previous && row.title == title && version && std::strcmp(version, row.version) == 0)
        return &row;
    return nullptr;
  }

  // Read-only lifecycle messages for the same ADV window. The jump-table
  // targets handle the log's create/destroy cases, so no frame callbacks or
  // input heuristics are needed. They never get a text writer.
  inline const char *WindowEvent(uint64_t title, const char *version, uint32_t em)
  {
    const char *event = nullptr;
    switch (em)
    {
    case 0x80044790: event = "confirm-open"; break;
    case 0x80044740: event = "confirm-close"; break;
    case 0x80044960: event = "history-open"; break;
    case 0x80044a84: event = "history-close"; break;
    case 0x80049590: event = "option-start"; break;
    case 0x80049990: event = "option-visibility"; break;
    case 0x80048be4: event = "option-end"; break;
    case 0x8004ad54: event = "dialogue-end"; break;
    default: return nullptr;
    }
    return title == AdvTitle && version && std::strcmp(version, AdvVersion) == 0 ? event : nullptr;
  }

  // ADV dialogue record. The message starts at +0x1c, its name at +0x19c.
  // The same formatter also appends paragraphs on a novel page (capacity
  // 0x100); those must never be replaced as a one-line dialogue window.
  struct TalkHeader
  {
    int32_t reserved, kind, x, y;
  };
  struct TalkLayout
  {
    int x = 0, y = 0, lines[3] = {};
    uint32_t token = 0;
    bool Label(int index, int count, const std::wstring &line)
    {
      if (index < 0 || index >= count || count < 2 || count > 4 || line.empty() || line.size() > 14)
        return false;
      *this = TalkLayout{};
      x = index;
      y = count;
      lines[0] = (int)line.size();
      token = 2166136261u;
      for (auto c : line)
      {
        if (!((c >= 0x3001 && c <= 0x30ff) || (c >= 0x4e00 && c <= 0x9fff) || (c >= 0xff01 && c <= 0xff60) || c == 0x2026))
          return false;
        token = (token ^ (uint32_t)c) * 16777619u;
      }
      return true;
    }

    bool Measure(const TalkHeader &header, char role, const std::wstring &raw, const std::wstring &line)
    {
      const bool narration = header.kind == 0 && !header.reserved && header.x == 0 && header.y == 374 && role == 't';
      const bool illustration = header.kind == 4 && !header.reserved && header.x == 230 && header.y == 350;
      if ((role != 't' && role != 'n') || (header.kind != 1 && !narration && !illustration) || header.x < 0 || header.x > 900 ||
          header.y < 16 || header.y > 474 || raw.empty() || line.empty() || line.size() > 72)
        return false;
      // Count the explicit rows before the engine's filter removes #n.
      // Attribute only characters that the filter actually delivered. Reject
      // unknown markup, partial characters and uncertain line breaks.
      size_t j = 0;
      int row = 0;
      *this = TalkLayout{};
      // These two surfaces use the same cells but a fixed origin, not
      // the moving ADV panel. Express the measured first cell relative to
      // the standard body (+48,+54) or name (+92,-12) on the 960x540 canvas.
      x = header.x;
      y = header.y;
      if (narration || illustration)
      {
        x = role == 'n' ? 220 - 92 : 173 - 48;
        y = role == 'n' ? 384 + 12 : (narration ? 420 : 427) - 54;
      }
      token = 2166136261u;
      for (size_t i = 0; i < raw.size();)
      {
        wchar_t c = raw[i++];
        if (c == L'#')
        {
          if (role != 't' || i == raw.size())
            return false;
          if (raw[i] == L'n')
          {
            if (!lines[row] || ++row >= 3)
              return false;
            i++;
            while (i < raw.size() && raw[i] == 0x3000)
              i++;
            continue;
          }
          if (raw.compare(i, 6, L"Color[") != 0)
            return false;
          size_t end = raw.find(L']', i + 6);
          if (end == std::wstring::npos || end == i + 6 || raw.find_first_not_of(L"0123456789", i + 6) != end)
            return false;
          i = end + 1;
          continue;
        }
        if (c == 0x3000)
        {
          size_t next = raw.find_first_not_of(L'\x3000', i);
          if (next != std::wstring::npos && raw.compare(next, 2, L"#n") == 0)
          {
            i = next;
            continue;
          }
        }
        if (j >= line.size() || line[j++] != c || c < 0x20 || (c >= 0xd800 && c < 0xe000))
          return false;
        token = (token ^ (uint32_t)c) * 16777619u;
        int width = ++lines[row];
        if (role == 'n' ? width > 6 || x + 93 + width * 24 > 960
                        : width > 24 || (x + 48) * 5 + width * 128 > 4800 || y + 80 + row * 32 > 540)
          return false;
      }
      return j == line.size() && lines[row] > 0;
    }
  };

  // A hooked JIT entry whose argument register holds the IL2CPP System.String (length at +0x10, UTF-16 at +0x14) that the game
  // goes on to draw as the dialogue line. Only dialogue: names, choices and help text stay read-only.
  struct GuestString
  {
    uint64_t title;
    uint32_t em;
    int arg;   // argument register (x0..x7) holding the string
    int shift; // bytes added to it before the string header (LunaHook T0100B0100E26C000: 0xA when its padding is 2)
  };
  inline const GuestString *Writable(uint64_t title, uint32_t em)
  {
    static const GuestString table[] = {
        // ときめきメモリアル Girl's Side 4th Heart: the line setter (name x1, dialogue x2) of 1.0.0 and of 1.1.0
        {0x0100B0100E26C000ull, 0x817e7da8, 2, 0},
        {0x0100B0100E26C000ull, 0x8154C5E0, 2, 0},
    };
    for (auto &g : table)
      if (g.title == title && g.em == em)
        return &g;
    return nullptr;
  }

  enum : size_t
  {
    LengthAt = 0x10,
    CharsAt = 0x14,
    MaxChars = 0x400 // the host never blanks a line over 600 characters (EmbedTextPolicy.Hide); the pairing table stays under 2 MB
  };
  inline bool BlankChar(wchar_t c) { return c == L' ' || c == 0x3000; }
  inline bool MarkChar(wchar_t c) { return c == 0x30FB || c == 0xFF65; }
  // A character the host would blank (EmbedTextPolicy Glyph: letters, digits, punctuation, symbols) that no ASCII escape or
  // construct uses: blanks, controls, surrogate halves and private-use code points stay.
  inline bool WideGlyph(wchar_t c)
  {
    return c > 0x7f && c != 0x3000 && c != 0x00A0 && c != 0xFEFF && !(c >= 0x2000 && c <= 0x200F) && !(c >= 0x2028 && c <= 0x202F) &&
           !(c >= 0xD800 && c <= 0xDFFF) && !(c >= 0xE000 && c <= 0xF8FF);
  }

  // The answer is the hooked line with visible characters replaced by blanks or marks, and nothing else.
  inline bool Substitution(const std::wstring &line, const wchar_t *reply, size_t n, bool &marks)
  {
    marks = false;
    if (!reply || n != line.size() || n == 0)
      return false;
    bool changed = false;
    for (size_t k = 0; k < n; k++)
    {
      if (reply[k] == line[k])
        continue;
      if (!BlankChar(reply[k]) && !MarkChar(reply[k]))
        return false;
      marks = marks || MarkChar(reply[k]);
      changed = true;
    }
    return changed;
  }

  // Lays the answer over the guest characters. The hooked line is the guest string after the hook's filter; the longest common
  // subsequence pairs each guest character with the line character it became. A paired character takes the answer's character;
  // a guest character the filter changed or dropped stays, except a wide glyph (the filter rewrote 「∥」 as 「!!」), which is
  // blanked like its neighbours. Returns the number of characters changed, 0 when nothing could be paired.
  inline size_t Overlay(wchar_t *guest, size_t gn, const std::wstring &line, const wchar_t *reply, bool marks)
  {
    size_t fn = line.size();
    if (!gn || !fn || gn > MaxChars || fn > MaxChars)
      return 0;
    std::vector<uint16_t> t((gn + 1) * (fn + 1), 0);
    auto at = [&](size_t i, size_t k) -> uint16_t & { return t[i * (fn + 1) + k]; };
    for (size_t i = gn; i-- > 0;)
      for (size_t k = fn; k-- > 0;)
        at(i, k) = guest[i] == line[k] ? at(i + 1, k + 1) + 1 : (at(i + 1, k) >= at(i, k + 1) ? at(i + 1, k) : at(i, k + 1));
    if (!at(0, 0))
      return 0;
    wchar_t blank = marks ? 0x30FB : 0x3000;
    size_t written = 0, i = 0, k = 0;
    while (i < gn)
    {
      if (k < fn && guest[i] == line[k] && at(i, k) == at(i + 1, k + 1) + 1)
      {
        if (guest[i] != reply[k])
          guest[i] = reply[k], written++;
        i++, k++;
      }
      else if (k < fn && at(i, k + 1) >= at(i + 1, k))
        k++;
      else
      {
        if (WideGlyph(guest[i]))
          guest[i] = blank, written++;
        i++;
      }
    }
    return written;
  }

  // ---- the running title when the hook comes in after the game booted (LunaHook learns it only from the boot log call) ----
  // The emulator's own log names it: "Booting game: 0100B0100E26C000 | <name> | <version>". The last such line wins (a later
  // boot in the same session is the running game).
  inline uint64_t TitleFromLog(const std::string &log)
  {
    static const char key[] = "Booting game: ";
    size_t at = log.rfind(key);
    while (at != std::string::npos)
    {
      size_t p = at + sizeof(key) - 1;
      uint64_t id = 0;
      size_t digits = 0;
      for (; p < log.size() && digits < 16; p++, digits++)
      {
        char c = log[p];
        int v = c >= '0' && c <= '9' ? c - '0' : c >= 'A' && c <= 'F' ? c - 'A' + 10 : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1;
        if (v < 0)
          break;
        id = id << 4 | (uint64_t)v;
      }
      if (digits == 16 && id && (p == log.size() || !isxdigit((unsigned char)log[p])))
        return id;
      at = at ? log.rfind(key, at - 1) : std::string::npos;
    }
    return 0;
  }
  // Reads the newest *_log.txt in `dir` (yuzu_log.txt, eden_log.txt, citron_log.txt ...) when it was written after `since`
  // (this emulator process started): a log left by an earlier run never names the game.
  inline uint64_t TitleFromLogDir(const std::wstring &dir, const FILETIME &since)
  {
    WIN32_FIND_DATAW f;
    HANDLE h = FindFirstFileW((dir + L"\\*_log.txt").c_str(), &f);
    if (h == INVALID_HANDLE_VALUE)
      return 0;
    std::wstring best;
    FILETIME bestAt{};
    do
      if (!(f.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) && CompareFileTime(&f.ftLastWriteTime, &bestAt) > 0)
        best = f.cFileName, bestAt = f.ftLastWriteTime;
    while (FindNextFileW(h, &f));
    FindClose(h);
    if (best.empty() || CompareFileTime(&bestAt, &since) < 0)
      return 0;
    HANDLE file = CreateFileW((dir + L"\\" + best).c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (file == INVALID_HANDLE_VALUE)
      return 0;
    LARGE_INTEGER size{};
    std::string text;
    if (GetFileSizeEx(file, &size) && size.QuadPart > 0)
    {
      LONGLONG want = size.QuadPart > (8 << 20) ? (8 << 20) : size.QuadPart; // the boot line is near the start of a session's log
      text.resize((size_t)want);
      DWORD got = 0;
      if (!ReadFile(file, &text[0], (DWORD)want, &got, nullptr))
        got = 0;
      text.resize(got);
    }
    CloseHandle(file);
    return TitleFromLog(text);
  }
  // Where the emulator keeps its log: "user\log" next to the program (portable mode) first, else %APPDATA%\<program name>\log.
  inline uint64_t TitleFromEmulatorLog(const std::wstring &exePath, const std::wstring &appData, const FILETIME &since)
  {
    size_t slash = exePath.find_last_of(L"\\/");
    std::wstring dir = slash == std::wstring::npos ? L"." : exePath.substr(0, slash);
    std::wstring stem = slash == std::wstring::npos ? exePath : exePath.substr(slash + 1);
    size_t dot = stem.find_last_of(L'.');
    if (dot != std::wstring::npos)
      stem.resize(dot);
    if (uint64_t id = TitleFromLogDir(dir + L"\\user\\log", since))
      return id;
    return appData.empty() ? 0 : TitleFromLogDir(appData + L"\\" + stem + L"\\log", since);
  }
}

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
// The string can be the game's own copy of the script line, read again later (a load, a replay, the backlog). Every string
// written is kept in the Ledger with its original: only the line on screen stays blank (the previous one gets its text back when
// the next is written), a line read again by the hook gets its text back before it is read (the reader gets the real line, and
// the bridge's answer blanks it again only while hide is on), and switching hide off or MeguLit going away gives every line back.
// Pure logic: no LunaHook type is used here, so selftest/yuzuguest.cpp drives this exact code outside the emulator.
#include <windows.h>
#include <cctype>
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

namespace MeguLitYuzu
{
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

  // Guest memory a string once lived in can be gone (unmapped) by the time it is looked at again: every access after the write
  // itself goes through these.
  inline bool GuestHolds(uintptr_t str, const std::wstring &text)
  {
    __try
    {
      return *(int32_t *)(str + LengthAt) == (int32_t)text.size() && !memcmp((void *)(str + CharsAt), text.data(), text.size() * sizeof(wchar_t));
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }
  inline bool GuestPut(uintptr_t str, const wchar_t *text, size_t n)
  {
    __try
    {
      memcpy((void *)(str + CharsAt), text, n * sizeof(wchar_t));
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }

  // The strings this hook wrote, each with its original. Any thread: the emulated CPU threads write and read, the watch thread
  // gives everything back.
  class Ledger
  {
    struct Kept
    {
      uintptr_t str;
      std::wstring original, written;
    };
    std::vector<Kept> kept;
    SRWLOCK lock = SRWLOCK_INIT;
    // gives the original back only while the guest still holds what was written (a string the game freed or rewrote is left)
    static bool Back(const Kept &k) { return GuestHolds(k.str, k.written) && GuestPut(k.str, k.original.data(), k.original.size()); }

  public:
    // The hook is about to read `str`: a line it blanked earlier gets its text back first. True when it did.
    bool Take(uintptr_t str)
    {
      AcquireSRWLockExclusive(&lock);
      bool back = false;
      for (size_t i = 0; i < kept.size(); i++)
        if (kept[i].str == str)
        {
          back = Back(kept[i]);
          kept.erase(kept.begin() + i);
          break;
        }
      ReleaseSRWLockExclusive(&lock);
      return back;
    }
    // `str` now holds `written` instead of `original`: every other line gets its text back, only this one stays blank.
    void Record(uintptr_t str, std::wstring original, std::wstring written)
    {
      AcquireSRWLockExclusive(&lock);
      for (auto &k : kept)
        if (k.str != str)
          Back(k);
      kept.clear();
      kept.push_back({str, std::move(original), std::move(written)});
      ReleaseSRWLockExclusive(&lock);
    }
    // Hide switched off, or MeguLit going away: every line gets its text back. Returns how many did.
    size_t RestoreAll()
    {
      AcquireSRWLockExclusive(&lock);
      size_t n = 0;
      for (auto &k : kept)
        n += Back(k) ? 1 : 0;
      kept.clear();
      ReleaseSRWLockExclusive(&lock);
      return n;
    }
    size_t Count()
    {
      AcquireSRWLockShared(&lock);
      size_t n = kept.size();
      ReleaseSRWLockShared(&lock);
      return n;
    }
  };

  // The write-back: `str` is the guest System.String, `filter` turns its text into the line the hook sent (the hook's own
  // filter), `reply` is the bridge's answer to that line. Returns the number of characters written.
  template <class Filter>
  size_t Embed(Ledger &ledger, uintptr_t str, Filter filter, const wchar_t *reply, size_t n)
  {
    if (!str)
      return 0;
    int32_t len = *(int32_t *)(str + LengthAt);
    if (len <= 0 || (size_t)len > MaxChars)
      return 0;
    wchar_t *guest = (wchar_t *)(str + CharsAt);
    std::wstring original(guest, (size_t)len), line = filter(original);
    bool marks;
    if (!Substitution(line, reply, n, marks))
      return 0;
    std::wstring written = original;
    size_t changed = Overlay(&written[0], written.size(), line, reply, marks);
    if (!changed)
      return 0;
    memcpy(guest, written.data(), written.size() * sizeof(wchar_t));
    ledger.Record(str, std::move(original), std::move(written));
    return changed;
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

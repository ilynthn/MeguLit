// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// MeguLit 2026-12-08 (emulators: yuzu and its forks, PPSSPP, Vita3K, PCSX2). A console game draws its text with its own renderer
// inside the emulated machine, so no hide layer on the emulator process ever sees a glyph of it. The one place the original can
// be hidden is the guest string the hook reads. YuzuGuestText.h does that for the two ときめきメモリアル4 setters; this file is the
// same write-back for every emulator hook that reads a whole string straight from guest memory (docs/engine-emulator-embed.md):
//
//   read    the hook's text function hands the bytes of the guest string to LunaHook. A string this file blanked before is put
//           back first, so a line the game shows again is read again, and reads as the game wrote it once hide is off.
//   sent    the hook's filter runs as before; the line that goes out is kept for the answer (a filter is never run twice: many
//           keep the last line to drop repeats). A line the filter drops gets no answer: a string put back for the read is
//           blanked again at once.
//   answer  the bridge's blanked line (EmbedTextPolicy.Hide / Mark) is paired with the guest characters (YuzuGuestText.h Overlay)
//           and every paired character is replaced by a blank of the same byte size. Nothing else is ever written: the string
//           keeps its length, its terminator and every byte the filter dropped (control codes, tags, line breaks).
//   after   only the line on screen stays blank: the line before of the same stream gets its text back when the next one is
//           written, and everything does when hide is switched off or MeguLit goes away. This file is the one owner of what was
//           blanked and its original, for every emulator (YuzuGuestText.h keeps none).
//
// Pure logic plus two Win32 calls (code page 932, VirtualQuery): no LunaHook type, so selftest/guesttext.cpp drives this exact
// code outside an emulator.
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>
#include "YuzuGuestText.h"

namespace MeguLitGuest
{
  enum Codec
  {
    Utf16,
    Utf8,
    Sjis,
    Utf32
  };
  enum : size_t
  {
    MaxBytes = 0x1000, // a longer string is read as before and never written (the host never blanks a line over 600 characters)
    Remembered = 2048, // blanked strings whose original is kept at one time (more: all but the newest get their text back)
    Forms = 4096       // blanked lines known by their text
  };
  using Bytes = std::vector<uint8_t>;

  // Bytes of a zero-terminated guest string (without the terminator); `limit` when there is no terminator before it.
  inline size_t Length(const uint8_t *p, Codec c, size_t limit)
  {
    size_t unit = c == Utf16 ? 2 : c == Utf32 ? 4 : 1;
    for (size_t n = 0; n + unit <= limit; n += unit)
    {
      bool zero = true;
      for (size_t k = 0; k < unit; k++)
        zero = zero && !p[n + k];
      if (zero)
        return n;
    }
    return limit - limit % unit;
  }

  // One guest character: where its bytes are, and how many UTF-16 units it is in the decoded text.
  struct Cell
  {
    uint32_t at;
    uint8_t bytes, units;
  };
  struct Text
  {
    std::wstring wide;
    std::vector<Cell> cells;
    std::vector<uint32_t> owner; // the cell of each UTF-16 unit
    void Add(uint32_t at, uint8_t bytes, uint32_t cp)
    {
      Cell c{at, bytes, 1};
      if (cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF && bytes != 2))
        cp = 0xFFFD;
      if (cp > 0xFFFF)
      {
        c.units = 2;
        wide.push_back((wchar_t)(0xD800 + ((cp - 0x10000) >> 10)));
        wide.push_back((wchar_t)(0xDC00 + ((cp - 0x10000) & 0x3FF)));
        owner.push_back((uint32_t)cells.size());
      }
      else
        wide.push_back((wchar_t)cp);
      owner.push_back((uint32_t)cells.size());
      cells.push_back(c);
    }
  };
  inline bool SjisLead(uint8_t b) { return (b >= 0x81 && b <= 0x9F) || (b >= 0xE0 && b <= 0xFC); }
  inline bool Decode(const uint8_t *p, size_t n, Codec c, Text &t)
  {
    t = Text();
    if (!p || !n || n > MaxBytes)
      return false;
    if (c == Utf16)
    {
      if (n % 2)
        return false;
      for (size_t i = 0; i < n; i += 2)
        t.Add((uint32_t)i, 2, *(const uint16_t *)(p + i)); // a surrogate half is its own cell: each unit is written on its own
    }
    else if (c == Utf32)
    {
      if (n % 4)
        return false;
      for (size_t i = 0; i < n; i += 4)
        t.Add((uint32_t)i, 4, *(const uint32_t *)(p + i));
    }
    else if (c == Utf8)
    {
      for (size_t i = 0; i < n;)
      {
        uint8_t b = p[i];
        size_t len = b < 0x80 ? 1 : (b >= 0xC2 && b <= 0xDF) ? 2 : (b >= 0xE0 && b <= 0xEF) ? 3 : (b >= 0xF0 && b <= 0xF4) ? 4 : 0;
        uint32_t cp = len == 1 ? b : len == 2 ? b & 0x1F : len == 3 ? b & 0x0F : b & 0x07;
        bool ok = len && i + len <= n;
        for (size_t k = 1; ok && k < len; k++)
          ok = (p[i + k] & 0xC0) == 0x80, cp = (cp << 6) | (p[i + k] & 0x3F);
        if (!ok)
          len = 1, cp = 0xFFFD;
        t.Add((uint32_t)i, (uint8_t)len, cp);
        i += len;
      }
    }
    else
    {
      for (size_t i = 0; i < n;)
      {
        size_t len = SjisLead(p[i]) && i + 1 < n ? 2 : 1;
        wchar_t w[4];
        int got = MultiByteToWideChar(932, MB_ERR_INVALID_CHARS, (const char *)p + i, (int)len, w, 4);
        t.Add((uint32_t)i, (uint8_t)len, got == 1 ? w[0] : 0xFFFD);
        i += len;
      }
    }
    return !t.wide.empty();
  }
  inline std::wstring Wide(const uint8_t *p, size_t n, Codec c)
  {
    Text t;
    return Decode(p, n, c, t) ? t.wide : std::wstring();
  }

  // A blank (or a mark) of exactly the size of one guest character. `with` is what the answer has in its place: ' ' or U+3000,
  // in marks mode U+FF65 or U+30FB.
  inline void Blank(uint8_t *p, const Cell &c, Codec codec, wchar_t with)
  {
    bool marks = MeguLitYuzu::MarkChar(with);
    if (codec == Utf16)
      *(uint16_t *)p = (uint16_t)with;
    else if (codec == Utf32)
      *(uint32_t *)p = (uint32_t)with;
    else if (codec == Utf8)
    {
      static const uint8_t space[3] = {0xE3, 0x80, 0x80}, dot[3] = {0xE3, 0x83, 0xBB}; // U+3000, U+30FB
      if (c.bytes >= 3)
        memcpy(p, marks ? dot : space, 3);
      for (size_t k = c.bytes >= 3 ? 3 : 0; k < c.bytes; k++)
        p[k] = ' ';
    }
    else if (c.bytes == 2)
      p[0] = 0x81, p[1] = marks ? 0x45 : 0x40; // 「・」 / full-width space
    else
      p[0] = marks ? 0xA5 : 0x20; // 「･」 / space
  }

  // The guest bytes with the answer laid over them. `line` is what the hook sent for these bytes (after its filter), `reply` the
  // bridge's answer. False: the answer is not the blanked form of the line (a translation is never written), or nothing pairs.
  inline bool Blanked(const Bytes &orig, Codec codec, const std::wstring &line, const std::wstring &reply, Bytes &out, bool *marked = nullptr)
  {
    bool marks;
    if (!MeguLitYuzu::Substitution(line, reply.data(), reply.size(), marks))
      return false;
    if (marked)
      *marked = marks;
    Text t;
    if (!Decode(orig.data(), orig.size(), codec, t))
      return false;
    std::wstring w = t.wide;
    if (!MeguLitYuzu::Overlay(&w[0], w.size(), line, reply.data(), marks))
      return false;
    out = orig;
    bool changed = false;
    for (size_t u = 0; u < w.size(); u++)
      if (w[u] != t.wide[u])
      {
        const Cell &c = t.cells[t.owner[u]];
        Blank(out.data() + c.at, c, codec, w[u]);
        changed = true;
      }
    return changed && out.size() == orig.size();
  }

  // A string no stream reads (a speaker name drawn by the same call as the line): every visible character becomes a blank or a
  // mark of its own size, by the rule the bridge uses for a line (EmbedTextPolicy.Blank).
  inline bool AllBlank(const Bytes &orig, Codec codec, bool marks, Bytes &out)
  {
    Text t;
    if (!Decode(orig.data(), orig.size(), codec, t))
      return false;
    out = orig;
    bool changed = false;
    for (size_t u = 0; u < t.wide.size(); u++)
    {
      wchar_t c = t.wide[u];
      if (c <= 0x20 || c == 0x7f || c == 0x3000)
        continue;
      bool narrow = c <= 0x7f || (c >= 0xFF61 && c <= 0xFF9F);
      const Cell &cell = t.cells[t.owner[u]];
      Blank(out.data() + cell.at, cell, codec, marks ? (narrow ? 0xFF65 : 0x30FB) : (c <= 0x7f ? L' ' : 0x3000));
      changed = true;
    }
    return changed;
  }

  inline bool Mapped(uintptr_t p, size_t n, bool write)
  {
    for (uintptr_t at = p, end = p + n; at < end;)
    {
      MEMORY_BASIC_INFORMATION mi;
      if (!VirtualQuery((LPCVOID)at, &mi, sizeof(mi)) || mi.State != MEM_COMMIT || (mi.Protect & (PAGE_GUARD | PAGE_NOACCESS)))
        return false;
      DWORD rw = PAGE_READWRITE | PAGE_EXECUTE_READWRITE, ro = PAGE_READONLY | PAGE_EXECUTE_READ | PAGE_WRITECOPY | PAGE_EXECUTE_WRITECOPY;
      if (!(mi.Protect & (write ? rw : (rw | ro))))
        return false;
      at = (uintptr_t)mi.BaseAddress + mi.RegionSize;
    }
    return n > 0;
  }

  // Readable bytes from p on, at most `limit` (a string is never measured past mapped memory).
  inline size_t Extent(uintptr_t p, size_t limit)
  {
    size_t got = 0;
    while (got < limit)
    {
      MEMORY_BASIC_INFORMATION mi;
      if (!VirtualQuery((LPCVOID)(p + got), &mi, sizeof(mi)) || mi.State != MEM_COMMIT || (mi.Protect & (PAGE_GUARD | PAGE_NOACCESS)))
        break;
      got = (uintptr_t)mi.BaseAddress + mi.RegionSize - p;
    }
    return got < limit ? got : limit;
  }

  // Where a hook's string is in guest memory (host address), measured.
  struct Span
  {
    uintptr_t p = 0;
    size_t n = 0;
    Codec codec = Utf16;
  };
  // A zero-terminated string at p. False: empty, not mapped, or longer than MaxBytes (read as before, never written).
  inline bool Terminated(uintptr_t p, Codec codec, Span &s)
  {
    size_t unit = codec == Utf16 ? 2 : codec == Utf32 ? 4 : 1, room = Extent(p, MaxBytes + unit);
    s.p = p, s.codec = codec, s.n = room >= unit ? Length((const uint8_t *)p, codec, room) : 0;
    return s.n > 0 && s.n <= MaxBytes && s.n + unit <= room;
  }

  // Guest memory a string once lived in can be gone (unmapped) or hold something else by the time it is looked at again: every
  // access that is not the hook's own read goes through these, where a fault is an answer and not an error.
  inline bool GuestSame(uintptr_t p, const uint8_t *bytes, size_t n)
  {
    __try
    {
      return !memcmp((const void *)p, bytes, n);
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }
  inline bool GuestWrite(uintptr_t p, const uint8_t *bytes, size_t n)
  {
    __try
    {
      memcpy((void *)p, bytes, n);
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }

  // One emulator's write-back state: the strings it blanked, each with its original, for every encoding (the only place this
  // map is kept). A stream (a hook, or one text component of a hook) keeps one line blank, the line on
  // screen: when it writes the next one, the line before gets its text back, so the game's own backlog and its saved data hold
  // the real text. Hide switched off or MeguLit going away gives everything back (Restore, RestoreAll). Any thread.
  class Session
  {
    struct Kept
    {
      Bytes orig, blank;
      uint64_t stream;
    };
    struct Hit
    {
      uint32_t hook = 0;
      uint64_t stream = 0;
      Span span;
      Bytes orig;
      std::wstring line;
      bool sent = false, restored = false;
      Span beside; // a second string of the same call, hidden with the line
      Bytes besideOrig;
      bool besideRestored = false;
    };
    std::mutex lock;
    std::unordered_map<uintptr_t, Kept> kept;
    std::unordered_map<DWORD, Hit> hits;
    std::unordered_set<std::wstring> forms;

    static bool OnlyBlanks(const std::wstring &s, bool marksToo)
    {
      bool any = false;
      for (wchar_t c : s)
      {
        if (MeguLitYuzu::BlankChar(c) || (marksToo && MeguLitYuzu::MarkChar(c)))
          any = true;
        else if (c != L'\n' && c != L'\r' && c != L'\t')
          return false;
      }
      return any;
    }
    // gives a string its text back, only while the guest still holds what was written (a string the game freed or rewrote stays)
    static bool Back(uintptr_t p, const Kept &k)
    {
      return GuestSame(p, k.blank.data(), k.blank.size()) && GuestWrite(p, k.orig.data(), k.orig.size());
    }
    // The bytes of the string at s as the game wrote them: a string blanked earlier is put back for the read. `mine`: it was.
    bool Original(const Span &s, Bytes &text, bool &mine)
    {
      mine = false;
      if (!s.p || !s.n || s.n > MaxBytes || !Mapped(s.p, s.n, false))
        return false;
      text.assign((const uint8_t *)s.p, (const uint8_t *)s.p + s.n);
      std::lock_guard<std::mutex> g(lock);
      auto it = kept.find(s.p);
      if (it == kept.end())
        return true;
      if (it->second.blank == text)
        text = it->second.orig, mine = GuestWrite(s.p, text.data(), text.size());
      else
        kept.erase(it); // the address holds another string now
      return true;
    }
    // A string put back for a read is blanked again, as it was before the hit.
    void Reblank(const Span &s, const Bytes &orig)
    {
      std::lock_guard<std::mutex> g(lock);
      auto k = kept.find(s.p);
      if (k != kept.end() && k->second.orig == orig && k->second.blank.size() == s.n && GuestSame(s.p, orig.data(), s.n))
        GuestWrite(s.p, k->second.blank.data(), s.n);
    }
    size_t BackWhere(bool all, uint64_t stream, uintptr_t except1 = 0, uintptr_t except2 = 0)
    {
      size_t n = 0;
      for (auto it = kept.begin(); it != kept.end();)
        if ((all || it->second.stream == stream) && it->first != except1 && it->first != except2)
        {
          n += Back(it->first, it->second) ? 1 : 0;
          it = kept.erase(it);
        }
        else
          ++it;
      return n;
    }

  public:
    // Text function. `text` receives the bytes the hook reads for this hit; `stream` names the stream the line belongs to (the
    // hook, or the hook and its split value). False: nothing to read here (the caller reads as the hook always did).
    bool Read(DWORD thread, uint32_t hook, uint64_t stream, const Span &s, Bytes &text)
    {
      bool mine;
      if (!Original(s, text, mine))
        return false;
      std::lock_guard<std::mutex> g(lock);
      Hit &h = hits[thread];
      h.hook = hook, h.stream = stream, h.span = s, h.orig = text, h.line.clear(), h.sent = false, h.restored = mine;
      h.beside = Span(), h.besideOrig.clear(), h.besideRestored = false;
      return true;
    }
    // Only Yuzu's two-argument setter supplies a second string. Always
    // report its metadata, even when the game draws its own plate.
    bool Beside(DWORD thread, uint32_t hook, const Span &s, Bytes *name = nullptr)
    {
      Bytes text;
      bool mine;
      if (!Original(s, text, mine))
        return false;
      if (name)
        *name = text;
      const bool replace = MeguLitYuzu::ReplaceName();
      std::lock_guard<std::mutex> g(lock);
      if (!replace)
      {
        if (mine) kept.erase(s.p); // Original already restored a previously replaced plate.
        return true;
      }
      auto it = hits.find(thread);
      if (it != hits.end() && it->second.hook == hook)
        it->second.beside = s, it->second.besideOrig = text, it->second.besideRestored = mine;
      return true;
    }
    // A read that this file does not follow (string too long, not mapped): the answer to it is never written.
    void Forget(DWORD thread)
    {
      std::lock_guard<std::mutex> g(lock);
      hits.erase(thread);
    }
    // The hook's filter dropped the line of this hit (most often a repeat of the line before): nothing goes out and no answer
    // comes, so a string that was put back for the read is blanked again, as it was before the hit.
    void Dropped(DWORD thread, uint32_t hook)
    {
      Hit h;
      {
        std::lock_guard<std::mutex> g(lock);
        auto it = hits.find(thread);
        if (it == hits.end() || it->second.hook != hook)
          return;
        h = it->second;
        hits.erase(it);
      }
      if (h.restored)
        Reblank(h.span, h.orig);
      if (h.besideRestored)
        Reblank(h.beside, h.besideOrig);
    }
    // Filter function, after the hook's own filter. False: this line is a copy of a line blanked earlier (the game copied the
    // blanked string), not text: it must not go out.
    bool Sent(DWORD thread, uint32_t hook, const std::wstring &line)
    {
      std::lock_guard<std::mutex> g(lock);
      auto it = hits.find(thread);
      if (it != hits.end() && it->second.hook == hook)
        it->second.line = line, it->second.sent = true;
      if (forms.empty())
        return true; // nothing was ever blanked: every line goes out as before
      return !(OnlyBlanks(line, false) || (OnlyBlanks(line, true) && forms.count(line)));
    }
    // Embed function. Returns the number of guest bytes changed; `held` receives the stream when the line is blank in the guest
    // after the call (written now, or already blank).
    size_t Answer(DWORD thread, uint32_t hook, const std::wstring &reply, uint64_t *held = nullptr)
    {
      Hit h;
      {
        std::lock_guard<std::mutex> g(lock);
        auto it = hits.find(thread);
        if (it == hits.end() || it->second.hook != hook || !it->second.sent)
          return 0;
        h = it->second;
      }
      Bytes out, besideOut;
      bool marks = false;
      if (!Blanked(h.orig, h.span.codec, h.line, reply, out, &marks) || !Mapped(h.span.p, h.span.n, true))
        return 0;
      uint8_t *guest = (uint8_t *)h.span.p;
      size_t changed = 0;
      if (!memcmp(guest, h.orig.data(), h.span.n))
      {
        for (size_t i = 0; i < h.span.n; i++)
          if (guest[i] != out[i])
            guest[i] = out[i], changed++;
      }
      else if (memcmp(guest, out.data(), h.span.n))
        return 0; // the string changed since it was read
      bool beside = h.beside.p && AllBlank(h.besideOrig, h.beside.codec, marks, besideOut) && Mapped(h.beside.p, h.beside.n, true);
      if (beside && !memcmp((void *)h.beside.p, h.besideOrig.data(), h.beside.n))
        for (size_t i = 0; i < h.beside.n; i++)
          if (((uint8_t *)h.beside.p)[i] != besideOut[i])
            ((uint8_t *)h.beside.p)[i] = besideOut[i], changed++;
      beside = beside && !memcmp((void *)h.beside.p, besideOut.data(), h.beside.n);
      std::lock_guard<std::mutex> g(lock);
      BackWhere(false, h.stream, h.span.p, beside ? h.beside.p : 0); // the line before of this stream gets its text back
      if (kept.size() >= Remembered)
        BackWhere(true, 0, h.span.p, beside ? h.beside.p : 0);
      kept[h.span.p] = Kept{h.orig, out, h.stream};
      if (beside)
        kept[h.beside.p] = Kept{h.besideOrig, besideOut, h.stream};
      if (forms.size() >= Forms)
        forms.clear();
      forms.insert(reply);
      if (held)
        *held = h.stream;
      return changed;
    }
    // The bridge switched this stream off (hide off): its strings get their text back. Returns how many did.
    size_t Restore(uint64_t stream)
    {
      std::lock_guard<std::mutex> g(lock);
      return BackWhere(false, stream);
    }
    // MeguLit is going away: every string gets its text back.
    size_t RestoreAll()
    {
      std::lock_guard<std::mutex> g(lock);
      return BackWhere(true, 0);
    }
  };
}

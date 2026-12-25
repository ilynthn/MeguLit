// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro, x86: while the host hides this game's dialogue, the pieces of the current message (speaker, bracket and line)
// are handed to the string draw as blanks of the same width.
//
// What a message is comes from the script: the interpreter's `proc` opcode (0x841) takes the message the text opcodes built.
// A game either lets proc draw it (the call MajiroMessageSig.h finds inside proc) or draws it itself from its scripts through
// a text syscall, one row or piece per call (2026-12-08 live, STARLESS 体験版: every row came from the syscall's draw, none from
// proc's). A quiet hook at proc's entry keeps the message; a string draw is blanked when it is proc's own, or when its piece
// is part of that message. Text the scripts draw that is no part of the message (choices, system pages) is left alone.
//
// 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). The string draw keeps a glyph cache: a
// character that was drawn once is copied from the cache and never reaches TextOutA again, so the GDI layer's hide
// (MeguLitGdiHide.h) left every repeated character of a line on the page. The blank goes in before the cache instead. The
// backlog is not touched: `proc` copies the whole message into it before it draws the first character.
//
// Off unless this process's control file (core/engine-draw.cjs) says `#cfg ... majiroMessage=1` (profile draw.majiroMessage),
// and only for the one call MajiroMessageSig.h recognises. The host receives every piece as before.
#pragma once
#include "ControlWait.h"
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include "MajiroMessageSig.h"
#include "MeguLitGdiHideFlags.h"
bool isPauseKeyPressed();
#include "MajiroRows.h"
namespace MajiroMessage
{
  static MajiroMessageSig::Map Message;
  static uintptr_t Image = 0;
  static volatile LONG Ready = 0, On = 0, ProcHooked = 0;
  static char BlankRing[16][512];
  static unsigned BlankNext = 0;
  static ULONGLONG SaidAt = 0;
  // the message proc last took (CP932), written on the game's script thread at proc's entry
  static SRWLOCK MessageLock = SRWLOCK_INIT;
  static char Current[1028] = "";
  // proc's entry: the message slot is read, nothing is sent to the host
  static void Remember(hook_context *, HookParam *, TextBuffer *, uintptr_t *)
  {
    char copy[sizeof(Current)] = "";
    __try
    {
      auto slot = *(const char *const *)(Image + Message.slot);
      if (slot)
        for (size_t i = 0; i + 1 < sizeof(copy) && slot[i]; i++)
        {
          copy[i] = slot[i];
          copy[i + 1] = 0;
        }
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      copy[0] = 0;
    }
    AcquireSRWLockExclusive(&MessageLock);
    memcpy(Current, copy, sizeof(Current));
    ReleaseSRWLockExclusive(&MessageLock);
    MajiroBody::Message(copy);
  }
  // a piece of the message proc took: whole characters only (a CP932 trail byte is never a match start)
  static bool PartOfMessage(const char *piece)
  {
    size_t n = strlen(piece);
    if (n < 2)
      return false;
    bool part = false;
    AcquireSRWLockShared(&MessageLock);
    for (const char *p = Current; *p && !part;)
    {
      part = !strncmp(p, piece, n);
      unsigned char c = (unsigned char)*p;
      p += ((c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc)) && p[1] ? 2 : 1;
    }
    ReleaseSRWLockShared(&MessageLock);
    return part;
  }
  // The host switched a stream of this game on for hiding, and the player is not skipping.
  static bool HideRequested()
  {
    if (!host_connected || !commonsharedmem)
      return false;
    bool any = false;
    for (int i = 0; i < ARRAYSIZE(commonsharedmem->embedtps) && !any; i++)
      any = commonsharedmem->embedtps[i].use;
    return any && (!isPauseKeyPressed() || !commonsharedmem->fastskipignore);
  }
  // Called by the string draw's text_fun after the piece went to the host: arg3 is the CP932 piece.
  static void Piece(hook_context *context)
  {
    if (InterlockedCompareExchange(&Ready, 0, 0) && host_connected && MajiroBody::Take(context->stack, (std::uint32_t)(context->retaddr - Image) == Message.ret))
      return;
    if (!InterlockedCompareExchange(&Ready, 0, 0) || !InterlockedCompareExchange(&On, 0, 0))
      return;
    if (!HideRequested())
      return;
    auto piece = (const char *)context->stack[3];
    if (!piece || ((std::uint32_t)(context->retaddr - Image) != Message.ret && !PartOfMessage(piece)))
      return;
    char *blank = BlankRing[BlankNext % 16];
    if (!piece || !MajiroMessageSig::Blank(piece, blank, sizeof(BlankRing[0])))
      return;
    BlankNext++;
    context->stack[3] = (uintptr_t)blank;
    // the bridge proves a hide by this line (HookBridge GdiHideHit): at most once a second
    ULONGLONG now = GetTickCount64();
    if (now - SaidAt >= 1000)
    {
      SaidAt = now;
      Msg::Log("MeguLit_GDIHIDE hit fn=majiromessage size=0 n=1");
    }
  }
  // the later builds: their string draw becomes the stream of the old one (Majiro.cpp), only once the layer is asked for
  static bool (*LaterDraw)() = nullptr;
  static volatile LONG LaterHooked = 0;
  // The first complete line of the control file: `#cfg ... majiroMessage=1`, UTF-16LE with an optional BOM.
  static void ReadControl()
  {
    bool on = false;
    MajiroRows::Control rows{};
    wchar_t tmp[MAX_PATH], file[MAX_PATH + 64];
    DWORD n = GetTempPathW(MAX_PATH, tmp);
    if (n && n < MAX_PATH)
    {
      swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
      HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
      if (h != INVALID_HANDLE_VALUE)
      {
        unsigned char bytes[2048];
        DWORD got = 0;
        if (ReadFile(h, bytes, sizeof(bytes), &got, nullptr))
        {
          rows = MajiroRows::Parse(bytes, got);
          char line[512];
          size_t used = 0;
          bool complete = false;
          for (DWORD p = (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) ? 2 : 0; p + 1 < got; p += 2)
          {
            unsigned c = bytes[p] | bytes[p + 1] << 8;
            if (c == '\n' || c == '\r') { complete = true; break; }
            if (c < 0x20 || c > 0x7e || used + 1 >= sizeof(line)) { used = 0; break; }
            line[used++] = (char)c;
          }
          line[used] = 0;
          if (complete && !strncmp(line, "#cfg ", 5))
          {
            int flags = 0;
            for (char *token = strtok(line + 5, " "); token; token = strtok(nullptr, " "))
            {
              if (!strcmp(token, "majiroMessage=1")) flags++;
              else if (!strncmp(token, "majiroMessage=", 14)) flags += 2;
            }
            on = flags == 1;
          }
        }
        CloseHandle(h);
      }
    }
    MajiroRows::Configure(rows);
    EngineBody::Ready("majiro", MajiroBody::Root && MajiroRows::site.events);
    bool body = MajiroBody::Root && EngineBody::Control();
    // the quiet hook at proc's entry goes in the first time the switch is on: with the switch off nothing beyond upstream is hooked
    if ((on || body) && !InterlockedCompareExchange(&ProcHooked, 1, 0))
    {
      HookParam hp;
      hp.address = Image + Message.proc;
      hp.type = USING_STRING | NO_CONTEXT;
      hp.text_fun = Remember;
      if (!NewHook(hp, "MajiroProc"))
        on = false, body = false, InterlockedExchange(&ProcHooked, 0);
    }
    if (body && LaterDraw && !InterlockedCompareExchange(&LaterHooked, 1, 0) && !LaterDraw()) InterlockedExchange(&LaterHooked, 0), body = false;
    body = body && MajiroRows::WatchEvents(); // without the script's own word on a cleared page a hidden one would stay up
    if (body && MajiroLayers::Watch()) { MajiroLayers::OnCopy = MajiroBody::OnCopy; MajiroLayers::OnChange = MajiroBody::OnChange; }
    if (body) MeguLitGdiHide::EngineHides = true; // for good: the string draw keeps its glyphs, one the GDI hide left out would be missing from then on
    if (InterlockedExchange(&MajiroBody::Hide, body ? 1 : 0) != (body ? 1 : 0))
      Msg::Log("ToMe_DRAWRUN engine=majiro body %s", body ? "on" : "stopped");
    MajiroBody::Return();
    if (InterlockedExchange(&On, on ? 1 : 0) != (on ? 1 : 0))
      Msg::Log("ToMe_MAJIRO_MESSAGE %s", on ? "on" : "off");
  }
  static DWORD WINAPI Watch(void *)
  {
    for (;;)
    {
      ReadControl();
      ControlWait::Pause(!ProcHooked || !MajiroBody::Root ? 1000 : MajiroBody::Soon() ? 30 : 100);
    }
  }
  static std::uintptr_t Widths(std::uint32_t lo, std::uint32_t hi, std::uint32_t size) {
    const std::uint32_t at = MajiroMessageSig::Measure((const unsigned char *)Image, size, (std::uint32_t)Image, lo, hi);
    Msg::Log("ToMe_MAJIRO_MESSAGE widths %s at=%x", at ? "found" : "not found", at); return at ? Image + at : 0;
  }
  static void Layers(std::uint32_t lo, std::uint32_t hi, size_t size)
  {
    MajiroLayers::Known = MajiroLayers::Find((const unsigned char *)Image, Image, lo, hi, size);
    Msg::Log("ToMe_MAJIRO_MESSAGE sprites %s list=%x redraw=%x copy=%x", MajiroLayers::Known.list ? "found" : "not found", (unsigned)(MajiroLayers::Known.list ? MajiroLayers::Known.list - Image : 0), (unsigned)(MajiroLayers::Known.list ? MajiroLayers::Known.invalidate - Image : 0), (unsigned)(MajiroLayers::Known.clip ? MajiroLayers::Known.clip - Image : 0));
  }
  // draw: the old string draw the engine's hook sits on; of a later build (`hook` given) the function under it, `hook` puts the hook on its caller
  static void Arm(uintptr_t draw, bool (*hook)() = nullptr)
  {
    if (!draw)
      return;
    /* Engine detection runs again when a new bridge connects to this process (enginecontrol.cpp MeguLitRehijack): the old connection
       took its hooks out with it. The watcher took them for present, so no message came any more, and the last one's characters went
       on being blanked in later ones. It puts them in again */
    if (InterlockedCompareExchange(&Ready, 0, 0))
    {
      AcquireSRWLockExclusive(&MessageLock);
      Current[0] = 0;
      ReleaseSRWLockExclusive(&MessageLock);
      MajiroBody::Renew();
      MajiroRows::Renew();
      EngineBody::Renew();
      InterlockedExchange(&ProcHooked, 0);
      InterlockedExchange(&LaterHooked, 0);
      return;
    }
    Image = processStartAddress;
    auto dos = (const IMAGE_DOS_HEADER *)Image;
    auto nt = (const IMAGE_NT_HEADERS32 *)(Image + dos->e_lfanew);
    auto section = IMAGE_FIRST_SECTION(nt);
    std::uint32_t lo = 0, hi = 0;
    for (unsigned i = 0; i < nt->FileHeader.NumberOfSections && !hi; i++)
      if (section[i].Characteristics & IMAGE_SCN_MEM_EXECUTE)
      {
        lo = section[i].VirtualAddress;
        hi = lo + section[i].Misc.VirtualSize;
      }
    if (hook)
    {
      MajiroMessageSig::Later later{};
      const bool found = hi && MajiroMessageSig::BuildLater((const unsigned char *)Image, nt->OptionalHeader.SizeOfImage, (std::uint32_t)Image, lo, hi, (std::uint32_t)(draw - Image), &later);
      Msg::Log("ToMe_MAJIRO_MESSAGE later proc %s proc=%x draw=%x ret=%x slot=%x events=%x", found ? "found" : "not found", later.proc, later.draw, later.ret, later.slot, later.events);
      if (!found)
        return;
      Message.proc = later.proc; Message.ret = later.ret; Message.slot = later.slot;
      MajiroRows::site.events = Image + later.events;
      MajiroBody::Draw = Image + later.draw;
      MajiroBody::ByRow = true;
      MajiroBody::Measure = Widths(lo, hi, nt->OptionalHeader.SizeOfImage);
      MajiroBody::Root = MajiroBody::FindRoot((const unsigned char *)Image, Image, lo, hi, nt->OptionalHeader.SizeOfImage);
      Layers(lo, hi, nt->OptionalHeader.SizeOfImage);
      LaterDraw = hook;
      InterlockedExchange(&Ready, 1);
      if (HANDLE watch = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr))
        CloseHandle(watch);
      return;
    }
    bool ok = hi && MajiroMessageSig::Build((const unsigned char *)Image, nt->OptionalHeader.SizeOfImage, (std::uint32_t)Image, lo, hi, (std::uint32_t)(draw - Image), &Message);
    Msg::Log("ToMe_MAJIRO_MESSAGE proc %s table=%x proc=%x text=%x draw=%x site=%x slot=%x", ok ? "found" : "not found", Message.table, Message.proc, Message.text, (unsigned)(draw - Image), Message.site, Message.slot);
    if (!ok)
      return;
    InterlockedExchange(&Ready, 1);
    MajiroBody::Draw = draw;
    MajiroBody::Measure = Widths(lo, hi, nt->OptionalHeader.SizeOfImage);
    MajiroRows::site = MajiroRows::Find((const unsigned char *)Image, nt->OptionalHeader.SizeOfImage, Image, lo, hi);
    MajiroBody::Root = MajiroBody::FindRoot((const unsigned char *)Image, Image, lo, hi, nt->OptionalHeader.SizeOfImage);
    Layers(lo, hi, nt->OptionalHeader.SizeOfImage);
    if (MajiroRows::site.events) MajiroRows::releaseSite = MajiroRows::FindRelease((const unsigned char *)Image, Image, lo, hi);
    if (HANDLE watch = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr))
      CloseHandle(watch);
  }
}
#else
namespace MajiroMessage
{
  static void Arm(uintptr_t, bool (*)() = nullptr) {}
}
#endif

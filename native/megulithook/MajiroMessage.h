// SPDX-License-Identifier: GPL-3.0-or-later
// Old Majiro, x86: while the host hides this game's dialogue, the characters the interpreter's `proc` opcode draws (speaker,
// bracket and line of one message) are handed to the string draw as blanks of the same width.
//
// 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). The string draw keeps a glyph cache: a
// character that was drawn once is copied from the cache and never reaches TextOutA again, so the GDI layer's hide
// (MeguLitGdiHide.h) left every repeated character of a line on the page. The blank goes in before the cache instead. The
// backlog is not touched: `proc` copies the whole message into it before it draws the first character.
//
// Off unless this process's control file (core/engine-draw.cjs) says `#cfg ... majiroMessage=1` (profile draw.majiroMessage),
// and only for the one call MajiroMessageSig.h recognises. The host receives every piece as before.
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include "MajiroMessageSig.h"
bool isPauseKeyPressed();
namespace MajiroMessage
{
  static MajiroMessageSig::Map Message;
  static uintptr_t Image = 0;
  static volatile LONG Ready = 0, On = 0;
  static char BlankRing[16][64];
  static unsigned BlankNext = 0;
  static ULONGLONG SaidAt = 0;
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
    if (!InterlockedCompareExchange(&Ready, 0, 0) || !InterlockedCompareExchange(&On, 0, 0))
      return;
    if ((std::uint32_t)(context->retaddr - Image) != Message.ret || !HideRequested())
      return;
    auto piece = (const char *)context->stack[3];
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
  // The first complete line of the control file: `#cfg ... majiroMessage=1`, UTF-16LE with an optional BOM.
  static void ReadControl()
  {
    bool on = false;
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
    if (InterlockedExchange(&On, on ? 1 : 0) != (on ? 1 : 0))
      Msg::Log("ToMe_MAJIRO_MESSAGE %s", on ? "on" : "off");
  }
  static DWORD WINAPI Watch(void *)
  {
    for (;;)
    {
      ReadControl();
      Sleep(1000);
    }
  }
  // draw: the old string draw the engine's hook sits on
  static void Arm(uintptr_t draw)
  {
    if (!draw || InterlockedCompareExchange(&Ready, 0, 0))
      return;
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
    bool ok = hi && MajiroMessageSig::Build((const unsigned char *)Image, nt->OptionalHeader.SizeOfImage, (std::uint32_t)Image, lo, hi, (std::uint32_t)(draw - Image), &Message);
    Msg::Log("ToMe_MAJIRO_MESSAGE proc %s table=%x proc=%x text=%x draw=%x site=%x", ok ? "found" : "not found", Message.table, Message.proc, Message.text, (unsigned)(draw - Image), Message.site);
    if (!ok)
      return;
    InterlockedExchange(&Ready, 1);
    if (HANDLE watch = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr))
      CloseHandle(watch);
  }
}
#else
namespace MajiroMessage
{
  static void Arm(uintptr_t) {}
}
#endif

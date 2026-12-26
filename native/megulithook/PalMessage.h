// SPDX-License-Identifier: GPL-3.0-or-later
// Softpal ADV, x86: the speaker's name is handed to the host text routine as blanks while the dialogue line is hidden, and
// said to the host with its place so the reader draws it there.
//
// 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). The Pal hook's write-back blanks the line
// and nothing else: the name is drawn by another call of the same text routine, on its own sprite. PalMessageSig.h tells the
// two calls apart by the script function that makes them, so nothing here depends on one build's addresses.
//
// The routine is given a pointer to a blank copy; the engine's own name buffer is not written (it is used again after the
// draw). The place comes from the text sprite's own transaction (PalPos in Pal.cpp): the first glyph of the row the routine
// lays out next, in design pixels; the design size is Pal.dll's own (GetMinWindowSize is a quarter of it).
//
// Off unless this process's control file (core/engine-draw.cjs) says `#cfg ... softpalMessage=1` (profile
// draw.softpalMessage) and the control file also has the line `#names` (the user's 名字牌也换成 MeguLit 的字,
// core/name-plate.cjs); without it the engine draws its own name as before and nothing is said. Said through Msg::Log (CP932), read by core/engine-text-rows.cjs:
//   ToMe_ENGINE_TEXT engine=softpal ev=text role=name id=1 x= y= size= canvas=<w>x<h> hidden=0|1 text=<the name>
//   ToMe_ENGINE_TEXT engine=softpal ev=gone id=1
#pragma once
#ifndef _WIN64
#include <windows.h>
#include <cstdio>
#include <cstring>
#include "PalMessageSig.h"
bool check_embed_able(const ThreadParam &tp);
namespace PalMessage
{
  static PalMessageSig::Map Message;
  static uintptr_t Image = 0, Routine = 0;
  static bool WithCaller = false; // the hook on the routine names its streams by the caller too
  static volatile LONG Ready = 0, On = 0;
  enum { NameId = 1 };
  static char BlankRing[8][128];
  static unsigned BlankNext = 0;
  static bool NameShown = false, NameSinceLine = false;
  // the name row the routine is about to lay out: its text and whether the engine was handed blanks
  static __declspec(thread) struct { bool valid, hidden; ULONGLONG at; char text[128]; } Pending = {};
  // The dialogue stream the host switched on is the one whose line is being hidden (the Pal hook: no context, role = scenario).
  static bool HideRequested() { return check_embed_able(ThreadParam{GetCurrentProcessId(), Routine, WithCaller ? Message.line : 0u, Engine::ScenarioRole}); }
  static bool Canvas(long *w, long *h)
  {
    static long cw = 0, ch = 0;
    if (!cw)
    {
      __try
      {
        auto module = GetModuleHandleW(L"Pal.dll");
        auto fn = module ? (void(__cdecl *)(int *, int *))GetProcAddress(module, "GetMinWindowSize") : nullptr;
        int qw = 0, qh = 0;
        PalMessageSig::PageSize at;
        if (fn && PalMessageSig::FindPageSize((const unsigned char *)fn, 0x60, &at))
        {
          const uintptr_t page = *(const uintptr_t *)(uintptr_t)at.object;
          const int w = page ? *(const int *)(page + at.width) : 0, h = page ? *(const int *)(page + at.height) : 0;
          if (w >= 320 && w <= 8192 && h >= 240 && h <= 8192)
            cw = w, ch = h;
        }
        else if (fn)
          fn(&qw, &qh);
        if (qw >= 80 && qw <= 2048 && qh >= 60 && qh <= 2048)
          cw = qw * 4, ch = qh * 4;
      }
      __except (EXCEPTION_EXECUTE_HANDLER)
      {
      }
    }
    *w = cw;
    *h = ch;
    return cw > 0;
  }
  static bool IsName(const uintptr_t *stack) { return InterlockedCompareExchange(&Ready, 0, 0) && (std::uint32_t)(stack[0] - Image) == Message.name; }
  static bool IsLine(hook_context *s) { return InterlockedCompareExchange(&Ready, 0, 0) && (std::uint32_t)(s->stack[0] - Image) == Message.line; }
  // Called by the text routine's text_fun after the text went to the host. argument: where the routine takes the CP932 text from (arg2;
  // in the later generation edx).
  static void Row(hook_context *s, uintptr_t *argument)
  {
    if (!InterlockedCompareExchange(&Ready, 0, 0) || !InterlockedCompareExchange(&On, 0, 0))
      return;
    std::uint32_t ret = (std::uint32_t)(s->stack[0] - Image);
    auto text = (const char *)*argument;
    if (!text)
      return;
    if (ret == Message.line)
    {
      // a line without a name row before it has no speaker
      if (NameShown && !NameSinceLine)
      {
        Msg::Log("ToMe_ENGINE_TEXT engine=softpal ev=gone id=%d", NameId);
        NameShown = false;
      }
      NameSinceLine = false;
      return;
    }
    if (ret != Message.name || !*text || strlen(text) >= sizeof(Pending.text))
      return;
    char *blank = BlankRing[BlankNext % 8];
    bool hidden = HideRequested() && PalMessageSig::Blank(text, blank, sizeof(BlankRing[0]));
    Pending.valid = true;
    Pending.hidden = hidden;
    Pending.at = GetTickCount64();
    strcpy_s(Pending.text, text);
    if (hidden)
    {
      BlankNext++;
      *argument = (uintptr_t)blank;
    }
    NameShown = true;
    NameSinceLine = true;
  }
  // Called when a text sprite's transaction ends (PalPos::Unlocked): x / y of its first glyph in design pixels, its size.
  static void Placed(long x, long y, long size)
  {
    if (!Pending.valid)
      return;
    Pending.valid = false;
    long w = 0, h = 0;
    if (GetTickCount64() - Pending.at > 500 || size <= 0 || size > 400 || !Canvas(&w, &h))
      return;
    Msg::Log(932, "ToMe_ENGINE_TEXT engine=softpal ev=text role=name id=%d x=%ld y=%ld size=%ld canvas=%ldx%ld hidden=%d text=%s", NameId, x, y, size, w, h, Pending.hidden ? 1 : 0, Pending.text);
  }
  // The first complete line of the control file: `#cfg ... softpalMessage=1`, UTF-16LE with an optional BOM.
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
        static unsigned char bytes[8192];
        DWORD got = 0;
        if (ReadFile(h, bytes, sizeof(bytes), &got, nullptr))
        {
          char line[512];
          size_t used = 0;
          bool complete = false, names = false;
          DWORD p = (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) ? 2 : 0;
          for (; p + 1 < got; p += 2)
          {
            unsigned c = bytes[p] | bytes[p + 1] << 8;
            if (c == '\n' || c == '\r') { complete = true; break; }
            if (c < 0x20 || c > 0x7e || used + 1 >= sizeof(line)) { used = 0; break; }
            line[used++] = (char)c;
          }
          line[used] = 0;
          // the user's 名字牌也换成 MeguLit 的字 (core/name-plate.cjs): a line `#names` among the # lines after #cfg; the
          // entries (lines not starting with '#') end them
          if (complete)
          {
            char other[64];
            size_t length = 0;
            bool readable = true;
            for (; p + 1 < got; p += 2)
            {
              unsigned c = bytes[p] | bytes[p + 1] << 8;
              if (c == '\n' || c == '\r')
              {
                other[length] = 0;
                if (readable && length && other[0] != '#')
                  break;
                if (readable && !strcmp(other, "#names"))
                  names = true;
                length = 0;
                readable = true;
                continue;
              }
              if (!length && c != '#')
                break;
              if (c < 0x20 || c > 0x7e || length + 1 >= sizeof(other))
                readable = false;
              else
                other[length++] = (char)c;
            }
          }
          if (complete && !strncmp(line, "#cfg ", 5))
          {
            int flags = 0;
            for (char *token = strtok(line + 5, " "); token; token = strtok(nullptr, " "))
            {
              if (!strcmp(token, "softpalMessage=1")) flags++;
              else if (!strncmp(token, "softpalMessage=", 15)) flags += 2;
            }
            // the name row is all this does: without #names the engine draws its own name and nothing is said
            on = flags == 1 && names;
          }
        }
        CloseHandle(h);
      }
    }
    if (InterlockedExchange(&On, on ? 1 : 0) != (on ? 1 : 0))
      Msg::Log("ToMe_ENGINE_TEXT engine=softpal %s", on ? "on" : "off");
  }
  static DWORD WINAPI Watch(void *)
  {
    for (;;)
    {
      ReadControl();
      Sleep(1000);
    }
  }
  // routine: the host text routine the Pal hook sits on
  static void Arm(uintptr_t routine)
  {
    if (!routine || InterlockedCompareExchange(&Ready, 0, 0))
      return;
    Image = processStartAddress;
    Routine = routine;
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
    bool ok = hi && PalMessageSig::Build((const unsigned char *)Image, nt->OptionalHeader.SizeOfImage, (std::uint32_t)Image, lo, hi, (std::uint32_t)(routine - Image), &Message);
    Msg::Log("ToMe_ENGINE_TEXT engine=softpal message %s handler=%x name=%x line=%x", ok ? "found" : "not found", Message.handler, Message.name, Message.line);
    if (!ok)
      return;
    InterlockedExchange(&Ready, 1);
    if (HANDLE watch = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr))
      CloseHandle(watch);
  }
}
#else
namespace PalMessage
{
  static void Arm(uintptr_t) {}
}
#endif

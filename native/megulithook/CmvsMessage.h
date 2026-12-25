// SPDX-License-Identifier: GPL-3.0-or-later
// CMVS (Purple software), x86: the speaker's name row and the choice labels are handed to the engine as blanks while the
// dialogue line is hidden, and said to the host with their place so the reader draws them there.
//
// 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). The dialogue stream's write-back blanks the
// line and nothing else: the name row is another script command into the same message window (0x2154), a choice label is a
// row on a script text object (0x210b). Both reach the same two text functions as the line. CmvsMessageSig.h tells them
// apart by the command whose handler makes the call, so nothing here depends on one build's addresses.
//
// Off unless this process's control file (core/engine-draw.cjs) says `#cfg ... cmvsMessage=1` (profile draw.cmvsMessage);
// `cmvsChoiceText=<n>` (draw.cmvsChoiceText) names the script text object the game's choice routine draws its labels on.
// The name row is blanked and said only while the control file also has the line `#names` (the user's 名字牌也换成 MeguLit 的字,
// core/name-plate.cjs); without it the engine draws its own name as before and the choice labels are handled alone.
// Off, or a build whose command table is not recognised: the hooks send their text as upstream does and change nothing.
//
// Said through Msg::Log (CP932), read by core/engine-text-rows.cjs:
//   ToMe_ENGINE_TEXT engine=cmvs ev=text role=name|choice id=<n> x= y= size= canvas=<w>x<h> hidden=0|1 text=<row without the engine's codes>
//   ToMe_ENGINE_TEXT engine=cmvs ev=gone id=<n>
// x / y are pixels of the game's own canvas (the text object's place on it plus its pen), size is the character height. The
// canvas is cmvs.cfg [WINDOW_RESOLVING] BASE=<w>,<h> beside the program; a game without it is left alone.
#pragma once
#include "ControlWait.h"
#include <windows.h>
#include <cstdio>
#include <cstring>
#include "CmvsMessageSig.h"
#include "CmvsLog.h"
#ifndef _WIN64
uintptr_t queryrelativeret(HookParam &hp, uintptr_t retaddr);
bool check_embed_able(const ThreadParam &tp);
#endif
namespace CmvsMessage
{
  static long CanvasW = 0, CanvasH = 0;
  static char BlankRing[32][512];
  static unsigned BlankNext = 0;
#ifdef _WIN64
  // The 64-bit text object starts with an eight-byte pointer.
  enum { PlaceX = 0x08, PenX = 0x9c };
#else
  static CmvsMessageSig::Map Roles;
  static uintptr_t Image = 0;
  static volatile LONG Ready = 0, On = 0, Names = 0, ChoiceObject = -1;
  // a text object (the one a message window writes on, or a script's own): its place on the canvas, character size and pen
  enum { PlaceX = 0x04, PlaceY = 0x08, CharSize = 0x1c, PenX = 0x98, PenY = 0x9c, NameId = 1, ChoiceId = 100, MaxChoices = 12 };
  static ThreadParam BodyStream{};
  static uintptr_t BodyObject = 0;
  static bool HaveBody = false, NameShown = false, NameSinceBody = false;
  static int Choices = 0;
#endif
  static bool Peek(uintptr_t p, void *out, size_t n)
  {
    __try
    {
      memcpy(out, (const void *)p, n);
      return true;
    }
    __except (EXCEPTION_EXECUTE_HANDLER)
    {
      return false;
    }
  }
  static void SayGone(int id) { Msg::Log("ToMe_ENGINE_TEXT engine=cmvs ev=gone id=%d", id); }
#ifndef _WIN64
  // The dialogue stream the host switched on is the one whose line is being hidden.
  static bool HideRequested() { return HaveBody && check_embed_able(BodyStream); }
  // A row as the reader shows it: the engine's codes and ruby readings left out, at most 200 bytes.
  static void Plain(const char *text, char *out, size_t room)
  {
    size_t n = 0;
    bool reading = false;
    for (size_t i = 0; text[i] && n + 3 < room;)
    {
      unsigned char c = (unsigned char)text[i];
      if (c == '\\' && text[i + 1])
      {
        i += text[i + 1] == 'w' && text[i + 2] ? 3 : 2;
        continue;
      }
      if (c == '{') { i++; continue; }
      if (c == '/' && !reading && strchr(text + i, '}')) { reading = true; i++; continue; }
      if (c == '}') { reading = false; i++; continue; }
      bool lead = (c >= 0x81 && c <= 0x9f) || (c >= 0xe0 && c <= 0xfc);
      if (lead && !text[i + 1])
        break;
      if (!reading && c >= 0x20)
      {
        out[n++] = (char)c;
        if (lead)
          out[n++] = text[i + 1];
      }
      i += lead ? 2 : 1;
    }
    out[n] = 0;
  }
  static void SayRow(const char *role, int id, uintptr_t object, const char *text, bool hidden)
  {
    long place[2] = {0, 0}, pen[2] = {0, 0}, size = 0;
    char plain[204];
    Plain(text, plain, sizeof(plain));
    if (!*plain || !Peek(object + PlaceX, place, sizeof(place)) || !Peek(object + PenX, pen, sizeof(pen)) || !Peek(object + CharSize, &size, sizeof(size)) || size <= 0 || size > 400)
      return;
    long x = place[0] + pen[0], y = place[1] + pen[1];
    if (x < -8192 || x > 8192 || y < -8192 || y > 8192)
      return;
    Msg::Log(932, "ToMe_ENGINE_TEXT engine=cmvs ev=text role=%s id=%d x=%ld y=%ld size=%ld canvas=%ldx%ld hidden=%d text=%s", role, id, x, y, size, CanvasW, CanvasH, hidden ? 1 : 0, plain);
  }
#endif
  static bool Hand(hook_context *context, const char *text)
  {
    char *blank = BlankRing[BlankNext % 32];
    if (!CmvsMessageSig::Blank(text, blank, sizeof(BlankRing[0])))
      return false;
    BlankNext++;
#ifdef _WIN64
    context->rdx = (uintptr_t)blank;
#else
    context->stack[1] = (uintptr_t)blank;
#endif
    return true;
  }
#ifndef _WIN64
  static void DropChoices()
  {
    for (int i = 0; i < Choices; i++)
      SayGone(ChoiceId + i);
    Choices = 0;
  }
  static uintptr_t Register(hook_context *context, int r)
  {
    switch (r)
    {
    case 0: return context->eax;
    case 1: return context->ecx;
    case 2: return context->edx;
    case 3: return context->ebx;
    case 5: return context->ebp;
    case 6: return context->esi;
    case 7: return context->edi;
    }
    return ~(uintptr_t)0;
  }
#endif
  // The watcher publishes an immutable version layout once. The VM thread
  // owns the rows and the names/choices that should reappear after the log.
  static CmvsLog::Layout History{};
  static uintptr_t ReleaseSite = 0, ClearSite = 0;
  static bool (*ObserveHistory)(uintptr_t, uintptr_t) = nullptr;
  static bool TriedHistory = false, WatchingHistory = false, LogOpen = false;
  static volatile LONG LogMode = 0; // 0 off, 1 observe, 2 the reader can draw
  static unsigned Rows[CmvsLog::MaxSlots]{};
  static int RowId(int slot, int line) { return 300 + slot * CmvsLog::MaxLines + line; }
  static void ShowLabels(bool visible)
  {
#ifndef _WIN64
    if (NameShown) Msg::Log("ToMe_ENGINE_TEXT engine=cmvs ev=show id=%d value=%d", NameId, visible ? 1 : 0);
    for (int i = 0; i < Choices; ++i)
      Msg::Log("ToMe_ENGINE_TEXT engine=cmvs ev=show id=%d value=%d", ChoiceId + i, visible ? 1 : 0);
#endif
  }
  static void ClearEntry(int slot)
  {
    while (Rows[slot]) SayGone(RowId(slot, --Rows[slot]));
  }
  static void ClearHistory(bool released)
  {
    if (!LogOpen) return;
    for (int i = 0; i < CmvsLog::MaxSlots; ++i) ClearEntry(i);
    if (released)
    {
      LogOpen = false;
      Msg::Log("ToMe_ENGINE_LOG engine=cmvs ev=close");
      ShowLabels(true);
    }
  }
  static bool LogText(hook_context *context, const char *text, uintptr_t object, uintptr_t index, LONG mode)
  {
    if (!mode || !object || !text || !*text || index != (uintptr_t)History.object) return false;
    CmvsLog::Area area{};
    long pen[2]{};
    if (!Peek(object + PlaceX, &area, sizeof(area)) || !Peek(object + PenX, pen, sizeof(pen))) return false;
    int slot = CmvsLog::Slot(History, area, pen[0], pen[1]);
    if (slot < 0) return false;
    if (!LogOpen)
    {
      LogOpen = true;
      ShowLabels(false);
      Msg::Log("ToMe_ENGINE_LOG engine=cmvs ev=open");
    }
    ClearEntry(slot);
    CmvsLog::Entry entry{};
    if (mode != 2 || !CmvsLog::Wrap(History, slot, pen[1], text, entry) ||
        InterlockedCompareExchange(&LogMode, 0, 0) != 2 || !Hand(context, text)) return true;
    for (int i = 0; i < entry.count; ++i)
      Msg::Log(932, "ToMe_ENGINE_TEXT engine=cmvs ev=text role=log id=%d x=%ld y=%ld size=%d canvas=%ldx%ld hidden=1 text=%s",
        RowId(slot, i), pen[0], pen[1] + i * History.pitch, History.size, CanvasW, CanvasH, entry.line[i]);
    Rows[slot] = entry.count;
    return true;
  }
#ifndef _WIN64
  // text_fun of the two text functions (the typed draw and the draw at once): ecx = text object, arg1 = CP932 string
  static void Text(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
  {
    auto text = (const char *)context->stack[1];
    if (!text)
      return;
    buffer->from(text);
    const LONG mode = InterlockedCompareExchange(&LogMode, 0, 0);
    const bool messages = InterlockedCompareExchange(&On, 0, 0) != 0;
    if (!InterlockedCompareExchange(&Ready, 0, 0) || (!messages && !mode && !LogOpen) || !*text)
      return;
    auto site = CmvsMessageSig::Find(Roles, (std::uint32_t)(context->retaddr - Image));
    if (!site || site->role == CmvsMessageSig::None)
      return;
    if (mode && site->role == CmvsMessageSig::Object && site->draw == 1 && site->index >= 0 &&
        LogText(context, text, context->ecx, Register(context, site->index), mode))
    {
      *split = Engine::OtherRole;
      return;
    }
    if (site->role == CmvsMessageSig::Body) ClearHistory(true);
    if (!messages) return;
    uintptr_t object = context->ecx;
    if (site->role == CmvsMessageSig::Body)
    {
      *split = Engine::ScenarioRole;
      ThreadParam stream{GetCurrentProcessId(), hp->address, queryrelativeret(*hp, context->retaddr), *split};
      if (check_embed_able(stream))
      {
        BodyStream = stream;
        BodyObject = object;
        HaveBody = true;
      }
      // the story went on: the labels of a choice are gone, and a line without a name row has no speaker
      DropChoices();
      if (NameShown && !NameSinceBody)
      {
        SayGone(NameId);
        NameShown = false;
      }
      NameSinceBody = false;
      return;
    }
    if (site->role == CmvsMessageSig::Name)
    {
      *split = Engine::NameRole;
      // the name plate is the game's unless the user's switch is on (the line #names): left to the engine as it is, not said
      if (!InterlockedCompareExchange(&Names, 0, 0))
      {
        if (NameShown)
          SayGone(NameId);
        NameShown = NameSinceBody = false;
        return;
      }
      bool hidden = object == BodyObject && HideRequested() && Hand(context, text);
      SayRow("name", NameId, object, text, hidden);
      NameShown = true;
      NameSinceBody = true;
      return;
    }
    *split = Engine::OtherRole;
    if (site->role != CmvsMessageSig::Object || site->index < 0)
      return;
    LONG wanted = InterlockedCompareExchange(&ChoiceObject, 0, 0);
    if (wanted < 0 || Register(context, site->index) != (uintptr_t)wanted || Choices >= MaxChoices)
      return;
    bool hidden = HideRequested() && Hand(context, text);
    SayRow("choice", ChoiceId + Choices, object, text, hidden);
    Choices++;
  }
#endif
  // The first complete line of the control file: `#cfg ... cmvsMessage=1 [cmvsChoiceText=<n>]`, UTF-16LE with an optional BOM.
  static void ReadControl()
  {
    bool on = false, names = false;
    long choice = -1;
    CmvsLog::Layout layout{};
    int tables = 0, logFlags = 0, logHide = 0;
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
          bool complete = false;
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
            char other[512];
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
                if (readable && !strncmp(other, "#table cmvs ", 12))
                  tables += CmvsLog::Table(other, layout) ? 1 : 2;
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
            int flags = 0, texts = 0;
            for (char *token = strtok(line + 5, " "); token; token = strtok(nullptr, " "))
            {
              if (!strcmp(token, "cmvsMessage=1")) flags++;
              else if (!strncmp(token, "cmvsMessage=", 12)) flags += 2;
              else if (!strncmp(token, "cmvsBacklog=", 12)) logFlags += !strcmp(token + 12, "1") ? 1 : 2;
              else if (!strncmp(token, "cmvsLogHide=", 12)) logHide += !strcmp(token + 12, "1") ? 1 : 2;
              else if (!strncmp(token, "cmvsChoiceText=", 15))
              {
                texts++;
                const char *v = token + 15;
                if (v[0] >= '0' && v[0] <= '9' && (!v[1] || (v[1] >= '0' && v[1] <= '9' && !v[2]))) choice = atol(v);
              }
            }
            on = flags == 1;
            if (texts != 1 || choice > 11) choice = -1;
          }
        }
        CloseHandle(h);
      }
    }
    bool eligible = tables == 1 && logFlags == 1 && layout.width == CanvasW && layout.height == CanvasH;
    if (eligible && !TriedHistory && ObserveHistory && ReleaseSite && ClearSite)
    {
      TriedHistory = true;
      History = layout;
      WatchingHistory = ObserveHistory(ReleaseSite, ClearSite);
    }
    eligible = eligible && WatchingHistory && !memcmp(&layout, &History, sizeof(layout));
    InterlockedExchange(&LogMode, eligible ? (logHide == 1 ? 2 : 1) : 0);
#ifndef _WIN64
    InterlockedExchange(&ChoiceObject, on ? choice : -1);
    if (InterlockedExchange(&Names, on && names ? 1 : 0) != (on && names ? 1 : 0))
      Msg::Log("ToMe_ENGINE_TEXT engine=cmvs names %s", on && names ? "on" : "off");
    if (InterlockedExchange(&On, on ? 1 : 0) != (on ? 1 : 0))
      Msg::Log("ToMe_ENGINE_TEXT engine=cmvs %s choiceText=%ld", on ? "on" : "off", on ? choice : -1L);
#endif
  }
  static DWORD WINAPI Watch(void *)
  {
    for (;;)
    {
      ReadControl();
      ControlWait::Pause(InterlockedCompareExchange(&LogMode, 0, 0) ? 90 : 1000);
    }
  }
  // cmvs.cfg beside the program: [WINDOW_RESOLVING] BASE=<w>,<h>, the size every script coordinate is written in
  static bool ReadCanvas()
  {
    wchar_t file[MAX_PATH + 16], value[64] = L"";
    DWORD n = GetModuleFileNameW(nullptr, file, MAX_PATH);
    if (!n || n >= MAX_PATH)
      return false;
    wchar_t *slash = wcsrchr(file, L'\\');
    if (!slash)
      return false;
    wcscpy_s(slash + 1, 16, L"cmvs.cfg");
    GetPrivateProfileStringW(L"WINDOW_RESOLVING", L"BASE", L"", value, 64, file);
    long w = 0, h = 0;
    if (swscanf_s(value, L"%ld,%ld", &w, &h) != 2 || w < 320 || w > 8192 || h < 240 || h > 8192)
      return false;
    CanvasW = w;
    CanvasH = h;
    return true;
  }
#ifndef _WIN64
  // typed / immediate: the two text functions the engine's hooks sit on
  static void Arm(uintptr_t typed, uintptr_t immediate)
  {
    if (!typed || !immediate || InterlockedCompareExchange(&Ready, 0, 0))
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
    bool ok = hi && CmvsMessageSig::Build((const unsigned char *)Image, nt->OptionalHeader.SizeOfImage, (std::uint32_t)Image, lo, hi, (std::uint32_t)(typed - Image), (std::uint32_t)(immediate - Image), &Roles);
    int body = 0, name = 0, object = 0;
    for (int i = 0; i < Roles.sites && i < CmvsMessageSig::MaxSites; i++)
    {
      body += Roles.site[i].role == CmvsMessageSig::Body;
      name += Roles.site[i].role == CmvsMessageSig::Name;
      object += Roles.site[i].role == CmvsMessageSig::Object && Roles.site[i].index >= 0;
    }
    bool canvas = ok && ReadCanvas();
    Msg::Log("ToMe_ENGINE_TEXT engine=cmvs commands %s table=%x count=%u body=%d name=%d object=%d canvas=%ldx%ld", ok ? "found" : "not found", Roles.table, Roles.count, body, name, object, CanvasW, CanvasH);
    if (!ok || !canvas)
      return;
    const CmvsMessageSig::View view{(const unsigned char *)Image, nt->OptionalHeader.SizeOfImage, (std::uint32_t)Image, lo, hi};
    const auto release = CmvsLog::Command(view, Roles, 0x101), clear = CmvsLog::Command(view, Roles, 0x104);
    if (release && clear)
    {
      ReleaseSite = Image + release;
      ClearSite = Image + clear;
    }
    InterlockedExchange(&Ready, 1);
    if (HANDLE watch = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr))
      CloseHandle(watch);
  }
#endif
}

// SPDX-License-Identifier: GPL-3.0-or-later
// The text layers of an Artemis game, shared by the 32-bit and the 64-bit engine file (Artemis.cpp, Artemis64.cpp): the layout call
// reports and blanks the layers this game's diff names, the tags say where a layer stands (ArtemisTags.h), and the dialogue layer
// is hidden as a layer (ArtemisBody.h). Included once per engine file, after the hook API.
#pragma once
#include "ControlWait.h"
#include "ArtemisTags.h"
#include "ArtemisBody.h"
#include "ArtemisLines.h"

namespace
{
  /* MeguLit 2026-12-08 (owner: 「对话框里不要出现任何游戏原文」): the speaker's name plate and the choice buttons are text layers of
     their own; the dialogue stream's write-back never reaches them. The layout hooks below (Artemis2, EmbedArtemis) know
     which layer a text is laid out in from the engine's own tags (ArtemisTags.h Places). For a layer this game's diff gives
     a role (draw.layerRoles -> control file "#layer <ids>=<role>") the engine is handed blanks, and the layer's text, place
     and size are said as ToMe_ENGINE_TEXT engine=artemis so the reader draws it there (core/engine-text-rows.cjs). The kernel writes
     name and choice lines only while the reader is hiding the game's text (core/hook-native.cjs engineDrawProfile), so the
     lines themselves are the switch: a name is blank from the first line after a load, before any dialogue stream was
     switched on, and a choice the player reaches by skipping is blank too. The host still receives the original text of
     every stream. No role lines, a build whose tag table is compiled another way, or a layer whose place cannot be known:
     nothing here changes what the engine draws. */
  ArtemisTags::Places Places;
  ArtemisTags::Roles LayerRoles;
  ArtemisTags::Current Current; // the engine's own word for the layer the next text goes to
  SRWLOCK LayerRolesLock = SRWLOCK_INIT;
  volatile LONG PlacesOn = 0;
  char BlankRing[64][256];
  unsigned BlankNext = 0;
#ifdef _WIN64
  uintptr_t *LayoutArg(hook_context *context) { return &context->rdx; }
  uintptr_t Self(hook_context *context) { return context->rcx; }
#else
  uintptr_t *LayoutArg(hook_context *context) { return &context->stack[1]; }
  uintptr_t Self(hook_context *context) { return context->ecx; }
#endif
  uintptr_t TagOf(hook_context *context) { return *LayoutArg(context); } // a handler takes its tag where the layout call takes its text
  void SayLine(const char *line) { Msg::Log("%s", line); }
  /* A game nobody calibrated (ArtemisBody::Asked, once it was): the layer a text goes to has a name also when the scripts never gave
     it one, every layer is a stream of its own, and a text laid out at size 0 (a name put there for the game's backlog only) is no
     text on the screen. */
  bool Whole = false, Mute = false;
  char Body[24] = ""; // the layer of the last piece as ArtemisBody knows it
  uintptr_t BodyObject = 0;
  void Resolve()
  {
    if (!Whole)
      Whole = ArtemisBody::Asked;
    if (Whole)
      Places.Ask(Current);
  }
  uintptr_t LayerKey(const char *id) // FNV-1a
  {
    unsigned key = 2166136261u;
    for (; *id; id++)
      key = (key ^ (unsigned char)*id) * 16777619u;
    return key;
  }
  bool LayerShown(const char *id) // neither the layer nor one it stands in was switched off or faded out by the scripts
  {
    char path[24];
    strcpy_s(path, id);
    for (;;)
    {
      auto layer = Places.Find(path);
      if (layer && layer->off || path[0] && !strcmp(ArtemisBody::AlphaOf(path), "0"))
        return false;
      char *dot = strrchr(path, '.');
      if (!dot)
        return true;
      *dot = 0;
    }
  }
  void LayoutText(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split, bool byLayer)
  {
    auto text = (const char *)*LayoutArg(context);
    if (!text)
      return;
    if (byLayer)
      *split = Self(context);
    if (PlacesOn)
    {
      Resolve();
      if (Whole && Mute)
        return; // nothing is seen of it: the engine keeps it, the reader is not given it
      if (Whole && !byLayer && Places.message[0])
        *split = LayerKey(Places.message);
      if (*text && ArtemisLines::Hint(Self(context), Places.message, text))
        return; // what a button says while the line stands: the game's own
    }
    buffer->from(text);
    if (!PlacesOn || !*text)
      return;
    ArtemisBody::Name(Body, Places.message, Self(context));
    BodyObject = Self(context);
    AcquireSRWLockShared(&LayerRolesLock);
    char role = Places.Role(LayerRoles);
    ReleaseSRWLockShared(&LayerRolesLock);
    if (!role || role == 'p')
      ArtemisLines::Piece(BodyObject, Places.message, Body, text);
    if (!ArtemisLines::Keeps(BodyObject))
      ArtemisBody::Laid(Body);
    char said[512];
    bool ansi;
    if (!role || !ArtemisTags::Wire(text, said, sizeof(said), ansi) || (role == 'b' && !Places.CanAppend(said)))
      return;
    if (role == 'p')
    {
      Places.Piece(role, said, false, SayLine); // a probed layer: said, never blanked
      return;
    }
    char *blank = BlankRing[BlankNext % 64];
    bool hidden = ansi ? ArtemisTags::Places::BlankAnsi(text, blank, sizeof(BlankRing[0])) : ArtemisTags::Places::Blank(text, blank, sizeof(BlankRing[0]));
    if (hidden)
    {
      BlankNext++;
      *LayoutArg(context) = (uintptr_t)blank;
    }
    Places.Piece(role, said, hidden, SayLine);
  }
  // the method of the layer behind the layout call: ArtemisLines::Word
  void WordText(uintptr_t layer, const char *text, const char *reading)
  {
    if (!PlacesOn || !text || !reading || !*reading)
      return;
    Resolve();
    if (Whole && Mute)
      return;
    AcquireSRWLockShared(&LayerRolesLock);
    char role = Places.Role(LayerRoles);
    ReleaseSRWLockShared(&LayerRolesLock);
    if (role && role != 'p')
      return;
    ArtemisBody::Name(Body, Places.message, layer);
    BodyObject = layer;
    ArtemisLines::Word(layer, Places.message, Body, text, reading);
  }
}

namespace
{
  /* MeguLit 2026-12-06 (ピオフィオーレの晩鐘 -Ricordo-, IET): the text hooks above say what is printed, not whether the text
     window is on screen. The engine's own handlers of [lyprop], [lydel] and [chgmsg] and its boot routine are observed
     (ArtemisTags.h) and reported as layer facts; nothing is written and no text comes from these hooks. An engine build
     whose tag table is compiled another way is left without them. */
  ArtemisTags::Filter TagFilter;
  uintptr_t TagHandler(const char *name)
  {
    char text[16] = {};
    size_t size = strlen(name) + 2; // NUL name NUL: the whole literal
    memcpy(text + 1, name, size - 2);
    uintptr_t literal = MemDbg::findBytes(text, size, processStartAddress, processStopAddress);
    if (!literal)
      return 0;
    ++literal;
#ifdef _WIN64
    const BYTE lea[] = {0x48, 0x8D, 0x15};
    for (auto at : Util::SearchMemory(lea, sizeof(lea), PAGE_EXECUTE_READ, processStartAddress, processStopAddress))
      if (at + 0x40 < processStopAddress && at + 7 + *(int *)(at + 3) == literal)
        if (uintptr_t handler = ArtemisTags::Handler64((const BYTE *)at, processStopAddress - at, processStartAddress, processStopAddress))
          return handler;
#else
    BYTE push[5] = {0x68};
    memcpy(push + 1, &literal, 4);
    for (uintptr_t at = processStartAddress; (at = MemDbg::findBytes(push, sizeof(push), at, processStopAddress)); at++)
      if (uintptr_t handler = ArtemisTags::Handler((const BYTE *)at, processStopAddress - at, processStartAddress, processStopAddress))
        return handler;
#endif
    return 0;
  }
  void TagSeen(const char *tag, hook_context *context)
  {
    if (ArtemisBody::Own) // our own [lyprop alpha=], not one of the game's
      return;
    char line[80];
    if (ArtemisTags::Layer(TagFilter, tag, TagOf(context), line, sizeof(line)))
      Msg::Log("%s", line);
    if (!PlacesOn)
      return;
    if (!strcmp(tag, "chgmsg"))
    {
      char id[24];
      if (!ArtemisBody::Asked && !Whole)
        ; // a game with a profile of its own names its layers
      else if (ArtemisTags::Attr(TagOf(context), "id", id, sizeof(id)) && ArtemisTags::Id(id))
        Current.Change(Self(context), id);
      else
        Current.Settle();
      Mute = false;
    }
    if (!strcmp(tag, "lyprop"))
      ArtemisBody::Prop(Self(context), TagOf(context));
    else if (!strcmp(tag, "lydel"))
      ArtemisBody::Gone(TagOf(context));
    if (!strcmp(tag, "lyprop"))
      Places.Move(TagOf(context), SayLine);
    else if (!strcmp(tag, "lydel"))
      Places.Delete(TagOf(context), SayLine);
    else if (!strcmp(tag, "chgmsg"))
      Places.Change(TagOf(context));
  }
  // "#layer <ids>=<role>" lines of this process's control file (core/engine-draw.cjs), UTF-16LE; read once a second.
  void ReadLayerRoles()
  {
    ArtemisTags::Roles roles{};
    bool body = false;
    int lines = 0;
    wchar_t tmp[MAX_PATH], file[MAX_PATH + 64];
    DWORD n = GetTempPathW(MAX_PATH, tmp);
    if (n && n < MAX_PATH)
    {
      swprintf_s(file, L"%sMeguLit\\draw\\%lu.txt", tmp, GetCurrentProcessId());
      HANDLE h = CreateFileW(file, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, 0, nullptr);
      if (h != INVALID_HANDLE_VALUE)
      {
        static unsigned char bytes[16384];
        DWORD got = 0;
        if (ReadFile(h, bytes, sizeof(bytes), &got, nullptr))
        {
          char line[64];
          size_t used = 0;
          bool plain = true;
          for (DWORD p = (got >= 2 && bytes[0] == 0xff && bytes[1] == 0xfe) ? 2 : 0; p + 1 < got; p += 2)
          {
            unsigned c = bytes[p] | bytes[p + 1] << 8;
            if (c == '\n' || c == '\r')
            {
              line[used] = 0;
              if (plain && used)
              {
                roles.Line(line);
                ArtemisLines::Remembered(line);
                body = body || !strcmp(line, "#layerhide");
                lines = !strcmp(line, "#layerlines hide") ? 2 : !strcmp(line, "#layerlines") ? 1 : lines;
              }
              used = 0;
              plain = true;
            }
            else if (c > 0x7e || used + 1 >= sizeof(line))
              plain = false; // a role line is short ASCII; the replacement table's lines are neither
            else
              line[used++] = (char)c;
          }
        }
        CloseHandle(h);
      }
    }
    ArtemisBody::Asked = MeguLitAskPairs = body;
    ArtemisLines::Asked = body ? lines : 0;
    ArtemisBody::LinesHide = body && lines == 2;
    AcquireSRWLockExclusive(&LayerRolesLock);
    bool changed = memcmp(&roles, &LayerRoles, sizeof(roles)) != 0;
    LayerRoles = roles;
    ReleaseSRWLockExclusive(&LayerRolesLock);
    if (changed)
      Msg::Log("ToMe_ENGINE_TEXT engine=artemis roles %u", roles.count);
  }
  DWORD WINAPI WatchLayerRoles(void *)
  {
    ControlWait::Poll file;
    for (;;)
    {
      ReadLayerRoles();
      for (int i = 0; i < 66; i++)
      {
        ArtemisBody::Look(i % 7 == 0); // the player's switch, MeguLit gone: the body layer follows within a tenth of a second
        Sleep(15);
        if (ArtemisLines::Asked && file.due(200))
          ReadLayerRoles(); // the sentence on screen comes back with the switch, not with the next second
      }
    }
  }
  bool TagHook(uintptr_t address, decltype(HookParam::text_fun) seen, LPCSTR name)
  {
    if (!address)
      return false;
    HookParam hp;
    hp.address = address;
    hp.type = USING_STRING | NO_CONTEXT;
    hp.text_fun = seen;
    return NewHook(hp, name);
  }
  // The boot routine: the callee of the [reset] handler that reads ini.Boot. A reset from the engine's own key reaches it without the tag.
  uintptr_t BootRoutine(uintptr_t reset)
  {
#ifdef _WIN64
    return reset; // the 64-bit builds do not name ini.Boot in one place: only the tag is known, the engine's own key is not
#else
    const char key[] = "\0ini.Boot";
    uintptr_t literal = MemDbg::findBytes(key, sizeof(key), processStartAddress, processStopAddress);
    if (!reset || !literal)
      return 0;
    BYTE push[5] = {0x68};
    memcpy(push + 1, &++literal, 4);
    for (uintptr_t at = reset; at < reset + 0x60; at++)
    {
      if (*(BYTE *)at != 0xE8)
        continue;
      uintptr_t callee = at + 5 + *(LONG *)(at + 1);
      if (callee >= processStartAddress && callee + 0x100 <= processStopAddress && MemDbg::findBytes(push, sizeof(push), callee, callee + 0x100))
        return callee;
    }
    return 0;
#endif
  }
  bool InsertArtemisTagHooks()
  {
    uintptr_t lyprop = TagHandler("lyprop"), lydel = TagHandler("lydel"), chgmsg = TagHandler("chgmsg"), boot = BootRoutine(TagHandler("reset"));
    if (!lyprop || !lydel || !chgmsg || !boot)
      return false;
    bool ok = TagHook(lyprop, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                      { TagSeen("lyprop", context); }, "ArtemisTagLyprop");
    ok &= TagHook(lydel, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                  { TagSeen("lydel", context); }, "ArtemisTagLydel");
    ok &= TagHook(chgmsg, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                  { TagSeen("chgmsg", context); }, "ArtemisTagChgmsg");
    ok &= TagHook(boot, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                  {
                    char line[80];
                    TagFilter.Boot(line, sizeof(line));
                    Msg::Log("%s", line);
                    ArtemisLines::Forget();
                    ArtemisBody::Forget();
                    Mute = false;
                    if (PlacesOn)
                      Places.Boot(SayLine);
                  }, "ArtemisBoot");
    Msg::Log("ToMe_ARTEMIS_LAYER hooks %s", ok ? "installed" : "incomplete");
    /* the places of the other text layers need four more tags; without all of them no place is known and nothing is blanked */
    uintptr_t endmsg = TagHandler("/chgmsg"), font = TagHandler("font"), fontinit = TagHandler("fontinit"), tween = TagHandler("lytween");
    bool places = ok && endmsg && font && fontinit && tween;
    if (places)
    {
      places = TagHook(endmsg, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                       { if (PlacesOn) { Current.Return(); Places.Return(); Mute = false; } }, "ArtemisTagEndChgmsg");
      places &= TagHook(font, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                        {
                          if (!PlacesOn)
                            return;
                          Resolve();
                          char size[8];
                          if (ArtemisTags::Attr(TagOf(context), "size", size, sizeof(size)))
                            Mute = !strcmp(size, "0");
                          Places.Font(TagOf(context));
                          static int named = 0; char colour[24];
                          if (named < 8 && ArtemisTags::Attr(TagOf(context), "color", colour, sizeof(colour)) && ++named) Msg::Log("ToMe_ENGINE_TEXT engine=artemis font color=%s", colour);
                        }, "ArtemisTagFont");
      if (uintptr_t endfont = TagHandler("/font"))
        TagHook(endfont, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                { Mute = false; if (PlacesOn) Places.EndFont(); }, "ArtemisTagEndFont");
      places &= TagHook(fontinit, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                        { if (PlacesOn) Places.FontInit(); }, "ArtemisTagFontinit");
      places &= TagHook(tween, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                        { if (PlacesOn) { ArtemisBody::Tween(TagOf(context)); Places.Tween(TagOf(context), SayLine); } }, "ArtemisTagLytween");
    }
    Msg::Log("ToMe_ENGINE_TEXT engine=artemis hooks %s endmsg=%x font=%x fontinit=%x lytween=%x", places ? "installed" : "incomplete", (unsigned)endmsg, (unsigned)font, (unsigned)fontinit, (unsigned)tween);
    if (places)
    {
      if (uintptr_t page = TagHandler("rp")) // only a probed text needs it: without it that text grows until its layer is chosen again
        TagHook(page, [](hook_context *, HookParam *, TextBuffer *, uintptr_t *)
                { if (PlacesOn) { Resolve(); ArtemisBody::Page(Places.message); Places.Page(); } }, "ArtemisTagRp");
      if (uintptr_t ruby = TagHandler("ruby")) // without it a word keeps no reading of the game's
        TagHook(ruby, [](hook_context *context, HookParam *, TextBuffer *, uintptr_t *)
                { char text[64]; if (PlacesOn && ArtemisTags::Attr(TagOf(context), "text", text, sizeof(text))) ArtemisLines::Ruby(text); }, "ArtemisTagRuby");
      ArtemisLines::Shown = LayerShown;
      ArtemisLines::ColourOf = [](const char *id) { return Places.ColourOf(id); };
      ArtemisBody::MatrixOf = ArtemisLines::MatrixIn;
      ArtemisBody::LinesDue = ArtemisLines::Due;
      ArtemisBody::Lines = ArtemisLines::Frame;
      const char alpha[] = "\0alpha";
      uintptr_t name = MemDbg::findBytes(alpha, sizeof(alpha), processStartAddress, processStopAddress);
      ArtemisBody::Init(lyprop, processStopAddress - lyprop, name ? name + 1 : 0);
      MeguLitKeepText = [](const ThreadParam &tp, const char *answer, size_t size)
      { return ArtemisLines::Keeps(BodyObject) || ArtemisBody::Take(Body, tp, answer, size); };
      if (name)
        ArtemisBody::Find((const unsigned char *)processStartAddress, processStopAddress - processStartAddress, name + 1);
      Msg::Log("ToMe_ENGINE_TEXT engine=artemis layerhide %s slots=%u", ArtemisBody::Lyprop ? "ready" : "off", ArtemisBody::SlotCount);
      InterlockedExchange(&PlacesOn, 1);
      if (HANDLE watch = CreateThread(nullptr, 0, WatchLayerRoles, nullptr, 0, nullptr))
        CloseHandle(watch);
    }
    return ok;
  }
}
void MeguLitArtemisBeforeDetach() // main.cc
{
  ArtemisBody::BeforeDetach();
}

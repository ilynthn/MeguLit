// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody: the text stream of an engine observer that reads the message window itself (BodyPage.h). The hook on Speak is a text
// hook like any other, so the line goes the normal way; its name is the profile's bodyStream (core/profiles/engines/wolf.cjs, ...).
#pragma once
#include <windows.h>
#include <string>
#include "MeguLitGdiHideFlags.h"
namespace BodyStream {
static const char *const Name = "MeguLitBody"; // also of a hook on the engine's own text draw that reads the line itself (MalieBody.h, NexasBody.h)
static const char *volatile Said = nullptr;
static __declspec(noinline) void __cdecl Speak(const char *text) { Said = text; }
static void Read(hook_context *s, HookParam *, TextBuffer *buffer, uintptr_t *) {
#ifdef _WIN64
  const char *text = (const char *)s->rcx;
#else
  const char *text = (const char *)s->stack[1];
#endif
  if (text) buffer->from(std::string(text));
}
// a new bridge has none of the old one's text hooks: called again for each
static bool Open() {
  HookParam hp; hp.address = (uintptr_t)&Speak; hp.type = USING_STRING | CODEC_UTF8 | NO_CONTEXT; hp.text_fun = Read;
  return NewHook(hp, Name);
}
// the game leaves this stream's lines undrawn, so nothing is written back for them (native/HookBridge.cs SourceHideHit), and no GDI call
// that draws one of their characters is left out, now or later: it is the backlog's or a menu's, and a game that keeps its glyphs (QLIE)
// would miss that character from then on
static void Undrawn(const char *engine, uintptr_t hook = (uintptr_t)&Speak) { MeguLitGdiHide::EngineHides = true; Msg::Log("MeguLit_SRCHIDE hit engine=%s stream=%llx:0:0 n=1", engine, (unsigned long long)hook); }
}

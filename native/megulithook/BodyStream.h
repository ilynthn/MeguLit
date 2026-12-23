// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody: the text stream of an engine observer that reads the message window itself (BodyPage.h). The hook on Speak is a text
// hook like any other, so the line goes the normal way; its name is the profile's bodyStream (core/profiles/engines/wolf.cjs, ...).
#pragma once
#include <windows.h>
#include <string>
namespace BodyStream {
static const char *volatile Said = nullptr;
static __declspec(noinline) void __cdecl Speak(const char *text) { Said = text; }
static void Read(hook_context *s, HookParam *, TextBuffer *buffer, uintptr_t *) {
  if (const char *text = (const char *)s->stack[1]) buffer->from(std::string(text));
}
// a new bridge has none of the old one's text hooks: called again for each
static bool Open() {
  HookParam hp; hp.address = (uintptr_t)&Speak; hp.type = USING_STRING | CODEC_UTF8 | NO_CONTEXT; hp.text_fun = Read;
  return NewHook(hp, "MeguLitBody");
}
// the game leaves this stream's lines undrawn, so nothing is written back for them (native/HookBridge.cs SourceHideHit)
static void Undrawn(const char *engine) { Msg::Log("MeguLit_SRCHIDE hit engine=%s stream=%x:0:0 n=1", engine, (unsigned)(uintptr_t)&Speak); }
}

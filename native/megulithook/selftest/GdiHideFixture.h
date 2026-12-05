// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <windows.h>
#include <atomic>
#include <string>
#include <algorithm>
#include <cstdio>
#include <cstdint>
struct ThreadParam
{
  bool operator==(ThreadParam o) const { return processId == o.processId && addr == o.addr && ctx == o.ctx && ctx2 == o.ctx2; }
  DWORD processId;
  uint64_t addr, ctx, ctx2;
};
enum : uint64_t { CODEC_UTF16 = 1, CODEC_UTF32 = 2, CODEC_UTF8 = 4, EMBED_ABLE = 8 };
enum : uintptr_t { F_TextOutA = 1, F_TextOutW = 2, F_ExtTextOutA = 4, F_ExtTextOutW = 8, F_DrawTextA = 16, F_DrawTextW = 32, F_DrawTextExA = 64, F_DrawTextExW = 128 };
struct HookParam { uint64_t type; UINT codepage; };
struct TextBuffer { BYTE data[4096]; size_t size; };
struct CommonSharedMem { UINT codepage; };
CommonSharedMem shared{932}, *commonsharedmem = &shared;
static bool selected = true;
static int logs = 0, attached = 0;
bool check_embed_able(const ThreadParam &) { return selected; }
namespace Msg { void Log(const char *f, ...) { logs++; } }
void attachFunction(uintptr_t flags) { attached++; }
#include "../MeguLitGdiHide.h"

static void FeedChars(const ThreadParam &tp, const wchar_t *s)
{
  HookParam hp{CODEC_UTF16, 0};
  for (; *s; s++)
  {
    TextBuffer b{};
    *(wchar_t *)b.data = *s;
    b.size = 2;
    MeguLitGdiHide::Feed(tp, hp, b);
  }
}

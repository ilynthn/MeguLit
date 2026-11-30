// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <cstdint>
#include <string_view>

namespace HigurashiTmp
{
  // HookBridge enables the dialogue component independently of its caller or current text.
  constexpr uintptr_t Body = 0x748, Other = 0x749;
  inline uintptr_t Split(uintptr_t area, uintptr_t self) { return area ? (self == area ? Body : Other) : 0; }

  // LunaHost uses an empty answer for pass-through. Only this component interprets the blank command.
  inline std::wstring_view DisplayReply(uintptr_t split, std::wstring_view reply)
  {
    return split == Body && reply == L"\u2063" ? reply.substr(0, 0) : reply;
  }
}

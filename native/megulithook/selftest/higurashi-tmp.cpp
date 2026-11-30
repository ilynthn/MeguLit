// SPDX-License-Identifier: GPL-3.0-or-later
#include "../HigurashiTmp.h"
#include <string>
#include <cassert>

int main()
{
  constexpr uintptr_t area = 42, menu = 43;
  std::wstring tmp;
  for (auto frame : {L"…", L"…何だって", L"<alpha=#80>…何だってこんな健全な時間に起きちゃったんだ。▼"}) {
    tmp = frame;
    tmp = HigurashiTmp::DisplayReply(HigurashiTmp::Split(area, area), L"\u2063");
    assert(tmp.empty());
  }
  assert(HigurashiTmp::DisplayReply(HigurashiTmp::Split(area, menu), L"設定") == L"設定");
  assert(HigurashiTmp::DisplayReply(HigurashiTmp::Split(0, menu), L"\u2063") == L"\u2063");
}

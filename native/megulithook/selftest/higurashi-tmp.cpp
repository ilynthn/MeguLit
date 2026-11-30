// SPDX-License-Identifier: GPL-3.0-or-later
#include "../HigurashiTmp.h"
#include <cassert>
#include <string>

struct TextArea {
  bool rendererEnabled;
  std::wstring text;
  int lineCount, caretX;
};
struct Renderer {
  using Target = TextArea *;
  Target current = nullptr;
  Target get() const { return current; }
  void bind(Target r) { current = r; }
  bool read(bool &enabled) { enabled = current->rendererEnabled; return true; }
  void write(bool enabled) { current->rendererEnabled = enabled; }
};

int main()
{
  MeguLit07th::Projection<Renderer> body;
  TextArea adv{true, L"…何だって", 1, 110}, nvl{false, L"朝だった。", 2, 232}, menu{true, L"設定", 1, 0};
  assert(!body.apply(true)); // B before the first OutputLine
  body.bind(&adv);
  assert(!adv.rendererEnabled && adv.text == L"…何だって" && adv.lineCount == 1 && adv.caretX == 110);
  adv.text += L"こんな健全な時間に▼";
  body.bind(&adv);
  assert(!adv.rendererEnabled && adv.text.back() == L'▼');
  body.apply(true);
  body.bind(&nvl);
  assert(adv.rendererEnabled && !nvl.rendererEnabled);
  body.apply(false);
  assert(!nvl.rendererEnabled && nvl.text == L"朝だった。" && nvl.lineCount == 2 && nvl.caretX == 232);
  body.bind(&adv);
  body.apply(true);
  body.apply(false);
  assert(adv.rendererEnabled && menu.rendererEnabled);
}

// SPDX-License-Identifier: GPL-3.0-or-later
#include "../HigurashiTmp.h"
#include <cassert>
#include <string>
#include <utility>
#include <vector>

struct Line {
  int right, lastCharacterIndex;
};

struct TextArea {
  bool rendererEnabled;
  std::wstring text;
  std::vector<Line> lines;
  std::vector<int> baselines;
  int localX, localY;

  // The game's GetCarretPosition reads the last line and its final character.
  // Integral fixture coordinates keep the game's pixel rounding exact.
  std::pair<int, int> getCarretPosition() const {
    if (text.empty()) return {0, 0};
    const auto &last = lines.back();
    return {localX + 20 + last.right, localY + baselines.at(last.lastCharacterIndex) + 12};
  }
  auto readback() const {
    return std::make_pair(getCarretPosition(), lines.size());
  }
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
  TextArea adv{true, L"朝だ", {{70, 1}}, {5, 5}, 20, 10};
  TextArea nvl{false, L"朝だ\n起きよう", {{70, 1}, {94, 6}}, {5, 5, 5, -25, -25, -25, -25}, 8, 12};
  TextArea menu{true, L"設定", {{36, 1}}, {0, 0}, 0, 0};
  const auto first = adv.readback(), page = nvl.readback();
  assert(first.first == std::make_pair(110, 27) && first.second == 1);
  assert(page.first == std::make_pair(122, -1) && page.second == 2);

  assert(!body.apply(true)); // B before the first OutputLine
  body.bind(&adv);
  assert(!adv.rendererEnabled && adv.text == L"朝だ" && adv.readback() == first);

  // The typewriter wraps while hidden. Compare the same frame with A and B.
  adv.text += L"\n起きよう▼";
  adv.lines.push_back({118, 7});
  adv.baselines.insert(adv.baselines.end(), 6, -25);
  body.bind(&adv);
  const auto wrapped = adv.readback();
  assert(!adv.rendererEnabled && wrapped.first == std::make_pair(158, -3) && wrapped.second == 2);
  body.apply(false);
  assert(adv.rendererEnabled && adv.text.back() == L'▼' && adv.readback() == wrapped);
  body.apply(true);
  body.bind(&nvl);
  assert(adv.rendererEnabled && !nvl.rendererEnabled && nvl.readback() == page);
  body.apply(false);
  assert(!nvl.rendererEnabled && nvl.readback() == page && menu.rendererEnabled);
}

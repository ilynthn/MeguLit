// SPDX-License-Identifier: GPL-3.0-or-later
#include <cassert>
#include <string>
#include <vector>
#include <windows.h>

namespace Msg {
static int ready;
static void Log(const char *, const char *) { ++ready; }
}
#include "../HigurashiTmp.h"
#include "../UnityLineDisplay.h"
#include "../NaninovelPrinterAlpha.h"

struct Printer {
  std::wstring text;
  float alpha;
  int characterCount; // TMP.textInfo counts characters after interpreting rich text.
  int writes = 0;
  int lastCharIndex() const { return characterCount - 1; }
};
struct Canvas {
  Printer *printer = nullptr;
  void *get() { return printer; }
  void bind(void *next) { printer = static_cast<Printer *>(next); }
  bool read(float &alpha) { if (!printer) return false; alpha = printer->alpha; return true; }
  void write(float alpha) { printer->alpha = alpha; ++printer->writes; }
};
struct TextArea {
  bool rendererEnabled;
  std::wstring text;
  int lastLineEnd;
  int caretPosition() const { return text.empty() ? 0 : lastLineEnd; }
};
struct Mesh {
  using Target = TextArea *;
  Target area = nullptr;
  Target get() const { return area; }
  void bind(Target next) { area = next; }
  bool read(bool &enabled) { enabled = area->rendererEnabled; return true; }
  void write(bool enabled) { area->rendererEnabled = enabled; }
};
int main() {
  TextArea area{true,L"…何だって",110};
  MeguLit07th::Projection<Mesh> higurashi;
  higurashi.bind(&area);
  const int caret=area.caretPosition();
  higurashi.apply(true);
  assert(!area.rendererEnabled && area.caretPosition()==caret && area.text==L"…何だって");
  higurashi.apply(false);
  assert(area.rendererEnabled && area.caretPosition()==caret);
  UnityLineDisplay::Receiver receiver;
  NaninovelPrinterAlpha::Projection<Canvas> projection;
  Printer line{L"<color=red>【エマを疑え】！</color>", .625f, 8}, next{L"下一句", .375f, 3};
  projection.bind(&line);
  const int index = line.lastCharIndex();
  std::vector<bool> commands;
  auto tick = [&] {
    receiver.tick("naninovel", [&](bool hidden) {
      commands.push_back(hidden);
      projection.apply(hidden);
    });
    projection.refresh();
  };
  tick();
  assert(Msg::ready == 1);
  wchar_t name[96];
  swprintf_s(name,L"\\\\.\\pipe\\MeguLitLineDisplay-%lu",GetCurrentProcessId());
  HANDLE client = CreateFileW(name, GENERIC_READ|GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
  assert(client != INVALID_HANDLE_VALUE);
  DWORD bytes;
  assert(WriteFile(client, "B", 1, &bytes, nullptr));
  tick();
  assert(line.alpha == 0 && line.text == L"<color=red>【エマを疑え】！</color>" && line.lastCharIndex() == index);
  assert(WriteFile(client, "A", 1, &bytes, nullptr));
  tick();
  assert(line.alpha == .625f && line.writes == 2 && line.lastCharIndex() == index);
  assert(WriteFile(client, "BAB", 3, &bytes, nullptr));
  tick();
  assert((commands == std::vector<bool>{true,false,true,false,true}));
  line.alpha=.5f; // A game-side fade on the next frame is still hidden in B.
  tick();
  assert(line.alpha==0 && line.lastCharIndex()==index);
  projection.bind(&next);
  assert(line.alpha == .625f && next.alpha == 0 && next.lastCharIndex() == 2);
  assert(WriteFile(client, "R", 1, &bytes, nullptr));
  tick();
  char ack;
  assert(PeekNamedPipe(client,nullptr,0,nullptr,&bytes,nullptr) && bytes==1);
  assert(ReadFile(client,&ack,1,&bytes,nullptr) && ack=='R');
  assert(next.alpha == .375f && next.text == L"下一句");
  assert(WriteFile(client, "B", 1, &bytes, nullptr));
  tick();
  CloseHandle(client);
  tick();
  assert(next.alpha == .375f);
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Compile the Unity adapter's installed TMP setter with the two managed callers
// from the disc. The resulting text is delivered to HookBridge by the replay.
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <fcntl.h>
#include <io.h>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>
using HMODULE = void *;
struct MonoClass {};
struct MonoMethod { MonoClass *owner; };
struct MonoJitInfo { MonoMethod *method; };
struct MonoDomain {};
static MonoClass ruby, novel;
static MonoMethod rubyMethod{&ruby}, bodyMethod{&novel};
static MonoJitInfo rubyCode{&rubyMethod}, bodyCode{&bodyMethod};
static MonoDomain domain;
static auto mono_domain_get = +[]() { return &domain; };
static auto mono_jit_info_table_find = +[](MonoDomain *, char *address) {
  return reinterpret_cast<MonoJitInfo *>(address);
};
static auto mono_jit_info_get_method = +[](MonoJitInfo *ji) { return ji->method; };
static auto mono_method_get_class = +[](MonoMethod *method) { return method->owner; };
struct Runtime {
  MonoClass *get_class_pointer(const char *assembly, const char *ns, const char *name, bool strict) {
    return strict && !strcmp(assembly, "Utage") && !strcmp(ns, "Utage") &&
      !strcmp(name, "TextMeshProRuby") ? &ruby : nullptr;
  }
};
static Runtime runtime;
static Runtime *g_monoil2cpp = &runtime;
struct HookParam { int offset = 2; };
struct hook_context {
  uintptr_t retaddr, value;
  uintptr_t rbx{}, rbp{}, rsi{}, rdi{}, r12{}, r13{}, r14{}, r15{};
  uintptr_t argof(int, const HookParam *) { return value; }
  uintptr_t argof_thiscall() { return 0; }
};
struct TextBuffer {
  std::wstring value;
  void from(std::wstring_view v) { value = v; }
  void clear() { value.clear(); }
};
static std::optional<std::wstring_view> commonsolvemonostring(uintptr_t value) {
  return reinterpret_cast<const wchar_t *>(value);
}
namespace Il2cppDraw {
  struct Regs { uintptr_t words[8]; };
  template<class... Args> void Observe(Args...) {}
  template<class F> bool Get(HMODULE, const char *name, F &fn) {
    if (!strcmp(name,"mono_jit_info_table_find")) fn = reinterpret_cast<F>(mono_jit_info_table_find);
    else if (!strcmp(name,"mono_jit_info_get_method")) fn = reinterpret_cast<F>(mono_jit_info_get_method);
    else if (!strcmp(name,"mono_method_get_class")) fn = reinterpret_cast<F>(mono_method_get_class);
    else return false;
    return true;
  }
}
namespace Il2cppUiHide {
  static volatile long NameOn = 0, LinesOn = 0, ChoiceBoxes = 0;
  void Saw(void *, bool = true) {}
  void ChoiceSet(void *, const wchar_t *, size_t) { std::abort(); } // Choice capture is off for this dialogue replay.
}
namespace UtageRead { void Observe(void *, const wchar_t *, size_t) {} }
#include "utage-setter.inc"

int main() {
  bool il2cpp = false;
  HMODULE module = &runtime;
#include "utage-bind.inc"
  auto capture = [](MonoJitInfo *caller, const wchar_t *s) {
    hook_context ctx{reinterpret_cast<uintptr_t>(caller), reinterpret_cast<uintptr_t>(s)};
    HookParam hp;
    TextBuffer output;
    uintptr_t split = 0;
    observed_text<0>(&ctx, &hp, &output, &split);
    return output.value;
  };
  // Identical kana in a real line and in a ruby glyph must be distinguished
  // by the producer. An unknown managed caller retains its input too.
  if (capture(&bodyCode, L"みりょう") != L"みりょう" || capture(nullptr, L"みりょう") != L"みりょう")
    return 1;
  _setmode(_fileno(stdout), _O_U8TEXT);
  for (const auto reading : {L"このみ", L"やひろ", L"みお", L"たまより", L"ももじり", L"せりか"}) {
    const auto observed = capture(&rubyCode, reading);
    if (!observed.empty()) std::wcout << observed << L'\n';
  }
}

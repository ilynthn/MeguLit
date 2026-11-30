/* MeguLit 2026-11-21 (engine-draw, docs/engine-draw-native.md): LunaHook's engines/unity/unity.cpp with one addition. The text
   setters (TMP_Text / TextMeshPro set_text, TextMeshProUGUI.SetText, UI.Text set_text) still read and embed their C# string
   exactly as before (CSHARP_STRING stays set, the string is read with the same commonsolvemonostring), and also tell Il2cppDraw
   who set what (role from the caller frames, the component, clears). Draw roles wait for the game's diff to enable them.
   Both draw roles and Naninovel metadata use IL2CPP (GameAssembly.dll); build-x86/x64.cmd copy this file over engines/unity/unity.cpp. */
#include "unity.h"

#include "mono.def.hpp"
#include "monoil2cpp.h"
#include <atomic>
#include <memory>
#include "Il2cppDraw.h"
namespace
{

  void mscorlib_system_string_InternalSubString_hook_fun(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
  {
    uintptr_t offset = context->argof(1, hp);
    uintptr_t startIndex = context->argof(2, hp);
    uintptr_t length = context->argof(3, hp);

    MonoString *string = (MonoString *)offset;
    if (string == 0)
      return;
    auto data = (uintptr_t)(startIndex + string->chars);
    if (wcslen((wchar_t *)data) < length)
      return;
    buffer->from(data, length * 2);
  }

  /* engine-draw: read the string as the CSHARP_STRING path does, and hand the call to Il2cppDraw */
  template <int ugui>
  void observed_text(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
  {
    auto value = context->argof(hp->offset, hp);
#ifdef _WIN64
    Il2cppDraw::Regs regs{context->rbx, context->rbp, context->rsi, context->rdi, context->r12, context->r13, context->r14, context->r15};
#else
    Il2cppDraw::Regs regs{};
#endif
    Il2cppDraw::Observe(context->retaddr, (uintptr_t)&context->retaddr, regs, (const void *)context->argof_thiscall(), (const void *)value, ugui ? "ugui" : "tmp");
    if (auto sw = commonsolvemonostring(value))
      buffer->from(sw.value());
  }
  void tmpfilter(TextBuffer *buffer, HookParam *)
  {
    auto s = buffer->strW();
    s = re::sub(s, LR"(<line-height=[^>]*?>)");
    s = re::sub(s, LR"(<sprite anim=[^>]*?>)");
    s = re::sub(s, LR"(<noparse>)");
    s = re::sub(s, LR"(</noparse>)");
    buffer->from(s);
  }
  void tmpembed(hook_context *context, TextBuffer buffer, HookParam *hp)
  {
    unity_ui_string_embed_fun(context->argof(hp->offset, hp), buffer);
    g_monoil2cpp->apply_font((void *)context->argof_thiscall());
  }

#ifdef _WIN64
  void Naninovel_UI_RevealableText_SetTextValue_Filter(TextBuffer *buffer, HookParam *hp)
  {
    auto s = buffer->strW();
    strReplace(s, L"<br>");
    s = re::sub(s, L"<ruby.*?>(.*?)</ruby>", L"$1");
    buffer->from(s);
  }
#endif
  struct functioninfo
  {
    const char *assemblyName;
    const char *namespaze;
    const char *klassName;
    const char *name;
    int argsCount;
    int offset;
    decltype(HookParam::text_fun) text_fun = nullptr;
    bool Embed = false;
    bool isstring = true;
    const wchar_t *lineSeparator = nullptr;
    decltype(HookParam::filter_fun) filter_fun = nullptr;
    decltype(HookParam::embed_fun) embed_fun = nullptr;
    int draw = 0; /* engine-draw: 1 TextMeshPro, 2 uGUI Text (observed_text) */

    bool createhook(bool strict)
    {
      auto addr = (uintptr_t)g_monoil2cpp->get_method_pointer(assemblyName, namespaze, klassName, name, argsCount, strict);
      if (!addr)
        return false;

      HookParam hp;
      hp.address = addr;
      hp.offset = offset;
      hp.lineSeparator = lineSeparator;
      hp.text_fun = text_fun;
      hp.filter_fun = filter_fun;
      hp.embed_fun = embed_fun;
      if (draw)
        hp.text_fun = draw == 2 ? observed_text<1> : observed_text<0>;
      if (isstring)
      {
        hp.type = USING_STRING | CODEC_UTF16 | FULL_STRING;
        if (!hp.text_fun || draw)
          hp.type |= CSHARP_STRING;
        if (Embed)
          hp.type |= EMBED_ABLE;
      }
      else
      {
        hp.type = USING_CHAR | CODEC_UTF16;
      }
      hp.jittype = JITTYPE::UNITY;
      sprintf(hp.function, "%s:%s:%s:%s:%d", assemblyName, namespaze, klassName, name, argsCount);
      char name[1024];
      sprintf(name, "%s:%s", klassName, name);
      bool created = NewHook(hp, name);
#ifdef _WIN64
      if (created && Il2cppDraw::ModLo && filter_fun == Naninovel_UI_RevealableText_SetTextValue_Filter)
        Il2cppDraw::DropPrinter.store(addr, std::memory_order_release);
#endif
      return created;
    }
  };
  functioninfo commonhooks[] = {
      {"mscorlib", "System", "String", "ToCharArray", 0, 1},
      {"mscorlib", "System", "String", "Replace", 2, 1},
      //{"mscorlib","System","String","ToString",0,1},
      // 虽然可能会有少量误伤，但这个乱码太多了，而且不知道原因，为了大多数更好，还是删了吧。
      // 一定要用的话，用特殊码：HMF1@mscorlib:System:String:ToString:0:JIT:UNITY
      {"mscorlib", "System", "String", "IndexOf", 1, 1},
      {"mscorlib", "System", "String", "Substring", 2, 1, mscorlib_system_string_InternalSubString_hook_fun}, // 这个如果不加截断，对于部分游戏，会导致host.output内存占用爆炸多，直接爆内存。可能会影响部分游戏，待测试。
      {"mscorlib", "System", "String", "op_Inequality", 2, 1},
      {"mscorlib", "System", "String", "InternalSubString", 2, 1, mscorlib_system_string_InternalSubString_hook_fun},

      {"Unity.TextMeshPro", "TMPro", "TMP_Text", "set_text", 1, 2, nullptr, true, true, nullptr, tmpfilter, tmpembed, 1},
      {"Unity.TextMeshPro", "TMPro", "TextMeshPro", "set_text", 1, 2, nullptr, true, true, nullptr, tmpfilter, tmpembed, 1},
      {"Unity.TextMeshPro", "TMPro", "TextMeshProUGUI", "SetText", 2, 2, nullptr, true, true, nullptr, tmpfilter, tmpembed, 1},
      {"UnityEngine.UI", "UnityEngine.UI", "Text", "set_text", 1, 2, nullptr, true, true, nullptr, nullptr, nullptr, 2},
      {"UnityEngine.UIElementsModule", "UnityEngine.UIElements", "TextElement", "set_text", 1, 2, nullptr, true},
      {"UnityEngine.UIElementsModule", "UnityEngine.UIElements", "TextField", "set_value", 1, 2, nullptr, true},
      {"UnityEngine.TextRenderingModule", "UnityEngine", "GUIText", "set_text", 1, 2, nullptr, true},
      {"UnityEngine.TextRenderingModule", "UnityEngine", "TextMesh", "set_text", 1, 2, nullptr, true},
      {"UGUI", "", "UILabel", "set_text", 1, 2, nullptr, true},
  };
  functioninfo extrahooks[] = {
      // https://vndb.org/r37234 && https://vndb.org/r37235
      // Higurashi When They Cry Hou - Ch.2 Watanagashi && Higurashi When They Cry Hou - Ch.3 Tatarigoroshi
      {"Assembly-CSharp", "Assets.Scripts.Core.TextWindow", "TextController", "SetText", 4, 3, nullptr, true},
      // Higurashi When They Cry Hou - Rei ひぐらしのなく頃に礼
      {"Assembly-CSharp", "Assets.Scripts.Core.TextWindow", "TextController", "SetText", 5, 3, nullptr, true},
      // 逆転裁判123 成歩堂セレクション
      {"Assembly-CSharp", "", "MessageText", "Append", 1, 2, nullptr, false, false},
#ifdef _WIN64
      // 神託の使徒×終焉の女神
      {"Assembly-CSharp", "", "TextManager", "SetText", 1, 2, nullptr, true, true, LR"(\n)"},
      // 魔法少女ノ魔女裁判
      {"Elringus.Naninovel.Runtime", "Naninovel.UI", "RevealableText", "SetTextValue", 1, 2, nullptr, true, true, nullptr, Naninovel_UI_RevealableText_SetTextValue_Filter},
#endif
  };

  // The four-argument TextController sends the Japanese slot first, the other
  // language second, and shared text with language 0. Carry the script mode and
  // clear generation through LunaHost's batching on one read-only stream.
  std::atomic<unsigned> higurashiGeneration{0};
  void higurashi_clear(hook_context *, HookParam *, TextBuffer *, uintptr_t *)
  {
    ++higurashiGeneration;
  }
  void higurashi_text(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *)
  {
    const auto language = context->argof(5, hp);
    const auto mode = context->argof(4, hp);
    if (language > 1 || mode > 4)
      return;
    const auto message = commonsolvemonostring(context->argof(3, hp));
    const auto speaker = commonsolvemonostring(context->argof(2, hp));
    if ((!message || message->empty()) && (!speaker || speaker->empty()))
      return;
    const size_t length = message ? message->size() : 0;
    if (length > 4000 || (speaker && speaker->size() > 200))
      return;
    std::wstring frame = L"\x1e" + std::to_wstring(higurashiGeneration.load()) + L"\t" + std::to_wstring(mode) + L"\t" + std::to_wstring(language) + L"\t";
    if (speaker)
      frame += *speaker;
    frame += L'\t';
    if (message)
      frame += *message;
    frame += L'\x1f';
    buffer->from(frame);
  }
  bool hook_higurashi()
  {
    const char *assembly = "Assembly-CSharp", *ns = "Assets.Scripts.Core.TextWindow", *type = "TextController";
    auto set = g_monoil2cpp->get_method_pointer(assembly, ns, type, "SetText", 4, true);
    auto clear = set ? g_monoil2cpp->get_method_pointer(assembly, ns, type, "ClearText", 0, true) : nullptr;
    if (!clear)
      return false;
    HookParam reset;
    reset.address = (uintptr_t)clear;
    reset.type = USING_STRING | CODEC_UTF16 | NO_CONTEXT;
    reset.text_fun = higurashi_clear;
    if (!NewHook(reset, "MeguLitHigurashiClear"))
      return false;
    HookParam line;
    line.address = (uintptr_t)set;
    line.type = USING_STRING | CODEC_UTF16 | FULL_STRING | NO_CONTEXT;
    line.text_fun = higurashi_text;
    return NewHook(line, "MeguLitHigurashi");
  }

  bool hook_mono_il2cpp()
  {
    for (const wchar_t *monoName : {L"mono.dll", L"mono-2.0-bdwgc.dll", L"GameAssembly.dll"})
    {
      HMODULE module = GetModuleHandleW(monoName);
      if (!module)
        continue;
      bool il2cpp = wcscmp(monoName, L"GameAssembly.dll") == 0;
      std::unique_ptr<monoil2cpp> runtime(il2cpp ? create_il2cpp_runtime(module) : create_mono_runtime(module));
      g_monoil2cpp = runtime.get();
      if (il2cpp)
        Il2cppDraw::Arm(module); /* engine-draw: only a watcher until the game's diff turns draw.roles on */
      const bool higurashi = !il2cpp && hook_higurashi();
      bool succ = higurashi;
      using infos = std::tuple<functioninfo *, size_t, bool>;
      for (auto &&[hooks, size, strict] : {infos{commonhooks, ARRAYSIZE(commonhooks), false}, infos{extrahooks, ARRAYSIZE(extrahooks), true}})
      {
        for (auto i = 0; i < size; i++)
        {
          auto &hook = hooks[i];
          // String helpers run for assets, animation and UI throughout the game.
          // The dedicated dialogue hook already covers the Japanese script text.
          if (higurashi && (strcmp(hook.assemblyName, "mscorlib") == 0 ||
                           (strcmp(hook.klassName, "TextController") == 0 && hook.argsCount == 4)))
            continue;
          succ |= hook.createhook(strict);
        }
      }
      if (succ)
      {
        patch_fun = []()
        { g_monoil2cpp->ensure_tmp_font_loaded(); };
        runtime.release();
        return true;
      }
      g_monoil2cpp = nullptr;
    }
    return false;
  }
}

void ObserveNaninovelDrop(hook_context *context, const HookParam &hp, const ThreadParam &tp, const TextBuffer &buffer)
{
  if (!Il2cppDraw::DropPrinter.load(std::memory_order_relaxed) ||
      Il2cppDraw::DropSamples.load(std::memory_order_relaxed) >= Il2cppDraw::DropSessionLimit ||
      !(hp.type & CODEC_UTF16))
    return;
#ifdef _WIN64
  Il2cppDraw::Regs regs{context->rbx, context->rbp, context->rsi, context->rdi, context->r12, context->r13, context->r14, context->r15};
#else
  Il2cppDraw::Regs regs{};
#endif
  // System.String helpers have no text component. UI setters use their existing this argument.
  const void *component = strncmp(hp.function, "mscorlib:System:String:", 23) == 0
      ? nullptr : (const void *)context->argof_thiscall();
  Il2cppDraw::ObserveDropped(tp.addr, tp.ctx, tp.ctx2, context->retaddr, (uintptr_t)&context->retaddr,
                             regs, component, (const wchar_t *)buffer.data, buffer.size / sizeof(wchar_t));
}

bool Unity::attach_function_()
{
  return hook_mono_il2cpp();
}

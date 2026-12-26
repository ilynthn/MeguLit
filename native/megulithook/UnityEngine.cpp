/* MeguLit 2026-11-21 (engine-draw, docs/engine-draw-native.md): LunaHook's engines/unity/unity.cpp with one addition. The text
   setters (TMP_Text / TextMeshPro set_text, TextMeshProUGUI.SetText, UI.Text set_text) still read and embed their C# string
   exactly as before (CSHARP_STRING stays set, the string is read with the same commonsolvemonostring), and also tell Il2cppDraw
   who set what (role from the caller frames, the component, clears). Draw roles wait for the game's diff to enable them.
   Both draw roles and Naninovel metadata use IL2CPP (GameAssembly.dll); build-x86/x64.cmd copy this file over engines/unity/unity.cpp. */
#include "unity.h"

#include "mono.def.hpp"
#include "monoil2cpp.h"
#include <atomic>
#include <cmath>
#include <memory>
#include "Il2cppDraw.h"
#include "HigurashiTmp.h"
#include "NaninovelChoices.h"
extern ThreadParam MeguLitEmbedTp;
#include "Il2cppUiHide.h"
#include "UtageRead.h"
#include "UnityTextSetters.h"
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

  /* engine-draw: read the string as the CSHARP_STRING path does. Utage Mono sets each
     pronunciation on a separate TMP object from TextMeshProRuby.MakeRubyText. */
  namespace UtageTmp
  {
    static MonoClass *rubyClass;
    static decltype(mono_jit_info_table_find) findCaller;
    static MonoMethod *(*methodOf)(MonoJitInfo *);
    static decltype(mono_method_get_class) classOf;

    static void Bind(HMODULE module)
    {
      rubyClass = nullptr;
      if (!module || !mono_domain_get) return;
      auto klass = g_monoil2cpp->get_class_pointer("Utage", "Utage", "TextMeshProRuby", true);
      if (klass && Il2cppDraw::Get(module, "mono_jit_info_table_find", findCaller) &&
          Il2cppDraw::Get(module, "mono_jit_info_get_method", methodOf) &&
          Il2cppDraw::Get(module, "mono_method_get_class", classOf))
        rubyClass = static_cast<MonoClass *>(klass);
    }

    static bool IsRubySetter(uintptr_t returnAddress)
    {
      if (!rubyClass || !returnAddress) return false;
      auto domain = mono_domain_get();
      auto info = domain ? findCaller(domain, reinterpret_cast<char *>(returnAddress)) : nullptr;
      auto method = info ? methodOf(info) : nullptr;
      return method && classOf(method) == rubyClass;
    }
  }

  /* The object an instance method runs on is its first argument in both runtimes: rcx on x64, the first stack argument on x86
     (IL2CPP's generated C functions and Mono's JIT both pass it there; ecx only happens to hold it at some call sites). */
  static void *SelfOf(hook_context *context, const HookParam *hp) { return (void *)context->argof(1, hp); }
  /* Whether a text the game sets has something to see: not empty, not blanks and tags only, and not the bridge's own veil
     (EmbedTextPolicy.UnityVeil wraps the line in a fully transparent colour). Il2cppUiHide::Saw counts only such a text as a new
     line: a write-back game sets the bridge's replacement again from inside its own setter. */
  static bool ShowsText(std::wstring_view text)
  {
    if (text.find(L"<color=#01010100>") != std::wstring_view::npos) return false;
    bool tag = false;
    for (wchar_t c : text)
    {
      if (c == L'<') tag = true;
      else if (c == L'>') tag = false;
      else if (!tag && c != L' ' && c != L'\t' && c != L'\r' && c != L'\n' && c != L'\u3000' && c != L'\u00a0') return true;
    }
    return false;
  }
  template <int ugui>
  void observed_text(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *split)
  {
    if (!ugui && UtageTmp::IsRubySetter(context->retaddr)) return;
    auto value = context->argof(hp->offset, hp);
#ifdef _WIN64
    Il2cppDraw::Regs regs{context->rbx, context->rbp, context->rsi, context->rdi, context->r12, context->r13, context->r14, context->r15};
#else
    Il2cppDraw::Regs regs{};
#endif
    Il2cppDraw::Observe(context->retaddr, (uintptr_t)&context->retaddr, regs, (const void *)context->argof_thiscall(), (const void *)value, ugui ? "ugui" : "tmp");
    auto sw = commonsolvemonostring(value);
    /* the uGUI hide watches uGUI texts as before; the name hide (draw.unityNameHide) watches TextMeshPro texts as well */
    if (ugui || Il2cppUiHide::NameOn || Il2cppUiHide::LinesOn)
      Il2cppUiHide::Saw(SelfOf(context, hp), sw && ShowsText(*sw));
    if (sw && Il2cppUiHide::ChoiceBoxes)
      Il2cppUiHide::ChoiceSet(SelfOf(context, hp), sw->data(), sw->size());
    if (sw)
    {
      if (ugui) UtageRead::Observe((void *)context->argof_thiscall(), sw->data(), sw->size());
      buffer->from(sw.value());
    }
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
  /* uGUI Text: with draw.unityUiHide this game's switched-on stream is hidden at its CanvasRenderer (Il2cppUiHide.h) and its text is
     never written; otherwise the write-back the CSHARP_STRING path always did */
  void uguiembed(hook_context *context, TextBuffer buffer, HookParam *hp)
  {
    if (Il2cppUiHide::Lines()) return; /* draw.unityLines hides the component and leaves its text alone (UnityLines.h) */
    if (Il2cppUiHide::Enabled())
    {
      Il2cppUiHide::Hide(SelfOf(context, hp), MeguLitEmbedTp);
      return;
    }
    unity_ui_string_embed_fun(context->argof(hp->offset, hp), buffer);
    Il2cppUiHide::Written(SelfOf(context, hp), MeguLitEmbedTp);
  }
  /* once per frame (UnityEngine.UI.CanvasUpdateRegistry.PerformUpdate): no text, only the hide state */
  void uguiframe(hook_context *, HookParam *, TextBuffer *, uintptr_t *)
  {
    Il2cppUiHide::Frame();
  }
  /* 2026-12-15 (the game never draws MeguLit's text): the reply is the bridge's veil or blanks, so no font is swapped in; LunaHook's
     apply_font put LunaTranslator's Chinese TMP font on the component, which only a game drawing a translation needs and which
     re-laid out the veiled line the reader is placed on */
  void tmpembed(hook_context *context, TextBuffer buffer, HookParam *hp)
  {
    if (Il2cppUiHide::Lines()) return;
    unity_ui_string_embed_fun(context->argof(hp->offset, hp), buffer);
    Il2cppUiHide::Written(SelfOf(context, hp), MeguLitEmbedTp);
  }
  /* draw.unityComponents 'fairygui' (control file unityComponents=…fairygui): FairyGUI.TextField.set_text read, never written back.
     Without it the hook stays silent, so a FairyGUI game without the switch has the streams it had */
  void fairygui_text(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *)
  {
    if (!Il2cppUiHide::FairyRead) return;
    if (auto sw = commonsolvemonostring(context->argof(hp->offset, hp))) buffer->from(sw.value());
  }
  /* A framework's own text setter (Naninovel RevealableText.SetTextValue, the 07th TextController, …) has no embed function of
     its own: the C# string is written back exactly as texthook.cc does it for a CSHARP_STRING hook, and the name hide is told. */
  void csharpembed(hook_context *context, TextBuffer buffer, HookParam *hp)
  {
    unity_ui_string_embed_fun(context->argof(hp->offset, hp), buffer);
    Il2cppUiHide::Written(SelfOf(context, hp), MeguLitEmbedTp);
  }
  /* draw.unityNameHide: the entry of a framework owner's site method (UnityRoles.h); the owner is its first argument */
  void owner_met(hook_context *context, HookParam *hp, TextBuffer *, uintptr_t *)
  {
    Il2cppUiHide::Met(SelfOf(context, hp), (int)hp->user_value);
  }
  void install_owner_hooks()
  {
    int made = 0;
    for (int row = 0; row < UnityRoles::OwnerCount; row++)
    {
      const auto &owner = UnityRoles::Owners[row];
      for (const auto &site : owner.sites)
      {
        if (!site.method) break;
        void *address = nullptr;
        for (auto assembly : owner.assemblies)
          if (assembly && (address = g_monoil2cpp->get_method_pointer(assembly, owner.ns, owner.klass, site.method, site.argc, true))) break;
        if (!address) address = g_monoil2cpp->get_method_pointer(owner.assemblies[0], owner.ns, owner.klass, site.method, site.argc, false);
        if (!address) continue;
        HookParam hp;
        hp.address = (uintptr_t)address;
        hp.user_value = row;
        hp.text_fun = owner_met;
        hp.type = USING_STRING | CODEC_UTF16 | NO_CONTEXT;
        char name[128];
        sprintf_s(name, "MeguLitOwner:%s.%s", owner.klass, site.method);
        if (NewHook(hp, name)) made++;
      }
    }
    /* the choice labels' place needs the screen size (UnityEngine.Screen; one module in newer Unity, UnityEngine.dll before) */
    Il2cppUiHide::ScreenClass = g_monoil2cpp->get_class_pointer("UnityEngine.CoreModule", "UnityEngine", "Screen", false);
    Il2cppUiHide::CameraClass = g_monoil2cpp->get_class_pointer("UnityEngine.CoreModule", "UnityEngine", "Camera", false);
    Il2cppUiHide::GroupClass = g_monoil2cpp->get_class_pointer("UnityEngine.UIModule", "UnityEngine", "CanvasGroup", false);
    Il2cppUiHide::ClickClass = g_monoil2cpp->get_class_pointer("UnityEngine.UI", "UnityEngine.EventSystems", "IPointerClickHandler", false);
    Msg::Log("ToMe_UIHIDE framework owners: %d site hooks", made);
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
        if (Embed && !hp.embed_fun && (hp.type & CSHARP_STRING))
          hp.embed_fun = csharpembed;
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
  };
  /* the text setters of the UI libraries: UnityTextSetters.h, the list the Switch guest scan (GuestIl2cpp.h) hooks too */
  functioninfo setterhook(const UnityTextSetters::Row &r)
  {
    switch (r.kind)
    {
    case UnityTextSetters::Tmp:
      return {r.assembly, r.ns, r.klass, r.name, r.argc, 2, nullptr, true, true, nullptr, tmpfilter, tmpembed, 1};
    case UnityTextSetters::Ugui:
      return {r.assembly, r.ns, r.klass, r.name, r.argc, 2, nullptr, true, true, nullptr, nullptr, uguiembed, 2};
    case UnityTextSetters::Input: /* what the player typed (a name kept in the save): read, never written back */
      return {r.assembly, r.ns, r.klass, r.name, r.argc, 2, nullptr, false};
    default:
      return {r.assembly, r.ns, r.klass, r.name, r.argc, 2, nullptr, true};
    }
  }
  std::vector<functioninfo> setterhooks()
  {
    std::vector<functioninfo> hooks;
    for (const auto &r : UnityTextSetters::Rows)
      hooks.push_back(setterhook(r));
    hooks.push_back({"Assembly-CSharp", "FairyGUI", "TextField", "set_text", 1, 2, fairygui_text, false});
    return hooks;
  }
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
  // The 07th renderer moves the same TMP component between ADV and NVL.
  // Read its public TextContainer on the game thread where SetText runs.
  namespace HigurashiLayout
  {
    struct Vec2 { float x, y; };
    struct Vec3 { float x, y, z; };
    struct Rect { float x, y, w, h; };
    struct Margins { float left, top, right, bottom; };
    static MonoClassField *textArea, *meshRenderer;
    static MonoMethod *getEnabled, *setEnabled;
    static decltype(mono_field_get_value) readField;
    static MonoMethod *container, *rect, *pivot, *margins, *font, *transform, *gameObject, *layer,
                      *uiCamera, *camera, *world, *screen, *width, *height;
    static bool ready;

    static MonoMethod *method(const char *assembly, const char *ns, const char *type, const char *name, int args = 0)
    {
      auto klass = static_cast<MonoClass *>(g_monoil2cpp->get_class_pointer(assembly, ns, type, true));
      return klass ? mono_class_get_method_from_name(klass, name, args) : nullptr;
    }
    static void bind(HMODULE module)
    {
      const char *game = "Assembly-CSharp", *unity = "UnityEngine";
      auto controller = static_cast<MonoClass *>(g_monoil2cpp->get_class_pointer(game, "Assets.Scripts.Core.TextWindow", "TextController", true));
      textArea = mono_class_get_field_from_name(controller, "TextArea");
      auto tmp = static_cast<MonoClass *>(g_monoil2cpp->get_class_pointer(game, "TMPro", "TextMeshPro", true));
      meshRenderer = tmp ? mono_class_get_field_from_name(tmp, "m_renderer") : nullptr;
      getEnabled = method(unity, "UnityEngine", "Renderer", "get_enabled");
      setEnabled = method(unity, "UnityEngine", "Renderer", "set_enabled", 1);
      readField = reinterpret_cast<decltype(readField)>(GetProcAddress(module, "mono_field_get_value"));
      container = method(game, "TMPro", "TextMeshPro", "get_textContainer");
      font = method(game, "TMPro", "TextMeshPro", "get_fontSize");
      rect = method(game, "TMPro", "TextContainer", "get_rect");
      pivot = method(game, "TMPro", "TextContainer", "get_pivot");
      margins = method(game, "TMPro", "TextContainer", "get_margins");
      transform = method(unity, "UnityEngine", "Component", "get_transform");
      gameObject = method(unity, "UnityEngine", "Component", "get_gameObject");
      layer = method(unity, "UnityEngine", "GameObject", "get_layer");
      uiCamera = method(game, "", "UICamera", "FindCameraForLayer", 1);
      camera = method(game, "", "UICamera", "get_cachedCamera");
      world = method(unity, "UnityEngine", "Transform", "TransformPoint", 1);
      screen = method(unity, "UnityEngine", "Camera", "WorldToScreenPoint", 1);
      width = method(unity, "UnityEngine", "Screen", "get_width");
      height = method(unity, "UnityEngine", "Screen", "get_height");
      ready = textArea && readField && container && font && rect && pivot && margins && transform && gameObject &&
              layer && uiCamera && camera && world && screen && width && height;
    }
    static MonoObject *call(MonoMethod *m, MonoObject *self, void *arg = nullptr)
    {
      MonoObject *error = nullptr;
      auto result = mono_runtime_invoke(m, self, arg ? &arg : nullptr, &error);
      return error ? nullptr : result;
    }
    template<class T> static bool value(MonoMethod *m, MonoObject *self, T &out, void *arg = nullptr)
    {
      auto result = call(m, self, arg);
      if (!result) return false;
      out = *static_cast<T *>(mono_object_unbox(result));
      return true;
    }
    struct MeshRenderer
    {
      using Target = MonoObject *;
      guint32 handle = 0;
      Target get() const { return handle ? mono_gchandle_get_target(handle) : nullptr; }
      void bind(Target renderer)
      {
        if (handle) mono_gchandle_free(handle);
        handle = renderer ? mono_gchandle_new(renderer, false) : 0;
      }
      bool read(bool &enabled)
      {
        uint8_t flag;
        if (!value(getEnabled, get(), flag)) return false;
        enabled = flag != 0;
        return true;
      }
      void write(bool enabled)
      {
        uint8_t flag = enabled;
        call(setEnabled, get(), &flag);
      }
    };
    static MeguLit07th::Projection<MeshRenderer> projection;
    static void bindController(MonoObject *self)
    {
      if (!textArea || !meshRenderer || !readField || !getEnabled || !setEnabled) return;
      MonoObject *area = nullptr, *renderer = nullptr;
      if (self) readField(self, textArea, &area);
      if (area) readField(area, meshRenderer, &renderer);
      projection.bind(renderer);
    }
    static std::wstring frame(MonoObject *self)
    {
      if (!textArea || !readField || !self) return {};
      MonoObject *body = nullptr;
      readField(self, textArea, &body);
      if (!ready || !body) return {};
      auto box = call(container, body), tr = call(transform, body), go = call(gameObject, body);
      Rect r; Margins m; Vec2 p; float em; int gameLayer, sw, sh;
      if (!box || !tr || !go || !value(rect, box, r) || !value(pivot, box, p) || !value(margins, box, m) ||
          !value(font, body, em) || !value(layer, go, gameLayer) || !value(width, nullptr, sw) || !value(height, nullptr, sh)) return {};
      auto ui = call(uiCamera, nullptr, &gameLayer);
      auto cam = ui ? call(camera, ui) : nullptr;
      if (!cam) return {};
      Vec3 top{-p.x*r.w+m.left,(1-p.y)*r.h-m.top,0}, bottom{(1-p.x)*r.w-m.right,-p.y*r.h+m.bottom,0};
      auto project = [&](Vec3 &point) {
        Vec3 scene;
        return value(world, tr, scene, &point) && value(screen, cam, point, &scene);
      };
      Vec3 next{top.x,top.y-em,0};
      if (!project(top) || !project(bottom) || !project(next) || !(bottom.x>top.x && top.y>bottom.y && top.y>next.y)) return {};
      std::wstring data = L"\x1e" L"box";
      for (int n : {int(std::round(top.x)), sh-int(std::round(top.y)), int(std::round(bottom.x)), sh-int(std::round(bottom.y)),
                    int(std::round(top.y-next.y)), sw, sh}) data += L" " + std::to_wstring(n);
      return data + L"\x1f";
    }
  }
  // BepInEx cannot start on Unity 5.2, so MeguLit starts these games with MEGULIT_UNITY_TEXT_DIR
  // (core/text-paths-launch.cjs). The first TextController call runs on Unity's main thread: it loads
  // MeguLitUnityText.dll from that folder and calls UnityTextBootstrap.Init(dir) once, as BepInEx would.
  namespace UnityTextBootstrap
  {
    static std::atomic<bool> started{false};
    static void start()
    {
      if (started.exchange(true)) return;
      wchar_t dir[MAX_PATH];
      const DWORD n = GetEnvironmentVariableW(L"MEGULIT_UNITY_TEXT_DIR", dir, MAX_PATH);
      if (!n || n >= MAX_PATH) return;
      const std::wstring file = std::wstring(dir) + L"\\MeguLitUnityText.dll";
      char utf8[MAX_PATH * 3];
      if (!WideCharToMultiByte(CP_UTF8, 0, file.c_str(), -1, utf8, sizeof utf8, nullptr, nullptr)) return;
      int status = 0;
      auto assembly = mono_assembly_open ? mono_assembly_open(utf8, &status) : nullptr;
      auto image = assembly ? mono_assembly_get_image(assembly) : nullptr;
      auto klass = image ? mono_class_from_name(image, "", "UnityTextBootstrap") : nullptr;
      auto init = klass ? mono_class_get_method_from_name(klass, "Init", 1) : nullptr;
      void *path = init ? g_monoil2cpp->create_string(dir) : nullptr;
      if (!path)
      {
        Msg::Log("MeguLitUnityText bootstrap missing (status %d)", status);
        return;
      }
      void *args[1] = {path};
      MonoObject *error = nullptr;
      mono_runtime_invoke(init, nullptr, args, &error);
      Msg::Log(error ? "MeguLitUnityText bootstrap failed" : "MeguLitUnityText bootstrap started");
    }
  }
  std::atomic<unsigned> higurashiGeneration{0};
  void higurashi_clear(hook_context *, HookParam *, TextBuffer *, uintptr_t *)
  {
    UnityTextBootstrap::start();
    ++higurashiGeneration;
  }
  void higurashi_text(hook_context *context, HookParam *hp, TextBuffer *buffer, uintptr_t *)
  {
    UnityTextBootstrap::start();
    HigurashiLayout::bindController(reinterpret_cast<MonoObject *>(context->argof(1, hp)));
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
    /* 2026-12-04 (ひぐらしのなく頃に奉 綿流し編, Ctrl skip): the shipped host keeps one copy of a line that comes twice in one
       flush. A script line break is its own call ("\n"), so its frame was two lines, the second a lone terminator: the host
       dropped the terminator of the first such call of a page and the later calls whole, and the bridge read the next frame as
       text. Every call is now one line no other call repeats: a counter frame the bridge skips, and line breaks written \n. */
    static std::atomic<unsigned> call{0};
    std::wstring frame = L"\x1eseq " + std::to_wstring(++call) + L"\x1f\x1e" + std::to_wstring(higurashiGeneration.load()) + L"\t" + std::to_wstring(mode) + L"\t" + std::to_wstring(language) + L"\t";
    auto add = [&frame](std::wstring_view text) {
      for (size_t i = 0; i < text.size(); i++) {
        if (text[i] == L'\r' && i + 1 < text.size() && text[i + 1] == L'\n') continue;
        if (text[i] == L'\r' || text[i] == L'\n') frame += L"\\n";
        else frame += text[i];
      }
    };
    if (speaker)
      add(*speaker);
    frame += L'\t';
    if (message)
      add(*message);
    frame += L'\x1f';
    if (length && message->find_first_not_of(L" \r\n\t　") != std::wstring_view::npos) frame += HigurashiLayout::frame(reinterpret_cast<MonoObject *>(context->argof(1, hp)));
    buffer->from(frame);
  }
  void higurashi_scene(hook_context *context, HookParam *hp, TextBuffer *, uintptr_t *)
  {
    auto asset = commonsolvemonostring(context->argof(2, hp));
    const auto name = asset.value_or(std::wstring_view{});
    Msg::Log(L"MeguLit07th scene [%.*ls]", int(name.size()), name.empty() ? L"" : name.data());
  }
  void higurashi_end_art(hook_context *, HookParam *, TextBuffer *, uintptr_t *)
  {
    Msg::Log("MeguLit07th scene []");
  }
  bool hook_higurashi(HMODULE module)
  {
    const char *assembly = "Assembly-CSharp", *ns = "Assets.Scripts.Core.TextWindow", *type = "TextController";
    auto set = g_monoil2cpp->get_method_pointer(assembly, ns, type, "SetText", 4, true);
    auto clear = set ? g_monoil2cpp->get_method_pointer(assembly, ns, type, "ClearText", 0, true) : nullptr;
    if (!clear)
      return false;
    HigurashiLayout::bind(module);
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
    if (!NewHook(line, "MeguLitHigurashi")) return false;
    auto observe = [&](const char *space, const char *klass, const char *method, int argc, decltype(line.text_fun) callback) {
      HookParam event;
      event.address = (uintptr_t)g_monoil2cpp->get_method_pointer(assembly, space, klass, method, argc, true);
      event.type = USING_STRING | CODEC_UTF16 | NO_CONTEXT;
      event.text_fun = callback;
      if (event.address) NewHook(event, method);
    };
    const char *scene = "Assets.Scripts.Core.Scene", *script = "Assets.Scripts.Core.Buriko";
    observe(scene, "SceneController", "DrawScene", 2, higurashi_scene);
    observe(scene, "SceneController", "DrawSceneWithMask", 3, higurashi_scene);
    observe(script, "BurikoScriptFile", "OperationMODPlayMovie", 0, higurashi_end_art);
    observe(script, "BurikoScriptFile", "OperationClearMessage", 0, higurashi_end_art);
    return true;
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
      UtageTmp::Bind(il2cpp ? nullptr : module);
      if (il2cpp)
      {
        UtageRead::Bind(module);
        Il2cppDraw::Arm(module); /* engine-draw: only a watcher until the game's diff turns draw.roles on */
      }
      {
        auto frameHook = []()
        { functioninfo frame{"UnityEngine.UI", "UnityEngine.UI", "CanvasUpdateRegistry", "PerformUpdate", 0, 1, uguiframe, false, false};
          return frame.createhook(true); };
        if (il2cpp)
          Il2cppUiHide::Arm(module, frameHook, install_owner_hooks);
        else
          Il2cppUiHide::ArmMono(module, frameHook, install_owner_hooks);
      }
      const bool higurashi = !il2cpp && hook_higurashi(module);
      bool succ = higurashi;
      auto setters = setterhooks();
      using infos = std::tuple<functioninfo *, size_t, bool>;
      for (auto &&[hooks, size, strict] : {infos{commonhooks, ARRAYSIZE(commonhooks), false}, infos{setters.data(), setters.size(), false}, infos{extrahooks, ARRAYSIZE(extrahooks), true}})
      {
        for (auto i = 0; i < size; i++)
        {
          auto &hook = hooks[i];
          // The dedicated hook owns this overload; don't install it twice.
          if (higurashi && strcmp(hook.klassName, "TextController") == 0 && hook.argsCount == 4)
            continue;
          succ |= hook.createhook(strict);
        }
      }
      if (succ)
      {
        if (il2cpp) NaninovelChoices::Install(module);
        NaninovelChoices::Geometry::LabelPlaced = Il2cppUiHide::ChoiceLabel;
        NaninovelChoices::Geometry::Backlog::asked = Il2cppUiHide::BacklogOn;
        NaninovelChoices::Geometry::Backlog::cover = Il2cppUiHide::CoverBacklog;
        NaninovelChoices::Geometry::Backlog::retain = Il2cppUiHide::KeepBacklog;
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
  /* the stream this set_text went out on, for the uGUI hide (Il2cppUiHide.h Sent; only the component Saw just took is recorded) */
  Il2cppUiHide::Sent((void *)context->argof(1, hp), tp);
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

/* main.cc: the host went away; hidden renderers get their alpha back before the hooks are removed */
void MeguLitUiHideBeforeDetach()
{
  Il2cppUiHide::BeforeDetach();
}
void MeguLitUiHideAttached() { Il2cppUiHide::Attached(); }

bool Unity::attach_function_()
{
  return hook_mono_il2cpp();
}

void MeguLit07th::BindController(void *controller)
{
  HigurashiLayout::bindController(static_cast<MonoObject *>(controller));
}

bool MeguLit07th::Apply(bool hidden)
{
  return HigurashiLayout::projection.apply(hidden);
}

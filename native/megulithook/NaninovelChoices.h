// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once

// ChoiceState is a value type. Summary can be a string or a LocalizableText.
// Resolve the game's metadata and use its own conversion to the displayed string.
namespace NaninovelChoices {
struct Api {
  unsigned (*paramCount)(void *);
  void *(*method)(void *, const char *, int);
  const void *(*param)(void *, unsigned);
  const void *(*result)(void *);
  void *(*klass)(const void *);
  bool (*valueType)(void *);
  int (*valueSize)(void *, unsigned *);
  void *(*invoke)(void *, void *, void **, void **);
  void *(*unbox)(void *);
  void *(*objectClass)(void *);
  bool (*assignable)(void *, void *);
  const char *(*name)(void *);
  const char *(*space)(void *);
} static api{};
static void *panelClass, *stateClass, *idGetter, *summaryGetter, *asString, *panelGetter;
static int stateSize;
enum Event { Add, Remove, Clear, Visibility, Pick };
namespace Geometry {
  static void Added(void *,const std::wstring &,const std::wstring &);
  static void Removed(void *,const std::wstring &);
  static void Visible(void *,bool);
}

static void *Call(void *method, void *self, void **args = nullptr) {
  void *exception = nullptr;
  void *result = api.invoke(method, self, args, &exception);
  return exception ? nullptr : result;
}
static bool Is(void *klass, const char *ns, const char *name) {
  return klass && !strcmp(api.space(klass), ns) && !strcmp(api.name(klass), name);
}
static std::wstring Field(void *s, size_t limit) {
  auto value = g_monoil2cpp->get_string(s);
  if (!value || value->empty() || value->size() > limit) return {};
  std::wstring field(*value);
  for (auto &c : field) if (c < L' ') c = L' ';
  return field;
}
static void Observe(hook_context *ctx, HookParam *hp, TextBuffer *, uintptr_t *) {
  void *self = (void *)ctx->argof(1);
  if (!self) return;
  switch (hp->user_value) {
    case Add: {
      // IL2CPP generates a C function with an explicit first (this) argument.
      // Win64 passes large value arguments indirectly; x86 passes them on the stack.
      void *state = &ctx->argof(2);
#ifdef _WIN64
      if (stateSize != 1 && stateSize != 2 && stateSize != 4 && stateSize != 8)
        state = (void *)ctx->argof(2);
#endif
      if (!state) return;
      std::wstring id = Field(Call(idGetter, state), 80);
      if (id.empty()) return;
      void *caption = Call(summaryGetter, state);
      if (caption && asString) {
        void *argument = api.unbox(caption);
        caption = Call(asString, nullptr, &argument);
      }
      std::wstring text = Field(caption, 320);
      if (!text.empty()) {
        Msg::Log(L"ToMe_NANICHOICE add\t%p\t%ls\t%ls", self, id.c_str(), text.c_str());
        Geometry::Added(self,id,text);
      }
      break;
    }
    case Remove: {
      std::wstring id = Field((void *)ctx->argof(2), 80);
      if (!id.empty()) {
        Geometry::Removed(self,id);
        Msg::Log(L"ToMe_NANICHOICE remove\t%p\t%ls", self, id.c_str());
      }
      break;
    }
    case Visibility: {
      void *klass = api.objectClass(self);
      bool visible = (ctx->argof(2) & 0xff) != 0;
      if (api.assignable(panelClass, klass)) {
        Geometry::Visible(self,visible);
        Msg::Log(L"ToMe_NANICHOICE %ls\t%p", visible ? L"show" : L"hide", self);
      } else Msg::Log("ToMe_NANIUI %p\t%s.%s\t%d", self, api.space(klass), api.name(klass), visible);
      break;
    }
    case Pick:
      self = Call(panelGetter, self);
      if (!self) return;
      [[fallthrough]];
    case Clear:
      Geometry::Removed(self,{});
      Msg::Log(L"ToMe_NANICHOICE clear\t%p", self);
      break;
  }
}
static void *Find(void *owner, const char *name, void *argument, void *result) {
  if (!owner) return nullptr;
  void *iter = nullptr;
  while (void *m = Il2cppDraw::A.class_get_methods(owner, &iter)) {
    if (strcmp(Il2cppDraw::A.method_get_name(m), name) || api.klass(api.result(m)) != result) continue;
    // Checking the arity first also handles overloaded HandleChoice and op_Implicit.
    if (argument && api.paramCount(m) == 1 && api.klass(api.param(m, 0)) == argument) return m;
    if (!argument && api.paramCount(m) == 0) return m;
  }
  return nullptr;
}
static bool Attach(void *method, Event event, const char *name) {
  if (!method) return false;
  HookParam hp;
  hp.address = *(uintptr_t *)method;
  hp.user_value = event;
  hp.text_fun = Observe;
  hp.type = USING_STRING | CODEC_UTF16 | NO_CONTEXT;
  return hp.address && NewHook(hp, name);
}
}
#include "NaninovelChoiceGeometry.h"
namespace NaninovelChoices {
static bool Install(HMODULE module) {
  const char *assembly = nullptr;
  for (auto candidate : {"Elringus.Naninovel.Runtime", "Naninovel.Runtime", "Assembly-CSharp"}) {
    panelClass = g_monoil2cpp->get_class_pointer(candidate, "Naninovel.UI", "ChoiceHandlerPanel", true);
    if (panelClass) { assembly = candidate; break; }
  }
  if (!panelClass) return false;
  auto type = [&](const char *ns, const char *name) {
    return g_monoil2cpp->get_class_pointer(assembly, ns, name, true);
  };
  stateClass = type("Naninovel", "ChoiceState");
  if (!stateClass || !Il2cppDraw::A.method_get_name || !Il2cppDraw::A.class_get_methods) return false;
  using Il2cppDraw::Get;
  if (!Get(module, "il2cpp_class_get_method_from_name", api.method) ||
      !Get(module, "il2cpp_method_get_param_count", api.paramCount) ||
      !Get(module, "il2cpp_method_get_param", api.param) || !Get(module, "il2cpp_method_get_return_type", api.result) ||
      !Get(module, "il2cpp_class_from_type", api.klass) || !Get(module, "il2cpp_class_is_valuetype", api.valueType) ||
      !Get(module, "il2cpp_class_value_size", api.valueSize) || !Get(module, "il2cpp_runtime_invoke", api.invoke) ||
      !Get(module, "il2cpp_object_unbox", api.unbox) || !Get(module, "il2cpp_object_get_class", api.objectClass) ||
      !Get(module, "il2cpp_class_is_assignable_from", api.assignable) ||
      !Get(module, "il2cpp_class_get_name", api.name) || !Get(module, "il2cpp_class_get_namespace", api.space)) return false;
  void *ui = type("Naninovel.UI", "CustomUI");
  void *actor = type("Naninovel", "UIChoiceHandler");
  Geometry::Classes geometry(assembly);
  struct Attachment {
    void *thread;
    void (*detach)(void *);
    ~Attachment() { if (thread) detach(thread); }
  } attachment{};
  if (!Get(module, "il2cpp_thread_detach", attachment.detach)) return false;
  void *domain = Il2cppDraw::A.domain_get();
  if (!domain || !(attachment.thread = Il2cppDraw::A.thread_attach(domain))) return false;
  unsigned alignment = 0;
  if (!api.valueType(stateClass) || (stateSize = api.valueSize(stateClass, &alignment)) <= 0) return false;
  idGetter = api.method(stateClass, "get_Id", 0);
  summaryGetter = api.method(stateClass, "get_Summary", 0);
  if (!idGetter || !summaryGetter) return false;
  void *stringClass = api.klass(api.result(idGetter)), *summaryClass = api.klass(api.result(summaryGetter));
  if (!Is(stringClass, "System", "String")) return false;
  if (summaryClass != stringClass) {
    if (!Is(summaryClass, "Naninovel", "LocalizableText") || !api.valueType(summaryClass)) return false;
    asString = Find(summaryClass, "op_Implicit", summaryClass, stringClass);
    if (!asString) return false;
  }
  void *clear = api.method(panelClass, "RemoveAllChoiceButtons", 0);
  if (!clear || !Is(api.klass(api.result(clear)), "System", "Void")) return false;
  void *voidClass = api.klass(api.result(clear));
  void *add = Find(panelClass, "AddChoiceButton", stateClass, voidClass);
  if (!add || !Attach(clear, Clear, "Naninovel:RemoveAllChoiceButtons")) return false;
  Attach(Find(panelClass, "RemoveAllChoiceButtonsDelayed", nullptr, voidClass), Clear, "Naninovel:RemoveAllChoiceButtonsDelayed");
  Attach(Find(panelClass, "RemoveChoiceButton", stringClass, voidClass), Remove, "Naninovel:RemoveChoiceButton");
  void *vis = ui ? api.method(ui, "HandleVisibilityChanged", 1) : nullptr;
  if (vis && Is(api.klass(api.param(vis, 0)), "System", "Boolean") && api.klass(api.result(vis)) == voidClass)
    Attach(vis, Visibility, "Naninovel:ChoicePanelVisibility");
  panelGetter = Find(actor, "get_HandlerPanel", nullptr, panelClass);
  if (panelGetter) {
    Attach(Find(actor, "HandleChoice", stringClass, voidClass), Pick, "Naninovel:HandleChoiceId");
    Attach(Find(actor, "HandleChoice", stateClass, voidClass), Pick, "Naninovel:HandleChoiceState");
  }
  if (!Attach(add, Add, "Naninovel:AddChoiceButton")) return false;
  Geometry::Install(module,geometry);
  return true;
}
}

// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "NaninovelPrinterAlpha.h"

namespace NaninovelLineDisplay {
static void *(*classOf)(void *);
static void *(*method)(void *, const char *, int);
static void *(*invoke)(void *, void *, void **, void **);
static void *(*unbox)(void *);
static uint32_t (*weak)(void *, bool);
static void *(*target)(uint32_t);
static void (*release)(uint32_t);
static void *canvasGetter, *alphaGetter, *alphaSetter;
static bool installed, ready;

struct Canvas {
  uint32_t handle = 0;
  void *get() { return handle ? target(handle) : nullptr; }
  void bind(void *next) {
    if (handle) release(handle);
    handle = next ? weak(next, false) : 0;
  }
  bool read(float &alpha) {
    auto self = get();
    if (!self) return false;
    void *error = nullptr;
    auto result = invoke(alphaGetter, self, nullptr, &error);
    if (error || !result) return false;
    alpha = *static_cast<float *>(unbox(result));
    return true;
  }
  void write(float alpha) {
    if (auto self = get()) {
      void *argument = &alpha, *error = nullptr;
      invoke(alphaSetter, self, &argument, &error);
    }
  }
};
static NaninovelPrinterAlpha::Projection<Canvas> projection;
static UnityLineDisplay::Receiver receiver;

static void bindPrinter(void *printer) {
  if (!installed || !printer) return;
  if (!canvasGetter) canvasGetter = method(classOf(printer), "get_canvasRenderer", 0);
  if (!canvasGetter) return;
  void *error = nullptr;
  auto canvas = invoke(canvasGetter, printer, nullptr, &error);
  if (error || !canvas) return;
  if (!alphaSetter) {
    auto type = classOf(canvas);
    alphaGetter = method(type, "GetAlpha", 0);
    alphaSetter = method(type, "SetAlpha", 1);
  }
  if (alphaGetter && alphaSetter) {
    projection.bind(canvas);
    ready = true;
  }
}
static void tick(hook_context *, HookParam *, TextBuffer *, uintptr_t *) {
  if (!ready) return;
  receiver.tick("naninovel", [](bool hidden) { projection.apply(hidden); });
  projection.refresh();
}
static void install(HMODULE module) {
  using Il2cppDraw::Get;
  if (!Get(module,"il2cpp_object_get_class",classOf) || !Get(module,"il2cpp_class_get_method_from_name",method) ||
      !Get(module,"il2cpp_runtime_invoke",invoke) || !Get(module,"il2cpp_object_unbox",unbox) ||
      !Get(module,"il2cpp_gchandle_new_weakref",weak) || !Get(module,"il2cpp_gchandle_get_target",target) ||
      !Get(module,"il2cpp_gchandle_free",release)) return;
  HookParam frame;
  frame.address = (uintptr_t)g_monoil2cpp->get_method_pointer("Elringus.Naninovel.Runtime","Naninovel","RuntimeBehaviour","LateUpdate",0,true);
  frame.type = USING_STRING | CODEC_UTF16 | NO_CONTEXT;
  frame.text_fun = tick;
  installed = frame.address && NewHook(frame,"MeguLitNaninovelDisplay");
}
}

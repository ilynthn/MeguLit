// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include "NaninovelPrinterAlpha.h"
#include <algorithm>
#include <iterator>
#include <list>

namespace NaninovelLineDisplay {
static void *(*classOf)(void *);
static void *(*method)(void *, const char *, int);
static void *(*invoke)(void *, void *, void **, void **);
static void *(*unbox)(void *);
static uint32_t (*weak)(void *, bool);
static void *(*target)(uint32_t);
static void (*release)(uint32_t);
static void *(*field)(void *, const char *);
static void (*readField)(void *, void *, void *);
static uint32_t (*arrayLength)(void *);
static void *canvasGetter, *alphaGetter, *alphaSetter, *submeshField, *arrayItem, *submeshCanvas, *submeshPrinter;
static uint32_t currentPrinter;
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
struct Layer {
  NaninovelPrinterAlpha::Projection<Canvas> alpha;
  bool seen = false;
};
static std::list<Layer> submeshes;
static bool hidden;

static void observeSubmesh(void *child) {
  void *error=nullptr;
  if (!submeshCanvas) submeshCanvas=method(classOf(child),"get_canvasRenderer",0);
  auto canvas=submeshCanvas ? invoke(submeshCanvas,child,nullptr,&error) : nullptr;
  if (!canvas || error) return;
  auto entry=std::find_if(submeshes.begin(),submeshes.end(),[canvas](Layer &layer){return layer.alpha.get()==canvas;});
  if (entry==submeshes.end()) {
    submeshes.emplace_back();
    entry=std::prev(submeshes.end());
    entry->alpha.bind(canvas);
    entry->alpha.apply(hidden);
  }
  entry->seen=true;
}

// Canvas rebuild can create a material after LateUpdate and draw it in this frame.
static void updateMaterial(hook_context *context, HookParam *hp, TextBuffer *, uintptr_t *) {
  if (!hidden || !currentPrinter) return;
  auto child=(void *)context->argof(1,hp);
  if (!submeshPrinter) submeshPrinter=method(classOf(child),"get_textComponent",0);
  void *error=nullptr;
  auto owner=submeshPrinter ? invoke(submeshPrinter,child,nullptr,&error) : nullptr;
  if (owner && !error && owner==target(currentPrinter)) observeSubmesh(child);
}

// TMP owns one submesh per additional material. Its array can grow or replace a
// slot during reveal, and the same renderer can move to a different slot.
static void syncSubmeshes() {
  void *printer = currentPrinter ? target(currentPrinter) : nullptr;
  void *array = nullptr;
  if (printer && submeshField) readField(printer, submeshField, &array);
  for (auto &layer : submeshes) layer.seen = false;
  if (array) {
    if (!arrayItem) arrayItem = method(classOf(array), "GetValueImpl", 1);
    if (arrayItem) for (uint32_t i=0, n=arrayLength(array); i<n; ++i) {
      void *argument=&i, *error=nullptr;
      auto child=invoke(arrayItem,array,&argument,&error);
      if (!child || error) continue;
      observeSubmesh(child);
    }
  }
  submeshes.remove_if([](Layer &layer){
    if (layer.seen) return false;
    layer.alpha.bind(nullptr);
    return true;
  });
}

static void bindPrinter(void *printer) {
  if (!installed || !printer) return;
  auto type=classOf(printer);
  if (!canvasGetter) canvasGetter = method(type, "get_canvasRenderer", 0);
  if (!submeshField) submeshField = field(type, "m_subTextObjects");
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
    if (!currentPrinter || target(currentPrinter)!=printer) {
      if (currentPrinter) release(currentPrinter);
      currentPrinter=weak(printer,false);
    }
    projection.bind(canvas);
    if (hidden) syncSubmeshes();
    ready = true;
  }
}
static void tick(hook_context *, HookParam *, TextBuffer *, uintptr_t *) {
  if (!ready) return;
  receiver.tick("naninovel", [](bool hide) {
    if (hide) syncSubmeshes();
    hidden=hide;
    projection.apply(hide);
    for (auto &layer : submeshes) layer.alpha.apply(hide);
  });
  if (hidden) {
    syncSubmeshes();
    projection.refresh();
    for (auto &layer : submeshes) layer.alpha.refresh();
  }
}
static void install(HMODULE module) {
  using Il2cppDraw::Get;
  if (!Get(module,"il2cpp_object_get_class",classOf) || !Get(module,"il2cpp_class_get_method_from_name",method) ||
      !Get(module,"il2cpp_runtime_invoke",invoke) || !Get(module,"il2cpp_object_unbox",unbox) ||
      !Get(module,"il2cpp_gchandle_new_weakref",weak) || !Get(module,"il2cpp_gchandle_get_target",target) ||
      !Get(module,"il2cpp_gchandle_free",release) || !Get(module,"il2cpp_class_get_field_from_name",field) ||
      !Get(module,"il2cpp_field_get_value",readField) || !Get(module,"il2cpp_array_length",arrayLength)) return;
  HookParam frame;
  frame.address = (uintptr_t)g_monoil2cpp->get_method_pointer("Elringus.Naninovel.Runtime","Naninovel","RuntimeBehaviour","LateUpdate",0,true);
  frame.type = USING_STRING | CODEC_UTF16 | NO_CONTEXT;
  frame.text_fun = tick;
  installed = frame.address && NewHook(frame,"MeguLitNaninovelDisplay");
  if (installed) {
    HookParam material;
    material.address=(uintptr_t)g_monoil2cpp->get_method_pointer("Unity.TextMeshPro","TMPro","TMP_SubMeshUI","UpdateMaterial",0,true);
    material.type=USING_STRING | CODEC_UTF16 | NO_CONTEXT;
    material.text_fun=updateMaterial;
    if (material.address) NewHook(material,"MeguLitNaninovelMaterial");
  }
}
}

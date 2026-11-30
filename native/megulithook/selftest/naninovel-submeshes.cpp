// SPDX-License-Identifier: GPL-3.0-or-later
// The printer, its TMP submesh array and the per-material CanvasRenderers live in this process.
#include <cassert>
#include <cstdint>
#include <cstring>
#include <map>
#include <string>
#include <vector>
#include <windows.h>

namespace Msg { static void Log(const char *, const char *) {} }
#include "../UnityLineDisplay.h"
struct HookParam;
struct hook_context { void *instance; uintptr_t argof(int,HookParam*) { return (uintptr_t)instance; } };
struct TextBuffer {};
struct HookParam {
  uintptr_t address;
  int type;
  void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *);
};
enum { USING_STRING=1, CODEC_UTF16=2, NO_CONTEXT=4 };
static HookParam materialHook{};
static bool NewHook(HookParam hp, const char *name) {
  if (!strcmp(name,"MeguLitNaninovelMaterial")) materialHook=hp;
  return true;
}
struct Runtime { void *get_method_pointer(const char *,const char *,const char *,const char *,int,bool) { return this; } };
static Runtime runtime, *g_monoil2cpp=&runtime;

struct Material { float alpha; };
struct Graphic { Material canvas; std::vector<Graphic *> submeshes; Graphic *owner=nullptr; };
static std::map<unsigned,void *> roots;
static unsigned nextRoot=0;
static unsigned weakref(void *o,bool) { roots[++nextRoot]=o; return nextRoot; }
static void *dereference(unsigned id) { return roots.at(id); }
static void releaseRoot(unsigned id) { roots.erase(id); }
static void *identity(void *o) { return o; }
static void *lookup(void *,const char *name,int) { return (void *)name; }
static void *field(void *,const char *name) { return !strcmp(name,"m_subTextObjects")?(void *)name:nullptr; }
static void readField(void *o,void *,void *value) { *(void **)value=&static_cast<Graphic *>(o)->submeshes; }
static unsigned length(void *array) { return (unsigned)static_cast<std::vector<Graphic *> *>(array)->size(); }
static void *call(void *method,void *self,void **args,void **) {
  const char *name=(const char *)method;
  if (!strcmp(name,"get_canvasRenderer")) return &static_cast<Graphic *>(self)->canvas;
  if (!strcmp(name,"get_textComponent")) return static_cast<Graphic *>(self)->owner;
  if (!strcmp(name,"GetAlpha")) return &static_cast<Material *>(self)->alpha;
  if (!strcmp(name,"SetAlpha")) { static_cast<Material *>(self)->alpha=*(float *)args[0]; return nullptr; }
  if (!strcmp(name,"GetValueImpl")) return static_cast<std::vector<Graphic *> *>(self)->at(*(int *)args[0]);
  assert(false); return nullptr;
}
namespace Il2cppDraw {
template<class F> static bool Get(HMODULE,const char *name,F &fn) {
  static const std::map<std::string,void *> methods={
    {"il2cpp_object_get_class",(void *)identity},{"il2cpp_class_get_method_from_name",(void *)lookup},
    {"il2cpp_runtime_invoke",(void *)call},{"il2cpp_object_unbox",(void *)identity},
    {"il2cpp_gchandle_new_weakref",(void *)weakref},{"il2cpp_gchandle_get_target",(void *)dereference},
    {"il2cpp_gchandle_free",(void *)releaseRoot},{"il2cpp_class_get_field_from_name",(void *)field},
    {"il2cpp_field_get_value",(void *)readField},{"il2cpp_array_length",(void *)length}
  };
  auto it=methods.find(name);
  if(it==methods.end())return false;
  fn=reinterpret_cast<F>(it->second);return true;
}
}
#include "../NaninovelLineDisplay.h"
int main() {
  Graphic root{{.75f}}, fallback{{.375f}}, sprite{{.25f}}, inactive{{0.f}}, menu{{1.f}};
  root.submeshes={nullptr,&fallback,&inactive};
  NaninovelLineDisplay::install(nullptr);
  NaninovelLineDisplay::bindPrinter(&root);
  auto frame=[] { NaninovelLineDisplay::tick(nullptr,nullptr,nullptr,nullptr); };
  frame();
  wchar_t name[96]; swprintf_s(name,L"\\\\.\\pipe\\MeguLitLineDisplay-%lu",GetCurrentProcessId());
  HANDLE client=CreateFileW(name,GENERIC_READ|GENERIC_WRITE,0,nullptr,OPEN_EXISTING,0,nullptr);
  assert(client!=INVALID_HANDLE_VALUE);
  DWORD written;
  assert(WriteFile(client,"B",1,&written,nullptr)); frame();
  assert(root.canvas.alpha==0 && fallback.canvas.alpha==0 && inactive.canvas.alpha==0);
  sprite.owner=&root;
  hook_context spriteDraw{&sprite}, menuDraw{&menu};
  if (materialHook.text_fun) {
    materialHook.text_fun(&menuDraw,&materialHook,nullptr,nullptr);
    materialHook.text_fun(&spriteDraw,&materialHook,nullptr,nullptr);
  }
  assert(sprite.canvas.alpha==0 && menu.canvas.alpha==1); // after LateUpdate, before the first draw
  root.submeshes.push_back(&sprite); frame();
  assert(sprite.canvas.alpha==0 && menu.canvas.alpha==1);
  root.submeshes[1]=nullptr; frame();
  assert(fallback.canvas.alpha==.375f);
  assert(WriteFile(client,"A",1,&written,nullptr)); frame();
  assert(root.canvas.alpha==.75f && sprite.canvas.alpha==.25f && inactive.canvas.alpha==0);
  CloseHandle(client); frame();
}

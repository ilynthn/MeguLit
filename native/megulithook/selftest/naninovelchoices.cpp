// SPDX-License-Identifier: GPL-3.0-or-later
// Exercise the choice callbacks with an unboxed ChoiceState and a boxed
// LocalizableText. No Unity player, game files or game process are required.
#include <windows.h>
#include <cstdarg>
#include <cstddef>
#include <cstdio>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

static std::vector<std::wstring> records;
namespace Msg {
void Log(const char *, ...) {}
void Log(const wchar_t *format, ...) {
  wchar_t line[500];
  va_list args;
  va_start(args, format);
  vswprintf_s(line, format, args);
  va_end(args);
  records.emplace_back(line);
}
}
#include "../Il2cppDraw.h"
struct hook_context {
  uintptr_t args[8]{};
  uintptr_t &argof(int n) { return args[n]; }
};
struct TextBuffer {};
struct HookParam {
  uintptr_t address, user_value;
  unsigned type;
  void (*text_fun)(hook_context *, HookParam *, TextBuffer *, uintptr_t *);
};
enum { USING_STRING=1, CODEC_UTF16=2, NO_CONTEXT=4 };
static bool NewHook(HookParam, const char *) { return false; }
struct Strings {
  void *get_class_pointer(const char *, const char *, const char *, bool) { return nullptr; }
  std::optional<std::wstring_view> get_string(void *s) {
    if (!s) return {};
    return (const wchar_t *)s;
  }
} static runtime, *g_monoil2cpp=&runtime;
#include "../NaninovelChoices.h"

struct Localized { const wchar_t *value; };
struct Choice { const wchar_t *id; int other; Localized caption; };
static int getId, getSummary, toString, getPanel, panel, actor, unrelated;
static void *Invoke(void *method, void *self, void **args, void **) {
  if (method == &getId) return (void *)((Choice *)self)->id;
  if (method == &getSummary) return &((Choice *)self)->caption;
  if (method == &toString && !self) return (void *)((Localized *)*args)->value;
  if (method == &getPanel && self == &actor) return &panel;
  return nullptr;
}
static bool LayoutReplay(){
  using namespace NaninovelChoices;
  using namespace Geometry;
  struct Character {Vec3 lo,hi;float size;};
  struct Array {int length;Character data[2];};
  static Array array{2,{{{0,0,0},{21,24,0},24},{{23,0,0},{45,24,0},24}}};
  struct Info {int count;Array *array;};
  static Info info{2,&array};
  static Matrix matrix{{1,0,0,0,0,1,0,0,0,0,1,0,400,436,0,1}};
  static Rect rect{-20,-20,100,60};
  static int label,transform,canvas,overlayMode;
  static bool active=true;
  api.method=[](void *,const char *name,int)->void*{return (void*)name;};
  api.invoke=[](void *method,void *,void **,void **)->void*{
    const std::string name=(const char*)method;
    if(name=="get_text")return (void*)L"看守";
    if(name=="get_isActiveAndEnabled")return &active;
    if(name=="get_textInfo")return &info;
    if(name=="get_canvas"||name=="get_rootCanvas")return &canvas;
    if(name=="get_renderMode")return &overlayMode;
    if(name=="get_rect")return &rect;
    if(name=="get_transform"||name=="get_rectTransform")return &transform;
    if(name=="get_localToWorldMatrix")return &matrix;
    return nullptr;
  };
  meta.length=[](void *a){return (uint32_t)((Array*)a)->length;};
  arrayStart=offsetof(Array,data);stride=sizeof(Character);
  countAt=offsetof(Info,count);charsAt=offsetof(Info,array);blAt=offsetof(Character,lo);trAt=offsetof(Character,hi);sizeAt=offsetof(Character,size);
  Button entry{L"看守",{}};
  records.clear();
  if(!Report(&panel,L"a",entry,&actor,&label,1280,720)||records.size()!=1)return false;
  return records.front().find(L"\ta\t1280\t720\t380,244,480,304\t24\t0\t2\t400,260,421,284;423,260,445,284")!=std::wstring::npos;
}
int main() {
  using namespace NaninovelChoices;
  api.invoke=Invoke;
  api.unbox=[](void *box) { return box; };
  api.objectClass=[](void *obj) { return obj; };
  api.assignable=[](void *klass, void *other) { return klass == other; };
  panelClass=&panel; panelGetter=&getPanel; idGetter=&getId; summaryGetter=&getSummary; asString=&toString;
  stateSize=sizeof(Choice);
  auto observe=[](Event event, void *self, uintptr_t value, const Choice *choice=nullptr) {
    hook_context ctx{};
    ctx.argof(1)=(uintptr_t)self;
    ctx.argof(2)=value;
    if (choice) {
#ifdef _WIN64
      ctx.argof(2)=(uintptr_t)choice;
#else
      memcpy(&ctx.argof(2),choice,sizeof(*choice));
#endif
    }
    HookParam hp{}; hp.user_value=event;
    Observe(&ctx,&hp,nullptr,nullptr);
  };
  Choice a{L"a",1,{L"レイアを庇った"}}, b{L"b",2,{L"ただ見守った"}};
  observe(Add,&panel,0,&a); observe(Add,&panel,0,&b);
  observe(Visibility,&unrelated,0); observe(Remove,&panel,(uintptr_t)b.id);
  observe(Visibility,&panel,0); observe(Visibility,&panel,1); observe(Pick,&actor,0);
  wchar_t address[32]; swprintf_s(address,L"%p",&panel);
  const std::wstring id=address;
  const std::vector<std::wstring> expected={
    L"ToMe_NANICHOICE add\t"+id+L"\ta\tレイアを庇った", L"ToMe_NANICHOICE add\t"+id+L"\tb\tただ見守った",
    L"ToMe_NANICHOICE remove\t"+id+L"\tb", L"ToMe_NANICHOICE hide\t"+id, L"ToMe_NANICHOICE show\t"+id,
    L"ToMe_NANICHOICE clear\t"+id};
  if(records!=expected) { puts("FAIL Naninovel choice callback replay"); return 1; }
  if(!LayoutReplay()){puts("FAIL Naninovel button and TMP glyph projection");return 1;}
  puts("PASS Naninovel localized choice captions, remove, visibility and selection"); return 0;
}

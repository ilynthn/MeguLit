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
void Log(const char *format, ...) {
  char line[500];
  va_list args;
  va_start(args, format);
  vsprintf_s(line, format, args);
  va_end(args);
  records.emplace_back(line, line + strlen(line));
}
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
// The calling thread's il2cpp attachment. Upstream LunaHook (engines/unity/il2cpp.impl.cpp) wraps get_class_pointer in
// AutoThread: il2cpp_thread_attach, the lookup, il2cpp_thread_detach. A thread somebody else attached (NaninovelChoices'
// Install, Unity's main thread) is detached by it; Unity 6 then faults when that attachment ends again (魔法少女ノ魔女裁判).
static bool threadAttached=false;
struct Strings {
  void *(*resolve)(const char *)=nullptr;
  void *get_class_pointer(const char *, const char *, const char *name, bool) { threadAttached=false; return resolve?resolve(name):nullptr; }
  std::optional<std::wstring_view> get_string(void *s) {
    if (!s) return {};
    return (const wchar_t *)s;
  }
} static runtime, *g_monoil2cpp=&runtime;
static ULONGLONG replayTime;
#define GetTickCount64() replayTime
#include "../NaninovelChoices.h"
#undef GetTickCount64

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
// Catalog::Install runs inside NaninovelChoices::Install's il2cpp_thread_attach scope, which detaches when it ends: an
// inner detach makes that a second detach of the same thread (Unity 6: access violation in il2cpp_thread_detach, the Unity
// engine counted as not matched, generic kernel32/GDI hooks, the game stops responding).
extern "C" __declspec(dllexport) const void *il2cpp_field_get_type(void *) { return nullptr; }
// The plain il2cpp lookups (no attach, no detach), found in this program the way Install finds them in GameAssembly.dll
static int domain, assembly, image;
extern "C" __declspec(dllexport) const char *il2cpp_image_get_name(void *i) { return i == &image ? "Assembly-CSharp.dll" : nullptr; }
extern "C" __declspec(dllexport) void *il2cpp_class_from_name(void *i, const char *, const char *name) {
  return i == &image && runtime.resolve ? runtime.resolve(name) : nullptr;
}
static bool InstallKeepsAttachment() {
  using namespace NaninovelChoices::Geometry;
  static int tmp,info,character,canvas,camera,screen,gameObject,button,object,component,scroll,token;
  runtime.resolve=[](const char *name)->void*{
    static const struct {const char *name;void *klass;} known[]={{"TMP_Text",&tmp},{"TMP_TextInfo",&info},{"TMP_CharacterInfo",&character},
      {"Canvas",&canvas},{"Camera",&camera},{"Screen",&screen},{"GameObject",&gameObject},{"ChoiceHandlerButton",&button},
      {"Object",&object},{"Component",&component},{"ScrollRect",&scroll}};
    for(auto &k:known)if(!strcmp(k.name,name))return k.klass;
    return nullptr;
  };
  Classes classes("Elringus.Naninovel.Runtime"); // before the attachment, as in NaninovelChoices::Install
  meta.field=[](void *,const char *)->void*{return &token;};
  meta.offset=[](void *)->size_t{return 16;};
  meta.objectHeader=[]()->uint32_t{return 16;};
  meta.type=[](void *type)->const void*{return type;};
  meta.typeObject=[](const void *type){return const_cast<void*>(type);};
  Il2cppDraw::A.class_get_methods=[](void *,void **)->void*{return nullptr;};
  Il2cppDraw::A.domain_get=[]()->void*{return &domain;};
  Il2cppDraw::A.domain_get_assemblies=[](void *,size_t *n)->void**{static void *list[]={&assembly};*n=1;return list;};
  Il2cppDraw::A.assembly_get_image=[](void *a)->void*{return a==&assembly?&image:nullptr;};
  threadAttached=true;
  Catalog::Install(GetModuleHandleW(nullptr),classes);
  const bool kept=threadAttached;
  runtime.resolve=nullptr;
  printf("catalog install inside the il2cpp attachment: %s\n",kept?"still attached":"detached by a class lookup");
  return kept;
}
static bool LayoutReplay(){
  using namespace NaninovelChoices;
  using namespace Geometry;
  struct Character {Vec3 lo,hi;float size;int index,line;bool visible;};
  struct Array {int length;alignas(void*) Character data[2];};
  static Array array{2,{{{0,0,0},{21,24,0},24},{{23,0,0},{45,24,0},24}}};
  struct Info {int count;Array *array;};
  static Info info{2,&array};
  static Matrix matrix{{1,0,0,0,0,1,0,0,0,0,1,0,400,436,0,1}};
  static Rect rect{-20,-20,100,60};
  static int label,transform,canvas,overlayMode;
  static bool active=true;
  static int walks=0, reads=0, width=1280,height=720,btnType,lblType;
  struct Objects {int length;alignas(void*) void *item;};
  static int catalog,rule,fieldToken,selectable;
  struct Rule {void *description;};
  static Rule rulePage{&label};
  static Objects buttons{1,&actor}, labels{1,&label},roots{1,&catalog},pages{1,&rulePage};
  static_assert(offsetof(Objects,item)==offsetof(Array,data));
  meta.weak=[](void *p,bool){return reinterpret_cast<uintptr_t>(p);};
  meta.target=[](uintptr_t h){return reinterpret_cast<void*>(h);};
  meta.release=[](uintptr_t){};
  children=(void*)"children";stateGetter=(void*)"state";idGetter=(void*)"id";
  screenWidth=(void*)"width";screenHeight=(void*)"height";buttonType=&btnType;textType=&lblType;
  api.method=[](void *,const char *name,int)->void*{return (void*)name;};
  api.invoke=[](void *method,void *self,void **args,void **)->void*{
    const std::string name=(const char*)method;
    if(name=="get_text")return (void*)L"看守";
    if(name=="get_isActiveAndEnabled")return &active;
    if(name=="width")return &width;
    if(name=="height")return &height;
    if(name=="get_gameObject"||name=="state")return self;
    if(name=="id")return (void*)L"a";
    if(name=="catalogRoots")return &roots;
    if(name=="parent")return &catalog;
    if(name=="children"){
      if(*args==&rule)return &pages;
      if(*args==&selectable)return &buttons;
      if(*args==&btnType){++walks;return &buttons;}
      return &labels;
    }
    if(name=="get_textInfo"){++reads;return &info;}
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
  if(records.front().find(L"\ta\t1280\t720\t380,244,480,304\t24\t0\t2\t400,260,421,284;423,260,445,284")==std::wstring::npos)return false;
  records.clear();reads=0;enabled=true;
  Added(&panel,L"a",L"看守");
  for(replayTime=0;replayTime<=2000;replayTime+=16)Render(nullptr,nullptr,nullptr,nullptr);
  printf("stationary 2000ms: enumerations=%d glyph reads=%d layout reports=%zu\n",walks,reads,records.size());
  if(walks!=1||reads!=1||records.size()!=1)return false;
  matrix.m[12]+=30;
  replayTime+=100;
  Render(nullptr,nullptr,nullptr,nullptr);
  if(records.size()!=2||reads!=2||records.back().find(L"410,244,510,304")==std::wstring::npos)return false;
  // Scene changes may collect the panel without calling RemoveAllChoiceButtons.
  // Retire the caption on the wire, not just in the layout cache.
  auto target=meta.target;
  meta.target=[](uintptr_t h)->void*{return h==(uintptr_t)&panel?nullptr:reinterpret_cast<void*>(h);};
  wchar_t address[32];swprintf_s(address,L"%p",&panel);
  const std::wstring clear=L"ToMe_NANICHOICE clear\t"+std::wstring(address);
  records.clear();
  for(int i=0;i<2;++i){replayTime+=100;Render(nullptr,nullptr,nullptr,nullptr);}
  if(records!=std::vector<std::wstring>{clear}){puts("FAIL expired panel did not clear its captions exactly once");return false;}
  // An address can be reused before the next canvas callback. End the
  // old panel before the new add, even if its caption and id are unchanged.
  Added(&panel,L"a",L"看守");
  records.clear();
  Added(&panel,L"a",L"看守");
  if(records!=std::vector<std::wstring>{clear}){puts("FAIL panel reuse kept the expired caption");return false;}
  meta.target=target;
  replayTime+=100;Render(nullptr,nullptr,nullptr,nullptr);
  if(records.size()!=2||records.back().find(L"ToMe_NANICHOICE box\t")!=0)return false;
  Removed(&panel,L"");
  Catalog::lineAt=offsetof(Character,line);Catalog::indexAt=offsetof(Character,index);
  Catalog::visibleAt=offsetof(Character,visible);
  static Catalog::Page page{};
  Catalog::page=&page;Catalog::findRoots=(void*)"catalogRoots";
  strcpy_s(page.assembly,"Assembly-CSharp");strcpy_s(page.root,"WitchBookUi");strcpy_s(page.requests[0].selector,"RulePage._descriptionLabel");
  page.requests[0].length=2;wcscpy_s(page.requests[0].text,L"看守");
  runtime.resolve=[](const char *name)->void*{return !strcmp(name,"WitchBookUi")?&catalog:!strcmp(name,"RulePage")?&rule:nullptr;};
  meta.type=[](void *type)->const void*{return type;};meta.typeObject=[](const void *type){return const_cast<void*>(type);};
  meta.field=[](void *cls,const char *name)->void*{return cls==&rule&&!strcmp(name,"_descriptionLabel")?&fieldToken:nullptr;};
  meta.offset=[](void *)->size_t{return offsetof(Rule,description);};
  Catalog::fieldType=[](void *)->const void*{return &lblType;};
  api.klass=[](const void *type){return const_cast<void*>(type);};Catalog::tmpClass=&lblType;
  page.requests[0].generation=2;
  array.data[0].visible=array.data[1].visible=true;array.data[1].index=1;
  reads=0;records.clear();
  threadAttached=true; // Unity's main thread: the canvas callback must never end its il2cpp attachment
  for(replayTime=3000;replayTime<=5000;replayTime+=80)Catalog::Tick(replayTime);
  if(!threadAttached){puts("FAIL catalog canvas callback detached Unity's main thread from il2cpp");return false;}
  if(reads!=1||records.size()!=4||records[2]!=L"ToMe_NANICATALOG row 0 2 0 2 430 260 475 284")return false;
  for(int j=0;j<5;++j){matrix.m[12]+=2;replayTime+=80;Catalog::Tick(replayTime);}
  if(reads!=1)return false;
  Catalog::Tick(replayTime+160);
  printf("catalog stationary and scroll: glyph reads=%d reports=%zu\n",reads,records.size());
  if(reads!=2||records.size()!=7||records[5]!=L"ToMe_NANICATALOG row 0 2 0 2 440 260 485 284")return false;
  // With UnityEngine.UI.Selectable known, the report carries each active control under the catalog root.
  Catalog::getParent=(void*)"parent";Catalog::selectableType=&selectable;
  records.clear();matrix.m[12]+=2;replayTime+=240;Catalog::Tick(replayTime);Catalog::Tick(replayTime+160);
  printf("catalog controls: reports=%zu\n",records.size());
  if(records.size()!=4||records[2]!=L"ToMe_NANICATALOG control 0 2 422 244 522 304"||records[3].rfind(L"ToMe_NANICATALOG end 0 2 ",0))return false;
  // A click-catching backdrop over most of the screen is not reported.
  rect={-400,-436,1280,720};
  records.clear();matrix.m[12]-=2;replayTime+=480;Catalog::Tick(replayTime);Catalog::Tick(replayTime+160);
  rect={-20,-20,100,60};
  return records.size()==3&&!records[2].rfind(L"ToMe_NANICATALOG end 0 2 ",0);
}
int main() {
  using namespace NaninovelChoices;
  if(!InstallKeepsAttachment()){puts("FAIL Naninovel catalog install detached the attached il2cpp thread");return 1;}
  api.invoke=Invoke;
  api.unbox=[](void *box) { return box; };
  api.objectClass=[](void *obj) { return obj; };
  api.assignable=[](void *klass, void *other) { return klass == other; };
  api.name=[](void *) { return "Overlay"; };
  api.space=[](void *) { return "UI"; };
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
  wchar_t otherAddress[32]; swprintf_s(otherAddress,L"%p",&unrelated);
  const std::wstring id=address;
  const std::vector<std::wstring> expected={
    L"ToMe_NANICHOICE add\t"+id+L"\ta\tレイアを庇った", L"ToMe_NANICHOICE add\t"+id+L"\tb\tただ見守った",
    L"ToMe_NANIUI "+std::wstring(otherAddress)+L"\tUI.Overlay\t0",
    L"ToMe_NANICHOICE remove\t"+id+L"\tb", L"ToMe_NANICHOICE hide\t"+id, L"ToMe_NANICHOICE show\t"+id,
    L"ToMe_NANICHOICE clear\t"+id};
  if(records!=expected) { puts("FAIL Naninovel choice callback replay"); return 1; }
  if(!LayoutReplay()){puts("FAIL Naninovel button and TMP glyph projection");return 1;}
  puts("PASS Naninovel localized choice captions, remove, visibility and selection"); return 0;
}

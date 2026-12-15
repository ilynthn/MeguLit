// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
#include <algorithm>
#include <cmath>
#include <map>

namespace NaninovelChoices::Geometry {
/* Upstream get_class_pointer attaches the calling thread to il2cpp and detaches it when it returns (AutoThread in
   engines/unity/il2cpp.impl.cpp). Only for the hook's own thread outside NaninovelChoices::Install's attachment: every class
   Geometry and Catalog need is looked up here, in Classes, before that attachment. Inside it, and on Unity's main thread
   (the canvas callback), Catalog::Lookup reads the class without touching the thread's attachment. */
static void *Class(const char *assembly,const char *ns,const char *name) {
  return g_monoil2cpp->get_class_pointer(assembly,ns,name,true);
}
struct Classes {
  void *button,*backlog, *tmp=Class("Unity.TextMeshPro","TMPro","TMP_Text"),
       *info=Class("Unity.TextMeshPro","TMPro","TMP_TextInfo"),
       *character=Class("Unity.TextMeshPro","TMPro","TMP_CharacterInfo"),
       *canvas=Class("UnityEngine.UIModule","UnityEngine","Canvas"),
       *camera=Class("UnityEngine.CoreModule","UnityEngine","Camera"),
       *screen=Class("UnityEngine.CoreModule","UnityEngine","Screen"),
       *gameObject=Class("UnityEngine.CoreModule","UnityEngine","GameObject"),
       *object=Class("UnityEngine.CoreModule","UnityEngine","Object"),
       *component=Class("UnityEngine.CoreModule","UnityEngine","Component"),
       *scroll=Class("UnityEngine.UI","UnityEngine.UI","ScrollRect"),
       *selectable=Class("UnityEngine.UI","UnityEngine.UI","Selectable");
  explicit Classes(const char *assembly):button(Class(assembly,"Naninovel.UI","ChoiceHandlerButton")), backlog(Class(assembly,"Naninovel.UI","BacklogMessageUI")) {}
};
static struct {
  const void *(*type)(void *);
  void *(*typeObject)(const void *);
  void *(*field)(void *,const char *);
  size_t (*offset)(void *);
  uintptr_t (*weak)(void *,bool);
  void *(*target)(uintptr_t);
  void (*release)(uintptr_t);
  uint32_t (*length)(void *);
  uint32_t (*arrayHeader)(), (*objectHeader)();
} meta{};
static void *buttonType,*textType,*children,*screenWidth,*screenHeight,*mainCamera,*stateGetter;
static size_t arrayStart, stride, countAt, charsAt, blAt, trAt, sizeAt;
struct Vec3 {float x,y,z;};
struct Vec2 {float x,y;};
struct Rect {float x,y,w,h;};
struct Box {int l,t,r,b;};
static std::wstring Numbers(Box b) {
  return std::to_wstring(b.l)+L","+std::to_wstring(b.t)+L","+std::to_wstring(b.r)+L","+std::to_wstring(b.b);
}
template<class T> static T Read(void *p,size_t off){return *reinterpret_cast<T*>((char*)p+off);}
static void *Property(void *self,const char *name,int argc=0,void **args=nullptr){
  if(!self)return nullptr;
  void *method=api.method(api.objectClass(self),name,argc);
  return method?Call(method,self,args):nullptr;
}
template<class T> static T Value(void *boxed){return boxed?*static_cast<T*>(api.unbox(boxed)):T{};}

struct Vec4 {float x,y,z,w;};
struct Layout {
  float buttonMatrix[16],textMatrix[16];
  Rect bounds,textBounds;
  bool active;
  bool operator==(const Layout &o) const {
    return active==o.active && !memcmp(buttonMatrix,o.buttonMatrix,sizeof buttonMatrix)
      && !memcmp(textMatrix,o.textMatrix,sizeof textMatrix) && !memcmp(&bounds,&o.bounds,sizeof bounds)
      && !memcmp(&textBounds,&o.textBounds,sizeof textBounds);
  }
};
struct Button {
  std::wstring text,signature;
  uintptr_t button=0,label=0;
  Layout layout{};
  bool placeable=false;
  void forget(){
    if(button)meta.release(button);
    if(label)meta.release(label);
    button=label=0;
  }
};
struct Panel {
  uintptr_t handle=0;
  bool visible=true,dirty=true;
  int width=0,height=0,childCount=-1;
  std::map<std::wstring,Button> buttons;
};
static std::map<void*,Panel> panels; // All panel events and canvas callbacks run on the Unity UI thread.
// UnityEngine.cpp: told each label whose place was reported (draw.unityChoiceHide draws it at alpha 0, Il2cppUiHide.h ChoiceLabel)
static void (*LabelPlaced)(void *label,void *panel,const std::wstring &id,const std::wstring &caption)=nullptr;
static bool enabled;
// A collected panel can no longer send the normal remove/clear callbacks.
// Its old address is only an identifier here, never dereference it.
static void Retire(void *key){
  Removed(key,{});
  Msg::Log(L"ToMe_NANICHOICE clear\t%p",key);
}
static void Added(void *self,const std::wstring &id,const std::wstring &text){
  if(!enabled)return;
  auto old=panels.find(self);
  if(old!=panels.end()&&old->second.handle&&!meta.target(old->second.handle))Retire(self);
  auto &p=panels[self];
  if(!p.handle)p.handle=meta.weak(self,false);
  if(!p.handle){panels.erase(self);return;}
  auto &entry=p.buttons[id];
  if(entry.text==text)return;
  entry.forget();entry={text,{}};p.dirty=true;
}
static void Removed(void *self,const std::wstring &id){
  auto it=panels.find(self);
  if(it==panels.end())return;
  auto &p=it->second;
  auto b=p.buttons.find(id);
  if(b!=p.buttons.end()){b->second.forget();p.buttons.erase(b);p.dirty=true;}
  if(id.empty()||p.buttons.empty()){
    for(auto &entry:p.buttons)entry.second.forget();
    meta.release(p.handle);panels.erase(it);
  }
}
static void Visible(void *self,bool visible){
  auto it=panels.find(self);
  if(it==panels.end()||it->second.visible==visible)return;
  it->second.visible=visible;it->second.dirty=true;
  for(auto &entry:it->second.buttons)entry.second.signature.clear();
}
static std::vector<void*> Children(void *object,void *type){
  std::vector<void*> result;
  void *gameObject=Property(object,"get_gameObject");
  void *array=gameObject?Call(children,gameObject,&type):nullptr;
  if(array){
    auto entries=(void**)((char*)array+arrayStart);
    result.assign(entries,entries+meta.length(array));
  }
  return result;
}
struct Matrix {
  float m[16]; // Unity Matrix4x4 is column-major.
  Vec4 apply(Vec4 p) const {
    auto row=[&](int i){return m[i]*p.x+m[i+4]*p.y+m[i+8]*p.z+m[i+12]*p.w;};
    return {row(0),row(1),row(2),row(3)};
  }
};
struct Projection {
  int height;bool camera;Matrix view,projection;Rect viewport;
  Vec2 point(const Matrix &transform,Vec3 local) const {
    Vec4 p=transform.apply({local.x,local.y,local.z,1});
    if(!camera)return {p.x,height-p.y};
    p=projection.apply(view.apply(p));
    return {viewport.x+(1+p.x/p.w)*viewport.w/2,height-(viewport.y+(1+p.y/p.w)*viewport.h/2)};
  }
  Box box(const Matrix &transform,Vec3 lo,Vec3 hi) const {
    auto a=point(transform,lo),b=point(transform,hi);
    auto c=point(transform,{lo.x,hi.y,lo.z}),d=point(transform,{hi.x,lo.y,lo.z});
    return {(int)std::round((std::min)({a.x,b.x,c.x,d.x})),(int)std::round((std::min)({a.y,b.y,c.y,d.y})),
            (int)std::round((std::max)({a.x,b.x,c.x,d.x})),(int)std::round((std::max)({a.y,b.y,c.y,d.y}))};
  }
};
static Projection ProjectLabel(void *label,int sh){
  void *canvas=Property(Property(label,"get_canvas"),"get_rootCanvas");
  const int mode=Value<int>(Property(canvas,"get_renderMode"));
  void *camera=mode?Property(canvas,"get_worldCamera"):nullptr;
  if(mode==2&&!camera&&mainCamera)camera=Call(mainCamera,nullptr);
  Projection projection{sh,camera!=nullptr};
  if(camera){
    projection.view=Value<Matrix>(Property(camera,"get_worldToCameraMatrix"));
    projection.projection=Value<Matrix>(Property(camera,"get_projectionMatrix"));
    projection.viewport=Value<Rect>(Property(camera,"get_pixelRect"));
  }
  return projection;
}
static Box GlyphBox(const Projection &projection,const Matrix &transform,char *ch){
  return projection.box(transform,Read<Vec3>(ch,blAt),Read<Vec3>(ch,trAt));
}
static bool Report(void *panel,const std::wstring &id,Button &entry,void *button,void *label,int sw,int sh){
  if(!Value<bool>(Property(label,"get_isActiveAndEnabled"))||Field(Property(label,"get_text"),320)!=entry.text)return false;
  void *info=Property(label,"get_textInfo");
  if(!info)return false;
  int count=Read<int>(info,countAt);
  void *chars=Read<void*>(info,charsAt);
  if(!chars||count<=0||count>320||(unsigned)count>meta.length(chars))return false;
  auto projection=ProjectLabel(label,sh);
  void *rt=Property(label,"get_rectTransform"),*buttonRt=Property(button,"get_transform");
  Rect rect=Value<Rect>(Property(buttonRt,"get_rect"));
  Matrix buttonMatrix=Value<Matrix>(Property(buttonRt,"get_localToWorldMatrix"));
  Matrix textMatrix=Value<Matrix>(Property(rt,"get_localToWorldMatrix"));
  Box bounds=projection.box(buttonMatrix,{rect.x,rect.y,0},{rect.x+rect.w,rect.y+rect.h,0});
  if(bounds.r<=bounds.l||bounds.b<=bounds.t)return false;
  std::vector<std::wstring> glyphs;
  char *first=(char*)chars+arrayStart;
  float font=Read<float>(first,sizeAt);
  Box em=projection.box(textMatrix,{0,0,0},{0,font,0});
  int size=em.b-em.t;
  if(size<=0)return false;
  bool hasInk=false;
  entry.placeable=count<=200&&bounds.l>=0&&bounds.t>=0&&bounds.r<=sw&&bounds.b<=sh;
  for(int i=0;i<count;++i){
    char *ch=first+i*stride;
    Box b=GlyphBox(projection,textMatrix,ch);
    if(b.r<=b.l||b.b<=b.t||b.l<0||b.t<0||b.r>sw||b.b>sh) entry.placeable=false;
    glyphs.push_back(Numbers(b));
    hasInk|=b.r>b.l&&b.b>b.t;
  }
  if(!hasInk)return false;
  // LunaHost's wide log holds 499 characters. Each chunk forms part of one
  // frame; the reader receives the new layout only after the last glyph.
  const std::wstring layout=std::to_wstring(sw)+L"\t"+std::to_wstring(sh)+L"\t"+Numbers(bounds)+L"\t"+std::to_wstring(size);
  std::wstring signature=layout;
  for(auto &g:glyphs)signature+=L";"+g;
  if(entry.signature==signature)return true;
  for(int i=0;i<count;){
    int start=i;std::wstring chunk=glyphs[i++];
    while(i<count&&chunk.size()+glyphs[i].size()<290)chunk+=L";"+glyphs[i++];
    Msg::Log(L"ToMe_NANICHOICE box\t%p\t%ls\t%ls\t%d\t%d\t%ls",panel,id.c_str(),layout.c_str(),start,count,chunk.c_str());
  }
  entry.signature=signature;
  return true;
}
static Layout Placement(void *button,void *label){
  void *rt=Property(button,"get_transform"),*text=Property(label,"get_rectTransform");
  Layout layout{};
  auto bm=Value<Matrix>(Property(rt,"get_localToWorldMatrix"));
  auto tm=Value<Matrix>(Property(text,"get_localToWorldMatrix"));
  memcpy(layout.buttonMatrix,bm.m,sizeof bm.m);memcpy(layout.textMatrix,tm.m,sizeof tm.m);
  layout.bounds=Value<Rect>(Property(rt,"get_rect"));
  layout.textBounds=Value<Rect>(Property(text,"get_rect"));
  layout.active=Value<bool>(Property(label,"get_isActiveAndEnabled"));
  return layout;
}
#include "NaninovelCatalogGeometry.h"
#include "NaninovelBacklogGeometry.h"
static void Render(hook_context *,HookParam *,TextBuffer *,uintptr_t *){
  // Unity invokes this for every canvas render. Sample only transform values
  // on the existing cadence. A stationary panel never walks children or glyphs.
  static ULONGLONG nextCheck;
  auto now=GetTickCount64();if(now<nextCheck)return;
  nextCheck=now+80;
  Catalog::Tick(now);
  Backlog::Tick(now);
  if(panels.empty())return;
  int sw=Value<int>(Call(screenWidth,nullptr)),sh=Value<int>(Call(screenHeight,nullptr));
  if(sw<=0||sh<=0)return;
  for(auto it=panels.begin();it!=panels.end();){
    auto &p=it->second;void *self=meta.target(p.handle);auto key=(it++)->first;
    if(!self){Retire(key);continue;}
    if(!p.visible)continue;
    int n=Value<int>(Property(Property(self,"get_transform"),"get_childCount"));
    bool discover=p.dirty||p.childCount!=n;
    bool resized=p.width!=sw||p.height!=sh;
    p.width=sw;p.height=sh;p.childCount=n;p.dirty=false;
    if(discover){
      for(auto &item:p.buttons)item.second.forget();
      for(void *button:Children(self,buttonType)){
        void *state=Call(stateGetter,button);
        if(!state)continue;
        auto id=Field(Call(idGetter,api.unbox(state)),80);
        auto item=p.buttons.find(id);
        if(item==p.buttons.end())continue;
        for(void *label:Children(button,textType)){
          if(Field(Property(label,"get_text"),320)!=item->second.text)continue;
          item->second.button=meta.weak(button,false);item->second.label=meta.weak(label,false);break;
        }
      }
    }
    for(auto &item:p.buttons){
      auto &entry=item.second;
      void *button=entry.button?meta.target(entry.button):nullptr;
      void *label=entry.label?meta.target(entry.label):nullptr;
      if(button&&label){
        auto layout=Placement(button,label);
        if(!discover&&!resized&&layout==entry.layout){if(layout.active&&entry.placeable&&!entry.signature.empty()&&LabelPlaced)LabelPlaced(label,self,item.first,entry.text);continue;}
        entry.layout=layout;
        if(layout.active&&Report(self,item.first,entry,button,label,sw,sh)){if(entry.placeable&&LabelPlaced)LabelPlaced(label,self,item.first,entry.text);continue;}
      }
      if(!entry.signature.empty()){
        entry.signature.clear();
        Msg::Log(L"ToMe_NANICHOICE lost\t%p\t%ls",self,item.first.c_str());
      }
    }
  }
}
static void Install(HMODULE module,const Classes &c){
  if(!c.button||!c.tmp||!c.info||!c.character||!c.canvas||!c.camera||!c.screen||!c.gameObject)return;
  using Il2cppDraw::Get;
  if(!Get(module,"il2cpp_class_get_type",meta.type)||!Get(module,"il2cpp_type_get_object",meta.typeObject)||
     !Get(module,"il2cpp_class_get_field_from_name",meta.field)||!Get(module,"il2cpp_field_get_offset",meta.offset)||
     !Get(module,"il2cpp_gchandle_new_weakref",meta.weak)||!Get(module,"il2cpp_gchandle_get_target",meta.target)||
     !Get(module,"il2cpp_gchandle_free",meta.release)||!Get(module,"il2cpp_array_length",meta.length)||
     !Get(module,"il2cpp_array_object_header_size",meta.arrayHeader)||!Get(module,"il2cpp_object_header_size",meta.objectHeader))return;
  arrayStart=meta.arrayHeader();
  unsigned alignment=0;stride=api.valueSize(c.character,&alignment);
  auto offset=[&](void *cls,const char *name,size_t &out){
    void *f=meta.field(cls,name);if(!f)return false;
    out=meta.offset(f)-(cls==c.character?meta.objectHeader():0);
    return true;
  };
  if(!offset(c.info,"characterCount",countAt)||!offset(c.info,"characterInfo",charsAt)||
     !offset(c.character,"bottomLeft",blAt)||!offset(c.character,"topRight",trAt)||!offset(c.character,"pointSize",sizeAt))return;
  void *iter=nullptr;
  while(void *m=Il2cppDraw::A.class_get_methods(c.gameObject,&iter)){
    if(!strcmp(Il2cppDraw::A.method_get_name(m),"GetComponentsInChildren")&&api.paramCount(m)==1&&
       Is(api.klass(api.param(m,0)),"System","Type")){children=m;break;}
  }
  screenWidth=api.method(c.screen,"get_width",0);screenHeight=api.method(c.screen,"get_height",0);
  stateGetter=Find(c.button,"get_ChoiceState",nullptr,stateClass);
  mainCamera=api.method(c.camera,"get_main",0);
  auto render=api.method(c.canvas,"SendWillRenderCanvases",0);
  if(!children||!render||!stateGetter||!screenWidth||!screenHeight)return;
  buttonType=meta.typeObject(meta.type(c.button));textType=meta.typeObject(meta.type(c.tmp));
  Catalog::Install(module,c);
  Backlog::Install(c.backlog,c);
  HookParam hp{};hp.address=*(uintptr_t*)render;hp.text_fun=Render;hp.type=USING_STRING|CODEC_UTF16|NO_CONTEXT;
  enabled=hp.address&&NewHook(hp,"Naninovel:ChoiceCanvasLayout");
}
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Included inside NaninovelChoices::Geometry. The bridge publishes only approved
// field text; the canvas callback matches a live TMP label under the catalog root.
namespace Catalog {
struct Request { volatile LONG generation; int length; wchar_t text[4002]; char selector[96]; };
struct Page { char assembly[64],space[64],root[64]; Request requests[4]; };
static_assert(sizeof(Request)==8108);
static const Page *page;
static void *findRoots,*getParent,*scrollType,*selectableType,*rootType,*tmpClass;
static const void *(*fieldType)(void*);
static const char *(*imageName)(void*);
static void *(*classFromName)(void*,const char*,const char*);
static size_t lineAt,indexAt,visibleAt;
struct FieldState {
  int generation=0,sw=0,sh=0;
  uintptr_t label=0,viewport=0;
  Matrix matrix{},clipMatrix{};
  Rect clip{};
  ULONGLONG moved=0;
  std::wstring text;
  void release(){
    if(label)meta.release(label);
    if(viewport)meta.release(viewport);
    label=viewport=0;
  }
};
static FieldState fields[4];
static void *TypeMethod(void *cls,const char *name){
  if(!cls)return nullptr;
  void *iter=nullptr;
  while(void *m=Il2cppDraw::A.class_get_methods(cls,&iter))
    if(!strcmp(Il2cppDraw::A.method_get_name(m),name)&&api.paramCount(m)==1&&
       Is(api.klass(api.param(m,0)),"System","Type"))return m;
  return nullptr;
}
// A class of the page's assembly, by the il2cpp API alone: no thread attach or detach (see Class, NaninovelChoiceGeometry.h)
static void *Lookup(const char *assembly,const char *ns,const char *name){
  void *domain=Il2cppDraw::A.domain_get?Il2cppDraw::A.domain_get():nullptr;
  if(!domain||!imageName||!classFromName)return nullptr;
  size_t n=0;void **assemblies=Il2cppDraw::A.domain_get_assemblies(domain,&n);
  const size_t length=strlen(assembly);
  for(size_t i=0;assemblies&&i<n;i++){
    void *image=Il2cppDraw::A.assembly_get_image(assemblies[i]);
    const char *file=image?imageName(image):nullptr;
    if(!file||_strnicmp(file,assembly,length)||(file[length]&&_stricmp(file+length,".dll")))continue;
    return classFromName(image,ns,name);
  }
  return nullptr;
}
static void Install(HMODULE module,const Classes &c){
  if(!Il2cppDraw::Get(module,"il2cpp_field_get_type",fieldType)||!Il2cppDraw::Get(module,"il2cpp_image_get_name",imageName)||
     !Il2cppDraw::Get(module,"il2cpp_class_from_name",classFromName))return;
  tmpClass=c.tmp;
  auto line=meta.field(c.character,"lineNumber"),index=meta.field(c.character,"index"),visible=meta.field(c.character,"isVisible");
  if(!line||!index||!visible)return;
  lineAt=meta.offset(line)-meta.objectHeader();indexAt=meta.offset(index)-meta.objectHeader();
  visibleAt=meta.offset(visible)-meta.objectHeader();
  findRoots=TypeMethod(c.object,"FindObjectsOfType");
  getParent=TypeMethod(c.component,"GetComponentInParent");
  if(c.scroll)scrollType=meta.typeObject(meta.type(c.scroll));
  if(c.selectable)selectableType=meta.typeObject(meta.type(c.selectable));
}
static void *FindLabel(void *roots,const std::wstring &text,const std::string &selector){
  if(!roots)return nullptr;
  auto dot=selector.find('.');
  if(dot==std::string::npos)return nullptr;
  auto cls=Lookup(page->assembly,page->space,selector.substr(0,dot).c_str());
  auto field=cls?meta.field(cls,selector.c_str()+dot+1):nullptr;
  if(!field||!api.assignable(tmpClass,api.klass(fieldType(field))))return nullptr;
  auto ownerType=meta.typeObject(meta.type(cls));
  void *match=nullptr;
  auto list=(void**)((char*)roots+arrayStart);
  for(unsigned j=0;j<meta.length(roots);++j)for(void *owner:Children(list[j],ownerType)){
    void *label=Read<void*>(owner,meta.offset(field));
    if(!Value<bool>(Property(label,"get_isActiveAndEnabled")))continue;
    auto value=g_monoil2cpp->get_string(Property(label,"get_text"));
    if(!value||*value!=text)continue;
    if(match&&match!=label)return nullptr; // An ambiguous duplicate belongs to the OCR fallback.
    match=label;
  }
  return match;
}
struct Line {int start,end; Box box;bool ink;};
static void Report(int slot,FieldState &f,void *label){
  auto info=Property(label,"get_textInfo");
  auto chars=info?Read<void*>(info,charsAt):nullptr;
  int count=info?Read<int>(info,countAt):0;
  if(!chars||count<=0||(unsigned)count>meta.length(chars)){
    Msg::Log("ToMe_NANICATALOG miss %d %d",slot,f.generation);return;
  }
  auto projection=ProjectLabel(label,f.sh);
  Box view{0,0,f.sw,f.sh};
  if(f.viewport)view=projection.box(f.clipMatrix,{f.clip.x,f.clip.y,0},{f.clip.x+f.clip.w,f.clip.y+f.clip.h,0});
  std::map<int,Line> rows;
  auto first=(char*)chars+arrayStart;
  for(int i=0;i<count;++i){
    char *ch=first+i*stride;
    int start=Read<int>(ch,indexAt);
    if(start<0||start>=(int)f.text.size())continue;
    int end=i+1<count?Read<int>(ch+stride,indexAt):(int)f.text.size();
    if(end<=start||end>(int)f.text.size())continue;
    auto &line=rows[Read<int>(ch,lineAt)];
    if(!line.end)line.start=start;
    line.end=end;
    if(!Read<bool>(ch,visibleAt))continue;
    auto box=GlyphBox(projection,f.matrix,ch);
    if(!line.ink){line.box=box;line.ink=true;}
    else{
      line.box.l=(std::min)(line.box.l,box.l);line.box.t=(std::min)(line.box.t,box.t);
      line.box.r=(std::max)(line.box.r,box.r);line.box.b=(std::max)(line.box.b,box.b);
    }
  }
  int visible=0;
  for(const auto &entry:rows)if(entry.second.ink)++visible;
  if(!visible){Msg::Log("ToMe_NANICATALOG miss %d %d",slot,f.generation);return;}
  Msg::Log("ToMe_NANICATALOG begin %d %d",slot,f.generation);
  for(auto &entry:rows){
    auto &r=entry.second;
    if(r.ink)Msg::Log("ToMe_NANICATALOG row %d %d %d %d %d %d %d %d",slot,f.generation,r.start,r.end,r.box.l,r.box.t,r.box.r,r.box.b);
  }
  // Buttons, tabs and scrollbars of the open catalog: the reader keeps its own text off them.
  void *root=getParent&&rootType&&selectableType?Call(getParent,label,&rootType):nullptr;
  int controls=0;
  if(root)for(void *control:Children(root,selectableType)){
    if(controls==48)break;
    if(!Value<bool>(Property(control,"get_isActiveAndEnabled")))continue;
    void *transform=Property(control,"get_transform");
    auto rect=Value<Rect>(Property(transform,"get_rect"));
    if(rect.w<=0||rect.h<=0)continue;
    auto box=projection.box(Value<Matrix>(Property(transform,"get_localToWorldMatrix")),{rect.x,rect.y,0},{rect.x+rect.w,rect.y+rect.h,0});
    box.l=(std::max)(box.l,0);box.t=(std::max)(box.t,0);box.r=(std::min)(box.r,f.sw);box.b=(std::min)(box.b,f.sh);
    // A control over most of the screen is a backdrop that takes clicks, not a button.
    if(box.r<=box.l||box.b<=box.t||2LL*(box.r-box.l)*(box.b-box.t)>(long long)f.sw*f.sh)continue;
    Msg::Log("ToMe_NANICATALOG control %d %d %d %d %d %d",slot,f.generation,box.l,box.t,box.r,box.b);++controls;
  }
  Msg::Log("ToMe_NANICATALOG end %d %d %d %d %d %d %d %d %d",slot,f.generation,f.sw,f.sh,view.l,view.t,view.r,view.b,visible);
}
static void Tick(ULONGLONG now){
  if(!findRoots)return;
  if(!page){
    static ULONGLONG nextOpen=0;
    if(now<nextOpen)return;
    nextOpen=now+1000;
    auto name=L"Local\\MeguLitCatalog-"+std::to_wstring(GetCurrentProcessId());
    HANDLE file=OpenFileMappingW(FILE_MAP_READ,FALSE,name.c_str());
    if(!file)return;
    page=(const Page*)MapViewOfFile(file,FILE_MAP_READ,0,0,sizeof(Page));CloseHandle(file);
    if(!page)return;
  }
  void *roots=nullptr;bool searched=false;
  for(int i=0;i<4;i++){
    auto &f=fields[i];const auto &request=page->requests[i];int gen=request.generation;
    if(gen&1)continue;
    bool changed=gen!=f.generation;
    if(changed){
      f.release();f=FieldState{};
      if(!gen)continue;
      MemoryBarrier();
      int length=request.length;
      if(length<=0||length>4000)continue;
      f.text.assign(request.text,length);
      std::string selector=request.selector;
      MemoryBarrier();
      if(request.generation!=gen)continue;
      f.generation=gen;
      Msg::Log("ToMe_NANICATALOG accepted %d %d",i,gen);
      if(!searched){
        if(!rootType){auto cls=Lookup(page->assembly,page->space,page->root);if(cls)rootType=meta.typeObject(meta.type(cls));}
        if(rootType)roots=Call(findRoots,nullptr,&rootType);
        searched=true;
      }
      void *label=FindLabel(roots,f.text,selector);
      if(!label){Msg::Log("ToMe_NANICATALOG miss %d %d",i,gen);continue;}
      f.label=meta.weak(label,false);
      if(getParent&&scrollType){
        void *scroll=Call(getParent,label,&scrollType);
        void *view=Property(scroll,"get_viewport");
        if(!view&&scroll)view=Property(scroll,"get_transform");
        if(view)f.viewport=meta.weak(view,false);
      }
    }
    if(!f.label)continue;
    void *label=meta.target(f.label);
    if(!label||!Value<bool>(Property(label,"get_isActiveAndEnabled"))){
      if(f.sw&&f.sh){
        Msg::Log("ToMe_NANICATALOG begin %d %d",i,gen);
        Msg::Log("ToMe_NANICATALOG lost %d %d %d %d 0 0 %d %d 0",i,gen,f.sw,f.sh,f.sw,f.sh);
      }
      f.release();continue;
    }
    auto matrix=Value<Matrix>(Property(Property(label,"get_rectTransform"),"get_localToWorldMatrix"));
    void *vp=f.viewport?meta.target(f.viewport):nullptr;
    auto clipMatrix=Value<Matrix>(Property(vp,"get_localToWorldMatrix"));
    auto clip=Value<Rect>(Property(vp,"get_rect"));
    int sw=Value<int>(Call(screenWidth,nullptr)),sh=Value<int>(Call(screenHeight,nullptr));
    if(sw<=0||sh<=0)continue;
    if(changed||memcmp(&matrix,&f.matrix,sizeof matrix)||memcmp(&clipMatrix,&f.clipMatrix,sizeof clipMatrix)||
       memcmp(&clip,&f.clip,sizeof clip)||sw!=f.sw||sh!=f.sh){
      f.matrix=matrix;f.clipMatrix=clipMatrix;f.clip=clip;f.sw=sw;f.sh=sh;f.moved=now;
    }
    // Wait for layout and inertial scrolling to settle before walking characterInfo.
    if(f.moved&&now-f.moved>=100){f.moved=0;Report(i,f,label);}
  }
}
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Inside NaninovelChoices::Geometry. Read only TMP targets the backlog row itself binds to its text events.
namespace Backlog {
static bool (*asked)() = nullptr;
static bool (*cover)(void *) = nullptr;
static void (*retain)(const std::vector<void *> &) = nullptr;
static void *rowType;
static size_t characterAt;
static std::vector<uintptr_t> owners;
static std::vector<std::wstring> previous;
static ULONGLONG nextDiscovery;
static unsigned generation;

static void ForgetOwners() {
  for (auto handle : owners) meta.release(handle);
  owners.clear();
}
static void Discover(ULONGLONG now) {
  if (now < nextDiscovery) return;
  nextDiscovery=now+450;
  ForgetOwners();
  auto array=Call(Catalog::findRoots,nullptr,&rowType);
  if (!array) return;
  auto list=(void **)((char *)array+arrayStart);
  for (unsigned i=0;i<meta.length(array)&&owners.size()<80;i++)
    if (list[i]) owners.push_back(meta.weak(list[i],false));
}
static void *FieldObject(void *owner,const char *name) {
  auto field=meta.field(api.objectClass(owner),name);
  return field?Read<void *>(owner,meta.offset(field)):nullptr;
}
static void AddTarget(std::vector<void *> &labels,void *label) {
  if (label&&api.assignable(Catalog::tmpClass,api.objectClass(label))&&
      std::find(labels.begin(),labels.end(),label)==labels.end()) labels.push_back(label);
}
static void EventLabels(std::vector<void *> &labels,void *event) {
  int count=Value<int>(Property(event,"GetPersistentEventCount"));
  for (int i=0;i<count&&i<16;i++) {
    void *arg=&i;
    auto method=Property(event,"GetPersistentMethodName",1,&arg);
    if (!method) continue;
    auto name=Field(method,32);
    if (name==L"set_text") AddTarget(labels,Property(event,"GetPersistentTarget",1,&arg));
  }
}
struct Row { std::wstring text,rects; };
static bool Measure(void *label,int sw,int sh,std::vector<std::wstring> &out) {
  if (!Value<bool>(Property(label,"get_isActiveAndEnabled"))) return false;
  auto renderer=Property(label,"get_canvasRenderer");
  if (Value<float>(Property(renderer,"GetInheritedAlpha"))<0.99f||Value<bool>(Property(renderer,"get_cull"))) return false;
  auto scroll=Call(Catalog::getParent,label,&Catalog::scrollType);
  auto viewport=Property(scroll,"get_viewport");
  if (!viewport) return false;
  auto projection=ProjectLabel(label,sh);
  auto matrix=Value<Matrix>(Property(Property(label,"get_rectTransform"),"get_localToWorldMatrix"));
  auto vm=Value<Matrix>(Property(viewport,"get_localToWorldMatrix"));
  auto vr=Value<Rect>(Property(viewport,"get_rect"));
  Box clip=projection.box(vm,{vr.x,vr.y,0},{vr.x+vr.w,vr.y+vr.h,0});
  auto info=Property(label,"get_textInfo");
  auto chars=info?Read<void *>(info,charsAt):nullptr;
  int count=info?Read<int>(info,countAt):0;
  if (!chars||count<=0||count>200||(unsigned)count>meta.length(chars)) return false;
  auto value=Property(label,"get_text");
  if (!value) return false;
  auto raw=Field(value,400);
  if (raw.empty()) return false;
  std::wstring visible,plain;
  bool tag=false;
  for (auto ch:raw) {
    if (ch==L'<') tag=true;
    else if (ch==L'>') tag=false;
    else if (!tag&&ch>L' '&&ch!=L'\u3000') plain+=ch;
  }
  std::map<int,Row> rows;
  for(int i=0;i<count;i++) {
    char *ch=(char *)chars+arrayStart+i*stride;
    if(!Read<bool>(ch,Catalog::visibleAt)) continue;
    wchar_t c=Read<wchar_t>(ch,characterAt);
    if(c<=L' '||c==L'\u3000') continue;
    if(c>=0xd800&&c<=0xdfff) return false;
    auto b=GlyphBox(projection,matrix,ch);
    if(b.l<0||b.t<0||b.r>sw||b.b>sh||b.r<=b.l||b.b<=b.t||
       b.l<clip.l||b.t<clip.t||b.r>clip.r||b.b>clip.b) return false;
    auto &row=rows[Read<int>(ch,Catalog::lineAt)];
    row.text+=c; visible+=c;
    if (!row.rects.empty()) row.rects+=L";";
    row.rects+=Numbers({b.l,b.t,b.r-b.l,b.b-b.t});
  }
  if (visible.empty()||visible!=plain) return false;
  int id=Value<int>(Property(label,"GetInstanceID"));
  for (auto &item:rows) {
    auto &row=item.second;
    auto record=L" n="+std::to_wstring(row.text.size())+L" rects="+row.rects+L" role=log id=Nlog:"+
      std::to_wstring(id)+L"_"+std::to_wstring(item.first)+L" text="+row.text;
    if (record.size()>375) return false; // leave room for the generation and viewport in the native log
    out.push_back(record);
  }
  return true;
}
static void Tick(ULONGLONG now) {
  if (!asked||!cover||!retain||!rowType) return;
  bool enabled=asked();
  if (!enabled&&owners.empty()&&previous.empty()) return;
  int sw=Value<int>(Call(screenWidth,nullptr)),sh=Value<int>(Call(screenHeight,nullptr));
  std::vector<void *> labels,keep;
  std::vector<std::wstring> records;
  if(enabled&&sw>0&&sh>0&&sw<=8192&&sh<=8192) {
    Discover(now);
    for(auto handle:owners) {
      auto owner=meta.target(handle);
      if(!owner||!Value<bool>(Property(owner,"get_isActiveAndEnabled")))continue;
      EventLabels(labels,FieldObject(owner,"onMessageChanged"));
      EventLabels(labels,FieldObject(owner,"onAuthorChanged"));
      AddTarget(labels,FieldObject(owner,"_authorLabel"));
    }
    for(auto label:labels) {
      std::vector<std::wstring> rows;
      if(!Measure(label,sw,sh,rows)||records.size()+rows.size()>40||!cover(label)) continue;
      keep.push_back(label);
      records.insert(records.end(),rows.begin(),rows.end());
    }
  } else { ForgetOwners(); nextDiscovery=0; }
  retain(keep);
  const std::wstring view=L" sw="+std::to_wstring(sw)+L" sh="+std::to_wstring(sh)+L" vx=0 vy=0 vw="+
    std::to_wstring(sw)+L" vh="+std::to_wstring(sh);
  for(auto &record:records) record=view+record;
  if(records==previous) return;
  previous=records;
  ++generation;
  if(records.empty()) Msg::Log(L"ToMe_CHARS engine=unity line=%u hidden=0%ls n=0 rects= role=log id=Nlog: box=0,0,0,0 text=",generation,view.c_str());
  for(auto &record:records) Msg::Log(L"ToMe_CHARS engine=unity line=%u hidden=1%ls",generation,record.c_str());
}
static void Install(void *row,const Classes &c) {
  auto field=meta.field(c.character,"character");
  if (!row||!field||!Catalog::findRoots||!Catalog::getParent||!Catalog::scrollType||!Catalog::tmpClass) return;
  characterAt=meta.offset(field)-meta.objectHeader();
  rowType=meta.typeObject(meta.type(row));
}
}

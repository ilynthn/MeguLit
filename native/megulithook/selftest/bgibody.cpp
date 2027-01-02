// SPDX-License-Identifier: GPL-3.0-or-later
// draw.engineBody on BGI (BgiBody.h): the real MinHook detours on a stand-in Draw and a stand-in "clear the text layer", fed with
// glyph chains laid out the way the engine lays them. What the checks look at is what the player would see: which glyphs the
// game still draws, and which places the reader is told. Exit code = failures.
#include <windows.h>
#include <cstdio>
#include <cstdarg>
#include <string>
#include <vector>
static std::vector<std::string> Logs;
namespace Msg{static void Log(const char *f,...){char b[1200];va_list a;va_start(a,f);vsnprintf(b,sizeof b,f,a);va_end(a);Logs.push_back(b);}}
static bool host_connected=true;
#include "../BgiBody.h"
#include "bgibody-snippets.h"
static int Failures=0,Checks=0;
static void Check(bool ok,const char *s){Checks++;printf("%s %s\n",ok?"PASS":"FAIL",s);if(!ok)Failures++;}
// the engine's text window: Draw puts a picture on its text layer and says where on the screen it went
static unsigned char Pixel(std::uintptr_t image){const DWORD *p=(const DWORD *)image;__try{return ((const unsigned char *)p[0])[p[1]*(p[3]-1)];}__except(EXCEPTION_EXECUTE_HANDLER){return 0;}}
static const long LayerX=140,LayerY=520;
struct Drawn{std::uintptr_t image;int mode,fade;long x,y;unsigned char pixel;};static std::vector<Drawn> Drew;static int DrawFails=0;static std::uintptr_t LastCaller=0;
// a layer with pixels: a glyph is as wide as two steps, its ink reaches into the next one's picture; a fade step mixes with what is there
static std::vector<DWORD> LayerBits,Seen; // Seen: the window's own picture, put together from the layer
static void Ink(long x,long y,const DWORD *p,int fade){if(LayerBits.empty()||fade>=0x100)return;for(DWORD j=2;j<p[3];j++)for(DWORD i=0;i<p[2];i++)if((i+j)%3){DWORD &to=LayerBits[(y+j)*400+x+i];to=fade?to+1:0xff000000u|*(const unsigned char *)(p[0]+p[1]*(p[3]-1));}Seen=LayerBits;}
static __declspec(noinline) int __stdcall Draw(std::uintptr_t,long *out,long x,long y,std::uintptr_t image,int mode,int fade){
 LastCaller=(std::uintptr_t)_ReturnAddress();Drew.push_back({image,mode,fade,x,y,fade?(unsigned char)0:Pixel(image)});if(DrawFails)return 1;Ink(x,y,(const DWORD *)image,fade);out[0]=x+LayerX;out[1]=y+LayerY;out[2]=out[0]+24;out[3]=out[1]+24;return 0;}
static volatile BgiBody::DrawFn DrawCall=&Draw;
// the typewriter's own call of Draw; DrawCall used anywhere else is some other caller
static __declspec(noinline) int TypeCall(std::uintptr_t w,long *out,long x,long y,std::uintptr_t image,int fade){const int r=DrawCall(w,out,x,y,image,1,fade);return r+Drew.empty()*0;}
static int Composed=0;
static __declspec(noinline) void __fastcall Together(std::uintptr_t){Composed++;Seen=LayerBits;}
static int Cleared=0;static __declspec(noinline) void __cdecl Wipe(){Cleared++;}
static __declspec(naked) void Clear(){__asm{
 push esi
 mov esi,[esp+8]
 lea eax,[esi+194h]
 xor edx,edx
 call Wipe
 mov ecx,esi
 call Together
 pop esi
 ret
}}
static void(__cdecl *volatile ClearCall)()=&Clear;
static void ClearWindow(std::uintptr_t w){((void(__cdecl *)(std::uintptr_t))ClearCall)(w);}
// the window object: its vtable says which plane it is on, and the layer sits at +194h. The display is told what changed in eax / ecx / stack
static __declspec(noinline) int __fastcall Plane(std::uintptr_t,int){return 7;}
static DWORD VTable[16]={};static DWORD WindowObject[128]={};
static long Changed[4]={};static DWORD ChangedPlane=0,ChangedOn=0;static int Reports=0;
static void __cdecl Told(const long *rect,DWORD plane,DWORD display){memcpy(Changed,rect,sizeof Changed);ChangedPlane=plane;ChangedOn=display;Reports++;}
static __declspec(naked) void Update(){__asm{
 push ebp
 mov ebp,esp
 push dword ptr [ebp+8]
 push ecx
 push eax
 call Told
 add esp,12
 pop ebp
 ret 4
}}
// what the control file's watcher does, while the game's thread sits in its message loop
static DWORD WINAPI Watcher(void *){BgiBody::Return();return 0;}
static void Wait(){HANDLE t=CreateThread(nullptr,0,Watcher,nullptr,0,nullptr);MSG m;while(WaitForSingleObject(t,1)==WAIT_TIMEOUT)while(PeekMessageW(&m,nullptr,0,0,PM_REMOVE))DispatchMessageW(&m);CloseHandle(t);}
static void Switch(bool on){InterlockedExchange(&BgiBody::Hide,on?1:0);if(!on)Wait();}
struct Node{unsigned char raw[0x48];};
static DWORD &At(Node &n,int o){return *(DWORD *)(n.raw+o);}
static std::uintptr_t Ptr(Node &n){return (std::uintptr_t)&n;}
static const std::uintptr_t Window=(std::uintptr_t)WindowObject;static unsigned char Pixels[64][0x4000];
// a chain as the layout makes it: each node linked and reported before the next one exists
struct Chain{Node n[64];int count=0;
 Chain(){memset(n,0,sizeof n);}
 Node &Add(unsigned code,long x,long y,long w=24,long h=24,bool say=true,const char *word=nullptr,long wide=24){Node &m=n[count];if(word){At(m,0x38)=(DWORD)word;At(m,0x3c)=wide;}At(m,0x10)=x;At(m,0x14)=y;At(m,0x20)=(DWORD)Pixels[count];Pixels[count][w*4*(h>0?h-1:0)]=(unsigned char)(code&0xff);At(m,0x24)=w*4;At(m,0x28)=w;At(m,0x2c)=h;At(m,0x34)=4;
  std::uintptr_t prev=count?Ptr(n[count-1]):0;if(say)BgiBody::OnLink(Ptr(m),prev,code,0xffffff,x,y);if(prev)At(n[count-1],0x44)=(DWORD)Ptr(m);count++;return m;}
 int Type(int from=0,int to=-1){long out[4]={};int r=0;for(int i=from;i<(to<0?count:to);i++){if(At(n[i],0x40)&0x80000000)continue;for(int fade=0xc0;fade>=0;fade-=0xc0)r|=TypeCall(Window,out,At(n[i],0x10),At(n[i],0x14),Ptr(n[i])+0x20,fade);}return r;}
 void Free(){BgiBody::OnFree(Ptr(n[0]));memset(n,0xdd,sizeof n);memset(Pixels,0xdd,sizeof Pixels);count=0;}
};
// the engine's list of words with a reading, as its scripts fill it: {word, .., reading at +0Ch, .., once at +1Ch, used at +20h, next at +24h}
struct Word{DWORD at[10];};
static Word Listed[6],Head;
static void List(std::initializer_list<const char *> pairs,DWORD once=0){int n=0;const char *word=nullptr;memset(&Head,0,sizeof Head);
 for(const char *p:pairs){if(!word){word=p;continue;}Word &w=Listed[n];memset(&w,0,sizeof w);w.at[0]=(DWORD)word;w.at[3]=(DWORD)p;w.at[7]=once;(n?Listed[n-1].at[9]:Head.at[9])=(DWORD)&w;n++;word=nullptr;}BgiBody::Words=(std::uintptr_t)&Head;}
static bool AllHidden(){for(auto &d:Drew)if(d.mode==1&&d.fade!=0x100)return false;return !Drew.empty();}
static bool NoneHidden(){for(auto &d:Drew)if(d.fade==0x100)return false;return !Drew.empty();}
static int Count(const char *what){int n=0;for(auto &l:Logs)if(l.find(what)!=std::string::npos)n++;return n;}
int main(){
 // the engine's display chain: [[[display]+14h]+54h]+18h is the screen rectangle
 static DWORD Screen[16]={},Updates[32]={},Display[8]={},Global=0;Screen[6]=0;Screen[7]=0;Screen[8]=1279;Screen[9]=719;Updates[0x54/4]=(DWORD)Screen;Display[0x14/4]=(DWORD)Updates;Global=(DWORD)Display;
 const unsigned char *c=(const unsigned char *)&Clear;while(!(c[0]==0x8d&&c[6]==0x33))c++;
 BgiBody::Text=0;BgiBody::Sig.draw=(std::ptrdiff_t)&Draw;BgiBody::Sig.clear[0]=(std::ptrdiff_t)c;BgiBody::Sig.clears=1;BgiBody::Sig.layer=0x194;BgiBody::Sig.display=(DWORD)&Global;BgiBody::Sig.update=(std::ptrdiff_t)&Update;BgiBody::Sig.plane=0x1c;VTable[7]=(DWORD)&Plane;WindowObject[0]=(DWORD)VTable;WindowObject[0x194/4]=0x5000;BgiBody::Found=true;
 {long out[4];TypeCall(Window,out,0,0,0x20,0);BgiBody::Sig.call[0]=(std::ptrdiff_t)LastCaller-5;BgiBody::Sig.calls=1;}
 Check(MH_Initialize()==MH_OK&&BgiBody::Install(),"both hooks go in");Logs.clear();
 {Chain m;m.Add(0x82a0,0,0);m.Add(0x82a2,24,0);m.Type();Check(NoneHidden()&&Logs.empty(),"nothing is hidden or said while MeguLit does not hide");m.Free();}
 InterlockedExchange(&BgiBody::Hide,1);
 {Drew.clear();Logs.clear();List({"\x93\xe0","\x82\xa4\x82\xbf","\x89\xc4","\x82\xc8\x82\xc2"});Chain m;m.Add(0x89c4,0,10,24,24,true,"\x89\xc4");m.Add(0x82aa,24,10);m.Add(0x8142,0,50);
  m.Type(0,1);Check(Logs.size()==2,"the whole message is said with its first glyph");
  Check(Logs.size()==2&&Logs[0]=="ToMe_DRAWRUN engine=bgi ruby=1 at=0 n=1 text=\xe3\x81\xaa\xe3\x81\xa4","the reading comes first, over its own character");
  Check(Logs.size()==2&&Logs[1]=="ToMe_DRAWRUN engine=bgi body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=140,530,24;164,530,24;140,570,24 text=\xe5\xa4\x8f\xe3\x81\x8c\xe3\x80\x82","each character has its place on the screen");
  m.Type(1);Check(AllHidden()&&Logs.size()==2,"every glyph of the message stays invisible and nothing is said twice");m.Free();}
 {// white text with a dark outline in the same picture: the reader is told the outline too; bare text has none to tell
  auto paint=[](Chain &m,bool edge){for(int i=0;i<m.count;i++){unsigned char *p=Pixels[i];memset(p,0,24*24*4);for(int y=4;y<20;y++)for(int x=4;x<20;x++){
   const bool core=y>=7&&y<17&&x>=7&&x<17;if(!core&&!edge)continue;unsigned char *c=p+(y*24+x)*4;c[0]=c[1]=c[2]=core?255:16;c[3]=core?255:0xb0;}}};
  Logs.clear();Drew.clear();{Chain m;m.Add(0x82a0,0,0);m.Add(0x82a2,24,0);paint(m,true);m.Type();Check(Count(" color=ffffffff edge=101010 pen=")==1,"the outline in the glyph pictures is said with the colour");m.Free();}
  Logs.clear();{Chain m;m.Add(0x82a0,0,0);paint(m,false);m.Type();Check(Count(" color=ffffffff pen=")==1,"glyphs without an outline: nothing is said about one");m.Free();}
  ClearWindow(Window);BgiBody::Serial=1;}
 {// a page that keeps its paragraphs: the next message goes below, the clear is one for both
  Logs.clear();Drew.clear();Chain m;m.Add(0x8ae7,0,90);m.Type();Check(Count("body=2 ")==1&&!Count("cleared=")&&AllHidden(),"the next paragraph of the page is said without a clear in between");m.Free();
  ClearWindow(0x123456);Check(!Count("cleared="),"another window's clear is not the page's");int before=Cleared;ClearWindow(Window);
  Check(Count("cleared=2")==1&&Cleared==before+1,"clearing the text layer ends the page, and the engine's own clear still runs");ClearWindow(Window);Check(Count("cleared=")==1,"a page is ended once");}
 {// names, options and the backlog are laid out by the same function and drawn in one go through another path
  Logs.clear();Drew.clear();Chain name;name.Add(0x8ae7,0,0);name.Free();Chain m;m.Add(0x82a0,0,0);m.Type();Check(Count("text=\xe3\x81\x82")==1&&Logs.size()==1&&AllHidden(),"a chain nobody typed leaves nothing behind");m.Free();
  long out[4];Drew.clear();Chain other;other.Add(0x82a0,0,0,24,24,false);DrawCall(Window,out,0,0,Ptr(other.n[0])+0x20,1,0);Check(NoneHidden(),"a picture that is no message glyph (the click-wait mark) is drawn as it is");}
 {// mark nodes and reading glyphs stand between the characters
  Logs.clear();Drew.clear();Chain m;m.Add(0x82a0,0,0);At(m.Add(0,0,0,0,0,false),0x40)=0x80000000;m.Add(0,4,-12,10,10,false);m.Add(0x82a2,24,0);m.Type();
  Check(Count("text=\xe3\x81\x82\xe3\x81\x84")==1&&AllHidden(),"nodes between two characters keep the line whole, reading glyphs are hidden with it");m.Free();}
 {Logs.clear();Drew.clear();Chain m;for(int i=0;i<40;i++)m.Add(0x82a0,i%20*24,i/20*32);m.Type();size_t longest=0;for(auto &l:Logs)longest=max(longest,l.size());
  Check(Logs.size()==3&&Count(" at=0 ")==1&&Count(" at=16 ")==1&&Count(" at=32 ")==1&&longest<500,"a long message goes out in records that fit the pipe");m.Free();}
 {// a font whose pictures are twice as wide as their step: 18 characters on a row, two on the next, then a message of one
  Logs.clear();Chain m;for(int i=0;i<20;i++)m.Add(0x82a0,i%18*34,i/18*45,68,51);m.Type();
  Check(Logs.size()==2&&Count("650,520,34 text=")==1&&Count("pen=684,520,34;718,520,34;140,565,34;174,565,34 text=")==1&&!Count(",68"),"the last character of a record, a row and a message is as wide as the others");m.Free();
  Logs.clear();Chain n;n.Add(0x82a2,0,0,68,51);n.Type();Check(Count("pen=140,520,34 text=")==1,"so is a message of one character");n.Free();}
 {// the 2015 build's pictures are 42 tall for a font of 28, the character at the top: its height is the font's, its place and step stay.
  // Every other build is told as before, whatever its pictures are like
  auto say=[](bool tops,bool edge){Logs.clear();Chain m;m.Add(0x8df7,0,0,42,42);m.Add(0x82cc,28,0,42,42);m.Add(0x8142,0,42,42,42);
   for(int i=0;i<m.count;i++){memset(Pixels[i],0,42*42*4);for(int y=1;y<29;y++)for(int x=1;x<29;x++){const bool core=y>3&&y<26&&x>3&&x<26;if(!core&&!edge)continue;unsigned char *c=Pixels[i]+(y*42+x)*4;c[0]=c[1]=c[2]=core?255:16;c[3]=255;}}
   std::vector<BgiBody::Cell> cells;cells.swap(BgiBody::Open);BgiBody::Tops=tops;BgiBody::Hidden=true;BgiBody::OpenColor=0xffffffffu;BgiBody::Say(cells,90,586,1280,720);
   BgiBody::Tops=false;m.Free();return Logs.size()==1?Logs[0].substr(Logs[0].find("size="),Logs[0].find(" text=")-Logs[0].find("size=")):std::string();};
  const std::string pens=" pen=90,586,28;118,586,28;90,628,28";
  Check(say(true,true)=="size=30 color=ffffffff edge=101010"+pens,"the 2015 build: as tall as its font and outline, on the same places");
  Check(say(true,false)=="size=28 color=ffffffff"+pens,"without an outline: as tall as its font");
  Check(say(false,true)=="size=42 color=ffffffff edge=101010"+pens,"another build with such pictures is told as before");BgiBody::Steps.clear();}
 {// 1.647 (2026-12-25): pictures 51 tall for a font of 34. The characters themselves say where they stand in them
  auto type=[](int from,int to){Logs.clear();Drew.clear();Chain m;m.Add(0x8df7,0,0,51,51);m.Add(0x82cc,34,0,51,51);
   for(int i=0;i<m.count;i++){memset(Pixels[i],0,51*51*4);for(int y=from;y<to;y++)for(int x=2;x<30;x++)memset(Pixels[i]+(y*51+x)*4,255,4);}
   m.Type();m.Free();return Logs.size()==1?Logs[0].substr(Logs[0].find("size="),8):std::string();};
  BgiBody::Tops=BgiBody::Deep=false;
  Check(type(14,18)=="size=51 ","a dash alone says nothing: as before");
  Check(type(3,32)=="size=34 ","a character as tall as the font, at the top of its picture: the line is as tall as its font");
  Check(type(14,18)=="size=34 ","and so are the lines after it");
  Check(type(12,46)=="size=51 "&&type(3,32)=="size=51 ","a character that stands lower: the whole picture is the character's place, from then on");
  BgiBody::Tops=BgiBody::Deep=false;BgiBody::Steps.clear();}
 {// a build without a text hook: the message goes to the host as the layer's own stream, hidden or not
  static std::vector<std::string> Heard;BgiBody::Voice=[](const char *s){Heard.push_back(s);};
  {Chain m;m.Add(0x82a0,0,0);m.Add(0x82a2,24,0);m.Type();m.Free();}InterlockedExchange(&BgiBody::Hide,0);{Chain m;m.Add(0x82a2,0,0);m.Type();m.Free();}InterlockedExchange(&BgiBody::Hide,1);
  {Chain name;name.Add(0x8ae7,0,0);name.Free();}BgiBody::Voice=nullptr;
  Check(Heard.size()==2&&Heard[0]=="\xe3\x81\x82\xe3\x81\x84"&&Heard[1]=="\xe3\x81\x84","each message is told once, a name never");}
 {ClearWindow(Window);Reports=0;Logs.clear();Drew.clear();Chain m;m.Add(0x82a0,0,0);m.Add(0x82a2,24,0);m.Type(0,1);Check(AllHidden(),"the first glyph is left out");Drew.clear();Switch(false);
  Check(Drew.size()==1&&Drew[0].fade==0&&Drew[0].pixel==0xa0&&Reports==1,"switched off while the message is typed: what is there appears at once");
  Drew.clear();m.Type(1);Check(NoneHidden(),"and the rest is typed for all to see");m.Free();
  Drew.clear();Chain n;n.Add(0x82a0,0,0);n.Type();Check(NoneHidden(),"off: the game draws its own text again");n.Free();InterlockedExchange(&BgiBody::Hide,1);}
 {// a page of two messages, both typed to the end and their nodes freed: the player switches the hide off, closes the reader or ends MeguLit
  for(int how=0;how<2;how++){ClearWindow(Window);Logs.clear();Drew.clear();Reports=0;
   {Chain a;a.Add(0x82a0,0,0);a.Add(0x82a2,24,0);a.Type();a.Free();Chain b;b.Add(0x82a4,0,32);b.Type();b.Free();}
   Check(AllHidden()&&Count("body=")==2,"a page of two messages is hidden");Drew.clear();
   if(how){host_connected=false;Wait();}else Switch(false);
   Check(Drew.size()==3&&NoneHidden()&&Drew[0].pixel==0xa0&&Drew[1].pixel==0xa2&&Drew[1].x==24&&Drew[2].pixel==0xa4&&Drew[2].y==32,how?"MeguLit is gone: the whole page is the game's again at once":"switched off: the whole page is the game's again at once");
   Check(Reports==1&&ChangedPlane==7&&ChangedOn==(DWORD)Display&&Changed[0]==140&&Changed[1]==520&&Changed[2]==188&&Changed[3]==576,"and the engine is told which part of the screen changed");
   Check(Count("restored=")==1,"the reader is told that the page is the game's");Drew.clear();Wait();Check(Drew.empty(),"once");
   host_connected=true;InterlockedExchange(&BgiBody::Hide,1);}
  {Chain a;a.Add(0x82a0,0,0);a.Type();a.Free();}ClearWindow(Window);Drew.clear();Switch(false);Check(Drew.empty(),"a page the engine emptied does not come back");InterlockedExchange(&BgiBody::Hide,1);
  {Chain a;a.Add(0x82a0,0,0);a.Type();a.Free();}WindowObject[0x194/4]=0x6000;Drew.clear();Switch(false);Check(Drew.empty(),"nor one whose window has another layer now");WindowObject[0x194/4]=0x5000;InterlockedExchange(&BgiBody::Hide,1);}
 {// 穢翼のユースティア (2026-12-25): a save loaded at a choice, a skip that ends at one. The message is laid out, drawn and freed in one go, like a name
  const DWORD bare=0x11223344;DWORD *layer=&WindowObject[0x194/4];const DWORD was[6]={layer[0],layer[1],layer[2],layer[3],layer[4],layer[5]};LayerBits.assign(400*120,bare);layer[0]=(DWORD)LayerBits.data();layer[1]=1600;layer[2]=400;layer[3]=120;layer[4]=0;layer[5]=4;
  auto empty=[&]{ClearWindow(Window);std::fill(LayerBits.begin(),LayerBits.end(),bare);Seen=LayerBits;Logs.clear();};
  auto paint=[](Chain &m){for(int i=0;i<m.count;i++){memset(Pixels[i],0,24*24*4);for(int y=4;y<20;y++)for(int x=4;x<20;x++)memset(Pixels[i]+(y*24+x)*4,255,4);}};
  auto once=[&](long x,long y,int n,bool here=true){Chain m;for(int i=0;i<n;i++)m.Add(0x82a0+i*2,x+i*24,y);At(m.Add(0,0,0,0,0,false),0x40)=0x80000000;paint(m); // the click-wait mark's node
   if(here)for(int i=0;i<n;i++)for(int j=4;j<20;j++)for(int k=4;k<20;k++)LayerBits[(y+j)*400+x+i*24+k]=0xffffffff;Seen=LayerBits;m.Free();};
  auto inks=[&](const std::vector<DWORD> &v,long x,long y){return v[(y+8)*400+x+8]!=bare;};auto on=[]{InterlockedExchange(&BgiBody::Hide,1);Wait();};
  empty();once(0,0,2);Check(Logs.empty()&&inks(Seen,0,0),"before any message was typed nobody knows where one begins: the line stays the game's");
  for(int i=0;i<3;i++){empty();Chain m;m.Add(0x82a0,0,0);m.Type();m.Free();Check(Count("learned v=1 at=0,0,140,520,400,120,")==(i==1),i==1?"the second page that begins there: the place is told, to be kept":"and only then");}
  empty();once(200,0,2);Check(Logs.empty()&&inks(Seen,200,0),"a name on the same layer, drawn in one go: it is no message");
  once(0,0,2);Check(Count("body=")==1&&Count("pen=140,520,24;164,520,24 text=\xe3\x81\x82\xe3\x81\x84")==1&&!inks(Seen,0,0)&&!inks(Seen,24,0)&&inks(Seen,200,0),"the message is said with its places and is not on the screen, the name still is");
  once(0,32,1);Check(Count("body=")==3&&Count("pen=140,552,24 ")==1&&!inks(Seen,0,32),"so is the next one of the same page");
  Switch(false);Check(inks(Seen,0,0)&&inks(Seen,24,0)&&inks(Seen,0,32)&&Count("restored=")==1,"the hide off: the game's own page again");Logs.clear();on();Check(!inks(Seen,0,0)&&!inks(Seen,0,32)&&inks(Seen,200,0)&&Count("body=")==2,"and on: left out and said again");
  Logs.clear();ClearWindow(Window);Check(Count("cleared=")==1,"the end of that page is said");
  empty();once(0,0,1,false);Check(Logs.empty(),"a chain that begins at the same place and was drawn somewhere else is no message");
  {Chain m;m.Add(0x82a0,0,0);m.Type();m.Free();}Logs.clear();once(0,0,1);Check(!Count("body="),"nor is one on a page that has its text already");
  empty();once(0,0,1);LayerBits.assign(400*120,bare);
  {InterlockedExchange(&BgiBody::Hide,0);empty();InterlockedExchange(&EngineBody::Waits,1);once(0,0,2);Check(Count("shown=")==1&&!Count("body=")&&inks(Seen,0,0),"with the skip key held the game draws it, and it is said as the game's");InterlockedExchange(&EngineBody::Waits,0);
   Logs.clear();on();Check(Count("body=")==1&&Count("pen=140,520,24;164,520,24 ")==1&&!inks(Seen,0,0),"the key let go: the line that stands there (at a choice the skip ends) is left out and said, not only the next one");}
  // the game is started again and that save is the first thing loaded: nothing was typed in this run
  std::string kept;{for(int i=0;i<2;i++){BgiBody::Starts.clear();BgiBody::Knows=0;EngineLearned::Told().clear();for(int k=0;k<2;k++){empty();Chain m;m.Add(0x82a0,0,0);m.Type();m.Free();}for(auto &l:Logs)if(l.find("learned ")!=std::string::npos)kept=" "+l.substr(l.find("v=1"))+" ";}}
  auto fresh=[&]{ClearWindow(Window);BgiBody::Starts.clear();BgiBody::Emptied.clear();BgiBody::Window=BgiBody::Vtable=BgiBody::Layer=0;BgiBody::OffX=BgiBody::OffY=0;BgiBody::Knows=0;empty();};
  static std::string Text;Text=kept;BgiBody::Remembered=[]{return Text;};fresh();BgiBody::Ask();once(0,0,2);
  Check(!kept.empty()&&Count("body=")==1&&Count("pen=140,520,24;164,520,24 ")==1&&!inks(Seen,0,0),"what was kept says where a message begins: the first line of the next start is left out and said");
  Text=" v=1 at=0,0,140,520,400,120,1234 ";fresh();BgiBody::Ask();once(0,0,2);Check(!Count("body=")&&inks(Seen,0,0),"kept from another kind of window: the line stays the game's");
  Text=" v=1 at=nonsense;;7 ";fresh();BgiBody::Ask();once(0,0,2);Check(!Count("body=")&&inks(Seen,0,0),"so it does with a record nobody can read");
  BgiBody::Starts.clear();for(int i=0;i<2;i++){empty();Chain m;m.Add(0x82a0,0,0);m.Type();m.Free();}ClearWindow(Window);memcpy(layer,was,sizeof was);LayerBits.clear();Seen.clear();}
 {// the hide goes on again while the page stands there: the learning mode off and on, MeguLit started again
  LayerBits.assign(400*120,0x11223344);DWORD *layer=&WindowObject[0x194/4];const DWORD was[6]={layer[0],layer[1],layer[2],layer[3],layer[4],layer[5]};layer[0]=(DWORD)LayerBits.data();layer[1]=1600;layer[2]=400;layer[3]=120;layer[4]=0;layer[5]=4;
  auto clean=[]{for(DWORD p:Seen)if(p!=0x11223344)return false;return true;};auto on=[]{InterlockedExchange(&BgiBody::Hide,1);Wait();};
  for(int own=0;own<2;own++){ClearWindow(Window);LayerBits.assign(400*120,0x11223344);Seen=LayerBits;layer[0]=(DWORD)LayerBits.data();if(own)Switch(false);else InterlockedExchange(&BgiBody::Hide,1);Logs.clear();
   {Chain a;List({"\x89\xc4","\x82\xc8"});a.Add(0x82a0,0,0,48,24,true,"\x89\xc4");a.Add(0x82a2,24,0,48);a.Type();a.Free();Chain b;b.Add(0x82a4,0,32,48);b.Type();b.Free();
    Chain f;for(int i=0;i<12;i++)f.Add(0x82a0+i,i*24,64,48);long out[4];for(int fade=0xc0;fade>=0;fade-=0x40)for(int i=0;i<12;i++)TypeCall(Window,out,i*24,64,Ptr(f.n[i])+0x20,fade);f.Free();} // twelve characters fading in at once
   Check(own?!clean()&&Logs.empty():clean()&&Count("body=")==3,own?"off: the game draws its page, nobody is told":"the page is left out");Switch(false);const std::vector<DWORD> page=LayerBits;Check(!clean(),"the game's page");
   for(int i=0;i<2;i++){Logs.clear();Reports=0;on();
    Check(clean()&&Reports==1&&Count("body=")==3&&Count("ruby=")==1&&Count("pen=140,520,24;164,520,48 ")+Count("pen=140,520,24;164,520,24 ")==1&&!Count("restored="),own?"the hide on: a page the game had drawn is taken over at once and said":"the hide on again: the page is taken back at once and said again");
    Wait();Check(Reports==1&&Count("body=")==3,"once");Switch(false);Check(Seen==page&&LayerBits==page&&Count("restored=")==1,"off: the same page, pixel for pixel");}
   on();Logs.clear();InterlockedExchange(&BgiBody::Repeat,1);Wait();Check(clean()&&Count("body=")==3,"a new bridge is told the page that is left out");
   {Chain c;c.Add(0x82a6,0,90,48);c.Type();c.Free();}Check(clean()&&Count("body=")==4,"the next line of the page is left out as ever");Switch(false);Check(!clean(),"and all of it comes back");
   LayerBits.assign(400*120,0x55555555);layer[0]=(DWORD)LayerBits.data();BgiBody::Layer=layer[0];Logs.clear();on();Check(LayerBits==std::vector<DWORD>(400*120,0x55555555)&&!Count("body=")&&Count("body kept: another picture")==1,"something else stands on the layer: it is not touched");}
  ClearWindow(Window);memcpy(layer,was,sizeof was);LayerBits.clear();InterlockedExchange(&BgiBody::Hide,1);}
 {// the player holds the skip key: the game's own page, and it stops at a choice with the window emptied
  Switch(false);Logs.clear();{Chain a;a.Add(0x82a0,0,0);a.Free();}ClearWindow(Window);Check(Count("cleared=")==1,"the end of a page the game drew itself is said too");ClearWindow(Window);Check(Count("cleared=")==1,"once");InterlockedExchange(&BgiBody::Hide,1);}
 {Logs.clear();Drew.clear();Global=0;Chain m;m.Add(0x82a0,0,0);m.Type();Check(NoneHidden()&&Logs.empty(),"without the screen's size nothing is hidden");m.Free();Global=(DWORD)Display;}
 {Logs.clear();Drew.clear();DrawFails=1;Chain m;m.Add(0x82a0,0,0);m.Add(0x82a2,24,0);m.Type(0,1);bool quiet=Logs.empty();DrawFails=0;m.Type(1);Check(quiet&&Count("body=")==1&&Count("pen=140,520,24;164,520,24")==1,"the place is taken from the first glyph the engine could draw");m.Free();}
 {Logs.clear();Drew.clear();Chain m;m.Add(0x82a0,0,0);m.Add(0xf040,24,0);m.Type();Check(NoneHidden()&&Logs.empty(),"a message with a character only the game's font has stays the game's");m.Free();
  Chain n;n.Add(0x82a0,0,0,24,0);n.Type();Check(NoneHidden()&&Logs.empty(),"so does one whose size cannot be told");n.Free();Drew.clear();Chain o;o.Add(0x82a0,0,0);o.Type();Check(AllHidden(),"the next message is hidden again");o.Free();}
 {// a name, an option or a row of the backlog that another part of the engine draws glyph by glyph
  Logs.clear();Drew.clear();Chain m;m.Add(0x82a0,0,0);long out[4];DrawCall(Window,out,0,0,Ptr(m.n[0])+0x20,1,0);Check(NoneHidden()&&Logs.empty(),"a glyph some other part of the engine draws is drawn, and is no line");
  Drew.clear();m.Type();Check(AllHidden()&&Count("body=")==1,"the typewriter's own message is still hidden and said");m.Free();}
 {// 薄紅 with うすくれない over it, 2026-12-31: the node has the word itself, and that was said as its reading. Nothing in the list for it: no reading is said
  List({"\x94\x96\x8d\x67","\x82\xa4\x82\xb7\x82\xad\x82\xea\x82\xc8\x82\xa2"});Logs.clear();Drew.clear();
  {Chain m;m.Add(0x9496,0,0,24,24,true,"\x94\x96\x8d\x67",48);m.Add(0x8d67,24,0);m.Add(0x82cd,48,0);m.Type();
   Check(Count("at=0 n=2 text=\xe3\x81\x86\xe3\x81\x99\xe3\x81\x8f\xe3\x82\x8c\xe3\x81\xaa\xe3\x81\x84")==1&&Count("ruby=")==1,"the reading comes from the engine's own list, over both characters of its word");m.Free();}
  Logs.clear();{Chain m;m.Add(0x89c4,0,0,24,24,true,"\x89\xc4");m.Type();Check(AllHidden()&&Count("body=")==1&&!Count("ruby="),"a word that is not in the list is never said as its own reading");m.Free();}}
 {// 人 read two ways in one line: each word is meant for one place, and the engine drops both once they are drawn, before the line is typed
  List({"\x90\x6c","\x82\xd0\x82\xc6","\x90\x6c","\x82\xb6\x82\xf1"},1);Logs.clear();Drew.clear();Chain m;
  Listed[0].at[8]=1;m.Add(0x906c,0,0,24,24,true,"\x90\x6c");m.Add(0x82c6,24,0);Listed[1].at[8]=1;m.Add(0x906c,48,0,24,24,true,"\x90\x6c");Head.at[9]=0;m.Type();
  Check(Count("at=0 n=1 text=\xe3\x81\xb2\xe3\x81\xa8")==1&&Count("at=2 n=1 text=\xe3\x81\x98\xe3\x82\x93")==1,"each place keeps the reading the engine took for it");m.Free();}
 {// what stands in the list cannot be read
  for(const char *bad:{(const char *)16,"\x81\x01\xff"}){List({"\x82\xa0",bad});Logs.clear();Drew.clear();Chain m;m.Add(0x82a0,0,0,24,24,true,"\x82\xa0");m.Add(0x82a2,24,0);m.Type();
   Check(AllHidden()&&Count("body=")==1&&!Count("ruby="),"a reading that cannot be read is left out, the line itself is said");m.Free();}
  BgiBody::Words=0;Logs.clear();Chain m;m.Add(0x82a0,0,0,24,24,true,"\x82\xa0");m.Type();Check(Count("body=")==1&&!Count("ruby="),"a build whose list was not found says no reading");m.Free();}
 {// MeguLit ended without taking its control file along
  host_connected=false;Logs.clear();Drew.clear();Chain m;m.Add(0x82a0,0,0);m.Type();Check(NoneHidden()&&Logs.empty()&&!EngineBody::Control(),"nobody listens: the game draws its dialogue");m.Free();
  host_connected=true;Drew.clear();Chain n;n.Add(0x82a0,0,0);n.Type();Check(AllHidden(),"connected again: hidden again");n.Free();}
 {// the engine side says once a connection that it found the layout
  Logs.clear();EngineBody::Ready("bgi",false);Check(Logs.empty(),"a build that was not found is not ready");
  EngineBody::Ready("bgi",true);EngineBody::Ready("bgi",true);Check(Logs.size()==1&&Logs[0]=="ToMe_DRAWRUN engine=bgi ready","ready is said once");
  host_connected=false;EngineBody::Ready("bgi",true);host_connected=true;EngineBody::Ready("bgi",true);Check(Logs.size()==2,"and again to the next connection");
  EngineBody::Renew();EngineBody::Ready("bgi",true);Check(Logs.size()==3,"also when the break was too short to be seen");}
 {const LONG was=BgiBody::Hide;const wchar_t file[]=L"\xfeff#cfg roles=0 embed=0 zh=1 body=0\r\n";BgiBody::Hide=0;const bool off=BgiBody::Keeps();EngineBody::AskedMask((const unsigned char *)file,sizeof file-2);
  Check(!off&&BgiBody::Keeps(),"while the hide stands aside for the skip key a blank answer is not written either");
  {Logs.clear();Drew.clear();Chain m;m.Add(0x82a0,0,0);m.Type();Check(NoneHidden()&&Count("shown=")==1&&!Count("body=")&&Count("pen=140,520,24")==1,"the message the game draws then is said with its place, as the game's own");m.Free();}
  EngineBody::AskedMask((const unsigned char *)L"\xfeff#cfg roles=0\r\n",24);Check(!BgiBody::Keeps(),"without the layer it is");BgiBody::Hide=was;}
 {// the window's own Hide button (1.647: +B8h goes to 100h and back), a scene that takes it away, another window
  auto tick=[]{HANDLE t=CreateThread(nullptr,0,[](void *)->DWORD{BgiBody::Return();BgiBody::LookAtBox();return 0;},nullptr,0,nullptr);WaitForSingleObject(t,INFINITE);CloseHandle(t);};
  static DWORD Kind[16]={},Ask=0;const int seen[5]={0x14,4,0xc,0xb8,0xbc};memcpy(Kind,VTable,sizeof Kind);WindowObject[0]=(DWORD)Kind;DWORD *w=WindowObject;w[0x14/4]=w[1]=1;w[3]=0;w[0xb8/4]=0x100;w[0xbc/4]=0x100;
  auto type=[]{Chain m;m.Add(0x82a0,0,0);m.Type();m.Free();};
  ClearWindow(Window);BgiBody::Sig.shown=-1;Logs.clear();type();tick();Check(!Count("window="),"a build whose question was not found says nothing about its window");
  memcpy(BgiBody::Sig.seen,seen,sizeof seen);BgiBody::Sig.shown=(std::ptrdiff_t)&Ask;ClearWindow(Window);Logs.clear();type();tick();Check(!Count("window="),"nor does a window that is asked another way");
  Kind[2]=(DWORD)&Ask;BgiBody::Box=BgiBody::BoxKind=0;ClearWindow(Window);Logs.clear();type();tick();Check(!Count("window="),"a window that never stood is not said to be away");
  w[0xb8/4]=0xc0;ClearWindow(Window);Logs.clear();type();Check(Logs.size()==2&&Logs[0]=="ToMe_DRAWRUN engine=bgi window=1"&&Count("body=")==1,"the window is said to stand before the line in it, from the first step of its fade");
  w[0xb8/4]=0;Logs.clear();tick();type();Check(!Count("window="),"once");
  Logs.clear();w[0xb8/4]=0x80;tick();Check(Logs.empty(),"half faded it is still there");w[0xb8/4]=0x100;tick();tick();Check(Logs.size()==1&&Logs[0]=="ToMe_DRAWRUN engine=bgi window=0","the Hide button: away is said once, the page is not over");
  Logs.clear();w[0xb8/4]=0;tick();Check(Logs.size()==1&&Logs[0]=="ToMe_DRAWRUN engine=bgi window=1","and back at once, without a new line");
  // Alt+H is also a key of the engine's own (穢翼のユースティア opens its settings page with it): the line is said again while its window is away
  tick();w[0xb8/4]=0x100;Switch(false);InterlockedExchange(&BgiBody::Hide,1);tick();Logs.clear();Switch(false);InterlockedExchange(&BgiBody::Hide,1);w[0xb8/4]=0;tick();w[0xb8/4]=0x100;tick();
  Logs.clear();InterlockedExchange(&BgiBody::Hide,1);InterlockedExchange(&BgiBody::Repeat,1);InterlockedExchange(&BgiBody::Owed,1);Wait();Check(Logs.size()>=2&&Count("body=")>0&&Logs.back()=="ToMe_DRAWRUN engine=bgi window=0","a line said again while its window is away: that it is away is said after it");
  w[0xb8/4]=0;tick();
  Logs.clear();InterlockedExchange(&BgiBody::BoxSaid,0);tick();Check(Count("window=1")==1,"a new bridge is told again");
  Logs.clear();w[1]=0;tick();Check(Count("window=0")==1,"switched off another way it is away too");w[0]=0;w[1]=1;tick();Check(Logs.size()==1,"an object that is no longer that window says nothing");
  w[0]=(DWORD)Kind;host_connected=false;tick();host_connected=true;Check(Count("window=")==1,"nobody listens: nothing is said");
  w[0]=(DWORD)VTable;BgiBody::Sig.shown=-1;BgiBody::Box=0;ClearWindow(Window);}
 {// 穢翼のユースティア (2011): the same bytes as validation/engine-body-bgi-builds.test.cjs
  std::vector<unsigned char> code(0x1200,0xcc);const auto put=[&](size_t at,const char *hex){for(size_t i=0;hex[2*i];i++){unsigned v=0;sscanf_s(hex+2*i,"%2x",&v);code[at+i]=(unsigned char)v;}};
  put(0x40,"8b410885c074198b410485c0741281b998000000000100007306b801000000c333c0c3");put(0x100,"83ec2c535556578bf9897c24108b47308b4f343bc10f8d920300008b4f448b74244483c1185156e8b437feff83c40885");put(0x1000,"8b4914e99841ffff");const std::int32_t to=0x100-0x1008;memcpy(&code[0x1004],&to,4);
  BgiBodySig::Hit h;BgiBodySig::ShownAt(code.data(),code.size(),&h);
  Check(h.shown==0x40&&h.seen[0]==8&&h.seen[1]==4&&h.seen[2]==-1&&h.seen[3]==0x98&&h.seen[4]==-1,"the 2011 build: how it asks for its window");
  Check(BgiBodySig::ScreenAt(code.data(),code.size(),0x1000)==0x44&&BgiBodySig::ScreenAt(code.data(),code.size(),0x40)==0x54,"and where it keeps the screen");
  // hidden and said with the screen kept there
  DWORD *list=(DWORD *)((DWORD *)(DWORD_PTR)Global)[0x14/4];const DWORD screen=list[0x54/4];list[0x54/4]=0x5a;list[0x44/4]=screen;ClearWindow(Window);Logs.clear();Drew.clear();
  {Chain m;m.Add(0x82a0,0,0);m.Type();Check(NoneHidden()&&!Count("body="),"read at the later builds' place there is no screen: the line stays the game's");m.Free();}
  BgiBody::Sig.screen=0x44;ClearWindow(Window);Logs.clear();Drew.clear();{Chain m;m.Add(0x82a0,0,0);m.Type();Check(AllHidden()&&Count("body=")==1&&Count("canvas=1280,720")==1,"read at its own the line is left out and said");m.Free();}
  BgiBody::Sig.screen=0x54;list[0x54/4]=screen;list[0x44/4]=0;}
 Check(BgiBody::Keeps()&&BgiBody::Blank("\x81\x40\r\n ")&&BgiBody::Blank("")&&BgiBody::Blank("\x05\x81\x40\x81\x40")&&!BgiBody::Blank("\x05\x82\xa0")&&!BgiBody::Blank("\x82\xa0"),"a blank answer is told from a text");
 {unsigned char none[0x400];memset(none,0x90,sizeof none);BgiBodySig::Hit h;Check(!BgiBodySig::Find(none,sizeof none,&h),"no typewriter in the code: nothing is found");}
 {// the real bytes of 素晴らしき日々 HD, each piece at its own address
  const unsigned base=0x421000;std::vector<unsigned char> code(0x29000,0xcc);
  for(auto &p:Subahibi)for(size_t i=0;p.hex[2*i];i++){unsigned v=0;sscanf_s(p.hex+2*i,"%2x",&v);code[p.va-base+i]=(unsigned char)v;}
  BgiBodySig::Hit h;Check(BgiBodySig::Find(code.data(),code.size(),&h)&&!BgiBodySig::ColorInEcx(&code[h.clear[0]])&&h.draw+base==0x431b60&&h.layer==0x194&&h.display==0x5722bc&&h.clears==1&&h.update+base==0x4495e0&&h.plane==0x1c&&h.clear[0]+base==0x431f63&&h.shown+base==0x421080&&h.seen[0]==0x14&&h.seen[1]==4&&h.seen[2]==0xc&&h.seen[3]==0xb8&&h.seen[4]==0xbc&&h.calls>=2&&code[h.call[0]]==0xe8&&code[h.call[1]]==0xe8,"the message window of a real build is found where the reference finds it");
  code[0x431b60-base]=0x90;Check(!BgiBodySig::Find(code.data(),code.size(),&h),"a call that goes to no function is not it");}
 {// サクラノ詩 (2015): the layer is emptied with the colour in ecx
  const unsigned base=0x419000;std::vector<unsigned char> code(0x29000,0xcc);
  for(auto &p:Sakuranouta)for(size_t i=0;p.hex[2*i];i++){unsigned v=0;sscanf_s(p.hex+2*i,"%2x",&v);code[p.va-base+i]=(unsigned char)v;}
  BgiBodySig::Hit h;Check(BgiBodySig::Find(code.data(),code.size(),&h)&&BgiBodySig::ColorInEcx(&code[h.clear[0]])&&h.draw+base==0x429c80&&h.layer==0x184&&h.display==0x55149c&&h.clears==1&&h.update+base==0x441750&&h.plane==0x1c&&h.clear[0]+base==0x42a083&&h.calls==8&&h.shown+base==0x419800&&h.seen[3]==0xb0&&h.seen[4]==0xb4,"the 2015 build: its message window and the place that empties the page");
  BgiBody::Text=(std::uintptr_t)code.data();BgiBody::Sig=h;Check(BgiBody::ComposeAt()==(std::uintptr_t)code.data()+0x42b0c0-base,"and what puts the window's picture together after it");}
 MH_DisableHook(MH_ALL_HOOKS);MH_Uninitialize();
 printf("BGI body: %d checks, %d failures\n",Checks,Failures);return Failures;
}

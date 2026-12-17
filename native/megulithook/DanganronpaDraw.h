// SPDX-License-Identifier: GPL-3.0-or-later
#pragma once
// DR1/DR2 PC (x86). The printer allocates persistent sprites. Do not blank
// the LIN, alter the atlas or interfere with the printer's advance. Only the
// main draw pass sees zero opacity, after its normal fade update has run.
#include <intrin.h>
#include "MinHook.h"
namespace DanganronpaDraw {
using Byte=unsigned char;
using Address=std::uintptr_t;
constexpr int Slots=1536, Columns=64, Capacity=5*Columns;
struct Sites {
 int game,rows;
 Address clear,print,allocate,frame,opacity;
 Address begin,normal,instant,atlas,blend;
 const wchar_t *text;
 const Byte *const *sprites;
 const Byte *layers;
};
static Sites sites{};
static Address Word(const Byte *p){Address a;std::memcpy(&a,p,4);return a;}
static Address Target(const Byte *call){return Address(call)+5+Word(call+1);}
// Both PC revisions use the same presenter. Require the two dialogue
// callers, LIN 02's row reset, the atlas allocation and the individual
// opacity test in the indexed sprite loop. Never select a site by order.
static bool Locate(const Byte *code,size_t length,Address data,size_t bytes,int game,Sites &s){
 if(!code||length<2048||(game!=1&&game!=2))return false;
 s={};s.game=game;s.rows=game==1?5:4;
 auto inside=[&](Address p,size_t n){return p>=data&&p-data<=bytes&&n<=bytes-(p-data);};
 auto entry=[&](Address p,const char *start,int n){
  return p>=Address(code)&&p-Address(code)<length-32&&!std::memcmp((const void*)p,start,n);
 };
 for(size_t i=128;i+0x500<length;i++){
  const Byte *p=code+i;
  if(*p!=0xe8)continue;
  if(!std::memcmp(p-4,"\x33\xf6\x46\x56",4)&&!std::memcmp(p+5,"\x83\xc4\x04\x83\xfe",5)&&
     p[10]==s.rows&&!std::memcmp(p+11,"\x7c\xf1\x0f\xb7\x05",5)&&p[-15]==0xa3&&p[-10]==0x66&&p[-9]==0xa3){
   const Address cursor=Word(p-14),text=cursor-2-s.rows*Columns*3;
   if(Word(p-8)!=cursor+4||!inside(text,s.rows*Columns*3+8))return false;
   // LIN decoder passes separate UTF-16 and colour arrays to its formatter.
   const int delta=game==1?0x43:0x6a;
   if(p[-delta]!=0x68||Word(p-delta+1)!=text)continue;
   if(s.begin)return false;
   s.begin=Address(p)+5;s.clear=Target(p);s.text=(const wchar_t*)text;
  }
  const bool fast=game==1?!std::memcmp(p-9,"\x03\x87\xdc\x8e\0\0\x46\x50\x56",9):
    !std::memcmp(p-11,"\x83\xc0\x38\x03\xc1\xc1\xea\x06\x50\x42\x52",11)&&p[5]==0x66;
  const bool typing=game==1?!std::memcmp(p-12,"\x03\x81\xdc\x8e\0\0\xc1\xef\x06\x50\x47\x57",12):
    !std::memcmp(p-11,"\x83\xc0\x38\x03\xc1\xc1\xea\x06\x50\x42\x52",11)&&p[5]==0x83;
  if(fast||typing){
   Address &caller=fast?s.instant:s.normal;
   if(caller||(s.print&&s.print!=Target(p)))return false;
   caller=Address(p)+5;s.print=Target(p);
  }
  if(!std::memcmp(p-12,"\xff\x75\x24\x6a\0\x51\xff\x75\xf4\xff\x75\x10",12)&&!std::memcmp(p+5,"\x83\xc4\x28\x83\x7d\x08\0",7)){
   if(s.atlas)return false;
   s.atlas=Address(p)+5;s.allocate=Target(p);
  }
  if(!std::memcmp(p-8,"\x89\x45\xc0\x85\xc0\x78\x64\x50",8)&&!std::memcmp(p+5,"\x83\xc4\x04\x88\x45\xbb\x84\xc0\x74\x51",10)){
   if(s.blend||i<0x152||std::memcmp(p+0x34,"\x80\x3c\x85",3)||std::memcmp(p+0x3d5,"\xf3\x0f\x10\x0c\x8d",5))return false;
   s.blend=Address(p)+5;s.opacity=Target(p);s.frame=Address(p)-0x152;
   s.sprites=(const Byte*const*)Word(p+0x17);
   s.layers=(const Byte*)(Word(p+0x37)-2);
   if(!inside(Address(s.sprites),4)||!inside(Address(s.layers),60*(s.rows+1))||Word(p+0x3da)!=Address(s.layers)+8)return false;
  }
 }
 return s.begin&&s.instant&&s.normal&&s.atlas&&s.blend&&
  entry(s.clear,"\x55\x8b\xec\x83\xec\x10\x53\x8b\x5d\x08",10)&&
  entry(s.print,"\x55\x8b\xec\x51\x56\x8b\x75\x18\x56",9)&&
  entry(s.allocate,"\x55\x8b\xec\x83\xec\x14\x8b\x15",8)&&
  entry(s.frame,"\x55\x8b\xec\x6a\xff\x68",6)&&
  entry(s.opacity,"\x55\x8b\xec\x8b\x4d\x08\x53\x56\x8b\xf1\x6b\xf6\x58\x03\x35",15)&&
  Word((const Byte*)s.opacity+15)==Address(s.sprites)&&Word((const Byte*)s.allocate+8)==Address(s.sprites);
}

inline bool Blank(wchar_t c){return c==' '||c==0x3000||c=='\n'||c=='\r'||c=='\t';}
struct Cell {int row,slot,x,y,w,h;};
struct Page {
 unsigned tag;
 int count,total;
 wchar_t characters[Capacity];
 Cell cells[Capacity];
 void begin(const wchar_t *rows,int n){
  count=total=0;tag=2166136261u;
  for(int row=0;row<n;row++)for(int i=0;i<Columns;i++){
   wchar_t c=rows[row*Columns+i];
   if(!c)break;
   if(Blank(c))continue;
   if(c<32||(c>=0xd800&&c<=0xdfff)){total=0;return;}
   characters[total++]=c;tag=(tag^c)*16777619u;
  }
 }
 void append(int ch,Cell cell){
  // A menu can release the dialogue sprites, then replay the current LIN
  // through the same printer without starting another script command.
  // Rebuild ownership from the new allocations only if the printer starts
  // again at the original first pen and the complete script is unchanged.
  if(count&&ch==characters[0]&&cell.row==cells[0].row&&cell.x==cells[0].x&&cell.y==cells[0].y){
   const unsigned previous=tag;
   begin(sites.text,sites.rows);
   if(tag!=previous)total=0;
  }
  if(!total||Blank(wchar_t(ch)))return;
  if(count>=total||characters[count]!=ch||cell.slot<0||cell.slot>=Slots||
     cell.row<1||cell.row>sites.rows||cell.w<1||cell.w>128||cell.h<1||cell.h>128){
   total=0;return;
  }
  cells[count++]=cell;
 }
};
struct Frame {
 unsigned tag;
 int n;
 Cell cells[Capacity];
 bool owns[Slots];
 bool ink;
 bool prepare(const Page &page,unsigned grant){
  // The game owns the sprite pool and can release it between observations.
  // Keep the exception boundary inside the caller's lock and outside render().
  __try { return observe(page,grant); }
  __except(EXCEPTION_EXECUTE_HANDLER){return false;}
 }
 bool observe(const Page &page,unsigned grant){
  if(!grant||!page.total||page.tag!=grant||!page.count)return false;
  const Byte *pool=*sites.sprites;
  if(!pool)return false;
  tag=grant;n=page.count;
  for(int i=0;i<n;i++){
   Cell &c=cells[i];c=page.cells[i];
   const Byte *p=pool+c.slot*88,*layer=sites.layers+c.row*60;
   if(owns[c.slot]||p[0]!=1||p[1]!=c.row||!layer[1]||!layer[2]||layer[3]==1||layer[5]==1)return false;
   // Grid coordinates are stored in the engine's 960x544 virtual canvas.
   // Its draw loop adds the layer translation before centring Y around 272.
   c.x+=(int)*(const float*)(layer+8);
   c.y+=(int)*(const float*)(layer+12)-272;
   if(c.x<0||c.x>=960||c.y<0||c.y>=544)return false;
   owns[c.slot]=true;
  }
  return true;
 }
};
// The reader's answer for its current sentence: tag = leave it undrawn,
// keep = the reader has it and the game draws it (no kana, another language).
// hiding = the reader hides dialogue at all (srcHide=1), whatever the sentence.
struct Answer {unsigned tag=0,keep=0;bool hiding=false;};
static bool ParseControl(const std::string &lines,int game,Answer &answer){
 answer={};
 auto end=lines.find("\r\n");
 if(end==std::string::npos||lines.find("#cfg roles=1 embed=0 ")!=0)return false;
 const std::string flags=lines.substr(0,end)+" ";
 const auto mask=flags.find(" srcHide=");
 const bool hiding=mask!=std::string::npos&&flags.substr(mask,11)==" srcHide=1 "&&flags.find(" srcHide=",mask+1)==std::string::npos;
 const std::string table="#table spikechunsoft dialogue="+std::to_string(game);
 const auto next=lines.find("\r\n",end+2);
 if(next==std::string::npos)return false;
 const auto row=lines.substr(end+2,next-end-2);
 answer.hiding=hiding;
 if(row==table)return true;
 const bool keep=!row.compare(0,table.size()+6,table+" keep=");
 const size_t at=table.size()+(keep?6:5);
 if((!keep&&(!hiding||row.compare(0,at,table+" tag=")))||row.size()!=at+8)return false;
 unsigned value=0;
 for(char c:row.substr(at)){
  if(!((c>='0'&&c<='9')||(c>='a'&&c<='f')))return false;
  value=value*16+(c>='a'?c-'a'+10:c-'0');
 }
 (keep?answer.keep:answer.tag)=value;
 return true;
}
static bool Control(int game,Answer &answer){
 wchar_t tmp[MAX_PATH],file[MAX_PATH+64];DWORD n=GetTempPathW(MAX_PATH,tmp);
 if(!n||n>=MAX_PATH)return false;
 swprintf_s(file,L"%sMeguLit\\draw\\%lu.txt",tmp,GetCurrentProcessId());
 HANDLE h=CreateFileW(file,GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,nullptr,OPEN_EXISTING,0,nullptr);
 if(h==INVALID_HANDLE_VALUE)return false;
 wchar_t buf[1024];DWORD got=0;bool ok=ReadFile(h,buf,sizeof buf,&got,nullptr)!=FALSE;CloseHandle(h);
 if(!ok||got<4||(got&1)||buf[0]!=0xfeff)return false;
 std::string lines;
 for(unsigned i=1;i<got/2;i++){
  if(buf[i]>127||!buf[i])return false;
  lines+=char(buf[i]);
  if(buf[i]=='\n'&&lines.find('\n')!=lines.size()-1)break;
 }
 return ParseControl(lines,game,answer);
}

// A new script page asks at once, but the reader learns the sentence from
// the text stream a few frames after the game starts printing it. While the
// reader hides dialogue, the page stays undrawn (Hold) until its answer
// arrives, so the first glyphs never show in the game's own font. A young
// page asks at every frame. The text stream usually takes 60 to 80 ms and
// was measured at 440 ms once, so the wait is a second. A reader that left
// the last page unanswered (a skip, no text stream yet) is not waited for
// again until it answers one: the game then draws as if MeguLit were absent.
// A stationary page reads the control file four times per second, missing
// and invalid answers included.
struct Gate {
 enum Verdict {Show,Hold,Hide};
 static constexpr DWORD Poll=250,Wait=1000;
 bool loaded=false,answered=true,trusted=true;
 DWORD checked=0,born=0;
 unsigned page=0;
 Answer last,old;
 Verdict get(int game,unsigned id,unsigned tag,DWORD now,bool (*read)(int,Answer&)=Control){
  const bool fresh=!loaded||id!=page;
  if(fresh){trusted=answered;answered=false;born=now;page=id;loaded=true;}
  const bool young=!answered&&now-born<Wait;
  if(fresh||young||now-checked>=Poll){
   Answer next;
   last=read(game,next)?next:Answer{};
   checked=now;
  }
  // What the file said when the page began answers the sentence before it.
  if(fresh)old=last;
  if(tag&&last.tag==tag){answered=true;return Hide;}
  // keep for this page, or an answer newer than the page that is not its
  // tag: the reader holds other characters than the game laid out.
  const bool newer=(last.tag||last.keep)&&(last.tag!=old.tag||last.keep!=old.keep);
  if(tag&&(last.keep==tag||newer)){answered=true;return Show;}
  return young&&trusted&&last.hiding?Hold:Show;
 }
};

static Page page{};
static SRWLOCK lock=SRWLOCK_INIT;
static unsigned generation=0;
static __declspec(thread) Cell *printing=nullptr;
static __declspec(thread) Frame *presenting=nullptr;
static void (__cdecl *clearRow)(int);
static int (__cdecl *printGlyph)(int,int,int,int,int,int);
static int (__cdecl *allocateGlyph)(int,int,int,int,int,int,int,int,int,int);
static int (__cdecl *render)(int);
static Byte (__cdecl *opacity)(int);

static void __cdecl Clear(int row){
 const bool lin=Address(_ReturnAddress())==sites.begin;
 if(row>=1&&row<=sites.rows){
  AcquireSRWLockExclusive(&lock);
  if(lin&&row==1){++generation;page.begin(sites.text,sites.rows);}
  // Menu layers can share the dialogue row range. A clear only frees
  // sprites on that particular row, so keep the other rows' grant alive.
  else if(!lin)for(int i=0;i<page.count;i++)if(page.cells[i].row==row){page.total=0;break;}
  ReleaseSRWLockExclusive(&lock);
 }
 clearRow(row);
}
static int __cdecl Print(int row,int x,int y,int ch,int colour,int flags){
 const Address ret=Address(_ReturnAddress());
 Cell cell{row,-1,x,0,0,0};
 Cell *previous=printing;
 printing=(ret==sites.normal||ret==sites.instant)?&cell:nullptr;
 const int advance=printGlyph(row,x,y,ch,colour,flags);
 if(printing){
  // Keep the actual pen advance for punctuation. The quad itself supplies
  // the top and height, including the font's vertical bearing.
  cell.w=advance;
  AcquireSRWLockExclusive(&lock);
  page.append(ch,cell);
  ReleaseSRWLockExclusive(&lock);
 }
 printing=previous;
 return advance;
}
static int SpriteHeight(int slot){
 __try {
  const Byte *pool=*sites.sprites;
  if(!pool)return 0;
  const Byte *sprite=pool+slot*88;
  return int(*(const float*)(sprite+0x28)-*(const float*)(sprite+0x24));
 } __except(EXCEPTION_EXECUTE_HANDLER){return 0;}
}
static int __cdecl Allocate(int row,int x,int y,int a,int colour,int font,int u,int v,int w,int h){
 const bool body=printing&&Address(_ReturnAddress())==sites.atlas&&printing->row==row;
 const int slot=allocateGlyph(row,x,y,a,colour,font,u,v,w,h);
 if(slot<0||slot>=Slots)return slot;
 AcquireSRWLockExclusive(&lock);
 // A recycled slot may now be a name, a choice or a gameplay label.
 if(page.total)for(int i=0;i<page.count;i++)if(page.cells[i].slot==slot){page.total=0;break;}
 ReleaseSRWLockExclusive(&lock);
 if(body){
  printing->slot=slot;printing->y=y;
  printing->h=SpriteHeight(slot); // append rejects zero and leaves the game visible
 }
 return slot;
}
static Byte ApplyOpacity(int slot,Byte value,Address caller){
 // A newly allocated glyph can still have zero alpha during its fade.
 // It has nevertheless been visited. Do not retire the preceding text.
 if(presenting&&caller==sites.blend&&slot>=0&&slot<Slots&&presenting->owns[slot]){
  presenting->owns[slot]=false;
  if(value)presenting->ink=true;
  return 0;
 }
 return value;
}
static Byte __cdecl Alpha(int slot){return ApplyOpacity(slot,opacity(slot),Address(_ReturnAddress()));}
static void Report(const Frame *f,unsigned id){
 static unsigned visible=0,lastPage=0,lastTag=0,serial=0;
 static DWORD sentAt=0;
 constexpr int batch=16;
 static int previous=0;
 static Cell last[Capacity];
 if(!f||lastPage!=id||lastTag!=f->tag){
  if(visible)Msg::Log("ToMe_DRAWRUN engine=spikechunsoft clear=%u",visible);
  visible=0;previous=0;
 }
 if(!f)return;
 if(!visible){visible=++serial;lastPage=id;lastTag=f->tag;}
 // A lost chunk must not leave an otherwise stationary page blank.
 // Resend all chunks under the same line id so assembly can restart at 0.
 const DWORD now=GetTickCount();
 if(previous==f->n&&!std::memcmp(last,f->cells,f->n*sizeof(Cell))&&
    (f->n<=batch||now-sentAt<500))return;
 sentAt=now;
 std::memcpy(last,f->cells,f->n*sizeof(Cell));previous=f->n;
 for(int at=0;at<f->n;at+=batch){
  char cells[288]={};int used=0;
  for(int i=at;i<f->n&&i<at+batch;i++){
   const Cell &r=f->cells[i];
   used+=sprintf_s(cells+used,sizeof(cells)-used,"%s%d,%d,%d,%d",i==at?"":";",r.x,r.y,r.w,r.h);
  }
  Msg::Log("ToMe_DRAWRUN engine=spikechunsoft line=%u tag=%08x n=%d at=%d cells=%s",visible,f->tag,f->n,at,cells);
 }
}
static int __cdecl Render(int pass){
 if(pass!=-1||presenting){
  Frame *outer=presenting;presenting=nullptr;
  const int result=render(pass);presenting=outer;
  return result;
 }
 Frame frame{};
 static Gate control;
 unsigned id,tag;
 AcquireSRWLockShared(&lock);
 id=generation;tag=page.tag;
 const bool pending=page.total&&page.count;
 ReleaseSRWLockShared(&lock);
 const Gate::Verdict verdict=pending?control.get(sites.game,id,tag,GetTickCount()):Gate::Show;
 if(verdict!=Gate::Show){
  AcquireSRWLockShared(&lock);
  if(generation==id&&frame.prepare(page,tag))presenting=&frame;
  ReleaseSRWLockShared(&lock);
 }
 const int result=render(pass);
 // A held page has no answer yet: the reader gets its cells with the grant.
 bool hidden=verdict==Gate::Hide&&presenting&&frame.ink;
 presenting=nullptr;
 if(hidden)for(int i=0;i<frame.n;i++)if(frame.owns[frame.cells[i].slot]){hidden=false;break;}
 Report(hidden?&frame:nullptr,id);
 return result;
}
#ifndef MEGULIT_SPIKE_TEST
// Part of the existing MeguLitHook32 adapter. It does not claim an input
// stream, so normal stream selection and the private LIN gate are unchanged.
static void Arm(const wchar_t *name,Address base){
 const int game=!_wcsicmp(name,L"DR1_us.exe")?1:!_wcsicmp(name,L"DR2_us.exe")?2:0;
 if(!game)return;
 Answer answer;
 if(!Control(game,answer))return;
 wchar_t file[32768];DWORD n=GetModuleFileNameW(nullptr,file,32768);
 if(!n||n>=32768)return;
 WIN32_FILE_ATTRIBUTE_DATA info{};
 if(!GetFileAttributesExW(file,GetFileExInfoStandard,&info)||info.nFileSizeHigh)return;
 auto matches=[&](const char *sha){return DanganronpaPc::HashFile(file,info.nFileSizeLow,sha);};
 const bool exact=game==1?
  (matches(DanganronpaPcSig::ExeSha)||matches("3bce45412138d7f441c8b1aae7b9da5245a72ff678fe492ddcf53f1daab498eb")):
  (matches("8840bd4fd7aa2aaccb376f141e8ea12fce265107c2d94b87d243f77356893c4b")||
   matches("e9c2e050346617d29fb06b31578b9fb3a3fc541a4bd523bef0cd514ba9f18fe7"));
 if(!exact)return;
 const auto nt=(const IMAGE_NT_HEADERS*)(base+((const IMAGE_DOS_HEADER*)base)->e_lfanew);
 const auto section=IMAGE_FIRST_SECTION(nt);
 if(nt->FileHeader.NumberOfSections<3||std::memcmp(section->Name,".text",5)||std::memcmp(section[2].Name,".data",5)||
    !Locate((const Byte*)(base+section->VirtualAddress),section->Misc.VirtualSize,base+section[2].VirtualAddress,section[2].Misc.VirtualSize,game,sites)){
  Msg::Log("Spike PC dialogue disabled: unexpected draw layout");return;
 }
 struct Hook {Address site;void *callback;void **original;};
 Hook hooks[]={{sites.clear,(void*)Clear,(void**)&clearRow},{sites.print,(void*)Print,(void**)&printGlyph},
               {sites.allocate,(void*)Allocate,(void**)&allocateGlyph},{sites.opacity,(void*)Alpha,(void**)&opacity},
               {sites.frame,(void*)Render,(void**)&render}};
 int enabled=0;
 for(auto &h:hooks){
  if(MH_CreateHook((void*)h.site,h.callback,h.original)!=MH_OK)break;
  if(MH_EnableHook((void*)h.site)!=MH_OK)break;
  enabled++;
  if(h.site==sites.frame){Msg::Log("Spike PC dialogue DR%d ready",game);return;}
 }
 // A callback may still be in flight. The host owns trampoline teardown.
 while(enabled)MH_DisableHook((void*)hooks[--enabled].site);
 Msg::Log("Spike PC dialogue disabled: incomplete draw callbacks");
}
#endif
}

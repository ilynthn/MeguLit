// SPDX-License-Identifier: GPL-3.0-or-later
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <cstdio>
#include <fstream>
#include <string>
#include <vector>
#include <cassert>
namespace Msg {
 static std::vector<std::string> output;
 static void Log(const char *fmt,...){
  char text[512];va_list args;va_start(args,fmt);
  vsprintf_s(text,fmt,args);va_end(args);output.emplace_back(text);
 }
}
#define MEGULIT_SPIKE_TEST
static DWORD ticks=1000;
#define GetTickCount() ticks
#include "../DanganronpaDraw.h"
#undef GetTickCount
using namespace DanganronpaDraw;
// Optional local, read-only executable check. No executable pages, game
// process, Steam, user profile, or game assets are needed for this test.
static void CheckFile(const wchar_t *file,int game){
 std::ifstream f(file,std::ios::binary);
 std::vector<Byte> b((std::istreambuf_iterator<char>(f)),{});
 assert(b.size()>1024);
 auto dos=(const IMAGE_DOS_HEADER*)b.data();assert(dos->e_magic==IMAGE_DOS_SIGNATURE);
 assert(dos->e_lfanew>0&&size_t(dos->e_lfanew)+sizeof(IMAGE_NT_HEADERS)+3*sizeof(IMAGE_SECTION_HEADER)<b.size());
 auto nt=(const IMAGE_NT_HEADERS*)(b.data()+dos->e_lfanew);
 assert(nt->Signature==IMAGE_NT_SIGNATURE&&nt->FileHeader.Machine==IMAGE_FILE_MACHINE_I386);
 const auto s=IMAGE_FIRST_SECTION(nt);
 assert(s->PointerToRawData+size_t(s->Misc.VirtualSize)<=b.size());
 Byte *code=b.data()+s->PointerToRawData;
 const Address data=nt->OptionalHeader.ImageBase+s[2].VirtualAddress;
 Sites a{};
 assert(Locate(code,s->Misc.VirtualSize,data,s[2].Misc.VirtualSize,game,a));
 assert(!Locate(code,s->Misc.VirtualSize,data,s[2].Misc.VirtualSize,3-game,sites));
 *(Byte*)(a.blend-5)=0;
 assert(!Locate(code,s->Misc.VirtualSize,data,s[2].Misc.VirtualSize,game,sites));
 printf("PASS DR%d layout, wrong edition and missing opacity test\n",game);
}
static int draws[Slots];
static void __cdecl ClearLayer(int row){assert(row>0);}
static unsigned reads=0;
static bool ReadGrant(int,unsigned &tag){
 tag=++reads;
 return reads!=2;
}
static Byte __cdecl Fade(int slot){++draws[slot];return 203;}
__declspec(noinline) static Byte Display(int slot){
 // The test uses the same opacity decision without pretending to have
 // an engine return address.
 return ApplyOpacity(slot,Fade(slot),sites.blend);
}
int wmain(int argc,wchar_t **argv){
 if(argc==3){CheckFile(argv[1],1);CheckFile(argv[2],2);}
 GrantCache cache;
 for(DWORD i=0;i<250;i++)assert(cache.get(1,7,i,ReadGrant)==1);
 // A failed refresh revokes the old grant, and does not cause per-frame retries.
 for(DWORD i=250;i<500;i++)assert(cache.get(1,7,i,ReadGrant)==0);
 assert(cache.get(1,7,500,ReadGrant)==3);
 assert(cache.get(1,8,501,ReadGrant)==4&&reads==4);
 const std::string cfg="#cfg roles=1 embed=0 zh=1 srcHide=1\r\n#table spikechunsoft dialogue=1";
 unsigned grant=123;
 assert(ParseControl(cfg+"\r\n",1,grant)&&!grant);
 assert(ParseControl(cfg+" tag=1234abcd\r\n",1,grant)&&grant==0x1234abcd);
 assert(!ParseControl(cfg+" tag=1234abcd\r\n",2,grant));
 assert(!ParseControl("#cfg roles=1 embed=0 zh=1\r\n#table spikechunsoft dialogue=1 tag=1234abcd\r\n",1,grant));
 assert(!ParseControl(cfg+" tag=1234abcd tag=1234abcd\r\n",1,grant));
 assert(!ParseControl(cfg+" tag=1234abcg\r\n",1,grant));
 static Byte sprites[Slots*88]={},layers[60*6]={};
 const Byte *pool=sprites;
 sites={};sites.game=1;sites.rows=5;sites.blend=1234;sites.sprites=&pool;sites.layers=layers;
 wchar_t text[Capacity]={};text[0]=L'朝';text[1]=0x3000;text[Columns]=L'夜';
 page.begin(text,5);
 assert(page.total==2);
 for(int row=1;row<=2;row++){
  const int slot=row*10;
  sprites[slot*88]=1;sprites[slot*88+1]=Byte(row);
  Byte *layer=layers+row*60;layer[1]=255;layer[2]=1;
  *(float*)(layer+12)=272.f;
  page.append(row==1?L'朝':L'夜',{row,slot,36,348+40*row,32,32});
 }
 assert(page.count==2);
 // The control menu clears its own rows while the LIN page is still alive.
 clearRow=ClearLayer;
 Clear(4);
 assert(page.total==2);
 Frame frame{};
 assert(!frame.prepare(page,0)&&!frame.prepare(page,page.tag+1));
 assert(frame.prepare(page,page.tag));
 presenting=&frame;
 assert(ApplyOpacity(10,203,999)==203);
 assert(ApplyOpacity(20,0,sites.blend)==0&&!frame.ink&&!frame.owns[20]);
 frame.owns[20]=true;
 assert(Display(10)==0&&Display(20)==0&&frame.ink);
 frame.owns[20]=true;
 assert(ApplyOpacity(20,0,sites.blend)==0&&!frame.owns[20]);
 // The other slots in the atlas, including UI on the same layer, stay.
 for(int slot:{0,1,2,3,4,11,21,1520})assert(Display(slot)==203);
 presenting=nullptr;
 assert(Display(10)==203&&draws[10]==2);
 Report(&frame,1);Report(&frame,1);
 assert(Msg::output.size()==1&&Msg::output[0].find("n=2 at=0 cells=36,388,32,32;36,428,32,32")!=std::string::npos);
 Report(nullptr,1);assert(Msg::output.back()=="ToMe_DRAWRUN engine=spikechunsoft clear=1");
 // The game may be paused after a multi-part report lost its middle chunk.
 Frame longPage{};longPage.n=33;longPage.tag=123;
 for(int i=0;i<longPage.n;i++)longPage.cells[i]={1,i,36+i*24,422,24,30};
 Msg::output.clear();
 Report(&longPage,2);
 assert(Msg::output.size()==3);
 const auto chunks=Msg::output;
 ticks+=499;Report(&longPage,2);assert(Msg::output==chunks);
 Msg::output.clear();
 ++ticks;Report(&longPage,2);
 assert(Msg::output==chunks);
 Report(nullptr,2);Msg::output.clear();
 ticks+=500;Report(nullptr,2);assert(Msg::output.empty());
 // A discarded renderer must leave the game's own sprites visible.
 Frame lost{};
 sites.sprites=nullptr;
 assert(!lost.prepare(page,page.tag)&&SpriteHeight(10)==0);
 sites.sprites=&pool;sites.layers=nullptr;
 assert(!lost.prepare(page,page.tag));
 sites.layers=layers;
 *(float*)(sprites+10*88+0x28)=31.f;
 assert(SpriteHeight(10)==31);
 Frame second{};
 sprites[88*10+1]=6;assert(!second.prepare(page,page.tag));
 sprites[88*10+1]=1;layers[62]=0;assert(!second.prepare(page,page.tag));
 Clear(2);
 assert(!page.total);
 // Closing the controls redraws the same LIN cells without a new LIN 02.
 // A new slot is not owned until the dialogue printer allocates it again.
 sites.text=text;
 page.append(L'朝',{1,11,36,388,32,32});
 page.append(L'夜',{2,21,36,428,32,32});
 assert(page.total==2&&page.count==2);
 for(int row=1;row<=2;row++){
  sprites[(row*10+1)*88]=1;sprites[(row*10+1)*88+1]=Byte(row);
  layers[row*60+2]=1;
 }
 Frame resumed{};
 assert(resumed.prepare(page,page.tag));
 presenting=&resumed;
 assert(Display(10)==203&&Display(20)==203&&Display(11)==0&&Display(21)==0);
 presenting=nullptr;
 Clear(1);
 page.append(L'朝',{1,10,88,388,32,32});
 assert(!page.total);
 text[Columns]=L'昼';
 page.append(L'朝',{1,10,36,388,32,32});
 assert(!page.total);
 page.begin(text,5);page.append(L'声',{1,10,36,388,32,32});
 assert(!page.total);
 puts("PASS only current dialogue invisible; fade, other callers, UI, restoration, geometry and clear");
 return 0;
}

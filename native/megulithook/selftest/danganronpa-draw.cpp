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
static Answer reply;
static bool unreadable=false;
static bool ReadAnswer(int,Answer &answer){
 ++reads;
 if(unreadable)return false;
 answer=reply;
 return true;
}
static Byte __cdecl Fade(int slot){++draws[slot];return 203;}
__declspec(noinline) static Byte Display(int slot){
 // The test uses the same opacity decision without pretending to have
 // an engine return address.
 return ApplyOpacity(slot,Fade(slot),sites.blend);
}
static int drawn=0;
static Byte seen=0;
static int __cdecl DrawOne(int){seen=Display(drawn);return 0;}
// The control file of this test process, as core/engine-draw.cjs writes it.
static std::wstring ControlFile(){
 wchar_t tmp[MAX_PATH],file[MAX_PATH+64];
 assert(GetTempPathW(MAX_PATH,tmp));
 swprintf_s(file,L"%sMeguLit",tmp);CreateDirectoryW(file,nullptr);
 swprintf_s(file,L"%sMeguLit\\draw",tmp);CreateDirectoryW(file,nullptr);
 swprintf_s(file,L"%sMeguLit\\draw\\%lu.txt",tmp,GetCurrentProcessId());
 return file;
}
static void WriteControl(const char *answer,unsigned tag){
 char row[160];
 if(answer)sprintf_s(row,"#cfg roles=1 embed=0 zh=1 srcHide=1\r\n#table spikechunsoft dialogue=1 %s=%08x\r\n",answer,tag);
 else strcpy_s(row,"#cfg roles=1 embed=0 zh=1 srcHide=1\r\n#table spikechunsoft dialogue=1\r\n");
 std::wstring text(1,wchar_t(0xfeff));
 for(const char *c=row;*c;c++)text+=wchar_t(*c);
 HANDLE h=CreateFileW(ControlFile().c_str(),GENERIC_WRITE,FILE_SHARE_READ,nullptr,CREATE_ALWAYS,0,nullptr);
 assert(h!=INVALID_HANDLE_VALUE);
 DWORD wrote=0;
 assert(WriteFile(h,text.data(),DWORD(text.size()*2),&wrote,nullptr)&&wrote==text.size()*2);
 CloseHandle(h);
}
int wmain(int argc,wchar_t **argv){
 if(argc==3){CheckFile(argv[1],1);CheckFile(argv[2],2);}
 Gate gate;
 const auto says=[](unsigned tag,unsigned keep){reply={};reply.tag=tag;reply.keep=keep;reply.hiding=true;};
 // The reader hides dialogue: the first page of a run is held from its first
 // frame and asks every frame until the reader answers.
 says(0,0);
 assert(gate.get(1,7,0xaa,0,ReadAnswer)==Gate::Hold);
 assert(gate.get(1,7,0xaa,16,ReadAnswer)==Gate::Hold&&reads==2);
 says(0xaa,0);
 assert(gate.get(1,7,0xaa,33,ReadAnswer)==Gate::Hide&&reads==3);
 // An answered page asks four times per second.
 for(DWORD i=34;i<283;i++)assert(gate.get(1,7,0xaa,i,ReadAnswer)==Gate::Hide);
 assert(reads==3);
 // A failed refresh revokes the old grant, and does not cause per-frame retries.
 unreadable=true;
 for(DWORD i=500;i<750;i++)assert(gate.get(1,7,0xaa,i,ReadAnswer)==Gate::Show);
 assert(reads==4);
 unreadable=false;
 assert(gate.get(1,7,0xaa,750,ReadAnswer)==Gate::Hide);
 // The next page is held from its first frame while the file still carries
 // the previous sentence.
 reads=0;
 assert(gate.get(1,8,0xbb,1000,ReadAnswer)==Gate::Hold);
 assert(gate.get(1,8,0xbb,1016,ReadAnswer)==Gate::Hold&&reads==2);
 says(0xbb,0);
 assert(gate.get(1,8,0xbb,1033,ReadAnswer)==Gate::Hide);
 // A sentence the reader leaves to the game shows as soon as it says so.
 assert(gate.get(1,9,0xcc,2000,ReadAnswer)==Gate::Hold);
 says(0,0xcc);
 assert(gate.get(1,9,0xcc,2016,ReadAnswer)==Gate::Show);
 // No answer: the page shows after the bounded wait and the page after it
 // is not held at all (a skip, a reader that lost the stream).
 for(DWORD i=3000;i<3000+Gate::Wait;i++)assert(gate.get(1,10,0xdd,i,ReadAnswer)==Gate::Hold);
 assert(gate.get(1,10,0xdd,3000+Gate::Wait,ReadAnswer)==Gate::Show);
 assert(gate.get(1,11,0xee,4400,ReadAnswer)==Gate::Show);
 assert(gate.get(1,11,0xee,4416,ReadAnswer)==Gate::Show);
 // A late grant hides it at the next frame, and the following page is held again.
 says(0xee,0);
 assert(gate.get(1,11,0xee,4433,ReadAnswer)==Gate::Hide);
 assert(gate.get(1,12,0xff,5000,ReadAnswer)==Gate::Hold);
 // The reader answers with other characters than the page's (a code it
 // kept): the game draws the page at once, not after the wait.
 says(0,0x1234);
 assert(gate.get(1,12,0xff,5016,ReadAnswer)==Gate::Show);
 // That answer belongs to the old page now: the next one waits for its own.
 assert(gate.get(1,13,0x77,6000,ReadAnswer)==Gate::Hold);
 assert(gate.get(1,13,0x77,6016,ReadAnswer)==Gate::Hold);
 says(0x77,0);
 assert(gate.get(1,13,0x77,6033,ReadAnswer)==Gate::Hide);
 // The same sentence twice in a row is answered before it begins.
 assert(gate.get(1,14,0x77,7000,ReadAnswer)==Gate::Hide);
 // 隐藏游戏原文 off: nothing is ever held.
 Gate reading;
 reply={};
 assert(reading.get(1,1,0xaa,0,ReadAnswer)==Gate::Show);
 const std::string cfg="#cfg roles=1 embed=0 zh=1 srcHide=1\r\n#table spikechunsoft dialogue=1";
 const std::string unarmed="#cfg roles=1 embed=0 zh=1\r\n#table spikechunsoft dialogue=1";
 Answer grant;grant.tag=123;
 assert(ParseControl(cfg+"\r\n",1,grant)&&!grant.tag&&!grant.keep&&grant.hiding);
 assert(ParseControl(unarmed+"\r\n",1,grant)&&!grant.hiding);
 assert(ParseControl(cfg+" tag=1234abcd\r\n",1,grant)&&grant.tag==0x1234abcd&&!grant.keep);
 assert(ParseControl(cfg+" keep=1234abcd\r\n",1,grant)&&grant.keep==0x1234abcd&&!grant.tag);
 assert(!ParseControl(cfg+" tag=1234abcd\r\n",2,grant));
 assert(!ParseControl(unarmed+" tag=1234abcd\r\n",1,grant));
 assert(ParseControl(unarmed+" keep=1234abcd\r\n",1,grant)&&grant.keep==0x1234abcd);
 assert(!ParseControl(cfg+" tag=1234abcd tag=1234abcd\r\n",1,grant));
 assert(!ParseControl(cfg+" keep=1234abcd tag=1234abcd\r\n",1,grant));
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
 // The whole presenter: a new sentence is undrawn from its first frame, while
 // the control file still carries the previous sentence's grant.
 render=DrawOne;
 const auto open=[&](wchar_t c,int slot){
  ++generation;
  std::memset(text,0,sizeof text);text[0]=c;
  page.begin(text,5);
  sprites[slot*88]=1;sprites[slot*88+1]=1;
  Byte *layer=layers+60;layer[1]=255;layer[2]=1;layer[3]=0;layer[5]=0;
  page.append(c,{1,slot,36,388,32,32});
  assert(page.total==1&&page.count==1);
  drawn=slot;
  return page.tag;
 };
 const auto frame1=[&]{seen=255;Render(-1);return seen;};
 const auto cells=[&]{int n=0;for(const auto &line:Msg::output)if(line.find(" cells=")!=std::string::npos)n++;return n;};
 Msg::output.clear();
 ticks=100000;
 // The first sentence of a run, before the reader knows it.
 WriteControl(nullptr,0);
 const unsigned first=open(L'朝',30);
 assert(frame1()==0&&cells()==0);
 WriteControl("tag",first);
 ticks+=33;
 assert(frame1()==0&&cells()==1);
 ticks+=1000;
 const unsigned next=open(L'夜',31);
 Msg::output.clear();
 assert(frame1()==0);
 // The reader only gets the cells of a sentence it has granted.
 assert(cells()==0&&Msg::output.size()==1&&Msg::output[0].find(" clear=")!=std::string::npos);
 ticks+=33;
 assert(frame1()==0&&cells()==0);
 WriteControl("tag",next);
 ticks+=33;
 assert(frame1()==0&&cells()==1);
 // A sentence without kana: held for the frames until the reader says keep.
 ticks+=1000;
 const unsigned third=open(L'…',32);
 assert(frame1()==0);
 WriteControl("keep",third);
 ticks+=33;
 assert(frame1()==203);
 // The reader stops answering: the game shows the page after the wait, and
 // the next page from its first frame.
 ticks+=1000;
 open(L'昼',33);
 assert(frame1()==0);
 ticks+=Gate::Wait;
 assert(frame1()==203);
 ticks+=1000;
 open(L'声',34);
 assert(frame1()==203);
 DeleteFileW(ControlFile().c_str());
 puts("PASS a new sentence is undrawn from its first frame until the reader answers, bounded");
 puts("PASS only current dialogue invisible; fade, other callers, UI, restoration, geometry and clear");
 return 0;
}

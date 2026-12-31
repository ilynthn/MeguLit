// SPDX-License-Identifier: GPL-3.0-or-later
// engine-draw, SiglusEngine (docs/engine-draw-native.md; template: YurisDraw.h). Every glyph any text area of the engine
// lays out goes through one std::vector<moji>::push_back, found by structure in any build (SiglusDrawSig.h; CLANNAD
// 1.1.134.0 and Summer Pockets 1.1.137.0 both match). At that push the moji on the caller's stack holds the character,
// its x / y in the text area, its size and colour number; the return address tells which layout pushed it, and for the
// message layout add_msg's own return address ([ebp+4]) tells which VM command called it:
//   print   mwnd.print -> role=line        namemsg  a name inside the message -> role=name     backlog  msgbk -> role=system
//   name    mwnd.namae (name window) -> role=name     msgsel  mwnd.sel / selmsg item -> role=choice
//   selbtn  global.selbtn item -> role=choice          ruby    mwnd.ruby: the reading glyphs above a base, folded into
//                                                       the base run as ruby=<start>:<len>:<reading> (the reading
//                                                       is the msg's own ruby string, the base is the run's glyphs
//                                                       between the ruby start and the pen)
// One record a run (the glyphs of one text area on one line), MESSAGE_SIZE caps a line at 500 bytes:
//   ToMe_DRAWRUN engine=siglus run=N role=R id=<layout>:<text area> n= x0= y0= x1= y1= size= color= [ruby=s:l:よみ|...] text=
// x0 y0 = the top left of the first glyph cell, x1 y1 = the bottom right of the last (x + size, y + size), in the text
// area's own pixels: where each text area sits on screen is learned per game (version diff) from these runs and the
// glyph / GPU positions, as for YU-RIS. color = the engine's colour number (-1 = the window's default), not RGB. A text
// area cleared for a new page (msg::clear):
//   ToMe_DRAWRUN engine=siglus clear id=<text area>
// The window of the page MeguLit draws was put away with the text in it, or is back:
//   ToMe_DRAWRUN engine=siglus window=0|1
// With body=1 a row goes out on its first frame, and a ruby the engine sets after that follows it:
//   ToMe_DRAWRUN engine=siglus late run=<the row's run> ruby=s:l:よみ
// Where a text area sits on the game's screen (msg::frame, when the build has it; Gameexe #SCREEN_SIZE pixels, guessed
// from the engine using the same sum for its mouse hit rects): once it has held for 3 frames and changed,
//   ToMe_DRAWRUN engine=siglus origin id=<text area> ox= oy=
// and every later run of that area carries ox= oy= too (screen x = x0 + ox). rgb= is the colour number through the
// engine's own colour table (#COLOR_TABLE, 0xFFRRGGBB entries), when the build has the lookup.
// The name window has a frame of its own (name::frame): its origin is reported the same way, under the name window's
// glyph vector. When it empties it is told as a clear of that id; when it has had no frame for 400 ms (its message
// window was closed with the name still in it) as "origin gone id=", and its origin is told again when frames resume. A choice item (mwnd.sel / selmsg) is laid out into a temporary and copied into the item, so its runs
// cannot be matched by address; the item's own frame gives, once it has held for 3 frames and changed,
//   ToMe_DRAWRUN engine=siglus sel id=<item> n=<glyphs> box=<left>,<top>,<right>,<bottom> ox= oy=
// (box = the item's click rect, ox oy = where its glyphs' x0 y0 sit, all screen pixels), and
//   ToMe_DRAWRUN engine=siglus sel gone id=<item>
// when the item has had no frame for 400 ms (the choice was taken). Items come in the order of their runs.
// Opt-in: nothing is hooked until MeguLit's control file %TEMP%\MeguLit\draw\<pid>.txt says roles=1 (draw.roles of this
// game's diff in The Seed) or srcHide=<mask> (draw.sourceHide); a watcher thread checks it every 2 s, every 250 ms once
// the hooks are in. Records are written with roles=1, and also while srcHide hides a name, a choice or the backlog
// (MeguLit draws what was left out from them). The hooks call the game's own functions in every case; observing only reads the engine's memory
// (inside __try).
// Source hide (2026-12-08, draw.sourceHide; docs/engine-siglus-embed.md): srcHide is a bit per role (1 line, 2 name,
// 4 choice, 8 system = the backlog page). A glyph of such a role is pushed as U+3000: the character code in the moji on
// the caller's stack is swapped for the call only and put back when push_back returns, so the layout the engine already
// did (pen positions, wrapping, the plain text and backlog strings, the script's own string) stays the original's and the
// text area draws nothing for it. A run laid out that way carries hid=1. Glyphs already pushed keep what they were.
// Body (2026-12-23, draw.engineBody): with body=1 beside a srcHide that has the line bit, the records are written for the
// hidden dialogue too, so MeguLit draws every line where the engine laid it out (core/engine-body.cjs). A dialogue run
// carries msg=<n>, the add_msg call it belongs to: the rows of one message are one line of the reader. A row longer than
// one record goes on in the next one.
// Giving the page back (2026-12-24, body=1): msg::frame looks every moji of the area up by its type, code and size on every
// frame, so a character left out comes back by writing its own code into the moji that stands in the vector. Every one left
// out is kept (Left), and the first frame after the hide went off puts them back, on the game's own thread:
//   ToMe_DRAWRUN engine=siglus restored id=<text area>
#pragma once
#include <windows.h>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>
#include "MinHook.h"
#include "SiglusDrawSig.h"
#include "EngineBodyControl.h"
#include "BodyAway.h"
namespace SiglusDraw {
static void *OrigPush = nullptr, *OrigClear = nullptr, *OrigFrame = nullptr, *OrigNameFrame = nullptr, *OrigSelFrame = nullptr;
static SiglusDrawSig::Result Sig;
// the dialogue of draw.engineBody is only left undrawn where its place can be told: msg::frame hooked (FrameHooked), the scenario hook on
// add_msg numbering the messages (LineHooked), and a place really told by the time the third one comes (Placed)
static volatile LONG FrameHooked = 0, LineHooked = 0, Placed = 0, LastHidden = 0, HiddenMessages = 0;
static volatile LONG Armed = 0, Installed = 0, Observing = 0, HideMask = 0, Body = 0;
static volatile LONG Message = 0; // add_msg calls seen: which message a dialogue run belongs to
static volatile uintptr_t ReplyArea = 0; // the text area whose current add_msg call lays out MeguLit's own write-back (KeepLine)
static bool Permitted=false,Blocked=false;
static LONG Epoch=0;
static CRITICAL_SECTION Lock;
// moji layout (both builds): +0 type (0 = character), +4 code, +8 size, +0xc colour no., +0x18 x, +0x1c y
static int Stride = 0; // bytes from one moji of a text area's vector to the next, read from push_back itself
struct LeftOut { uintptr_t vec; int index, x, y, role, group; unsigned short code; };
static std::vector<LeftOut> Left; static int Groups = 0; // (under Lock) group: the choice item a character belongs to
struct Moji { int type, code, size, color, x, y; long rgb; };
struct Glyph { long x, y, size; wchar_t c; };
enum { HIDE_LINE = 1, HIDE_NAME = 2, HIDE_CHOICE = 4, HIDE_SYSTEM = 8, HIDE_ALL = 15 };
enum { R_LINE, R_NAME, R_CHOICE, R_SYSTEM };
static const char *const RoleName[] = {"line", "name", "choice", "system"};
// the current run (under Lock)
static uintptr_t RunVec = 0; static int RunRole = -1, RunSrc = -1, RunColor = 0; static long RunRgb = -1; static unsigned Run = 0, RunNo = 0; static LONG RunMsg = 0; static bool RunHid = false;
static std::vector<Glyph> RunG; static std::string RunRuby; static DWORD LastTick = 0;
// body=1: the row told last. The engine sets a ruby once its base is on the screen, and by then a frame has sent the row
// out (OnFrameUnsafe): the reading then goes after it in a record of its own
// body=1: is the page MeguLit draws on the screen? The engine paints a text area every frame while its window is up, and stops when
// the script puts the window away with the text still in it (a black screen between two scenes): window=0, and window=1 once
// it is painted again. Only the time the game goes on without it counts (BodyAway.h)
static uintptr_t PageArea = 0; static bool PageAway = false; static BodyAway::Absence PageGone; enum : DWORD { PageUnseen = 200 };
static void PageBack() { if (PageAway) { PageAway = false; Msg::Log("ToMe_DRAWRUN engine=siglus window=1"); } }
static std::vector<Glyph> SentG; static uintptr_t SentVec = 0; static unsigned SentNo = 0; static LONG SentMsg = 0;
// the ruby being laid out: the glyphs of one ruby call come one after another
static bool InRuby = false;
// text areas that drew since their last clear (a clear of any other is not news)
static uintptr_t Drawn[32]; static int NDrawn = 0;
// screen origin per text area (keyed by its glyph vector, like the run ids)
struct Origin { uintptr_t vec; long ox, oy, cx, cy; int same; bool known, told; };
static Origin Origins[32]; static int NOrigins = 0;
// choice items on screen (keyed by the item object): the click rect and glyph origin last told, and when a frame last came
struct SelItem { uintptr_t item; long box[4], ox, oy, cur[6]; int same, n; bool told; DWORD seen; };
static SelItem Sels[16]; static int NSels = 0;
// the name window: its glyph vector while it shows a name, and when its frame last came (a name window that emptied or
// stopped having frames is told as a clear of its text area, like msg::clear tells a message area)
static uintptr_t NameArea = 0; static DWORD NameSeen = 0;
static void ResetPending(){
 RunVec=0;RunRole=RunSrc=-1;RunColor=0;RunRgb=-1;RunNo=0;RunMsg=0;RunHid=false;
 RunG.clear();RunRuby.clear();LastTick=0;InRuby=false;
 SentG.clear();SentVec=0;SentNo=0;SentMsg=0;
 PageBack();PageArea=0;
 NDrawn=NOrigins=0;memset(Drawn,0,sizeof Drawn);memset(Origins,0,sizeof Origins);
 NSels=0;memset(Sels,0,sizeof Sels);NameArea=0;NameSeen=0;
}
static void RevokeLocked(){Epoch++;Permitted=false;InterlockedExchange(&Observing,0);ResetPending();}
static Origin *OriginOf(uintptr_t vec, bool make) {
  for (int i = 0; i < NOrigins; i++) if (Origins[i].vec == vec) return &Origins[i];
  if (!make) return nullptr;
  if (NOrigins == 32) { memmove(Origins, Origins + 1, sizeof(Origins) - sizeof(Origins[0])); NOrigins--; }
  Origin *o = &Origins[NOrigins++]; memset(o, 0, sizeof *o); o->vec = vec; return o;
}

static std::string Utf8(const wchar_t *w, int n) {
  if (n <= 0) return std::string();
  int m = WideCharToMultiByte(CP_UTF8, 0, w, n, nullptr, 0, nullptr, nullptr); std::string r(m, '\0');
  WideCharToMultiByte(CP_UTF8, 0, w, n, &r[0], m, nullptr, nullptr); return r;
}
static void Clean(std::string &t, size_t cap) {
  if (t.size() > cap) { size_t cut = cap; while (cut > 0 && ((unsigned char)t[cut] & 0xc0) == 0x80) cut--; t.resize(cut); }
  for (char &c : t) if (c == '\r' || c == '\n' || c == '\t') c = ' ';
}
static void Flush() {
  if(!Observing){ResetPending();return;}
  if(RunG.empty())return;
  LONG epoch=Epoch;int role=RunRole,src=RunSrc,color=RunColor;uintptr_t vec=RunVec;unsigned number=RunNo;size_t count=RunG.size();
  if(role<0||role>R_SYSTEM||src<0||src>=SiglusDrawSig::P_COUNT){ResetPending();return;}
  long x0=RunG[0].x,y0=RunG[0].y,x1=x0,y1=y0,size=0;std::wstring w;
  for(auto &g:RunG){
    if(g.x<x0)x0=g.x;if(g.y<y0)y0=g.y;
    if(g.x+g.size>x1)x1=g.x+g.size;if(g.y+g.size>y1)y1=g.y+g.size;
    if(g.size>size)size=g.size;w.push_back(g.c);
  }
  std::string ruby=RunRuby;Clean(ruby,90);
  char extra[160]="";Origin *o=OriginOf(vec,false);
  if(RunRgb>=0)sprintf_s(extra," rgb=%06lx",RunRgb&0xffffff);
  if(o&&o->known){size_t n=strlen(extra);sprintf_s(extra+n,sizeof extra-n," ox=%ld oy=%ld",o->ox,o->oy);}
  if(RunHid){size_t n=strlen(extra);sprintf_s(extra+n,sizeof extra-n," hid=1");}
  // gw = the advance from each glyph to the next as <px>x<count> groups (a row is mostly one pitch), so every glyph's
  // cell is known: x of glyph i = x0 + the advances before it; left out when it does not fit
  if(count>1){
    char gw[96]="";size_t used=0;bool fits=true;long step=RunG[1].x-RunG[0].x;int same=1;
    for(size_t i=2;i<=count&&fits;i++){
      long next=i<count?RunG[i].x-RunG[i-1].x:0x7fffffff;
      if(next==step){same++;continue;}
      int wrote=_snprintf_s(gw+used,sizeof gw-used,_TRUNCATE,"%s%ldx%d",used?",":"",step,same);
      if(wrote<0)fits=false;else used+=(size_t)wrote;
      step=next;same=1;
    }
    if(fits&&used){size_t n=strlen(extra);if(n+used+5<sizeof extra)sprintf_s(extra+n,sizeof extra-n," gw=%s",gw);}
  }
  std::string t=Utf8(w.data(),(int)w.size());Clean(t,120);
  char msg[24]="";if(Body&&role==R_LINE&&src==SiglusDrawSig::P_PRINT&&RunMsg)sprintf_s(msg," msg=%ld",RunMsg);
  if(!Observing||epoch!=Epoch)return;
  Msg::Log("ToMe_DRAWRUN engine=siglus run=%u role=%s id=%s:%x n=%d x0=%ld y0=%ld x1=%ld y1=%ld size=%ld color=%d%s%s%s%s text=%s",
           number,RoleName[role],SiglusDrawSig::PushName[src],(unsigned)vec,(int)count,
           x0,y0,x1,y1,size,color,msg,extra,ruby.empty()?"":" ruby=",ruby.c_str(),t.c_str());
  if(!Observing||epoch!=Epoch)return;
  if(*msg&&RunHid){SentG.swap(RunG);SentVec=vec;SentNo=number;SentMsg=RunMsg;}else SentVec=0;
  RunG.clear();RunRuby.clear();
}
static void MarkDrawn(uintptr_t msg) {
  for (int i = 0; i < NDrawn; i++) if (Drawn[i] == msg) return;
  if (NDrawn < 32) Drawn[NDrawn++] = msg; else { memmove(Drawn, Drawn + 1, sizeof(Drawn) - sizeof(Drawn[0])); Drawn[31] = msg; }
}
// a ruby: the reading and the base's start, read from the msg the ruby glyphs go into (copied inside __try)
struct RubyInfo { bool ok; long startX, startY, penX, penAdd; wchar_t text[64]; int n; };
static RubyInfo ReadRuby(uintptr_t msg) {
  RubyInfo r{}; __try {
    const unsigned char *m = (const unsigned char *)msg;
    r.startX = *(const long *)(m + Sig.rubyX); r.startY = *(const long *)(m + Sig.rubyY);
    r.penX = *(const long *)(m + Sig.penX); r.penAdd = *(const long *)(m + Sig.penAdd);
    // MSVC std::wstring: 16 bytes (inline buffer or pointer), size, capacity
    const unsigned char *s = m + Sig.rubyStr; size_t size = *(const size_t *)(s + 16), cap = *(const size_t *)(s + 20);
    const wchar_t *p = cap >= 8 ? *(const wchar_t *const *)s : (const wchar_t *)s;
    r.n = (int)(size < 63 ? size : 63); for (int i = 0; i < r.n; i++) r.text[i] = p[i];
    r.ok = r.n > 0;
  } __except (EXCEPTION_EXECUTE_HANDLER) { r.ok = false; }
  return r;
}
static void OnRubyStart(uintptr_t vec) {
  if(!Observing||vec!=RunVec)return;
  const bool late=RunG.empty();if(late&&(!Body||SentG.empty()||vec!=SentVec||SentMsg!=Message))return;
  const std::vector<Glyph> &row=late?SentG:RunG;
  LONG epoch=Epoch;RubyInfo r=ReadRuby(vec-(uintptr_t)Sig.vec);if(!r.ok)return;
  long y=row.back().y;int start=-1,len=0;
  for(int i=0;i<(int)row.size();i++){
    long px=row[i].x-r.penAdd;
    if(row[i].y==y&&px>=r.startX&&px<r.penX){if(start<0)start=i;len=i-start+1;}
  }
  if(start<0)return;
  char head[32];sprintf_s(head,"%d:%d:",start,len);
  std::string reading=Utf8(r.text,r.n);for(char &c:reading)if(c=='|'||c==' ')c='_';
  if(!Observing||epoch!=Epoch)return;
  if(late){Msg::Log("ToMe_DRAWRUN engine=siglus late run=%u ruby=%s%s",SentNo,head,reading.c_str());return;}
  if(!RunRuby.empty())RunRuby+='|';RunRuby+=head;RunRuby+=reading;
}
static int HideRole(int src,int addSrc);
static bool Tellable(int role) { return !Body || role != R_LINE || (Message && (Placed || HiddenMessages < 2 || Message == LastHidden)); }
static void HandleUnsafe(int src, int addSrc, uintptr_t vec, const Moji &m) {
  if(!Observing||src<0||src>=SiglusDrawSig::P_COUNT)return;
  LONG epoch=Epoch;
  LastTick = GetTickCount();
  if (src == SiglusDrawSig::P_RUBY) { if (!InRuby) { InRuby = true; OnRubyStart(vec); } return; }
  InRuby = false;
  int role = R_LINE;
  if (src == SiglusDrawSig::P_PRINT) role = addSrc == SiglusDrawSig::A_NAMEMSG ? R_NAME : addSrc == SiglusDrawSig::A_BACKLOG ? R_SYSTEM : R_LINE;
  else if (src == SiglusDrawSig::P_NAME) role = R_NAME;
  else if (src == SiglusDrawSig::P_MSGSEL || src == SiglusDrawSig::P_SELBTN) role = R_CHOICE;
  else role = R_SYSTEM;
  bool same = !RunG.empty() && vec == RunVec && role == RunRole && src == RunSrc && m.y == RunG.back().y && m.x >= RunG.back().x;
  // body=1: every character of the hidden dialogue has to arrive, so a row longer than a record goes on in the next one
  if (same && Body && role == R_LINE && RunHid && (RunG.size() >= 32 || RunMsg != Message)) same = false;
  if (!same) { Flush();if(!Observing||epoch!=Epoch)return;RunNo = ++Run; RunVec = vec; RunRole = role; RunSrc = src; RunColor = m.color; RunRgb = m.rgb; RunMsg = Message; int hideRole = HideRole(src, addSrc); RunHid = hideRole >= 0 && (HideMask >> hideRole & 1) != 0 && Tellable(hideRole) && !(hideRole == R_LINE && ReplyArea && vec == ReplyArea); }
  if (Body && role == R_LINE && RunHid && PageArea != vec) { PageArea = vec; PageGone.here(LastTick); }
  Glyph g; g.x = m.x; g.y = m.y; g.size = m.size; g.c = m.type == 0 ? (wchar_t)m.code : (wchar_t)0xfffc; RunG.push_back(g);
  if (src == SiglusDrawSig::P_PRINT || src == SiglusDrawSig::P_NAME) MarkDrawn(vec - (uintptr_t)Sig.vec);
  if (RunG.size() > 400) Flush();
}
static void OnPushUnsafe(DWORD ret, const unsigned char *moji, uintptr_t vec, const unsigned char *callerEbp) {
  Moji m{}; int src, addSrc = -1;
  __try {
    src = SiglusDrawSig::PushRole(Sig, ret);
    if (src == SiglusDrawSig::P_PRINT) addSrc = SiglusDrawSig::AddRole(Sig, *(const DWORD *)(callerEbp + 4));
    m.type = *(const int *)moji; m.code = *(const int *)(moji + 4) & 0xffff; m.size = *(const int *)(moji + 8);
    m.color = *(const int *)(moji + 0xc); m.x = *(const int *)(moji + 0x18); m.y = *(const int *)(moji + 0x1c);
    m.rgb = -1;
    const uintptr_t table = Sig.colors ? *(const uintptr_t *)(uintptr_t)Sig.colors : 0;
    if (table) { // the engine's lookup: the global points at the table, {first, end}; table[clamp(no, 0, n - 1)]
      const DWORD *b = *(const DWORD *const *)table, *e = *(const DWORD *const *)(table + 4);
      long n = (long)(e - b);
      if (b && n > 0) { long i = m.color < 0 ? 0 : m.color > n - 1 ? n - 1 : m.color; m.rgb = (long)(b[i] & 0xffffff); }
    }
  } __except (EXCEPTION_EXECUTE_HANDLER) { ResetPending();return; }
  HandleUnsafe(src, addSrc, vec, m);
}
static void OnClearUnsafe(uintptr_t msg) {
  LONG epoch=Epoch;bool news=false;
  for(int i=0;i<NDrawn;i++)if(Drawn[i]==msg){news=true;Drawn[i]=Drawn[--NDrawn];break;}
  if(SentVec-(uintptr_t)Sig.vec==msg)SentVec=0;
  if(PageArea-(uintptr_t)Sig.vec==msg&&!PageAway)PageArea=0; // an emptied area has no page to follow
  if(news){
    if(RunVec-(uintptr_t)Sig.vec==msg){Flush();if(!Observing||epoch!=Epoch)return;}
    InRuby=false;Msg::Log("ToMe_DRAWRUN engine=siglus clear id=%x",(unsigned)(msg+(uintptr_t)Sig.vec));
  }
}
// at msg::frame: ecx = the msg, the arguments on the caller's stack (entry esp + ebp displacement - 4)
static void OnFrameUnsafe(uintptr_t msg, const unsigned char *esp) {
  LONG epoch=Epoch;long ox, oy;
  __try {
    const unsigned char *param = *(const unsigned char *const *)(esp + 4);
    ox = (long)*(const float *)(param + Sig.frameX) + *(const long *)(esp + Sig.frameArgX - 4);
    oy = (long)*(const float *)(param + Sig.frameY) + *(const long *)(esp + Sig.frameArgY - 4);
  } __except (EXCEPTION_EXECUTE_HANDLER) { ResetPending();return; }
  uintptr_t vec = msg + (uintptr_t)Sig.vec;
  if (vec == PageArea) { PageGone.here(GetTickCount()); PageBack(); if(!Observing||epoch!=Epoch)return; }
  // body=1: the message is on its first frame, so its layout is done: its last row goes out now, not after the idle wait
  if (Body && vec == RunVec && RunHid && RunRole == R_LINE && !RunG.empty()) Flush();
  if(!Observing||epoch!=Epoch)return;
  Origin *o = OriginOf(vec, true);
  if (ox == o->cx && oy == o->cy) o->same++; else { o->cx = ox; o->cy = oy; o->same = 1; }
  // settled (3 frames) and new: a window opening slides, its last place is the one that counts
  if (o->same == 3 && (!o->told || o->ox != ox || o->oy != oy)) {
    InterlockedExchange(&Placed, 1);
    o->ox = ox; o->oy = oy; o->known = true; o->told = true;
    Msg::Log("ToMe_DRAWRUN engine=siglus origin id=%x ox=%ld oy=%ld", (unsigned)vec, ox, oy);
  }
}
// one settled origin per text area: 3 frames at the same place and not the one told before
static void OriginAt(uintptr_t vec, long ox, long oy) {
  Origin *o = OriginOf(vec, true);
  if (ox == o->cx && oy == o->cy) o->same++; else { o->cx = ox; o->cy = oy; o->same = 1; }
  if (o->same == 3 && (!o->told || o->ox != ox || o->oy != oy)) {
    o->ox = ox; o->oy = oy; o->known = true; o->told = true;
    Msg::Log("ToMe_DRAWRUN engine=siglus origin id=%x ox=%ld oy=%ld", (unsigned)vec, ox, oy);
  }
}
// at name::frame: ecx = the name window, [esp+4] = param, [esp+10h] / [esp+14h] = x / y
static void OnNameFrameUnsafe(uintptr_t name, const unsigned char *esp) {
  LONG epoch=Epoch;long ox, oy; bool empty;
  __try {
    const unsigned char *param = *(const unsigned char *const *)(esp + 4);
    ox = (long)*(const float *)(param + 0x14) + *(const long *)(esp + 0x10);
    oy = (long)*(const float *)(param + 0x18) + *(const long *)(esp + 0x14);
    const unsigned char *vec = (const unsigned char *)name + Sig.nameVec;
    empty = *(const unsigned char *const *)vec == *(const unsigned char *const *)(vec + 4);
  } __except (EXCEPTION_EXECUTE_HANDLER) { return; }
  if(!Observing||epoch!=Epoch)return;
  uintptr_t area = name + (uintptr_t)Sig.nameVec;
  if (empty) { if (NameArea == area) { NameArea = 0; Msg::Log("ToMe_DRAWRUN engine=siglus clear id=%x", (unsigned)area); } return; }
  NameArea = area; NameSeen = GetTickCount();
  OriginAt(area, ox, oy);
}
// at selitem::frame: ecx = the item, [esp+4] = param, [esp+14h] / [esp+18h] = x / y. Only a shown item (state 1 / 2) counts.
static void OnSelFrameUnsafe(uintptr_t item, const unsigned char *esp) {
  LONG epoch=Epoch;long v[6]; int n = 0;
  __try {
    const unsigned char *it = (const unsigned char *)item; int state = *(const int *)it; if (state != 1 && state != 2) return;
    const unsigned char *param = *(const unsigned char *const *)(esp + 4);
    long px = (long)*(const float *)(param + 0x14) + *(const long *)(esp + 0x14), py = (long)*(const float *)(param + 0x18) + *(const long *)(esp + 0x18);
    v[0] = *(const long *)(it + 0x2c) + px; v[1] = *(const long *)(it + 0x30) + py; v[2] = *(const long *)(it + 0x34) + px; v[3] = *(const long *)(it + 0x38) + py;
    v[4] = *(const long *)(it + 4) + px; v[5] = *(const long *)(it + 8) + py;
    const unsigned char *b = *(const unsigned char *const *)(it + 0x80), *e = *(const unsigned char *const *)(it + 0x84);
    n = b && e >= b ? (int)((e - b) / 0x3b4) : 0;
  } __except (EXCEPTION_EXECUTE_HANDLER) { return; }
  if(!Observing||epoch!=Epoch)return;
  SelItem *s = nullptr; for (int i = 0; i < NSels; i++) if (Sels[i].item == item) s = &Sels[i];
  if (!s) { if (NSels == 16) return; s = &Sels[NSels++]; memset(s, 0, sizeof *s); s->item = item; }
  s->seen = GetTickCount(); s->n = n;
  if (!memcmp(s->cur, v, sizeof v)) s->same++; else { memcpy(s->cur, v, sizeof v); s->same = 1; }
  if (s->same == 3 && (!s->told || memcmp(s->box, v, sizeof s->box) || s->ox != v[4] || s->oy != v[5])) {
    memcpy(s->box, v, sizeof s->box); s->ox = v[4]; s->oy = v[5]; s->told = true;
    Msg::Log("ToMe_DRAWRUN engine=siglus sel id=%x n=%d box=%ld,%ld,%ld,%ld ox=%ld oy=%ld", (unsigned)item, n, v[0], v[1], v[2], v[3], v[4], v[5]);
  }
}
static void DropLeft(uintptr_t vec, bool choices);
// a choice item without a frame for 400 ms is off the screen; so is the name window (its message window was closed)
// the game's main loop goes on. It may stand still while another program is in front, and the page stands with it
static void PageTurn(DWORD now, bool front) {
  if (!front) { PageGone.turned = now; return; }
  PageGone.turn(now);
  if (Body && PageArea && !PageAway && PageGone.without > PageUnseen) { PageAway = true; Msg::Log("ToMe_DRAWRUN engine=siglus window=0"); }
}
static void SelIdle() {
  DWORD now = GetTickCount();
  if (NameArea && now - NameSeen > 400) {
    // the window is off the screen with its name still in it: its place is taken back and told again when frames resume
    Msg::Log("ToMe_DRAWRUN engine=siglus origin gone id=%x", (unsigned)NameArea);
    if (Origin *o = OriginOf(NameArea, false)) { o->told = false; o->known = false; o->same = 0; }
    NameArea = 0;
  }
  for (int i = 0; i < NSels;) {
    if (now - Sels[i].seen <= 400) { i++; continue; }
    if (Sels[i].told) Msg::Log("ToMe_DRAWRUN engine=siglus sel gone id=%x", (unsigned)Sels[i].item);
    Sels[i] = Sels[--NSels]; if (!NSels) DropLeft(0, true);
  }
}
static int ObservationException(DWORD code){return code==0xe06d7363?EXCEPTION_CONTINUE_SEARCH:EXCEPTION_EXECUTE_HANDLER;}
static int MojisIn(uintptr_t vec) { const uintptr_t *v = (const uintptr_t *)vec; return Stride && v[0] && v[1] >= v[0] ? (int)((v[1] - v[0]) / Stride) : 0; }
// a choice item is laid out into a temporary that stands at the same place for each of them: one that starts over is the next item
static void KeepLeft(uintptr_t vec, const int *moji, int role) {
  const int index = MojisIn(vec);
  if (role != R_CHOICE) { for (size_t i = Left.size(); i-- > 0;) if (Left[i].vec == vec && Left[i].role != R_CHOICE && Left[i].index >= index) Left.erase(Left.begin() + i); }
  else { int last = -1; for (auto &l : Left) if (l.role == R_CHOICE && l.group == Groups) last = l.index; if (last < 0 || index <= last) Groups++; }
  if (Left.size() < 4000) Left.push_back({vec, index, moji[6], moji[7], role, role == R_CHOICE ? Groups : 0, (unsigned short)moji[1]});
}
static void DropLeft(uintptr_t vec, bool choices) { for (size_t i = Left.size(); i-- > 0;) if (choices ? Left[i].role == R_CHOICE : Left[i].role != R_CHOICE && Left[i].vec == vec) Left.erase(Left.begin() + i); }
// the moji in the vector is still the one that was left out: same place, still blank
static int *Standing(uintptr_t vec, const LeftOut &l) {
  if (l.index >= MojisIn(vec)) return nullptr;
  int *m = (int *)(*(const uintptr_t *)vec + (uintptr_t)l.index * Stride);
  return m[0] == 0 && (m[1] & 0xffff) == 0x3000 && m[6] == l.x && m[7] == l.y ? m : nullptr;
}
// a frame of this text area with the hide off: its characters are the game's again
static void GiveBack(uintptr_t vec) {
  bool line = false;
  for (size_t i = 0; i < Left.size();) {
    const LeftOut l = Left[i]; if (l.vec != vec || l.role == R_CHOICE || HideMask >> l.role & 1) { i++; continue; }
    if (int *m = Standing(vec, l)) { *(unsigned short *)(m + 1) = l.code; line = line || l.role == R_LINE; }
    Left.erase(Left.begin() + i);
  }
  if (line) Msg::Log("ToMe_DRAWRUN engine=siglus restored id=%x", (unsigned)vec);
}
// a choice item holds a copy of what was laid out: the first item of the layout order whose characters all stand in it
static void GiveBackChoice(uintptr_t vec) {
  if (HideMask & HIDE_CHOICE) return;
  int group = 0;
  for (size_t i = 0; i < Left.size() && !group; i++) {
    if (Left[i].role != R_CHOICE) continue;
    group = Left[i].group; for (auto &c : Left) if (c.role == R_CHOICE && c.group == Left[i].group && !Standing(vec, c)) { group = 0; break; }
  }
  if (!group) return;
  for (size_t i = 0; i < Left.size();) { const LeftOut l = Left[i]; if (l.role != R_CHOICE || l.group != group) { i++; continue; } if (int *m = Standing(vec, l)) *(unsigned short *)(m + 1) = l.code; Left.erase(Left.begin() + i); }
}
static void GiveBackSafe(uintptr_t vec, bool choice) { __try { if (choice) GiveBackChoice(vec); else GiveBack(vec); } __except (ObservationException(GetExceptionCode())) {} }
static void PushSafe(DWORD ret,const unsigned char *moji,uintptr_t vec,const unsigned char *ebp){__try{OnPushUnsafe(ret,moji,vec,ebp);}__except(ObservationException(GetExceptionCode())){ResetPending();}}
static void ClearSafe(uintptr_t msg){__try{OnClearUnsafe(msg);}__except(ObservationException(GetExceptionCode())){ResetPending();}}
static void FrameSafe(uintptr_t msg,const unsigned char *esp){__try{OnFrameUnsafe(msg,esp);}__except(ObservationException(GetExceptionCode())){ResetPending();}}
// Source hide. The push being hidden, per thread: where push_back really returns, the moji whose code was swapped and
// the code it had (the layout runs on the script thread; a slot per thread keeps any other caller apart).
struct HideSlot { DWORD ret; unsigned char *moji; unsigned short code; bool held; };
static DWORD HideTls = TLS_OUT_OF_INDEXES; static volatile LONG Hidden = 0;
static void PushAfter();
static int HideRole(int src,int addSrc){
  if(src==SiglusDrawSig::P_PRINT)return addSrc==SiglusDrawSig::A_NAMEMSG?R_NAME:addSrc==SiglusDrawSig::A_BACKLOG?R_SYSTEM:addSrc==SiglusDrawSig::A_LINE?R_LINE:-1;
  if(src==SiglusDrawSig::P_RUBY)return R_LINE;
  if(src==SiglusDrawSig::P_NAME)return Body&&!OrigNameFrame?-1:R_NAME; /* its frame tells where it stands and gives it back */
  // a choice is only left out when MeguLit can draw it where it stood: an item of mwnd.sel / selmsg is placed by its own
  // frame (the optional signature); a global.selbtn item has no place yet and stays the game's
  if(src==SiglusDrawSig::P_MSGSEL)return OrigSelFrame?R_CHOICE:-1;
  return -1;
}
// 1 = the code was swapped and push_back must come back through PushAfter
static int HideUnsafe(DWORD ret,unsigned char *moji,uintptr_t vec,const unsigned char *callerEbp,LONG mask){
  if(ret==(DWORD)(uintptr_t)PushAfter||HideTls==TLS_OUT_OF_INDEXES)return 0;
  int src=SiglusDrawSig::PushRole(Sig,ret),addSrc=-1;
  if(src==SiglusDrawSig::P_PRINT)addSrc=SiglusDrawSig::AddRole(Sig,*(const DWORD *)(callerEbp+4));
  int role=HideRole(src,addSrc);
  if(role<0||!(mask>>role&1)||*(const int *)moji!=0)return 0;
  if(role==R_LINE&&ReplyArea&&vec==ReplyArea)return 0; /* this call lays out MeguLit's own write-back */
  unsigned short code=*(const unsigned short *)(moji+4);
  if(code==0x3000||code==0x20||code==0x0a||code==0x0d||code==0)return 0;
  if(!Tellable(role))return 0;
  if(Body&&role==R_LINE&&code>=0xe000&&code<0xf900)return 0; /* a picture character only the game's font has: it stays the game's (core/siglus-draw.cjs leaves its place empty) */
  HideSlot *slot=(HideSlot *)TlsGetValue(HideTls);
  if(!slot){slot=(HideSlot *)HeapAlloc(GetProcessHeap(),HEAP_ZERO_MEMORY,sizeof(HideSlot));if(!slot||!TlsSetValue(HideTls,slot)){if(slot)HeapFree(GetProcessHeap(),0,slot);return 0;}}
  if(slot->held)return 0;
  slot->ret=ret;slot->moji=moji;slot->code=code;slot->held=true;
  if(Body&&role==R_LINE&&LastHidden!=Message){LastHidden=Message;HiddenMessages++;}
  if(Body){EnterCriticalSection(&Lock);KeepLeft(vec,(const int *)moji,role);LeaveCriticalSection(&Lock);}
  *(unsigned short *)(moji+4)=0x3000;InterlockedIncrement(&Hidden);
  return 1;
}
static int HideSafe(DWORD ret,unsigned char *moji,uintptr_t vec,const unsigned char *ebp,LONG mask){__try{return HideUnsafe(ret,moji,vec,ebp,mask);}__except(EXCEPTION_EXECUTE_HANDLER){return 0;}}
static int __cdecl OnPush(DWORD ret,unsigned char *moji,uintptr_t vec,const unsigned char *ebp){
 EnterCriticalSection(&Lock);try{if(Observing)PushSafe(ret,moji,vec,ebp);}catch(...){ResetPending();}LeaveCriticalSection(&Lock);
 LONG mask=HideMask;return mask?HideSafe(ret,moji,vec,ebp,mask):0;
}
// push_back returned: the caller's moji gets its own code back; the result is where the call really returns
static DWORD __cdecl OnPushAfter(){
 HideSlot *slot=(HideSlot *)TlsGetValue(HideTls);
 __try{*(unsigned short *)(slot->moji+4)=slot->code;}__except(EXCEPTION_EXECUTE_HANDLER){}
 slot->held=false;return slot->ret;
}
static void __cdecl OnClear(uintptr_t msg){
 EnterCriticalSection(&Lock);try{DropLeft(msg+(uintptr_t)Sig.vec,false);if(Observing)ClearSafe(msg);}catch(...){ResetPending();}LeaveCriticalSection(&Lock);
}
static void __cdecl OnFrame(uintptr_t msg,const unsigned char *esp){
 EnterCriticalSection(&Lock);try{if(!Left.empty())GiveBackSafe(msg+(uintptr_t)Sig.vec,false);if(Observing)FrameSafe(msg,esp);}catch(...){ResetPending();}LeaveCriticalSection(&Lock);
}
static void NameFrameSafe(uintptr_t name,const unsigned char *esp){__try{OnNameFrameUnsafe(name,esp);}__except(ObservationException(GetExceptionCode())){ResetPending();}}
static void SelFrameSafe(uintptr_t item,const unsigned char *esp){__try{OnSelFrameUnsafe(item,esp);}__except(ObservationException(GetExceptionCode())){ResetPending();}}
static void __cdecl OnNameFrame(uintptr_t name,const unsigned char *esp){
 EnterCriticalSection(&Lock);try{if(!Left.empty())GiveBackSafe(name+(uintptr_t)Sig.nameVec,false);if(Observing)NameFrameSafe(name,esp);}catch(...){ResetPending();}LeaveCriticalSection(&Lock);
}
static void __cdecl OnSelFrame(uintptr_t item,const unsigned char *esp){
 EnterCriticalSection(&Lock);try{if(!Left.empty())GiveBackSafe(item+0x80,true);if(Observing)SelFrameSafe(item,esp);}catch(...){ResetPending();}LeaveCriticalSection(&Lock);
}
static void Handle(int src,int add,uintptr_t vec,const Moji &m){
 EnterCriticalSection(&Lock);try{if(Observing)HandleUnsafe(src,add,vec,m);}catch(...){ResetPending();}LeaveCriticalSection(&Lock);
}
static const DWORD ObserverMxcsr=0x1f80;
static __declspec(naked) void FrameGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    lea eax,[ebx+36]
    push eax
    push dword ptr [ebx+24]
    call OnFrame
    add esp,8
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigFrame]
  }
}
static __declspec(naked) void NameFrameGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    lea eax,[ebx+36]
    push eax
    push dword ptr [ebx+24]
    call OnNameFrame
    add esp,8
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigNameFrame]
  }
}
static __declspec(naked) void SelFrameGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    lea eax,[ebx+36]
    push eax
    push dword ptr [ebx+24]
    call OnSelFrame
    add esp,8
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigSelFrame]
  }
}
static __declspec(naked) void PushGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    push dword ptr [ebx+8]
    push dword ptr [ebx+24]
    push dword ptr [ebx+40]
    push dword ptr [ebx+36]
    call OnPush
    add esp,16
    test eax,eax
    jz pass
    mov dword ptr [ebx+36],offset PushAfter
  pass:
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigPush]
  }
}
// where a hidden push returns to (push_back's own ret 4 came here): every register, the flags and the FPU / SSE state
// are the callee's, kept for the real caller
static __declspec(naked) void PushAfter() {
  __asm {
    lea esp,[esp-4]
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    call OnPushAfter
    mov dword ptr [ebx+36],eax
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    ret
  }
}
static __declspec(naked) void ClearGate() {
  __asm {
    pushfd
    pushad
    mov ebx,esp
    sub esp,527
    and esp,0xfffffff0
    fxsave [esp]
    fninit
    ldmxcsr ObserverMxcsr
    cld
    push dword ptr [ebx+24]
    call OnClear
    add esp,4
    fxrstor [esp]
    mov esp,ebx
    popad
    popfd
    jmp dword ptr [OrigClear]
  }
}
// the module's executable sections
static bool FindInImage(uintptr_t base) {
  auto dos = (IMAGE_DOS_HEADER *)base; auto nt = (IMAGE_NT_HEADERS *)(base + dos->e_lfanew); auto sec = IMAGE_FIRST_SECTION(nt);
  SiglusDrawSig::Seg segs[8]; int ns = 0;
  for (int i = 0; i < nt->FileHeader.NumberOfSections && ns < 8; i++, sec++) {
    if (!(sec->Characteristics & IMAGE_SCN_MEM_EXECUTE)) continue;
    segs[ns].va = (std::uint32_t)(base + sec->VirtualAddress); segs[ns].b = (const unsigned char *)(base + sec->VirtualAddress); segs[ns].n = sec->Misc.VirtualSize; ns++;
  }
  Sig = SiglusDrawSig::Find(segs, ns);
  if (!Sig.ok) { Msg::Log("ToMe_DRAWRUN engine=siglus off: %s", Sig.why); return false; }
  // add [reg+4], <bytes of a moji>: push_back moves the vector's end by one
  const unsigned char *push = (const unsigned char *)(uintptr_t)Sig.push;
  for (int i = 0; i < 0x120 && !Stride; i++) if (push[i] == 0x81 && push[i + 1] >= 0x40 && push[i + 1] <= 0x47 && push[i + 2] == 4) { const int n = *(const int *)(push + i + 3); if (n >= 0x24 && n < 0x2000) Stride = n; }
  return true;
}
// a run nobody continued for 150 ms is complete (Siglus lays out a whole print at once)
static void IdleSafe(){__try{if(!RunG.empty()&&GetTickCount()-LastTick>150)Flush();SelIdle();}__except(ObservationException(GetExceptionCode())){ResetPending();}}
static void FlushIdle(){EnterCriticalSection(&Lock);try{if(Observing)IdleSafe();}catch(...){ResetPending();}LeaveCriticalSection(&Lock);}
static void Turn() {
  static DWORD last = 0; const DWORD now = GetTickCount(); if (!Observing || now - last < 10) return; last = now;
  DWORD pid = 0; GetWindowThreadProcessId(GetForegroundWindow(), &pid);
  EnterCriticalSection(&Lock); try { if (Observing) PageTurn(now, pid == GetCurrentProcessId()); } catch (...) { ResetPending(); } LeaveCriticalSection(&Lock);
}
static bool Install() {
  if(Installed)return true;if(Blocked)return false;
  if(HideTls==TLS_OUT_OF_INDEXES)HideTls=TlsAlloc();
  if(MH_CreateHook((void *)(uintptr_t)Sig.push,(void *)PushGate,&OrigPush)!=MH_OK||
     MH_CreateHook((void *)(uintptr_t)Sig.clear,(void *)ClearGate,&OrigClear)!=MH_OK||
     MH_EnableHook((void *)(uintptr_t)Sig.push)!=MH_OK||MH_EnableHook((void *)(uintptr_t)Sig.clear)!=MH_OK){
    // Any enabled gate remains pass-through; keep its trampoline and block uncertain retries.
    Blocked=true;Msg::Log("ToMe_DRAWRUN engine=siglus off: hook failed at push %x clear %x",Sig.push,Sig.clear);return false;
  }
  bool frame=Sig.frame&&MH_CreateHook((void *)(uintptr_t)Sig.frame,(void *)FrameGate,&OrigFrame)==MH_OK&&MH_EnableHook((void *)(uintptr_t)Sig.frame)==MH_OK;
  InterlockedExchange(&FrameHooked,frame?1:0);
  bool nameFrame=Sig.nameFrame&&MH_CreateHook((void *)(uintptr_t)Sig.nameFrame,(void *)NameFrameGate,&OrigNameFrame)==MH_OK&&MH_EnableHook((void *)(uintptr_t)Sig.nameFrame)==MH_OK;
  bool selFrame=Sig.selFrame&&MH_CreateHook((void *)(uintptr_t)Sig.selFrame,(void *)SelFrameGate,&OrigSelFrame)==MH_OK&&MH_EnableHook((void *)(uintptr_t)Sig.selFrame)==MH_OK;
  if(frame)BodyAway::InstallPump(Turn);
  InterlockedExchange(&Installed,1);
  Msg::Log("ToMe_DRAWRUN engine=siglus on: push %x add_msg %x clear %x frame %x colors %x vec=%x sites=%d adds=%d name %x sel %x",Sig.push,Sig.addMsg,Sig.clear,frame?Sig.frame:0,Sig.colors,Sig.vec,Sig.nSites,Sig.nAdds,nameFrame?Sig.nameFrame:0,selFrame?Sig.selFrame:0);
  return true;
}
static bool RolesFromControl(const unsigned char *bytes,size_t length){
 char line[256];size_t used=0,pos=0;bool wide=false,complete=false;
 if(length>=2&&bytes[0]==0xff&&bytes[1]==0xfe){wide=true;pos=2;}
 else if(length>=2&&bytes[0]=='#'&&!bytes[1])wide=true;
 else if(length>=3&&bytes[0]==0xef&&bytes[1]==0xbb&&bytes[2]==0xbf)pos=3;
 while(pos<length&&used<sizeof(line)-1){
  if(wide&&(pos+1>=length||bytes[pos+1]))return false;
  unsigned char c=bytes[pos];pos+=wide?2:1;
  if(c=='\r'){
   if(pos>=length||bytes[pos]!='\n'||(wide&&(pos+1>=length||bytes[pos+1])))return false;
   complete=true;break;
  }
  if(c=='\n'){complete=true;break;}
  if(c!='\t'&&(c<32||c>126))return false;
  line[used++]=(char)c;
 }
 if(!complete||used<5||std::memcmp(line,"#cfg",4)||(line[4]!=' '&&line[4]!='\t'))return false;
 bool found=false,enabled=false;
 for(size_t i=4;i<used;){
  while(i<used&&(line[i]==' '||line[i]=='\t'))i++;
  size_t start=i;while(i<used&&line[i]!=' '&&line[i]!='\t')i++;
  size_t size=i-start;
  if(size==5&&!std::memcmp(line+start,"roles",5))return false;
  if(size>=6&&!std::memcmp(line+start,"roles=",6)){
   if(found)return false;found=true;enabled=size==7&&line[start+6]=='1';
  }
 }
 return found&&enabled;
}
// srcHide=<0..15> of the same first line; anything else (twice, not a number, out of range) = 0
static LONG HideFromControl(const unsigned char *bytes,size_t length){
 char line[256];size_t used=0,pos=0;bool wide=false,complete=false;
 if(length>=2&&bytes[0]==0xff&&bytes[1]==0xfe){wide=true;pos=2;}
 else if(length>=2&&bytes[0]=='#'&&!bytes[1])wide=true;
 else if(length>=3&&bytes[0]==0xef&&bytes[1]==0xbb&&bytes[2]==0xbf)pos=3;
 while(pos<length&&used<sizeof(line)-1){
  if(wide&&(pos+1>=length||bytes[pos+1]))return 0;
  unsigned char c=bytes[pos];pos+=wide?2:1;
  if(c=='\r'){
   if(pos>=length||bytes[pos]!='\n'||(wide&&(pos+1>=length||bytes[pos+1])))return 0;
   complete=true;break;
  }
  if(c=='\n'){complete=true;break;}
  if(c!='\t'&&(c<32||c>126))return 0;
  line[used++]=(char)c;
 }
 if(!complete||used<5||std::memcmp(line,"#cfg",4)||(line[4]!=' '&&line[4]!='\t'))return 0;
 bool found=false;LONG mask=0;
 for(size_t i=4;i<used;){
  while(i<used&&(line[i]==' '||line[i]=='\t'))i++;
  size_t start=i;while(i<used&&line[i]!=' '&&line[i]!='\t')i++;
  size_t size=i-start;
  if(size>=7&&!std::memcmp(line+start,"srcHide",7)){
   if(found||size<9||size>10||line[start+7]!='=')return 0;found=true;
   for(size_t k=start+8;k<start+size;k++){if(line[k]<'0'||line[k]>'9')return 0;mask=mask*10+(line[k]-'0');}
   if(mask>HIDE_ALL)return 0;
  }
 }
 return found?mask:0;
}
// body=1 of the same first line (draw.engineBody): the hidden dialogue is reported too
static bool BodyFromControl(const unsigned char *bytes,size_t length){
 std::string line;size_t pos=0;bool wide=false;
 if(length>=2&&bytes[0]==0xff&&bytes[1]==0xfe){wide=true;pos=2;}
 else if(length>=2&&bytes[0]=='#'&&!bytes[1])wide=true;
 for(;pos<length&&line.size()<255;pos+=wide?2:1){if(bytes[pos]=='\r'||bytes[pos]=='\n')return (line+' ').find(" body=1 ")!=std::string::npos;line+=(char)bytes[pos];}
 return false;
}
static LONG ControlHide=0;
static bool BodyFound(){return Sig.ok&&Stride&&LineHooked&&!Blocked&&(Installed?FrameHooked!=0:Sig.frame!=0);}
static bool LoadControl(){
 ControlHide=0;InterlockedExchange(&EngineBody::Waits,0);wchar_t tmp[MAX_PATH],file[MAX_PATH+64];DWORD n=GetTempPathW(MAX_PATH,tmp);if(!n||n>=MAX_PATH)return false;
 swprintf_s(file,L"%sMeguLit\\draw\\%lu.txt",tmp,GetCurrentProcessId());HANDLE h=CreateFileW(file,GENERIC_READ,FILE_SHARE_READ|FILE_SHARE_WRITE|FILE_SHARE_DELETE,nullptr,OPEN_EXISTING,0,nullptr);if(h==INVALID_HANDLE_VALUE)return false;
 unsigned char bytes[512];DWORD got=0;BOOL ok=ReadFile(h,bytes,sizeof bytes,&got,nullptr);CloseHandle(h);
 ControlHide=ok?HideFromControl(bytes,got):0;if(ok)EngineBody::AskedMask(bytes,got);if(!ok||!host_connected)InterlockedExchange(&EngineBody::Waits,0);
 bool body=(ControlHide&HIDE_LINE)&&BodyFromControl(bytes,got);
 if(body&&!host_connected){ControlHide=0;body=false;} // nobody listens: the game draws everything itself
 if(body&&!BodyFound()){ControlHide&=~HIDE_LINE;body=false;}
 InterlockedExchange(&Body,body?1:0);
 // a name, a choice or a backlog row left undrawn here must be drawn by MeguLit: hiding one of those roles asks for the
 // records too (the dialogue alone does so with body=1: its text comes from the scenario hook, its places from here)
 return ok&&(RolesFromControl(bytes,got)||(ControlHide&(HIDE_NAME|HIDE_CHOICE|HIDE_SYSTEM))!=0||body);
}
static bool RolesAsked(){
 EnterCriticalSection(&Lock);bool allowed=false;
 try{allowed=LoadControl();if(!allowed)RevokeLocked();else{if(!Permitted){Epoch++;ResetPending();}Permitted=true;}}catch(...){RevokeLocked();}
 LeaveCriticalSection(&Lock);return allowed;
}
static void RefreshControl(){
 EngineBody::Ready("siglus",BodyFound());
 try{
  bool roles=RolesAsked();LONG hide=ControlHide;
  if((roles||hide)&&Install()){
   if(roles){EnterCriticalSection(&Lock);if(Permitted)InterlockedExchange(&Observing,1);LeaveCriticalSection(&Lock);}
   InterlockedExchange(&HideMask,hide);
  }else InterlockedExchange(&HideMask,0);
 }
 catch(...){InterlockedExchange(&HideMask,0);EnterCriticalSection(&Lock);RevokeLocked();LeaveCriticalSection(&Lock);}
}
static DWORD WINAPI Watch(void *stop){
 ControlWait::Poll file;
 for(;;){
  if(file.due(Installed?250:2000))RefreshControl();
  if(Observing)FlushIdle();
  if(ControlWait::Pause(Observing?50:Installed?250:2000,(HANDLE)stop))return 0;
 }
}
// For the scenario hook on add_msg (Siglus.cpp), while the source hide is on (draw.sourceHide in the control file now, not
// merely hooks left in from before or put in for roles=1 records): what this call of add_msg is, from its own return
// address. 0 = the dialogue (mwnd.print) or unknown, 2 = a name written inside the message, 3 = a backlog page (old lines
// laid out again, never new text). With the hide off the text streams are upstream's, call for call.
static int StreamRole(DWORD ret) {
  if (!Installed || !HideMask) return 0;
  int add = SiglusDrawSig::AddRole(Sig, ret);
  return add == SiglusDrawSig::A_NAMEMSG ? 2 : add == SiglusDrawSig::A_BACKLOG ? 3 : 0;
}
// The scenario hook's write-back and the source hide (Siglus.cpp). While the line bit of the hide is on, a write-back that is
// only blanks is not written: the glyphs are left out here, and the engine's own string (its layout, its backlog) stays
// the original's. A write-back with something to see (MeguLit's own text for the game to draw) is written as before and
// its text area is then not hidden: ReplyArea names that area for the pushes of this very add_msg call.
static bool BlankReply(const wchar_t *text, size_t length) {
  for (size_t i = 0; i < length; i++) { wchar_t c = text[i]; if (c != 0x3000 && c != L' ' && c != L'\t' && c != L'\r' && c != L'\n') return false; }
  return true;
}
// at add_msg's entry, before any reply: no reply for this call yet
static void LineEntry() { ReplyArea = 0; InterlockedIncrement(&Message); }
// true = leave the engine's string alone (the hide does the work); false = write the reply, its area shows MeguLit's text
static bool KeepLine(uintptr_t msg, const wchar_t *text, size_t length) {
  if (!Installed) return false;
  if (!(HideMask & HIDE_LINE)) return EngineBody::Waits && BlankReply(text, length);
  if (BlankReply(text, length)) return true;
  ReplyArea = msg + (uintptr_t)Sig.vec; return false;
}
// Siglus::attach_function calls Prepare before it inserts any LunaHook hook and Arm after: LunaHook's own inline hooks sit
// inside add_msg (the scenario hooks patch the bracket check this signature starts from), so the image must be read
// while it is still the game's own bytes (2026-12-08, CLANNAD live: "off: no bracket check" on every attach before).
// Neither ever fails the engine.
static volatile LONG Prepared = 0;
static void Prepare(uintptr_t imageBase) {
  if (InterlockedExchange(&Prepared, 1)) return;
  __try { if (!FindInImage(imageBase)) InterlockedExchange(&Prepared, 2); } __except (EXCEPTION_EXECUTE_HANDLER) { InterlockedExchange(&Prepared, 2); }
}
// lines: the scenario hook sits on add_msg itself, so every message is counted (LineEntry)
static void Arm(uintptr_t imageBase, bool lines = false) {
  Prepare(imageBase);
  InterlockedExchange(&LineHooked, lines ? 1 : 0); EngineBody::Renew();
  if (Prepared != 1 || InterlockedExchange(&Armed, 1)) return;
  InitializeCriticalSection(&Lock);
  HANDLE t = CreateThread(nullptr, 0, Watch, nullptr, 0, nullptr); if (t) CloseHandle(t);
}
}

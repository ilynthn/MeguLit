// SPDX-License-Identifier: GPL-3.0-or-later
// Artemis script tags that show, hide or remove a layer, reported as layer facts (ToMe_ARTEMIS_LAYER).
//
// 2026-12-06 (ピオフィオーレの晩鐘 -Ricordo-, IET): the EmbedArtemis hook reports the printed text and nothing else, so the
// reader kept the last line on the title screen after a soft reset, under the full-screen menu and over the logos. The
// game's own scripts say when the text window is away: the menu sends [lyprop id=<window> visible=0/1], closing the window
// sends [lydel id=<window>], and a reset restarts the boot script with every layer gone. Which layer is the text window is
// the game's own number (profile source.artemisDialogLayer); this file only reports what the tags said.
//
// The engine keeps a tag as an object whose attributes are a std::map<std::string, std::string> at +0x1c (MSVC, 32-bit), at +0x28
// in the 64-bit builds (read from a 2024 build), the same members at the width of a pointer:
//   map   {head*, size}                         head {left, parent = root, right, color, isnil}
//   node  {left, parent, right, color, isnil, key std::string (+0x10), value std::string (+0x28)}
//   std::string {union {char buf[16]; char *ptr}, size (+0x10), capacity (+0x14)}
// The memory is read as plain bytes and every read is guarded: a layout this file does not know yields no event.
#pragma once
#include <windows.h>
#include <cstring>
#include <cstdio>
#include <cstdlib>
namespace ArtemisTags {
static constexpr size_t Word=sizeof(uintptr_t),MapAt=Word==8?0x28:0x1c,KeyAt=4*Word,StringSize=16+2*Word;
static bool Peek(uintptr_t p,void* out,size_t n){__try{memcpy(out,(const void*)p,n);return true;}__except(EXCEPTION_EXECUTE_HANDLER){return false;}}
// A std::string's first cap-1 bytes and its whole length.
static bool Str(uintptr_t s,char* out,unsigned cap,unsigned& size){
 uintptr_t heap,v[2];if(!Peek(s,&heap,sizeof(heap))||!Peek(s+16,v,sizeof(v))||v[0]>v[1]||v[1]>0x100000)return false;
 size=(unsigned)v[0];unsigned n=size<cap-1?size:cap-1;
 if(!Peek(v[1]>=16?heap:s,out,n))return false;
 out[n]=0;return true;
}
// The value of one attribute of a tag; false when the tag has no such attribute.
static bool Attr(uintptr_t tag,const char* key,char* out,unsigned cap){
 uintptr_t map[2],head[3];if(!tag||!Peek(tag+MapAt,map,sizeof(map))||!map[0]||!map[1]||map[1]>512||!Peek(map[0],head,sizeof(head)))return false;
 unsigned want=(unsigned)strlen(key);uintptr_t node=head[1];
 for(int depth=0;depth<40&&node&&node!=map[0];depth++){
  struct{uintptr_t left,parent,right;unsigned char color,nil;} n;char name[40];unsigned size;
  if(!Peek(node,&n,3*Word+2)||n.nil||!Str(node+KeyAt,name,sizeof(name),size))return false;
  unsigned common=want<size?want:size;if(common>sizeof(name)-1)common=sizeof(name)-1;
  int order=memcmp(key,name,common);if(!order)order=want<size?-1:want>size?1:0;
  if(!order){unsigned length;return Str(node+KeyAt+StringSize,out,cap,length)&&length<cap;}
  node=order<0?n.left:n.right;
 }
 return false;
}
// A layer id the wire can carry: 1 to 23 of 0-9 A-Z a-z . _ -
static bool Id(const char* id){
 size_t n=strlen(id);if(!n||n>23)return false;
 for(size_t i=0;i<n;i++){char c=id[i];if(!(c>='0'&&c<='9'||c>='a'&&c<='z'||c>='A'&&c<='Z'||c=='.'||c=='_'||c=='-'))return false;}
 return true;
}
static bool Top(const char* id){return Id(id)&&!strchr(id,'.');}
// What is worth a line: a top-level layer shown or hidden (only when that changes), a top-level layer removed, the layer
// the text goes to (only when it changes), and the boot script starting over. Children of a layer move and blink with
// every button and effect; a text window is a top-level layer.
struct Filter {
 struct Layer{char id[24];bool visible;} layers[24];unsigned count=0,next=0;char message[24]="";
 Layer* Find(const char* id){for(unsigned i=0;i<count;i++)if(!strcmp(layers[i].id,id))return &layers[i];return nullptr;}
 bool Visible(const char* id,bool visible,char* line,size_t cap){
  if(!Top(id))return false;
  Layer* layer=Find(id);if(layer&&layer->visible==visible)return false;
  if(!layer){layer=&layers[count<24?count++:next++%24];strcpy_s(layer->id,id);}
  layer->visible=visible;
  _snprintf_s(line,cap,_TRUNCATE,"ToMe_ARTEMIS_LAYER ev=visible id=%s value=%d",id,visible?1:0);return true;
 }
 bool Deleted(const char* id,char* line,size_t cap){
  if(!Top(id))return false;
  if(Layer* layer=Find(id)){*layer=layers[--count];}
  if(!strncmp(message,id,strlen(id))&&(message[strlen(id)]=='.'||!message[strlen(id)]))message[0]=0;
  _snprintf_s(line,cap,_TRUNCATE,"ToMe_ARTEMIS_LAYER ev=del id=%s",id);return true;
 }
 bool Message(const char* id,char* line,size_t cap){
  if(!Id(id)||!strcmp(message,id))return false;
  strcpy_s(message,id);
  _snprintf_s(line,cap,_TRUNCATE,"ToMe_ARTEMIS_LAYER ev=msg id=%s",id);return true;
 }
 void Boot(char* line,size_t cap){count=next=0;message[0]=0;_snprintf_s(line,cap,_TRUNCATE,"ToMe_ARTEMIS_LAYER ev=boot");}
};
// Where the engine itself keeps the id of the layer the next text goes to: a std::string of the object its tag handlers run on. A
// game that never names its dialogue layer uses the one the engine made at the start, under an id only that string holds. No offset
// is known in advance: after a [chgmsg id=X] the strings of the object that read X are kept, and each later one must read its X too.
struct Current {
 static constexpr unsigned Words=0x8000/(unsigned)Word;
 unsigned at[16];unsigned count=0;bool found=false,none=false;uintptr_t object=0;char want[24]="",last[24]="",left[24]="";
 static bool Is(uintptr_t s,const char* id){char text[24];unsigned size;return Str(s,text,sizeof(text),size)&&size==strlen(id)&&!strcmp(text,id);}
 // before the handler of [chgmsg id=] runs
 void Change(uintptr_t self,const char* id){Settle();object=self;strcpy_s(want,id);strcpy_s(last,id);left[0]=0;}
 // before the handler of [/chgmsg] runs: a string that goes on reading the id just left is a copy of something else
 void Return(){Settle();strcpy_s(left,last);last[0]=0;}
 // the next time the engine calls a tag or the layout on this thread: the handler is done
 void Settle(){
  if(!want[0])return;
  char id[24];strcpy_s(id,want);want[0]=0;
  if(none||strlen(id)<2)return; // one character is everywhere
  if(found){unsigned kept=0;for(unsigned i=0;i<count;i++)if(Is(object+at[i],id))at[kept++]=at[i];count=kept;if(!count)none=true;return;}
  size_t n=strlen(id);uintptr_t block[64];
  for(unsigned w=0;w<Words;w+=60){ // blocks overlap by the four words a string takes at most
   if(!Peek(object+w*Word,block,sizeof(block)))break;
   for(unsigned i=0;i<60;i++){
    const uintptr_t* tail=block+i+16/Word;if(tail+1>=block+64)break;
    if(tail[0]==n&&tail[1]>=n&&tail[1]<0x1000&&count<16&&Is(object+(w+i)*Word,id))at[count++]=(w+i)*(unsigned)Word;
   }
  }
  if(count)found=true;
 }
 // the id now, when every string that is left agrees on one the wire can carry
 bool Read(char* id,size_t cap){
  Settle();
  if(left[0]){unsigned kept=0;for(unsigned i=0;i<count;i++)if(!Is(object+at[i],left))at[kept++]=at[i];if(kept)count=kept;left[0]=0;}
  if(!count||none)return false;
  char text[24];unsigned size;if(!Str(object+at[0],text,sizeof(text),size)||size>23||!Id(text))return false;
  for(unsigned i=1;i<count;i++)if(!Is(object+at[i],text))return false;
  strcpy_s(id,cap,text);return true;
 }
};
// One tag as its handler receives it.
static bool Layer(Filter& filter,const char* tag,uintptr_t object,char* line,size_t cap){
 char id[24],value[8];
 if(!strcmp(tag,"lyprop"))return Attr(object,"id",id,sizeof(id))&&Attr(object,"visible",value,sizeof(value))&&(!strcmp(value,"0")||!strcmp(value,"1"))&&filter.Visible(id,value[0]=='1',line,cap);
 if(!strcmp(tag,"lydel"))return Attr(object,"id",id,sizeof(id))&&filter.Deleted(id,line,cap);
 if(!strcmp(tag,"chgmsg"))return Attr(object,"id",id,sizeof(id))&&filter.Message(id,line,cap);
 return false;
}
// 2026-12-08 the text layers beside the dialogue line (docs/engine-artemis-embed.md): the speaker's name plate and the
// choice buttons are message layers of their own, placed by the same tags:
//   [lyprop id=<layer> left= top= visible=]  moves or shows a layer inside its parent (an id "a.b.c" is a child of "a.b")
//   [lytween id=<layer> param=left|top to=]  slides a layer: it ends where the tween ends
//   [chgmsg id=<layer> stack=]               the layer the next text is laid out in; [/chgmsg] returns to the one before
//                                            unless stack=0
//   [font left= top= size=]                  where the text starts inside that layer and how tall a character is
//   [lydel id=<layer>]                       the layer and its children are gone
// A layout call of the text hook is therefore a text of a known layer, at a known place of the game's canvas, in a known
// size. Which layer is the name and which are choices is this game's data (profile draw.layerRoles -> control file lines
// "#layer <ids>=<role>", Roles below); every other layer is left exactly as it was. For a layer with a role the hook hands
// the engine blanks while the dialogue line is hidden (Artemis.cpp) and says what the layer holds:
//   ToMe_ENGINE_TEXT engine=artemis ev=text role=name|choice|probe id=<layer> x= y= size= hidden=0|1 text=<UTF-8>
//   ToMe_ENGINE_TEXT engine=artemis ev=show id=<layer> value=0|1      a layer on its path was switched off or on
//   ToMe_ENGINE_TEXT engine=artemis ev=gone id=<layer>                the layer was removed, or another text is about to be laid out in it
// Scale, rotation and anchors are not followed: a layer on the path that carries xscale / yscale / zoom other than 100 or
// rotate other than 0 has no known place, and a text without a known place is never blanked (the game draws it as before).
// The role "probe" only says what a layer holds and never blanks it: that is how a game's name and choice layers are found
// when it is adapted ("#layer **=probe" says every layer whose place is known).
struct Roles {
 struct Rule{char ids[24];char role;} rules[16];unsigned count=0;
 // the control file's '#names' line: the user's 名字牌也换成 MeguLit 的字 (core/name-plate.cjs). Without it no layer is a name layer,
 // whatever the role lines say (an "auto" list carries the name layer, and the kernel cannot take it out of what the scripts say)
 bool names=false;
 // one plain line of the control file: '#names' or a role line
 bool Line(const char* line){if(!strcmp(line,"#names")){names=true;return true;}return Add(line);}
 // '*' stands for one segment of an id (no dot), "**" alone for every id; every other character is itself
 static bool Match(const char* ids,const char* id){
  if(!strcmp(ids,"**"))return true;
  for(;*ids;ids++){
   if(*ids=='*'){while(*id&&*id!='.')id++;continue;}
   if(*ids!=*id)return false;
   id++;
  }
  return !*id;
 }
 // "#layer <ids>=<name|choice|probe>": ids of 1 to 23 of 0-9 A-Z a-z . _ - *; the first line that fits an id is its role
 bool Add(const char* line){
  if(strncmp(line,"#layer ",7)||count>=16)return false;
  const char* ids=line+7;const char* eq=strchr(ids,'=');size_t n=eq?(size_t)(eq-ids):0;
  if(!n||n>23)return false;
  for(size_t i=0;i<n;i++){char c=ids[i];if(!(c>='0'&&c<='9'||c>='a'&&c<='z'||c>='A'&&c<='Z'||c=='.'||c=='_'||c=='-'||c=='*'))return false;}
  char role=!strcmp(eq+1,"name")?'n':!strcmp(eq+1,"choice")?'o':!strcmp(eq+1,"log")?'b':!strcmp(eq+1,"probe")?'p':0;if(!role)return false;
  memcpy(rules[count].ids,ids,n);rules[count].ids[n]=0;rules[count++].role=role;return true;
 }
 char Of(const char* id)const{for(unsigned i=0;i<count;i++)if(Match(rules[i].ids,id))return rules[i].role=='n'&&!names?0:rules[i].role;return 0;}
};
static bool Lead(unsigned char c){return c>=0x81&&c<=0x9f||c>=0xe0&&c<=0xfc;} // the first byte of a two-byte Shift-JIS character
// What the wire carries of a piece: UTF-8. A piece that is no UTF-8 is Shift-JIS; false when it is neither or does not fit.
static bool Wire(const char* piece,char* out,int cap,bool& ansi){
 wchar_t wide[256];ansi=false;
 int n=MultiByteToWideChar(CP_UTF8,MB_ERR_INVALID_CHARS,piece,-1,wide,256);
 if(!n){if(GetLastError()!=ERROR_NO_UNICODE_TRANSLATION)return false;ansi=true;n=MultiByteToWideChar(932,MB_ERR_INVALID_CHARS,piece,-1,wide,256);}
 return n&&WideCharToMultiByte(CP_UTF8,0,wide,-1,out,cap,nullptr,nullptr);
}
struct Places {
 typedef void(*Say)(const char* line);
 struct Layer{char id[24];int left,top;bool placed,off;unsigned char warp;int fontLeft,fontTop,fontSize;unsigned stamp;int colours[9];unsigned char fonts;}; // colours: of each [font] not ended yet, 1 more than rrggbb, 0 = no tag named one. // warp: bit per xscale, yscale, zoom, rotate that is not at rest
 struct Text{char id[24];char role;char text[200];unsigned size;int x,y,height;bool hidden,shown,fresh,said;}; // said: its place was known and the text went out
 Layer layers[192];unsigned count=0,clock=0;
 char stack[16][24];unsigned depth=0;char message[24]="";
 bool said=false; // the layer is the engine's own word (Current), not a tag's: true until the next [chgmsg] or [/chgmsg]
 Text texts[16];unsigned textCount=0;
 static bool Number(const char* text,int& out){
  if(!text||!*text)return false;
  char* end=nullptr;double value=strtod(text,&end);
  if(end==text||*end||!(value>-100000&&value<100000))return false;
  out=(int)(value<0?value-0.5:value+0.5);return true;
 }
 // 0xrrggbb, #rrggbb, rrggbb, or the same number in decimal digits; a leading byte of alpha is left out
 static bool Colour(const char* text,int& out){
  const bool marked=text[0]=='#'||text[0]=='0'&&(text[1]|32)=='x';const char* digits=text+(text[0]=='#'?1:marked?2:0);const size_t n=strlen(digits);
  const bool hex=marked||n==6;if(!n||n>(hex?8u:10u)||digits[strspn(digits,hex?"0123456789abcdefABCDEF":"0123456789")])return false;
  out=(int)(strtoul(digits,nullptr,hex?16:10)&0xffffff);return true;
 }
 Layer* Find(const char* id){for(unsigned i=0;i<count;i++)if(!strcmp(layers[i].id,id))return &layers[i];return nullptr;}
 Layer* Take(const char* id){
  Layer* layer=Find(id);
  if(!layer){
   if(count<192)layer=&layers[count++];
   else{layer=&layers[0];for(unsigned i=1;i<count;i++)if(layers[i].stamp<layer->stamp)layer=&layers[i];}
   memset(layer,0,sizeof(*layer));strcpy_s(layer->id,id);
  }
  layer->stamp=++clock;return layer;
 }
 static constexpr const char* Warps[4]={"xscale","yscale","zoom","rotate"};
 static bool Under(const char* id,const char* root){size_t n=strlen(root);return n&&!strncmp(id,root,n)&&(id[n]=='.'||!id[n]);}
 Text* TextOf(const char* id){for(unsigned i=0;i<textCount;i++)if(!strcmp(texts[i].id,id))return &texts[i];return nullptr;}
 bool logOpen=false;
 void SyncLog(Say say){
  bool open=false;
  for(unsigned i=0;i<textCount;i++)if(texts[i].role=='b'&&texts[i].said&&texts[i].shown&&texts[i].hidden){open=true;break;}
  if(open!=logOpen){logOpen=open;say(open?"ToMe_ENGINE_LOG engine=artemis ev=open":"ToMe_ENGINE_LOG engine=artemis ev=close");}
 }
 void Gone(Text* text,Say say){
  char line[96];_snprintf_s(line,sizeof(line),_TRUNCATE,"ToMe_ENGINE_TEXT engine=artemis ev=gone id=%s",text->id);bool said=text->said;
  *text=texts[--textCount];if(said)say(line);SyncLog(say);
 }
 // The canvas place of a layer's text, its character height and whether every layer on its path is switched on.
 // 0 = known; 1 = not placed yet (the scripts print a name before they place its window); 2 = cannot be known (no
 // character height, a scaled or rotated layer on the path).
 int Origin(const char* id,int& x,int& y,int& height,bool& shown){
  Layer* own=Find(id);if(!own||own->fontSize<=0)return 2;
  x=own->fontLeft;y=own->fontTop;height=own->fontSize;shown=true;
  char path[24];strcpy_s(path,id);bool placed=false;
  for(;;){
   if(Layer* layer=Find(path)){if(layer->warp)return 2;if(layer->off)shown=false;if(layer->placed){x+=layer->left;y+=layer->top;placed=true;}}
   char* dot=strrchr(path,'.');if(!dot)break;*dot=0;
  }
  return placed?0:1;
 }
 void SayText(const Text& text,Say say){
  char line[320];_snprintf_s(line,sizeof(line),_TRUNCATE,"ToMe_ENGINE_TEXT engine=artemis ev=text role=%s id=%s x=%d y=%d size=%d hidden=%d text=%s",text.role=='n'?"name":text.role=='o'?"choice":text.role=='b'?"log":"probe",text.id,text.x,text.y,text.height,text.hidden?1:0,text.text);
  say(line);
 }
 // A layer moved or was switched: every text under it is said again where that changed what was said.
 void Moved(const char* id,Say say){
  for(unsigned i=0;i<textCount;){
   Text& text=texts[i];if(!Under(text.id,id)){i++;continue;}
   int x,y,height;bool shown;int known=Origin(text.id,x,y,height,shown);
   if(known==2){Gone(&text,say);continue;}
   if(known==1){i++;continue;}
   if(!text.said||x!=text.x||y!=text.y||height!=text.height){text.x=x;text.y=y;text.height=height;text.said=true;SayText(text,say);}
   if(shown!=text.shown){text.shown=shown;char line[96];_snprintf_s(line,sizeof(line),_TRUNCATE,"ToMe_ENGINE_TEXT engine=artemis ev=show id=%s value=%d",text.id,shown?1:0);say(line);}
   i++;
  }
  SyncLog(say);
 }
 // [lyprop]
 void Move(uintptr_t tag,Say say){
  char id[24],value[24];if(!Attr(tag,"id",id,sizeof(id))||!Id(id))return;
  int left=0,top=0;bool hasLeft=Attr(tag,"left",value,sizeof(value))&&Number(value,left),hasTop=Attr(tag,"top",value,sizeof(value))&&Number(value,top);
  int off=-1,v;unsigned set=0,clear=0;
  for(unsigned i=0;i<4;i++)if(Attr(tag,Warps[i],value,sizeof(value))){if(Number(value,v)&&v==(i<3?100:0))clear|=1u<<i;else set|=1u<<i;}
  if(Attr(tag,"visible",value,sizeof(value))&&(!strcmp(value,"0")||!strcmp(value,"1")))off=value[0]=='0';
  if(!hasLeft&&!hasTop&&!set&&!clear&&off<0)return;
  Layer* layer=Take(id);
  if(hasLeft){layer->left=left;layer->placed=true;}
  if(hasTop){layer->top=top;layer->placed=true;}
  layer->warp=(unsigned char)((layer->warp&~clear)|set);
  if(off>=0)layer->off=off==1;
  Moved(id,say);
 }
 // [lytween]: the layer ends where the tween ends; the way there is not followed
 void Tween(uintptr_t tag,Say say){
  char id[24],param[12],value[24];int v;
  if(!Attr(tag,"id",id,sizeof(id))||!Id(id)||!Attr(tag,"param",param,sizeof(param))||!Attr(tag,"to",value,sizeof(value))||!Number(value,v))return;
  bool left=!strcmp(param,"left"),top=!strcmp(param,"top");int warp=-1;
  for(unsigned i=0;i<4;i++)if(!strcmp(param,Warps[i]))warp=(int)i;
  if(!left&&!top&&warp<0)return;
  Layer* layer=Take(id);
  if(left){layer->left=v;layer->placed=true;}
  if(top){layer->top=v;layer->placed=true;}
  if(warp>=0)layer->warp=(unsigned char)(v==(warp<3?100:0)?layer->warp&~(1u<<warp):layer->warp|1u<<warp);
  Moved(id,say);
 }
 // [lydel]
 void Delete(uintptr_t tag,Say say){
  char id[24];if(!Attr(tag,"id",id,sizeof(id))||!Id(id))return;
  for(unsigned i=0;i<count;)if(Under(layers[i].id,id))layers[i]=layers[--count];else i++;
  for(unsigned i=0;i<textCount;)if(Under(texts[i].id,id))Gone(&texts[i],say);else i++;
  if(Under(message,id))message[0]=0;
  for(unsigned i=0;i<depth;i++)if(Under(stack[i],id))stack[i][0]=0;
 }
 // No tag named the layer: ask the engine. A save loaded leaves the engine at whatever layer it laid out last, and that word is not to be
 // put on the stack: the next [/chgmsg] would bring it back for the dialogue (2026-12-25)
 void Ask(Current& current){if(!message[0])said=current.Read(message,sizeof(message));}
 void Unsay(){if(said)message[0]=0;said=false;}
 // [chgmsg]: stack=0 replaces the current layer, anything else is undone by [/chgmsg]. The text laid out next starts the layer over.
 void Change(uintptr_t tag){
  Unsay();char id[24],value[8];if(!Attr(tag,"id",id,sizeof(id))||!Id(id))id[0]=0;
  bool push=!(Attr(tag,"stack",value,sizeof(value))&&!strcmp(value,"0"));
  if(push){if(depth==16){memmove(stack[0],stack[1],sizeof(stack[0])*15);depth=15;}strcpy_s(stack[depth++],message);}
  strcpy_s(message,id);
  if(Text* text=id[0]?TextOf(id):nullptr)text->fresh=true;
 }
 // [rp] clears the page of the current layer: a probed text starts over (a name or an option is started over by its [chgmsg])
 void Page(){if(Text* text=message[0]?TextOf(message):nullptr)if(text->role=='p')text->fresh=true;}
 void Return(){Unsay();if(depth)strcpy_s(message,stack[--depth]);}
 void Font(uintptr_t tag){
  if(!message[0])return;
  char value[24];int v;Layer* layer=Take(message);
  if(Attr(tag,"left",value,sizeof(value))&&Number(value,v))layer->fontLeft=v;
  if(Attr(tag,"top",value,sizeof(value))&&Number(value,v))layer->fontTop=v;
  if(Attr(tag,"size",value,sizeof(value))&&Number(value,v)&&v>0&&v<1000)layer->fontSize=v;
  if(layer->fonts==8){memmove(layer->colours,layer->colours+1,sizeof(int)*8);layer->fonts=7;}
  int is=layer->colours[layer->fonts];if(Attr(tag,"color",value,sizeof(value))&&Colour(value,v))is=v+1;
  layer->colours[++layer->fonts]=is;
 }
 void EndFont(){if(Layer* layer=message[0]?Find(message):nullptr)if(layer->fonts)layer->fonts--;}
 // the colour the scripts asked for the text laid out next on this layer; -1 = they named none
 int ColourOf(const char* id){Layer* layer=Find(id);return layer?layer->colours[layer->fonts]-1:-1;}
 void FontInit(){if(Layer* layer=message[0]?Find(message):nullptr){layer->fontLeft=layer->fontTop=layer->fontSize=0;layer->fonts=0;layer->colours[0]=0;}}
 void Boot(Say say){while(textCount)Gone(&texts[textCount-1],say);count=clock=depth=0;message[0]=0;said=false;}
 // The role of the layer the next text is laid out in: 'n' name, 'o' choice, 'p' probed, 0 none of ours. A layer whose place
 // cannot be known has none; one that is only not placed yet has its role (its text is said when the place comes).
 char Role(const Roles& roles){
  if(!message[0]||!roles.count)return 0;
  char role=roles.Of(message);if(!role)return 0;
  int x,y,height;bool shown;return Origin(message,x,y,height,shown)!=2?role:0;
 }
 unsigned Kept()const{unsigned kept=0;for(unsigned i=0;i<textCount;i++)if(texts[i].role!='p')kept++;return kept;} // a probed text makes room for one with a role of its own
 bool CanAppend(const char* piece){
  int x,y,height;bool shown;
  if(Origin(message,x,y,height,shown)!=0)return false;
  const Text* row=TextOf(message);
  size_t used=row&&!row->fresh?row->size:0;
  if(!piece||!*piece||used+strlen(piece)>=sizeof(Text::text))return false;
  for(const char* p=piece;*p;p++)if((unsigned char)*p<0x20)return false;
  return row||Kept()<16;
 }
 // One piece (a glyph, a ruby base or a whole line of UTF-8) laid out in the current layer, which has the role given.
 void Piece(char role,const char* piece,bool hidden,Say say){
  int x=0,y=0,height=0;bool shown=true;if(!piece||!*piece)return;
  int known=Origin(message,x,y,height,shown);if(known==2)return;
  Text* text=TextOf(message);
  if(text&&text->fresh){text->size=0;text->text[0]=0;text->fresh=false;}
  if(!text){
   if(textCount==16){
    unsigned oldest=0;while(oldest<16&&texts[oldest].role!='p')oldest++;
    if(oldest==16&&role=='p')return;
    Gone(&texts[oldest<16?oldest:0],say);
   }
   text=&texts[textCount++];memset(text,0,sizeof(*text));strcpy_s(text->id,message);text->shown=true;
  }
  size_t n=strlen(piece);if(text->size+n>=sizeof(text->text))return;
  for(size_t i=0;i<n;i++)if((unsigned char)piece[i]<0x20)return; // a control code is no name and no option
  memcpy(text->text+text->size,piece,n+1);text->size+=(unsigned)n;
  text->role=role;text->hidden=hidden;
  if(known==1){text->said=false;return;} // said by Moved once a layer on its path is placed
  text->x=x;text->y=y;text->height=height;text->said=true;
  SayText(*text,say);
  if(shown!=text->shown){text->shown=shown;char line[96];_snprintf_s(line,sizeof(line),_TRUNCATE,"ToMe_ENGINE_TEXT engine=artemis ev=show id=%s value=%d",text->id,shown?1:0);say(line);}
  SyncLog(say);
 }
 // The same for a game whose scripts are Shift-JIS (charset of its system.ini): one blank of the same width per character.
 static bool BlankAnsi(const char* piece,char* out,size_t cap){
  size_t used=0;
  for(const unsigned char* p=(const unsigned char*)piece;*p;p++){
   if(used+3>cap)return false;
   if(!Lead(*p)){out[used++]=*p<0x20?(char)*p:' ';continue;}
   if(!*++p)return false;
   out[used++]='\x81';out[used++]='\x40';
  }
  out[used]=0;return true;
 }
 // The blanks the engine lays out in place of a piece: one ideographic space per character wider than ASCII, one space per
 // ASCII character, so the layer keeps its width (a button its size, a centred name its place). False when it does not fit.
 static bool Blank(const char* piece,char* out,size_t cap){
  size_t used=0;
  for(const unsigned char* p=(const unsigned char*)piece;*p;){
   size_t n=*p<0x80?1:(*p&0xe0)==0xc0?2:(*p&0xf0)==0xe0?3:(*p&0xf8)==0xf0?4:0;
   if(!n)return false;
   for(size_t i=1;i<n;i++)if((p[i]&0xc0)!=0x80)return false;
   if(n==1){if(used+2>cap)return false;out[used++]=*p<0x20?(char)*p:' ';}
   else{if(used+4>cap)return false;memcpy(out+used,"\xe3\x80\x80",3);used+=3;}
   p+=n;
  }
  out[used]=0;return true;
 }
};
// Where the engine registers a tag: tags["lyprop"] = bind(&Class::handler, this) is compiled as
//   push offset "lyprop" / lea ecx,[name] / call std::string(const char*) / ... / mov edx, offset handler / ... / call bind
// Given the address of the push, the handler: the first mov edx, imm32 in the next bytes that points at a function
// prologue (push ebp / mov ebp, esp) inside the module.
static uintptr_t Handler(const unsigned char* push,size_t available,uintptr_t lower,uintptr_t upper){
 if(available<12||push[0]!=0x68||push[5]!=0x8D)return 0;
 size_t call=push[6]==0x8D?11:push[6]==0x4D?8:0; // lea ecx,[ebp-disp32] or [ebp-disp8], then the call
 if(!call||push[call]!=0xE8)return 0;
 for(size_t i=call+5;i+5<=available&&i<0x38;i++){ // the next tag's own mov edx is 0x60 bytes on
  if(push[i]!=0xBA)continue;
  uintptr_t target;memcpy(&target,push+i+1,sizeof(target));unsigned char head[3];
  if(target>=lower&&target+3<=upper&&Peek(target,head,3)&&head[0]==0x55&&head[1]==0x8B&&head[2]==0xEC)return target;
 }
 return 0;
}
// The 64-bit builds:
//   lea rdx,[rip+"lyprop"] / lea rcx,[rbp+name] / call std::string(const char*) / nop / lea <register>,[rip+handler] / ...
// Given the address of the first lea, the handler: the first lea <register>,[rip+disp32] after the call that points into the module at
// the start of a function (0x14 bytes on, or 0x2a where two flags are handed over before it; the next tag is 0x60 bytes on): one the unwind table names, or (a function without unwind data) on 16 bytes after int3, ret or nop.
static bool Starts(uintptr_t target){
 unsigned char before;if(target&15)return false;
 if(Peek(target-1,&before,1)&&(before==0xCC||before==0xC3||before==0x90))return true;
#ifdef _WIN64
 DWORD64 base=0;PRUNTIME_FUNCTION entry=RtlLookupFunctionEntry(target,&base,nullptr);
 return entry&&base+entry->BeginAddress==target;
#else
 return false;
#endif
}
static uintptr_t Handler64(const unsigned char* lea,size_t available,uintptr_t lower,uintptr_t upper){
 if(available<0x34||lea[0]!=0x48||lea[1]!=0x8D||lea[2]!=0x15||lea[7]!=0x48||lea[8]!=0x8D)return 0;
 size_t call=lea[9]==0x8D?14:lea[9]==0x4D?11:0;
 if(!call||lea[call]!=0xE8)return 0;
 for(size_t i=call+5;i+7<=0x34;i++){
  if((lea[i]&0xFB)!=0x48||lea[i+1]!=0x8D||(lea[i+2]&0xC7)!=0x05)continue;
  int rel;memcpy(&rel,lea+i+3,4);uintptr_t target=(uintptr_t)lea+i+7+(intptr_t)rel;
  if(target>lower&&target<upper&&Starts(target))return target;
 }
 return 0;
}
}

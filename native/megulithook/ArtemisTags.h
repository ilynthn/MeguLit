// SPDX-License-Identifier: GPL-3.0-or-later
// Artemis script tags that show, hide or remove a layer, reported as layer facts (ToMe_ARTEMIS_LAYER).
//
// 2026-12-06 (ピオフィオーレの晩鐘 -Ricordo-, IET): the EmbedArtemis hook reports the printed text and nothing else, so the
// reader kept the last line on the title screen after a soft reset, under the full-screen menu and over the logos. The
// game's own scripts say when the text window is away: the menu sends [lyprop id=<window> visible=0/1], closing the window
// sends [lydel id=<window>], and a reset restarts the boot script with every layer gone. Which layer is the text window is
// the game's own number (profile source.artemisDialogLayer); this file only reports what the tags said.
//
// The engine keeps a tag as an object whose attributes are a std::map<std::string, std::string> at +0x1c (MSVC, 32-bit):
//   map   {head*, size}                         head {left, parent = root, right, color, isnil}
//   node  {left, parent, right, color, isnil, key std::string (+0x10), value std::string (+0x28)}
//   std::string {union {char buf[16]; char *ptr}, size (+0x10), capacity (+0x14)}
// The memory is read as plain bytes and every read is guarded: a layout this file does not know yields no event.
#pragma once
#include <windows.h>
#include <cstring>
#include <cstdio>
namespace ArtemisTags {
static bool Peek(uintptr_t p,void* out,size_t n){__try{memcpy(out,(const void*)p,n);return true;}__except(EXCEPTION_EXECUTE_HANDLER){return false;}}
// A std::string's first cap-1 bytes and its whole length.
static bool Str(uintptr_t s,char* out,unsigned cap,unsigned& size){
 uintptr_t v[6];if(!Peek(s,v,sizeof(v))||v[4]>v[5]||v[5]>0x100000)return false;
 size=(unsigned)v[4];unsigned n=size<cap-1?size:cap-1;
 if(!Peek(v[5]>=16?v[0]:s,out,n))return false;
 out[n]=0;return true;
}
// The value of one attribute of a tag; false when the tag has no such attribute.
static bool Attr(uintptr_t tag,const char* key,char* out,unsigned cap){
 uintptr_t map[2],head[3];if(!tag||!Peek(tag+0x1c,map,sizeof(map))||!map[0]||!map[1]||map[1]>512||!Peek(map[0],head,sizeof(head)))return false;
 unsigned want=(unsigned)strlen(key);uintptr_t node=head[1];
 for(int depth=0;depth<40&&node&&node!=map[0];depth++){
  struct{uintptr_t left,parent,right;unsigned char color,nil;} n;char name[40];unsigned size;
  if(!Peek(node,&n,14)||n.nil||!Str(node+0x10,name,sizeof(name),size))return false;
  unsigned common=want<size?want:size;if(common>sizeof(name)-1)common=sizeof(name)-1;
  int order=memcmp(key,name,common);if(!order)order=want<size?-1:want>size?1:0;
  if(!order){unsigned length;return Str(node+0x28,out,cap,length)&&length<cap;}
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
// One tag as its handler receives it.
static bool Layer(Filter& filter,const char* tag,uintptr_t object,char* line,size_t cap){
 char id[24],value[8];
 if(!strcmp(tag,"lyprop"))return Attr(object,"id",id,sizeof(id))&&Attr(object,"visible",value,sizeof(value))&&(!strcmp(value,"0")||!strcmp(value,"1"))&&filter.Visible(id,value[0]=='1',line,cap);
 if(!strcmp(tag,"lydel"))return Attr(object,"id",id,sizeof(id))&&filter.Deleted(id,line,cap);
 if(!strcmp(tag,"chgmsg"))return Attr(object,"id",id,sizeof(id))&&filter.Message(id,line,cap);
 return false;
}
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
}

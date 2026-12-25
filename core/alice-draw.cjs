// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* AliceSoft System4 (docs/engine-alicesoft-draw.md). The message window of these games is drawn by the script, one part a
   character, after the script handed the piece of text to the log library. native/megulithook/AliceDraw.h reports both
   (ToMe_DRAWRUN engine=alicesoft); here the characters of one piece become one line of the engine-draw protocol
   (ToMe_CHARS, core/text-paths.cjs): the characters the game drew, each with the box the engine gave it.

   Which library and which function numbers a game uses is read from its own .ain (services/original-engines/
   system4-hll.cjs) and written into the control file for the observer: no table of games or builds. */
const path=require('node:path');
const {formatChars}=require('./text-paths.cjs');
const INT=10,FLOAT=11,STRING=12,REF_STRING=20,BOOL=47;
const whole=t=>t===INT||t===BOOL;
/* by value or by reference, a library gets the same string object */
const string=t=>t===STRING||t===REF_STRING;
/* what the observer needs from the parts library, by the names the generations of the library use */
const PARTS=[
 ['text',['Parts_SetText'],f=>f.args.length===3&&whole(f.args[0])&&string(f.args[1])&&whole(f.args[2])],
 ['alpha',['SetComponentAlpha','Parts_SetAlpha'],f=>f.args.length===2&&whole(f.args[0])&&whole(f.args[1])],
 ['getalpha',['GetComponentAlpha','Parts_GetPartsAlpha'],f=>f.args.length===1&&whole(f.args[0])&&whole(f.ret)],
 ['release',['Release'],f=>f.args.length===1&&whole(f.args[0])],
 ['x',['Parts_GetPartsUpperLeftPosX'],null],['y',['Parts_GetPartsUpperLeftPosY'],null],
 ['w',['Parts_GetPartsWidth'],null],['h',['Parts_GetPartsHeight'],null],
];
/* where the library says it: whether a part is on the screen (its choices are followed by it), and what writes the parts into a saved game */
const SEEN=[['show',['IsComponentShow','Parts_GetPartsShow'],f=>f.args.length===1&&whole(f.args[0])],['parent',['Parts_GetParentPartsNumber'],f=>f.args.length===1&&whole(f.args[0])&&whole(f.ret)],
 ['save',['Save'],f=>f.args.length===1],['savepart',['SaveWithoutHideParts'],f=>f.args.length===1],
 /* the picture of a page its back scene screen shows again, and one part with what hangs on it */
 ['saveback',['SaveBackScene'],f=>f.args.length===1],['saveone',['SaveParts'],f=>f.args.length===2],
 /* that screen shows a page, and closes */
 ['back',['LoadBackScene'],f=>f.args.length===1],['backend',['ClearBackScene'],f=>f.args.length===0],
 /* the colour of a part's text: with the whole font, or by itself */
 ['font',['Parts_SetFont'],f=>f.args.length===12&&f.args.slice(0,6).every(whole)],['ink',['Parts_SetPartsFontColor'],f=>f.args.length===5&&f.args.every(whole)],
 /* what puts a part out of sight: the message window's picture goes this way when the window closes */
 ['setshow',['SetComponentShow','Parts_SetShow'],f=>f.args.length===2&&f.args.every(whole)]];
const LOG=[['add',['ADVLogList_AddText'],f=>f.args.length===2&&string(f.args[0])&&whole(f.args[1])]];
/* the games of 2018 on: the engine lays the message window's text out itself (native/megulithook/AliceDrawView.h) */
const VIEW=[['text',['SetMessageWindowText'],f=>f.args.length>1&&whole(f.args[0])&&string(f.args[1])]];
/* the games of 2010 to 2012: a sprite a character through the CharSprite functions of the exe's own sprite library, looked up by name
   (native/megulithook/AliceDraw.h, namespace Chars); the log library takes the text alone */
const CHARSPRITE=[['CharSprite_SetChar',f=>f.args.length===3&&whole(f.args[0])&&string(f.args[1])],['CharSprite_SetPos',f=>f.args.length===3],['CharSprite_SetAlphaRate',f=>f.args.length===2],
 ['CharSprite_GetAlphaRate',f=>f.args.length===1],['CharSprite_SetShow',f=>f.args.length===2],['CharSprite_Release',f=>f.args.length===1],['CharSpriteManager_ReleaseHandle',f=>f.args.length===1],
 ['SP_GetFontWidth',f=>f.args.length===2&&string(f.args[0])],['SP_GetFontDescent',f=>f.args.length===1],
 ['CharSpriteManager_Clear',f=>f.args.length===0],['CharSpriteManager_Save',f=>f.args.length===1],['Update',f=>f.args.length===0]];
function charsOf(libs){
 if(![...libs.values()].some(fns=>fns.some(f=>f.name==='ADVLogList_AddText'&&f.args.length===1&&string(f.args[0]))))return '';
 for(const [name,fns] of libs)if(/^[A-Za-z0-9_]{1,39}$/.test(name)&&CHARSPRITE.every(([fn,fits])=>fns.some(f=>f.name===fn&&fits(f))))return '#alice chars '+name+' n='+fns.length;
 return '';
}
const measure=f=>f.args.length===2&&whole(f.args[0])&&whole(f.args[1])&&(whole(f.ret)||f.ret===FLOAT);
function lineOf(kind,libs,wanted,also=[]){
 for(const [name,fns] of libs){
  if(!/^[A-Za-z0-9_]{1,39}$/.test(name)||fns.length>99999)continue;
  const parts=[];
  for(const [role,names,fits] of wanted){
   const at=fns.findIndex(f=>names.includes(f.name)&&(fits||measure)(f));
   if(at<0)break;
   parts.push(role+'='+at+(fns[at].ret===FLOAT?'f':''));
  }
  if(parts.length===wanted.length)for(const [role,names,fits] of also){const at=fns.findIndex(f=>names.includes(f.name)&&fits(f));if(at>=0)parts.push(role+'='+at);}
  if(parts.length>=wanted.length)return '#alice '+kind+' '+name+' n='+fns.length+' '+parts.join(' ');
 }
 return '';
}
/* the games of 2004 to 2006: the libraries are DLLs under the game's DLL folder and export these by name */
const SACT=[['SP_TextDraw',f=>f.args.length===3&&whole(f.args[0])],['SP_TextClear',f=>f.args.length===1],['SP_Delete',f=>f.args.length===1],
 ['SP_GetTextPosX',f=>f.args.length===1],['SP_GetTextPosY',f=>f.args.length===1],['SP_GetPosX',f=>f.args.length===1],['SP_GetPosY',f=>f.args.length===1]];
const SACTLOG=[['AddString',f=>f.args.length===2&&whole(f.args[0])]];
/* the games of 2007 to 2010: a sprite a character (native/megulithook/AliceDraw.h, namespace Stoat); the message comes from the
   script machine, so its DLL has to be there too */
const SPRITE=[['SP_SetTextSprite',f=>f.args.length===2&&whole(f.args[0])&&string(f.args[1])],['SP_SetBlendRate',f=>f.args.length===2],['SP_GetBlendRate',f=>f.args.length===1],
 ['SP_Delete',f=>f.args.length===1],['SP_DeleteAll',f=>f.args.length===0],['Update',f=>f.args.length===0],
 ...['SP_GetPosX','SP_GetPosY','SP_GetWidth','SP_GetHeight'].map(name=>[name,f=>f.args.length===1])];
function dllOf(kind,libs,wanted,dir){
 const fs=require('node:fs');
 for(const [name,fns] of libs){
  if(!/^[A-Za-z0-9_]{1,39}$/.test(name)||!wanted.every(([fn,fits])=>fns.some(f=>f.name===fn&&fits(f))))continue;
  if(fs.existsSync(path.join(dir,'DLL',name+'.dll')))return '#alice '+kind+' '+name+' n='+fns.length;
 }
 return '';
}
/* System 3.x (SYSTEM35.EXE, System39.exe): the scenario is an archive <game>SA.ALD beside the exe; System4 keeps it in the .ain */
function system3(dir){
 try{return require('node:fs').readdirSync(dir).some(name=>/SA\.ALD$/i.test(name));}catch{return false;}
}
const scriptMachine=dir=>require('node:fs').existsSync(path.join(dir,'DLL','Sys42VM.dll'));
/* the control file's lines for the game whose exe is `exe`; [] when its .ain does not carry a pair of libraries the observer knows */
function controlLines(exe){
 if(typeof exe!=='string'||!exe)return [];
 if(system3(path.dirname(exe)))return ['#alice gdi System3 n=1'];
 let libs=null;
 try{libs=require('../services/original-engines/system4-hll.cjs').librariesOf(path.dirname(exe));}catch{}
 if(!libs)return [];
 const parts=lineOf('parts',libs,PARTS,SEEN),log=lineOf('log',libs,LOG);
 if(parts&&log)return [parts,log];
 const chars=charsOf(libs);if(chars)return [chars];
 const sact=dllOf('sact',libs,SACT,path.dirname(exe)),said=dllOf('sactlog',libs,SACTLOG,path.dirname(exe));
 if(sact&&said)return [sact,said];
 const sprite=dllOf('sprite',libs,SPRITE,path.dirname(exe));
 if(sprite&&scriptMachine(path.dirname(exe)))return [sprite];
 /* neither: the messages are what the script machine is told to say. The 2007 to 2010 library has SP_TextDraw as well and its
    messages do not go through it, so it is asked before */
 if(sact&&scriptMachine(path.dirname(exe))&&require('../services/original-engines/system4-hll.cjs').messagesOf(path.dirname(exe)))return [sact];
 const view=lineOf('view',libs,VIEW);
 return view?[view]:[];
}
/* The captions of the game's choices, as the observer looks for them among the texts the game draws: two bytes of a hash each, so
   it reports only what may be one (feed() below knows them whole). A System 3.x game has its menus from the script itself. */
const hash=bytes=>{let h=0x811c9dc5;for(const b of bytes)h=Math.imul(h^b,0x01000193)>>>0;return ((h>>>16)^h)&0xffff;};
const MOST_CHOICES=1536,MOST_ROWS=4608;
function choicesOf(exe){
 if(typeof exe!=='string'||!exe||system3(path.dirname(exe)))return [];
 try{return require('../services/original-engines/system4-hll.cjs').choicesOf(path.dirname(exe)).slice(0,MOST_CHOICES);}catch{return [];}
}
/* what the characters say in a battle, each line as its rows */
function talkOf(exe){
 if(typeof exe!=='string'||!exe||system3(path.dirname(exe)))return [];
 const out=[];let rows=0;
 try{for(const line of require('../services/original-engines/system4-hll.cjs').talkOf(path.dirname(exe))){if((rows+=line.length)>MOST_ROWS)break;out.push(line);}}catch{}
 return out;
}
function choiceLines(captions){
 const {sjis}=require('../services/original-engines/system4-hll.cjs'),out=[],all=[...new Set(captions.map(t=>hash(sjis(t)).toString(16).padStart(4,'0')))];
 for(let i=0;i<all.length;i+=64)out.push('#alice choices '+all.slice(i,i+64).join(''));
 return out;
}
/* the size of the picture, for the observer of a game that draws its strings into sprites: what is drawn beyond it is no message */
function screenLine(exe,lines){const v=lines.some(l=>l.startsWith('#alice sact '))?viewOf(exe):null;return v?['#alice screen w='+v[0]+' h='+v[1]]:[];}
function viewOf(exe){
 try{return require('../services/original-engines/system4-hll.cjs').viewOf(path.dirname(exe));}catch{return null;}
}

const HEAD='ToMe_DRAWRUN engine=alicesoft ev=';
const GLYPHS=/^g m=(\d{1,10}) hid=([01]) g=([\d:,-]{1,360})(?: c=([0-9a-f]{6}))? text=([^\u0000-\u001f]{1,200})$/u;
const GONE=/^gone ids=([\d,]{1,400})$/;
const MSG=/^msg m=(\d{1,10}) win=(-?\d{1,6}) text=([^\u0000-\u001f]{0,400})$/u;
const OPTION=/^opt i=(\d{1,2}) n=(\d{1,2})(?: at=(-?\d{1,5}):(-?\d{1,5}):(\d{1,5}):(\d{1,5})(?: c=([0-9a-f]{6}))? text=([^\u0000-\u001f]{1,120}))?$/u;
const BUTTON=/^btn i=(\d{1,2}) n=(\d{1,2})(?: at=(-?\d{1,5}):(-?\d{1,5}):(\d{1,5}):(\d{1,5}))?$/;
const blank=ch=>/^[\s　]$/u.test(ch);
/* a quoted line is whole when its bracket is closed */
const closed=t=>/^[「『（(].*[」』）)]$/u.test(t);
/* the options on the screen as the reader's choice overlay takes them (hookChoices), null when there are none. The engine's box is the
   whole text part, taller than its characters (ランスX（兰斯10）: 36 px for 25 px glyphs); the option is its characters, in the middle of it */
const menuOf=([sw,sh],list)=>list.length?{items:list.map(({text,box:[x,y,w,h]})=>{
 const cell=Math.min(h,Math.round(w/[...text].reduce((n,ch)=>n+(/[ -~｡-ﾟ]/.test(ch)?.5:1),0))),top=y+Math.round((h-cell)/2);
 return {text,x0:x,y0:top,x1:x+w,y1:top+cell};}),drawn:true,sw,sh}:null;
/* One game process. A piece is one row; the pieces in the window together are the page, and the page is one line of the
   protocol. emit(record) gets its ToMe_CHARS line once every piece the script announced has all its characters, or when the
   window stopped adding characters for `quiet` ms (a piece the record could not carry whole, a character the font left out).
   typed(): until then each batch of characters is told as `typing=1` with all that stands so far, to be painted and never read
   (cloud sample S49, 25 ms a character: the hidden window stayed empty for as long as the game typed, up to 1.4 s a sentence).
   say(text) gets the page's sentence once: at once when its quote is closed, else when the window has been still for `quiet` ms
   (the script hands the next row over only after the row before it) */
class AliceLive{
 constructor({view,emit,typed=()=>false,choices=()=>{},buttons=()=>{},say=()=>{},shut=()=>{},captions=()=>[],talk=()=>[],quiet=250,timers={set:setTimeout,clear:clearTimeout}}){
  this.viewed=typeof view==='function'?view:()=>view;this.view=null;
  this.shut=shut;this.emit=emit;this.typed=typed;this.say=say;this.quiet=quiet;this.timers=timers;
  this.parts=new Map();   // part -> {m,index,chars,x,y,w,h,text,hid}
  this.pieces=new Map();  // piece -> how many characters it has to show
  this.page=null;         // what is in the window now: {first,line,sent,said}
  this.line=0;this.timer=null;this.telling=null;
  this.offer=choices;this.captions=captions;this.known=null;this.options=[];this.pressed=buttons;this.keys=[];this.menu='';this.speaker='';
  this.battle=talk;this.openings=null;this.shouts='[]';this.shout=0;
 }
 feed(raw){
  if(typeof raw!=='string'||raw.length>1000||!raw.startsWith(HEAD))return;
  const body=raw.slice(HEAD.length);
  let m;
  if((m=MSG.exec(body))){
   const who=/^【(.+)】$/u.exec(m[3].trim());if(who)this.speaker=who[1].trim();
   this.pieces.set(Number(m[1]),[...m[3]].filter(ch=>!blank(ch)).length);
   if(this.pieces.size>64)this.pieces.delete(this.pieces.keys().next().value);
   return;
  }
  if((m=OPTION.exec(body))){
   const i=Number(m[1]),n=Number(m[2]);
   if(!i)this.options=[];
   if(m[8])this.options.push({text:m[8],box:[m[3],m[4],m[5],m[6]].map(Number),...(m[7]?{color:m[7]}:{})});
   if(!n||i===n-1)this.choices();
   return;
  }
  /* the buttons the game has on the screen beside its message, all of them at once */
  if((m=BUTTON.exec(body))){
   const i=Number(m[1]),n=Number(m[2]);
   if(!i)this.keys=[];
   if(m[3])this.keys.push(m.slice(3,7).map(Number));
   if((!n||i===n-1)&&this.sized())this.pressed({sw:this.view[0],sh:this.view[1],rects:this.keys});
   return;
  }
  if((m=GLYPHS.exec(body))){
   const piece=Number(m[1]),hid=m[2]==='1',color=m[4]||'',chars=[...m[5]];
   let at=0;
   for(const cell of m[3].split(',')){
    const v=cell.split(':').map(Number);
    if(v.length!==7||v.some(n=>!Number.isInteger(n))||v[2]<1||at+v[2]>chars.length)return;
    const [id,index,n,x,y,w,h]=v;
    this.parts.set(id,{m:piece,index,chars:n,x,y,w,h,text:chars.slice(at,at+n).join(''),hid,color});
    at+=n;
   }
   return this.changed();
  }
  if((m=GONE.exec(body))){
   let any=false;
   for(const id of m[1].split(',').map(Number))any=this.parts.delete(id)||any;
   /* a long sentence is told as gone in several records: what is left of it in between is not a sentence being typed (ランス03（兰斯03）: at a
      click its first six characters came up again on the empty page) */
   if(any)this.changed(false);
   return;
  }
  if(/^hid v=[01]$/.test(body)){
   const hid=body.endsWith('1');
   for(const p of this.parts.values())p.hid=hid;
   return this.send();
  }
  /* the window went with its text: no next page is about to come in its place */
  if(body==='shut'){if(!this.parts.size)this.shut();return;}
  /* the engine's own picture size (ランスX: its ini does not say) */
  if((m=/^view w=(\d{3,4}) h=(\d{3,4})$/.exec(body))){this.view=[Number(m[1]),Number(m[2])];return this.changed();}
  if(body.startsWith('reset'))this.reset();
 }
 /* The choices on the screen, all at once, as the game draws them: its own text stays, the reader adds readings and translations */
 choices(){
  if(!this.known)this.known=new Set(this.captions());
  const bare=o=>o.text.replace(/^[\s\u3000]+|[\s\u3000]+$/gu,''),spoken=this.spoken(bare),found=this.options.filter(o=>!spoken.has(o)&&this.known.has(bare(o)));
  /* a single character alone is more likely a piece of another text (a skill's name in a battle) than a menu of one */
  const alone=found.length===1?bare(found[0]):'';   /* and the name of who speaks is on the name plate (戦国ランス（战国兰斯）) */
  const list=(alone&&([...alone].length===1||alone===this.speaker)?[]:found).sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]),key=JSON.stringify(list);
  if(!this.sized()||key===(this.menu||'[]'))return;
  this.menu=key;
  this.offer(menuOf(this.view,list));
 }
 /* The lines of a battle among them: the game keeps them drawn, two seconds each in a box of its own, and the reader puts the
    readings and the translation of the whole line beside its rows (a `menu` record, core/engine-draw.cjs UiTracker) */
 spoken(bare){
  if(!this.openings){this.openings=new Map();for(const line of this.battle()){const first=line[0];if(!this.openings.has(first))this.openings.set(first,[]);this.openings.get(first).push(line);}
   for(const list of this.openings.values())list.sort((a,b)=>b.length-a.length);}
  const taken=new Set(),said=[];
  for(const o of [...this.options].sort((a,b)=>a.box[1]-b.box[1])){
   if(taken.has(o)||this.known.has(bare(o)))continue;
   for(const line of this.openings.get(bare(o))||[]){
    const rows=[o];
    for(const text of line.slice(1)){const last=rows.at(-1).box,next=this.options.find(p=>!taken.has(p)&&bare(p)===text&&p.box[1]>last[1]&&p.box[1]<last[1]+last[3]*2.5&&Math.abs(p.box[0]-o.box[0])<=last[3]*2);if(!next)break;rows.push(next);}
    if(rows.length!==line.length)continue;
    rows.forEach(r=>taken.add(r));said.push(rows.map(r=>({...r,text:bare(r)})));break;
   }
  }
  const key=JSON.stringify(said);
  if(key!==this.shouts&&this.sized()){
   this.shouts=key;this.shout++;const [sw,sh]=this.view,at=(id,rects,text,color='')=>this.emit(formatChars({engine:'alicesoft',line:this.shout,sw,sh,hidden:false,role:'menu',id:'talk:'+this.shout%10000+'.'+id,rects,text,color}));
   said.forEach((rows,i)=>at(i,rows.flatMap(({text,box:[x,y,w,h]})=>{const n=[...text].length;return Array.from({length:n},(_,k)=>[Math.round(x+w*k/n),y,Math.round(w/n),h]);}),rows.map(r=>r.text).join('\n'),rows[0].color));
   if(!said.length)at(0,[],'');
  }
  return taken;
 }
 sized(){
  if(!this.view){const v=this.viewed();if(!Array.isArray(v)||v.length!==2||!v.every(n=>Number.isInteger(n)&&n>=320&&n<=8192))return false;this.view=v;}
  return true;
 }
 /* the pieces that have characters in the window, in the order the script gave them: one piece is one row of the sentence */
 rows(){
  const by=new Map();
  for(const p of this.parts.values()){if(!by.has(p.m))by.set(p.m,[]);by.get(p.m).push(p);}
  return [...by].sort((a,b)=>a[0]-b[0]).map(([m,g])=>({m,g:g.sort((a,b)=>a.index-b.index),drawn:g.reduce((n,x)=>n+x.chars,0)}));
 }
 changed(typed=true){
  this.timers.clear(this.timer);this.timer=null;
  const rows=this.rows();
  /* given out at once when every piece the script announced for this window has all its characters, or the window is empty */
  const waiting=rows.length>0&&[...this.pieces].some(([m,want])=>m>=rows[0].m&&want>0&&(rows.find(r=>r.m===m)?.drawn||0)<want);
  if(!waiting)return this.send();
  if(typed&&this.typed())this.grow(rows);
  this.timer=this.timers.set(()=>{this.timer=null;this.send();},this.quiet);
  this.timer?.unref?.();
 }
 /* the page whose first row is rows[0]; the one that stood there before is told as gone */
 turn(rows){
  if(!rows.length||this.page&&this.page.first!==rows[0].m){
   if(this.page?.sent||this.page?.grown)this.emit(formatChars({engine:'alicesoft',line:this.page.line,sw:this.view[0],sh:this.view[1],hidden:false,rects:[],text:''}));
   this.page=null;this.timers.clear(this.telling);this.telling=null;
  }
  return rows.length?this.page||(this.page={first:rows[0].m,line:++this.line,sent:'',said:'',grown:''}):null;
 }
 /* what stands in the window now, as a record of the page's line */
 record(rows,page){
  const rects=[],all=rows.flatMap(r=>r.g),[sw,sh]=this.view;
  /* a part that carries several characters: its box in equal shares */
  for(const x of all)for(let i=0;i<x.chars;i++)rects.push([Math.round(x.x+x.w*i/x.chars),x.y,Math.round(x.w/x.chars),x.h]);
  /* the colour most of the page is drawn in */
  const inks=new Map();for(const x of all)if(x.color)inks.set(x.color,(inks.get(x.color)||0)+x.chars);
  const color=[...inks].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
  return {engine:'alicesoft',line:page.line,sw,sh,hidden:all.every(x=>x.hid),rects,text:rows.map(r=>r.g.map(x=>x.text).join('')).join('\n'),color};
 }
 /* the characters typed so far, for painting only: a part the game still shows itself is not told */
 grow(rows){
  if(!this.sized())return;
  const page=this.turn(rows),record=this.record(rows,page);
  if(!record.hidden)return;
  const line=formatChars({...record,typing:true});
  if(line===page.grown)return;
  page.grown=line;this.emit(line);
 }
 send(){
  this.timers.clear(this.timer);this.timer=null;
  if(!this.sized())return;
  const rows=this.rows(),page=this.turn(rows);
  if(!page)return;
  const record=this.record(rows,page),{text,hidden,color,rects}=record;
  const key=text+'|'+hidden+'|'+color+'|'+rects.join(';');
  if(key===page.sent)return;
  page.sent=key;
  this.emit(formatChars(record));
  const whole=text.replace(/\n/g,'');
  this.timers.clear(this.telling);this.telling=null;
  if(whole===page.said)return;
  const tell=()=>{this.telling=null;page.said=whole;this.say(whole);};
  if(closed(whole))return tell();
  this.telling=this.timers.set(tell,this.quiet);
  this.telling?.unref?.();
 }
 reset(){this.parts.clear();this.pieces.clear();this.send();this.options=[];this.choices();}
}
const AT_WORK='ToMe_DRAWRUN engine=alicesoft on: gdi ';
const CHARS=/^c hid=([01]) s=([0-9a-f]{8}) sw=(\d{3,4}) sh=(\d{3,4}) g=([\d:,-]{1,360})(?: c=([0-9a-f]{6}))? text=([^\u0000-\u001f]{1,40})$/u;
/* What the script of a System 3.x game says: the text its message commands print, and the captions of its $label…$ menus.
   The two are different commands of the engine; the screen shows both in the same way. null when no scenario can be read. */
const PUNCT=/[。、！？…‥」』）]/u,squeeze=t=>String(t).replace(/[\s　]+/gu,'');
function scriptOf(dir){
 const E=require('../services/original-engines/alicesoft.cjs'),{SJIS}=require('../services/original-engines/kit.cjs');
 const said=new Set(),labels=new Set(),heads=new Map();
 let scenes=[];try{scenes=E.engine.scenes(dir);}catch{}
 for(const scene of scenes){
  let events;try{const b=scene.read();events=E.walk(b,b.ain);}catch{continue;}
  for(const e of events||[]){
   if(e.text==null)continue;
   const t=squeeze(typeof e.text==='string'?e.text:SJIS.decode(e.text));
   if(!t)continue;
   if(e.kind==='choice')labels.add(t);else if([...t].length>=4&&PUNCT.test(t))said.add(t.slice(0,MOST));
  }
 }
 for(const t of said){const h=[...t].slice(0,FEWEST).join('');if(heads.has(h))heads.get(h).push(t);else heads.set(h,[t]);}
 return said.size?{
  /* the row is how a message of the script begins, as far as it is typed */
  begins:row=>{const t=squeeze(row),h=[...t].slice(0,FEWEST).join('');return !labels.has(t)&&(heads.get(h)||[]).some(m=>m.startsWith(t)||t.startsWith(m));},
  label:t=>labels.has(squeeze(t)),
  /* a row of the block begins with a whole sentence of the script (the engine wraps it over the following rows) */
  message:rows=>rows.some((_,i)=>{const t=squeeze(rows.slice(i).join(''));for(let n=4;n<=t.length&&n<=MOST;n++)if(said.has(t.slice(0,n)))return true;return false;}),
 }:null;
}
const MOST=48,FEWEST=4;
/* System 3.x: the observer reports every character the game draws into its screen (ev=c), which routine of the engine drew it
   (s=) and when it is gone. The characters of one routine are laid out here as the eye reads them: rows, a row cut where two
   windows stand side by side, rows stacked closer than a line apart are one block.
   A message, a menu and a status line all come this way. A block is dialogue when the game's script prints it as a message, or
   when it starts in a window such a message was found in; only that is a line of the protocol, told as a sentence and, through
   windows(lines), hidden by the observer. A block whose rows are captions of the script's menus is reported as choices, left as
   the game drew them. Anything else is neither hidden nor told.
   typed(): what the game has drawn so far of a hidden block in such a window is told at once as `typing=1`, to be painted and never
   read; the line itself, as ever, once the window has been still for `quiet` ms. */
class AlicePage{
 constructor({emit,typed=()=>false,choices=()=>{},say=()=>{},script=()=>null,windows=()=>{},none=()=>{},quiet=150,keep=()=>{},timers={set:setTimeout,clear:clearTimeout}}){
  this.emit=emit;this.typed=typed;this.say=say;this.quiet=quiet;this.timers=timers;
  this.glyphs=new Map();  // id -> {id,x,y,w,h,ch,hid}
  this.blocks=new Map();  // first character's id -> {line,sent,said,grown}
  this.view=null;this.line=0;this.timer=null;this.growing=null;
  this.offer=choices;this.load=script;this.script=undefined;this.none=none;
  this.told=windows;this.windows=[];   // {x,y,w,h,site,cell}
  this.mixed=new Set();                // routines that also draw menus in the dialogue's window
  this.wrong=new Set();                // blocks that begin like a message and are none
  this.keep=keep;this.kept='';
  this.pitch=new Map();                  // routine:height -> how far apart a proportional font is set
  this.menu=null;                      // {line,key,ids}
 }
 feed(raw){
  /* the whole script is read as soon as the observer is at work, over the title: read with the first sentence, that one stood empty for as long
     (ランス4（兰斯4）, 0.4 s on a slow machine) */
  if(typeof raw==='string'&&raw.startsWith(AT_WORK))return this.ready();
  if(typeof raw!=='string'||raw.length>1000||!raw.startsWith(HEAD))return;
  const body=raw.slice(HEAD.length);
  let m;
  if((m=CHARS.exec(body))){
   this.ready();if(!this.script&&!this.refused){this.refused=true;this.none();}
   if(!this.script)return;
   const cells=m[5].split(','),chars=[...m[7]],color=m[6]||'';
   if(cells.length!==chars.length)return;
   const rows=cells.map(c=>c.split(':').map(Number));
   if(rows.some(v=>v.length!==5||v.some(n=>!Number.isInteger(n))||v[3]<1||v[4]<1))return;
   this.view=[Number(m[3]),Number(m[4])];
   rows.forEach(([id,x,y,w,h],i)=>this.glyphs.set(id,{id,x,y,w,h,ch:chars[i],hid:m[1]==='1',site:m[2],color}));
   this.touch();
   /* the records of one look at the screen come together: one step of the typing */
   if(!this.growing){this.growing=this.timers.set(()=>{this.growing=null;this.grow();},0);this.growing?.unref?.();}
   return;
  }
  if((m=GONE.exec(body))){
   let any=false;
   for(const id of m[1].split(',').map(Number))any=this.glyphs.delete(id)||any;
   if(any)this.touch();
   return;
  }
  if(body.startsWith('reset'))this.reset();
 }
 ready(){if(this.script===undefined)this.script=this.load();}
 touch(){
  this.timers.clear(this.timer);
  this.timer=this.timers.set(()=>{this.timer=null;this.flush();},this.quiet);
  this.timer?.unref?.();
 }
 layout(site){
  /* a character drawn twice almost in one place (its shadow, a second stroke): the later one stands for both */
  const kept=[];
  for(const g of [...this.glyphs.values()].filter(g=>g.site===site).sort((a,b)=>b.id-a.id))
  {
   const k=kept.find(k=>k.ch===g.ch&&Math.abs(k.x-g.x)<=k.w/3&&Math.abs(k.y-g.y)<=k.h/3);
   /* first: the shadow comes before its character, and the block is the same one from the first of the two on */
   if(k)k.first=Math.min(k.first,g.id);else{g.first=g.id;kept.push(g);}
  }
  kept.sort((a,b)=>a.y-b.y||a.x-b.x);
  const rows=[];
  for(const g of kept){const r=rows.find(r=>Math.abs(r.y-g.y)<=g.h/2);if(r)r.g.push(g);else rows.push({y:g.y,g:[g]});}
  const runs=[];
  for(const r of rows){
   r.g.sort((a,b)=>a.x-b.x);
   /* a blank is as wide as the font's widest: after a narrow ｒ (9 of 23) one blank cut ランス4（兰斯4）'s title in two, and only the last piece was shown */
   let run=null,wide=0;
   for(const g of r.g){
    const last=run?.g.at(-1);
    if(!last||g.x-(last.x+last.w)>2*wide){run={y:r.y,h:g.h,g:[]};runs.push(run);wide=0;}
    run.g.push(g);run.h=Math.max(run.h,g.h);wide=Math.max(wide,g.w);
   }
  }
  const blocks=[];
  for(const run of runs){
   const x0=run.g[0].x,x1=run.g.at(-1).x+run.g.at(-1).w;
   /* a wide gap in a row, under rows that reach across it: two columns of one window */
   const beside=blocks.find(b=>b.y===run.y&&b.runs.length>1&&x0<b.x1);
   if(beside){beside.runs.at(-1).g.push(...run.g);beside.x1=Math.max(beside.x1,x1);continue;}
   /* rows of one window keep their distance: a wider step is the next window (Rance 1: the message right below the status) */
   const b=blocks.find(b=>run.y-(b.y+b.h)<b.h&&run.y>b.y&&run.y-b.y<=b.step+b.h/2&&x0<b.x1&&b.x0<x1);
   if(b){b.runs.push(run);b.step=Math.min(b.step,run.y-b.y);b.y=run.y;b.h=run.h;b.x0=Math.min(b.x0,x0);b.x1=Math.max(b.x1,x1);}
   else blocks.push({runs:[run],y:run.y,h:run.h,step:Infinity,x0,x1});
  }
  return blocks;
 }
 laid(){return [...new Set([...this.glyphs.values()].map(g=>g.site))].flatMap(site=>this.layout(site).filter(b=>this.onScreen(b)).map(b=>({...b,site})));}
 /* System 3.5 keeps a drawing board under its picture: ランス4（兰斯4） writes its opening there and scrolls it in afterwards. Where that text is seen
    is not where it was drawn, so it stays the game's: taken for a message it was wiped, and stood in the reader's own box over the next two pages */
 onScreen(b){const g=b.runs[0].g[0];return !this.view||g.x<this.view[0]&&g.y<this.view[1];}
 lineOf(b){const all=b.runs.flatMap(r=>r.g);return {b,all,key:Math.min(...all.map(g=>g.first))};}
 blockOf(key){let k=this.blocks.get(key);if(!k){k={line:++this.line,sent:'',said:'',grown:''};this.blocks.set(key,k);}return k;}
 record({b,all},k){const [sw,sh]=this.view;return {engine:'alicesoft',line:k.line,sw,sh,hidden:all.every(g=>g.hid),rects:this.cells(b,all),text:b.runs.map(r=>r.g.map(g=>g.ch).join('')).join('\n'),color:this.colorOf(all),inks:this.inksOf(all)};}
 /* A proportional font set at one distance (ランス4（兰斯4）: characters 12 to 25 wide, 18 apart): the distance is the character's place, not its own
    width. By their widths one sentence came out a quarter larger than the next, and its first bracket alone smaller still */
 cells(b,all){
  const font=b.site+':'+all[0].h,wide=all.map(g=>g.w);
  if(Math.max(...wide)-Math.min(...wide)>all[0].h/4){
   const steps=new Map();
   for(const r of b.runs)r.g.forEach((g,i)=>{const d=i?g.x-r.g[i-1].x:0;if(d>0)steps.set(d,(steps.get(d)||0)+1);});
   const [step,times]=[...steps].sort((x,y)=>y[1]-x[1])[0]||[0,0];
   if(times>=4&&step>=all[0].h/2&&step<=all[0].h*1.25)this.pitch.set(font,step);
  }
  const step=this.pitch.get(font);
  return all.map(g=>[g.x,g.y,step||g.w,g.h]);
 }
 /* the colour most of the line is drawn in; the words in another one are told beside the sentence (Rance 1 names people and things in colours) */
 colorOf(all){const inks=new Map();for(const g of all)if(g.color)inks.set(g.color,(inks.get(g.color)||0)+1);return [...inks].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';}
 inksOf(all){
  const most=this.colorOf(all),inks=[];
  all.forEach((g,at)=>{const last=inks.at(-1);if(!g.color||g.color===most)return;if(last?.end===at&&last.color===g.color)last.end++;else inks.push({start:at,end:at+1,color:g.color});});
  return inks;
 }
 spansOf({b,all}){
  const most=this.colorOf(all),spans=[];let at=0;
  b.runs.forEach((r,i)=>{if(i)at++;for(const g of r.g){const end=at+g.ch.length,last=spans.at(-1);if(g.color&&g.color!==most){if(last?.end===at&&last.color==='#'+g.color)last.end=end;else spans.push({start:at,end,color:'#'+g.color});}at=end;}});
  return spans;
 }
 /* the lines that are gone first: an empty line is the end of what the reader shows */
 ended(lines){
  const [sw,sh]=this.view;
  for(const [key,k] of this.blocks)if(!lines.some(l=>l.key===key)){this.blocks.delete(key);this.emit(formatChars({engine:'alicesoft',line:k.line,sw,sh,hidden:false,rects:[],text:''}));}
 }
 /* the hidden blocks in the dialogue's windows as far as the game has drawn them, for painting only */
 grow(){
  const laid=this.laid();
  this.guess(laid);
  if(!this.windows.length||!this.typed())return;
  const lines=laid.map(b=>this.lineOf(b));
  this.ended(lines);
  for(const l of lines){
   if(!this.windowOf(l.b)||!l.all.every(g=>g.hid))continue;
   const k=this.blockOf(l.key),record=this.record(l,k),line=formatChars({...record,typing:true});
   if(line===k.grown||this.key(record)===k.sent)continue;
   k.grown=line;this.emit(line);
  }
 }
 /* a message is known by how it begins, not only when it stands whole: a page the game types for two seconds was the game's own for
    as long (Rance 1's first page). Such a window counts for good when the whole block turns out to be a message */
 guess(laid){
  for(const b of laid)if(!this.windowOf(b)&&!this.mixed.has(b.site)&&!this.wrong.has(this.lineOf(b).key)&&this.script.begins(b.runs[0].g.map(g=>g.ch).join('')))this.learn(b,null,true);
 }
 key({text,hidden,rects,color,inks}){return text+'|'+hidden+'|'+color+'|'+JSON.stringify(inks)+'|'+rects.join(';');}
 flush(){
  this.timers.clear(this.timer);this.timer=null;this.timers.clear(this.growing);this.growing=null;
  if(!this.view)return;
  const lines=[],menu=[];
  for(const b of this.laid()){
   const kind=this.kindOf(b);
   if(kind==='menu')menu.push(...b.runs.map(r=>r.g));
   if(kind!=='line')continue;
   lines.push(this.lineOf(b));
  }
  this.ended(lines);
  for(const l of lines){
   const k=this.blockOf(l.key),record=this.record(l,k),sent=this.key(record),{text}=record;
   if(sent!==k.sent){k.sent=sent;this.emit(formatChars(record));}
   if(text!==k.said){k.said=text;this.say(text,this.spansOf(l));}
  }
  this.choices(menu);
 }
 /* the dialogue's window the block starts in. A block set further in belongs to it as well when the observer kept it off the screen:
    nobody else would show it (Rance 1's title page, its version line) */
 windowOf(b){const first=b.runs[0].g[0];return this.windows.find(w=>w.site===b.site&&(Math.abs(first.x-w.x)<=2*w.cell||first.hid&&first.x>w.x&&first.x<w.x+w.w)&&first.y>=w.y-w.cell&&first.y<w.y+w.h);}
 kindOf(b){
  const rows=b.runs.map(r=>r.g.map(g=>g.ch).join('')),at=this.windowOf(b);
  if(rows.every(r=>this.script.label(r))&&(rows.length>1||!at)){
   /* a menu drawn by the dialogue's own routine in the dialogue's window: what is drawn there cannot be told apart in time */
   if(at){this.mixed.add(b.site);this.windows=this.windows.filter(w=>w.site!==b.site);this.tell();}
   return 'menu';
  }
  if((!at||at.guess)&&!this.script.message(rows)){
   if(at){this.windows=this.windows.filter(w=>w!==at);this.wrong.add(this.lineOf(b).key);this.tell();}
   return '';
  }
  if(at)delete at.guess;
  this.learn(b,at);
  return 'line';
 }
 /* the window grows with what it is seen to hold */
 learn(b,w,guess=false){
  if(this.mixed.has(b.site))return;
  const all=b.runs.flatMap(r=>r.g),x=Math.min(...all.map(g=>g.x)),y=Math.min(...all.map(g=>g.y));
  const r=Math.max(...all.map(g=>g.x+g.w)),d=Math.max(...all.map(g=>g.y+g.h)),was=JSON.stringify(w);
  if(!w){if(this.windows.length===8)return;w={x,y,w:r-x,h:d-y,site:b.site,cell:Math.max(...all.map(g=>g.w)),...(guess?{guess}:{})};this.windows.push(w);}
  else{const x0=Math.min(w.x,x),y0=Math.min(w.y,y);w.w=Math.max(w.x+w.w,r)-x0;w.h=Math.max(w.y+w.h,d)-y0;w.x=x0;w.y=y0;}
  if(JSON.stringify(w)!==was)this.tell();
 }
 tell(){this.told(this.windows.map(windowLine));this.save();}
 /* what is sure, for the next start of the game (core/engine-learned.cjs): its first sentence is known for dialogue from the first character on */
 save(){
  const windows=this.windows.filter(w=>!w.guess).map(w=>[w.x,w.y,w.w,w.h,w.cell,w.site].join(':')),mixed=[...this.mixed].slice(-16);
  const text=windows.length||mixed.length?'v=1'+(windows.length?' windows='+windows.join(';'):'')+(mixed.length?' mixed='+mixed.join(','):''):'';
  if(text&&text!==this.kept){this.kept=text;this.keep(text);}
 }
 recall(text){
  const known=recalled(text);if(!known)return;
  this.kept=text;for(const s of known.mixed)this.mixed.add(s);
  for(const w of known.windows)if(this.windows.length<8&&!this.mixed.has(w.site)&&!this.windows.some(o=>o.site===w.site&&o.x===w.x&&o.y===w.y))this.windows.push(w);
  this.told(this.windows.map(windowLine));
 }
 choices(rows){
  const key=rows.map(g=>g.map(x=>x.ch+x.x+','+x.y).join('')).join('|');
  if(key===(this.menu?.key||''))return;
  this.menu=rows.length?{key}:null;
  this.offer(menuOf(this.view,rows.map(g=>({text:g.map(x=>x.ch).join(''),box:[g[0].x,g[0].y,g.at(-1).x+g.at(-1).w-g[0].x,Math.max(...g.map(x=>x.h))]}))));
 }
 reset(){this.glyphs.clear();this.flush();}
}
const windowLine=w=>'#alice window x='+w.x+' y='+w.y+' w='+w.w+' h='+w.h+' site='+w.site;
const recalledLines=text=>(recalled(text)?.windows||[]).map(windowLine);
/* the windows of an earlier start, null when the text is none of ours */
function recalled(text){
 const m=/^v=1(?: windows=((?:\d{1,4}:){5}[0-9a-f]{8}(?:;(?:\d{1,4}:){5}[0-9a-f]{8}){0,7}))?(?: mixed=([0-9a-f]{8}(?:,[0-9a-f]{8}){0,15}))?$/.exec(text||'');
 return m?{windows:(m[1]?.split(';')||[]).map(v=>{const p=v.split(':'),[x,y,w,h,cell]=p.map(Number);return {x,y,w,h,site:p[5],cell};}),mixed:m[2]?.split(',')||[]}:null;
}
/* one game process: whichever kind of record its observer sends */
class AliceReader{
 constructor(options){this.live=new AliceLive(options);this.page=new AlicePage(options);}
 feed(raw){this.live.feed(raw);this.page.feed(raw);}
 recall(text){this.page.recall(text);}
 reset(){this.live.reset();this.page.reset();}
}
module.exports={recalledLines,controlLines,screenLine,choicesOf,talkOf,choiceLines,viewOf,scriptOf,AliceLive,AlicePage,AliceReader};

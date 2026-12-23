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
const LOG=[['add',['ADVLogList_AddText'],f=>f.args.length===2&&string(f.args[0])&&whole(f.args[1])]];
const measure=f=>f.args.length===2&&whole(f.args[0])&&whole(f.args[1])&&(whole(f.ret)||f.ret===FLOAT);
function lineOf(kind,libs,wanted){
 for(const [name,fns] of libs){
  if(!/^[A-Za-z0-9_]{1,39}$/.test(name)||fns.length>99999)continue;
  const parts=[];
  for(const [role,names,fits] of wanted){
   const at=fns.findIndex(f=>names.includes(f.name)&&(fits||measure)(f));
   if(at<0)break;
   parts.push(role+'='+at+(fns[at].ret===FLOAT?'f':''));
  }
  if(parts.length===wanted.length)return '#alice '+kind+' '+name+' n='+fns.length+' '+parts.join(' ');
 }
 return '';
}
/* the games of 2004 to 2006: the libraries are DLLs under the game's DLL folder and export these by name */
const SACT=[['SP_TextDraw',f=>f.args.length===3&&whole(f.args[0])],['SP_TextClear',f=>f.args.length===1],['SP_Delete',f=>f.args.length===1],
 ['SP_GetTextPosX',f=>f.args.length===1],['SP_GetTextPosY',f=>f.args.length===1],['SP_GetPosX',f=>f.args.length===1],['SP_GetPosY',f=>f.args.length===1]];
const SACTLOG=[['AddString',f=>f.args.length===2&&whole(f.args[0])]];
function dllOf(kind,libs,wanted,dir){
 const fs=require('node:fs');
 for(const [name,fns] of libs){
  if(!/^[A-Za-z0-9_]{1,39}$/.test(name)||!wanted.every(([fn,fits])=>fns.some(f=>f.name===fn&&fits(f))))continue;
  if(fs.existsSync(path.join(dir,'DLL',name+'.dll')))return '#alice '+kind+' '+name+' n='+fns.length;
 }
 return '';
}
/* the control file's lines for the game whose exe is `exe`; [] when its .ain does not carry a pair of libraries the observer knows */
function controlLines(exe){
 if(typeof exe!=='string'||!exe)return [];
 let libs=null;
 try{libs=require('../services/original-engines/system4-hll.cjs').librariesOf(path.dirname(exe));}catch{}
 if(!libs)return [];
 const parts=lineOf('parts',libs,PARTS),log=lineOf('log',libs,LOG);
 if(parts&&log)return [parts,log];
 const sact=dllOf('sact',libs,SACT,path.dirname(exe)),said=dllOf('sactlog',libs,SACTLOG,path.dirname(exe));
 return sact&&said?[sact,said]:[];
}
function viewOf(exe){
 try{return require('../services/original-engines/system4-hll.cjs').viewOf(path.dirname(exe));}catch{return null;}
}

const HEAD='ToMe_DRAWRUN engine=alicesoft ev=';
const GLYPHS=/^g m=(\d{1,10}) hid=([01]) g=([\d:,-]{1,360}) text=([^\u0000-\u001f]{1,200})$/u;
const GONE=/^gone ids=([\d,]{1,400})$/;
const MSG=/^msg m=(\d{1,10}) win=(-?\d{1,6}) text=([^\u0000-\u001f]{0,400})$/u;
const blank=ch=>/^[\s　]$/u.test(ch);
/* One game process. emit(record) gets ToMe_CHARS lines; a piece is given out when every character of it is placed, or when
   the window stopped adding characters for `quiet` ms (a piece the record could not carry whole, a character the font left out) */
class AliceLive{
 constructor({view,emit,quiet=250,timers={set:setTimeout,clear:clearTimeout}}){
  this.view=Array.isArray(view)&&view.length===2&&view.every(v=>Number.isInteger(v)&&v>=320&&v<=8192)?view:null;
  this.emit=emit;this.quiet=quiet;this.timers=timers;
  this.parts=new Map();   // part -> {m,index,chars,x,y,w,h,text,hid}
  this.pieces=new Map();  // piece -> {line,want,sent,timer}
  this.line=0;
 }
 piece(m){
  let p=this.pieces.get(m);
  if(!p){p={line:++this.line,want:0,sent:'',timer:null};this.pieces.set(m,p);
   if(this.pieces.size>32){const [old,o]=this.pieces.entries().next().value;this.timers.clear(o.timer);this.pieces.delete(old);}}
  return p;
 }
 feed(raw){
  if(typeof raw!=='string'||raw.length>1000||!raw.startsWith(HEAD)||!this.view)return;
  const body=raw.slice(HEAD.length);
  let m;
  if((m=MSG.exec(body))){this.piece(Number(m[1])).want=[...m[3]].filter(ch=>!blank(ch)).length;return;}
  if((m=GLYPHS.exec(body))){
   const piece=Number(m[1]),hid=m[2]==='1',chars=[...m[4]];
   let at=0;
   for(const cell of m[3].split(',')){
    const v=cell.split(':').map(Number);
    if(v.length!==7||v.some(n=>!Number.isInteger(n))||v[2]<1||at+v[2]>chars.length)return;
    const [id,index,n,x,y,w,h]=v;
    const before=this.parts.get(id);
    this.parts.set(id,{m:piece,index,chars:n,x,y,w,h,text:chars.slice(at,at+n).join(''),hid});
    at+=n;
    if(before&&before.m!==piece)this.changed(before.m);
   }
   this.changed(piece);
   return;
  }
  if((m=GONE.exec(body))){
   const touched=new Set();
   for(const id of m[1].split(',').map(Number)){const p=this.parts.get(id);if(p){touched.add(p.m);this.parts.delete(id);}}
   for(const piece of touched)this.changed(piece);
   return;
  }
  if(/^hid v=[01]$/.test(body)){
   const hid=body.endsWith('1');
   for(const p of this.parts.values())p.hid=hid;
   for(const piece of new Set([...this.parts.values()].map(p=>p.m)))this.send(piece);
   return;
  }
  if(body.startsWith('reset'))this.reset();
 }
 glyphs(piece){return [...this.parts.values()].filter(p=>p.m===piece).sort((a,b)=>a.index-b.index);}
 changed(piece){
  const p=this.piece(piece),g=this.glyphs(piece);
  this.timers.clear(p.timer);p.timer=null;
  const drawn=g.reduce((n,x)=>n+x.chars,0);
  if(!g.length||(p.want&&drawn>=p.want))return this.send(piece);
  p.timer=this.timers.set(()=>{p.timer=null;this.send(piece);},this.quiet);
  p.timer?.unref?.();
 }
 send(piece){
  const p=this.pieces.get(piece);
  if(!p)return;
  this.timers.clear(p.timer);p.timer=null;
  const g=this.glyphs(piece),[sw,sh]=this.view,rects=[];
  let text='';
  for(const x of g){
   /* a part that carries several characters: its box in equal shares */
   for(let i=0;i<x.chars;i++)rects.push([Math.round(x.x+x.w*i/x.chars),x.y,Math.round(x.w/x.chars),x.h]);
   text+=x.text;
  }
  const hidden=g.length>0&&g.every(x=>x.hid);
  const key=text+'|'+hidden+'|'+rects.join(';');
  if(key===p.sent||(!text&&!p.sent))return;
  p.sent=key;
  this.emit(formatChars({engine:'alicesoft',line:p.line,sw,sh,hidden,rects,text}));
 }
 reset(){
  for(const [piece,p] of this.pieces){this.timers.clear(p.timer);p.timer=null;
   if(p.sent&&!p.sent.startsWith('|')){const [sw,sh]=this.view;this.emit(formatChars({engine:'alicesoft',line:p.line,sw,sh,hidden:false,rects:[],text:''}));}
   this.pieces.delete(piece);}
  this.parts.clear();
 }
}
module.exports={controlLines,viewOf,AliceLive};

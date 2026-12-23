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
/* System 3.x (SYSTEM35.EXE, System39.exe): the scenario is an archive <game>SA.ALD beside the exe; System4 keeps it in the .ain */
function system3(dir){
 try{return require('node:fs').readdirSync(dir).some(name=>/SA\.ALD$/i.test(name));}catch{return false;}
}
/* the control file's lines for the game whose exe is `exe`; [] when its .ain does not carry a pair of libraries the observer knows */
function controlLines(exe){
 if(typeof exe!=='string'||!exe)return [];
 if(system3(path.dirname(exe)))return ['#alice gdi System3 n=1'];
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
/* a quoted line is whole when its bracket is closed */
const closed=t=>/^[「『（(].*[」』）)]$/u.test(t);
/* One game process. A piece is one row; the pieces in the window together are the page, and the page is one line of the
   protocol. emit(record) gets its ToMe_CHARS line once every piece the script announced has all its characters, or when the
   window stopped adding characters for `quiet` ms (a piece the record could not carry whole, a character the font left out).
   say(text) gets the page's sentence once: at once when its quote is closed, else when the window has been still for `quiet` ms
   (the script hands the next row over only after the row before it) */
class AliceLive{
 constructor({view,emit,say=()=>{},quiet=250,timers={set:setTimeout,clear:clearTimeout}}){
  this.view=Array.isArray(view)&&view.length===2&&view.every(v=>Number.isInteger(v)&&v>=320&&v<=8192)?view:null;
  this.emit=emit;this.say=say;this.quiet=quiet;this.timers=timers;
  this.parts=new Map();   // part -> {m,index,chars,x,y,w,h,text,hid}
  this.pieces=new Map();  // piece -> how many characters it has to show
  this.page=null;         // what is in the window now: {first,line,sent,said}
  this.line=0;this.timer=null;this.telling=null;
 }
 feed(raw){
  if(typeof raw!=='string'||raw.length>1000||!raw.startsWith(HEAD)||!this.view)return;
  const body=raw.slice(HEAD.length);
  let m;
  if((m=MSG.exec(body))){
   this.pieces.set(Number(m[1]),[...m[3]].filter(ch=>!blank(ch)).length);
   if(this.pieces.size>64)this.pieces.delete(this.pieces.keys().next().value);
   return;
  }
  if((m=GLYPHS.exec(body))){
   const piece=Number(m[1]),hid=m[2]==='1',chars=[...m[4]];
   let at=0;
   for(const cell of m[3].split(',')){
    const v=cell.split(':').map(Number);
    if(v.length!==7||v.some(n=>!Number.isInteger(n))||v[2]<1||at+v[2]>chars.length)return;
    const [id,index,n,x,y,w,h]=v;
    this.parts.set(id,{m:piece,index,chars:n,x,y,w,h,text:chars.slice(at,at+n).join(''),hid});
    at+=n;
   }
   return this.changed();
  }
  if((m=GONE.exec(body))){
   let any=false;
   for(const id of m[1].split(',').map(Number))any=this.parts.delete(id)||any;
   if(any)this.changed();
   return;
  }
  if(/^hid v=[01]$/.test(body)){
   const hid=body.endsWith('1');
   for(const p of this.parts.values())p.hid=hid;
   return this.send();
  }
  if(body.startsWith('reset'))this.reset();
 }
 /* the pieces that have characters in the window, in the order the script gave them: one piece is one row of the sentence */
 rows(){
  const by=new Map();
  for(const p of this.parts.values()){if(!by.has(p.m))by.set(p.m,[]);by.get(p.m).push(p);}
  return [...by].sort((a,b)=>a[0]-b[0]).map(([m,g])=>({m,g:g.sort((a,b)=>a.index-b.index),drawn:g.reduce((n,x)=>n+x.chars,0)}));
 }
 changed(){
  this.timers.clear(this.timer);this.timer=null;
  const rows=this.rows();
  /* given out at once when every piece the script announced for this window has all its characters, or the window is empty */
  const waiting=rows.length>0&&[...this.pieces].some(([m,want])=>m>=rows[0].m&&want>0&&(rows.find(r=>r.m===m)?.drawn||0)<want);
  if(!waiting)return this.send();
  this.timer=this.timers.set(()=>{this.timer=null;this.send();},this.quiet);
  this.timer?.unref?.();
 }
 send(){
  this.timers.clear(this.timer);this.timer=null;
  const rows=this.rows(),[sw,sh]=this.view;
  const empty=line=>this.emit(formatChars({engine:'alicesoft',line,sw,sh,hidden:false,rects:[],text:''}));
  if(!rows.length||this.page&&this.page.first!==rows[0].m){if(this.page?.sent)empty(this.page.line);this.page=null;this.timers.clear(this.telling);this.telling=null;}
  if(!rows.length)return;
  const page=this.page||(this.page={first:rows[0].m,line:++this.line,sent:'',said:''});
  const rects=[],all=rows.flatMap(r=>r.g);
  /* a part that carries several characters: its box in equal shares */
  for(const x of all)for(let i=0;i<x.chars;i++)rects.push([Math.round(x.x+x.w*i/x.chars),x.y,Math.round(x.w/x.chars),x.h]);
  const text=rows.map(r=>r.g.map(x=>x.text).join('')).join('\n'),hidden=all.every(x=>x.hid);
  const key=text+'|'+hidden+'|'+rects.join(';');
  if(key===page.sent)return;
  page.sent=key;
  this.emit(formatChars({engine:'alicesoft',line:page.line,sw,sh,hidden,rects,text}));
  const whole=text.replace(/\n/g,'');
  this.timers.clear(this.telling);this.telling=null;
  if(whole===page.said)return;
  const tell=()=>{this.telling=null;page.said=whole;this.say(whole);};
  if(closed(whole))return tell();
  this.telling=this.timers.set(tell,this.quiet);
  this.telling?.unref?.();
 }
 reset(){this.parts.clear();this.pieces.clear();this.send();}
}
const CHARS=/^c hid=([01]) sw=(\d{3,4}) sh=(\d{3,4}) g=([\d:,-]{1,360}) text=([^\u0000-\u001f]{1,40})$/u;
/* System 3.x: the observer reports every character the game draws into its screen (ev=c) and when one is gone. The characters
   on screen are laid out here as the eye reads them: rows, a row cut where two windows stand side by side, rows stacked
   closer than a line apart are one block. A block is one line of the protocol; say(text) gets a block's text once the game
   stopped drawing for `quiet` ms. */
class AlicePage{
 constructor({emit,say=()=>{},quiet=150,timers={set:setTimeout,clear:clearTimeout}}){
  this.emit=emit;this.say=say;this.quiet=quiet;this.timers=timers;
  this.glyphs=new Map();  // id -> {id,x,y,w,h,ch,hid}
  this.blocks=new Map();  // first character's id -> {line,sent,said}
  this.view=null;this.line=0;this.timer=null;
 }
 feed(raw){
  if(typeof raw!=='string'||raw.length>1000||!raw.startsWith(HEAD))return;
  const body=raw.slice(HEAD.length);
  let m;
  if((m=CHARS.exec(body))){
   const cells=m[4].split(','),chars=[...m[5]];
   if(cells.length!==chars.length)return;
   const rows=cells.map(c=>c.split(':').map(Number));
   if(rows.some(v=>v.length!==5||v.some(n=>!Number.isInteger(n))||v[3]<1||v[4]<1))return;
   this.view=[Number(m[2]),Number(m[3])];
   rows.forEach(([id,x,y,w,h],i)=>this.glyphs.set(id,{id,x,y,w,h,ch:chars[i],hid:m[1]==='1'}));
   return this.touch();
  }
  if((m=GONE.exec(body))){
   let any=false;
   for(const id of m[1].split(',').map(Number))any=this.glyphs.delete(id)||any;
   if(any)this.touch();
   return;
  }
  if(/^hid v=[01]$/.test(body)){
   const hid=body.endsWith('1');
   for(const g of this.glyphs.values())g.hid=hid;
   return this.flush();
  }
  if(body.startsWith('reset'))this.reset();
 }
 touch(){
  this.timers.clear(this.timer);
  this.timer=this.timers.set(()=>{this.timer=null;this.flush();},this.quiet);
  this.timer?.unref?.();
 }
 layout(){
  /* a character drawn twice almost in one place (its shadow, a second stroke): the later one stands for both */
  const kept=[];
  for(const g of [...this.glyphs.values()].sort((a,b)=>b.id-a.id))
   if(!kept.some(k=>k.ch===g.ch&&Math.abs(k.x-g.x)<=k.w/3&&Math.abs(k.y-g.y)<=k.h/3))kept.push(g);
  kept.sort((a,b)=>a.y-b.y||a.x-b.x);
  const rows=[];
  for(const g of kept){const r=rows.find(r=>Math.abs(r.y-g.y)<=g.h/2);if(r)r.g.push(g);else rows.push({y:g.y,g:[g]});}
  const runs=[];
  for(const r of rows){
   r.g.sort((a,b)=>a.x-b.x);
   let run=null;
   for(const g of r.g){
    const last=run?.g.at(-1);
    if(!last||g.x-(last.x+last.w)>2*last.w){run={y:r.y,h:g.h,g:[]};runs.push(run);}
    run.g.push(g);run.h=Math.max(run.h,g.h);
   }
  }
  const blocks=[];
  for(const run of runs){
   const x0=run.g[0].x,x1=run.g.at(-1).x+run.g.at(-1).w;
   const b=blocks.find(b=>run.y-(b.y+b.h)<b.h&&run.y>b.y&&x0<b.x1&&b.x0<x1);
   if(b){b.runs.push(run);b.y=run.y;b.h=run.h;b.x0=Math.min(b.x0,x0);b.x1=Math.max(b.x1,x1);}
   else blocks.push({runs:[run],y:run.y,h:run.h,x0,x1});
  }
  return blocks;
 }
 flush(){
  this.timers.clear(this.timer);this.timer=null;
  if(!this.view)return;
  const [sw,sh]=this.view,seen=new Set();
  for(const b of this.layout()){
   const all=b.runs.flatMap(r=>r.g),key=Math.min(...all.map(g=>g.id));
   let k=this.blocks.get(key);
   if(!k){k={line:++this.line,sent:'',said:''};this.blocks.set(key,k);}
   seen.add(key);
   const text=b.runs.map(r=>r.g.map(g=>g.ch).join('')).join('\n'),rects=all.map(g=>[g.x,g.y,g.w,g.h]),hidden=all.every(g=>g.hid);
   const sent=text+'|'+hidden+'|'+rects.join(';');
   if(sent!==k.sent){k.sent=sent;this.emit(formatChars({engine:'alicesoft',line:k.line,sw,sh,hidden,rects,text}));}
   if(text!==k.said){k.said=text;this.say(text);}
  }
  for(const [key,k] of this.blocks)if(!seen.has(key)){this.blocks.delete(key);this.emit(formatChars({engine:'alicesoft',line:k.line,sw,sh,hidden:false,rects:[],text:''}));}
 }
 reset(){this.glyphs.clear();this.flush();}
}
/* one game process: whichever kind of record its observer sends */
class AliceReader{
 constructor(options){this.live=new AliceLive(options);this.page=new AlicePage(options);}
 feed(raw){this.live.feed(raw);this.page.feed(raw);}
 reset(){this.live.reset();this.page.reset();}
}
module.exports={controlLines,viewOf,AliceLive,AlicePage,AliceReader};

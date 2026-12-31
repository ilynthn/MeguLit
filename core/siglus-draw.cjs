// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* engine-draw, SiglusEngine (docs/engine-siglus-embed.md): the kernel side of native/megulithook/SiglusDraw.h. The hook
   reports every run the engine lays out, with its role, the original text and where it sits (hook-diagnostics.log,
   HookBridge 'hookEngineDraw' engine=siglus):
     ToMe_DRAWRUN engine=siglus run=N role=line|name|choice|system id=<layout>:<text area> n= x0= y0= x1= y1= size= color=
                                [rgb=] [ox= oy=] [hid=1] [gw=<px>x<count>,…] [ruby=…] text=
     ToMe_DRAWRUN engine=siglus clear id=<text area>                    a text area cleared for a new page
                                (a hidden dialogue run also says msg=<add_msg call> while the control file has body=1)
     ToMe_DRAWRUN engine=siglus restored id=<text area>                 body=1: the hide went off, its characters are the game's own again
     ToMe_DRAWRUN engine=siglus origin id=<text area> ox= oy=           where a text area sits on the game's screen
     ToMe_DRAWRUN engine=siglus origin gone id=<text area>              the name window left the screen with its name still in it
     ToMe_DRAWRUN engine=siglus sel id=<item> n= box=l,t,r,b ox= oy=    a choice item on screen (its click rect, its glyph origin)
     ToMe_DRAWRUN engine=siglus sel gone id=<item>
     ToMe_DRAWRUN engine=siglus late run=N ruby=…                       the reading of a run already told: the engine sets it once its base is typed
     ToMe_DRAWRUN engine=siglus window=0|1                              the window of the hidden dialogue was put away with its text in it, or is back
   A run the engine was told to leave undrawn (hid=1, draw.sourceHide) is MeguLit's to draw: this module turns such runs
   into rows on the game's screen (the canvas is Gameexe #SCREEN_SIZE) and hands them to the channels every engine shares:
     name     the name window, or a name written inside the message (one at a time; it goes with the page)
     choice   an item of mwnd.sel / selmsg: laid out into a temporary, so run and item meet by order and glyph count
              both as engine text rows (core/engine-text-rows.cjs, 'ToMe_ENGINE_TEXT engine=siglus ev=text role=name|choice
              id=name|sel.<item> x= y= size= canvas=<w>x<h> hidden=1 text=', 'ev=gone'), which places them as kind n / o
     system   a row of the backlog page: kind b, one box per character (docs/hide-layers.md, backlog channel), ids 920000000+;
              while any row is placed the backlog is open ('ToMe_ENGINE_LOG engine=siglus ev=open|close', core/engine-log.cjs)
   A run the engine drew itself (no hid) is never drawn a second time. Nothing here touches the game. */
const fs=require('node:fs'),path=require('node:path');
const Body=require('./engine-body.cjs');
const HEAD='ToMe_DRAWRUN engine=siglus ';
const num=(s,k)=>{const m=new RegExp('(?:^| )'+k+'=(-?\\d{1,7})(?= |$)').exec(s);return m?Number(m[1]):null;};
/* ruby=<first glyph>:<glyphs>:<reading>|… of a run */
function readings(f){const m=/(?:^| )ruby=([^ ]+)(?= |$)/.exec(f);return m?m[1].split('|').map(p=>/^(\d{1,3}):(\d{1,2}):(.+)$/u.exec(p)).filter(Boolean).map(p=>[Number(p[1]),Number(p[2]),p[3]]):[];}
function parse(line){
 const s=String(line||'');if(!s.startsWith(HEAD)||s.length>1000)return null;
 const b=s.slice(HEAD.length);let m;
 if((m=/^clear id=([0-9a-f]{1,8})$/.exec(b)))return {ev:'clear',area:m[1]};
 if((m=/^restored id=([0-9a-f]{1,8})$/.exec(b)))return {ev:'restored',area:m[1]};
 if((m=/^window=([01])$/.exec(b)))return {ev:'window',shown:m[1]==='1'};
 if((m=/^late run=(\d{1,10}) (ruby=[^ ]+)$/.exec(b)))return {ev:'ruby',run:Number(m[1]),ruby:readings(m[2])};
 if((m=/^origin id=([0-9a-f]{1,8}) ox=(-?\d{1,6}) oy=(-?\d{1,6})$/.exec(b)))return {ev:'origin',area:m[1],ox:Number(m[2]),oy:Number(m[3])};
 if((m=/^origin gone id=([0-9a-f]{1,8})$/.exec(b)))return {ev:'origingone',area:m[1]};
 if((m=/^sel gone id=([0-9a-f]{1,8})$/.exec(b)))return {ev:'selgone',item:m[1]};
 if((m=/^sel id=([0-9a-f]{1,8}) n=(\d{1,4}) box=(-?\d{1,6}),(-?\d{1,6}),(-?\d{1,6}),(-?\d{1,6}) ox=(-?\d{1,6}) oy=(-?\d{1,6})$/.exec(b)))
  return {ev:'sel',item:m[1],n:Number(m[2]),box:[3,4,5,6].map(i=>Number(m[i])),ox:Number(m[7]),oy:Number(m[8])};
 if((m=/^run=(\d{1,10}) role=(line|name|choice|system) id=(print|ruby|name|msgsel|selbtn|other):([0-9a-f]{1,8}) (.*?) text=(.*)$/s.exec(b))){
  const f=m[5],n=num(f,'n'),x0=num(f,'x0'),y0=num(f,'y0'),x1=num(f,'x1'),y1=num(f,'y1'),size=num(f,'size');
  if([n,x0,y0,x1,y1,size].some(v=>v===null)||n<1||size<1)return null;
  const gw=/(?:^| )gw=((?:-?\d{1,5}x\d{1,4})(?:,-?\d{1,5}x\d{1,4}){0,40})(?= |$)/.exec(f),ox=num(f,'ox'),oy=num(f,'oy'),rgb=/(?:^| )rgb=([0-9a-f]{6})(?= |$)/.exec(f);
  return {ev:'run',run:Number(m[1]),role:m[2],layout:m[3],area:m[4],n,x0,y0,x1,y1,size,hidden:/(?:^| )hid=1(?= |$)/.test(f),
   ...(Number(/(?:^| )msg=(\d{1,10})(?= |$)/.exec(f)?.[1])>0?{msg:Number(/(?:^| )msg=(\d{1,10})(?= |$)/.exec(f)[1])}:{}),ruby:readings(f),
   steps:gw?gw[1].split(',').flatMap(g=>{const [px,count]=g.split('x').map(Number);return Array(Math.min(count,400)).fill(px);}):[],
   ...(ox!==null&&oy!==null?{ox,oy}:{}),...(rgb?{color:rgb[1]}:{}),text:m[6]};
 }
 return null;
}
/* one box per character of a run, relative to its text area: x0 plus the advances before it; the last character (and a run
   whose advances were left out) takes the font size as its width */
function boxes(r){
 const chars=[...r.text].slice(0,r.n),out=[];let x=r.x0;
 const even=r.steps.length>=chars.length-1?null:(chars.length>1?(r.x1-r.x0-r.size)/(chars.length-1):r.size);
 chars.forEach((c,i)=>{const adv=i<chars.length-1?(even===null?r.steps[i]:even):r.size;out.push([x,r.y0,Math.max(1,Math.min(adv,r.size*2)||r.size),r.size]);x+=adv;});
 return out;
}
const shift=(rects,ox,oy)=>rects.map(r=>[r[0]+ox,r[1]+oy,r[2],r[3]]);
/* Gameexe #SCREEN_SIZE of the game folder ([w, h]), null when it cannot be read */
function canvasOf(dir){
 try{
  const K=require('../services/original-engines/siglus-key.cjs'),file=K.gameexeFile(dir);if(!file||fs.statSync(file).size>8<<20)return null;
  const buf=fs.readFileSync(file);let text='';
  if(buf.length>=16&&buf.readInt32LE(4)===0)text=K.gameexeText(buf,null);
  else for(const exe of K.exeCandidates(dir)){const key=K.exeKey(fs.readFileSync(exe));if(!key)continue;text=K.gameexeText(buf,key);if(text)break;}
  const m=/^[ \t]*#SCREEN_SIZE[ \t]*=[ \t]*(\d{3,5})[ \t]*,[ \t]*(\d{3,5})/m.exec(text);if(!m)return null;
  const w=Number(m[1]),h=Number(m[2]);return w>=320&&w<=8192&&h>=240&&h<=8192?[w,h]:null;
 }catch{return null;}
}
/* The tracker: feed(record) -> {engineText:<ToMe_ENGINE_TEXT line>} for a name or a choice (core/engine-text-rows.cjs places it), and
   messages for HookNative.glyphExtra ({state:'placed', id, kind:'b', text, rects, canvas} / {state:'gone', id}) for a backlog row. Backlog
   ids are 920000000 and up, apart from the font layer's, the Artemis layers' (900000000+) and the engine text rows' (910000000+). */
class SiglusTracker{
 constructor({canvas=null}={}){this.canvas=canvas;this.origins=new Map();this.next=1;this.ids=new Map();this.placed=new Map();this.rowsSent=new Map();this.logOpen=false;
  this.name=null;this.nameStale=false;this.choices=[];this.sels=new Map();this.rows=new Map();}
 idOf(key){let id=this.ids.get(key);if(!id){id=920000000+this.next++;this.ids.set(key,id);if(this.ids.size>512)this.ids.delete(this.ids.keys().next().value);}return id;}
 /* a name or a choice: an engine text row from the first character's box, the run's size; a backlog row: its own boxes (kind b) */
 put(out,key,kind,text,rects){if(!this.canvas||!rects.length)return;
  if(kind!=='b'){const flat=String(text).replace(/[\u0000-\u001f]/g,'').slice(0,200);if(!flat.trim())return this.drop(out,key);
   const row=SiglusTracker.rowId(key),line='ToMe_ENGINE_TEXT engine=siglus ev=text role='+(kind==='n'?'name':'choice')+' id='+row+' x='+Math.round(rects[0][0])+' y='+Math.round(rects[0][1])+' size='+Math.max(1,Math.min(999,Math.round(rects[0][3])))+' canvas='+this.canvas.join('x')+' hidden=1 text='+flat;
   if(this.rowsSent.get(row)===line)return;this.rowsSent.set(row,line);out.push({engineText:line});return;}
  const id=this.idOf(key),sig=JSON.stringify([kind,text,rects]);
  if(this.placed.get(id)===sig)return;this.placed.set(id,sig);out.push({type:'hookGlyphExtra',state:'placed',id,kind,text,rects,canvas:this.canvas.slice()});}
 drop(out,key){const row=SiglusTracker.rowId(key);if(row){if(row==='name')this.nameAway=false;if(this.rowsSent.delete(row))out.push({engineText:'ToMe_ENGINE_TEXT engine=siglus ev=gone id='+row});return;}
  const id=this.ids.get(key);if(id&&this.placed.delete(id))out.push({type:'hookGlyphExtra',state:'gone',id});}
 /* the engine text row id of a name or choice key ('name', 'sel:<item>'), null for a backlog row */
 static rowId(key){return key==='name'?'name':key.startsWith('sel:')?'sel.'+key.slice(4):null;}
 publishName(out){const n=this.name;if(!n)return;const o=n.ox!==undefined?n:this.origins.get(n.area);if(!o)return;this.put(out,'name','n',n.text,shift(boxes(n),o.ox,o.oy));}
 publishRows(out,area){const o=this.origins.get(area);for(const [key,r] of this.rows){if(r.area!==area)continue;const at=r.ox!==undefined?r:o;if(at)this.put(out,key,'b',r.text,shift(boxes(r),at.ox,at.oy));}}
 /* choice runs and choice items meet in order: the first item not yet matched takes the first run not yet matched with its glyph count */
 matchChoices(out){
  for(const [item,s] of this.sels){
   if(!s.run){const i=this.choices.findIndex(c=>!c.taken&&c.n===s.n);if(i<0)continue;this.choices[i].taken=true;s.run=this.choices[i];}
   this.put(out,'sel:'+item,'o',s.run.text,shift(boxes({...s.run,x0:0,y0:0,x1:s.run.x1-s.run.x0}),s.ox,s.oy));
  }
 }
 /* the backlog page is up while any of its rows is placed: said to core/engine-log.cjs (the reader's line goes away under it) */
 feed(m){const out=this.feedRecord(m),open=this.rows.size>0;if(open!==this.logOpen){this.logOpen=open;out.push({engineLog:'ToMe_ENGINE_LOG engine=siglus ev='+(open?'open':'close')});}return out;}
 feedRecord(m){
  const out=[];if(!m)return out;
  if(m.ev==='origin'){this.origins.set(m.area,{ox:m.ox,oy:m.oy});if(this.origins.size>64)this.origins.delete(this.origins.keys().next().value);
   if(this.name&&this.name.area===m.area){this.name.ox=undefined;this.name.oy=undefined;if(this.nameAway){this.nameAway=false;if(this.rowsSent.has('name'))out.push({engineText:'ToMe_ENGINE_TEXT engine=siglus ev=show id=name value=1'});}this.publishName(out);}
   for(const r of this.rows.values())if(r.area===m.area){r.ox=undefined;r.oy=undefined;}
   this.publishRows(out,m.area);return out;}
  /* the name window left the screen (a choice, the backlog, the menu) keeping its name: MeguLit's copy is switched off with it (the row's
     ev=show value=0) and on again when the window comes back */
  if(m.ev==='origingone'){this.origins.delete(m.area);if(this.name&&this.name.area===m.area){this.name.ox=undefined;this.name.oy=undefined;if(!this.nameAway&&this.rowsSent.has('name')){this.nameAway=true;out.push({engineText:'ToMe_ENGINE_TEXT engine=siglus ev=show id=name value=0'});}}return out;}
  if(m.ev==='clear'){
   /* a backlog entry cleared: its rows go; the message area cleared: the name of the page before is stale until this page names a speaker */
   let rows=false;for(const [key,r] of [...this.rows])if(r.area===m.area){rows=true;this.rows.delete(key);this.drop(out,key);}
   if(!rows)this.nameStale=true;
   if(this.name&&this.name.area===m.area){this.name=null;this.drop(out,'name');}
   return out;}
  if(m.ev==='sel'){const s=this.sels.get(m.item)||{};this.sels.set(m.item,{...s,n:m.n,box:m.box,ox:m.ox,oy:m.oy});this.matchChoices(out);return out;}
  if(m.ev==='selgone'){this.sels.delete(m.item);this.drop(out,'sel:'+m.item);if(!this.sels.size)this.choices=[];return out;}
  if(m.ev!=='run')return out;
  if(m.role==='name'){
   this.nameStale=false;
   if(!m.hidden){this.name=null;this.drop(out,'name');return out;}
   this.name={...m};this.publishName(out);return out;}
  if(m.role==='line'){if(this.nameStale&&m.layout==='print'){this.nameStale=false;this.name=null;this.drop(out,'name');}return out;}
  if(m.role==='choice'){
   if(!m.hidden||m.layout!=='msgsel')return out;
   /* a new set of choices starts when every item of the last set is gone or already has its run */
   if(this.choices.length&&this.choices.every(c=>c.taken)&&![...this.sels.values()].some(s=>!s.run))this.choices=this.choices.filter(c=>[...this.sels.values()].some(s=>s.run===c));
   this.choices.push({...m,taken:false});if(this.choices.length>32)this.choices.shift();this.matchChoices(out);return out;}
  if(m.role==='system'&&m.layout==='print'){
   const key='row:'+m.area+':'+m.y0;
   if(!m.hidden){if(this.rows.delete(key))this.drop(out,key);return out;}
   this.rows.set(key,{...m});if(this.rows.size>80){const old=this.rows.keys().next().value;this.rows.delete(old);this.drop(out,old);}
   this.publishRows(out,m.area);return out;}
  return out;
 }
 /* Do not clear sibling roles when just one switch is turned off. Also
    discard pending runs, so a later frame cannot bring back a retired row. */
 retain(mask){
  const out=[];
  if(!(mask&2)){this.name=null;this.nameStale=false;this.drop(out,'name');}
  if(!(mask&4)){
   for(const item of this.sels.keys())this.drop(out,'sel:'+item);
   this.sels.clear();this.choices=[];
  }
  if(!(mask&8)){
   for(const key of this.rows.keys())this.drop(out,key);
   this.rows.clear();
   if(this.logOpen){this.logOpen=false;out.push({engineLog:'ToMe_ENGINE_LOG engine=siglus ev=close'});}
  }
  return out;
 }
 /* every placed text taken back (the hide went off, another process) */
 reset(){const log=this.logOpen?[{engineLog:'ToMe_ENGINE_LOG engine=siglus ev=close'}]:[];this.logOpen=false;const out=log.concat([...this.placed.keys()].map(id=>({type:'hookGlyphExtra',state:'gone',id})),[...this.rowsSent.keys()].map(row=>({engineText:'ToMe_ENGINE_TEXT engine=siglus ev=gone id='+row})));this.placed.clear();this.rowsSent.clear();this.nameAway=false;this.name=null;this.choices=[];this.sels.clear();this.rows.clear();this.origins.clear();this.nameStale=false;return out;}
}
/* HookNative side: one tracker per bound game process, the canvas read once from the game folder */
function state(h){
 const pid=h.gamePid?.()||0,folder=h.profileInput?.folder||(h.profileInput?.exe?path.dirname(h.profileInput.exe):null);
 if(!h.siglusDraw||h.siglusDraw.pid!==pid||h.siglusDraw.folder!==folder){const canvas=folder?canvasOf(folder):null;h.siglusDraw={pid,folder,tracker:new SiglusTracker({canvas})};h.trace?.('siglus canvas '+(canvas?canvas.join('x'):'unknown'));}
 return h.siglusDraw;
}
/* whether a text left undrawn can be drawn in place for this game: its canvas (Gameexe #SCREEN_SIZE) was read */
function canPlace(h){return !!state(h).tracker.canvas;}
const send=(h,e)=>e.engineText?require('./engine-text-rows.cjs').receive(h,e.engineText):e.engineLog?require('./engine-log.cjs').receive(h,e.engineLog):h.glyphExtra(e);
/* draw.engineBody: the dialogue left undrawn, one line of the reader an add_msg call (msg=), at the text area's place on the game's
   screen. Its first run can come before the area's place is known (a window that is still opening): it waits for that record. */
function body(h,s,m){
 const canvas=s.tracker.canvas;
 if(!canvas||!Body.allowed(h))return;
 const place=(r,o)=>{const rects=shift(boxes(r),o.ox,o.oy);return [...r.text].slice(0,r.n).map((ch,i)=>({ch:ch>='\ue000'&&ch<'\uf900'||ch==='\ufffc'?'　':ch,rect:rects[i]}));};/* a picture character stays the game's */
 const put=(r,o)=>Body.add(h,{engine:'siglus',message:r.msg,canvas,cells:place(r,o),color:r.color,ruby:r.ruby});
 if(m.ev==='run'&&m.role==='line'&&m.layout==='print'&&m.hidden&&m.msg){
  /* the messages still waiting for the place of their area, and the last one */
  let one=s.bodyRuns?.at(-1);
  if(one?.msg!==m.msg)s.bodyRuns=[...(s.bodyRuns||[]).filter(b=>b.waits),one={msg:m.msg,area:m.area,runs:[],waits:false}].slice(-64);
  one.runs.push(m);
  const o=s.tracker.origins.get(m.area)||(m.ox!==undefined?m:null);
  if(o)put(m,o);else one.waits=true;
 }else if(m.ev==='ruby'){
  /* a reading set over a row that was told already */
  const one=s.bodyRuns?.at(-1),at=one?one.runs.findIndex(r=>r.run===m.run):-1;if(at<0)return;
  one.runs[at].ruby.push(...m.ruby);
  if(!one.waits)Body.readings(h,one.msg,one.runs.slice(0,at).reduce((n,r)=>n+[...r.text].slice(0,r.n).length,0),m.ruby);
 }else if(m.ev==='origin')for(const b of s.bodyRuns||[]){
  if(b.area!==m.area)continue;
  if(b.waits){b.waits=false;for(const r of b.runs)put(r,m);}
  else if(h.engineBody?.message?.key===b.msg)Body.move(h,b.runs.flatMap(r=>place(r,m)));
 }
}
function receive(h,line){
 const m=parse(line);if(!m)return;
 /* the window went with the page still in it: the reader's page goes and comes back with it */
 if(m.ev==='window'){Body.textWindow(h,'siglus',m.shown);return;}
 const s=state(h);
 // A replayed save can show the penultimate displayed line immediately
 // after a skip. Only a clear of the actual message buffer ends that page.
 if(m.role==='line'&&m.layout==='print')s.messageArea=m.area;
 if(m.ev==='clear'&&s.messageArea===m.area){s.messageArea=null;s.bodyRuns=null;Body.clear(h);h.pageText?.reset();}
 if(m.ev==='restored'){s.bodyRuns=null;Body.restored(h);return;}
 if(m.role==='name')s.said=m.text;else if(m.role==='line'&&m.layout==='print'&&s.turned)s.said='';/* a page that names nobody */
 if(m.ev==='run')s.turned=false;else if(m.ev==='clear'&&!s.messageArea)s.turned=true;
 for(const e of s.tracker.feed(m))send(h,e);
 body(h,s,m);
}
/* 銀色、遥か（银色，遥远）: the script names the player's own character ％Ｂ, the name typed in at the start (％Ａ is the family name). The engine puts the
   real one in the name window; the script's letters are no name, and the log said 「％B」 */
const TYPED=/[%％][A-ZＡ-Ｚ]/;
function speaker(h,name){return TYPED.test(name)?String(h.siglusDraw?.said||'').replace(/[【】]/g,'').trim():name;}
function retain(h,mask){
 if(!h.siglusDraw)return;
 for(const e of h.siglusDraw.tracker.retain(mask))send(h,e);
}
function reset(h){Body.reset(h);if(!h.siglusDraw)return;for(const e of h.siglusDraw.tracker.reset())send(h,e);h.siglusDraw=null;}
module.exports={parse,boxes,canvasOf,SiglusTracker,receive,retain,reset,canPlace,speaker};

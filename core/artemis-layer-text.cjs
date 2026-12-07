// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」; Artemis). The dialogue stream's write-back hides
   the line and nothing else: the speaker's name plate and the choice buttons are text layers of their own and stayed in the
   game's text.

   The engine's own tags say which layer a text is laid out in, where that layer is on the game's canvas and how tall its
   characters are (native/megulithook/ArtemisTags.h Places). For a layer this game's diff gives a role (draw.layerRoles) the
   hook hands the engine blanks while the dialogue line is hidden and says, through HookBridge 'hookArtemisText':
     ev=text role=name|choice|probe id=<layer> x= y= size= hidden=0|1 text=<the layer's text so far>
     ev=show id=<layer> value=0|1     a layer on its path was switched off or on (the menu, "hide window")
     ev=gone id=<layer>               the layer was removed, or its place is no longer known
   A text the engine was handed blanks for (hidden=1) and whose layers are switched on is drawn by the reader at the layer's
   place, through the channel the font layer's names and options already use (HookNative.glyphExtra -> OverlayPlacement.extras
   -> the reader's textPlaceExtra and the choice overlay). A text the engine drew itself (hidden=0: the hide is off, a skip) is
   never drawn a second time. The role probe is only written to the trace: that is how a game's layers are found.

   The place is canvas pixels; the canvas is the game's own [WINDOWS] WIDTH / HEIGHT (system.ini, loose or in its archives).
   Without a canvas no text is placed and the hook is told nothing: the roles are this game's diff, and a diff is only written
   for a game whose canvas was read. */
const fs=require('node:fs'),path=require('node:path');
const LINE=/^ToMe_ARTEMIS_TEXT ev=(?:(text) role=(name|choice|probe) id=([0-9A-Za-z._-]{1,23}) x=(-?\d{1,6}) y=(-?\d{1,6}) size=(\d{1,3}) hidden=([01]) text=([^\u0000-\u001f]{1,200})|(show) id=([0-9A-Za-z._-]{1,23}) value=([01])|(gone) id=([0-9A-Za-z._-]{1,23}))$/u;
function parse(line){
 const m=LINE.exec(String(line||''));if(!m)return null;
 if(m[1])return {ev:'text',role:m[2],id:m[3],x:Number(m[4]),y:Number(m[5]),size:Number(m[6]),hidden:m[7]==='1',text:m[8]};
 if(m[9])return {ev:'show',id:m[10],shown:m[11]==='1'};
 return {ev:'gone',id:m[13]};
}
/* [WINDOWS] WIDTH / HEIGHT of system.ini: the loose file first (the engine reads loose files before its archives), else the
   archive the engine reads last */
function canvasOf(ini){
 const windows=String(ini||'').split(/^\s*\[WINDOWS\]\s*$/im)[1]?.split(/^\s*\[/m)[0];if(!windows)return null;
 const value=key=>Number(new RegExp('^\\s*'+key+'\\s*=\\s*(\\d{3,5})\\s*(?:;[^\\n]*)?$','im').exec(windows)?.[1]);
 const w=value('WIDTH'),h=value('HEIGHT');
 return w>=320&&w<=8192&&h>=240&&h<=8192?[w,h]:null;
}
function canvas(dir){
 const limit=512*1024;
 try{
  const loose=path.join(dir,'system.ini');
  if(fs.existsSync(loose)&&fs.statSync(loose).size<=limit){const c=canvasOf(decode(fs.readFileSync(loose)));if(c)return c;}
  const {pfsList,pfsRead}=require('../services/original-engines/scenes.cjs'),{archives}=require('./artemis-language.cjs')._internal;
  for(const bundle of archives(dir).flatMap(group=>group.files).reverse()){
   const file=path.join(dir,bundle),index=pfsList(file);if(!index)continue;
   const entry=index.files.find(e=>e.name.replaceAll('\\','/').toLowerCase()==='system.ini');
   if(!entry||entry.size>limit)continue;
   const c=canvasOf(decode(pfsRead(file,entry,index.key)));if(c)return c;
  }
 }catch{}
 return null;
}
function decode(buffer){
 if(buffer.length>=3&&buffer[0]===0xef&&buffer[1]===0xbb&&buffer[2]===0xbf)return buffer.toString('utf8',3);
 const utf8=buffer.toString('utf8');
 return utf8.includes('\ufffd')?new TextDecoder('shift_jis').decode(buffer):utf8;
}
/* one box per character on the canvas: a character of the layer's size, half as wide when it is half-width */
const half=c=>{const p=c.codePointAt(0);return p<0x80||p>=0xff61&&p<=0xff9f;};
function boxes(t){
 let x=t.x;
 return [...t.text].map(c=>{const w=half(c)?t.size/2:t.size,r=[x,t.y,w,t.size];x+=w;return r;});
}
function state(h){return h.artemisLayerText??={texts:new Map(),ids:new Map(),next:1,placed:new Set(),canvas:undefined,folder:null};}
function canvasFor(h,S){
 const folder=h.profileInput?.folder||null;
 if(S.canvas===undefined||S.folder!==folder){S.folder=folder;S.canvas=folder?canvas(folder):null;h.trace?.('artemis canvas '+(S.canvas?S.canvas.join('x'):'unknown'));}
 return S.canvas;
}
/* the numeric id of a layer's text in the extras table: above the font layer's own ids, one per layer for this process */
function idOf(S,layer){let id=S.ids.get(layer);if(!id){id=900000000+S.next++;S.ids.set(layer,id);}return id;}
function publish(h,S,layer){
 const t=S.texts.get(layer),id=idOf(S,layer),c=canvasFor(h,S);
 const show=t&&t.role!=='probe'&&t.hidden&&t.shown&&c&&t.text.trim();
 if(!show){if(S.placed.delete(id))h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});return;}
 S.placed.add(id);
 h.glyphExtra({type:'hookGlyphExtra',state:'placed',id,kind:t.role==='name'?'n':'o',text:t.text,rects:boxes(t),canvas:c.slice()});
}
function receive(h,line){
 const m=parse(line);if(!m)return;
 const S=state(h);
 if(m.ev==='text'){
  if(m.role==='probe'){h.trace?.('artemis layer '+m.id+' at '+m.x+','+m.y+' size '+m.size+': '+m.text.slice(0,60));return;}
  const old=S.texts.get(m.id);
  S.texts.set(m.id,{role:m.role,x:m.x,y:m.y,size:m.size,hidden:m.hidden,text:m.text,shown:old?old.shown:true});
 }else if(m.ev==='show'){const t=S.texts.get(m.id);if(!t)return;t.shown=m.shown;}
 else S.texts.delete(m.id);
 publish(h,S,m.id);
}
/* the engine restarted its boot script, or another process is bound: no layer is left */
function reset(h){
 const S=h.artemisLayerText;if(!S)return;
 for(const id of S.placed)h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});
 h.artemisLayerText=null;
}
module.exports={receive,reset,parse,canvasOf,canvas,boxes};

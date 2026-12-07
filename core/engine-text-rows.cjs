// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). The dialogue stream's write-back hides the
   line and nothing else. An engine whose script commands say which row is the speaker's name and which rows are choice labels
   hands the engine blanks for them while the dialogue line is hidden and says, through HookBridge 'hookEngineText':
     ToMe_ENGINE_TEXT engine=<id> ev=text role=name|choice id=<n> x= y= size= [canvas=<w>x<h>] hidden=0|1 text=<the row>
     ToMe_ENGINE_TEXT engine=<id> ev=gone id=<n>
   x / y / size are pixels of the game's own canvas. A row the engine was handed blanks for (hidden=1) is drawn by the reader at
   that place, through the channel the font layer's names and options already use (HookNative.glyphExtra 'placed' ->
   OverlayPlacement.extras -> the reader's textPlaceExtra and the choice overlay). A row the engine drew itself (hidden=0: the
   hide is off, a skip) is never drawn a second time.

   Engines: cmvs (native/megulithook/CmvsMessage.h; the canvas is cmvs.cfg [WINDOW_RESOLVING] BASE=) and softpal
   (native/megulithook/PalMessage.h; the hook says the canvas, Pal.dll's own design size). Without a canvas no row is placed. */
const fs=require('node:fs'),path=require('node:path');
const LINE=/^ToMe_ENGINE_TEXT engine=([a-z0-9]{2,12}) ev=(?:(text) role=(name|choice) id=(\d{1,4}) x=(-?\d{1,5}) y=(-?\d{1,5}) size=(\d{1,3})(?: canvas=(\d{3,5})x(\d{3,5}))? hidden=([01]) text=([^\u0000-\u001f]{1,200})|(gone) id=(\d{1,4}))$/u;
function parse(line){
 const m=LINE.exec(String(line||''));if(!m)return null;
 if(m[2]){const w=Number(m[8]),h=Number(m[9]);return {engine:m[1],ev:'text',role:m[3],id:Number(m[4]),x:Number(m[5]),y:Number(m[6]),size:Number(m[7]),...(w>=320&&w<=8192&&h>=240&&h<=8192?{canvas:[w,h]}:{}),hidden:m[10]==='1',text:m[11]};}
 return {engine:m[1],ev:'gone',id:Number(m[13])};
}
/* cmvs.cfg, [WINDOW_RESOLVING] BASE=<w>,<h>: the size every script coordinate is written in */
function cmvsCanvasOf(cfg){
 const section=String(cfg||'').split(/^\s*\[WINDOW_RESOLVING\]\s*$/im)[1]?.split(/^\s*\[/m)[0];if(!section)return null;
 const m=/^\s*BASE\s*=\s*(\d{3,5})\s*,\s*(\d{3,5})\s*$/im.exec(section);if(!m)return null;
 const w=Number(m[1]),h=Number(m[2]);
 return w>=320&&w<=8192&&h>=240&&h<=8192?[w,h]:null;
}
const CANVAS={cmvs(dir){const file=path.join(dir,'cmvs.cfg');if(!fs.existsSync(file)||fs.statSync(file).size>256*1024)return null;return cmvsCanvasOf(fs.readFileSync(file,'latin1'));}};
function canvas(engine,dir){try{return CANVAS[engine]?.(dir)||null;}catch{return null;}}
/* one box per character on the canvas: a character of the row's size, half as wide when it is half-width */
const half=c=>{const p=c.codePointAt(0);return p<0x80||p>=0xff61&&p<=0xff9f;};
function boxes(t){let x=t.x;return [...t.text].map(c=>{const w=half(c)?t.size/2:t.size,r=[x,t.y,w,t.size];x+=w;return r;});}
function state(h){return h.engineTextRows??={placed:new Set(),canvas:new Map(),folder:null};}
function canvasFor(h,S,engine){
 const folder=h.profileInput?.folder||null;
 if(S.folder!==folder){S.folder=folder;S.canvas.clear();}
 if(!S.canvas.has(engine)){const c=folder?canvas(engine,folder):null;S.canvas.set(engine,c);h.trace?.(engine+' canvas '+(c?c.join('x'):'unknown'));}
 return S.canvas.get(engine);
}
/* the id of a row in the extras table: above the font layer's own ids and the Artemis layers (900000000+) */
const idOf=m=>910000000+m.id;
function receive(h,line){
 const m=parse(line);if(!m)return;
 const S=state(h),id=idOf(m),c=m.ev==='text'&&m.hidden?m.canvas||canvasFor(h,S,m.engine):null;
 if(c&&m.text.trim()){
  S.placed.add(id);
  h.glyphExtra({type:'hookGlyphExtra',state:'placed',id,kind:m.role==='name'?'n':'o',text:m.text,rects:boxes(m),canvas:c.slice()});
 }else if(S.placed.delete(id))h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});
}
/* another process is bound: no row is left */
function reset(h){
 const S=h.engineTextRows;if(!S)return;
 for(const id of S.placed)h.glyphExtra({type:'hookGlyphExtra',state:'gone',id});
 h.engineTextRows=null;
}
module.exports={receive,reset,parse,cmvsCanvasOf,canvas,boxes};

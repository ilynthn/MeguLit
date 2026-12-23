// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.engineBody: the dialogue an engine's own text layout left undrawn, drawn by the reader where the engine put it, for a game
   nobody calibrated. The engine side (native/megulithook/SiglusDraw.h, BgiDraw.h, MajiroDraw.h, MagesDraw.h) knows each character
   and its place on the game's canvas; this module makes one ToMe_CHARS record a message of it and reports the page's end:
     - one message (what the game shows up to a click wait) is one line; its rows may come one record after another,
     - a page keeps its messages until the engine clears it (a full screen text page shows several paragraphs together), then the
       last line is sent once more, empty and not hidden (page.reportClear).
   Nothing here touches the game, and nothing goes out while MeguLit does not hide the game's text. */
const {formatChars}=require('./text-paths.cjs');
const ENGINES=new Set(['siglus','bgi','majiro','mages']);
const MAX_CELLS=2000;
/* the profile asks for it: the engine's dialogue left undrawn at the source, its places reported */
function asked(profile){const d=profile?.draw;return ENGINES.has(profile?.engine)&&d?.engineBody===true&&(d.sourceHide&1)===1;}
const allowed=h=>asked(h.profile)&&h.hidingWanted===true;
const state=h=>h.engineBody||(h.engineBody={line:0,message:null,shown:null});
/* cells = [{ch, rect:[x,y,w,h]}] of `message` (any key that names it), on a canvas [w,h]; more cells of the same message go on it.
   ruby = [[first cell, cells, reading]] the game sets over them */
function add(h,{engine,message,canvas,cells,color,ruby=[]}){
 if(!allowed(h)||engine!==h.profile.engine||!Array.isArray(canvas)||!cells.length)return;
 const s=state(h);
 if(!s.message||s.message.key!==message)s.message={key:message,line:++s.line,cells:[],ruby:[]};
 const m=s.message;
 if(m.cells.length+cells.length>MAX_CELLS)return;
 m.ruby.push(...ruby.map(([at,n,reading])=>[at+m.cells.length,n,reading]));
 m.cells.push(...cells);m.canvas=canvas;m.color=color||m.color;
 publish(h);
}
/* the message's places are said again (its text window moved) */
function move(h,cells){const m=h.engineBody?.message;if(!m||!allowed(h)||cells.length!==m.cells.length)return;m.cells=cells;publish(h);}
function publish(h){
 const s=state(h),m=s.message,text=m.cells.map(c=>c.ch).join('');
 if(!text.trim())return;
 const line={engine:h.profile.engine,line:m.line,hidden:true,sw:m.canvas[0],sh:m.canvas[1],rects:m.cells.map(c=>c.rect),color:m.color,text};
 let record;
 try{record=formatChars({...line,ruby:m.ruby});}catch{record=formatChars(line);}/* a reading the record cannot carry: the line goes without */
 if(m.sent===record)return;
 m.sent=record;s.shown={engine:line.engine,line:m.line,hidden:false,sw:line.sw,sh:line.sh,rects:[],text:''};h.charRects(record);
}
/* the engine cleared the page */
function clear(h){
 const s=h.engineBody;if(!s)return;
 const shown=s.shown;s.message=null;s.shown=null;
 if(shown)h.charRects(formatChars(shown));
}
function reset(h){h.engineBody=null;}
module.exports={ENGINES,asked,allowed,add,move,clear,reset};

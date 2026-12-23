// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.engineBody: the dialogue an engine's own text layout left undrawn, drawn by the reader where the engine put it, for a game
   nobody calibrated. The engine side (native/megulithook/SiglusDraw.h, BgiDraw.h, MajiroDraw.h, MagesDraw.h) knows each character
   and its place on the game's canvas; this module makes one ToMe_CHARS record a message of it and reports the page's end:
     - one message (what the game shows up to a click wait) is one line; its rows may come one record after another,
     - a page keeps its messages until the engine clears it (a full screen text page shows several paragraphs together), then the
       last line is sent once more, empty and not hidden (page.reportClear).
   Nothing here touches the game, and nothing goes out while MeguLit does not hide the game's text.
   BGI, Majiro and MAGES say it in one record format (HookBridge EngineInfo 'hookEngineDraw'; the readings of a message come first):
     ToMe_DRAWRUN engine=<e> ruby=<message> at=<first character> n=<characters> text=<reading>
     ToMe_DRAWRUN engine=<e> body=<message> at=<characters before this record> canvas=<w>,<h> size=<h> color=<aarrggbb|-: not known>
       pen=<x,y,w;...> text=<one character a pen>
     ToMe_DRAWRUN engine=<e> typing=<message> at= ...   like body=, for characters still being typed: painted, never read as a line
     ToMe_DRAWRUN engine=<e> cleared=<message>
     ToMe_DRAWRUN engine=<e> ready                      the text layout of this build was found: the places come from the engine */
const {formatChars}=require('./text-paths.cjs');
const ENGINES=new Set(['siglus','bgi','majiro','mages','reallive','softpal','advhd','fvp']);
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
/* characters of a message the game is still typing: a prefix for painting only, under the number the whole line will have. It must never
   enter recognition, translation or history */
function typing(h,m){
 const s=state(h);
 if(!m.at)s.typing={key:m.typing,cells:[]};
 const t=s.typing;
 if(!t||t.key!==m.typing||t.cells.length!==m.at||m.at+m.cells.length>MAX_CELLS)return;
 t.cells.push(...m.cells);
 h.emit({type:'hookCharRects',engine:m.engine,line:s.message?.key===m.typing?s.message.line:s.line+1,hidden:true,typing:true,sw:m.canvas[0],sh:m.canvas[1],viewport:[0,0,0,0],rects:t.cells.map(c=>c.rect),color:m.color,text:t.cells.map(c=>c.ch).join('')});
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
/* -> {ruby|body|cleared: <message>, ...}, null for anything else */
function parse(line){
 const s=String(line||'');let m;
 if(s.length>1000)return null;
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) cleared=(\d{1,10})$/.exec(s)))return {engine:m[1],cleared:Number(m[2])};
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) ruby=(\d{1,10}) at=(\d{1,4}) n=(\d{1,2}) text=(.+)$/u.exec(s)))return {engine:m[1],ruby:Number(m[2]),at:Number(m[3]),n:Number(m[4]),text:m[5]};
 if((m=/^ToMe_DRAWRUN engine=([a-z]+) ready$/.exec(s)))return {engine:m[1],ready:true};
 m=/^ToMe_DRAWRUN engine=([a-z]+) (body|typing)=(\d{1,10}) at=(\d{1,4}) canvas=(\d{3,4}),(\d{3,4}) size=(\d{1,3}) color=(?:-|[0-9a-f]{2}([0-9a-f]{6})) pen=([-\d,;]+) text=(.*)$/u.exec(s);
 if(!m)return null;
 const pens=m[9].split(';').map(p=>p.split(',').map(Number)),chars=[...m[10]],size=Number(m[7]);
 if(pens.length!==chars.length||!size||pens.some(p=>p.length!==3||!p.every(Number.isFinite)||p[2]<0))return null;
 /* a glyph's picture can be wider than its step (an outline, a shadow): the next character on the row starts where the engine put it */
 const cells=pens.map(([x,y,w],i)=>{const next=pens[i+1],step=next&&next[1]===y&&next[0]>x?next[0]-x:w;return {ch:chars[i],rect:[x,y,Math.max(1,Math.min(w||step,step)),size]};});
 return {engine:m[1],[m[2]]:Number(m[3]),at:Number(m[4]),canvas:[Number(m[5]),Number(m[6])],color:m[8],cells};
}
function receive(h,line){
 const m=parse(line);if(!m||m.engine!==h.profile?.engine)return;
 if(m.ready){h.layoutNotNeeded?.('engine');return;}/* nothing to calibrate before the hide (core/hook-native.cjs, a game without a place of its own) */
 if(m.cleared!==undefined){clear(h);return;}
 if(!allowed(h))return;
 if(m.typing!==undefined){typing(h,m);return;}
 const s=state(h);
 if(m.ruby!==undefined){if(s.readings?.message!==m.ruby)s.readings={message:m.ruby,list:[]};if(s.readings.list.length<200)s.readings.list.push([m.at,m.n,m.text]);return;}
 /* a record that was lost would shift every reading after it: the message goes on only where the last record ended */
 if(m.at!==(s.message?.key===m.body?s.message.cells.length:0))return;
 const list=s.readings?.message===m.body?s.readings.list:[];
 add(h,{engine:m.engine,message:m.body,canvas:m.canvas,cells:m.cells,color:m.color,ruby:list.filter(r=>r[0]>=m.at&&r[0]<m.at+m.cells.length).map(r=>[r[0]-m.at,r[1],r[2]])});
}
module.exports={parse,receive,ENGINES,asked,allowed,add,move,clear,reset};

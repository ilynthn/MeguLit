// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* CatSystem2, a game nobody calibrated (draw.cs2Plane; native/megulithook/CS2Plane.h): the line is read, and handed over blank, where
   the message window's text plane is given it. This is what the control file asks the hook for, where the hidden line is drawn, and
   what happens when a build does not work that way. */
const Profiles=require('./profiles/index.cjs');
const OFF='ToMe_DRAWRUN engine=cs2 plane=off';
const isOff=h=>!!h.cs2PlaneOff&&h.cs2PlaneOff===h.identity;
/* The hook hides the line ahead of any answer. With another stream picked by hand the reader never gets it, so the plane is left alone */
function drawn(h,p){
 if(p?.draw?.cs2Plane!==true)return p;
 const picked=h.manualThread&&(h.state?.hookThreads||[]).find(t=>t.id===h.manualThread);
 return isOff(h)||picked&&picked.name!=='EmbedCS2Plane'?Profiles.apply(p,{draw:{cs2Plane:false}},'cs2-plane-off'):p;
}
/* no text plane of a known shape, or the script's lines reach none: the run's profile is made without the uncalibrated layer, and the
   script stream is the dialogue, as before it */
function receive(h,raw){
 if(raw!==OFF||h.profile?.draw?.cs2Plane!==true||!h.identity||isOff(h))return;
 h.cs2PlaneOff=h.identity;
 h.trace?.('cs2 plane off: this build does not show its lines where they are read');
 h.runFact?.(h.identity,'advice',false);
}
/* The engine draws nothing of a hidden line, so nothing reports its characters: the window's own data (its box, text size, row gap and
   right margin: services/original-engines/catsystem2-window.cjs) says where they would stand, and the reader draws them there.
   A line that would run out of the picture, or a window whose data gives no text size, stays in the reader's own box */
function place(h,text=h.lastSource){
 const area=h.profile?.placement?.dialogueArea,font=area?.font;
 if(!font||h.hidingWanted!==true||typeof text!=='string'||!text.trim()||drawn(h,h.profile).draw?.cs2Plane!==true)return;
 const L=require('./layout-calibrate.cjs'),chars=[],rows=[];
 for(const c of text)if(c==='\n')rows.push(chars.length);else if(c!=='\r')chars.push(c);
 const right=area.w-font.right,got=L.place({em:font.size,origin:[area.x,area.y+font.size/2],spacing:0,linePitch:font.pitch,width:[right,right],startRule:'pull'},
  chars.join(''),L.estimateAdvances(chars.join(''),font.size),rows);
 if(!got.cells)return;
 const seen=chars.map((c,i)=>[c,got.cells[i]]).filter(([c])=>c.trim()),[sw,sh]=area.client;
 if(!seen.length||seen.at(-1)[1].y+font.size>sh)return;
 h.emit({type:'hookCharRects',engine:'cs2',line:h.state.hookSequence|0,text:seen.map(s=>s[0]).join(''),rects:seen.map(([,c])=>[c.x,c.y,c.w,c.h]),sw,sh,viewport:[0,0,0,0],hidden:true,at:h.now()});
}
/* the hide switched on again: a line that came while it was off has no place yet */
function sync(h){const on=h.hidingWanted===true,was=h.cs2Hiding;h.cs2Hiding=on;if(on&&was===false)place(h);}
module.exports={drawn,receive,isOff,place,sync,OFF};

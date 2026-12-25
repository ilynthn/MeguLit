// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A message, a name plate, a button face and a row of history can all be
// drawn by the same string function. Only a version with measured surfaces
// can opt in to moving any one of them.
function rect(draw,k,n){
 const t=draw?.engineTable;
 const ints=(v,len)=>Array.isArray(v)&&v.length===len&&v.every(x=>Number.isInteger(x)&&x>=0&&x<=8192);
 if(t?.engine!=='majiro'||(t.centered!==undefined&&t.centered!==1)||!ints(t.canvas,2)||!ints(t[k],n))return false;
 const [w,h]=t.canvas,[x,y,width,height,size]=t[k];
 return w>=320&&h>=240&&size>=8&&size<=96&&size<=height&&width>=size&&x+width<=w&&y+height<=h;
}
function nameLayout(draw){return rect(draw,'nameRect',5);}
function choiceLayout(draw){
 if(!rect(draw,'choiceRect',6))return false;
 const {canvas,choiceRect,choiceInks}=draw.engineTable,[,y,,height,,count]=choiceRect;
 return count>0&&count<=12&&y+height*count<=canvas[1]&&Array.isArray(choiceInks)&&choiceInks.length===2&&
  choiceInks[0]!==choiceInks[1]&&choiceInks.every(x=>Number.isInteger(x)&&x>=0&&x<=0xffffff);
}
function logLayout(draw){
 if(!rect(draw,'logRect',6))return false;
 const [,,,height,size,pitch]=draw.engineTable.logRect;
 return pitch>=size&&pitch<=size*2&&Math.ceil(height/pitch)<=48;
}
function roleMask(draw){
 return (draw?.majiroMessage===true&&logLayout(draw)?1:0)|(draw?.majiroName===true&&nameLayout(draw)?2:0)|
  (draw?.majiroChoice===true&&choiceLayout(draw)?4:0)|(draw?.majiroBacklog===true&&logLayout(draw)?8:0);
}
function combinedMessage(draw,stream){
 // SpecialHookMajiro calls MajiroMessage::Piece on the old stream only.
 // Active measured rows handle NameDisplay first even with #names off.
 return stream==='Majiro'&&draw?.majiroMessage===true&&!(nameLayout(draw)&&(roleMask(draw)&~2));
}
module.exports={engine:'majiro',nameLayout,choiceLayout,logLayout,roleMask,combinedMessage,settings:{source:{scriptSemantics:true}},
 windowKeepsPage:true,/* a page that was read is cleared before the text window is put away: what stands on it then is the line, and comes back with it (MajiroBody.h Window) */
 bodyStream:'Majiro',/* the string draw: hooked from the start in the old engine, in the later builds (Majiro2) once the layer is asked for */
 /* no seed and no calibration: the message's own pieces are drawn as blanks of the same width and the engine says where each
    character goes (native/megulithook/MajiroBody.h); the speaker, the options and the history stay the game's */
 uncalibrated:{draw:{sourceHide:1,lookFromPicture:true,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,newestWaits:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false}}};

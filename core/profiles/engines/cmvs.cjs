// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// The script can reuse an object for menus. A history page needs its own
// canvas, text area, font, line pitch and vertical slots on this exact build.
function logLayout(draw){
 const t=draw?.engineTable;
 if(t?.engine!=='cmvs'||!Number.isInteger(t.logObject)||t.logObject<0||t.logObject>11)return false;
 const tuple=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=8192);
 if(!tuple(t.logRect,4)||!tuple(t.logGrid,6))return false;
 const [w,h,x,width]=t.logRect,[size,step,top,gap,count,shortOffset]=t.logGrid;
 return w>=320&&h>=240&&width>=size&&Math.floor(width/size)<=64&&x+width<=w&&size>=8&&size<=96&&step>=size&&step<=2*size&&
  gap>=step&&shortOffset<size&&count>=1&&count<=12&&top+(count-1)*gap+shortOffset+size<=h;
}
function choiceLayout(draw){
 const id=draw?.cmvsChoiceText;
 return Number.isInteger(id)&&id>=0&&id<=11;
}
module.exports={
 logLayout,choiceLayout,
 engine:'cmvs',
 // Dialogue can move between boxes that draw small spacers and frame tiles alongside the text.
 // アオイトリ: one context of the dialogue hook sends only newly drawn glyphs; its sibling sends the whole line.
 settings:{hide:{gpuBodyRecheck:true},source:{firstGlyphSiblings:true,scriptSemantics:true}},
 bodyStream:'MeguLitBody',/* the message window's own text object; the name, options and the backlog are never in it */
 /* no seed and no calibration, and the engine side knows this build's text objects (native/megulithook/CmvsBody.h, 32-bit,
    docs/engine-cmvs-embed.md): the line, the name and the options stay unpainted and the engine says where each character stands. Any other build
    keeps what it had. engineAlone: as in malie.cjs */
 uncalibratedReady:{draw:{sourceHide:3,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  input:{choicesToGame:true},
  hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true,awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
};

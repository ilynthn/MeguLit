// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (S59, S64: options without readings and translation) options the game paints itself, in a game nobody calibrated: no text stream
   has them, no script names them and the engine side does not report them. MeguLit then looks at the game's picture (native/PageLocator.cs Look:
   what stands apart above the dialogue, on one middle or one row, in letters of one size) and reads the words off it with the reader that
   ships with it. The options stay the game's; the reader adds readings and translation (drawn).
   It looks at most once a line, and only while the player stays:
     - a line has been up for a while: options can come with the line still there. What already stood there for an earlier line is no option;
     - the player's click brought no line, or the page was emptied and none followed (HookNative.lookForChoice). */
const LINE=1500,INPUT=1200;
const body=()=>require('./engine-body.cjs');
/* where the dialogue and the name plate over it begin, as a part of the picture's height: options stand above. 0: not known */
function bottom(h){
 const b=h.engineBody?.begins;return b?Math.max(0,(b.top-b.size*2.2)/b.height):0;
}
function wanted(h){
 return body().allowed(h)&&!h.engineOptions&&!h.engineTextRows?.options&&!h.skipKey&&!h.skipBurst?.held&&
  !(h.state?.hookChoices&&!h.choiceLooked)&&typeof h.lookChoices==='function'&&bottom(h)>.15;
}
function look(h,line,emptied=false){
 clearTimeout(h.choiceLookTimer);
 if(!wanted(h))return false;
 h.trace?.('choice look '+(line?'line':emptied?'page':'input'));h.lookChoices(bottom(h),line,emptied);return true;
}
function later(h,line){
 clearTimeout(h.choiceLookTimer);if(!body().asked(h.profile))return;
 /* the click may have picked one: what stood beside the options goes with the click, not 1.2 s later over the next picture. Still there: the look brings it back */
 if(!line&&h.choiceLooked&&h.state?.hookChoices)h.clearChoices('the player picked');
 h.choiceLookTimer=setTimeout(()=>look(h,line),line?LINE:INPUT);h.choiceLookTimer.unref?.();
}
/* what the look found (HookNative.choiceBoxes). true: handled here */
function found(h,m){
 const items=Array.isArray(m.items)?m.items:[];
 h.trace?.('choice look '+String(m.status||'')+' '+JSON.stringify(items.map(i=>i.text)));
 if(items.length<2){
  if(h.choiceLooked&&h.state?.hookChoices)h.clearChoices('choices no longer on screen');
  else if(h.choiceSearch?.round<2)h.lookForChoice(h.choiceSearch.round+1);
  return;
 }
 if(!wanted(h))return;
 h.choiceSearch=null;h.choiceOptions=h.choiceDisplayOptions=items.map(i=>String(i.text));h.choiceScriptItems=null;h.choice??=h.newChoiceCapture();
 h.choiceBoxes({...m,look:false,missed:[],drawn:true});h.choiceLooked=true;
}
/* the plates the look saw (native/PageLocator.cs Plates): each option's own box, so its translation is laid out inside it (item.row in
   web/reader/modules/choice-overlay.js). Only where nobody calibrated the options; all of them have one, or none is told */
function plates(h,m){
 const P=Array.isArray(m.plates)?m.plates:[],items=Array.isArray(m.items)?m.items:[];if(!P.length||!body().asked(h.profile))return m;
 const rows=items.map(i=>P.find(p=>(i.y0+i.y1)/2>p[1]&&(i.y0+i.y1)/2<p[3]&&i.x0>=p[0]&&i.x1<=p[2]));
 return rows.every(Boolean)?{...m,items:items.map((i,n)=>({...i,row:rows[n]}))}:m;
}
module.exports={look,later,found,bottom,plates};

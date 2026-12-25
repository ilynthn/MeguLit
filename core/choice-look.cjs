// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (S59, S64: options without readings and translation) options the game paints itself, in a game nobody calibrated: no text stream
   has them, no script names them and the engine side does not report them. MeguLit then looks at the game's picture (native/PageLocator.cs Look:
   what stands apart above the dialogue, on one middle or one row, in letters of one size) and reads the words off it with the reader that
   ships with it. The options stay the game's; the reader adds readings and translation (drawn).
   From these on the picture is watched until the next line (native Moment: a few small samples a second, read only when it is another
   picture and stands still), so options are found when they come up, also after a while or once a menu over them is closed:
     - a line is up: options can come with the line still there. What already stood there for an earlier line is no option;
     - the player clicked, or the page was emptied and no line followed (HookNative.lookForChoice).
   A save loaded right at its options has had no line at all: then the whole picture is looked at (unread). */
const LINE=300,INPUT=100;
const body=()=>require('./engine-body.cjs');
/* where the dialogue and the name plate over it begin, as a part of the picture's height: options stand above. 0: not known */
function bottom(h){
 const b=h.engineBody?.begins;return b?Math.max(0,(b.top-b.size*2.2)/b.height):1;
}
function wanted(h){
 return body().allowed(h)&&!h.engineOptions&&!h.engineTextRows?.options&&!h.skipKey&&!h.skipBurst?.held&&
  !(h.state?.hookChoices&&!h.choiceLooked)&&typeof h.lookChoices==='function'&&bottom(h)>.15;
}
function look(h,line,emptied=false){
 clearTimeout(h.choiceLookTimer);
 if(!wanted(h))return false;
 h.choiceLookId=(h.choiceLookId||0)+1;h.trace?.('choice look '+(line?'line':emptied?'page':'input'));h.lookChoices(bottom(h),line,emptied,h.choiceLookId);return true;
}
function later(h,line){
 clearTimeout(h.choiceLookTimer);if(!body().asked(h.profile))return;
 /* the click may have picked one: what stood beside the options goes with the click, not 1.2 s later over the next picture. Still there: the look brings it back */
 if(!line&&h.choiceLooked&&h.state?.hookChoices)h.clearChoices('the player picked');
 if(line)h.choiceLookId=(h.choiceLookId||0)+1;/* what is still being read is about the page before */
 h.choiceLookTimer=setTimeout(()=>look(h,line),line?LINE:INPUT);h.choiceLookTimer.unref?.();
}
/* no line yet in this game: a title screen or a save list is as likely as options */
const unread=h=>!h.engineBody?.begins;
const MENU=/^(はじめから|始めから|最初から|つづきから|続きから|ゲーム(開始|終了|を(始|終).*)|スタート|ロード|セーブ|コンフィグ|設定|環境設定|システム設定|オプション|ギャラリー|CG鑑賞|音楽鑑賞|回想(モード|シーン)?|シーン(回想|鑑賞)|(おまけ|エクストラ|アルバム|ミュージック)|終了(する)?|タイトル(へ|に戻る)?|クイック(セーブ|ロード)|戻る)$/;
/* the script's own words for the options read off the picture: one of its groups has as many, and half of them or more read the same */
function scripted(h,items){
 const flat=x=>String(x||'').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,''),read=items.map(i=>flat(i.text));
 for(const g of h.scriptSync?.groups||[]){
  if(g.partial||g.options?.length!==items.length)continue;const left=g.options.map(o=>flat(o.text)),at=read.map(t=>{const i=t?left.indexOf(t):-1;if(i>=0)left[i]=null;return i;});
  if(at.filter(i=>i>=0).length*2<items.length)continue;
  const rest=left.flatMap((t,i)=>t===null?[]:[i]);return items.map((it,n)=>({...it,text:g.options[at[n]>=0?at[n]:rest.shift()].text}));
 }
 return null;
}
/* what the look found (HookNative.choiceBoxes). true: handled here */
function found(h,m){
 let items=Array.isArray(m.items)?m.items:[];
 h.trace?.('choice look '+String(m.status||'')+' '+JSON.stringify(items.map(i=>i.text))+(Array.isArray(m.ms)?' ms='+m.ms.join('/'):''));
 if(m.id>0&&m.id!==h.choiceLookId)return;
 if(items.length<2){if(h.choiceLooked&&h.state?.hookChoices)h.clearChoices('choices no longer on screen');return;}
 if(!wanted(h))return;
 const known=scripted(h,items);if(known)items=known;else if(unread(h)&&(h.scriptSync?.groups?.length||items.some(i=>MENU.test(String(i.text).replace(/\s/g,'')))))return;
 h.choiceSearch=null;h.choiceOptions=h.choiceDisplayOptions=items.map(i=>String(i.text));h.choiceScriptItems=null;h.choice??=h.newChoiceCapture();
 h.choiceBoxes({...m,items,look:false,missed:[],drawn:true});h.choiceLooked=true;
}
/* the plates the look saw (native/PageLocator.cs Plates): each option's own box, so its translation is laid out inside it (item.row in
   web/reader/modules/choice-overlay.js). Only where nobody calibrated the options; all of them have one, or none is told */
function plates(h,m){
 const P=Array.isArray(m.plates)?m.plates:[],items=Array.isArray(m.items)?m.items:[];if(!P.length||!body().asked(h.profile))return m;
 const rows=items.map(i=>P.find(p=>(i.y0+i.y1)/2>p[1]&&(i.y0+i.y1)/2<p[3]&&i.x0>=p[0]&&i.x1<=p[2]));
 return rows.every(Boolean)?{...m,items:items.map((i,n)=>({...i,row:rows[n]}))}:m;
}
module.exports={look,later,found,bottom,plates};

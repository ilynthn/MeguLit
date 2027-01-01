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
/* no line yet in this game: a title screen or a save list is as likely as options,
   nor once the scene the line stood in is gone: it may be the title screen the player went back to */
const unread=h=>!h.engineBody?.begins||h.lineAway===true;
const MENU=/^(はじめから|始めから|最初から|つづきから|続きから|ゲーム(開始|終了|を(始|終).*)|スタート|ロード|セーブ|コンフィグ|設定|環境設定|システム設定|オプション|ギャラリー|CG鑑賞|音楽鑑賞|回想(モード|シーン)?|シーン(回想|鑑賞)|(おまけ|エクストラ|アルバム|ミュージック)|終了(する)?|タイトル(へ|に戻る)?|クイック(セーブ|ロード)|戻る)$/;
/* how many letters differ (put in, left out, another one) */
function apart(a,b){
 let row=[...b].map((_,j)=>j+1);row.unshift(0);
 [...a].forEach((x,i)=>{const next=[i+1];[...b].forEach((y,j)=>next.push(Math.min(next[j]+1,row[j+1]+1,row[j]+(x===y?0:1))));row=next;});
 return row.at(-1);
}
/* the script's own words for the options read off the picture: one of its groups has as many, and half of them or more read the same, or
   more than half do but for a letter or two (素晴らしき日々（素晴日）: 「鏡の事を考しえてた」, 「司の事を考ええた」, both wrong by one). A short option has to
   read the same: はい and いえ are one letter apart. Of several such groups the one that reads nearest */
function scripted(h,items){
 const flat=x=>String(x||'').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,''),read=items.map(i=>flat(i.text)),slip=t=>t.length<4?0:t.length<8?1:2;let best=null;
 for(const g of h.scriptSync?.groups||[]){
  if(g.partial||g.options?.length!==items.length)continue;const words=g.options.map(o=>flat(o.text)),at=read.map(()=>-1),free=new Set(words.keys());let same=0,near=0,off=0;
  const pairs=read.flatMap((t,n)=>t?words.map((w,i)=>({n,i,d:apart(t,w)})).filter(p=>p.d<=slip(words[p.i])):[]).sort((a,b)=>a.d-b.d);
  for(const p of pairs)if(at[p.n]<0&&free.delete(p.i)){at[p.n]=p.i;off+=p.d;near++;if(!p.d)same++;}
  if(same*2<items.length&&near*2<=items.length)continue;
  const rate=near-off/100;if(best&&rate<=best.rate)continue;const rest=[...free];
  best={rate,items:items.map((it,n)=>({...it,text:g.options[at[n]>=0?at[n]:rest.shift()].text}))};
 }
 return best?.items||null;
}
/* without the script a wrong letter would get a wrong reading: an option with a letter the reader is not sure of (Row.Sure) has none, the
   translation stays. On screens of seven games every option read right was at .93 and more, but one (.80 read wrong, .61 and .64 as well) */
const SURE=.9;
/* read for certain a moment ago, the same words at the same place: a later look that is less sure of them (2026-12-25 cloud run: a page closing over
   them cut the first letter) takes no reading away */
const certain=(h,i)=>(h.choiceCertain||[]).some(c=>c.text===i.text&&c.x0<i.x1&&i.x0<c.x1&&c.y0<i.y1&&i.y0<c.y1);
/* what the look found (HookNative.choiceBoxes). true: handled here */
function found(h,m){
 let items=Array.isArray(m.items)?m.items:[];
 h.trace?.('choice look '+String(m.status||'')+' '+JSON.stringify(items.map(i=>i.text))+(Array.isArray(m.ms)?' ms='+m.ms.join('/'):''));
 if(m.id>0&&m.id!==h.choiceLookId)return;
 /* KiriKiri, a save loaded right at its options: only the script's own options count, and a menu of the game is none of them */
 if(h.krkrChoicePage?.watching){const own=items.length<2||items.some(i=>MENU.test(String(i.text).replace(/\s/g,'')))?null:scripted(h,items);require('./krkr-choice-page.cjs').seen(h,m,own);return;}
 /* under a page of the game the options are out of sight, not gone: they come back with the line when it closes */
 if(items.length<2){if(h.pageOver!==true&&h.choiceLooked&&h.state?.hookChoices)h.clearChoices('choices no longer on screen');return;}
 if(!wanted(h))return;
 const known=scripted(h,items);if(known)items=known;else items=items.map(i=>i.sure<SURE&&!certain(h,i)?{...i,doubt:true}:i);if(!known&&unread(h)&&(h.scriptSync?.groups?.length||items.some(i=>MENU.test(String(i.text).replace(/\s/g,'')))))return;
 h.choiceCertain=items.filter(i=>!i.doubt);
 h.choiceSearch=null;h.choiceOptions=h.choiceDisplayOptions=items.map(i=>String(i.text));h.choiceScriptItems=null;h.choice??=h.newChoiceCapture();
 h.choiceBoxes({...m,items,look:false,missed:[],drawn:true});h.choiceLooked=true;
}
/* the plates the look saw (native/PageLocator.cs Plates): each option's own box, so its translation is laid out inside it (item.row in
   web/reader/modules/choice-overlay.js). Only where nobody calibrated the options; all of them have one, or none is told */
function plates(h,m){
 const P=Array.isArray(m.plates)?m.plates:[],items=Array.isArray(m.items)?m.items:[];if(!P.length||!body().asked(h.profile))return m;
 const rows=items.map(i=>P.find(p=>(i.y0+i.y1)/2>p[1]&&(i.y0+i.y1)/2<p[3]&&i.x0>=p[0]&&i.x1<=p[2]));
 /* 2026-12-25 (徒花異譚（徒花异谭）): the question stands over the options without a plate and is read with them. It has the width of theirs; any other option without a plate, and none is told */
 const x0=Math.min(...P.map(p=>p[0])),x1=Math.max(...P.map(p=>p[2])),top=Math.min(...P.map(p=>p[1]));
 for(const [n,i] of items.entries())if(!rows[n]){if(i.y1>top||i.x0<x0||i.x1>x1||rows.filter(Boolean).length<items.length-1)return m;rows[n]=[x0,i.y0,x1,i.y1];}
 return {...m,items:items.map((i,n)=>({...i,row:rows[n]}))};
}
module.exports={look,later,found,bottom,plates};

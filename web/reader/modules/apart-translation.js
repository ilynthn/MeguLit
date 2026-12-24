// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-24 (LOOPERS: twenty lines read and translated, no place for one of them): while nobody knows where the game's text stands
   (core/hook-native.cjs layoutHold), the original stays the game's and the reader is out of sight, its translation with it. The
   translation alone is shown at the edge of the game's picture its text is not at. No Japanese is drawn, nothing is covered with a
   plate, and every press goes to the game. */
(function installApartTranslation(){
 'use strict';if(!document.body||!window.__megulitChinese){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installApartTranslation,{once:true});else setTimeout(installApartTranslation,50);return;}
 const b=window.__megulitChinese;let side='',node=null,queued=false;
 const style=document.createElement('style');style.textContent=
  '.megulit-apart{position:fixed;z-index:20;box-sizing:border-box;margin:0;padding:0 .6em;text-align:center;white-space:pre-wrap;pointer-events:none;user-select:none;font-family:var(--megulit-gal-cn-font,"Microsoft YaHei",sans-serif);font-size:var(--megulit-gal-cn-size,24px);line-height:1.4;color:var(--megulit-gal-color,#fffaf2);-webkit-text-stroke:.14em rgba(0,0,0,.82);paint-order:stroke fill;text-shadow:0 0 .3em #000}'+
  'html.megulit-translation-blur .megulit-apart{filter:blur(var(--mg-translation-blur,0px))}'+
  'body:not(.megulit-game-draws) .megulit-apart,body:is(.megulit-cover-frame-on,.megulit-dialog-hidden,.megulit-choice-only,.megulit-cover-hidden,.megulit-native-log,.megulit-line-unreadable) .megulit-apart{display:none!important}';
 document.head.append(style);
 /* the reader's notice about this game (hook-panel.js) sits at the lower edge too: beside the translation, never on it */
 let moved=null;
 function besideNotice(){
  const notice=document.querySelector('.megulit-embed-feedback'),box=notice&&b.apartTranslationBox();
  if(moved&&(moved.node!==notice||!box)){moved.node.style.top='';moved.node.style.bottom=moved.bottom;moved=null;}
  if(!box)return;if(!moved)moved={node:notice,bottom:notice.style.bottom};
  const at=side==='top'?{top:box.bottom+8+'px',bottom:'auto'}:{top:'auto',bottom:innerHeight-box.top+8+'px'};
  for(const [k,v]of Object.entries(at))if(notice.style[k]!==v)notice.style[k]=v;
 }
 const text=()=>{if(!side||b.galPreferences?.()?.display==='japanese')return '';const out=document.querySelector('.sentence-window.megulit-hook-reader .megulit-cn-output');return out?.dataset.state==='ready'?out.textContent.trim():'';};
 function show(){
  queued=false;const words=text(),area=words&&b.gameArea?.();
  if(!area){if(node){node.remove();node=null;}besideNotice();return;}
  if(!node){node=document.createElement('div');node.className='megulit-apart';}
  if(node.textContent!==words)node.textContent=words;
  const at={left:area.left+area.width*.1+'px',width:area.width*.8+'px',top:side==='top'?area.top+area.height*.045+'px':'auto',bottom:side==='bottom'?innerHeight-area.top-area.height*.97+'px':'auto'};
  for(const [k,v]of Object.entries(at))if(node.style[k]!==v)node.style[k]=v;
  if(!node.isConnected)document.body.append(node);
  besideNotice();
 }
 const schedule=()=>{if(!queued){queued=true;queueMicrotask(show);}};
 /* '' : the reader places the line, or shows nothing on purpose */
 b.apartTranslation=at=>{side=at==='top'||at==='bottom'?at:'';schedule();};
 b.apartTranslationBox=()=>node?.isConnected&&node.getClientRects().length?node.getBoundingClientRect():null;
 new MutationObserver(records=>{if((side||node)&&records.some(r=>r.target!==node&&!node?.contains(r.target)))schedule();}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state']});
 addEventListener('resize',schedule);if(window.__megulitApartSide)b.apartTranslation(window.__megulitApartSide);
})();

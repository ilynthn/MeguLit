// SPDX-License-Identifier: GPL-3.0-or-later
/* One card of 学习 → 复习 → 本地复习 (web/app.js localReview). 设置 → 复习 draws its sample with this same function, so the
   picture there is the card the player gets. labels: {reviewSub, showAnswer, next} from web/i18n.js. */
export function reviewCardHTML({spelling,reading,definition,index,total,revealed,labels,esc}){
 return `<section class="panel review-card"><div class="muted">${index+1} / ${total}</div><h2>${esc(spelling)}</h2>${revealed?`<div class="word-reading">${esc(reading)}</div><div class="word-def">${esc(definition)}</div>`:`<p class="muted">${labels.reviewSub}</p>`}<div class="review-controls"><button class="primary" id="review-next">${revealed?labels.next:labels.showAnswer}</button></div></section>`;
}
/* a saved word's definitions as the card shows them (JSON list or object from the dictionaries, or plain text) */
export function definitions(value){
  try{const d=JSON.parse(value);if(Array.isArray(d))return d.map(x=>typeof x==='string'?x:typeof x==='object'?x.gloss||x.definition||x.meaning||Object.values(x).filter(v=>typeof v==='string').join(' · '):'').filter(Boolean).join('\n');
   if(d&&typeof d==='object')return Object.values(d).flat().filter(v=>typeof v==='string').join('\n');}
  catch{}return String(value||'');
}

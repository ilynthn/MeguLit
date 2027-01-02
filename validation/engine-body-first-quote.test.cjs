// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02: one sentence of a conversation begins with 「 like the one before it. Its first character was taken for the page that had just gone being
   drawn again and waited for the second character or 50 ms, with the box empty (RealLive and NScripter games, cloud runs: 25 to 56 ms of each such turn). */
const test=require('node:test'),assert=require('node:assert/strict'),Body=require('../core/engine-body.cjs'),Profiles=require('../core/profiles/index.cjs');
const game=engine=>Object.assign({sent:[],state:{},profile:Profiles.profileFor({engine}),hidingWanted:true,sourceHideSent:1,behind:false,now:()=>Date.now(),
 preferences:{},charRects(){},pageEmptied(){},layoutHold(){},gamePid:()=>7,emit(m){this.sent.push(m);},keepsUp(){},lineOnPage(){},forgetGameLineColor(){},languageCheck(){},japaneseGuard(){},clearChoices(){}});
const LAST=[...'「あーっ、もう、びっくりした」'],NEXT=[...'「おはよう、薫」'];
const cell=(h,kind,n,chars,at=0)=>Body.receive(h,`ToMe_DRAWRUN engine=${h.profile.engine} ${kind}=${n} at=${at} canvas=800,600 size=24 color=ffffffff pen=${chars.map((c,i)=>`${316+(at+i)*24},483,24`).join(';')} text=${chars.join('')}`);
const line=(h,n,text)=>{text.forEach((c,i)=>cell(h,'typing',n,[c],i));cell(h,'body',n,text);Body.receive(h,`ToMe_DRAWRUN engine=${h.profile.engine} cleared=${n}`);h.sent.length=0;};
const typed=h=>h.sent.filter(m=>m.typing).map(m=>m.text);

for(const engine of ['reallive','nscripter']){
 test(engine+': the opening 「 of the next sentence is shown when the game draws it, also after a sentence that began with 「',()=>{
  const h=game(engine);line(h,1,LAST);cell(h,'typing',2,[NEXT[0]]);
  assert.deepEqual(typed(h),['「'],'at once, without waiting for the second character');
 });
 test(engine+': a page with 「 that is drawn again still comes back in one piece after it',async()=>{
  const h=game(engine);line(h,1,LAST);LAST.forEach((c,i)=>cell(h,'typing',2,[c],i));
  await new Promise(r=>setTimeout(r,80));
  const rows=typed(h);assert.equal(rows.at(-1),LAST.join(''));
  assert.deepEqual(rows.filter(r=>r!=='「'&&r.length<LAST.length),[],'no part of the sentence: '+rows);
 });
}

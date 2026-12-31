// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (a player): Japanese and readings, never a translation, no error. The translation waits while the game types the row its sentence
   stands on. A sentence with one character the engine reports no place for (its last 「。」) was "still being typed" until the next one. The
   shipped reader page in headless Edge with the profile of a game nobody calibrated; every frame notes whether the translation is seen. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const ONE='時間は止まっていた。';
const row=(n,text=ONE)=>({type:'textPlacePage',awake:true,armed:true,engineRows:true,ownRows:true,client:[1088,640],lines:[{id:1,text:[...text].join(''),rects:[...ONE].slice(0,n).map((_,i)=>[200+i*26,200,26,26]),emBox:1}]});
const all=[...ONE].length;
/* a row that is told short, and one whose text is whole with a place missing */
for(const [name,last] of [['the row ends a character early',row(all-1,ONE.slice(0,-1))],['a character without a place',row(all-1)]])
test(name+': the translation comes once the game has stopped typing, not before',{timeout:60000},async t=>{
 const reader=await openReader(t,m=>Number.isSafeInteger(m.id)&&typeof m.text==='string'?{replies:[{method:'deliver',args:[m.id,'时间停止了。',false,'',{target:'zh',source:'mt'}]}]}:{replies:[]});
 if(!reader)return;
 const typed=[];for(let n=1;n<all-1;n++)typed.push(row(n,ONE.slice(0,n)));
 const out=await reader.page.evaluate(async({profile,typed,last,ONE})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
  send({gameProfile:profile});send({bound:true,regionAck:true,hookActive:true,interfaceMode:'translation'});b.textPlaceMode({on:true,game:'1'});
  const seen=()=>{const o=document.querySelector('.megulit-hook-reader .megulit-cn-output');return !!o?.textContent.trim()&&o.checkVisibility({visibilityProperty:true,opacityProperty:true});};
  send(typed[0]);send({hookActive:true,hookSource:ONE,hookSequence:1,hookSourceOrigin:'live'});
  let early=0;for(const m of typed.slice(1)){await wait(120);early+=seen();send(m);}
  await wait(120);send(last);await wait(100);early+=seen();
  for(let i=0;i<200&&!seen();i++)await wait(20);
  const o=document.querySelector('.megulit-hook-reader .megulit-cn-output'),jp=[...document.querySelectorAll('.sentence-window .char-token')].filter(c=>c.checkVisibility({visibilityProperty:true})).map(c=>c.getBoundingClientRect().bottom);
  return {early,seen:seen(),text:o?.textContent.trim(),below:o.getBoundingClientRect().top>=Math.max(...jp)-1};
 },{profile:Profiles.profileFor({engine:'kirikiri',exe:'game.exe'}),typed,last,ONE});
 assert.deepEqual(reader.errors,[]);assert.deepEqual(out,{early:0,seen:true,text:'时间停止了。',below:true});
});

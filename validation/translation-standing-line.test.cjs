// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (cloud run): a game put three lines on one page within 0.4 s. The request for the first was waiting its turn in the translator
   when the second line asked, was given up as passed, and the line stood there without a translation until it was asked for again 3 s later. */
const test=require('node:test'),assert=require('node:assert/strict');
const {Reader}=require('../services/reader.cjs'),{createTranslationService}=require('../core/providers.cjs');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function reader(t){
 const r=Object.create(Reader.prototype),asked=[],events=[],cache=new Map();
 /* the answers come when the test gives them, so the later requests wait behind the first */
 const fetcher=async (url,o)=>{const text=new URLSearchParams(o.body).get('q');await new Promise(go=>asked.push({text,go}));return {ok:true,status:200,json:async()=>[[[ZH[text]]]]};};
 const translator=createTranslationService(fetcher);
 Object.assign(r,{latest:0,pageScope:'',gameId:'g',workPrompt:'',langOptions:o=>o,loadKeys(){},displayLanguage:()=>'zh',prefs:()=>({provider:'google'}),localReady:async()=>{},stats:{translation(){}},gal:{hooks:{}},translator:()=>translator,
  embedCached:(k,v)=>{if(v===undefined)return cache.get(k);cache.set(k,v);return v;},runtime:{emit:(n,e)=>events.push(e),local:()=>({status:()=>({installed:false})}),models:()=>({status:()=>({models:[]})})},
  retryQueue:{add(){},clear(){},cancelStale(){}}});
 const answer=async text=>{for(let i=0;i<200;i++){const at=asked.findIndex(a=>a.text===text);if(at>=0){asked.splice(at,1)[0].go();return true;}await wait(10);}return false;};
 const sent=async text=>{while(!asked.some(a=>a.text===text))await wait(5);};
 return {r,answer,sent,events};
}
const A='「お武家さん！」と誰かが呼ぶ。',B='――戻って、お武家さん。',C='殺されてしまう。';
const ZH={[A]:'有人喊道武士大人',[B]:'请回去武士大人',[C]:'会被杀掉的'};
test('a line still on the page keeps its turn when the next one comes',async t=>{
 const {r,answer,sent,events}=reader(t);
 const a=r.translate({id:1,text:A});await sent(A);
 const b=r.translate({id:2,text:B,standing:[A]}),c=r.translate({id:3,text:C,standing:[A,B]});
 for(const p of [a,b,c])p.catch(()=>{});
 assert.ok(await answer(A));
 for(const text of [C,B])assert.ok(await answer(text),text+' is asked for');
 assert.deepEqual(await Promise.all([a,b,c]),[ZH[A],ZH[B],ZH[C]]);
 const late=events.filter(e=>e.method==='deliverBackfill').map(e=>e.args.slice(0,2));
 assert.ok(late.some(([line,text])=>line===B&&text===ZH[B]),'and put under its line');
});
test('a line that left the screen gives up its turn',async t=>{
 const {r,answer,sent}=reader(t);
 const a=r.translate({id:1,text:A});await sent(A);
 const b=r.translate({id:2,text:B,standing:[A]});b.catch(()=>{});
 const c=r.translate({id:3,text:C,standing:[]});
 assert.ok(await answer(A));assert.ok(await answer(C));
 await assert.rejects(b);assert.equal(await c,ZH[C]);await a.catch(()=>{});
});

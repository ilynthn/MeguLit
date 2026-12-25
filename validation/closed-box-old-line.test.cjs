// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (CatSystem2, cloud run): the game closed its text window at a press and opened it again with the next line. The line of before stood in it again
   for about 40 ms, then the new one was typed. Two causes: the reader page was told of the open window before it was given the line, and a page that waits for
   the engine's word on its new line went on showing the old one. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
process.env.MEGULIT_RELAY_BASE='off';
const OLD='思った、はずなのに。',NEXT='でも、それでも俺は行く。';

test('新句把收起的窗口带回来时，页面先拿到新句，再得知窗口回来了',()=>{
 const {Reader}=require('../services/reader.cjs'),{Immersion}=require('../core/immersion.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'closed-box-'));
 try{
  const told=[],reader=new Reader({root,folder:root,config:()=>({immersion:true,dialogDetection:'hook'}),services:()=>({gameEvent:async()=>{}}),emit:(event,m)=>{
   if(typeof m?.hookSource==='string'&&m.hookSource)told.push(m.hookSource);else if(m?.type==='dialogVisibility')told.push(m.visible);}});
  reader.pendingLines=[];reader.gal={send(){}};
  let now=1e6;reader.immersion=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')reader.tellVisibility(m);},()=>now);
  reader.immersion.configure({immersion:true,dialogDetection:'hook'});
  const line=(text,n)=>reader.event({hookActive:true,hookSource:text,hookSequence:n,hookSourceEngine:'cs2',hookSourceOrigin:'live'});
  const box=(visible,ms)=>{reader.immersion.engine(visible,'cs2');for(let t=0;t<ms;t+=20){now+=20;reader.immersion.tick();}};
  line(OLD,1);box(true,1000);box(false,1000);
  assert.equal(reader.immersion.visible,false);told.length=0;
  box(true,20);line(NEXT,2);
  assert.deepEqual(told,[NEXT,true]);
  /* a menu over the line: the window alone comes back, and the page is told at once */
  box(false,1000);told.length=0;box(true,400);assert.deepEqual(told,[true]);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('新句等引擎确认换页时不再露出旧句；关掉菜单后当前句马上回来',{timeout:90000},async t=>{
 const open=await require('./helpers/study-reader.cjs').openReader(t,()=>({replies:[]}));if(!open)return;
 const got=await open.page.evaluate(async({OLD,NEXT})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
  b.applyGalPreferences({typewriter:false},{persist:false});
  const box=visible=>{send({dialogVisible:visible,...(!visible&&{reason:'engine'})});send({type:'dialogVisibility',visible});};
  const line=(text,n)=>send({hookActive:true,hookSource:text,hookSequence:n,hookSourceEngine:'hook',hookSourceOrigin:'live'});
  /* an engine that has reported a page once is waited for at every line (150 ms) */
  const report=n=>send({type:'hookPage',engine:'text',line:n,same:false});
  const shown=()=>[...document.querySelectorAll('.sentence-window .sentence-text .char-token')].filter(n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true})).map(n=>n.textContent).join('');
  const frames=async ms=>{const seen=new Set(),end=performance.now()+ms;while(performance.now()<end){await new Promise(requestAnimationFrame);seen.add(shown());}return [...seen];};
  const until=async text=>{for(const end=performance.now()+5000;shown()!==text&&performance.now()<end;)await wait(20);return shown();};
  line(OLD,1);report(1);const out={first:await until(OLD)};await wait(500);
  box(false);await wait(400);out.away=shown();
  box(true);await new Promise(requestAnimationFrame);out.menu=shown();await wait(200);
  box(false);await wait(400);
  line(NEXT,2);box(true);out.waiting=await frames(100);
  report(2);out.next=await until(NEXT);
  return out;
 },{OLD,NEXT});
 assert.equal(got.first,OLD);assert.equal(got.away,'');assert.equal(got.menu,OLD,'the box only stood behind a menu');
 assert.ok(!got.waiting.some(text=>text&&text!==NEXT),'the line of before the box closed: '+JSON.stringify(got.waiting));assert.equal(got.next,NEXT);assert.deepEqual(open.errors,[]);
});

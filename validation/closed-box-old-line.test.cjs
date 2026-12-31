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

/* 2026-12-31: the real reader service says "the window is back" in two messages. The first of them still went out before the line, and it is the one that
   hides the sentence: on a slow PC, where the page draws between two messages, the line of before stood in the opened window until the new one came. Every message
   the service sends is given to the page, and the page draws after each one */
test('新句带回文字框：读取服务发出的每条消息之间页面都画一帧，也看不到旧句',{timeout:90000},async t=>{
 const {EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'closed-box-service-')),saved=[process.env.MEGULIT_ROOT,process.env.MEGULIT_WORK];
 process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 for(const dir of ['logs','data/config','native'])fs.mkdirSync(path.join(root,dir),{recursive:true});fs.writeFileSync(path.join(root,'native','GalWindowBridge.exe'),'');
 const {Runtime}=require('../services/runtime.cjs'),told=[],runtime=new Runtime(root,(event,data)=>{if(event==='reader-event'&&(typeof data?.hookSource==='string'&&data.hookSource||typeof data?.dialogVisible==='boolean'||data?.type==='dialogVisibility'))told.push(JSON.parse(JSON.stringify(data)));});
 const bridge=new EventEmitter();Object.assign(bridge,{exitCode:null,signalCode:null,pid:4321,stdout:new PassThrough(),stdin:new Writable({write(_,__,done){done();}}),kill(){bridge.exitCode=0;bridge.emit('exit',0);return true;}});
 runtime.spawnReaderNative=()=>bridge;
 t.after(async()=>{await runtime.stopReading().catch(()=>{});for(const [i,name] of ['MEGULIT_ROOT','MEGULIT_WORK'].entries())if(saved[i]===undefined)delete process.env[name];else process.env[name]=saved[i];fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});});
 await runtime.call({action:'reader_attach',pid:process.pid,hwnd:'4242'});
 const reader=runtime.reader,line=(text,n)=>reader.event({hookActive:true,hookSource:text,hookSequence:n,hookSourceEngine:'hook',hookSourceOrigin:'live'}),take=()=>told.splice(0);
 const until=async visible=>{for(const end=Date.now()+5000;reader.immersion.visible!==visible&&Date.now()<end;)await new Promise(r=>setTimeout(r,20));assert.equal(reader.immersion.visible,visible);};
 line(OLD,1);const first=take();
 reader.immersion.engine(false,'cs2');await until(false);const closed=take();
 line(NEXT,2);reader.immersion.engine(true,'cs2');await until(true);const ahead=take();/* the line comes before the window */
 reader.immersion.engine(false,'cs2');await until(false);take();
 reader.immersion.engine(true,'cs2');line(OLD,3);await until(true);const back=take();/* the window is up again and the line is in it */
 assert.ok(first.some(m=>m.hookSource===OLD)&&closed.some(m=>m.dialogVisible===false)&&closed.some(m=>m.visible===false),JSON.stringify([first,closed]));
 assert.ok(back.some(m=>m.hookSource===OLD)&&back.some(m=>m.dialogVisible===true)&&ahead.some(m=>m.dialogVisible===true),JSON.stringify([ahead,back]));

 const open=await require('./helpers/study-reader.cjs').openReader(t,()=>({replies:[]}));if(!open)return;
 const got=await open.page.evaluate(async({first,closed,ahead,back})=>{
  const b=window.__megulitChinese,send=window.playLine,frame=()=>new Promise(requestAnimationFrame),wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));b.applyGalPreferences({typewriter:false},{persist:false});
  const shown=()=>[...document.querySelectorAll('.sentence-window .sentence-text .char-token')].filter(n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true})).map(n=>n.textContent).join('');
  const until=async text=>{for(const end=performance.now()+5000;shown()!==text&&performance.now()<end;)await wait(20);return shown();};
  /* what stands on the screen in the frames after each message */
  const play=async messages=>{const seen=[];for(const m of messages){send(m);for(let i=0;i<3;i++){await frame();seen.push(shown());}}return [...new Set(seen)];};
  const last=messages=>messages.findLast(m=>m.hookSource).hookSource,out={};
  await play(first);out.first=await until(last(first));await wait(300);
  await play(closed);await wait(300);out.closed=shown();
  out.ahead=await play(ahead);out.aheadEnd=await until(last(ahead));await wait(300);
  await play(closed);await wait(300);
  out.back=await play(back);out.backEnd=await until(last(back));
  return out;
 },{first,closed,ahead,back});
 assert.equal(got.first,OLD);assert.equal(got.closed,'');
 assert.deepEqual(got.ahead.filter(text=>text&&text!==NEXT),[],'旧句又露了出来（新句先到）：'+JSON.stringify([got,ahead]));assert.equal(got.aheadEnd,NEXT);
 assert.deepEqual(got.back.filter(text=>text&&text!==OLD),[],'旧句又露了出来（文字框先回来）：'+JSON.stringify([got,back]));assert.equal(got.backEnd,OLD);
 assert.deepEqual(open.errors,[]);
});

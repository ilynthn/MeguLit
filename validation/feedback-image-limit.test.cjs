// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #2841: a report with a somewhat larger screenshot came without its logs: 「[日志未上传：build REQUEST_TOO_LARGE]」. The service took
   512 KB a request, and the screenshots go inside the one that builds the log package. Above 1.5 MB the refusal had no id, and the
   window went on waiting for its answer.
    - services/server.cjs is started as the app starts it: the package is built with as much as the window lets a reader attach,
      every other request is held to its limit as before, and a refusal reaches the request it belongs to;
    - web/feedback-window.js report(): when the screenshots cannot go, the logs go without them and the note says so. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),{createInterface}=require('node:readline'),{pathToFileURL}=require('node:url');
const ROOT=path.join(__dirname,'..'),MB=1024*1024;
const png=(bytes,fill)=>{const b=Buffer.alloc(bytes,fill);Buffer.from('89504e470d0a1a0a','hex').copy(b);return b;};
const attach=list=>list.map(b=>({data:'data:image/png;base64,'+b.toString('base64')}));

function service(t){
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'feedback-image-'));
 const child=spawn(process.execPath,[path.join(ROOT,'services','server.cjs')],{cwd:ROOT,env:{...process.env,MEGULIT_ROOT:root,MEGULIT_RELAY_BASE:'off'},stdio:['pipe','pipe','pipe'],windowsHide:true});
 const closed=new Promise(resolve=>child.once('close',resolve));
 t.after(async()=>{if(child.exitCode===null&&child.signalCode===null)child.kill();await closed;fs.rmSync(root,{recursive:true,force:true});});
 let stderr='';child.stderr.setEncoding('utf8').on('data',text=>{stderr+=text;});child.stdin.on('error',()=>{});
 const replies=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 /* the answer to this request; one without an id is an answer nobody gets */
 return async(id,request)=>{
  child.stdin.write(JSON.stringify({id,request})+'\n');
  for(;;){const row=await replies.next();assert.ok(!row.done,stderr||'the service stopped');const reply=JSON.parse(row.value);if(reply.event)continue;
   assert.equal(reply.id,id,'the answer reaches the request: '+row.value.slice(0,200));return reply;}
 };
}

test('the log package is built with the screenshots the feedback window lets a reader attach',{timeout:120000},async t=>{
 const ask=service(t);let id=0;
 for(const [name,sizes] of [['a small one',[40*1024]],['one of 600 KB',[600*1024]],['three, 5 MB together',[1.7*MB,1.7*MB,1.6*MB].map(Math.round)],['three of 2 MB, the most the window takes',[2*MB,2*MB,2*MB]]])
  await t.test(name,async()=>{
   const shots=sizes.map((n,i)=>png(n,65+i)),reply=await ask(++id,{action:'diagnostics_build_all',version:'test',images:attach(shots)});
   assert.equal(reply.ok,true,'built: '+reply.error);
   const packed=reply.data.entries.filter(e=>e.kind==='image');
   assert.deepEqual(packed.map(e=>[e.name,e.bytes]),shots.map((b,i)=>[`screenshots/screenshot-${i+1}.png`,b.length]),'every screenshot is in it, whole');
   assert.ok(reply.data.entries.some(e=>e.kind!=='image'),'beside the logs');
   assert.ok(fs.statSync(reply.data.path).size>0);
  });
});

test('every other request keeps its limit, and the refusal reaches the request it belongs to',{timeout:120000},async t=>{
 const ask=service(t);let id=100;
 const refused=async(name,request)=>t.test(name,async()=>{const reply=await ask(++id,request);assert.deepEqual([reply.ok,reply.error],[false,'REQUEST_TOO_LARGE']);});
 await refused('text above 512 KB',{action:'feedback_scrub',texts:['a'.repeat(600*1024)]});
 await refused('text above 1.5 MB',{action:'feedback_scrub',texts:['a'.repeat(2*MB)]});
 await refused('text above every limit',{action:'feedback_scrub',texts:['a'.repeat(10*MB)]});
 await refused('a page picture above 1.5 MB',{action:'novel_comic_ocr',page:1,data:'a'.repeat(2*MB)});
 await refused('four screenshots',{action:'diagnostics_build_all',images:attach([1,2,3,4].map(i=>png(MB,i)))});
 await refused('images that are no list',{action:'diagnostics_build_all',images:'a'.repeat(2*MB)});
 await refused('screenshots above every limit',{action:'diagnostics_build_all',images:attach([png(8*MB,1)])});
 const after=await ask(++id,{action:'feedback_scrub',texts:['still here']});
 assert.deepEqual([after.ok,after.data?.texts],[true,['still here']],'and the service goes on');
});

test('the logs go without the screenshots when they cannot go with them, and the note says so',async t=>{
 const {report}=await import(pathToFileURL(path.join(ROOT,'web','feedback-window.js')).href);
 const images=attach([png(1024,1)]);
 /* what reaches the maintainers: the package's screenshots and the note, or a text without logs */
 const run=async({build=()=>{},upload=()=>null,shots=images,note='注音错了'}={})=>{
  const got={packages:[],texts:[]};
  const api=async(action,request)=>{
   if(action==='diagnostics_build_all'){build(request.images);return {path:'p'+request.images.length};}
   if(action==='diagnostics_upload'){const n=Number(request.path.slice(1)),refusal=upload(n);if(refusal)return refusal;got.packages.push({shots:n,note:request.meta.note});return {state:'uploaded',id:'abcdef12'};}
   if(action==='feedback_send'){got.texts.push(request.text);return {ok:true};}
   throw Error('unexpected '+action);};
  return {...got,outcome:(await report({api,note,images:shots})).outcome};
 };
 const tooLarge=list=>{if(list.length)throw Error('REQUEST_TOO_LARGE');};
 await t.test('all well: once, with them, the note untouched',async()=>assert.deepEqual(await run(),{packages:[{shots:1,note:'注音错了'}],texts:[],outcome:'full'}));
 await t.test('the package cannot be built with them',async()=>assert.deepEqual(await run({build:tooLarge}),{packages:[{shots:0,note:'注音错了\n\n[截图未带上：build REQUEST_TOO_LARGE]'}],texts:[],outcome:'full'}));
 await t.test('the package is too large to upload with them',async()=>assert.deepEqual(await run({upload:n=>n?{state:'failed',error:'TOO_LARGE'}:null}),{packages:[{shots:0,note:'注音错了\n\n[截图未带上：upload TOO_LARGE]'}],texts:[],outcome:'full'}));
 await t.test('a long note keeps the remark within the 2000 characters the relay takes',async()=>{
  const {packages:[sent]}=await run({build:tooLarge,note:'あ'.repeat(2000)});
  assert.ok(sent.note.length<=2000&&sent.note.endsWith('[截图未带上：build REQUEST_TOO_LARGE]'),sent.note.slice(-60));});
 await t.test('no logs at all: the text still goes, with the reason',async()=>{
  const {texts,outcome}=await run({build:()=>{throw Error('SERVICE_FAILED');}});
  assert.equal(outcome,'text');assert.match(texts[0],/^注音错了[^]*\[日志未上传：build SERVICE_FAILED\]$/);});
 await t.test('no screenshots: a failure is not tried twice',async()=>{
  let builds=0;const {outcome}=await run({shots:[],build:()=>{builds++;throw Error('SERVICE_FAILED');}});
  assert.deepEqual([outcome,builds],['text',1]);});
 await t.test('the relay out of reach: not tried again without them',async()=>{
  let uploads=0;const {outcome}=await run({upload:()=>{uploads++;return {state:'failed',error:'NETWORK'};}});
  assert.deepEqual([outcome,uploads],['text',1]);});
});

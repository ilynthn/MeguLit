// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 MeguLit's own llama-server starts with the window and the layers on the graphics card that the free memory allows
   (core/hardware-advisor.cjs serverArgs, read right before the start) instead of always -c 4096 -ngl 99 then -ngl 0; a start that
   fails falls back to a smaller window, then fewer layers, then the CPU. The server is a fake process; what is asserted is the
   arguments it is started with. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events');
const {LocalLlm}=require('../core/local-llm.cjs');
const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-llama-args-'));
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));

/* accept(args): whether a start with these arguments comes up; a refused one exits at once, like llama-server out of memory */
function server({accept=()=>true,advice,prefs={}}={}){
 const starts=[],asked=[];let live=null;
 const spawnImpl=(exe,args)=>{const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();
  const a={ngl:Number(args[args.indexOf('-ngl')+1]),ctx:Number(args[args.indexOf('-c')+1])};starts.push(a);
  child.kill=()=>{setImmediate(()=>child.emit('exit',0));};
  if(accept(a))live=child;else setImmediate(()=>child.emit('exit',1));return child;};
 const llm=new LocalLlm({root,models:{status:()=>({models:[{id:'sakuragal7b',file:'Sakura-Galtransl-7B-v3.7-IQ4_XS.gguf',installed:true}]}),file:m=>path.join(root,m.file)},
  fetchImpl:async url=>({ok:!!live&&/health/.test(url)&&llm.server&&!llm.server.exited}),spawnImpl,prefs:()=>prefs,
  advise:async(id,o)=>{asked.push({id,...o});if(advice instanceof Error)throw advice;return advice;}});
 llm.exe=()=>path.join(root,'llama-server.exe');
 return {llm,starts,asked};
}
const target={provider:'sakura',baseUrl:'http://127.0.0.1:8080/v1'};

test('fits on the card: started once with the advised window, everything on the card',async()=>{
 const s=server({advice:{fits:'gpu',ctx:16384,ngl:99,layers:28}});
 await s.llm.ensure({...target});
 assert.deepEqual(s.starts,[{ngl:99,ctx:16384}]);
 assert.deepEqual(s.llm.status().placement,{ctx:16384,ngl:99,layers:28,fellBack:false,model:'sakuragal7b'});
 assert.equal(s.llm.status().ctx,16384,'the window the server runs with, for the budget of each request');
});

test('a start that fails: a smaller window first, then fewer layers, then the CPU',async()=>{
 const s=server({advice:{fits:'gpu',ctx:16384,ngl:99,layers:28},accept:a=>a.ctx<=8192&&a.ngl<=14});
 await s.llm.ensure({...target});
 assert.deepEqual(s.starts,[{ngl:99,ctx:16384},{ngl:99,ctx:8192},{ngl:99,ctx:4096},{ngl:21,ctx:4096},{ngl:14,ctx:4096}]);
 assert.equal(s.llm.status().placement.fellBack,true);assert.equal(s.llm.status().placement.ngl,14);
 const cpu=server({advice:{fits:'partial',ctx:8192,ngl:20,layers:48},accept:a=>a.ngl===0});
 await cpu.llm.ensure({...target});
 assert.deepEqual(cpu.starts.at(-1),{ngl:0,ctx:4096},'the CPU last');assert.ok(cpu.starts.every(a=>a.ngl<=20),'never more layers than advised');
});

test('no advice (unknown hardware or model): the old order, all on the card then the CPU, 4096',async()=>{
 const s=server({advice:Error('no probe'),accept:a=>a.ngl===0});
 await s.llm.ensure({...target});
 assert.deepEqual(s.starts,[{ngl:99,ctx:4096},{ngl:0,ctx:4096}]);
});

test('the 本地模型窗口 setting reaches the advice; nothing fits: straight to what can start',async()=>{
 const s=server({advice:{fits:'gpu',ctx:8192,ngl:99,layers:28},prefs:{localContext:'8192'}});
 await s.llm.ensure({...target});
 assert.equal(s.asked[0].manualCtx,8192);assert.equal(s.asked[0].id,'sakuragal7b');assert.match(s.asked[0].file,/Sakura-Galtransl-7B/);
 const auto=server({advice:{fits:'gpu',ctx:8192,ngl:99,layers:28},prefs:{localContext:'auto'}});await auto.llm.ensure({...target});assert.equal(auto.asked[0].manualCtx,undefined);
 const none=server({advice:{fits:'no',ctx:4096,ngl:0}});await none.llm.ensure({...target});assert.deepEqual(none.starts,[{ngl:99,ctx:4096}],'as before when the advice has no room: the server may still manage');
 const {cleanPreferences}=require('../core/preferences.cjs');
 assert.equal(cleanPreferences({localContext:'16384'}).localContext,'16384');assert.equal(cleanPreferences({localContext:'999'}).localContext,undefined);
 const field=require('../services/settings-schema.cjs').fields.find(f=>f.key==='localContext');assert.deepEqual(field.options.map(o=>o.value),['auto','4096','8192','16384']);
 for(const l of ['zh','en','ja'])assert.ok(field.label[l]&&field.options[0].label[l]);
});

test('a Stop while the server loads ends the start: no fallback is started after it',async()=>{
 const s=server({advice:{fits:'gpu',ctx:8192,ngl:99,layers:28},accept:()=>false});
 const slowStop=s.llm.ensure({...target}).catch(e=>e.code);
 await new Promise(r=>setTimeout(r,5));await s.llm.stop();
 assert.equal(await slowStop,'LOCAL_SERVER_STOPPED');
 assert.ok(s.starts.length<=1,'at most the start that was running: '+JSON.stringify(s.starts));
});

test('a start that failed is not tried first again for a while; the game being open is passed to the advice',async()=>{
 const s=server({advice:{fits:'gpu',ctx:8192,ngl:99,layers:28},accept:a=>a.ctx<=4096});
 await s.llm.ensure({...target});assert.deepEqual(s.starts.map(a=>a.ctx),[8192,4096]);
 await s.llm.stop();s.starts.length=0;
 await s.llm.ensure({...target});assert.deepEqual(s.starts,[{ngl:99,ctx:4096}],'the 8192 that failed a moment ago is skipped');
 const g=server({advice:{fits:'gpu',ctx:8192,ngl:99,layers:28}});g.llm.gameRunning=()=>true;await g.llm.ensure({...target});
 assert.equal(g.asked[0].gameRunning,true);
 assert.equal(s.llm.status().placement.ctx,4096);await s.llm.stop();assert.equal(s.llm.status().placement,null,'no placement once stopped');
});

test('the settings panel says how the server runs, and when it had to fall back',async()=>{
 /* the line under the built-in runtime (web/local-model-picker.js), from the placement core/local-llm.cjs reports */
 const tmp=fs.mkdtempSync(path.join(root,'picker-')),file=path.join(tmp,'picker.mjs');fs.copyFileSync(path.join(__dirname,'..','web','local-model-picker.js'),file);
 const {COPY}=await import(require('node:url').pathToFileURL(file).href);
 assert.equal(COPY.zh.placement({ngl:99,layers:48},'8k',false),'运行方式：全部放在显卡上，窗口 8k');
 assert.equal(COPY.zh.placement({ngl:30,layers:48},'4k',true),'运行方式：显卡放 30/48 层，其余放内存，窗口 4k（显存或内存不够，按较小的设置启动）');
 assert.equal(COPY.en.placement({ngl:0},'4k',true),'Running CPU only, 4k window (not enough memory for the first choice; started with less)');
 assert.equal(COPY.ja.placement({ngl:99},'8k',false),'実行方法：すべてグラフィックカード、コンテキスト長 8k');
});

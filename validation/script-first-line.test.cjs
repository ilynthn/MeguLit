// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 更新后第一次开游戏，一两分钟没有译文：每次开软件后的第一部游戏都把整本剧本重读一遍，台词一直等着。读过的剧本先用上，
   在后面再核对；真要第一次读时，游戏里说一句。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const threads=require('node:worker_threads'),{EventEmitter}=require('node:events'),{Worker}=threads;
let gate=null;
/* the real reader thread; its answer is held back while a test closes the gate (a slow disk) */
threads.Worker=class extends EventEmitter{constructor(file,options){super();const worker=new Worker(file,options),wait=gate?.(options.workerData);
 for(const name of ['message','error','exit'])worker.on(name,async value=>{await wait;this.emit(name,value);});}};
const scripts=require('../services/script-model.cjs');
const LINES=['長い距離、お疲れでしたでしょう。','扉の向こうには、誰もいなかった。','窓の外では、雨が降り続いている。'];
const profile={engine:'narrat',source:{scriptSemantics:true}};
function game(t){const top=fs.mkdtempSync(path.join(os.tmpdir(),'script-first-')),dir=path.join(top,'game'),root=path.join(top,'data');
 fs.mkdirSync(path.join(dir,'data'),{recursive:true});fs.writeFileSync(path.join(dir,'demo.exe'),'MZ');
 fs.writeFileSync(path.join(dir,'data','story.narrat'),'main:\n'+LINES.map(l=>'  narrate "'+l+'"\n').join(''));
 t.after(()=>{gate=null;fs.rmSync(top,{recursive:true,force:true});});return {root,exe:path.join(dir,'demo.exe')};}
/* what one start of MeguLit gives the script model: a line that comes while it is read waits in semanticHeld (core/hook-native.cjs emitSource) */
function start(){const shown=[],models=[],traced=[];return {shown,models,traced,trace(line){traced.push(line);},setScriptModel(m){this.scriptSync=m;models.push(m);},emitSource(...a){shown.push(a);}};}
const text=m=>JSON.stringify(m);
const until=async(ok,what)=>{for(let i=0;i<400&&!ok();i++)await new Promise(r=>setTimeout(r,25));assert.ok(ok(),what);};

test('a script read before is used at once after a restart; the first line does not wait for it to be read again',async t=>{
 const g=game(t);await scripts.bind(start(),g.root,g.exe,profile,true);
 const hooks=start();let open;
 gate=data=>data.force||data.check?new Promise(r=>{open=r;}):null;/* reading the game's files takes minutes */
 const work=scripts.bind(hooks,g.root,g.exe,profile,true);hooks.semanticHeld=['first line'];
 try{await until(()=>hooks.shown.length,'the line is shown while the script is still being read again');
  assert.match(text(hooks.models.at(-1)),/長い距離/,'with the script of the last time');assert.equal(hooks.semanticPending,false);
  assert.equal(hooks.traced.some(line=>/rebuild/.test(line)),false,'nothing waited for a rebuild');}
 finally{await until(()=>open,'the script is read again behind it');open();await work;}
 assert.equal(hooks.models.filter(Boolean).length,1,'the same script is not set twice');
});
test('a saved script that no longer holds is replaced once it has been read again',async t=>{
 const g=game(t);await scripts.bind(start(),g.root,g.exe,profile,true);
 const dir=path.join(g.root,'cache','script-model'),file=path.join(dir,fs.readdirSync(dir).find(f=>f.endsWith('.json'))),good=fs.readFileSync(file,'utf8');
 fs.writeFileSync(file,good.replaceAll('長い距離','古い読み方'));
 const hooks=start();await scripts.bind(hooks,g.root,g.exe,profile,true);
 assert.match(text(hooks.models.at(-1)),/長い距離/);assert.equal(fs.readFileSync(file,'utf8'),good);
 fs.writeFileSync(file,good.slice(0,20));/* cut short: read like a first time */
 const again=start();await scripts.bind(again,g.root,g.exe,profile,true);assert.match(text(again.models.at(-1)),/長い距離/);
});
test('while a script is read for the first time and a line waits, the game says so once, in the language of MeguLit',async t=>{
 const g=game(t),{Reader}=require('../services/reader.cjs');let open;gate=data=>data.saved?null:new Promise(r=>{open=r;});
 for(const [language,words] of [['zh',/剧本.*译文/],['ja',/シナリオ.*訳文/],['en',/script/]]){
  const said=[],hooks=Object.assign(start(),{profile,profileInput:{exe:g.exe},scriptAllowed:()=>true});
  Reader.prototype.refreshTextSource.call({gal:{hooks},root:g.root,prefs:()=>({}),textExe:g.exe,scriptExecutable:x=>x,uiLanguage:()=>language,emit:(event,data)=>said.push({event,...data})},{exe:g.exe});
  assert.ok(hooks.semanticBinding?.id,'the script is being read');hooks.semanticHeld=['first line'];
  await until(()=>said.length,'said while it waits');assert.equal(hooks.shown.length,0);
  await new Promise(r=>setTimeout(r,500));
  assert.equal(said.length,1);assert.equal(said[0].event,'reader-event');assert.match(said[0].message,words);
  hooks.semanticHeld=null;open();await hooks.semanticBinding.work;
  fs.rmSync(path.join(g.root,'cache'),{recursive:true,force:true});
 }
});

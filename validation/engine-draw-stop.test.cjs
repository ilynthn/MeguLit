// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const ED=require('../core/engine-draw.cjs'),{HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const on={...Profiles.profileFor({}),draw:{roles:true,embed:true,advhdInput:true,cmvsInput:true,fvpInput:true,minoriInput:true}};
const off=Profiles.profileFor({});
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-revoke-'));
 const tr=new ED.KrkrTransport(987,{tmp:dir,delay:1});tr.flush(ED.settings(on),new Map([['本文',{zh:'译文'}]]));
 return {dir,tr,clean(){clearTimeout(tr.timer);fs.rmSync(dir,{recursive:true,force:true});}};
}
function injected(file,methods,body){
 const originals={};for(const [key,fn] of Object.entries(methods)){originals[key]=fs[key];fs[key]=function(target,...args){return target===file?fn(originals[key],target,...args):originals[key](target,...args);};}
 let result;try{result=body();}catch(error){for(const k in originals)fs[k]=originals[k];throw error;}
 if(result?.then)return result.finally(()=>{for(const k in originals)fs[k]=originals[k];});
 for(const k in originals)fs[k]=originals[k];return result;
}
function denied(){return Object.assign(Error('test-owned control permission denied'),{code:'EACCES'});}
function hook(draw){const h=Object.create(HookNative.prototype);Object.assign(h,{engineDraw:draw,state:{},serial:0,profile:on,islandSources:new Map(),pageReset(){},notify(){},trace(){},capGiveWay(){},now:()=>1});return h;}
function stopped(error){return error.code==='READER_STOP_INCOMPLETE'&&error.message==='READER_STOP_INCOMPLETE';}

/* MeguLit 被杀掉时控制文件留在原处，还写着要藏字；游戏没关就重开 MeguLit，新的阅读层一个字还没有，原文先被藏掉了 */
test('重开 MeguLit 接上还开着的游戏：上一次留下的控制文件先收走，原文不会先没了',t=>{
 const f=fixture(),env={TEMP:process.env.TEMP,TMP:process.env.TMP,TMPDIR:process.env.TMPDIR};for(const k in env)process.env[k]=f.dir;
 const h=new HookNative({native:f.dir,hook:f.dir,logs:f.dir},()=>{},()=>{throw Error('no native spawn');});clearInterval(h.timer);h.trace=()=>{};
 t.after(()=>{for(const k in env)if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];f.clean();});
 assert.equal(fs.existsSync(f.tr.file),true);
 h.start({pid:987,hwnd:'1',name:'game',started:'133000000000000000'});
 assert.equal(fs.existsSync(f.tr.file),false);
});
/* 2026-12-31 吉原彼岸花（吉原彼岸花）, live: the bridge was started again while the game ran, and 「遊里」 with its reading came without its place for the rest
   of that run. KiriKiri remembers a file it did not find, so its script never saw the control file written after the deleted one. The script below
   looks where the engine does, every half second, with that memory */
test('吉里吉里的游戏还开着时重新连接：控制文件一直在，脚本读得到新的设置；游戏关了才删',t=>{
 const f=fixture(),profile=Profiles.profileFor({engine:'kirikiri',exe:'game.exe'});t.after(()=>f.clean());
 const file=ED.krkrControlPath(process.pid,f.dir);let missed=false;
 const read=()=>{if(missed)return '';try{return fs.readFileSync(file).toString('utf16le').slice(1);}catch{missed=true;return '';}};
 const open=()=>{const d=new ED.EngineDraw({profile,hiding:true,transport:new ED.KrkrTransport(process.pid,{tmp:f.dir,delay:1})});d.hurry();return d;};
 const first=open();assert.match(read(),/^#strings\r$/m);
 first.stop();assert.equal(read(),'#cfg roles=0 embed=0 zh=0\r\n','nothing is asked of the game while MeguLit is away');
 ED.clearLeft(process.pid,{tmp:f.dir});read();
 const second=open();assert.match(read(),/^#strings\r$/m);
 /* MeguLit was killed: its file still asks for everything */
 clearTimeout(second.transport.timer);ED.clearLeft(process.pid,{tmp:f.dir});assert.equal(read(),'#cfg roles=0 embed=0 zh=0\r\n');
 const gone=new ED.EngineDraw({profile,hiding:true,transport:Object.assign(new ED.KrkrTransport(process.pid,{tmp:f.dir,delay:1}),{pid:2**31-1})});gone.hurry();gone.stop();
 assert.equal(fs.existsSync(file),false);
});
test('a sharing violation during replacement keeps the new control pending until published',t=>{
 const f=fixture();t.after(()=>f.clean());
 t.mock.timers.enable({apis:['setTimeout']});
 const pending=f.tr.file+'.'+process.pid+'.tmp';
 const cfg={roles:false,advhdInput:true};
 injected(pending,{renameSync(){throw Object.assign(Error('open reader'),{code:'EPERM'});}},()=>{
  f.tr.flush(cfg);
  assert.match(fs.readFileSync(f.tr.file).toString('utf16le'),/roles=1/);
 });
 t.mock.timers.tick(1000);
 assert.match(fs.readFileSync(f.tr.file).toString('utf16le'),/roles=0 .*advhdInput=1/);
});
for(const next of ['original','stop'])test('pending control replacement is cancelled by '+next,t=>{
 const f=fixture();t.after(()=>f.clean());
 t.mock.timers.enable({apis:['setTimeout']});
 injected(f.tr.file+'.'+process.pid+'.tmp',{renameSync(){throw denied();}},()=>{
  f.tr.flush({roles:false,advhdInput:true});
 });
 if(next==='stop')f.tr.stop({terminal:true});
 else f.tr.write(ED.settings(on));
 t.mock.timers.tick(1000);
 if(next==='stop')assert.equal(fs.existsSync(f.tr.file),false);
 else assert.match(fs.readFileSync(f.tr.file).toString('utf16le'),/roles=1/);
});
test('locked control falls back to exact all-off bytes without stale table or entries',()=>{
 const f=fixture();try{
  injected(f.tr.file,{unlinkSync(){throw denied();}},()=>f.tr.stop());
  const b=fs.readFileSync(f.tr.file);assert.deepEqual([...b.subarray(0,2)],[255,254]);
  assert.equal(b.subarray(2).toString('utf16le'),'#cfg roles=0 embed=0 zh=0 advhdInput=0 cmvsInput=0 fvpInput=0 minoriInput=0\r\n');
  assert.equal(f.tr.last,'');
 }finally{f.clean();}
});
for(const failure of ['write','read','mismatch'])test('control '+failure+' failure rejects with retry evidence',()=>{
 const f=fixture();try{
  const methods={unlinkSync(){throw denied();}};
  if(failure==='write')methods.writeFileSync=()=>{throw denied();};
  if(failure==='read')methods.readFileSync=()=>{throw denied();};
  if(failure==='mismatch')methods.readFileSync=()=>Buffer.from('stale');
  injected(f.tr.file,methods,()=>assert.throws(()=>f.tr.stop(),e=>stopped(e)&&e.controlFile===f.tr.file&&!!e.cause&&e.unlinkError.code==='EACCES'));
 }finally{f.clean();}
});
test('already absent control succeeds without a fallback write',()=>{
 const f=fixture();try{fs.unlinkSync(f.tr.file);injected(f.tr.file,{writeFileSync(){throw Error('must not write');}},()=>f.tr.stop());}finally{f.clean();}
});
test('inactive sync is reversible, while terminal stop blocks late profile, reply and scheduled writes',async()=>{
 const f=fixture();try{
  const d=new ED.EngineDraw({profile:on,transport:f.tr});clearTimeout(f.tr.timer);f.tr.flush(d.cfg);
  d.setProfile(off);assert.equal(fs.existsSync(f.tr.file),false);assert.equal(d.closed,undefined);
  d.setProfile(on);f.tr.flush(d.cfg);assert.match(fs.readFileSync(f.tr.file).toString('utf16le'),/roles=1/);
  injected(f.tr.file,{unlinkSync(){throw denied();},writeFileSync(){throw denied();}},()=>assert.throws(()=>d.stop(),stopped));
  const before=fs.readFileSync(f.tr.file);
  d.setProfile(on);d.sync();
  f.tr.write(ED.settings(on));f.tr.flush(ED.settings(on));await tick();
  assert.deepEqual(fs.readFileSync(f.tr.file),before);assert.equal(d.active,false);
  d.stop();assert.equal(fs.existsSync(f.tr.file),false);
 }finally{f.clean();}
});
test('failed control stop awaits the actual owned Node helper, shares pending work and then permits retry',async()=>{
 const f=fixture();let child;
 try{
  const d=new ED.EngineDraw({profile:on,transport:f.tr});clearTimeout(f.tr.timer);
  child=spawn(process.execPath,['-e',"process.stdin.resume();process.stdout.write('ready\\n');process.stdin.on('end',()=>setTimeout(()=>process.exit(0),100));"],{windowsHide:true,stdio:['pipe','pipe','pipe']});
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('helper ready timeout')),2000);child.stdout.once('data',()=>{clearTimeout(t);resolve();});child.once('error',e=>{clearTimeout(t);reject(e);});});
  const h=hook(d);const nativePairs=[['日','ひ',0]];h.sourceRuby=new Map([['日',nativePairs]]);h.nativeRuby={keys:['日'],pairs:nativePairs,pid:987,started:'owned'};h.process=child;const messages=[];h.send=m=>{messages.push(m);child.stdin.write(JSON.stringify(m)+'\n');};
  await injected(f.tr.file,{unlinkSync(){throw denied();},writeFileSync(){throw denied();}},async()=>{
   let settled=false;const p=h.stop(false);assert.equal(h.sourceRuby.has('日'),false,'native readings retire before an async helper or control stop can settle');assert.equal(h.nativeRuby,null);assert.equal(p,h.stop(true));p.finally(()=>{settled=true;}).catch(()=>{});
   await tick();assert.equal(settled,false);assert.equal(h.disposed,true);assert.equal(child.exitCode,null);
   assert.doesNotThrow(()=>h.start({pid:1,hwnd:'1',name:'a',started:'1234567890'}));
   await assert.rejects(p,e=>stopped(e)&&stopped(e.cause));
  });
  assert.equal(child.exitCode,0);assert.equal(messages[0].type,'quit');assert.equal(h.engineDraw,d);assert.ok(h.stopError);assert.equal(h.stopPending,null);
  await h.stop();assert.equal(h.engineDraw,null);assert.equal(h.stopError,null);assert.equal(fs.existsSync(f.tr.file),false);
 }finally{if(child&&child.exitCode==null&&child.signalCode==null){child.kill();await new Promise(r=>{const t=setTimeout(r,2000);child.once('close',()=>{clearTimeout(t);r();});});}f.clean();}
});
test('configure fire-and-forget stop observes rejection and preserves reversible identity',async()=>{
 const f=fixture();const unhandled=[];const watch=e=>unhandled.push(e);process.on('unhandledRejection',watch);
 try{
  const d=new ED.EngineDraw({profile:on,transport:f.tr});clearTimeout(f.tr.timer);const h=hook(d);
  await injected(f.tr.file,{unlinkSync(){throw denied();},writeFileSync(){throw denied();}},async()=>{
   h.configure({bindEnabled:false},{gameProcessId:0});await tick();await tick();assert.ok(h.stopError);assert.equal(h.disposed,undefined);
   h.start({pid:1,hwnd:'1',name:'a',started:'1234567890'});assert.equal(h.process,null);
  });
  assert.deepEqual(unhandled,[]);await h.stop(false);assert.equal(h.disposed,undefined);assert.equal(h.stopError,null);
  const sentinel=Error('refresh reached before any helper lookup');let refreshed=0;h.drawSync=()=>{refreshed++;throw sentinel;};
  assert.throws(()=>h.start({pid:1,hwnd:'1',name:'a',started:'1234567890'}),e=>e===sentinel);assert.equal(refreshed,1);
 }finally{process.removeListener('unhandledRejection',watch);f.clean();}
});

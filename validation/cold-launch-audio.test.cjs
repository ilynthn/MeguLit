// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Bg=require('../services/background-games.cjs');
test('automatic capture waits for idle and foreground launch waits until its helper has restored audio and exited',async()=>{
 const idle={idleMs:600000,ac:true,fullscreen:false,cpu:.02};
 assert.equal(await Bg.idle('',{reading:async()=>idle}),true);
 assert.equal(await Bg.idle('',{reading:async()=>({...idle,idleMs:0})}),false);
 let finish,stop=false,word='';const child={stdin:{end:()=>{stop=true;}},kill:()=>assert.fail('graceful stop must finish first')};
 Bg.capture({helper:'fake.exe',exe:'game.exe'},['game.exe','capture.dll','report','45'],v=>word=v,{execute:(_f,_a,opts,cb)=>{assert.equal(opts.windowsHide,true);finish=cb;return child;}});
 assert.equal(await Bg.idle('',{reading:async()=>idle}),false);
 let foregroundReady=false;const launch=Bg.foreground().then(()=>{foregroundReady=true;});
 await new Promise(r=>setImmediate(r));assert.equal(stop,true);assert.equal(foregroundReady,false);
 finish(null,'cancelled');await launch;assert.equal(word,'cancelled');assert.equal(foregroundReady,true);
 assert.equal(await Bg.idle('',{reading:async()=>idle}),false);
});
test('foreground audio recovery targets only a positive PID and is best effort',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'audio-launch-'));fs.mkdirSync(path.join(root,'native'));fs.writeFileSync(path.join(root,'native','ColdCapture64.exe'),'');
 try{let calls=0;const execute=(file,args,opts,cb)=>{calls++;assert.deepEqual(args,['--unmute','42']);assert.equal(opts.windowsHide,true);cb(null);};assert.equal(await Bg.unmute(root,0,{execute}),false);assert.equal(await Bg.unmute(root,42,{execute}),true);assert.equal(calls,1);assert.equal(await Bg.unmute(root,42,{execute:(_f,_a,_o,cb)=>cb(Error('device unavailable'))}),false);}finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('native audio guard restores both original mute states and survives capture termination',()=>{
 const native=path.join(__dirname,'..','native'),cs=fs.readFileSync(path.join(native,'ColdCapture.cs'),'utf8'),desk=fs.readFileSync(path.join(native,'ColdDesk.cs'),'utf8');
 assert.match(cs,/EnumAudioEndpoints\(0,1,out devices\)/);assert.match(cs,/SetDevice\(dev,pid,mute\)/);
 assert.match(cs,/while\(!stop&&!owner.HasExited&&!game.HasExited\)/);assert.match(cs,/finally\{\s*observed=prior\.Count;\s*ok=Restore\(\)&&ok;\s*owner.Dispose\(\);game.Dispose\(\);\s*\}/);assert.match(cs,/finally\{bool safe=StopAudio\(\)/);assert.match(cs,/KILL_ON_JOB_CLOSE|Marshal.WriteInt32\(limits,16,0x2000\)/);
 assert.match(desk,/finally\{\s*Cleanup\(\)/);assert.match(desk,/StopAudioGuards\(\);RestoreAudio\(\);if\(Job!=IntPtr.Zero\)/);
 if(process.platform==='win32'){const {spawnSync}=require('node:child_process');const compiler=path.join(process.env.WINDIR||'C:/Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');const r=spawnSync(process.execPath,[path.join(__dirname,'helpers/cold-audio-state-selftest.cjs'),compiler],{windowsHide:true,encoding:'utf8',timeout:180000});assert.equal(r.status,0,[r.error?.message,r.signal,r.stdout,r.stderr].filter(Boolean).join('\n'));assert.match(r.stdout,/fresh wrappers retain original: pass/);}
});

test('a helper spawn error releases the cold-run exit barrier without an exit event',async()=>{
 const {runOne}=require('../services/cold-test-run.cjs');const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cold-spawn-'));const child=new EventEmitter();child.stdout=new PassThrough();child.stdin={write:()=>{}};child.kill=()=>{};
 try{const result=runOne({exe:'never-started.exe',runDir:root},{helper:'missing.exe',spawn:()=>{setImmediate(()=>{child.emit('error',Error('ENOENT'));child.emit('close',-1);});return child;}});
 const r=await result;assert.equal(r.end,'helper-error');assert.match(r.errors[0],/ENOENT/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

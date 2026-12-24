// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (PR 2720 review): a KiriKiri game nobody calibrated stood at [s] for a second (title, options, settings page), so the plugin said
   ToMe_SCRIPT stopped=1 (#window, native/krkrtext/script.inc st.stopTick). Then the run's profile changed (the engine file's advice turned off,
   or the exe hash met a seed): the control file lost #window, the plugin stopped looking at the script and never said stopped=0. The kernel
   kept every later line as "not a line (the script stands)" and the bridge kept the stream choice and every write-back closed: no reader line
   and the game's own text not hidden for the rest of the run. Checked here on the producer functions of script.inc (stand-in KAG layers of
   krkr-hide-names.test.cjs, no game, no DLL), on the kernel, and in the bridge's own --self-test. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),vm=require('node:vm');
const ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const root=path.join(__dirname,'..'),file=path.join(__dirname,'krkr-hide-names.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(__dirname);rig._compile(source.slice(0,source.indexOf("\ntest('"))+'\nmodule.exports={stage,js,slice};',file);
const {stage,js,slice}=rig.exports;
const advised=Profiles.profileFor({engine:'kirikiri'}),adviceOff=Profiles.profileFor({engine:'kirikiri',advice:false});
const control=p=>ED.krkrControlText(ED.settings(p),new Map());
const write=(f,t)=>fs.writeFileSync(f,Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(t,'utf16le')]));
const on=()=>{const s=stage({ctl:control(advised)});
 vm.runInContext('Array.prototype.erase=function(i){this.splice(i,1);};',s.h.sandbox);
 vm.runInContext(js(slice('st.vis=function','   /* the face the latest')).replace(/\(d\*\)/g,'(...d)'),s.h.sandbox);
 s.h.Layer.drawText=function(){};s.h.kag.current=s.msg;s.h.kag.inSleep=false;return s;};

test('the profile of the run drops #window while the script stands: the plugin takes its stop back',()=>{
 assert.match(control(advised),/#window/);assert.doesNotMatch(control(adviceOff),/#window/,'the advice off writes no #window');
 const s=on(),said=()=>s.h.reports.filter(r=>r.startsWith('ToMe_SCRIPT')).map(r=>r.slice(-15)),tick=n=>{for(let i=0;i<n;i++)s.st.vis();};
 tick(5);s.h.kag.inSleep=true;tick(30);assert.deepEqual(said(),['stopped=1 ran=0']);
 /* the control file the kernel writes after the change; the script still stands */
 write(s.h.ctlFile,control(adviceOff));tick(10);
 assert.ok(!s.st.cfg.window,'#window is gone from the plugin');
 assert.deepEqual(said(),['stopped=1 ran=0','stopped=0 ran=0'],'the stop is taken back');
 /* the story goes on: nothing stands any more */
 s.h.kag.inSleep=false;tick(20);s.say(s.msg,'「はい」');tick(20);assert.equal(s.st.stopped,0);
 /* MeguLit stops asking (no control file): the same */
 const t=on(),tt=n=>{for(let i=0;i<n;i++)t.st.vis();};tt(5);t.h.kag.inSleep=true;tt(30);
 assert.equal(t.st.stopped,1);fs.rmSync(t.h.ctlFile);tt(10);assert.equal(t.st.stopped,0);
});

test('a stop said under #window keeps no line of a run whose profile no longer asks for it',t=>{
 const lines=[];let now=10000;
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>{if(m.hookSource)lines.push(m.hookSource);},()=>{},()=>now);
 h.trace=()=>{};h.send=()=>{};t.after(()=>h.stop());
 h.profile=advised;h.scriptState(true,false);
 now+=100;h.source({text:'「ここに文字の見本が出ます」',thread:'a'},'KiriKiriZ');assert.deepEqual(lines,[],'under #window the standing script still keeps its page');
 h.profile=adviceOff;
 for(const text of ['「はい」','「今日はいい天気だね」','「そうだね」']){now+=1500;h.source({text,thread:'a'},'KiriKiriZ');}
 assert.deepEqual(lines,['「はい」','「今日はいい天気だね」','「そうだね」']);
});

test('the bridge drops its own stop with #window, checked by --self-test',()=>{
 const bridge=fs.readFileSync(path.join(root,'native/HookBridge.cs'),'utf8');
 assert.ok(bridge.includes('if(!ScriptWindowSelfTest()){Console.Error.WriteLine("FAIL a script stop kept after the profile dropped #window");return 3;}'));
 assert.match(bridge,/if\(!ProfileScriptWindow&&EngineScriptStopped\)\{EngineScriptStopped=false;/);
});

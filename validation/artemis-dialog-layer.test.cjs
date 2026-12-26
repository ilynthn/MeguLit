// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-）, Artemis IET, live). The reader kept its last line where the
   game shows no text: over the notice and the logos after a soft reset and on the title that follows them, and under the
   full-screen menu. The EmbedArtemis hook reported printed text only; nothing said that the text window was away.

   The hook now reports what the game's own script tags do to top-level layers (native/megulithook/ArtemisTags.h); the
   game's version layer names its text window (source.artemisDialogLayer = 900) and the reader's line leaves and comes
   back with that layer. Replayed here are the hook's lines as logged live (hook-diagnostics "info"), through the whole
   chain: HookBridge's reading of a hook line -> HookNative on the bridge's output -> the reader's visibility (Immersion,
   fed the way services/reader.cjs feeds it). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{spawnSync}=require('node:child_process');
const {compileRoslyn,findRoslynCompiler}=require('./helpers/roslyn-compile.cjs');
const {HookNative}=require('../core/hook-native.cjs'),{Immersion}=require('../core/immersion.cjs'),P=require('../core/profiles/index.cjs');
const sha='7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51';
const RICORDO=()=>P.profileFor({engine:'artemis',exe:'Ricordo.exe',exeSha256:sha});
const L='ToMe_ARTEMIS_LAYER ';
const LINE='数年……。早けりゃ来年にもローマに呼び戻されるだろうさ。',NEXT='それは構わねえけどな……。';

/* The hook's lines as logged live on 2026-12-06 (hook-diagnostics.log, "info 0 ToMe_ARTEMIS_LAYER ..."), every one in its
   order: "<ms since the previous line> <what>", where boot / del <id> / msg <id> / on <id> / off <id> stand for
   ev=boot / ev=del id= / ev=msg id= / ev=visible id= value=1 / value=0. 900 is the text window, 910 the name plate; the
   other layers are the game's backgrounds, buttons, menus and save slots.
     softReset  T pressed on a line: the notice, the logos, up to the title's TAP TO START (36 s)
     load       the title's Load, slot 1 confirmed: the engine resets and replays the scene up to the saved line
     menu       right click on a line (PALETTE MENU), 3.3 s later right click again
     lines      five clicks through the scene: the window is closed and opened for each line */
const LIVE=Object.fromEntries(Object.entries({
 softReset:[
  '0 boot;11 del -10;107 del 1;387 del 5000;4 del 1;341 del 1;9511 del 1;22 del 1;9527 del 1;13482 del 1;1640 del 1;1423 del 10000'].join(''),
 load:[
  '0 msg 6010.2.0.0.2;0 msg 6010.2.1.0.2;0 del 6010;0 del 10000;0 msg 3050.2.0.1;0 del 3050;0 msg 3060.1.0.1;0 msg 3060.1.0.2;0 msg 3060.1.0.3;',
  '0 msg 3060.1.1.1;0 msg 3060.1.1.2;0 msg 3060.1.1.3;1 msg 3060.1.2.1;0 msg 3060.1.2.2;0 msg 3060.1.2.3;0 msg 3060.1.3.1;0 msg 3060.1.3.2;',
  '0 msg 3060.1.3.3;0 msg 3060.1.4.1;0 msg 3060.1.4.2;0 msg 3060.1.4.3;0 msg 3060.1.5.1;0 msg 3060.1.5.2;0 msg 3060.1.5.3;0 del 3060;0 msg 3070.1.1.0;',
  '0 msg 3070.1.1.1;1 msg 3070.1.1.2;0 msg 3070.1.1.3;0 del 3070;1 del 10000;9 boot;4 del -10;25 del 10000;19 del 900;0 del 910;9 del 900;0 del 910;',
  '2 msg 910.1;0 on 910;0 msg 900.1;0 on 900;3 del 901;1 msg 910.1;0 del 910;0 msg 900.1;2 del 900;0 del 910;1 msg 910.1;0 on 910;0 msg 900.1;1 on 900;',
  '0 del 901;2 del 2000;2 msg 910.1;0 del 910;0 msg 900.1;0 del 900;0 del 910;1 msg 910.1;0 on 910;0 msg 900.1;0 on 900;1 del 901;3 msg 910.1;0 del 910;',
  '0 msg 900.1;1 del 900;0 del 910;1 msg 910.1;1 on 910;0 msg 900.1;0 on 900;0 boot;221 del -10;11 del 10000;206 on 900;0 on 910;6 msg 900.1;0 del 900;',
  '1 msg 900.1;0 on 900;0 msg 910.1;0 del 910;0 msg 910.1;67 on 910;331 del 10000;9 del 901;0 msg 900.1'].join(''),
 menu:[
  '0 del 5000;0 off 900;0 off 910;135 del 10000;3216 del 3000;0 on 900;0 on 910'].join(''),
 lines:[
  '0 msg 910.1;0 del 910;0 msg 900.1;200 del 900;0 del 910;17 msg 910.1;64 on 910;0 msg 900.1;0 on 900;314 del 901;1206 msg 910.1;0 del 910;0 msg 900.1;',
  '200 del 900;0 del 910;18 msg 910.1;68 on 910;0 msg 900.1;1 on 900;336 del 901;2938 del 901;1773 msg 910.1;0 del 910;1 msg 900.1;199 del 900;0 del 910;',
  '17 msg 910.1;71 on 910;0 msg 900.1;0 on 900;315 del 901;1164 msg 910.1;0 del 910;0 msg 900.1;200 del 900;0 del 910;16 msg 910.1;70 on 910;0 msg 900.1;',
  '0 on 900;325 del 901'].join('')
}).map(([name,text])=>[name,text.split(';').map(entry=>{const [ms,what,id]=entry.split(' ');
 return [Number(ms),L+(what==='boot'?'ev=boot':what==='on'||what==='off'?'ev=visible id='+id+' value='+(what==='on'?1:0):'ev='+what+' id='+id)];})]));

let built;
test.after(()=>{if(built)fs.rmSync(built.root,{recursive:true,force:true});});
/* HookBridge's own reading of each hook line (native/HookBridge.cs EngineInfo), in order: the message, or null */
function bridge(lines){
 built??=(()=>{
  const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-artemis-layer-')),fixture=path.join(root,'IetReplay.exe');
  const sources=['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:IetReplay','/out:'+fixture,
   ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name=>'/reference:'+name+'.dll'),
   path.join(__dirname,'helpers','artemis-iet-replay.cs'),...sources.map(name=>path.join(__dirname,'../native',name+'.cs'))]);
  return {root,fixture,n:0};})();
 const stepFile=path.join(built.root,'steps-'+(++built.n)+'.json');fs.writeFileSync(stepFile,JSON.stringify(lines.map(info=>({info}))));
 const r=spawnSync(built.fixture,['{}',stepFile],{cwd:built.root,env:{...process.env,MEGULIT_ROOT:built.root,MEGULIT_WORK:built.root},encoding:'utf8',windowsHide:true,timeout:30000});
 assert.ifError(r.error);assert.equal(r.status,0,r.stderr);
 const out=r.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line)).filter(m=>m.type==='info').map(m=>m.message);
 assert.equal(out.length,lines.length);return out;
}

/* The bridge's output lines reach HookNative through its real child-process reader; what it emits reaches the reader's
   visibility the way services/reader.cjs passes it on. Time is the test's: timers and both clocks move with step(). */
async function rig(t,{profile=RICORDO(),immersion=true,detection='hook'}={}){
 t.mock.timers.enable({apis:['setTimeout']});
 let now=100000;const seen=[],visibility=[];
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-');t.after(()=>{for(const d of [native,hook,logs])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const im=new Immersion(m=>{if(Object.prototype.hasOwnProperty.call(m,'dialogVisible'))visibility.push(m.dialogVisible);},()=>now);
 im.configure({immersion,dialogDetection:detection});
 const h=new HookNative({native,hook,logs},e=>{seen.push(e);if(e.type==='hookDialog')im.engine(e.visible,e.engine,e.settled===true);},()=>child,()=>now);
 clearInterval(h.timer);t.after(()=>clearInterval(h.timer));
 im.boxKnown=()=>h.textBoxKnown===true;
 h.start({pid:process.pid,hwnd:'1',name:'Ricordo.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.profile=profile;
 const flush=async()=>{for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const step=async ms=>{for(let left=ms;left>0;left-=50){const d=Math.min(50,left);now+=d;t.mock.timers.tick(d);im.tick();}await flush();};
 const line=text=>{im.source(text,'','live');im.tick();};
 const play=async(entries,messages)=>{for(let i=0;i<entries.length;i++){await step(entries[i][0]);if(messages[i]){out.write(JSON.stringify(messages[i])+'\n');await flush();im.tick();}}};
 return {h,im,seen,visibility,step,line,play,dialog:()=>seen.filter(e=>e.type==='hookDialog').map(e=>e.visible)};
}
const messagesOf=entries=>bridge(entries.map(e=>e[1]));
const roslyn={skip:!findRoslynCompiler()&&'Roslyn csc not found'};

test('a soft reset: the last line leaves with the text window and stays away over the notice, the logos and the title',roslyn,async t=>{
 const r=await rig(t),entries=LIVE.softReset,messages=messagesOf(entries);
 r.line(LINE);await settled(r);assert.equal(r.im.visible,true,'the line is up before the reset');
 assert.equal(entries[0][1],L+'ev=boot');
 await r.play(entries.slice(0,1),messages.slice(0,1));
 await r.step(500);
 assert.equal(r.im.visible,false,'half a second after the reset the reader shows no line');
 await r.play(entries.slice(1),messages.slice(1));
 await r.step(3000);
 assert.equal(r.im.visible,false,'nor over the notice, the logos and the title, whatever their own layers do');
 assert.deepEqual(r.dialog(),[false],'the text window is said to be away once');
});

test('loading a save after the reset brings the reader back with the saved line',roslyn,async t=>{
 const r=await rig(t),entries=LIVE.softReset,messages=messagesOf(entries);
 r.line(LINE);await settled(r);
 await r.play(entries,messages);await r.step(3000);assert.equal(r.im.visible,false);
 await r.play(LIVE.load,messagesOf(LIVE.load));r.line(NEXT);await r.step(1000);
 assert.equal(r.im.visible,true,'the loaded game\'s text window is on screen: so is the reader');
 assert.equal(r.im.currentText,NEXT);
 assert.equal(r.dialog().at(-1),true);
});

test('the full-screen menu: the line leaves while the menu is open and comes back when it closes',roslyn,async t=>{
 const r=await rig(t),entries=LIVE.menu,messages=messagesOf(entries);
 r.line(NEXT);await settled(r);assert.equal(r.im.visible,true);
 const off=entries.findIndex(e=>e[1]===L+'ev=visible id=900 value=0'),on=entries.findIndex(e=>e[1]===L+'ev=visible id=900 value=1');assert.ok(off>=0&&on>off);
 await r.play(entries.slice(0,off+1),messages.slice(0,off+1));
 await r.step(500);
 assert.equal(r.im.visible,false,'half a second after the menu opened the reader shows no line');
 await r.play(entries.slice(off+1,on),messages.slice(off+1,on));
 assert.equal(r.im.visible,false,'nor for as long as the menu stays open');
 await r.play(entries.slice(on),messages.slice(on));
 await r.step(400);
 assert.equal(r.im.visible,true,'the menu closed: the line is back');
 assert.equal(r.im.currentText,NEXT,'the same line');
 assert.deepEqual(r.dialog(),[false,true]);
});

for(const immersion of [true,false])test('five clicks through the scene, the window closed and opened for a new line four times: the reader never leaves (immersion '+(immersion?'on':'off')+')',roslyn,async t=>{
 const r=await rig(t,{immersion}),entries=LIVE.lines,messages=messagesOf(entries);
 r.line(LINE);await settled(r);r.visibility.length=0;
 const closed=messages.filter(m=>m?.ev==='del'&&m.id==='900').length;assert.equal(closed,4,'the replay does close the text window');
 for(let i=0;i<entries.length;i++){await r.play([entries[i]],[messages[i]]);if(messages[i]?.ev==='visible'&&messages[i].id==='900')r.line('台詞'+i);}
 await r.step(2000);
 assert.deepEqual(r.dialog().filter(v=>v===false),[],'the text window is never said to be away');
 assert.ok(!r.visibility.includes(false),'the reader never hides: '+JSON.stringify(r.visibility));
 assert.equal(r.im.visible,true);
});

/* 2026-12-26 (Ricordo, a fresh install, live): 2.4 s after a click the wait marker was taken for gone while it stood on the screen; the text window
   had said nothing since it opened. The line's text is hidden in the game, so the box stood empty until the next click. */
test('the wait marker lost from the picture while the text window is open: the line stays; the window\'s own word still takes it away',roslyn,async t=>{
 const r=await rig(t,{detection:'marker'}),open=LIVE.lines.slice(0,9),messages=messagesOf(open);
 assert.equal(open.at(-1)[1],L+'ev=visible id=900 value=1');
 await r.play(open,messages);r.line(LINE);await r.step(6000); // the second line in the same window
 r.im.input();r.line(NEXT);await settled(r);
 r.im.marker(true);await r.step(800);r.im.marker(false);
 await r.step(12000);
 assert.equal(r.im.visible,true,'the text window is open: the line stays on the screen');
 const menu=LIVE.menu,said=messagesOf(menu),on=menu.findIndex(e=>e[1]===L+'ev=visible id=900 value=1');
 await r.play(menu.slice(0,on),said.slice(0,on));
 assert.equal(r.im.visible,false,'the menu switches the text window off: the line leaves with it');
 await r.play(menu.slice(on),said.slice(on));await r.step(400);
 assert.equal(r.im.visible,true,'and comes back with it');
});

test('immersion off: the reader still follows the text window out and back',roslyn,async t=>{
 const r=await rig(t,{immersion:false}),entries=LIVE.menu,messages=messagesOf(entries);
 r.line(NEXT);await settled(r);
 const on=entries.findIndex(e=>e[1]===L+'ev=visible id=900 value=1');
 await r.play(entries.slice(0,on),messages.slice(0,on));assert.equal(r.im.visible,false);
 await r.play(entries.slice(on),messages.slice(on));await r.step(400);assert.equal(r.im.visible,true);
});

test('an Artemis game whose text window layer is not declared ignores the layer facts',roslyn,async t=>{
 const r=await rig(t,{profile:P.profileFor({engine:'artemis'})});
 r.line(LINE);await settled(r);
 for(const entries of [LIVE.softReset,LIVE.menu]){await r.play(entries,messagesOf(entries));await r.step(1000);}
 assert.deepEqual(r.dialog(),[]);assert.equal(r.im.visible,true);
});

test('the key is the version layer\'s, an integer, off by default; the reader service passes the window state on as settled',()=>{
 assert.ok(fs.readFileSync(path.join(__dirname,'../services/reader.cjs'),'utf8').includes("if(message.type==='hookDialog')this.immersion.engine(message.visible,message.engine,message.settled===true);"));
 assert.equal(RICORDO().source.artemisDialogLayer,900);
 assert.equal(P.profileFor({engine:'artemis'}).source.artemisDialogLayer,null);
 const {DOMAINS}=require('../core/profiles/domains.cjs');
 assert.deepEqual(DOMAINS['source.artemisDialogLayer'],{number:[0,2147483647],nullable:true,int:true,layer:'version'});
});

test('the process going away shows a hidden line again and forgets the window',async t=>{
 const r=await rig(t);const layer=require('../core/artemis-dialog-layer.cjs');
 layer.receive(r.h,{type:'hookArtemisLayer',ev:'boot'});await r.step(layer.SETTLE_MS+50);
 assert.deepEqual(r.dialog(),[false]);
 layer.reset(r.h);
 assert.deepEqual(r.dialog(),[false,true]);assert.equal(r.h.artemisLayer,null);
});
async function settled(r){await r.step(800);}

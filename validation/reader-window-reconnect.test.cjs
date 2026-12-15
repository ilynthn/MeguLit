// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-window-reconnect-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
process.env.MEGULIT_RELAY_BASE='off';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const {GalNative}=require('../core/gal-native.cjs'),{Reader}=require('../services/reader.cjs');
const ready={type:'ready',hotkey:true,coverEnabled:true,interfaceMode:'normal'};
const bound={type:'bound',bound:true,gameProcessId:process.pid,gameStarted:'639000000000000111',gameHwnd:'321',processName:'Fixture',interfaceMode:'translation',coverEnabled:true};
const lost={type:'bound',bound:false};
const input={type:'readerInput',complete:true,skipHeld:true};
function fixture(t,{attached=true}={}){
 t.mock.timers.enable({apis:['setTimeout','Date'],now:1000000});
 const dir=fs.mkdtempSync(path.join(root,'bridge-')),events=[],children=[],health=[],writes=[];
 fs.writeFileSync(path.join(dir,'GalWindowBridge.exe'),'');
 const spawn=(_exe,args,options)=>{
  assert.equal(options.windowsHide,true);assert.deepEqual(args,['88','789']);
  const c=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:null,sent:[],sideBySide:options.env.MEGULIT_SIDE_BY_SIDE,
   say(m){c.stdout.write(JSON.stringify(m)+'\n');},
   die(code=1){c.exitCode=code;c.emit('exit',code,null);c.emit('close',code,null);}
  });
  c.stdin.on('data',data=>c.sent.push(JSON.parse(String(data))));
  c.stdin.on('finish',()=>{if(c.exitCode===null)c.die(0);});
  children.push(c);return c;
 };
 const runtime={root,folder:dir,libraryOnly:()=>false,readerReady:true,readerError:'',config:()=>({}),
  services:()=>({gameEvent:async()=>{}}),emit:(kind,m)=>{if(kind==='reader-health')health.push(m);}};
 const reader=Object.assign(Object.create(Reader.prototype),{root,runtime,folder:dir,gamePid:process.pid,gameBirth:bound.gameStarted,
  pendingLines:[],visualIdentity:process.pid+'|'+bound.gameStarted,immersion:{bind(){},choices(){},skip(){},input(){},resetLine(){}},logVisibility(){},runningScanDone:true});
 const g=reader.gal=new GalNative({native:dir,config:dir,logs:dir,hook:dir,overlayHwnd:'789'},88,m=>{
  events.push(m);
  if(m.type!=='gameClosed'&&(!m.gameStarted||m.gameStarted===bound.gameStarted)&&(m.type==='hook'||m.bound!==undefined||m.type==='error'))reader.event(m);
 },spawn);
 clearInterval(g.hooks.timer);
 t.after(async()=>{if(!g.stopped)await g.stop();});
 // Only the window bridge runs. No native text reader, filesystem lookup or game launch.
 g.hooks.configure=()=>{};g.hooks.trace=()=>{};g.hooks.send=m=>writes.push(m);
 g.controller.apply=()=>events.push({type:'applyProfile'});g.controller.modeChanged=()=>{};g.styleSync.configure=()=>{};
 const result={g,reader,runtime,events,children,health,writes,old:children[0],tick:ms=>t.mock.timers.tick(ms),get current(){return children.at(-1);}};
 if(!attached)return result;
 g.preferences={...g.preferences,bindEnabled:true,gameProcess:'Fixture',interfaceMode:'translation',hookProfile:'embed',hookHide:true};
 g.hooks.target={pid:bound.gameProcessId,started:bound.gameStarted,hwnd:bound.gameHwnd};
 g.state={...bound,hotkey:true};g.hooks.notify({hookActive:true,receivedText:true,hookSequence:1,hookSource:'以前の台詞です。',hookSourceOrigin:'history'});
 events.length=0;
 return result;
}
test('default configuration accepts the first game and its dialogue without a prior auto-bind preference',t=>{
 const r=fixture(t,{attached:false});
 r.old.say(ready);
 assert.equal(r.old.sent.find(m=>m.type==='configure').bindEnabled,false);
 r.old.say(bound);
 assert.equal(r.g.state.gameHwnd,bound.gameHwnd);
 assert.equal(r.g.preferences.bindEnabled,true);
 r.g.hooks.notify({hookActive:true,receivedText:true,hookSequence:1,hookSource:'初めての台詞です。',hookSourceOrigin:'history'});
 assert.ok(r.events.some(m=>m.hookSource==='初めての台詞です。'));
});
test('disabling a requested first binding rejects a late game until the player deliberately binds again',t=>{
 const r=fixture(t,{attached:false});
 r.old.say(ready);
 r.g.save({...r.g.preferences,bindEnabled:true,gameProcess:'Fixture'});
 r.g.save({...r.g.preferences,bindEnabled:false});
 r.old.say(bound);
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.preferences.bindEnabled,false);
 r.g.bind('432',r.g.preferences);
 r.old.say({...bound,gameHwnd:'432'});
 assert.equal(r.g.state.gameHwnd,'432');
});
test('explicit unbind followed by another default configure still rejects unsolicited bindings',t=>{
 const r=fixture(t,{attached:false});
 r.old.say(ready);
 r.g.send({type:'unbind'});
 r.g.save({...r.g.preferences});
 r.old.say(bound);
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.preferences.bindEnabled,false);
});
test('after an unexpected exit only a new ready bridge receives the exact owner and a fresh source is requested',t=>{
 const r=fixture(t),prefs={...r.g.preferences};
 r.old.die();r.tick(900);
 assert.equal(r.children.length,2);
 assert.ok(!r.old.sent.some(m=>m.type==='bindProcess'));
 assert.ok(!r.current.sent.some(m=>m.type==='bindProcess'));
 assert.equal(r.g.state.hookSource,null);
 r.current.say(ready);
 assert.deepEqual(r.current.sent.filter(m=>m.type==='bindProcess'),[{type:'bindProcess',pid:String(process.pid),started:bound.gameStarted}]);
 assert.equal(r.current.sent.find(m=>m.type==='configure').bindEnabled,false,'no broad fallback by process name');
 r.current.say({...lost,interfaceMode:'translation',gameAttached:false});
 r.current.say({...bound,gameHwnd:'432'});
 assert.equal(r.g.state.bound,true);
 assert.ok(r.writes.some(m=>m.type==='rescan'));
 assert.deepEqual(r.g.preferences,prefs);
 assert.ok(!r.events.some(m=>m.type==='applyProfile'));
 assert.ok(!fs.existsSync(path.join(r.g.folder,'gal-preferences.json')));
 assert.equal(r.runtime.readerError,'');
 assert.ok(!r.health.some(m=>m.error));
 assert.ok(!r.events.some(m=>m.hookSource));
 r.tick(30000);
 assert.equal(r.current.sent.filter(m=>m.type==='bindProcess').length,1);
});
test('late output on a dead window bridge cannot trigger input, overwrite the new binding or renew a retry',t=>{
 const r=fixture(t);
 r.old.die();r.tick(900);r.current.say(ready);r.current.say({...bound,gameHwnd:'432'});
 r.events.length=0;
 r.old.say(input);r.old.say(bound);r.old.say({type:'readerPointer',x:1,y:1});r.old.die();
 r.tick(2000);
 assert.ok(!r.events.some(m=>m.type==='readerInput'||m.type==='readerPointer'||m.type==='bound'));
 assert.equal(r.g.state.gameHwnd,'432');
 assert.equal(r.children.length,2);
});
test('a reused PID with another birth is rejected before restoring any settings or presenting a new window',t=>{
 const r=fixture(t);r.old.die();r.tick(900);r.current.say(ready);
 const reused={...bound,gameStarted:'639000000000000222',gameHwnd:'222'};
 r.current.say(reused);
 assert.ok(!r.events.some(m=>m.gameStarted===reused.gameStarted));
 assert.equal(r.g.state.bound,false);
 assert.ok(r.current.sent.some(m=>m.type==='unbind'));
 assert.equal(r.health.at(-1)?.error,'OTHER');
 r.current.say({type:'hotkey'});
 assert.ok(r.events.some(m=>m.type==='hotkey'),'the menu is still available for manual recovery');
});
for(const [label,close] of [
 ['explicit unbind',g=>g.send({type:'unbind'})],
 ['disabled binding',g=>g.save({...g.preferences,bindEnabled:false})],
 ['hook turned off',g=>g.save({...g.preferences,hookProfile:'off'})],
 ['switch game',g=>g.send({type:'expectExecutable',path:'another.exe'})],
 ['manual normal mode',g=>g.notify({...lost,interfaceMode:'normal',gameAttached:true})],
 ['game exited',g=>g.notify({type:'gameClosed',bound:false,gameProcessId:0,gameStarted:''})],
 ['stopped',g=>g.stop()]
])test(label+' cancels a pending rebind without reviving the previous game',async t=>{
 const r=fixture(t);
 r.old.say(lost);
 await close(r.g);r.tick(2000);
 assert.ok(!r.old.sent.some(m=>m.type==='bindProcess'));
 assert.equal(r.children.length,1);
});
test('stop while the bridge is dead cannot respawn it or prevent reader teardown',async t=>{
 const r=fixture(t);
 r.old.die();await r.g.stop();r.tick(60000);
 assert.equal(r.children.length,1);
});
test('an ordinary temporary window loss still rebinds the living helper, then stops after a real bound event',t=>{
 const r=fixture(t);r.old.say(lost);r.tick(900);
 assert.deepEqual(r.old.sent.filter(m=>m.type==='bindProcess'),[{type:'bindProcess',pid:String(process.pid),started:bound.gameStarted}]);
 assert.equal(r.g.state.hookSource,null);
 r.g.hooks.notify({hookActive:true,hookSequence:2,hookSource:'接続を待つ間に消えた文章',hookRecovering:false});
 r.old.say({...bound,gameHwnd:'654'});r.tick(30000);
 assert.ok(!r.events.some(m=>m.hookSource));
 assert.equal(r.g.state.hookSource,null);
 assert.ok(r.writes.some(m=>m.type==='rescan'));
 assert.equal(r.g.state.gameHwnd,'654');assert.equal(r.children.length,1);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
});
test('successive failed starts and an unresponsive replacement are bounded, visibly reported and leave the player choice unchanged',t=>{
 const r=fixture(t);
 r.old.die();
 for(let i=0;i<16;i++){r.tick(1600);if(r.current.exitCode===null)r.current.die();}
 assert.ok(r.children.length>1&&r.children.length<=4);
 assert.equal(r.health.filter(m=>m.error==='READER_NATIVE_EXITED').length,1);
 assert.equal(r.g.preferences.hookHide,true);assert.equal(r.g.preferences.hookProfile,'embed');
});
test('a replacement that never becomes ready fails once and a late ready cannot reconnect',t=>{
 const r=fixture(t);r.old.die();for(let i=0;i<16;i++)r.tick(1600);
 assert.equal(r.health.filter(m=>m.error==='READER_START_TIMEOUT').length,1);
 r.current.say(ready);r.current.say(bound);r.tick(2000);
 assert.equal(r.g.state.bound,false);
 assert.ok(!r.current.sent.some(m=>m.type==='bindProcess'||m.type==='configure'&&m.bindEnabled));
 r.current.die();r.tick(2000);
 assert.equal(r.health.filter(m=>m.error).length,1);
 assert.equal(r.children.length,2);
});

for(const [label,close] of [
 ['disabled binding',g=>g.save({...g.preferences,bindEnabled:false})],
 ['explicit unbind',g=>g.send({type:'unbind'})],
 ['hook turned off',g=>g.save({...g.preferences,hookProfile:'off'})],
 ['switch game',g=>g.send({type:'expectExecutable',path:'another.exe'})],
 ['game closed',g=>g.notify({type:'gameClosed',bound:false,gameProcessId:0,gameStarted:''})]
])test(label+' takes priority over a late replacement handshake',t=>{
 const r=fixture(t);r.old.die();r.tick(900);
 assert.equal(r.children.length,2);
 close(r.g);r.current.say(ready);r.current.say(bound);r.tick(2000);
 assert.ok(!r.current.sent.some(m=>m.type==='bindProcess'));
 assert.equal(r.g.state.bound,false);
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
});
test('a cancelled launch accepts a deliberate new binding but refuses the previous owner',t=>{
 const r=fixture(t);r.old.die();r.tick(900);r.current.say(ready);
 r.g.send({type:'unbind'});r.g.send({type:'expectExecutable',path:'another.exe'});
 r.current.say(bound);
 assert.equal(r.g.state.bound,false);
 r.current.say({...bound,gameStarted:'639000000000000222',processName:'another'});
 assert.equal(r.g.state.processName,'another');
 assert.equal(r.g.state.bound,true);
});
test('a runtime bind retry cannot race ready or omit the process birth during recovery',t=>{
 const r=fixture(t);r.old.die();r.tick(900);
 r.g.send({type:'bindProcess',pid:String(process.pid),started:bound.gameStarted});
 assert.ok(!r.current.sent.some(m=>m.type==='bindProcess'));
 r.current.say(ready);r.g.send({type:'bindProcess',pid:String(process.pid)});
 assert.equal(r.current.sent.filter(m=>m.type==='bindProcess').length,1);
});

test('an exit during a temporary loss uses the same pending rebind and revalidates the process',t=>{
 const r=fixture(t);r.old.say(lost);r.tick(900);r.old.die();r.tick(1600);
 assert.equal(r.children.length,2);
 r.current.say(ready);r.current.say(bound);
 assert.equal(r.g.state.bound,true);
 assert.ok(r.writes.some(m=>m.type==='rescan'));
 assert.equal(r.health.filter(m=>m.error).length,0);
});
test('ordinary explicit mode changes and a deliberate window pick still reach the native owner',t=>{
 const r=fixture(t);
 r.g.send({type:'toggleMode'});r.old.say({...lost,interfaceMode:'normal'});
 r.g.send({type:'toggleMode'});r.old.say(bound);
 assert.equal(r.g.state.bound,true);
 r.g.send({type:'unbind'});r.old.say(lost);
 r.g.bind('432',r.g.preferences);
 r.old.say({...bound,gameHwnd:'432'});
 assert.equal(r.g.state.bound,true);assert.equal(r.g.state.gameHwnd,'432');
 assert.equal(r.children.length,1);
});

test('a replacement bridge must not evict another installation to reclaim a global hotkey',t=>{
 const r=fixture(t);
 r.old.die();r.tick(900);
 assert.equal(r.old.sideBySide,process.env.MEGULIT_SIDE_BY_SIDE);
 assert.equal(r.current.sideBySide,'1');
});
test('disabling during recovery blocks even another process until a deliberate new binding',t=>{
 const r=fixture(t);
 r.old.say(lost);
 r.g.save({...r.g.preferences,bindEnabled:false});
 const next={...bound,gameStarted:'639000000000000222',gameHwnd:'555',processName:'Next'};
 r.old.say(next);
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.preferences.bindEnabled,false);
 r.g.send({type:'expectExecutable',path:'next.exe'});
 r.old.say(bound);
 assert.equal(r.g.state.bound,false);
 r.old.say(next);
 assert.equal(r.g.state.gameHwnd,'555');
});
test('changing games while still bound drops an old owner already in the pipe',t=>{
 const r=fixture(t);
 r.g.send({type:'unbind'});
 r.g.send({type:'expectExecutable',path:'next.exe'});
 r.old.say(lost);
 r.old.say(bound);
 assert.equal(r.g.state.bound,false);
 r.tick(900);
 assert.ok(!r.old.sent.some(m=>m.type==='bindProcess'));
 r.old.say({...bound,gameStarted:'639000000000000222',gameHwnd:'555',processName:'Next'});
 assert.equal(r.g.state.gameHwnd,'555');
});
test('after failed recovery a responsive bridge can still bind a window the player picks',t=>{
 const r=fixture(t);
 r.old.say(lost);
 for(let i=0;i<16;i++)r.tick(1600);
 assert.equal(r.runtime.readerError,'OTHER');
 r.old.say(bound);
 assert.equal(r.g.state.bound,false);
 r.old.say({type:'bindHotkey',hwnd:'555',processName:'Next'});
 assert.ok(r.events.some(m=>m.type==='bindHotkey'));
 r.g.bind('555',r.g.preferences);
 r.old.say({...bound,gameHwnd:'555'});
 assert.equal(r.g.state.gameHwnd,'555');
 assert.equal(r.runtime.readerError,'');
 assert.equal(r.runtime.readerReady,true);
});

test('a new game identified in normal mode can then enter translation mode without repeating its identity',t=>{
 const r=fixture(t);
 r.g.send({type:'unbind'});
 r.g.send({type:'expectExecutable',path:'next.exe'});
 r.old.say(lost);
 r.old.say({...bound,bound:false,interfaceMode:'normal',gameStarted:'639000000000000222',gameHwnd:'555',processName:'Next'});
 r.old.say({type:'bound',bound:true,gameAttached:true,interfaceMode:'translation'});
 assert.equal(r.g.state.gameHwnd,'555');
 assert.equal(r.g.state.bound,true);
});
test('a delayed old window cannot consume the settings for a deliberate window pick',t=>{
 const r=fixture(t);
 r.old.say(lost);
 r.g.bind('555',r.g.preferences);
 r.old.say(bound);
 assert.equal(r.g.state.bound,false);
 r.old.say({...bound,gameHwnd:'555'});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'555');
});
test('selecting a live window in normal mode clears the failed transport even before translation is turned back on',t=>{
 const r=fixture(t);
 r.old.say(lost);
 for(let i=0;i<16;i++)r.tick(1600);
 assert.equal(r.runtime.readerError,'OTHER');
 r.g.bind('555',r.g.preferences);
 r.old.say({...bound,bound:false,gameHwnd:'555',interfaceMode:'normal'});
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.state.gameHwnd,'555');
 assert.equal(r.runtime.readerError,'');
 assert.equal(r.runtime.readerReady,true);
 r.old.say({type:'bound',bound:true,interfaceMode:'translation'});
 assert.equal(r.g.state.bound,true);
});

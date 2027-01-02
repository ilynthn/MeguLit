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
  const c=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),exitCode:null,sent:[],
   say(m){c.stdout.write(JSON.stringify(m)+'\n');},
   die(code=1){c.exitCode=code;c.emit('exit',code,null);c.emit('close',code,null);}
  });
  c.stdin.on('data',data=>c.sent.push(JSON.parse(String(data))));
  c.stdin.on('finish',()=>{if(c.exitCode===null)c.die(0);});
  children.push(c);return c;
 };
 const runtime={root,folder:dir,libraryOnly:()=>false,readerReady:true,readerError:'',config:()=>({}),
  services:()=>({gameEvent:async()=>{}}),emit:(kind,m)=>{if(kind==='reader-health')health.push(m);}};
 const blank=()=>Object.assign(Object.create(Reader.prototype),{root,runtime,folder:dir,gamePid:process.pid,gameBirth:bound.gameStarted,
  pendingLines:[],visualIdentity:process.pid+'|'+bound.gameStarted,immersion:{bind(){},choices(){},skip(){},input(){},resetLine(){},source(){}},logVisibility(){},runningScanDone:true});
 let reader=blank();
 const open=()=>reader.gal=new GalNative({native:dir,config:dir,logs:dir,hook:dir,overlayHwnd:'789'},88,m=>{
  events.push(m);
  if(m.type!=='gameClosed'&&(!m.gameStarted||m.gameStarted===bound.gameStarted)&&(m.type==='hook'||m.bound!==undefined||m.type==='error'))reader.event(m);
 },spawn);
 const g=open();
 clearInterval(g.hooks.timer);
 t.after(async()=>{if(!g.stopped)await g.stop();});
 // Only the window bridge runs. No native text reader, filesystem lookup or game launch.
 g.hooks.configure=()=>{};g.hooks.trace=()=>{};g.hooks.send=m=>writes.push(m);
 g.controller.apply=()=>events.push({type:'applyProfile'});g.controller.modeChanged=()=>{};g.styleSync.configure=()=>{};
 /* 重新连接: the old bridge's side is closed and a new one starts, with a new Reader (services/runtime.cjs reader_detach, reader_attach) */
 const restart=async()=>{await g.stop();reader=blank();const n=open();clearInterval(n.hooks.timer);n.hooks.configure=n.hooks.trace=()=>{};n.controller.apply=n.controller.modeChanged=()=>{};n.styleSync.configure=()=>{};t.after(async()=>{if(!n.stopped)await n.stop();});return n;};
 const result={g,restart,reader,runtime,events,children,health,writes,old:children[0],tick:ms=>t.mock.timers.tick(ms),get current(){return children.at(-1);}};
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
test('late output on a dead window bridge cannot trigger input or overwrite the disconnected reader',t=>{
 const r=fixture(t);
 r.old.die();r.tick(900);
 r.events.length=0;
 r.old.say(ready);r.old.say(input);r.old.say({...bound,gameHwnd:'432'});r.old.say({type:'readerPointer',x:1,y:1});r.old.die();
 r.tick(2000);
 assert.ok(!r.events.some(m=>['readerInput','readerPointer','ready','bound'].includes(m.type)));
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.state.hotkey,undefined);
 assert.equal(r.children.length,1);
 assert.equal(r.health.filter(m=>m.error).length,1);
});
test('a reused PID with another birth is rejected before restoring any settings or presenting a new window',t=>{
 const r=fixture(t);r.old.say(lost);r.tick(900);
 const reused={...bound,gameStarted:'639000000000000222',gameHwnd:'222'};
 r.current.say(reused);
 assert.ok(!r.events.some(m=>m.gameStarted===reused.gameStarted));
 assert.equal(r.g.state.bound,false);
 assert.ok(r.current.sent.some(m=>m.type==='unbind'));
 assert.equal(r.health.at(-1)?.error,'OTHER');
 r.current.say({type:'hotkey'});
 assert.ok(r.events.some(m=>m.type==='hotkey'),'the menu is still available for manual recovery');
});
const toNormal=r=>{r.g.send({type:'toggleMode'});r.old.say({type:'interfaceMode',interfaceMode:'normal',bound:false,gameAttached:false,coverEnabled:true});};
const toTranslation=r=>{r.g.send({type:'toggleMode'});r.old.say({type:'interfaceMode',interfaceMode:'translation',bound:true,gameAttached:true,coverEnabled:true});};
function cancelsRebind(label,close){
 test(label+' cancels a pending rebind without reviving the previous game',async t=>{
  const r=fixture(t);
  r.old.say(lost);
  await close(r.g);r.tick(2000);
  assert.ok(!r.old.sent.some(m=>m.type==='bindProcess'));
  assert.equal(r.children.length,1);
 });
}
cancelsRebind('explicit unbind',g=>g.send({type:'unbind'}));
cancelsRebind('disabled binding',g=>g.save({...g.preferences,bindEnabled:false}));
cancelsRebind('hook turned off',g=>g.save({...g.preferences,hookProfile:'off'}));
cancelsRebind('switch game',g=>g.send({type:'expectExecutable',path:'another.exe'}));
test('normal mode stops the first PID poll but still accepts a replacement window',t=>{
 const r=fixture(t);
 r.old.say(lost);
 r.g.notify({...lost,interfaceMode:'normal',gameAttached:false});
 r.tick(2000);
 assert.ok(!r.old.sent.some(m=>m.type==='bindProcess'||m.type==='unbind'));
 r.old.say({...bound,gameHwnd:'610',bound:false,interfaceMode:'normal'});
 assert.equal(r.g.state.gameHwnd,'610');
 assert.equal(r.g.state.bound,false);
 toTranslation(r);
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'610');
});
cancelsRebind('game exited',g=>g.notify({type:'gameClosed',bound:false,gameProcessId:0,gameStarted:''}));
cancelsRebind('stopped',g=>g.stop());
test('stop while the bridge is dead cannot respawn it or prevent reader teardown',async t=>{
 const r=fixture(t);
 r.old.die();await r.g.stop();r.tick(60000);
 assert.equal(r.children.length,1);
});
test('an ordinary temporary window loss still rebinds the living helper, then stops after a real bound event',t=>{
 const r=fixture(t),prefs={...r.g.preferences};r.old.say(lost);r.tick(900);
 assert.deepEqual(r.old.sent.filter(m=>m.type==='bindProcess'),[{type:'bindProcess',pid:String(process.pid),started:bound.gameStarted}]);
 assert.equal(r.g.state.hookSource,null);
 r.g.hooks.notify({hookActive:true,hookSequence:2,hookSource:'接続を待つ間に消えた文章',hookRecovering:false});
 r.old.say({...bound,gameHwnd:'654'});r.tick(30000);
 assert.ok(!r.events.some(m=>m.hookSource));
 assert.equal(r.g.state.hookSource,null);
 assert.ok(r.writes.some(m=>m.type==='rescan'));
 assert.equal(r.g.state.gameHwnd,'654');assert.equal(r.children.length,1);
 assert.deepEqual(r.g.preferences,prefs);
 assert.ok(!r.events.some(m=>m.type==='applyProfile'));
 assert.ok(!fs.existsSync(path.join(r.g.folder,'gal-preferences.json')));
 assert.equal(r.runtime.readerError,'');
 assert.ok(!r.health.some(m=>m.error));
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
});
test('the PID poll stops after 13 requests while the bridge keeps waiting for the main window',t=>{
 const r=fixture(t);
 r.old.say(lost);
 for(let i=0;i<16;i++)r.tick(1600);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,13);
 assert.ok(!r.old.sent.some(m=>m.type==='unbind'||m.type==='configure'&&!m.bindEnabled));
 assert.equal(r.runtime.readerReady,true);
 assert.equal(r.runtime.readerError,'');
 assert.ok(!r.health.some(m=>m.error));
 assert.equal(r.g.state.hotkey,true);
 assert.equal(r.g.preferences.hookHide,true);assert.equal(r.g.preferences.hookProfile,'embed');
 r.g.hooks.notify({hookActive:true,hookSequence:2,hookSource:'古いウィンドウの台詞',hookRecovering:false});
 assert.ok(!r.events.some(m=>m.hookSource));
 r.tick(60000);
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'600');
 assert.equal(r.g.state.hookSource,null);
 assert.equal(r.children.length,1);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,13);
 assert.equal(r.writes.filter(m=>m.type==='rescan').length,1);
});

for(const [label,close] of [
 ['disabled binding',g=>g.save({...g.preferences,bindEnabled:false})],
 ['explicit unbind',g=>g.send({type:'unbind'})],
 ['hook turned off',g=>g.save({...g.preferences,hookProfile:'off'})],
 ['switch game',g=>g.send({type:'expectExecutable',path:'another.exe'})],
 ['game closed',g=>g.notify({type:'gameClosed',bound:false,gameProcessId:0,gameStarted:''})]
])test(label+' takes priority over a late window and its following mode change',t=>{
 const r=fixture(t);r.old.say(lost);r.tick(900);
 close(r.g);r.old.say(bound);r.old.say({type:'bound',bound:true,interfaceMode:'translation'});r.tick(2000);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
 assert.equal(r.g.state.bound,false);
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
});
test('normal mode accepts the named window before the following identity-less mode change',t=>{
 const r=fixture(t);
 r.old.say(lost);r.tick(900);
 toNormal(r);r.tick(5000);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
 assert.ok(!r.old.sent.some(m=>m.type==='unbind'));
 r.old.say({...bound,interfaceMode:'normal',bound:false,gameHwnd:'621'});
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.state.gameHwnd,'621');
 r.old.say({type:'bound',bound:true,interfaceMode:'translation',gameAttached:true});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'621');
 assert.equal(r.runtime.readerError,'');
});
test('settings changes cannot authorize an old window after an explicit unbind',t=>{
 const r=fixture(t);r.old.say(lost);r.tick(900);
 r.g.send({type:'unbind'});
 r.g.save({...r.g.preferences});
 r.old.say(bound);
 assert.equal(r.g.state.bound,false);
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
});
test('a runtime bind retry cannot omit the process birth during window discovery',t=>{
 const r=fixture(t);r.old.say(lost);
 r.g.send({type:'bindProcess',pid:String(process.pid)});
 assert.ok(!r.old.sent.some(m=>m.type==='bindProcess'));
 r.tick(900);
 assert.deepEqual(r.old.sent.filter(m=>m.type==='bindProcess'),[{type:'bindProcess',pid:String(process.pid),started:bound.gameStarted}]);
});
test('an exit during a temporary window loss ends discovery without starting another process',t=>{
 const r=fixture(t);r.old.say(lost);r.tick(900);r.old.die();r.tick(1600);
 r.old.say(ready);r.old.say(bound);
 assert.equal(r.children.length,1);
 assert.equal(r.g.state.bound,false);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
 assert.equal(r.health.filter(m=>m.error==='READER_NATIVE_EXITED').length,1);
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

test('a busy hotkey and its later release leave the current game bound',t=>{
 const r=fixture(t);
 r.old.say({type:'hotkeyState',hotkey:false,coverHotkey:true,modeHotkey:true});
 r.old.say({type:'hotkeyTaken',taken:['menu']});
 assert.equal(r.g.state.hotkey,false);
 assert.equal(r.g.state.bound,true);
 assert.ok(r.events.some(m=>m.type==='hotkeyTaken'));
 r.old.say({type:'hotkeyState',hotkey:true,coverHotkey:true,modeHotkey:true});
 assert.equal(r.g.state.hotkey,true);
 assert.equal(r.g.state.gameHwnd,bound.gameHwnd);
 assert.equal(r.children.length,1);
 assert.ok(!r.old.sent.some(m=>m.type==='unbind'||m.type==='bindProcess'));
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
test('a late automatic binding can still be replaced by a window the player picks',t=>{
 const r=fixture(t);
 r.old.say(lost);
 for(let i=0;i<16;i++)r.tick(1600);
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'600');
 assert.equal(r.runtime.readerError,'');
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
 r.old.say(lost);r.tick(900);
 r.old.say({...bound,gameStarted:'639000000000000222'});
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

for(const source of ['library','hook panel'])test('after unbind the '+source+' can explicitly resume the same running game',t=>{
 const r=fixture(t);
 r.g.save({...r.g.preferences,bindEnabled:false});
 r.old.say(lost);
 if(source==='library')r.reader.selectGame('Fixture');
 else{
  r.g.save({...r.g.preferences,bindEnabled:true,hookProfile:'embed'});
  r.g.send({type:'toggleMode'});
 }
 r.old.say(bound);
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,bound.gameHwnd);
 assert.equal(r.g.preferences.bindEnabled,true);
});

test('the hook panel read action authorizes a new binding after explicit unbind',t=>{
 const r=fixture(t);
 r.g.save({...r.g.preferences,bindEnabled:false});
 r.old.say(lost);
 r.g.controller.start('read');
 r.old.say({...bound,gameHwnd:'554'});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'554');
});

test('reselecting the same game in normal mode accepts only the new request and its mode change',t=>{
 const r=fixture(t);
 r.old.say(lost);r.tick(900);
 r.old.say({type:'interfaceMode',bound:false,interfaceMode:'normal',gameAttached:false});
 r.reader.selectGame('Fixture');
 const selection=r.old.sent.findLast(m=>m.type==='configure');
 r.old.say({...bound,windowRequest:0,gameHwnd:'444'});
 r.old.say({type:'bound',bound:true,interfaceMode:'translation',gameAttached:true});
 assert.equal(r.g.state.bound,false);
 assert.ok(!r.events.some(m=>m.gameHwnd==='444'));
 r.old.say({...bound,windowRequest:selection.windowRequest,gameHwnd:'555',bound:false,interfaceMode:'normal'});
 r.old.say({type:'bound',windowRequest:0,bound:true,interfaceMode:'translation',gameAttached:true});
 assert.equal(r.g.state.bound,false);
 r.old.say({type:'bound',windowRequest:selection.windowRequest,bound:true,interfaceMode:'translation',gameAttached:true});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'555');
 assert.ok(selection.windowRequest>0);
 r.tick(30000);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
});

test('repeated explicit requests accept only the latest window, even for the same PID and handle',t=>{
 const r=fixture(t);
 const resume=()=>{
  r.g.save({...r.g.preferences,bindEnabled:false});r.old.say(lost);
  r.reader.selectGame('fixture');
  return r.old.sent.findLast(m=>m.type==='configure').windowRequest;
 };
 const first=resume(),second=resume();
 r.old.say({...bound,windowRequest:first});
 assert.equal(r.g.state.bound,false);
 r.old.say({...bound,windowRequest:second});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,bound.gameHwnd);
 assert.ok(second>first);
});

test('a confirmed window restores automatic binding for the next game launch',t=>{
 const r=fixture(t);
 r.old.say(lost);r.tick(900);
 r.old.say({...bound,gameHwnd:'432'});
 r.old.say({type:'gameClosed',gameProcessId:0,gameStarted:'',bound:false});r.tick(30000);
 const config=r.old.sent.findLast(m=>m.type==='configure');
 assert.equal(config?.bindEnabled,true);
 assert.equal(config.gameProcess,'Fixture');
 r.old.say({...bound,gameStarted:'639000000000000222',gameHwnd:'777',bound:false,interfaceMode:'normal'});
 assert.equal(r.g.state.gameHwnd,'777');
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
});

test('an unexpected exit reports the disconnected reader once and never starts another helper',t=>{
 const r=fixture(t);
 r.old.die(17);r.tick(900);r.tick(30000);
 assert.equal(r.children.length,1);
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.state.hookSource,null);
 assert.equal(r.runtime.readerError,'READER_NATIVE_EXITED');
 assert.equal(r.health.filter(m=>m.error).length,1);
});

/* #2835: the bridge ended with an unhandled exception (0xE0434352) while the reading layer was over the game. For over four
   minutes every click landed on the layer, until the player closed MeguLit. */
test('a bridge that ends by itself has the host take the reading layer off the game, and says why it ended',async t=>{
 const r=fixture(t),told=[],traced=[],emit=r.runtime.emit;
 r.runtime.emit=(kind,m)=>{told.push(kind);emit(kind,m);};r.g.hooks.trace=line=>traced.push(line);
 r.old.stderr.write('Unhandled Exception: OutOfMemoryException\r\n   at GalWindowBridge.Tick()');
 await new Promise(setImmediate);
 assert.ok(!told.includes('reader-hide'));
 r.old.die(3762504530);
 assert.equal(told.filter(kind=>kind==='reader-hide').length,1);
 assert.equal(r.children.length,1,'no second bridge by itself');
 assert.ok(traced.some(line=>/window bridge stderr: Unhandled Exception: OutOfMemoryException at GalWindowBridge/.test(line)),traced.join('\n'));
 const broker=fs.readFileSync(path.join(__dirname,'../desktop/src/broker.rs'),'utf8');
 assert.match(broker,/event=="reader-hide"\{if let Some\(window\)=app\.get_webview_window\("reader"\)[^\n]*hide_reader_surface\(&window\)/,'the desktop acts on it');
});
test('after 重新连接 the same run of the game has its reading layer again, without Alt+M',async t=>{
 const normal={...bound,bound:false,interfaceMode:'normal'},toggles=r=>r.current.sent.filter(m=>m.type==='toggleMode').length;
 const r=fixture(t);r.old.die();await r.restart();
 r.current.say(ready);r.current.say(normal);assert.equal(toggles(r),1);
 r.current.say(normal);assert.equal(toggles(r),1,'once: a player who goes back to the normal interface stays there');
});
test('after 重新连接 a game the player had in the normal interface stays in it',async t=>{
 const n=fixture(t);n.g.preferences={...n.g.preferences,interfaceMode:'normal'};n.old.die();await n.restart();
 n.current.say(ready);n.current.say({...bound,bound:false,interfaceMode:'normal'});assert.ok(!n.current.sent.some(m=>m.type==='toggleMode'));
});
test('after 重新连接 another run of the game is left as it starts',async t=>{
 const normal={...bound,bound:false,interfaceMode:'normal'},toggles=r=>r.current.sent.filter(m=>m.type==='toggleMode').length;
 const r=fixture(t);r.old.die();await r.restart();r.current.say(ready);r.current.say({...normal,gameStarted:'639000000000000222'});assert.equal(toggles(r),0);
});
test('a game whose window is lost for a moment, or a stop asked for, does not go through that',async t=>{
 const r=fixture(t),told=[],emit=r.runtime.emit;
 r.runtime.emit=(kind,m)=>{told.push(kind);emit(kind,m);};
 r.old.say(lost);r.tick(900);await r.g.stop();
 assert.ok(!told.includes('reader-hide'));
});

test('P2: discovery timeout, then hook panel start (embed) binds the same game',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 r.g.save({...r.g.preferences,bindEnabled:true,hookProfile:'embed'});
 r.g.send({type:'toggleMode'});
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
});
test('P11: hook panel read after discovery timeout',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 r.g.controller.start('read');
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
});
test('P3: discovery timeout, then the main window appears late (native auto-bind by name)',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
});

test('starting embed while the translation window is waiting never switches it back to normal',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 r.g.hooks.state.hookThreads=[{id:'fixture',embeddable:true}];
 r.g.controller.start('embed');
 assert.ok(!r.old.sent.some(m=>m.type==='toggleMode'));
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'600');
 assert.equal(r.runtime.readerError,'');
});

test('disabling binding after the PID poll stops still rejects delayed windows and their mode changes',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 r.g.save({...r.g.preferences,bindEnabled:false});
 r.old.say({...bound,gameHwnd:'600'});
 r.old.say({type:'bound',bound:true,interfaceMode:'translation'});
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.preferences.bindEnabled,false);
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
});

test('after the PID poll stops, switching back before the window appears preserves the game and fresh dialogue',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 toNormal(r);
 r.g.send({type:'toggleMode'});
 r.old.say({type:'interfaceMode',interfaceMode:'translation',gameAttached:false,bound:false});
 r.g.hooks.notify({hookActive:true,hookSequence:2,hookSource:'前の画面の台詞',hookRecovering:false});
 assert.ok(!r.events.some(m=>m.hookSource));
 r.tick(30000);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,13);
 r.old.say({...bound,gameHwnd:'645'});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.gameHwnd,'645');
 assert.equal(r.writes.filter(m=>m.type==='rescan').length,1);
 r.g.hooks.notify({hookActive:true,hookSequence:3,hookSource:'新しい台詞',hookSourceOrigin:'live',hookRecovering:false});
 assert.equal(r.reader.lastLine,'新しい台詞');assert.ok(r.reader.gamePid);assert.equal(r.reader.textPid,r.reader.gamePid,'the program that speaks is the game (core/game-handoff.cjs)');
});

test('starting embed in normal mode still asks for translation mode',t=>{
 const r=fixture(t);
 r.old.say({type:'interfaceMode',interfaceMode:'normal',gameAttached:false,bound:false});
 r.g.hooks.state.hookThreads=[{id:'fixture',embeddable:true}];
 r.g.controller.start('embed');
 assert.equal(r.old.sent.filter(m=>m.type==='toggleMode').length,1);
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
 assert.equal(r.g.state.interfaceMode,'translation');
});

test('a reused PID cannot supply the late window while the original game is still expected',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 r.old.say({...bound,gameHwnd:'600',gameStarted:'639000000000000222'});
 assert.equal(r.g.state.bound,false);
 assert.ok(!r.events.some(m=>m.gameHwnd==='600'));
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
});

test('Q4: waiting after the PID poll, Alt+T to normal and back, the game window comes back',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 toNormal(r);
 r.old.say({...bound,gameHwnd:'600',bound:false,interfaceMode:'normal'}); // 原生普通模式下按进程名绑上
 toTranslation(r);
 assert.equal(r.g.state.bound,true);
});
test('Q5: same within the first 20 s',t=>{
 const r=fixture(t);
 r.old.say(lost);r.tick(2000);
 toNormal(r);
 r.old.say({...bound,gameHwnd:'600',bound:false,interfaceMode:'normal'});
 toTranslation(r);
 assert.equal(r.g.state.bound,true);
});
test('Q6: after the normal-mode round trip, hook panel start read recovers',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 toNormal(r);
 r.old.say({...bound,gameHwnd:'600',bound:false,interfaceMode:'normal'});
 r.g.controller.start('read');
 toTranslation(r);
 assert.equal(r.g.state.bound,true);
});
test('Q11: waiting, Alt+H hides then shows the cover, the window comes back',t=>{
 const r=fixture(t);
 r.old.say(lost);for(let i=0;i<16;i++)r.tick(1600);
 r.old.say({type:'cover',coverEnabled:false});
 r.old.say({type:'cover',coverEnabled:true});
 r.old.say({...bound,gameHwnd:'600'});
 assert.equal(r.g.state.bound,true);
});

test('a window discovered while the cover is hidden stays attached when the cover returns',t=>{
 const r=fixture(t);
 r.old.say(lost);r.tick(900);
 r.old.say({type:'cover',coverEnabled:false});
 r.tick(5000);
 assert.equal(r.old.sent.filter(m=>m.type==='bindProcess').length,1);
 r.old.say({...bound,gameHwnd:'711',coverEnabled:false});
 assert.equal(r.g.state.coverEnabled,false);
 assert.equal(r.g.state.gameHwnd,'711');
 r.old.say({type:'cover',coverEnabled:true});
 assert.equal(r.g.state.bound,true);
 assert.ok(!r.old.sent.some(m=>m.type==='unbind'));
 assert.equal(r.writes.filter(m=>m.type==='rescan').length,1);
});

test('a mode change cannot confirm an unverified owner while waiting in normal mode',t=>{
 const r=fixture(t);
 r.old.say(lost);toNormal(r);
 r.old.say({type:'bound',bound:true,interfaceMode:'translation',gameAttached:true});
 assert.equal(r.g.state.bound,false);
 r.old.say({...bound,gameStarted:'639000000000000222',gameHwnd:'712',bound:false,interfaceMode:'normal'});
 assert.ok(!r.events.some(m=>m.gameHwnd==='712'));
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
});

for(const [label,pause] of [
 ['normal mode',toNormal],
 ['hidden cover',r=>r.old.say({type:'cover',coverEnabled:false})]
])test('explicit unbind in '+label+' rejects a late named window and its following mode change',t=>{
 const r=fixture(t);
 r.old.say(lost);r.tick(900);
 pause(r);
 r.g.save({...r.g.preferences,bindEnabled:false});
 r.old.say({...bound,gameHwnd:'713',bound:false,interfaceMode:'normal'});
 r.old.say({type:'cover',coverEnabled:true});
 toTranslation(r);
 r.old.say({...bound,gameHwnd:'713'});
 assert.equal(r.g.state.bound,false);
 assert.equal(r.g.preferences.bindEnabled,false);
 assert.ok(!r.events.some(m=>m.gameHwnd==='713'));
 assert.ok(!r.writes.some(m=>m.type==='rescan'));
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The reader window is made the first time it is needed (services/reader.cjs standby): at start only the window bridge runs, with
   its keys; Alt+T or a game to bind asks the host for the reader window, and what the key asked for reaches the page once it is there. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-reader-standby-'));
process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;
for(const dir of ['logs','data/config','native'])fs.mkdirSync(path.join(root,dir),{recursive:true});
fs.writeFileSync(path.join(root,'native','GalWindowBridge.exe'),'');
const {Runtime}=require('../services/runtime.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));

/* a window bridge process: what MeguLit writes to it, and lines it says */
function fakeBridge(){const child=new EventEmitter(),sent=[];child.exitCode=null;child.signalCode=null;child.pid=4321;child.stdout=new PassThrough();
 child.stdin=new Writable({write(chunk,_,done){for(const line of String(chunk).split('\n'))if(line.trim())sent.push(JSON.parse(line));done();}});
 child.kill=()=>{child.exitCode=0;child.emit('exit',0);return true;};
 return {child,sent,say:m=>child.stdout.write(JSON.stringify(m)+'\n')};}
const tick=()=>new Promise(resolve=>setTimeout(resolve,30));

test('at start only the window bridge runs; Alt+T asks for the reader window once and opens its menu when the window is there',async t=>{
 const events=[],runtime=new Runtime(root,(event,data)=>events.push({event,data})),bridge=fakeBridge(),spawned=[];
 runtime.spawnReaderNative=(exe,args)=>{spawned.push(args);return bridge.child;};
 t.after(()=>runtime.stopReading().catch(()=>{}));
 const started=await runtime.call({action:'reader_standby',pid:process.pid});
 assert.equal(started?.started,true,'the bridge starts without a reader window');
 assert.deepEqual(spawned,[[String(process.pid),'0']],'no window handle: the window comes later');
 bridge.say({type:'ready',hotkey:true,coverHotkey:true,modeHotkey:true,coverEnabled:true,interfaceMode:'normal'});await tick();
 const status=await runtime.call({action:'reader_status'});
 assert.equal(status.ready,true,'in-game features are ready: keys held, no page needed yet');
 assert.equal(status.phase,'standby');
 /* the log is written behind the answer (core/log-sink.cjs) */
 await require('../core/log-sink.cjs').settled(path.join(root,'logs','reader-startup.log'));
 assert.match(fs.readFileSync(path.join(root,'logs','reader-startup.log'),'utf8'),/ standby\s*$/m);
 assert.equal(events.filter(e=>e.event==='reader-wanted').length,0,'nothing asks for the window while nothing needs it');

 bridge.say({type:'hotkey'});await tick();
 assert.equal(events.filter(e=>e.event==='reader-wanted').length,1,'Alt+T asks the host for the reader window');
 assert.equal(events.some(e=>e.event==='reader-event'&&e.data?.type==='hotkey'),false,'the menu waits for the page');
 // nothing came yet, so it is pressed again: still one menu wanted, not opened and closed again
 bridge.say({type:'hotkey'});await tick();
 bridge.say({type:'overlayWanted'});await tick();
 assert.equal(events.filter(e=>e.event==='reader-wanted').length,1,'asked once until the window is there');

 const attached=await runtime.call({action:'reader_attach',pid:process.pid,hwnd:'4242'});
 assert.equal(attached.attached,true);
 assert.equal(spawned.length,1,'the same bridge keeps its keys');
 assert.deepEqual(bridge.sent.filter(m=>m.type==='overlay'),[{type:'overlay',hwnd:'4242'}],'the bridge is given the reader window');
 const hotkeys=events.filter(e=>e.event==='reader-event'&&e.data?.type==='hotkey');
 assert.equal(hotkeys.length,1,'the Alt+T press reaches the page');
 assert.ok(events.indexOf(hotkeys[0])>events.findLastIndex(e=>e.event==='reader-wanted'));

 // a page that reloads attaches again: nothing more is sent, nothing is replayed
 await runtime.call({action:'reader_attach',pid:process.pid,hwnd:'4242'});
 assert.equal(bridge.sent.filter(m=>m.type==='overlay').length,1);
 assert.equal(events.filter(e=>e.event==='reader-event'&&e.data?.type==='hotkey').length,1);
 // with the window there, a key goes to the page at once and asks for nothing
 bridge.say({type:'hotkey'});await tick();
 assert.equal(events.filter(e=>e.event==='reader-event'&&e.data?.type==='hotkey').length,2);
 assert.equal(events.filter(e=>e.event==='reader-wanted').length,1);
});

test('a reader window made first (a launch) starts the bridge with it, and a later standby call keeps it',async t=>{
 const events=[],runtime=new Runtime(root,(event,data)=>events.push({event,data})),bridge=fakeBridge(),spawned=[];
 runtime.spawnReaderNative=(exe,args)=>{spawned.push(args);return bridge.child;};
 t.after(()=>runtime.stopReading().catch(()=>{}));
 await runtime.call({action:'reader_attach',pid:process.pid,hwnd:'777'});
 assert.deepEqual(spawned,[[String(process.pid),'777']]);
 assert.equal((await runtime.call({action:'reader_standby',pid:process.pid})).standby,false);
 assert.equal(spawned.length,1);
 bridge.say({type:'hotkey'});await tick();
 assert.equal(events.filter(e=>e.event==='reader-wanted').length,0);
 assert.equal(events.filter(e=>e.event==='reader-event'&&e.data?.type==='hotkey').length,1);
 await assert.rejects(runtime.call({action:'reader_attach',pid:process.pid,hwnd:'0'}),/INVALID_READER_WINDOW/);
});

test('「仅文库」: no window bridge starts in standby either',async t=>{
 const file=path.join(root,'data','config','library.json');fs.writeFileSync(file,JSON.stringify({libraryOnly:true}));t.after(()=>fs.rmSync(file,{force:true}));
 const runtime=new Runtime(root,()=>{}),spawned=[];runtime.spawnReaderNative=(exe,args)=>{spawned.push(args);return fakeBridge().child;};
 assert.equal((await runtime.call({action:'reader_standby',pid:process.pid})).libraryOnly,true);
 assert.deepEqual(spawned,[]);
});

/* 2026-12-25: a game started right after MeguLit had no reading layer at all. Creating a webview ends with MoveFocus unless focused(false) is
   given; WebView2 refused it (0x80070057), wry dropped the page, and build() had already answered Ok. */
test('a hidden window of the app never asks for the keyboard while it is created, and the reader window is only "created" once it exists',()=>{
 const fs=require('node:fs'),path=require('node:path'),dir=path.join(__dirname,'../desktop/src');
 const builders=fs.readdirSync(dir).filter(f=>f.endsWith('.rs')).flatMap(f=>fs.readFileSync(path.join(dir,f),'utf8').split('WebviewWindowBuilder::new(').slice(1).map(s=>({f,s:s.slice(0,s.indexOf('.build()'))})));
 assert.ok(builders.some(b=>/^&app,"reader"/.test(b.s)));
 for(const {f,s} of builders)if(/\.visible\(false\)/.test(s))assert.match(s,/\.focused\(false\)/,`${f}: ${s.slice(0,40)}`);
 const main=fs.readFileSync(path.join(dir,'main.rs'),'utf8'),reader=main.slice(main.indexOf('WebviewWindowBuilder::new(&app,"reader"'));
 assert.match(reader.slice(reader.indexOf('.build()'),reader.indexOf('"window-created"')),/\.hwnd\(\)[\s\S]*"window-create-failed"/);
});

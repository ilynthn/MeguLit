// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A boxed game started from the library: its disc image goes into a drive before the start and comes out after the game. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {selectImage}=require('../core/disc-install.cjs'),runtime=require('../core/disc-runtime.cjs');
const options=require('../services/launch-options.cjs'),store=require('../services/store.cjs');
function label(name){const b=Buffer.alloc(2048);b[0]=1;b.write('CD001',1,'latin1');b.write(name.padEnd(32),40,'latin1');return b;}
function iso(file,name){const b=Buffer.alloc(20*2048);label(name).copy(b,16*2048);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,b);return file;}
/* the smallest .mds: one session, one track, one footer naming its data file */
function mds(file,names){
 const b=Buffer.alloc(1024);b.write('MEDIA DESCRIPTOR',0,'latin1');b.writeUInt16LE(1,20);b.writeUInt32LE(100,80);b[110]=names.length;b.writeUInt32LE(200,120);
 names.forEach((name,i)=>{b.writeUInt32LE(400+i*100,200+i*80+52);b.writeUInt32LE(420+i*100,400+i*100);b.write(name+'\0',420+i*100,'latin1');});
 fs.writeFileSync(file,b);return file;
}
function work(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-disc-')),exe=path.join(root,'game','Game.exe');
 fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
 const db=store.openStore(root);db.prepare('INSERT INTO games(id,title,executable,original) VALUES (?,?,?,?)').run('box','箱のゲーム',exe,'{"library":{}}');
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});});
 return {root,exe,db,image:iso(path.join(root,'images','game.iso'),'BOX')};
}
/* the drives of a PC with WinCDEmu, as its command line and mountvol show them */
function drives(t,{ready=true,others={},refuse=false}={}){
 const discs=new Map(Object.entries(others)),calls=[];let next=0;
 const provider=new runtime.BatchMountProvider({batchmnt:'batchmnt64.exe',protocolReady:true,driverReady:async()=>ready,
  volumeTable:async()=>new Map([['C:\\','system'],...[...discs].map(([letter,d])=>[letter+':\\',d.volume])]),
  readDisc:async root=>discs.get(root[0])?.label||null,
  execute:async(_,args)=>{
   calls.push(args);const at=image=>[...discs].find(([,d])=>d.image===image);
   if(args[0]==='/check')return {code:at(args[1])?.[0].charCodeAt(0)||0};
   if(args[0]==='/unmount'){discs.delete(at(args[1])[0]);return {code:0};}
   if(refuse)return {code:1};
   const letter=(/^[A-Z]:$/.test(args[1])?args[1][0]:[...'QRSTUVW'].find(l=>!discs.has(l)));
   discs.set(letter,{image:args[0],volume:'volume-'+next++,label:fs.readFileSync(args[0]).subarray(16*2048,17*2048)});return {code:0};
  }});
 t.mock.method(runtime,'create',()=>({status:async()=>({driverReady:ready,reason:ready?'':'DISC_STANDARD_DRIVER_REQUIRED'}),inserted:i=>provider.inserted(i),mount:(i,o)=>provider.mount(i,o),verifyMount:m=>provider.verifyMount(m),unmount:m=>provider.unmount(m)}));
 return {discs,calls,mounted:()=>[...discs.keys()].filter(l=>!others[l])};
}
const running=(t,answer)=>t.mock.method(require('../services/game-process.cjs'),'gameProcesses',async(_,exe)=>answer(exe)?[{pid:0}]:[]);
const start=(w,launch,rt=null)=>options.run(w.db,w.root,rt,'box',{mode:'play'},launch);
const until=async(what,ms=5000)=>{for(const end=Date.now()+ms;Date.now()<end;){if(await what())return true;await new Promise(r=>setTimeout(r,20));}return false;};
const quick=t=>{const real=global.setTimeout;t.mock.method(global,'setTimeout',(fn,ms,...a)=>real(fn,Math.min(ms,5),...a));};

test('the disc is in when the game starts, in the drive it was installed from, and comes out after the game has ended',async t=>{
 const w=work(t),pc=drives(t);let playing=true;running(t,()=>playing);quick(t);
 require('../services/launch-disc.cjs').save(w.root,'box',w.image,'T:\\');
 let seen;const result=await start(w,async()=>{seen=pc.discs.get('T')?.image;return {action:'launched',pid:0};});
 assert.equal(result.action,'launched');assert.equal(seen,w.image,'mounted before the start, as T:');
 await new Promise(r=>setTimeout(r,60));assert.deepEqual(pc.mounted(),['T'],'stays in while the game runs');
 playing=false;assert.ok(await until(()=>!pc.mounted().length),'taken out');
 assert.ok(await until(()=>!fs.existsSync(path.join(w.root,'data','config','launch-disc.json'))));
});
test('the drive a disc first got is kept for the next start; a taken letter is not used',async t=>{
 const w=work(t),pc=drives(t);running(t,()=>false);quick(t);const discs=require('../services/launch-disc.cjs');
 discs.save(w.root,'box',w.image);await start(w,async()=>({action:'launched',pid:0}));assert.ok(await until(()=>!pc.mounted().length));
 assert.equal(discs.read(w.root,'box').letter,'Q');
 pc.discs.set('Q',{image:'x',volume:'someone',label:label('OTHER')});
 await start(w,async()=>{assert.equal(pc.discs.get('Q').volume,'someone');assert.equal(pc.discs.get('R')?.image,w.image);return {action:'launched',pid:0};});
});
test('a disc the player put in is used and left in',async t=>{
 for(const disc of [{volume:'own',label:label('BOX')},null]){
  const w=work(t),pc=drives(t,{others:{K:disc||{image:w.image,volume:'own',label:label('BOX')}}});running(t,()=>false);quick(t);
  require('../services/launch-disc.cjs').save(w.root,'box',w.image);
  await start(w,async()=>({action:'launched',pid:0}));await new Promise(r=>setTimeout(r,80));
  assert.deepEqual([...pc.discs.keys()],['K']);assert.equal(pc.calls.some(a=>a[0]==='/unmount'||a[0]===w.image),false);t.mock.restoreAll();
 }
});
test('a moved image, a missing tool and a failed mount never hold the start up; each says its own next step',async t=>{
 for(const [code,setup] of [['DISC_LAUNCH_IMAGE',w=>{drives(t);fs.rmSync(w.image);}],['DISC_LAUNCH_TOOL',()=>drives(t,{ready:false})],['DISC_LAUNCH_MOUNT',()=>drives(t,{refuse:true})]]){
  const w=work(t);running(t,()=>false);require('../services/launch-disc.cjs').save(w.root,'box',w.image);setup(w);
  assert.deepEqual(await start(w,async()=>({action:'launched',pid:0})),{action:'launched',pid:0,disc:code});
  await assert.rejects(start(w,async()=>{throw Error('GAME_PROCESS_EXITED');}),{message:code});
  await assert.rejects(start(w,async()=>{throw Error('DIRECTPLAY_REQUIRED');}),{message:'DIRECTPLAY_REQUIRED'},'another reason keeps its own words');
  t.mock.restoreAll();
 }
 const {launchReason}=await import('../web/launch-feedback.js');
 for(const code of ['DISC_LAUNCH_IMAGE','DISC_LAUNCH_TOOL','DISC_LAUNCH_MOUNT','GAME_DISC_REQUIRED','GAME_DISC_REJECTED'])assert.equal(new Set(['zh','en','ja'].map(l=>launchReason(code,l))).size,3,code);
});
test('a game without an image starts as before: nothing is mounted, looked at or written',async t=>{
 const w=work(t),pc=drives(t);
 assert.deepEqual(await start(w,async()=>({action:'launched',pid:0})),{action:'launched',pid:0});
 assert.equal(pc.calls.length,0);assert.equal(fs.existsSync(path.join(w.root,'data','config','launch-disc.json')),false);assert.equal(fs.existsSync(path.join(w.root,'data','config','launch-options.json')),false);
 assert.equal(options.get(w.db,w.root,'box').disc,null);
});
test('the choice sits beside the other launch options and can be taken back',async t=>{
 const w=work(t),discs=require('../services/launch-disc.cjs');options.save(w.db,w.root,'box',{mode:'play'});
 discs.save(w.root,'box',w.image);assert.deepEqual(options.get(w.db,w.root,'box').disc,{image:w.image,name:'game.iso',missing:false});
 options.save(w.db,w.root,'box',{mode:'learn'});assert.equal(options.get(w.db,w.root,'box').disc.name,'game.iso','saving the mode keeps the disc');
 fs.rmSync(w.image);assert.equal(options.get(w.db,w.root,'box').disc.missing,true);
 discs.save(w.root,'box','');assert.equal(options.get(w.db,w.root,'box').saved.mode,'learn');
 assert.deepEqual(Object.keys(options.read(w.root)),['games'],'the file is as it was before a disc was picked');
});
test('a game installed from an image remembers the image and its drive',async t=>{
 const w=work(t),{deps}=require('../services/disc-install.cjs').manager(w.root,{},async()=>({id:'box'}));
 assert.deepEqual(await deps.importGame({title:'箱',executable:w.exe},{image:w.image,mountRoot:'T:\\'}),{id:'box'});
 assert.deepEqual(require('../services/launch-disc.cjs').read(w.root,'box'),{image:w.image,letter:'T'});
});
test('discs left in by a run of MeguLit that ended first are taken out by the next one',async t=>{
 const w=work(t),pc=drives(t);running(t,()=>false);quick(t);const discs=require('../services/launch-disc.cjs');
 discs.save(w.root,'box',w.image);assert.ok((await discs.insert(w.root,'box',w.exe)).mount);assert.equal(discs.held(w.root).length,1);
 discs.resume(w.root);assert.ok(await until(()=>!pc.mounted().length));
});
test('an .mds whose sectors are an .iso beside it mounts as that .iso',t=>{
 const w=work(t),dir=path.join(w.root,'dump'),image=iso(path.join(dir,'LB.ISO'),'DUMP');
 assert.equal(selectImage([mds(path.join(dir,'LB.MDS'),['LB.ISO'])]).image,image);
 assert.equal(selectImage([mds(path.join(dir,'LB.MDS'),['*.iso'])]).image,image);
 for(const names of [['..\\LB.ISO'],['gone.iso'],['LB.ISO','OTHER.ISO'],['LB.mdf']])assert.throws(()=>selectImage([mds(path.join(dir,'LB.MDS'),names)]),{code:'DISC_PAIR_MISSING'},names.join());
});
test('「insert the disc」 in a game’s own message is recognised, garbled too, and nothing else is',async t=>{
 const {asksForDisc,question,boxed}=require('../services/launch-disc.cjs'),w=work(t);
 const garbled=new TextDecoder('gbk').decode(Uint8Array.from([0x83,0x66,0x83,0x42,0x83,0x58,0x83,0x4e]));
 for(const text of ['[1503] オリジナルディスクを入れてください','ＤＶＤ－ＲＯＭが見つかりません','ゲームディスクをドライブに挿入してください','Please insert the correct CD-ROM and restart.','僆儕僕僫儖'+garbled+'傪擖傟偰壓偝偄'])assert.equal(asksForDisc(text),true,text);
 for(const text of ['','ディスクの空き容量が不足しています','セーブしますか？','DirectX 9.0c が必要です','This program cannot be started. Disk full','ゲームを終了しますか'])assert.equal(asksForDisc(text),false,text);
 const pe=(year,machine=0x14c)=>{const b=Buffer.alloc(512);b.write('MZ');b.writeUInt32LE(128,60);b.write('PE',128);b.writeUInt16LE(machine,132);b.writeUInt32LE(Date.UTC(year)/1000,136);fs.writeFileSync(w.exe,b);return w.exe;};
 assert.equal(boxed(pe(2007)),true);assert.equal(boxed(pe(2020)),false);assert.equal(boxed(pe(2007,0x8664)),false);pe(2007);
 const ask=(inserted,extra)=>question(w.exe,process.pid,inserted,{sleep:async()=>{},read:async()=>'オリジナルディスクを入れてください',...extra});
 assert.equal(await ask(false),'GAME_DISC_REQUIRED');assert.equal(await ask(true),'GAME_DISC_REJECTED');
 assert.equal(await ask(false,{steam:true,read:()=>assert.fail('a Steam game is not looked at')}),'');assert.equal(await ask(false,{read:async()=>'ようこそ'}),'');
});
test('looking for the game’s message waits for a late one and stops when the game is gone',{skip:process.platform!=='win32'},async()=>{
 const {boxText}=require('../services/launch-disc.cjs'),{spawn}=require('node:child_process');
 const game=spawn(process.execPath,['-e','setTimeout(()=>{},4000)'],{windowsHide:true,stdio:'ignore'});
 let gone=false;game.once('exit',()=>{gone=true;});
 assert.equal((await boxText(game.pid)).trim(),'');assert.equal(gone,true,'it looked only once, while the game was still starting');
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';/* the service it starts never reaches the real relay (tools/no-live-relay.cjs) */
/* 2026-12-31: MeguLit running as administrator does not see the network drives the user mapped. The library called the games
   there gone, and starting one said its program was missing. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const drive=require('../core/mapped-drive.cjs');
/* a letter this PC does not use stands for the drive that is out of sight */
const LETTER=[...'QRSTUVWXYZ'].find(l=>!fs.existsSync(l+':\\'));
const windows={skip:process.platform!=='win32'};

test('the mapped drives come from the registry of the desktop user; anything else in the answer is left out',async()=>{
 const found=await drive.mappings(async()=>'\uFEFFz\t\\\\nas\\ゲーム\r\nY\t\\\\nas\\a b\\\r\nX\tC:\\local\r\nnoise\r\n');
 assert.deepEqual(found,{Z:'\\\\nas\\ゲーム',Y:'\\\\nas\\a b'});
 assert.deepEqual(await drive.mappings(async()=>null),{});
});
test('only a mapped drive that is out of sight is reported, and the registry is asked once',async()=>{
 let asked=0;const exec=async()=>{asked++;return 'Z\t\\\\nas\\games';};
 const find=drive.finder({exec,platform:'win32',exists:root=>root==='C:\\'});
 assert.equal(await find('C:\\Games\\a.exe'),null);assert.equal(await find('\\\\nas\\games\\a.exe'),null);assert.equal(asked,0);
 assert.deepEqual(await find('z:\\A\\a.exe'),{drive:'Z:',network:'\\\\nas\\games\\A\\a.exe'});
 assert.equal(await find('E:\\A\\a.exe'),null,'an unplugged disk is still gone');assert.equal(asked,1);
});
test('a scan keeps a game on such a drive in the library, and one on an unplugged disk is still marked gone',windows,async t=>{
 const {Library}=require('../core/library.cjs'),{reconcile}=require('../services/library.cjs'),store=require('../services/store.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-mapped-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
 let mapped={[LETTER]:'\\\\nas\\games'};t.mock.method(drive,'mappings',async()=>mapped);
 const library=new Library({root,config:path.join(root,'data','config')}),dir=LETTER+':\\Games\\Some Game';
 library.settings({folders:''});
 library.state.games=[{key:'0123456789abcdef',source:'folder',title:'Some Game',names:['Some Game'],dir,exe:dir+'\\game.exe',engine:'KiriKiri',variants:[],missing:false}];library.write();
 const db=store.openStore(root);db.prepare("INSERT INTO games(id,title,executable,source,original) VALUES('g','Some Game',?,'folder',?)").run(dir+'\\game.exe',JSON.stringify({library:library.state.games[0]}));
 const shown=async()=>{library.state=library.read();await library.scan(()=>{},{incremental:true});reconcile(root,library.load().games,{restoreRemoved:false,confirmedFolderMatches:library.confirmedFolderMatches});return store.games(db,root).map(g=>g.available);};
 try{
  assert.deepEqual(await shown(),[true]);
  assert.equal(require('../services/game-detail.cjs').detail(db,root,'g','zh').launchIssue,'NETWORK_DRIVE_HIDDEN');
  mapped={};assert.deepEqual(await shown(),[false],'the mapping is gone: so is the drive');
  mapped={[LETTER]:'\\\\nas\\games'};assert.deepEqual(await shown(),[true],'an earlier scan that called it gone is corrected');
 }finally{db.close();}
});
test('starting such a game says why; a start without reading takes the network path when it can be reached',windows,async t=>{
 const f=require('./helpers/learning-launch.cjs')(t),{launch}=require('../services/bridge.cjs');
 t.mock.method(drive,'mappings',async()=>({[LETTER]:f.dir}));
 const run=(name,playOnly)=>{const game={id:'test',title:'Test',executable:LETTER+':\\'+name,original:'{}'};
  return launch({prepare:sql=>({get:()=>sql.startsWith('SELECT * FROM games')?{...game}:undefined,all:()=>[],run(){}})},'test',null,false,{playOnly});};
 await assert.rejects(run('Game.exe',false),{message:'NETWORK_DRIVE_HIDDEN',detail:LETTER+':'});
 await assert.rejects(run('Gone.exe',true),{message:'NETWORK_DRIVE_HIDDEN'});
 assert.equal(f.start.mock.callCount(),0);
 assert.equal((await run('Game.exe',true)).action,'launched');assert.equal(f.start.mock.calls[0].arguments[0],f.exe);
 t.mock.method(drive,'mappings',async()=>({}));await assert.rejects(run('Game.exe',true),{message:'EXECUTABLE_MISSING'});
});
test('the reason is given in three languages',async()=>{
 const {launchReason}=await import(pathToFileURL(path.join(__dirname,'../web/launch-feedback.js')).href);
 const words=['zh','en','ja'].map(locale=>launchReason('NETWORK_DRIVE_HIDDEN',locale));
 assert.equal(new Set(['zh','en','ja'].map(locale=>launchReason('STEAM_MISSING',locale))).size,3);assert.equal(new Set(words).size,3);for(const text of words)assert.ok(text.includes('\\\\')&&text.length>40);
});

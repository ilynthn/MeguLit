// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const library=require('../core/library.cjs'),registry=require('../services/original-engines/registry.cjs');
const {MAGIC}=require('../services/original-engines/xp3.cjs');
const {peResource,peInfo,peOverlay}=require('../services/original-engines/kit.cjs');

// Inert metadata only. There is no code section or entry point, and nothing is launched.
function record({stamp=true,game=true,offset=0,desc=true,internal=true,badLength=false,portable=true,packed=true}={}){
 const bytes=Buffer.alloc(0x41000),word=(p,n)=>bytes.writeUInt16LE(n,p),dword=(p,n)=>bytes.writeUInt32LE(n,p);
 const pe=0x80,sec=pe+24+224,rs=0x400,va=0x1000;
 if(portable)bytes.write('MZ',0);
 dword(60,pe);bytes.write('PE\0\0',pe);word(pe+4,0x14c);word(pe+6,1);
 word(pe+20,224);word(pe+22,game?2:0x2002);word(pe+24,0x10b);
 dword(pe+24+112,va);bytes.write('.rsrc',sec);dword(sec+12,va);dword(sec+16,0x800);dword(sec+20,rs);
 const entry=(at,id,to)=>{word(rs+at+14,1);dword(rs+at+16,id);dword(rs+at+20,to);};
 entry(0,16,0x80000020);entry(32,1,0x80000040);entry(64,1041,96);
 const st=rs+128;
 const label='VS_VERSION_INFO\0\0FileDescription\0\0'+(desc?'TVP(KIRIKIRI) 2 core / Scripting Platform for Win32':'Other game')+
   '\0\0InternalName\0\0'+(internal?'tvp2/win32':'other')+'\0';
 const len=6+bytes.write(label,st+6,'utf16le');word(st,badLength?len+2:len);
 dword(rs+96,va+128);dword(rs+100,len);
 if(stamp)MAGIC.copy(bytes,rs+0x800+offset);
 return packed?bytes:bytes.subarray(0,rs+0x800);
}
function sample(t,{name='snow.exe',depth=1,...opts}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'reader-import-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,...['雪の便り','winter'].slice(0,depth));
 fs.mkdirSync(dir,{recursive:true});
 const exe=path.join(dir,name);fs.writeFileSync(exe,record(opts));
 return {root,dir,exe};
}
for(const [name,depth,offset] of [['snow.exe',1,0],['winter.exe',2,512],['白い箱.exe',1,4608],['coast.exe',0,1280]]){
 test('a packaged TVP2 novel is detected by folder and import at depth '+depth+' / '+offset,t=>{
  const {dir,root,exe}=sample(t,{depth,offset,name});
  assert.equal(peInfo(exe).program,true);
  assert.equal(peOverlay(exe).at,0xc00);
  assert.ok(peResource(exe,16));
  const game=library.findGame(root);
  assert.equal(game?.exe,exe);
  assert.equal(game.dir,dir);
  assert.equal(game.engine?.name,'KiriKiri');
  assert.equal(registry.engineOf(dir),registry.ENGINES.find(e=>e.name==='KiriKiri'));
  assert.deepEqual(registry.readersFor(dir),registry.engineOf(dir).readers);
 });
}
for(const opt of [{name:'setup.exe'},{name:'installer.exe'},{name:'update.exe'},{name:'patch.exe'},{name:'配置patch.exe',stamp:false},
 {stamp:false},{portable:false},{game:false},{badLength:true},{packed:false},{internal:false},{desc:false},{offset:32768}]){
 test('do not classify unrelated or incomplete data '+JSON.stringify(opt),t=>{
  const {root,dir}=sample(t,opt);
  assert.notEqual(registry.engineOf(dir)?.name,'KiriKiri');
  assert.equal(library.findGame(root)?.exe,undefined);
 });
}
test('independent engine evidence takes precedence',t=>{
 const {root,dir}=sample(t);
 fs.writeFileSync(path.join(dir,'nscript.dat'),'');
 assert.equal(library.findGame(root).engine.name,'NScripter');
});
/* 2026-12-22 the packed rule has no profile key: it runs before any profile. Its reach is the folders no engine rule names; a folder any
   rule names keeps that engine, whichever rule it is, even when its only program is a packed TVP2 one */
test('every engine rule wins over the packed rule; the packed rule only names a folder no rule names',t=>{
 const {dir}=sample(t),f=registry.listing(dir),kiri=registry.ENGINES.find(e=>e.name==='KiriKiri');
 assert.equal(registry.ENGINES.find(e=>e.test(f)),undefined,'no rule names the sample itself');
 assert.equal(registry.identify(f),kiri);
 for(const e of registry.ENGINES){const own=e.test;e.test=()=>true;
  try{assert.equal(registry.identify(f),e,e.name);}finally{e.test=own;}}
 assert.equal(registry.identify(f),kiri);
});
test('side-by-side candidates must not assign the engine to a different executable',t=>{
 const {dir}=sample(t);
 fs.writeFileSync(path.join(dir,'game.exe'),record({stamp:false}));
 assert.equal(registry.engineOf(dir),null);
});
test('ordinary loose archives keep their recognition and do not need an executable',t=>{
 const {root}=sample(t);
 fs.writeFileSync(path.join(root,'project.xp3'),'');
 assert.equal(registry.engineOf(root)?.name,'KiriKiri');
});
test('an inventory that disabled inspections never reads a packed executable',t=>{
 const {dir}=sample(t);
 const listing=registry.listing(dir);
 listing.inspect=()=>null;listing.probe=()=>false;
 assert.notEqual(registry.identify(listing)?.name,'KiriKiri');
});

test('automatic import registers the chosen executable from inside a wrapped archive',async t=>{
 const f=sample(t,{depth:2,offset:4608});
 const store=fs.mkdtempSync(path.join(os.tmpdir(),'packed-registration-'));
 t.after(()=>fs.rmSync(store,{recursive:true,force:true}));
 const {register}=require('../services/remote-games/install.cjs');
 const id=await register(store,f.root,'冬の港');
 assert.ok(id);
 const db=require('../services/store.cjs').openStore(store);
 try{
  const row=require('../services/library.cjs').activeGameForProgram(db,f.exe);
  assert.equal(row.id,id);
  assert.equal(path.resolve(row.executable),f.exe);
 }finally{db.close();}
});


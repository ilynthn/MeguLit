// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 恶性 (Fate/stay night REMASTERED fan-translated copy): the 汉化版向导 「切换到日文」 swap copied a backup
   folder's Steam program and steam_api64.dll over the translated ones. The game then only started through Steam, which
   the player does not own, so the game and its saves were out of reach. A switch never brings in a program or DLL that
   needs Steam (or another licence) the player's copy did not need; it is refused and leaves every file as it was, and a
   switch an earlier version made is put back at the next launch. Temporary folders only, never a real game. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const patch=require('../services/patch-swap.cjs'),{openStore}=require('../services/store.cjs');

function snapshot(dir){const out={};const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=path.join(d,e.name);if(e.isDirectory())walk(f);else out[path.relative(dir,f)]=fs.readFileSync(f,'latin1');}};walk(dir);return out;}
/* the smallest PE whose section table names SteamStub's .bind section (core/drm-wrap.cjs reads it as Steam DRM) */
function steamStub(size=0){const b=Buffer.alloc(Math.max(0x80,size));b.write('MZ',0,'latin1');b.writeUInt32LE(0x40,0x3c);b.write('PE',0x40,'latin1');b.writeUInt16LE(1,0x46);b.writeUInt16LE(0,0x54);b.write('.bind',0x58,'latin1');return b;}
function fateFixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-program-files-'));
 const closers=[];t.after(()=>{for(const close of closers)close();fs.rmSync(root,{recursive:true,force:true});});
 const game=path.join(root,'Fate stay night REMASTERED'),write=(rel,data)=>{const f=path.join(game,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);return f;};
 // What the player runs: the translation group's program and Steam stand-in, the translated data and their saves.
 const exe=write('fsn2-win64vc14-release.exe','MZ translated program without Steam');
 write('steam_api64.dll','steam emulator');
 write('data/script.pak','translated script');write('data/image.pak','shared images');
 write('savedata/system.sav','player progress');
 // The group's backup of the Steam files it replaced.
 write('backup/fsn2-win64vc14-release.exe',steamStub());
 write('backup/steam_api64.dll','Valve Corporation steam_api64');
 write('backup/data/script.pak','Japanese script');write('backup/data/image.pak','shared images');
 const db=()=>{const store=openStore(root);closers.push(()=>store.close());return store;};
 return {root,game,exe,db};
}

test('switching a fan-translated copy to Japanese never swaps in the Steam program and DLL',t=>{
 const fixture=fateFixture(t),{root,game,exe}=fixture,before=snapshot(game),db=fixture.db();
 db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)').run('g','Fate/stay night REMASTERED',exe,JSON.stringify({library:{dir:game,contentLanguage:'zh'}}));
 const {select}=require('../services/game-language.cjs');
 // The 汉化版向导 card's 「切换到日文」 (cn_guide_fix kind=swap) runs exactly this.
 assert.throws(()=>select(db,'g','ja',undefined,root),/PATCH_ORIGINAL_NEEDS_LICENCE/);
 assert.deepEqual(snapshot(game),before,'every file in the game folder is unchanged');
 assert.equal(db.prepare('SELECT executable FROM games WHERE id=?').get('g').executable,exe,'the game still starts the translated program');
 assert.equal(patch.status(root,'g',game,exe).issue,'PATCH_ORIGINAL_NEEDS_LICENCE');
 assert.throws(()=>patch.toJapanese(root,'g',game,exe),/PATCH_ORIGINAL_NEEDS_LICENCE/);
 assert.deepEqual(snapshot(game),before);
});

test('a translation that patched a runnable program still switches to the original and back (WHITE ALBUM2, #1534)',t=>{
 const {root,game,exe}=fateFixture(t);
 fs.rmSync(path.join(game,'backup'),{recursive:true});
 fs.mkdirSync(path.join(game,'backup','data'),{recursive:true});
 fs.writeFileSync(path.join(game,'backup','fsn2-win64vc14-release.exe'),'MZ original program without Steam');
 fs.writeFileSync(path.join(game,'backup','steam_api64.dll'),'another steam emulator');
 fs.writeFileSync(path.join(game,'backup','data','script.pak'),'Japanese script');
 fs.writeFileSync(path.join(game,'backup','data','image.pak'),'shared images');
 const before=snapshot(game);
 const result=patch.toJapanese(root,'g',game,exe);
 assert.equal(result.active,'ja');assert.equal(result.issue,'');
 assert.equal(fs.readFileSync(exe,'utf8'),'MZ original program without Steam');
 assert.equal(fs.readFileSync(path.join(game,'data','script.pak'),'utf8'),'Japanese script');
 assert.equal(patch.replacedProgram(root,'g'),false,'a runnable original is no switch to undo at launch');
 patch.toTranslated(root,'g',game);
 assert.deepEqual(snapshot(game),before);
});

test('the next launch puts back the program and DLL an earlier version swapped in, then starts the translated program',async t=>{
 const fixture=fateFixture(t),{root,game,exe}=fixture,before=snapshot(game);
 // The journal an earlier version left after swapping the Steam program and DLL in.
 const files=[];
 for(const rel of ['fsn2-win64vc14-release.exe','steam_api64.dll','data/script.pak']){
  const target=path.join(game,rel),from=path.join(game,'backup',rel),hash=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const entry={rel,target,hadPatched:true,original:hash(from),patched:hash(target)};
  fs.renameSync(target,target+patch.SUFFIX);fs.copyFileSync(from,target);files.push(entry);
 }
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','config','patch-swap.json'),JSON.stringify({g:{active:'ja',gameDir:game,backup:path.join(game,'backup'),exe:'fsn2-win64vc14-release.exe',patchedExe:exe,files,critical:[],kind:'file-backup'}}));
 assert.deepEqual(fs.readFileSync(exe),steamStub());
 const db=fixture.db();
 db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)').run('g','Fate/stay night REMASTERED',exe,JSON.stringify({library:{dir:game,exe,contentLanguage:'ja',source:'folder'}}));
 const previous=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
 let launch;try{({launch}=require('../services/bridge.cjs'));}finally{if(previous===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=previous;}
 t.mock.method(require('../services/background-games.cjs'),'foreground',async()=>{});
 t.mock.method(require('../services/game-language.cjs'),'originalExecutable',()=>({blocked:false}));
 const reached=Error('fixture ends before a process starts');let prepared='',filesAtStart=null;
 await assert.rejects(launch(db,'g',{prepareGame(file){prepared=file;filesAtStart=snapshot(game);throw reached;}}),e=>e===reached);
 assert.deepEqual(filesAtStart,before,'the translated program, DLL and data are back byte for byte before the game starts');
 assert.equal(prepared,exe);
 assert.equal(fs.readFileSync(exe,'utf8'),'MZ translated program without Steam');
});

test('importing a Japanese release whose programs differ keeps it as its own copy and leaves the game folder alone',async t=>{
 const {root,game,exe}=fateFixture(t);
 fs.rmSync(path.join(game,'backup'),{recursive:true});
 const steam=path.join(root,'Steam copy'),write=(rel,data)=>{const f=path.join(steam,rel);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,data);return f;};
 const steamExe=write('fsn2-win64vc14-release.exe',steamStub(30000));
 write('steam_api64.dll','Valve Corporation steam_api64');write('data/script.pak','Japanese script');write('data/image.pak','shared images');
 const before=snapshot(game),jio=require('../core/japanese-import-original.cjs');
 const preview=await jio.preview(game,steam,exe);
 assert.equal(preview.state,'separate');
 const result=await jio.apply(game,steam,exe);
 assert.equal(result.separate,true);assert.equal(result.exe,steamExe);
 assert.deepEqual(snapshot(game),before,'the player\'s program, DLL, data and saves are unchanged');
});

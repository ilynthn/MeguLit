// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures.cjs');
const {fpk,zlc2}=require('./helpers/engine-fixtures-e.cjs');
const {gamedat}=require('./helpers/engine-fixtures-f4a.cjs');
const registry=require('../services/original-engines/registry.cjs');
const library=require('../core/library.cjs');
const web=require('../services/original-engines/webbundle.cjs');
const scenes=require('../services/original-engines/scenes.cjs');

function sample(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'engine-detect-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return F.writeTree(dir,files);
}
const files=(...names)=>Object.fromEntries(names.map(n=>[n,'x']));
const game={'Novel.exe':'MZ'};
function check(t,tree,name,readers){
 const dir=sample(t,tree);
 assert.equal(library.engineOf(dir)?.name,name,Object.keys(tree).join(', '));
 assert.equal(registry.engineOf(dir),library.engineOf(dir));
 if(readers)assert.deepEqual(registry.readersFor(dir),readers);
 return dir;
}

// Layouts from trial ZIP directories and publisher installer file lists. All bytes are synthetic.
const systemC={...files('SysCfg.exe','chip.fpk','KG.fpk','BGCV.fpk'),'data.fpk':fpk({'start.scr':zlc2(Buffer.from('TITLE=demo'))},{encrypted:true})};
const pix={'pix.bin':'DX','pix.xml':'<game><description>PIX GAME STUDIO</description></game>'};
const pencil={...files('MovieTexture.dll','graphic.dat','bgm.dat'),'archive.dat':gamedat({'scenario.dat':Buffer.alloc(4)})};
const debo=files('bmp.pak','game.pak','mesh.pak','lua5.1.dll');
test('SystemC uses the Interheart reader only for the matching FPK family',t=>{
 for(const extra of [files('CV01.fpk'),files('MOV000.fpk','CV01_4.fpk')])check(t,{...game,...systemC,...extra},'SystemC',['interheart']);
 check(t,{...game,'data.fpk':systemC['data.fpk']},'Interheart (FPK)',['interheart']);
 check(t,{...game,...files('Arc00.dat','Arc01.dat','Arc02.dat','SysCfg.exe')},'Cyberworks (C,system)',['cyberworks']);
 check(t,{...game,...systemC,'data.fpk':'not an archive'},undefined);
});
test('PIX STUDIO needs its runtime pair and a separate game payload',t=>{
 check(t,{...game,...pix,'Novel.bin':'x'},'PIX STUDIO',[]);
 check(t,{...game,...pix,...files('Footy2.dll','pix.ttf','story.bin'),'pix.xml':'<game><save extension="pixsave"/></game>'},'PIX STUDIO',[]);
 check(t,{...game,...pix,'pix.xml':'<image/>','story.bin':'x'},undefined);
 check(t,{...game,...pix},undefined);
 check(t,{...game,...files('pix.bin','story.bin','sys3ini.bin','data.alf')},'ARCGameEngine (Eushully)');
});
for(const name of ['2XT - Pencil Adventure Engine','2RM - Adventure Engine'])test(name+' needs both PAC2 and the product field',t=>{
 for(const padding of ['','\0']){
  const exe=Buffer.from('MZ\0ProductName\0'+padding+name+'\0','utf16le');
  check(t,{'Trial.exe':exe,...pencil},name,['pjadv']);
  check(t,{'Trial.exe':exe,...pencil,'archive.dat':'DDP2'},'DDSystem');
  check(t,{'Patch.exe':exe,...game,...pencil},'PJADV',['pjadv']);
 }
 check(t,{...game,...pencil},'PJADV',['pjadv']);
});
test('DebonosuFactory requires game, mesh and bitmap packs alongside Lua',t=>{
 for(const extra of [files('patch.pak'),files('articulated.pak')])check(t,{...game,...debo,...extra},'DebonosuFactory',[]);
 check(t,{...game,...files('game.pak','lua5.1.dll','grp.pak','char.pak','voice.pak')},'Leaf / AQUAPLUS');
 check(t,{...game,...debo,'game.pak':'HyPack'},'Kogado (HyPack)');
});

const mware=files('Mware.dll','system.npk','dx.npk');
const npk=v=>Buffer.concat([Buffer.from('NPK'+v),Buffer.alloc(28)]);
test('Diesel runtime with NPK keeps both readers, plain NPK and NPA stay separate',t=>{
 const readers=['nitroplus-n4','nitro-npk'];
 for(const [v,extra] of [[2,'particle.npk'],[3,'N4_sys.npk']]){
  const dir=check(t,{...game,...mware,'script.npk':npk(v),[extra]:'x'},'Nitroplus (Diesel / NPK)',readers);
  assert.equal(library.engineOf(dir).hook,true,'Diesel retains NPK hook support');
  check(t,{...game,'script.npk':npk(v)},'Nitroplus (NPK)',readers);
 }
 check(t,{...game,...mware,'script.npk':'not NPK','nss.npa':'x'},'Nitroplus (NPA)');
 check(t,{...game,'system.npk':'NPK2'},undefined);
});
const ages=files('Ages3ResT.dll','ages_UWPF.dll','ages_screenSv.dll');
const mk2=files('erc_nospfx.dll','obb/pack.bin','fzmedia-win64vc14-release-dynamic.dll','boot.dat','dep.dat');
test('AGES 7.0 pairs the RIO sidecar by stem and retains rUGP reading',t=>{
 for(const stem of ['first','other11'])check(t,{...game,...ages,...files(stem+'.rio',stem+'.rio.ici',stem+'.rio.002')},'rUGP (AGES 7.0)',['rugp']);
 check(t,{...game,...files('game.rio','game.rio.ici','Ages3ResT.dll')},'rUGP (age)',['rugp']);
 check(t,{...game,...files('game.rio','game.ici')},'rUGP (age)',['rugp']);
 check(t,{...game,...files('a.rio','b.rio.ici')},undefined);
 check(t,{...game,...ages},undefined);
});
test('AGES Mk2 needs the fz runtime, FPD magic wins over the shared obb path',t=>{
 for(const extra of [files('ver.dat'),files('obb/pack00m.bin','pldep.dat')])check(t,{...game,...mk2,...extra},'AGES Mk2',[]);
 check(t,{...game,...mk2,'obb/pack.bin':'FPD\0'},'FPD (fz engine)',['fpd']);
 check(t,{...game,'obb/pack00d.bin':'FPD\0'},'FPD (fz engine)',['fpd']);
 check(t,{...game,...files('obb/pack.bin','erc_nospfx.dll')},undefined);
});

const yox=files('base/script.dat','base/config.dat','base/graphic.dat','base/ui.dat','base/font.dat');
test('Yox ADV+++ needs a base script and matching resources at both detection entries',t=>{
 for(const extra of [files('base/script_en.dat'),files('base/voice.dat','base/script_es.dat')]){
  const d=check(t,{...game,...yox,...extra},'Yox ADV+++',[]);
  assert.ok(registry.lunaHook(d).some(h=>h.cls==='YOX'));
 }
 const other=check(t,{...game,'base/cache.dat':'x','archive.dat':'DDP3'},'DDSystem');
 assert.ok(!registry.lunaHook(other).some(h=>h.cls==='YOX'));
 check(t,{...game,...files('base/script.dat','base/config.dat')},undefined);
});
test('Ivory script packs use GARbro, other PKs do not',t=>{
 for(const file of ['script.pk','misc/script.pk'])check(t,{...game,[file]:'fPK '},'Ivory',['garbro']);
 check(t,{...game,'voice.pk':'fPK ','script.pk':'PK\x03\x04'},undefined);
});
test('Ciel accepts system, message or background archives beside the read-state file',t=>{
 for(const arc of ['sys.arc','msg.arc','bg.arc'])check(t,{...game,...files('sys/kidoku.dat',arc)},'Ciel',[]);
 check(t,{'Game.exe':'MZ',...files('sys/kidoku.dat','sys.arc','msg.arc')},'Ciel',[]);
 check(t,{...game,...files('sys/kidoku.dat','Rio.arc')},'AdvHD / WillPlus');
});
test('Ciel stays a LunaHook candidate even without library archive evidence',t=>{
 const bare=check(t,{...game,'sys/kidoku.dat':'x'},undefined);
 assert.ok(registry.lunaHook(bare).some(h=>h.cls==='Ciel'));
});
const regista=files('data/sn.bin','data/bg.cpk','data/sys.cpk','data/vo.cpk');
const mvgl=files('gamedata/app_0.dx11.mvgl','gamedata/boot.json','gamedata/app_0_sound.dx11.cpk');
test('Yeti/Regista requires a scenario and matching sound and system packs',t=>{
 for(const exe of ['Novel.exe','Demo.exe'])check(t,{[exe]:'MZ',...regista},'Yeti/Regista Engine',[]);
 check(t,{...game,...files('data/sn.bin','data/bg.cpk')},undefined);
 check(t,{...game,...files('data/vo.cpk'),'sound.cpk':'CPK '},'CRIware (CPK / AFS)');
});
test('Media.Vision requires MVGL archives in addition to CRI media',t=>{
 for(const exe of ['Novel.exe','Demo.exe'])check(t,{[exe]:'MZ',...mvgl},'Media.Vision Game Library',[]);
 check(t,{...game,...files('gamedata/boot.json'),'sound.cpk':'CPK '},'CRIware (CPK / AFS)');
});
const gc=files('asset/_titles/icon.png','asset/assetList.json','asset/audio/music.ogg');
const ifa=files('iFCon','iFDll.dll','ClearScript.dll');
test('iFAction needs its content and runtime beside the program',t=>{
 for(const exe of ['Game.exe','Novel.exe'])check(t,{[exe]:'MZ',...ifa},'iFAction Game Maker',[]);
 check(t,{...game,...files('ClearScript.dll','iFDll.dll','UnityPlayer.dll')},'Unity');
});
test('GameCreator exports and Unity Game Creator have different fingerprints',t=>{
 for(const exe of ['Game.exe','Novel.exe'])check(t,{[exe]:'MZ',...gc},'GameCreator',[]);
 check(t,{...game,...files('Novel_Data/Managed/GameCreator.Runtime.Core.dll','asset/assetList.json')},'Unity (Game Creator)');
 check(t,{...game,...files('asset/assetList.json','ClearScript.dll','iFDll.dll')},undefined);
 check(t,{...game,'Novel_Data/Managed/GameCreatorTools.txt':'x'},'Unity');
});
test('OROCHI identifies the executable folder only with the sibling GxMizuchi resources',t=>{
 for(const exe of ['Application.exe','Novel.exe']){
  const dir=sample(t,{['bin/'+exe]:'MZ',...files('bin/beast64.dll','bin/bink2w64.dll','finalizedWin64/GxMizuchi/media/mswin/d3d11/config/settings')});
  assert.equal(library.engineOf(path.join(dir,'bin'))?.name,'OROCHI');
 }
 check(t,{...game,...files('beast64.dll','bink2w64.dll','Engine/Binaries/test')},'Unreal Engine');
});
test('Rejet Engine belongs to Module, not the installer or an unrelated RPD folder',t=>{
 for(const stem of ['First','Second']){
  const dir=sample(t,{'Setup.exe':Buffer.alloc(300000),['Module/'+stem+'.exe']:Buffer.alloc(200000),
   ...files('Module/gd.dat','Module/pf.dat','Module/sd.dat','Resource/Scenario.rpd','Resource/Layout.rpd','Resource/Object.rpd')});
  const mod=path.join(dir,'Module');
  assert.equal(library.engineOf(dir),null);
  assert.equal(library.engineOf(mod)?.name,'Rejet Engine');
  assert.equal(library.findGame(dir).exe,path.join(mod,stem+'.exe'));
  fs.unlinkSync(path.join(dir,'Resource','Scenario.rpd'));
  assert.equal(library.engineOf(mod),null);
  F.writeTree(mod,{'data.xp3':'x'});
  assert.equal(library.engineOf(mod)?.name,'KiriKiri');
 }
});

const story={'data/scenario/first.ks':'こんにちは。[p]','tyrano/tyrano.base.js':'//'};
test('NW.js, Electron and CEF shells require actual game assets',t=>{
 const app={'index.html':'<main>設定</main>','package.json':'{}','js/main.js':'const ui="日本語"','scenario/config.json':'{}'};
 for(const folder of [{'package.nw':F.zip(app)},{'resources/app.asar':F.asar(app)},{...app,'libcef.dll':'x'},{'package.json':'{}','www/js/main.js':'//'}]){
  const dir=check(t,{...game,...folder},undefined);
  assert.equal(web.probe(dir,'html5'),false);
 }
 check(t,{...game,'package.nw':F.zip(story)},'TyranoScript',['tyrano']);
 check(t,{...game,'resources/app.asar':F.asar(story)},'TyranoScript',['tyrano']);
 check(t,{...game,'libcef.dll':'x','game/scene/start.txt':'独白'},'WebGAL',['webgal']);
 check(t,{...game,'www/js/rpg_core.js':'//','package.json':'{}'},'RPG Maker MV/MZ',['rpgmaker']);
 check(t,{...game,'www/data/System.json':'{}','www/data/MapInfos.json':'[]'},'RPG Maker MV/MZ',['rpgmaker']);
 check(t,{...game,'package.nw':F.zip({...app,'data/scn.json':'{}'})},'HTML5 / Electron / NW.js',['html5']);
});
test('HTML5 reads dialogue and tracks sources even when library evidence is insufficient',t=>{
 for(const prefix of ['','www/']){
  const script=prefix+'js/chapter.js';
  const dir=check(t,{...game,'package.json':'{}',[prefix+'index.html']:'<html>',[script]:'const text="今日も晴れですね。";'},undefined);
  assert.ok(web.engines.html5.sources(dir).includes(path.join(dir,script)));
  assert.deepEqual(scenes.read('html5',dir).flatMap(s=>s.lines),['今日も晴れですね。']);
 }
});
for(const exe of ['Game_CHS.exe','游戏中文版.exe'])test(exe+' keeps engine detection for localized releases',t=>{
 const program={[exe]:'MZ'};
 check(t,{...program,'script.npk':npk(2)},'Nitroplus (NPK)');
 check(t,{...program,...pencil},'PJADV');
 check(t,{...program,'data.fpk':systemC['data.fpk']},'Interheart (FPK)');
 check(t,{...program,...files('game.rio','game.rio.ici')},'rUGP (age)');
 check(t,{...program,'www/js/rpg_core.js':'//'},'RPG Maker MV/MZ');
 check(t,{...program,'js/rmmz_core.js':'//'},'RPG Maker MV/MZ');
 check(t,{...program,'package.nw':F.zip(story)},'TyranoScript');
 check(t,{...program,...files('index.html','package.json','data/scn.json')},'HTML5 / Electron / NW.js');
});
test('localized game executables can carry Tyrano and HTML5 scripts',t=>{
 const zip=tree=>F.zip(tree,{prefix:Buffer.from('MZ')});
 for(const runtime of ['nw.pak','nw.dll']){
  const dir=check(t,{'Game_CHS.exe':zip(story),[runtime]:'x'},'TyranoScript');
  assert.deepEqual(scenes.read('tyrano',dir).flatMap(s=>s.lines),['こんにちは。']);
 }
 const html={'index.html':'<html>','package.json':'{}','data/scn.json':'["おはようございます。"]'};
 const dir=check(t,{'游戏中文版.exe':zip(html),'nw.dll':'x'},'HTML5 / Electron / NW.js');
 assert.deepEqual(scenes.read('html5',dir).flatMap(s=>s.lines),['おはようございます。']);
});
test('a helper carrying an appended game ZIP cannot turn a tool folder into a game',t=>{
 const zip=F.zip(story,{prefix:Buffer.from('MZ')});
 for(const n of ['Setup.exe','NovelInstaller.exe','セットアップ.exe','Update.exe','Novel_patch.exe','游戏汉化补丁.exe','汉化启动器.exe','遊戲漢化啟動器.exe']){
  const dir=check(t,{[n]:zip,'nw.pak':'x'},undefined);
  assert.equal(require('../services/original-engines/tyrano.cjs').isTyrano(dir),false);
  check(t,{[n]:F.zip({'scene/start.txt':'開始'},{prefix:Buffer.from('MZ')}),'nw.dll':'x'},undefined);
  check(t,{[n]:'MZ','package.nw':F.zip(story)},undefined);
 }
 check(t,{...game,'nw.dll':'x','Novel.exe':zip},'TyranoScript');
});
test('a CatSystem2 game whose program was renamed is known by the archive of its scripts (NEKOPARA Vol. 3)',t=>{
 const tree={...files('NEKOPARAvol3.exe','cs2confx.dll','config.int','image_bg.int','steam_api.dll'),'scene.int':Buffer.from('KIF\0Q\0\0\0__key__.dat','latin1')};
 const dir=check(t,tree,'CatSystem2',['catsystem2']);
 assert.equal(require('../core/profiles/index.cjs').profileFor({exe:require('node:path').join(dir,'NEKOPARAvol3.exe'),engine:'CatSystem2'}).draw?.cs2Plane,true);
 check(t,{'scene.int':tree['scene.int'],'Patch.exe':'x'},undefined);
});
test('a patch, installer, translation launcher or resource directory alone is not a release',t=>{
 check(t,files('Setup.exe','UPDATE00.INT','UPDATE01.INT'),undefined);
 check(t,files('Patch.exe','cs2confx.dll','startup.xml','update01.int'),undefined);
 check(t,files('cs2.exe','cs2conf.dll','scene.int'),'CatSystem2',['catsystem2']);
 for(const side of [{},files('setup.exe'),files('Game_patch.exe'),files('汉化启动器.exe')]){
  if(Object.keys(side).length)for(const layout of [systemC,pencil,{...mware,'script.npk':npk(2)},{...ages,...files('game.rio','game.rio.ici')}]){
   check(t,{...side,...layout},undefined);
  }
  for(const layout of [yox,mk2,debo,{...pix,'story.bin':'x'},gc,ifa,regista,mvgl,files('sys/kidoku.dat','bg.arc'),{'script.pk':'fPK '}]){
   check(t,{...side,...layout},undefined);
  }
 }
});

test('DAI_SYSTEM requires its script archive header, never just a shared .pac extension',t=>{
  const marker='DAI_SYSTEM_01000';
  const dir=check(t,{...game,'DATA_SCRIPT.PAC':marker+'rest','data_voice.pac':marker},'DAI_SYSTEM',[]);
  assert.equal(library.engineOf(dir).hook,null);
  for(const other of [{'data_script.pac':'unknown'}, {'data_script.pac':'DAI_SYSTEM_'}, {'data_voice.pac':marker}]) {
    assert.notEqual(library.engineOf(sample(t,{...game,...other}))?.name,'DAI_SYSTEM');
  }
});

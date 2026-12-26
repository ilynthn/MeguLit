// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const P=require('../core/profiles/index.cjs');

/* a Unity Mono game folder whose Assembly-CSharp carries the given names in its metadata string heap (the way the compiler stores
   them: NUL-ended, a name that ends another one stored as that one's tail) */
function game(names){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-kemco-profile-'));
 const managed=path.join(dir,'game_Data','Managed');fs.mkdirSync(managed,{recursive:true});
 fs.writeFileSync(path.join(dir,'game.exe'),'MZ');
 fs.writeFileSync(path.join(managed,'Assembly-CSharp.dll'),Buffer.concat([Buffer.from('MZ\0#Strings\0'),...names.map(n=>Buffer.from(n+'\0'))]));
 return {dir,exe:path.join(dir,'game.exe')};
}
const KEMCO=['MainScene','nameMessage','messageSprite','parentObject','LastMes','dialogList','waitArray','CurrentFrame','rubyArray','fontSprite','Button','Mes'];

test('an uncalibrated game built on the KEMCO message component gets the component path',()=>{
 const g=game(KEMCO);
 try{
  const p=P.profileFor({engine:'Unity',exe:g.exe,title:'',folder:g.dir});
  assert.ok(p.layers.includes('engine-kemco-uncalibrated'),p.layers);assert.equal(P.get(p,'draw.kemcoSprites'),true);
  assert.equal(P.get(p,'page.engineRows'),true,'every character on its own place, not only the line\'s start');
  assert.equal(P.get(p,'source.engineLines'),false,'the component tells its sentence whole: rows still being typed are not read as sentences');
  assert.equal(P.get(p,'draw.placedRubyFit'),true,'a choice\'s reading stands off its characters');
  assert.equal(P.get(p,'input.choicesToGame'),true,'a press on a choice\'s words picks it: the game\'s button is under them');
  assert.equal(P.unityFramework(g.exe),'','not a scenario framework: its scripts stay with the Unity readers');
 }finally{fs.rmSync(g.dir,{recursive:true,force:true});}
});

/* a 32-bit Unity 2018 Mono player next to the Unity text pack, as validation/text-paths.test.cjs builds them */
function player(root,names){
 const dir=path.join(root,'game'),data=path.join(dir,'Game_Data'),exe=path.join(dir,'Game.exe'),b=Buffer.alloc(512);
 fs.mkdirSync(path.join(data,'Managed'),{recursive:true});fs.mkdirSync(path.join(dir,'MonoBleedingEdge'));
 b.write('MZ');b.writeUInt32LE(0x80,0x3c);b.write('PE\0\0',0x80,'latin1');b.writeUInt16LE(0x14c,0x84);fs.writeFileSync(exe,b);
 fs.writeFileSync(path.join(dir,'UnityPlayer.dll'),'up');
 fs.writeFileSync(path.join(data,'Managed','Assembly-CSharp.dll'),Buffer.concat([Buffer.from('MZ\0#Strings\0'),...names.map(n=>Buffer.from(n+'\0'))]));
 const header=Buffer.alloc(128);header.writeUInt32BE(108,0);header.writeUInt32BE(128,4);header.writeUInt32BE(15,8);header.writeUInt32BE(128,12);header.write('2018.3.10f1',20,'ascii');
 fs.writeFileSync(path.join(data,'mainData'),header);
 const pack=path.join(root,'runtime','unity-text');
 for(const a of ['x86','x64']){fs.mkdirSync(path.join(pack,a,'BepInEx','core'),{recursive:true});fs.writeFileSync(path.join(pack,a,'winhttp.dll'),'doorstop '+a);fs.writeFileSync(path.join(pack,a,'doorstop_config.ini'),'[General]\nenabled = true\n');fs.writeFileSync(path.join(pack,a,'BepInEx','core','BepInEx.dll'),'b');}
 fs.writeFileSync(path.join(pack,'MeguLitUnityText.dll'),'plugin');
 return exe;
}
const unjunction=d=>{if(!fs.existsSync(d))return;for(const s of fs.readdirSync(d)){const p=path.join(d,s);for(const n of fs.readdirSync(p)){const q=path.join(p,n);if(fs.lstatSync(q).isSymbolicLink())fs.rmdirSync(q);}}};

test('learning mode starts a KEMCO game with the Unity text plugin without the owner switch; other Mono games launch as before',async()=>{
 const {prepare}=require('../core/text-paths-launch.cjs');
 for(const [names,expected] of [[KEMCO,'unity'],[KEMCO.filter(n=>n!=='waitArray'),null]]){
  const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-kemco-launch-')),shadowRoot=path.join(root,'shadow');
  let prepared;
  try{
   prepared=await prepare({root,exe:player(root,names),profile:{engine:'unity'},shadowRoot,enabled:false});
   assert.equal(prepared?.path??null,expected,expected?'the component is hidden and drawn from the first line':'an ordinary Mono game keeps the ordinary launch');
   if(prepared)assert.ok(fs.existsSync(path.join(prepared.cwd,'BepInEx','plugins','MeguLit','MeguLitUnityText.dll')),'the game loads the plugin from its shadow');
  }finally{await prepared?.session.stop();unjunction(shadowRoot);fs.rmSync(root,{recursive:true,force:true});}
 }
});

/* 2026-12-23 (review of #2687: the key off for this game, and it still started from the plugin's shadow folder) */
test('a KEMCO game whose own settings turn the component path off starts from its own folder',async()=>{
 const {prepare}=require('../core/text-paths-launch.cjs'),auto=require('../core/auto-profile.cjs'),O=require('../services/engine-options.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-kemco-off-')),shadowRoot=path.join(root,'shadow'),exe=player(root,KEMCO);let prepared;
 try{
  const file=path.join(O.dir(root),await auto.exeKey(root,exe)+'.json');fs.mkdirSync(path.dirname(file),{recursive:true});
  const write=on=>fs.writeFileSync(file,JSON.stringify({schema:1,engine:'unity',settings:{draw:{kemcoSprites:on}}}));
  write(false);prepared=await prepare({root,exe,profile:{engine:'unity'},shadowRoot,enabled:false});assert.equal(prepared,null);assert.ok(!fs.existsSync(shadowRoot));
  write(true);prepared=await prepare({root,exe,profile:{engine:'unity'},shadowRoot,enabled:false});assert.equal(prepared?.path,'unity');
 }finally{await prepared?.session.stop();unjunction(shadowRoot);fs.rmSync(root,{recursive:true,force:true});}
});

/* 2026-12-23 (review of #2687: the second play of a KEMCO game lost its in-place text) a calibration measured over the component's
   layer and verified on this PC stays over it, as KiriKiri's does over its engine file's advice */
test('a KEMCO game whose own calibration was verified here keeps its text hidden and drawn in place',()=>{
 const auto=require('../core/auto-profile.cjs'),g=game(KEMCO);
 try{
  const input={engine:'Unity',exe:g.exe},rec=auto.record({key:'k',engine:'unity',exe:g.exe,result:{mode:'hide',settings:{page:{effectFrames:2}}},base:auto.baseOf(P.profileFor(input))});
  const next=P.profileFor({...input,verifiedLocal:rec.settings,...(rec.base?{verifiedLocalBase:rec.base}:{})});
  assert.equal(P.get(next,'draw.kemcoSprites'),true);assert.equal(next.layers,'core+engine+engine-uncalibrated+engine-kemco-uncalibrated+verified-local');
  assert.equal(auto.baseOf(P.profileFor({...input,official:{draw:{roles:false}}})),'','a run without advice is not marked');
 }finally{fs.rmSync(g.dir,{recursive:true,force:true});}
});

test('other Unity games, and a KEMCO game with a diff of its own, keep the switch off',()=>{
 const other=game(KEMCO.filter(n=>n!=='waitArray')),g=game(KEMCO);
 try{
  for(const engine of ['Unity','']){const p=P.profileFor({engine,exe:other.exe});assert.equal(P.get(p,'draw.kemcoSprites'),false);assert.ok(!p.layers.includes('engine-kemco-uncalibrated'));}
  /* a diff somebody made for this game ends the advice, as for every engine's uncalibrated layer */
  const calibrated=P.profileFor({engine:'Unity',exe:g.exe,official:{draw:{roles:false}}});
  assert.equal(P.get(calibrated,'draw.kemcoSprites'),false);assert.ok(!calibrated.layers.includes('engine-kemco-uncalibrated'));
  /* another engine's program never gets it */
  assert.equal(P.get(P.profileFor({engine:'KiriKiri',exe:g.exe}),'draw.kemcoSprites'),false);
 }finally{for(const x of [other,g])fs.rmSync(x.dir,{recursive:true,force:true});}
});

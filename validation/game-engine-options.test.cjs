// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-11 游戏详情 → 引擎开关 (1.4.38 notes: 「这些都默认关闭，在游戏设置里打开」, there was no switch to open): the detail page shows the
   switches of the game's engine only, a switch is stored as this exe's user layer and the running profile takes it; an engine
   without switches shows nothing. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const options=require('../services/engine-options.cjs'),Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const {launch}=require('../services/cardinal/cdp.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');

const cmvsVersion='8048c7615b019d3b2ef867ad2bcc108f27092c7712250794d27d33e6cd7f2930';
const cmvs64Version='637d2928efab89e7b5fc68b2d0801cfdefbfa65558b69378580c145c52b8c05b';
const majiroVersion='5b8e80f3aa1fb7d3ae122921c25101e65a93ef3ccf51595a50213c43c8f58742';
const nscripterVersion='16788a182f59f624f8f8e9ccf8e70acdaee45b25c0885b06434cb29476a492b8';
const realliveVersion='0075c027058b0c2f68d486e730fb5fe7948f979452518cc13d28b2b860364f9a';
const yurisVersion='00f499857bd9190de75345880ea4b3ac4c56dbdd6cd924d5b20a1311440fade0';
const {cs2,legacy}=require('./helpers/message-window-fixtures.cjs');
function library(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-engine-options-'));
 const exe=name=>{const dir=path.join(root,'games',name);fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,name+'.exe');fs.writeFileSync(file,'MZ '+name);return file;};
 const games={yuzu:{id:'yuzu',title:'ADV',engine:'Yuzu',executable:exe('eden'),emulatorTitleId:'01005F700DC56000'},
  kirikiri:{id:'kirikiri',title:'KiriKiri game',engine:'KiriKiri',executable:exe('krkr')},
  unity:{id:'unity',title:'Unity game',engine:'Unity',executable:exe('unity')},
  artemis:{id:'artemis',title:'Artemis game',engine:'Artemis',executable:exe('artemis')},
  reallive:{id:'reallive',title:'RealLive game',engine:'RealLive',executable:exe('reallive')},
  yuris:{id:'yuris',title:'YU-RIS game',engine:'YU-RIS',executable:exe('yuris')},
  cmvs:{id:'cmvs',title:'CMVS game',engine:'CMVS',executable:exe('cmvs32')},
  cmvs64:{id:'cmvs64',title:'CMVS game',engine:'CMVS',executable:exe('cmvs64')},
  majiro:{id:'majiro',title:'Majiro game',engine:'Majiro',executable:exe('majiro')},
  nscripter:{id:'nscripter',title:'NScripter game',engine:'NScripter',executable:exe('nscr')},
  siglus:{id:'siglus',title:'Siglus game',engine:'SiglusEngine',executable:exe('siglus')},
  advhd:{id:'advhd',title:'Will',engine:'AdvHD / WillPlus',executable:exe('will')},
  bgi:{id:'bgi',title:'BGI game',engine:'BGI',executable:exe('bgi')}};
 legacy(path.dirname(games.advhd.executable));
 return {root,games};
}

test('同一模拟器的原位显示按作品区分，正文、名字和选项各自授权，默认关闭',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const executable=path.join(root,'eden.exe'),title='01005F700DC56000';
 fs.writeFileSync(executable,'MZ test');
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(':memory:');
 t.after(()=>db.close());
 db.exec('CREATE TABLE games(id TEXT,original TEXT)');
 const fromLibrary=(id,titleId)=>{
  db.prepare('INSERT INTO games VALUES(?,?)').run(id,JSON.stringify({library:{emulator:{titleId,file:'image.nsp'}}}));
  const entry={id,executable,title:'ADV'};
  return require('../services/emulator-games.cjs').forOptions?.(db,entry)||entry;
 };
 const game=fromLibrary('sample',title),other=fromLibrary('other','0100000000000000');
 const rows=async g=>(await options.read(root,g)).options.map(o=>[o.id,o.on]);
 assert.deepEqual(await rows(game),[['text',false],['name',false],['choice',false]]);
 assert.deepEqual(await rows(other),[]);
 assert.deepEqual(Object.keys(game).sort(),['emulatorTitleId','executable','id','title']);
 await options.save(root,game,{name:true});
 assert.deepEqual(await rows(game),[['text',false],['name',true],['choice',false]]);
 const draw=()=>options.layer(root,key).draw,key=await auto.exeKey(root,executable);
 assert.deepEqual(draw().yuzuNameTitles,[title]);
 assert.equal(draw().sourceHide,undefined);
 assert.deepEqual(require('../core/name-plate.cjs').profile({draw:draw()},false).draw.yuzuNameTitles,[]);
 await options.save(root,game,{text:true,name:false});
 assert.deepEqual(await rows(game),[['text',true],['name',false],['choice',false]]);
 assert.deepEqual(await rows(other),[]);
 assert.deepEqual(await rows({...game,executable:game.executable+'.bak'}),[]);
 await options.save(root,game,{text:false,choice:true});
 assert.deepEqual(await rows(game),[['text',false],['name',false],['choice',true]]);
 assert.deepEqual(draw().yuzuChoiceTitles,[title]);
 assert.deepEqual(await rows(other),[]);
 await options.save(root,game,{choice:false});
 assert.deepEqual(draw().yuzuChoiceTitles,[]);
 assert.deepEqual(draw().yuzuTextTitles,[]);
 assert.ok(require('../core/profiles/domains.cjs').clean({draw:{yuzuNameTitles:['*']}}).rejected.length);
});

test('untested in-place options start off and can be enabled per game',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const cases=[
  ['catsystem2','CS2 fixture','cs2',['text']],
  ['advhd','WillPlus fixture','advhd',['text']],
  ['unity','制服カノジョ3','SEIFUKU3',['choice','log']],
  ['unity','魔法少女ノ魔女裁判','manosaba',['choice','log']],
  ['artemis','ピオフィオーレの晩鐘 -Ricordo-','Ricordo',['log']],
  ['tyrano','V4 fixture','Tyrano',['log']],
 ];
 for(const [engine,title,name,ids] of cases){
  const executable=path.join(root,name+'.exe');fs.writeFileSync(executable,name);
  const game={engine,title,executable};
  if(engine==='catsystem2')cs2(root);
  if(engine==='advhd')legacy(root);
  const read=async()=>Object.fromEntries((await options.read(root,game)).options.filter(o=>ids.includes(o.id)).map(o=>[o.id,o.on]));
  const values=on=>Object.fromEntries(ids.map(id=>[id,on]));
  /* 2026-12-23 a CatSystem2 game no seed knows takes its authored message window from the engine file's advice (uncalibrated):
     the row shows it on, and the player's switch still decides */
  const advised=engine==='catsystem2';
  assert.deepEqual(await read(),values(advised),title+' before opting in');
  await options.save(root,game,values(true));assert.deepEqual(await read(),values(true),title+' after opting in');
  await options.save(root,game,values(false));assert.deepEqual(await read(),values(false),title+' after switching off');
 }
});

test('KAG log and Artemis auto roles can be toggled separately without granting other text',async t=>{
 const {root,games}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'artemis',executable:path.join(root,'Lua.exe')};fs.writeFileSync(game.executable,'Lua');
 /* nobody calibrated it: options start on, the history stays the game's own; what the player switches stays as switched */
 {const own={engine:'artemis',executable:path.join(root,'Bare.exe')};fs.writeFileSync(own.executable,'Bare');
  const at=Object.fromEntries((await options.save(root,own,{choice:false})).options.map(o=>[o.id,o.on]));assert.equal(at.choice,false);assert.equal(at.log,false);
  const then=Object.fromEntries((await options.save(root,own,{log:true})).options.map(o=>[o.id,o.on]));assert.equal(then.choice,false);assert.equal(then.log,true);}
 require('./helpers/kirikiri-seeded.cjs').asSeeded(t,'artemis');
 const state=async(g,v)=>Object.fromEntries((await options.save(root,g,v)).options.map(o=>[o.id,o.on]));
 assert.deepEqual(await state(game,{name:true,choice:true}),{name:true,choice:true,log:false});
 assert.deepEqual(await state(game,{name:false,log:true}),{name:false,choice:true,log:true});
 assert.deepEqual(await state(game,{choice:false}),{name:false,choice:false,log:true});
 assert.deepEqual(await state(games.kirikiri,{log:true}),{name:false,choice:false,log:true});
});

test('CMVS history is independent of the message switch and only offered with a verified log rectangle',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'cmvs',title:'ハピメア',executable:path.join(root,'cmvs32.exe')};
 fs.writeFileSync(game.executable,'adjacent build');
 const read=async()=>Object.fromEntries((await options.read(root,game)).options.map(o=>[o.id,o.on]));
 await options.save(root,game,{log:true});
 assert.equal((await read()).log,undefined);
 const key=cmvsVersion;
 t.mock.method(auto,'exeKey',async()=>key);
 const ED=require('../core/engine-draw.cjs');
 const profile=()=>Profiles.profileFor({engine:'cmvs',title:game.title,exe:game.executable,exeSha256:key,user:options.layer(root,key)});
 assert.deepEqual(await read(),{name:true,choice:true,log:false});
 assert.equal(ED.settings(profile()).cmvsMessage,true);
 assert.equal(ED.settings(profile()).cmvsChoiceText,1);
 assert.equal(ED.settings(profile()).cmvsBacklog,undefined);
 const {engineTable}=profile().draw;
 for(const patch of [{engine:'other'},{logObject:12},{logObject:'0'},{logGrid:[25,30,35,104,6]},
   {logRect:[1280,720,691,620]},{logGrid:[25,24,35,104,6,2]},{logGrid:[25,30,35,104,8,2]},
   {logGrid:[25,30,35,104,6,25]},{logGrid:[25,30,35,104,6,0.5]}]){
  const draw={cmvsBacklog:true,engineTable:{...engineTable,...patch}};
  assert.equal(ED.settings({engine:'cmvs',draw}).cmvsBacklog,undefined);
 }
 await options.save(root,game,{name:false,log:true});
 assert.deepEqual(await read(),{name:false,choice:true,log:true});
 assert.equal(ED.settings(profile()).cmvsChoiceText,1);
 await options.save(root,game,{choice:false});
 assert.deepEqual(await read(),{name:false,choice:false,log:true});
 const lines=[],draw=new ED.EngineDraw({profile:profile(),hiding:true,transport:{write:c=>lines.push(ED.krkrControlText(c)),stop(){}}});
 assert.equal(draw.active,true);
 assert.match(lines.at(-1),/ cmvsBacklog=1 cmvsLogHide=1\r\n#table cmvs .*logRect=1280,720,592,620 .*logGrid=25,30,35,104,6,2/);
 assert.doesNotMatch(lines.at(-1),/cmvsMessage=|cmvsChoiceText=/);
 draw.setHiding(false);
 assert.match(lines.at(-1),/ cmvsBacklog=1/);
 assert.doesNotMatch(lines.at(-1),/cmvsLogHide/);
 await options.save(root,game,{name:true});
 assert.deepEqual(await read(),{name:true,choice:false,log:true});
 await options.save(root,game,{log:false});
 draw.setProfile(profile());
 assert.match(lines.at(-1),/cmvsMessage=1/);
 assert.doesNotMatch(lines.at(-1),/cmvsBacklog|cmvsLogHide|cmvsChoiceText=/);
 const wire=()=>ED.krkrControlText({...ED.settings(profile()),names:true});
 assert.match(wire(),/#names/);
 await options.save(root,game,{name:false,choice:true});
 assert.match(wire(),/cmvsMessage=1 cmvsChoiceText=1/);
 assert.doesNotMatch(wire(),/#names/);
 const old=options.load(root,key);
 old.settings.draw={cmvsMessage:true};
 fs.writeFileSync(path.join(root,'data/config/user-layers',key+'.json'),JSON.stringify(old));
 assert.deepEqual(await read(),{name:true,choice:true,log:false});
 await options.save(root,game,{choice:false});
 assert.deepEqual(await read(),{name:true,choice:false,log:false});
 assert.match(wire(),/#names/);
 assert.doesNotMatch(wire(),/cmvsChoiceText=/);
 draw.stop();
});

test('NScripter logsp only on measured builds, independent of the two legacy roles',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'nscripter',executable:path.join(root,'game.exe')};
 fs.writeFileSync(game.executable,'adjacent build');
 const read=async()=>Object.fromEntries((await options.read(root,game)).options.map(o=>[o.id,o.on]));
 await options.save(root,game,{log:true});
 /* 2026-12-22 a game no seed has calibrated reads the dialogue and the select menu from the interpreter (engine file, uncalibrated) */
 assert.deepEqual(await read(),{text:true,choice:true});
 const key=nscripterVersion;
 t.mock.method(auto,'exeKey',async()=>key);
 await options.save(root,game,{text:false,choice:false});
 assert.deepEqual(await read(),{text:false,choice:false,log:false});
 const ED=require('../core/engine-draw.cjs'),{HookNative}=require('../core/hook-native.cjs');
 const profile=()=>Profiles.profileFor({engine:game.engine,exe:game.executable,exeSha256:key,user:options.layer(root,key)});
 const lines=[];
 const d=new ED.EngineDraw({profile:profile(),hiding:true,transport:{write:c=>lines.push(ED.krkrControlText(c)),stop(){}}});
 assert.equal(d.active,false);
 await options.save(root,game,{log:true});
 assert.deepEqual(await read(),{text:false,choice:false,log:true});
 d.setProfile(profile());
 assert.match(lines.at(-1),/ nscripterRoles=4 nscripterHide=1\r\n#table nscripter .*logSprite=301/);
 const cfg=HookNative.prototype.bridgeProfile.call({profile:profile()});
 assert.equal(cfg.keepGameDialogue,true);
 assert.ok(cfg.keepStream.some(re=>new RegExp(re).test('NScripter')));
 assert.equal(cfg.skipHidden?.some(re=>new RegExp(re).test('NScripter'))===true,false);
 for(const name of ['MultiByteToWideChar','WideCharToMultiByte','DrawTextExW'])assert.ok(cfg.autoSelectSkip.some(r=>new RegExp(r).test(name)));
 d.setHiding(false);
 assert.doesNotMatch(lines.at(-1),/nscripterHide=1/);
 assert.match(lines.at(-1),/ nscripterRoles=4\r\n/);
 await options.save(root,game,{text:true,choice:true});
 d.setProfile(profile());
 assert.match(lines.at(-1),/ nscripterRoles=7\r\n/);
 await options.save(root,game,{log:false});
 assert.deepEqual(await read(),{text:true,choice:true,log:false});
 d.setProfile(profile());assert.match(lines.at(-1),/ nscripterRoles=3\r\n/);
 d.stop();
});

test('YU-RIS plate and SET choices need their own switches, version layout and permission to hide',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'yuris',executable:path.join(root,'game.exe')};
 fs.writeFileSync(game.executable,'another build');
 const read=async()=>Object.fromEntries((await options.read(root,game)).options.map(o=>[o.id,o.on]));
 assert.deepEqual(await read(),{text:true});/* 2026-12-23 a build no seed knows: the engine file's advice reads the message at its instruction */
 t.mock.method(auto,'exeKey',async()=>yurisVersion);
 assert.deepEqual(await read(),{text:false,name:false,choice:false,log:false});
 const ED=require('../core/engine-draw.cjs'),names=require('../core/name-plate.cjs'),{HookNative}=require('../core/hook-native.cjs');
 const profile=()=>Profiles.profileFor({engine:'yuris',exeSha256:yurisVersion,user:options.layer(root,yurisVersion)});
 const lines=[],ed=new ED.EngineDraw({profile:profile(),hiding:true,transport:{write:c=>lines.push(ED.krkrControlText(c)),stop(){}}});
 for(const role of ['name','choice']){
  await options.save(root,game,{name:role==='name',choice:role==='choice'});
  assert.deepEqual(await read(),{text:false,name:role==='name',choice:role==='choice',log:false});
  const p=profile();
  assert.equal(HookNative.prototype.bridgeProfile.call({profile:p}).keepGameDialogue,true);
  ed.setProfile(names.profile(p,false));
  assert.ok(!ed.cfg.yurisName,'global name switch off');
  ed.setProfile(names.profile(p,true));
  assert.match(lines.at(-1),role==='name'?/ yurisName=1/:/ yurisChoice=1/);
  assert.doesNotMatch(lines.at(-1),role==='name'?/yurisChoice=|yurisMessage=|yurisBacklog=/:/yurisName=|yurisMessage=|yurisBacklog=/);
  ed.setHiding(false);
  assert.match(lines.at(-1),/ yurisKeep=1/);
  ed.setHiding(true);
  assert.doesNotMatch(lines.at(-1),/ yurisKeep=/);
 }
 const d={...profile().draw,yurisName:true,namePlates:true};
 for(const [key,slot] of [['nameFile','yurisName'],['nameAt','yurisName'],['choiceLayer','yurisChoice'],['choiceTarget','yurisChoice'],['canvas','yurisChoice']]){
  const partial={...d.engineTable};delete partial[key];
  assert.ok(!ED.settings({draw:{...d,engineTable:partial}})[slot],key);
 }
 await options.save(root,game,{choice:false,text:true});
 ed.setProfile(names.profile(profile(),true));
 assert.doesNotMatch(lines.at(-1),/yurisName=|yurisChoice=/);
 ed.setHiding(false);
 assert.match(lines.at(-1),/ yurisKeep=1/,'explicitly keeping the source takes precedence over an embed reply');
 ed.stop();
});

test('RealLive backlog and name have independent grants on both measured builds',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'reallive',executable:path.join(root,'RealLive.exe')};
 fs.writeFileSync(game.executable,'unknown build');
 const flags=async()=>Object.fromEntries((await options.read(root,game)).options.map(o=>[o.id,o.on]));
 assert.deepEqual(await flags(),{text:true,name:true},'nobody measured it: the engine file hides both at the engine\'s own places, and each can be turned off');
 let key;
 t.mock.method(auto,'exeKey',async()=>key);
 const ED=require('../core/engine-draw.cjs'),{HookNative}=require('../core/hook-native.cjs');
 const profile=()=>Profiles.profileFor({engine:game.engine,exeSha256:key,user:options.layer(root,key)});
 const bridge=()=>HookNative.prototype.bridgeProfile.call({profile:profile()});
 for(const [hash,site] of [
   [realliveVersion,0x9a595],
   ['cb606dfbc7fd556a86b6113db81f404c4be996a3da50455a21ea3a51d30f2a17',0x116575]
 ]){
  key=hash;
  assert.deepEqual(await flags(),{text:false,name:false,log:false});
  assert.equal(bridge().realliveDialogue,undefined);
  await options.save(root,game,{log:true});
  assert.deepEqual(await flags(),{text:false,name:false,log:true});
  assert.equal(bridge().keepGameDialogue,true);
  assert.equal(bridge().realliveDialogue,site);
  const lines=[],ed=new ED.EngineDraw({profile:profile(),hiding:true,transport:{write:c=>lines.push(ED.krkrControlText(c)),stop(){}}});
  assert.match(lines.at(-1),/ realliveLogHide=1\r?\n#table reallive /);
  assert.doesNotMatch(lines.at(-1),/srcHide=/);
  ed.setHiding(false);
  assert.doesNotMatch(lines.at(-1),/realliveLogHide=1/);
  const d=profile().draw;
  for(const k of ['ink','textBox','nameBox','canvas','sites']){
   const engineTable={...d.engineTable,[k]:[0,0,0]};
   assert.ok(!ED.settings({engine:'reallive',draw:{...d,engineTable}}).realliveBacklog,k);
  }
  await options.save(root,game,{name:true,log:false});
  assert.deepEqual(await flags(),{text:false,name:true,log:false});
  assert.equal(bridge().keepGameDialogue,true);
  assert.equal(HookNative.prototype.sourceHideWanted.call({hidingWanted:true},profile()),2);
  assert.equal(HookNative.prototype.sourceHideWanted.call({hidingWanted:true,preflight:true},profile()),0);
  await options.save(root,game,{text:true});
  assert.equal(profile().draw.sourceHide,3);
  assert.ok(!bridge().keepGameDialogue);
 }
});

test('YU-RIS offers rows only for a known layout and grants backlog independently of dialogue',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const game={engine:'yuris',executable:path.join(root,'game.exe')};
 fs.writeFileSync(game.executable,'unknown build');
 const flags=async()=>Object.fromEntries((await options.read(root,game)).options.map(o=>[o.id,o.on]));
 assert.deepEqual(await flags(),{text:true});/* a build no seed knows: the engine file's advice (uncalibrated) */
 const key=yurisVersion;
 t.mock.method(auto,'exeKey',async()=>key);
 assert.deepEqual(await flags(),{text:false,name:false,choice:false,log:false});
 const ED=require('../core/engine-draw.cjs'),profile=()=>Profiles.profileFor({engine:game.engine,exeSha256:key,user:options.layer(root,key)});
 await options.save(root,game,{log:true});
 assert.deepEqual(await flags(),{text:false,name:false,choice:false,log:true});
 const {HookNative}=require('../core/hook-native.cjs');
 const bridge=()=>HookNative.prototype.bridgeProfile.call({profile:profile()});
 assert.equal(bridge().keepGameDialogue,true,'the generic glyph path must leave the line in place');
 const skipped=name=>bridge().autoSelectSkip.some(r=>new RegExp(r).test(name));
 assert.ok(skipped('YU-RIS')&&skipped('YU-RIS2')&&!skipped('EmbedYURIS6'),'save and backlog glyphs cannot take the current sentence');
 const lines=[],engine=new ED.EngineDraw({profile:profile(),hiding:true,transport:{write:c=>lines.push(ED.krkrControlText(c)),stop(){}}});
 assert.match(lines.at(-1),/ yurisBacklog=1 yurisLogHide=1\r?\n#table yuris .*logCg=1 logLayer=LOGTX /);
 assert.doesNotMatch(lines.at(-1),/yurisMessage=1/);
 engine.setHiding(false);
 assert.doesNotMatch(lines.at(-1),/yurisLogHide=1/);
 await options.save(root,game,{text:true,log:false});
 assert.equal(bridge().keepGameDialogue,undefined,'dialogue is independent');
 assert.ok(skipped('YU-RIS')&&skipped('YU-RIS2'),'a save preview cannot precede dialogue either');
 engine.setProfile(profile());engine.setHiding(true);
 assert.match(lines.at(-1),/ yurisMessage=1/);
 assert.doesNotMatch(lines.at(-1),/yurisBacklog=1|yurisLogHide=1/);
 engine.stop();
 const table=profile().draw.engineTable;
 for(const key of ['logOpen','logClose','logDraw','logLayer','logCg','canvas','logReady']){
  const partial={...table};delete partial[key];
  assert.equal(ED.settings({draw:{engineTable:partial,yurisBacklog:true}}).yurisBacklog,undefined,key);
 }
});

test('NScripter grants the selected role only and keeps old combined profiles until the first edit',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const executable=path.join(root,'nscr.exe'),game={engine:'nscripter',executable};
 fs.writeFileSync(executable,'nscripter');
 const key=await auto.exeKey(root,executable);
 const switches=async()=>Object.fromEntries((await options.read(root,game)).options.map(o=>[o.id,o.on]));
 const control=hide=>{
  const profile=Profiles.profileFor({engine:game.engine,exe:executable,user:options.layer(root,key)});
  const ED=require('../core/engine-draw.cjs'),lines=[];
  const d=new ED.EngineDraw({profile,hiding:hide,transport:{write:c=>lines.push(ED.krkrControlText(c)),stop(){}}});
  d.stop();return lines[0]||'';
 };
 assert.deepEqual(await switches(),{text:true,choice:true});
 assert.match(control(true),/ nscripterRoles=3 nscripterHide=1/);
 fs.mkdirSync(options.dir(root),{recursive:true});
 fs.writeFileSync(path.join(options.dir(root),key+'.json'),JSON.stringify({schema:1,engine:game.engine,settings:{draw:{nscripterText:true}}}));
 assert.deepEqual(await switches(),{text:true,choice:true});
 assert.match(control(true),/ nscripterText=1 nscripterHide=1/);
 await options.save(root,game,{text:false});
 assert.deepEqual(await switches(),{text:false,choice:true});
 assert.equal(control(true),'#cfg roles=0 embed=0 zh=1 nscripterRoles=2 nscripterHide=1 nscripterPlaced=1\r\n#clearline\r\n');
 assert.doesNotMatch(control(false),/nscripterHide|nscripterText/);
 await options.save(root,game,{text:true,choice:false});
 assert.deepEqual(await switches(),{text:true,choice:false});
 assert.equal(control(true),'#cfg roles=0 embed=0 zh=1 nscripterRoles=1 nscripterHide=1 nscripterPlaced=1\r\n#clearline\r\n');
 await options.save(root,game,{choice:true});assert.match(control(true),/ nscripterRoles=3 /);
 await options.save(root,game,{text:false,choice:false});assert.doesNotMatch(control(true),/nscripter/);
});

test('web and RenPy engines keep old combined grants and independently store speaker, choices and backlog',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const engine of ['tyrano','rpgmaker','renpy']){
  const executable=path.join(root,engine+'.exe');fs.writeFileSync(executable,engine);
  const game={engine,executable},key=await auto.exeKey(root,executable);
  const flags=async()=>Object.fromEntries((await options.read(root,game)).options.map(o=>[o.id,o.on]));
  /* 2026-12-22 a web game nobody calibrated starts with its speaker and choices drawn in place (the engine's `uncalibrated` advice) */
  /* the history screen of such a game stays the game's own, Ren'Py's too */
  assert.deepEqual(await flags(),{name:true,choice:true,log:false});
  fs.mkdirSync(options.dir(root),{recursive:true});
  const draw=engine==='renpy'?{embedAll:true}:{roles:true,webUiHide:true};
  fs.writeFileSync(path.join(options.dir(root),key+'.json'),JSON.stringify({schema:1,engine,settings:{draw}}));
  assert.deepEqual(await flags(),{name:true,choice:true,log:engine==='renpy'});
  await options.save(root,game,{choice:false,log:true});
  assert.deepEqual(await flags(),{name:true,choice:false,log:true});
  await options.save(root,game,{name:false,choice:true,log:false});
  assert.deepEqual(await flags(),{name:false,choice:true,log:false});
 }
});

test('a switch is stored for this exe only and the running profile takes it',async t=>{
 const {root,games}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 assert.deepEqual(await options.read(root,games.kirikiri),{engine:'kirikiri',options:[{id:'name',on:false,name:true},{id:'choice',on:false,name:false},{id:'log',on:false,name:false}]});
 assert.deepEqual(await options.read(root,games.bgi),{engine:'bgi',options:[]});
 await assert.rejects(options.save(root,games.bgi,{name:true}),/ENGINE_OPTIONS_UNSUPPORTED/);

 const saved=await options.save(root,games.kirikiri,{name:true});
 assert.deepEqual(saved.options.map(o=>[o.id,o.on]),[['name',true],['choice',false],['log',false]]);
 const key=await auto.exeKey(root,games.kirikiri.executable);
 assert.deepEqual(options.load(root,key),{schema:1,engine:'kirikiri',settings:{draw:{hideNames:true}}});
 const p=Profiles.profileFor({engine:'KiriKiri',exe:games.kirikiri.executable,exeSha256:key,user:options.layer(root,key)});
 assert.equal(p.draw.hideNames,true);
 assert.ok(p.layers.split('+').includes('user'));
 assert.ok(p.application.personal.includes('draw.hideNames'));
 /* the other engine games and the engine layer are untouched */
 assert.equal(Profiles.profileFor({engine:'KiriKiri',exe:games.kirikiri.executable}).draw.hideNames,false);
 assert.equal(options.layer(root,await auto.exeKey(root,games.siglus.executable)),null);

 /* a game session of this exe runs with it: the reader's profile is profileFor(live.inputOf(session)) (services/reader.cjs; relay and samples stubbed) */
 {const Module=require('node:module'),full=require.resolve('../services/self-check-live.cjs'),m=new Module(full,module);m.filename=full;m.paths=Module._nodeModulePaths(path.dirname(full));const real=m.require.bind(m);
  const overrides={'./auto-profile-feed.cjs':{forExe:()=>null,cached:()=>null,layer:()=>null,rejected:()=>false},'./runtime-sample.cjs':{enabled:()=>false,RuntimeSample:class{}},'./hook-verdict.cjs':{appVersion:()=>'test'}};
  m.require=id=>Object.hasOwn(overrides,id)?overrides[id]:real(id);m._compile(fs.readFileSync(full,'utf8'),full);const live=m.exports;
  const reader={root,gal:{hooks:{trace:()=>{}},textEffects:()=>null},logVisibility:()=>null},exe=games.kirikiri.executable;
  const s=live.start(reader,exe,Profiles.profileFor({engine:'KiriKiri',exe}),{exe,engine:'KiriKiri'},{key,skipFeed:true});
  try{assert.deepEqual(live.inputOf(s).user,{draw:{hideNames:true}});assert.equal(Profiles.profileFor(live.inputOf(s)).draw.hideNames,true);}finally{live.stop();}}

 /* SiglusEngine: one switch per bit of draw.sourceHide */
 await options.save(root,games.siglus,{text:true,name:false,choice:true});/* a game nobody calibrated starts with all three on */
 const sk=await auto.exeKey(root,games.siglus.executable);
 assert.equal(options.load(root,sk).settings.draw.sourceHide,5);
 await options.save(root,games.siglus,{text:false});
 assert.equal(options.load(root,sk).settings.draw.sourceHide,4);
});

async function detailPage(t,check){
 const {root,games}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const web=path.resolve(__dirname,'../web'),origin='http://megulit-engine-options.test';
 const css=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>`<link rel="stylesheet" href="${m[1]}">`).join('');
 const browser=await launch({viewport:{width:1280,height:900}}),{page}=browser;
 const shots=process.env.MEGULIT_ENGINE_OPTIONS_SCREENSHOTS;
 const shot=async name=>{if(shots)fs.writeFileSync(path.join(shots,name),Buffer.from((await page.c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));};
 try{
  await page.exposeFunction('engineOptions',(action,request)=>{const game=games[request.id];
   return action==='game_engine_options'?options.read(root,game):options.save(root,game,request.values);});
  page.route(url=>{
   if(!url.startsWith(origin+'/'))return 'abort';
   const file=new URL(url).pathname.slice(1);
   if(!file)return {body:css+'<main class="main" data-kids="dtv-bg"></main><script>window.__ready=!!document.querySelector("main")</script>',headers:{'content-type':'text/html; charset=utf-8'}};
   const ext=path.extname(file),type=ext==='.js'?'text/javascript':ext==='.css'?'text/css':'';
   if(!type)return 'abort';
   try{return {body:fs.readFileSync(path.join(web,file)),headers:{'content-type':type+'; charset=utf-8'}};}
   catch{return {status:404};}
  });
  // The fixture can be ready while Page.navigate still owes a reply. Keep the same 30 s budget.
  await openAppPage(page,'fixture',origin+'/',30000);
  await page.evaluate(async()=>{
   const {renderGamePage}=await import('/game-detail.js');
   const empty=()=>{};
   const other={first_player:{state:'off'},cn_version_guide:null,game_reviews_summary:{platforms:[]}};
   window.mount=async(id,engine,locale)=>{
    window.dispose?.();
    const api=async(action,request)=>{
     if(action==='game_detail')return {game:{id,title:engine+' game',engine,available:true,readingSeconds:0,learnedWords:0,characters:0},info:{},counts:{sessions:0},sessions:[],reception:{reviews:[]},synopsis:{text:'',source:''}};
     if(action==='cn_version_guide'&&id==='bgi')return window.wadResult;
     if(action==='game_enrich')return new Promise(()=>{});
     if(action.startsWith('game_engine_options'))return window.engineOptions(action,request);
     return other[action]??null;
    };
    window.dispose=await renderGamePage({main:document.querySelector('main'),locale,id,api,esc:String,icon:()=>'',cover:()=>'',number:String,datetime:String,relativeTime:()=>'',isCurrent:()=>!window.stale,
     onBack:empty,onRemove:empty,onEdit:empty,onLaunch:empty,toast:empty});
   };
   window.state=()=>[...document.querySelectorAll('[data-engine-option]')].map(input=>[input.dataset.engineOption,input.checked]);
  });
  const ready=()=>page.waitForFunction(()=>document.querySelector('.detail-aside .detail-technical'));
  const scroll=()=>page.evaluate(()=>(document.querySelector('.detail-engine-options')||document.querySelector('.detail-aside')).scrollIntoView({block:'center'}));

  await check({page,games,root,ready,scroll,shot});
 }finally{await browser.close();}
}

/* 2026-12-22 a KiriKiri game no seed knows runs with the engine file's advice (layer engine-uncalibrated), the backlog signal among it.
   That signal is the key the old 回想 switch used; advice alone is not a switch the player turned on. */
test('KiriKiri, a game nobody calibrated: the advised backlog signal does not show as the 回想 switch; once set, the row is the player\'s',async t=>{
 const {root,games}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const ED=require('../core/engine-draw.cjs'),game=games.kirikiri,key=await auto.exeKey(root,game.executable);
 const running=()=>Profiles.profileFor({engine:game.engine,exe:game.executable,exeSha256:key,user:options.layer(root,key)});
 const wire=()=>ED.krkrControlText(ED.settings(running()));
 assert.ok(running().layers.split('+').includes('engine-uncalibrated'));assert.match(wire(),/#backlog/);assert.doesNotMatch(wire(),/#krkrhistory/);
 const rows=r=>r.options.map(o=>[o.id,o.on]);
 assert.deepEqual(rows(await options.read(root,game)),[['name',false],['choice',false],['log',false]]);
 assert.equal(options.load(root,key),null,'looking at the page stores nothing');
 /* another row leaves the advice as it is */
 assert.deepEqual(rows(await options.save(root,game,{name:true})),[['name',true],['choice',false],['log',false]]);assert.match(wire(),/#backlog/);
 /* the row, as from an old switch: on = the rows and the signal, off = neither */
 assert.deepEqual(rows(await options.save(root,game,{log:true})),[['name',true],['choice',false],['log',true]]);
 assert.match(wire(),/#backlog/);assert.match(wire(),/#krkrhistory/);
 assert.deepEqual(rows(await options.save(root,game,{log:false})),[['name',true],['choice',false],['log',false]]);
 assert.doesNotMatch(wire(),/#backlog|#krkrhistory/);
 /* the player's own old switch is still shown as on */
 fs.writeFileSync(path.join(options.dir(root),key+'.json'),JSON.stringify({schema:1,engine:'kirikiri',settings:{draw:{backlogSignal:true}}}));
 assert.deepEqual(rows(await options.read(root,game)),[['name',false],['choice',false],['log',true]]);
});

test('KiriKiri settings show an old backlog signal and allow turning it off without granting row hiding',t=>
 detailPage(t,async({page,games,root,ready,scroll,shot})=>{
  const ED=require('../core/engine-draw.cjs'),game=games.kirikiri,key=await auto.exeKey(root,game.executable);
  const dir=options.dir(root),file=path.join(dir,key+'.json');
  fs.mkdirSync(dir,{recursive:true});
  const original=JSON.stringify({schema:1,engine:'kirikiri',settings:{draw:{backlogSignal:true,hideNames:true}}});
  fs.writeFileSync(file,original);
  const wire=()=>ED.krkrControlText(ED.settings(Profiles.profileFor({engine:game.engine,exe:game.executable,exeSha256:key,user:options.layer(root,key)})));
  const reopen=async on=>{
   await page.evaluate(()=>window.mount('kirikiri','KiriKiri','zh'));await ready();
   await page.waitForFunction(()=>!!document.querySelector('[data-engine-option="log"]'));
   assert.deepEqual(await page.evaluate(()=>window.state()),[['name',true],['choice',false],['log',on]]);
  };
  const flip=async on=>{
   await page.evaluate(()=>document.querySelector('[data-engine-option="log"]').click());
   await page.waitForFunction(want=>{
    const input=document.querySelector('[data-engine-option="log"]');
    return input&&!input.disabled&&input.checked===want;
   },on);
   await reopen(on);
  };
  await reopen(true);
  await scroll();await shot('krkr-legacy-enabled.png');
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.match(wire(),/#backlog/);
  assert.doesNotMatch(wire(),/#krkrhistory/);
  await flip(false);
  await scroll();await shot('krkr-legacy-disabled.png');
  assert.doesNotMatch(wire(),/#backlog|#krkrhistory/);
  await flip(true);
  assert.match(wire(),/#backlog/);
  assert.match(wire(),/#krkrhistory/);
  assert.equal(options.layer(root,key).draw.backlogSignal,false);
 }));

test('the detail page shows the engine switches and keeps them after reopening; other engines show none',t=>
 detailPage(t,async({page,games,root,ready,scroll,shot})=>{
  await page.evaluate(()=>window.mount('kirikiri','KiriKiri','zh'));await ready();
  await page.waitForFunction(()=>document.querySelector('[data-engine-option]'),undefined,{timeout:5000}).catch(()=>{});
  await scroll();await shot('engine-options-before.png');
  assert.deepEqual(await page.evaluate(()=>window.state()),[['name',false],['choice',false],['log',false]]);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.detail-engine-options .settings-label')].map(n=>n.textContent)),['名字牌','选项','回想']);
  assert.equal(await page.evaluate(()=>!!document.querySelector('[data-engine-option-names]')),true);

  await page.evaluate(()=>document.querySelector('[data-engine-option="name"]').click());
  await page.waitForFunction(()=>window.state()[0][1]===true&&!document.querySelector('[data-engine-option="name"]').disabled);
  await scroll();await shot('engine-options-after.png');
  assert.equal(options.load(root,await auto.exeKey(root,games.kirikiri.executable)).settings.draw.hideNames,true);

  /* reopened (another tab and back, then the page again): the switch is still on */
  await page.evaluate(()=>window.mount('kirikiri','KiriKiri','en'));await ready();
  await page.waitForFunction(()=>document.querySelector('[data-engine-option]'));
  assert.deepEqual(await page.evaluate(()=>window.state()),[['name',true],['choice',false],['log',false]]);
  assert.equal(await page.evaluate(()=>document.querySelector('.detail-engine-options summary').textContent),'Game settings · Drawn in place');

  const keyOf=auto.exeKey;
  const versions=new Map([[games.reallive.executable,realliveVersion],[games.yuris.executable,yurisVersion]]);
  t.mock.method(auto,'exeKey',(base,file)=>versions.has(file)?Promise.resolve(versions.get(file)):keyOf(base,file));
  await page.evaluate(()=>window.mount('cmvs','CMVS','zh'));await ready();
  await page.waitForFunction(()=>!!document.querySelector('[data-engine-option="name"]'));
  await scroll();await shot('cmvs-options-before.png');
  assert.deepEqual(await page.evaluate(()=>window.state()),[['name',false]]);
  versions.set(games.cmvs.executable,cmvsVersion);
  versions.set(games.cmvs64.executable,cmvs64Version);
  games.cmvs.title=games.cmvs64.title='ハピメア';
  versions.set(games.majiro.executable,majiroVersion);
  const roles={
   unity:['name','choice','log'],artemis:['name','choice','log'],nscripter:['text','choice'],
   yuris:['text','name','choice','log'],reallive:['text','name','log'],yuzu:['text','name','choice'],
   cmvs:['name','choice','log'],cmvs64:['name','choice','log'],majiro:['text','name','choice','log']
  };
  for(const [game,expected] of Object.entries(roles))for(const [locale,hint,select] of [['zh','随页面滚动','标准文字选项'],['ja','スクロール','標準の選択肢'],['en','scrolls','standard text choices']]){
   const engine=game==='cmvs64'?'cmvs':game;
   await page.evaluate(([id,name,lang])=>window.mount(id,name,lang),[game,engine,locale]);await ready();
   await page.waitForFunction(id=>document.querySelector('[data-engine-options]')?.dataset.engineOptions===id,engine);
   await scroll();
   const rows=await page.evaluate(()=>[...document.querySelectorAll('[data-engine-option-row]')].map(row=>{
    const input=row.querySelector('input'),button=input.getBoundingClientRect(),box=row.getBoundingClientRect();
    const copy=row.firstElementChild.getBoundingClientRect(),css=getComputedStyle(input);
    return {role:input.dataset.engineOption,hint:row.querySelector('.settings-help').textContent,
     visible:button.width>0&&button.height>0&&css.visibility==='visible'&&css.pointerEvents!=='none',
     fits:copy.right<=button.left+1&&button.right<=box.right+1&&button.top>=box.top&&button.bottom<=box.bottom+1};
   }));
   const standard=engine==='nscripter';
   assert.deepEqual(rows.map(r=>r.role),expected,game+' '+locale);
   assert.ok(rows.every(r=>r.visible&&r.fits),JSON.stringify(rows));
   if(engine==='cmvs'||engine==='majiro'){
    assert.deepEqual(await page.evaluate(()=>window.state()),expected.map(role=>[role,engine==='cmvs'&&role!=='log']));
    if(locale==='zh')await shot(game+'-options-after.png');
   }
   if(engine==='yuzu'){
    assert.deepEqual(await page.evaluate(()=>window.state()),[['text',false],['name',false],['choice',false]]);
    assert.ok(rows[1].hint.includes(({zh:'说话人',ja:'話者',en:'speaker'})[locale]));
    if(locale==='zh')await shot('yuzu-options-after.png');
    continue;
   }
   const copy=rows.at(-1).hint;
   assert.ok(copy.includes(standard?select:engine==='reallive'?({zh:'恢复当前页',ja:'現在のページ',en:'current page'})[locale]:hint),engine+' '+locale+' '+copy);
   if((standard||engine==='yuris'||engine==='reallive')&&locale==='zh')await shot(engine+'-options-after.png');
  }
  // Same settings page, build with a scripted logsp layout. Toggle just
  // that permission and verify the controls survive a locale switch.
  versions.set(games.nscripter.executable,nscripterVersion);
  for(const [lang,description] of [['zh','随页面滚动'],['ja','スクロール'],['en','scrolls']]){
   await page.evaluate(l=>window.mount('nscripter','nscripter',l),lang);await ready();
   await page.waitForFunction(()=>!!document.querySelector('[data-engine-option="log"]'));
   await scroll();
   assert.deepEqual(await page.evaluate(()=>window.state()),[['text',false],['choice',false],['log',lang!=='zh']]);
   const log=await page.evaluate(()=>{
    const input=document.querySelector('[data-engine-option="log"]'),row=input.closest('[data-engine-option-row]');
    const box=input.getBoundingClientRect(),style=getComputedStyle(input);
    return {hint:row.querySelector('.settings-help').textContent,
     fits:box.width>0&&box.height>0&&box.left>=row.firstElementChild.getBoundingClientRect().right-1&&box.right<=row.getBoundingClientRect().right+1,
     clickable:style.visibility==='visible'&&style.pointerEvents!=='none'&&!input.disabled};
   });
   assert.ok(log.fits&&log.clickable&&log.hint.includes(description),JSON.stringify(log));
   if(lang==='zh'){
    await page.evaluate(()=>document.querySelector('[data-engine-option="log"]').click());
    await page.waitForFunction(()=>window.state()[2][1]&&!document.querySelector('[data-engine-option="log"]').disabled);
    await scroll();await shot('nscripter-log-after.png');
   }
  }
  await page.evaluate(()=>window.mount('advhd','AdvHD / WillPlus','zh'));await ready();
  await page.waitForFunction(()=>document.querySelector('[data-engine-option="text"]'));
  await scroll();
  await page.waitForFunction(()=>{const r=document.querySelector('[data-engine-option="text"]').getBoundingClientRect();return r.top>0&&r.bottom<innerHeight;});
  await shot('message-window-on-off.png');
  const hint=await page.evaluate(()=>document.querySelector('.detail-engine-options').innerText);
  assert.match(hint,/只对这部游戏生效/);assert.match(hint,/默认消息窗口/);
  assert.deepEqual(await page.evaluate(()=>window.state()),[['text',false]]);

  fs.unlinkSync(path.join(path.dirname(games.advhd.executable),'Script.arc'));
  await page.evaluate(()=>window.mount('advhd','AdvHD / WillPlus','zh'));await ready();
  await page.waitForFunction(()=>document.querySelector('.detail-engine-options'));
  assert.deepEqual(await page.evaluate(()=>window.state()),[]);
  assert.match(await page.evaluate(()=>document.querySelector('.detail-engine-options').innerText),/未识别到默认消息窗口/);

  /* an engine without switches: no block */
  await page.evaluate(()=>window.mount('bgi','BGI','ja'));await ready();
  await new Promise(resolve=>setTimeout(resolve,300));
  assert.equal(await page.evaluate(()=>document.querySelector('.detail-engine-options')),null);
 }));

test('the detail page explains missing WAD text for each edition and language',t=>
 detailPage(t,async({page,shot})=>{
  for(const [locale,word] of [['zh','配音'],['en','audio'],['ja','音声'],['xx','配音']]){
   await page.evaluate(async lang=>{
    window.wadResult={chinese:true,japaneseData:{status:'missing',languages:['en','zh'],remedies:['japanese-edition','japanese-text-patch']}};
    if(lang==='xx'){
     window.dispose?.();const host=document.querySelector('main');host.replaceChildren();document.querySelector('.cn-guide')?.remove();
     const {mountCnGuide}=await import('/cn-version-guide.js');
     return mountCnGuide({host,id:'bgi',locale:lang,esc:String,api:async()=>window.wadResult,isCurrent:()=>!window.stale});
    }
    return window.mount('bgi','Spike Chunsoft',lang);
   },locale);
   await page.waitForFunction(()=>document.querySelector('.cn-guide:not([hidden]) [data-cn-recheck]'));
   const text=await page.evaluate(()=>document.querySelector('.cn-guide').innerText);
   assert.ok(text.includes(word),text);
   assert.equal(await page.evaluate(()=>!!document.querySelector('.cn-guide-steps')),false);
   if(locale==='zh')await shot('wad-missing-text.png');
   await page.evaluate(()=>{window.wadResult={chinese:false,japaneseData:{status:'missing',languages:['en'],remedies:['steam-language']}};
    document.querySelector('[data-cn-recheck]').click();});
   await page.waitForFunction(()=>document.querySelector('.cn-guide').innerText.includes('Steam'));
   const steam=await page.evaluate(()=>document.querySelector('.cn-guide').innerText);
   assert.match(steam,/\*_jp\.wad/);assert.ok(steam.includes(({en:'Properties',ja:'プロパティ'})[locale]||'游戏属性'));assert.doesNotMatch(steam,/声音的选择|audio|音声/);
   await page.evaluate(()=>{window.wadResult.japaneseData.remedies=[];document.querySelector('[data-cn-recheck]').click();});
   await page.waitForFunction(()=>!document.querySelector('.cn-guide').innerText.includes('Steam'));
   assert.doesNotMatch(await page.evaluate(()=>document.querySelector('.cn-guide').innerText),/声音的选择|audio|音声/);
   await page.evaluate(lang=>{if(lang==='xx'){window.stale=true;}else window.wadResult={chinese:false,japaneseData:{status:'available'}};document.querySelector('[data-cn-recheck]').click();},locale);
   await page.waitForFunction(()=>document.querySelector('.cn-guide').hidden);
  }
 }));

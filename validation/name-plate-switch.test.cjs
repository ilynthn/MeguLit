// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner): 设置 → 游戏中 → 读取与显示「名字牌也换成 MeguLit 的字」(hookHideNames, off by default) is the one way any
   engine hides the game's own name plate. Off: whatever an engine layer or Seed says, the control file and the web draw config
   carry no name hide, and a game without name keys gets byte for byte the control file it got before the switch. On: the keys
   act as written and the control file has a line '#names' of its own (never a #cfg field: script.inc and the native
   readers refuse the whole file on an unknown #cfg field). core/name-plate.cjs, HookNative.engineDrawProfile(). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
/* enabled: MeguLit is hiding the game's text (draw.sourceHide only reaches the engine then, #2025 HookNative.sourceHideWanted) */
const kernel=(profile,hookHideNames)=>Object.assign(Object.create(HookNative.prototype),{profile,preferences:{hookHideNames},enabled:true});
const control=p=>ED.krkrControlText(ED.settings(p),[]);

test('Unity uGUI only hides the companion name component on explicit replacement',()=>{
 const p={engine:'unity',draw:{unityUiHide:true}};
 for(const on of [false,true]){
  const h=kernel(p,on),cfg=control(h.engineDrawProfile());
  assert.ok(cfg.includes(' unityUiHide=1'));
  assert.equal(cfg.includes(' unityNameHide=1'),on);
  assert.equal(h.speakerPlate('葵'),on);
 }
});

test("Ren'Py legacy embedAll keeps choice and backlog behavior without hiding the name by default",()=>{
 const p={engine:'renpy',draw:{embedAll:true}};
 const off=kernel(p,false),cfg=control(off.engineDrawProfile());
 assert.doesNotMatch(cfg,/embedAll=1|renpyNameHide=1/);
 assert.match(cfg,/renpyChoiceHide=1/);
 assert.match(cfg,/renpyBacklog=1/);
 assert.equal(off.speakerPlate('葵'),false);
 const on=kernel(p,true);
 assert.match(control(on.engineDrawProfile()),/embedAll=1/);
 assert.equal(on.speakerPlate('葵'),false,'placed at the original name box');
});

test('only an active combined message path retains the old name plate',()=>{
 for(const [engine,key,stream] of [['majiro','majiroMessage','Majiro'],['yuris','yurisMessage','EmbedYURISMessage']]){
  const h=kernel({engine,draw:{[key]:true}},false);
  h.dialogueHook=stream;
  assert.equal(h.speakerPlate('葵'),true,engine);
  h.enabled=false;assert.equal(h.speakerPlate('葵'),false);
  h.enabled=true;
  if(engine==='yuris'){
   h.profile.draw.yurisBody=true;
   assert.equal(h.speakerPlate('葵'),false,'where the positions are taken the game draws the name itself (YurisMessageHide.h NameRuns)');
   delete h.profile.draw.yurisBody;
   h.dialogueHook='YU-RIS6';
   assert.equal(h.speakerPlate('葵'),false,'a register stream does not blank the combined message');
   h.dialogueHook=stream;
   h.profile.draw.engineTable={engine:'yuris',nameMode:'separate',canvas:[800,600],nameCg:1,nameFile:29,
    nameLayer:'_NAMETMP',nameSize:24,nameAt:[168,403]};
   assert.equal(h.speakerPlate('葵'),false,'the game has a separate picture plate');
   assert.equal(h.engineDrawProfile().draw.engineTable.nameCg,undefined);
  }
  h.profile={engine,draw:{[key]:false}};
  assert.equal(h.speakerPlate('葵'),false,engine);
 }
});

test('Majiro keeps its own plate outside the old message hook and with a measured NameDisplay row',()=>{
 const h=kernel({engine:'majiro',draw:{majiroMessage:true}},false);
 h.dialogueHook='Majiro2';
 assert.equal(h.speakerPlate('葵'),false,'the newer hook does not blank message pieces');
 h.dialogueHook='Majiro';
 h.profile.draw.engineTable={engine:'majiro',canvas:[1024,768],nameRect:[3,612,188,35,24],logRect:[147,34,832,720,24,35]};
 assert.match(control(h.engineDrawProfile()),/majiroRows=1\b/);
 assert.doesNotMatch(control(h.engineDrawProfile()),/#names/);
 assert.equal(h.speakerPlate('葵'),false,'NameDisplay was handled independently of text comparison');
});
/* every name hide an engine layer or Seed can ask for (KiriKiri #2030/#2055, Unity #2023, Artemis #2018, Siglus/RealLive
   #2025/#2075, YU-RIS #2081), next to keys that are not about names */
function named(){const p=Profiles.profileFor({engine:'kirikiri',exe:'Neutral.exe'});
 return {...p,draw:{...p.draw,roles:true,embed:true,hideNames:true,unityNameHide:true,sourceHide:7,layerRoles:['msg_name=name','sel*=choice','auto'],engineTable:{engine:'yuris',nameCg:'12',glyph:'4a0'}}};}

test('开关关（默认）：各引擎的名字隐藏键一律不下发，其他键原样',()=>{
 const p=named(),d=kernel(p,false).engineDrawProfile().draw;
 assert.equal(d.hideNames,false);assert.equal(d.unityNameHide,false);
 /* Siglus: the line bit (1) stays, the name bit (2) is off; the choice bit (4) needs MeguLit to draw the options in place (a Siglus game whose canvas
    was read, the reader drawing in the game), which this bare kernel is not (#2025) */
 assert.equal(d.sourceHide,1,'Siglus: the line stays hidden, the name bit (2) is off');
 assert.deepEqual(d.layerRoles,['sel*=choice','auto'],'Artemis: the name layer is the game\'s again');
 assert.deepEqual(d.engineTable,{engine:'yuris',glyph:'4a0'},'YU-RIS: no name CG');
 assert.equal(d.roles,true);
 assert.ok(!control(kernel(p,false).engineDrawProfile()).includes('names'));
 assert.equal(p.draw.hideNames,true,'the profile itself is never changed');
 assert.equal(kernel(p,undefined).engineDrawProfile().draw.hideNames,false,'never set = off');
});

test('开关关：没有名字键的游戏，交给引擎的 profile 和控制文件与原来逐字节相同',()=>{
 for(const p of [Profiles.profileFor({engine:'kirikiri',exe:'Neutral.exe'}),require('./helpers/kirikiri-seeded.cjs').seededFor('unity',{exe:'Neutral.exe'})]){
  const withDraw={...p,draw:{...p.draw,roles:true,embed:true}};
  for(const q of [p,withDraw]){const out=kernel(q,false).engineDrawProfile();assert.equal(out,q);assert.equal(control(out),control(q));}
 }
 assert.equal(control(kernel({draw:{roles:true,embed:true}},false).engineDrawProfile()),'#cfg roles=1 embed=0 zh=1\r\n','an old draw.embed never asks the game to draw');
});

test('开关开：名字键照写的生效，控制文件多一行 #names，web 引擎的 drawConfig 带 names',()=>{
 const p=named(),out=kernel(p,true).engineDrawProfile();
 for(const k of ['hideNames','unityNameHide','layerRoles','engineTable'])assert.deepEqual(out.draw[k],p.draw[k],k);
 assert.equal(out.draw.sourceHide,3,'Siglus: line and name (the choice bit needs in-place options, see above)');
 assert.equal(ED.settings(out).names,true);
 /* Unity's name key is a #cfg field of its own (#2023): it reaches the line as written; the switch itself is never a #cfg field */
 assert.equal(control(out).split('\r\n')[0],'#cfg roles=1 embed=0 zh=1 unityNameHide=1 srcHide=3','the #cfg line carries no names field (unityNameHide #2023, srcHide #2025 are their engines\' own keys)');
 assert.equal(control(kernel({draw:{roles:true}},true).engineDrawProfile()),'#cfg roles=1 embed=0 zh=1\r\n#names\r\n');
});

test('profile 层自己写 draw.namePlates 不算数：只认用户开关',()=>{
 const p={draw:{roles:true,namePlates:true}};
 assert.equal(ED.settings(kernel(p,false).engineDrawProfile()).names,undefined);
});

test('切换开关会立刻重写控制文件（drawSync）',async()=>{
 const h=Object.assign(Object.create(HookNative.prototype),{preferences:{hookHideNames:false},disposed:false});
 let syncs=0;h.drawSync=()=>{syncs++;};h.capGiveWay=()=>{};
 const configure=(v)=>{try{HookNative.prototype.configure.call(h,{hookHideNames:v,bindEnabled:false,hookProfile:'off'},{});}catch{}};
 configure(true);await Promise.resolve();assert.equal(syncs,1);
 configure(true);await Promise.resolve();assert.equal(syncs,1,'same value: nothing to rewrite');
 configure(false);await Promise.resolve();assert.equal(syncs,2);
});

test('设置项：读取与显示里，三语、全局、默认关，搜索和说明都有',async()=>{
 const {fields}=require('../services/settings-schema.cjs'),f=fields.find(x=>x.key==='hookHideNames');
 assert.ok(f);assert.equal(f.scope,'embedding');assert.equal(f.type,'boolean');assert.equal(f.globalOnly,true);
 assert.deepEqual(f.label,{zh:'名字牌也换成 MeguLit 的字',en:'Draw name plates with MeguLit too',ja:'名前欄も MeguLit の文字にする'});
 assert.match(read('web/settings-compact.js'),/\['tiles',\['hookHide','hookHideNames','hideWaitMarker','relocateWaitMarker'\],2\]/);
 const help=read('web/settings-help.js'),i=help.indexOf('"embedding|hookHideNames"');assert.ok(i>0);
 const entry=help.slice(i+'"embedding|hookHideNames"'.length,help.indexOf('"embedding|hookFast"'));assert.equal((entry.match(/"[^"]{20,}"/g)||[]).length,3,'zh, en, ja');
 const {matchesSetting}=await import('data:text/javascript;base64,'+Buffer.from(read('web/settings-search.js')).toString('base64'));
 for(const q of ['名字牌','mingzipai','mzp'])assert.ok(matchesSetting(f,q),q);
 for(const file of ['../core/game-style.js','../web/reader/modules/game-style.js']){const {clean}=require(file);
  assert.equal(clean({}).hookHideNames,false);assert.equal(clean({hookHideNames:true}).hookHideNames,true);assert.equal(clean({hookHideNames:'1'}).hookHideNames,false);
 }
});

/* 2026-12-08 review of #2106: ' names=1' on the #cfg line made script.inc (and every native reader) refuse the whole control
   file, so turning the switch on switched the hide off in every KiriKiri game. With the switch on, each reader must read the
   same control as with it off; only a reader that asks for #names sees it. */
const {controlReplay}=require('./helpers/krkr-control-replay.cjs');
function busy(){const p={choice:{pageFrames:['^select']},page:{reportClear:true},draw:{roles:true,embed:true,embedTranslation:true,viaRoles:['3d40d,31e44=name'],engineTable:{engine:'mages',drawGlyph:'0x30'}}};return p;}
const entries=[['今日は晴れ',{ruby:[[0,2,'きょう']],zh:'今天是晴天'}],['朋也',{ruby:[],zh:'朋也'}]];
const text=on=>ED.krkrControlText(ED.settings(kernel(busy(),on).engineDrawProfile()),entries);
/* the header lines a native reader takes after its #cfg line: BGI (BgiDraw.h ReadControl) and MAGES (MagesDraw.h) read
   #role / #table / #clearline / #choiceframe and stop at the first other line */
const header=t=>{const out=[];for(const l of t.split('\r\n').slice(1)){if(l==='#clearline'||/^#(role|table|choiceframe) /.test(l))out.push(l);else break;}return out;};
test('开关开时的控制文件，经 script.inc 和各原生读取方，结果与开关关时相同',()=>{
 const off=text(false),on=text(true);
 const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>x instanceof RegExp?String(x):x));
 const a=controlReplay(),b=controlReplay();a.read(off);b.read(on);
 assert.equal(a.state.cfg.roles,1,'the fixture is a control file script.inc takes');
 assert.deepEqual(plain(b.state.cfg),plain(a.state.cfg),'script.inc: same cfg (roles, clear, choice frames)');
 assert.equal(on.split('\r\n')[0],off.split('\r\n')[0],'native readers parse only the first #cfg line strictly: it is the same line');
 assert.deepEqual(header(on),header(off),'BGI / MAGES header lines (#role, #table, #clearline, #choiceframe) are the same');
 assert.ok(on.includes('\r\n#names\r\n'));assert.ok(!off.includes('#names'));
 assert.deepEqual(on.split('\r\n').filter(l=>l!=='#names'),off.split('\r\n'),'nothing else differs');
});

test('KiriKiri 的 draw.hideNames（main 已有）：只有开关开时 script.inc 才隐藏名字',()=>{
 const p={draw:{roles:true,embed:true,hideNames:true}},read=on=>{const r=controlReplay();r.read(ED.krkrControlText(ED.settings(kernel(p,on).engineDrawProfile()),[]));return r.state.cfg;};
 const off=read(false),on=read(true);
 assert.equal(off.roles,1);assert.equal(on.roles,1);
 assert.ok(!off.hideName,'switch off: the game keeps its name plate');
 assert.equal(on.hideName,1,'switch on: KiriKiri hides the name plate and MeguLit draws it');
});

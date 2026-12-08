// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner): 设置 → 游戏中 → 读取与显示「名字牌也换成 MeguLit 的字」(hookHideNames, off by default) is the one way any
   engine hides the game's own name plate. Off: whatever an engine layer or Seed says, the control file and the web draw config
   carry no name hide, and a game without name keys gets byte for byte the control file it got before the switch. On: the keys
   act as written and the control file says names=1. core/name-plate.cjs, HookNative.engineDrawProfile(). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const kernel=(profile,hookHideNames)=>Object.assign(Object.create(HookNative.prototype),{profile,preferences:{hookHideNames}});
const control=p=>ED.krkrControlText(ED.settings(p),[]);
/* every name hide an engine layer or Seed can ask for (KiriKiri #2030/#2055, Unity #2023, Artemis #2018, Siglus/RealLive
   #2025/#2075, YU-RIS #2081), next to keys that are not about names */
function named(){const p=Profiles.profileFor({engine:'kirikiri',exe:'Neutral.exe'});
 return {...p,draw:{...p.draw,roles:true,embed:true,hideNames:true,unityNameHide:true,sourceHide:7,layerRoles:['msg_name=name','sel*=choice','auto'],engineTable:{engine:'yuris',nameCg:'12',glyph:'4a0'}}};}

test('开关关（默认）：各引擎的名字隐藏键一律不下发，其他键原样',()=>{
 const p=named(),d=kernel(p,false).engineDrawProfile().draw;
 assert.equal(d.hideNames,false);assert.equal(d.unityNameHide,false);
 assert.equal(d.sourceHide,5,'Siglus: line (1) and choice (4) stay hidden, the name bit (2) is off');
 assert.deepEqual(d.layerRoles,['sel*=choice','auto'],'Artemis: the name layer is the game\'s again');
 assert.deepEqual(d.engineTable,{engine:'yuris',glyph:'4a0'},'YU-RIS: no name CG');
 assert.equal(d.roles,true);assert.equal(d.embed,true);
 assert.ok(!control(kernel(p,false).engineDrawProfile()).includes('names=1'));
 assert.equal(p.draw.hideNames,true,'the profile itself is never changed');
 assert.equal(kernel(p,undefined).engineDrawProfile().draw.hideNames,false,'never set = off');
});

test('开关关：没有名字键的游戏，交给引擎的 profile 和控制文件与原来逐字节相同',()=>{
 for(const p of [Profiles.profileFor({engine:'kirikiri',exe:'Neutral.exe'}),Profiles.profileFor({engine:'unity',exe:'Neutral.exe'})]){
  const withDraw={...p,draw:{...p.draw,roles:true,embed:true}};
  for(const q of [p,withDraw]){const out=kernel(q,false).engineDrawProfile();assert.equal(out,q);assert.equal(control(out),control(q));}
 }
 assert.equal(control(kernel({draw:{roles:true,embed:true}},false).engineDrawProfile()),'#cfg roles=1 embed=1 zh=1\r\n');
});

test('开关开：名字键照写的生效，控制文件带 names=1，web 引擎的 drawConfig 带 names',()=>{
 const p=named(),out=kernel(p,true).engineDrawProfile();
 for(const k of ['hideNames','unityNameHide','sourceHide','layerRoles','engineTable'])assert.deepEqual(out.draw[k],p.draw[k],k);
 assert.equal(ED.settings(out).names,true);
 assert.equal(control(out).split('\r\n')[0],'#cfg roles=1 embed=1 zh=1 names=1');
 assert.equal(control(kernel({draw:{roles:true}},true).engineDrawProfile()),'#cfg roles=1 embed=0 zh=1 names=1\r\n');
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

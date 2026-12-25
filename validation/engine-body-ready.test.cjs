// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子的 Siglus、BGI、Majiro、MAGES：引擎一侧认出这一版的排版函数后说一声 `ready`（native/megulithook/EngineBodyControl.h），
   这时才不用先看游戏自己的画面、不用试藏一句。没说过 ready 的版本（签名对不上）照原来的流程先看后藏，不会当成已经藏好。
   以前未校准层一套上就关掉这些检查，引擎没认出来的版本也一样。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),S=require('../core/siglus-draw.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs'),{live,throughBridge}=require('./helpers/engine-body-live.cjs');
const ENGINES=['siglus','bgi','majiro','mages'],KEYS=['preflight','drawsHidden','glyphTrial'];
const checks=p=>KEYS.map(k=>p.hide[k]),KERNEL=[null,null,null],READY=[false,true,false];

test('没说 ready：先看后藏的检查由内核决定；说了才关；有种子的游戏说了也不变',()=>{
 for(const engine of ENGINES){
  const input={engine,exe:'Game.exe'};
  assert.deepEqual(checks(Profiles.profileFor(input)),KERNEL,engine);
  const ready=Profiles.profileFor({...input,layoutReady:engine});assert.deepEqual(checks(ready),READY,engine);assert.match(ready.layers,/engine-uncalibrated\+engine-uncalibrated-ready/);
  assert.deepEqual(checks(Profiles.profileFor({...input,layoutReady:'renpy'})),KERNEL,'别的引擎说的不算');
  assert.deepEqual(checks(seededFor(engine,{...input,layoutReady:engine})),checks(seededFor(engine,input)),engine);
 }
});

for(const engine of ENGINES)test(engine+'：桥转来 ready，这一局的配置当场换上，藏原文不再等校准',async t=>{
 const profile=Profiles.profileFor({engine,exe:'Game.exe'});let hook;
 const {HookNative}=require('../core/hook-native.cjs'),apply=[];
 t.mock.method(HookNative.prototype,'reapplyConfig',function(){hook=this;apply.push(checks(this.profile));});
 t.mock.method(S,'canPlace',()=>true);t.mock.method(require('../core/mages-draw.cjs'),'confirmed',()=>true);
 await throughBridge(t,profile,[`ToMe_DRAWRUN engine=${engine} ready`,`ToMe_DRAWRUN engine=${engine} ready`]);
 assert.deepEqual(apply,[READY],'换一次；再说一遍不重来');
 assert.equal(hook.bridgeProfile().glyphTrial,false,'桥也不再试藏一句');
});

test('Siglus 读不到画面尺寸、MAGES 字码表没核对过：ready 先记着，条件齐了才算',t=>{
 const Body=require('../core/engine-body.cjs'),M=require('../core/mages-draw.cjs');let place=false,list=false;
 t.mock.method(S,'canPlace',()=>place);t.mock.method(M,'confirmed',()=>list);
 const a=live(t,Profiles.profileFor({engine:'siglus',exe:'Game.exe'})),b=live(t,Profiles.profileFor({engine:'mages',exe:'Game.exe'}));
 for(const g of [a,b])g.hook.profileInput={exe:'Game.exe',engine:g.hook.profile.engine};
 for(const g of [a,b]){g.hook.profileRun='424243|1';}
 Body.ready(a.hook,'siglus');Body.ready(b.hook,'mages');assert.deepEqual([checks(a.hook.profile),checks(b.hook.profile)],[KERNEL,KERNEL]);
 place=list=true;Body.ready(a.hook);Body.ready(b.hook);assert.deepEqual([checks(a.hook.profile),checks(b.hook.profile)],[READY,READY]);
});

test('桥把任何引擎的 ready 转给内核（native/HookBridge.cs；--self-test 同样断言）',()=>{
 const bridge=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.match(bridge,/\^ToMe_DRAWRUN engine=\(\[a-z\]\{2,16\}\) \(\?:ready\(\?: stream=own\)\?\|lost\)\$/);assert.match(bridge,/EngineInfo\("ToMe_DRAWRUN engine="\+ready\+" ready"\)/);
});

for(const engine of ENGINES)test(engine+'：游戏开着时关掉「隐藏游戏原文」，引擎立刻不再藏正文，阅读层也不画；打开后又藏',t=>{
 t.mock.method(S,'canPlace',()=>true);
 const g=live(t,Profiles.profileFor({engine,exe:'Game.exe',layoutReady:engine}));g.hook.enabled=true;
 g.hook.preferences={hookHide:false};g.hook.hidingWanted=false;assert.equal(g.hook.sourceHideWanted()&1,0);
 g.hook.preferences={hookHide:true};g.hook.hidingWanted=true;assert.equal(g.hook.sourceHideWanted()&1,1);
});

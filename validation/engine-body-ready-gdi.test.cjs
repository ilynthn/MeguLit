// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子的 RealLive（含 AVG32）、Softpal、AdvHD、FVP：原生一侧从代码认出这一版的排版函数后说一声 `ready`
   （native/megulithook/EngineBodyControl.h），这时才不用先看游戏自己的画面、不用试藏一句。没说过的版本照原来的流程先看后藏。
   以前未校准层一套上就关掉这些检查，认不出的版本也当成已经藏好，正文可能两边都没有。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs'),{live,throughBridge}=require('./helpers/engine-body-live.cjs');
const ENGINES=['reallive','softpal','advhd','fvp'],KEYS=['preflight','drawsHidden','glyphTrial'];
const checks=p=>KEYS.map(k=>p.hide[k]),KERNEL=[null,null,null],READY=[false,true,false];

test('没说 ready：先看后藏的检查由内核决定；说了才关；有种子的游戏说了也不变',()=>{
 for(const engine of ENGINES){
  const input={engine,exe:'Game.exe'};
  assert.deepEqual(checks(Profiles.profileFor(input)),KERNEL,engine);
  assert.deepEqual(checks(Profiles.profileFor({...input,layoutReady:engine})),READY,engine);
  assert.deepEqual(checks(Profiles.profileFor({...input,layoutReady:'renpy'})),KERNEL,'别的引擎说的不算');
  assert.deepEqual(seededFor(engine,{...input,layoutReady:engine}),seededFor(engine,input),engine);
 }
});

for(const engine of ENGINES)test(engine+'：桥转来 ready，这一局的配置当场换上，藏原文不再等校准',async t=>{
 const {HookNative}=require('../core/hook-native.cjs'),apply=[];let hook;
 t.mock.method(HookNative.prototype,'reapplyConfig',function(){hook=this;apply.push(checks(this.profile));});
 await throughBridge(t,Profiles.profileFor({engine,exe:'Game.exe'}),[`ToMe_DRAWRUN engine=${engine} ready`,`ToMe_DRAWRUN engine=${engine} ready`]);
 assert.deepEqual(apply,[READY],'换一次；再说一遍不重来');
 assert.equal(hook.bridgeProfile().glyphTrial,false,'桥也不再试藏一句');
});

test('用户关掉「隐藏游戏原文」：四个引擎的控制文件都不再要求藏正文和名字，原文由游戏画',t=>{
 for(const engine of ENGINES){
  const g=live(t,Profiles.profileFor({engine,exe:'Game.exe',layoutReady:engine}));g.hook.enabled=true;
  assert.match(ED.krkrControlText(ED.settings(g.hook.engineDrawProfile())),/ srcHide=[13] body=1\r\n/,engine);
  g.hook.hidingWanted=false;
  assert.doesNotMatch(ED.krkrControlText(ED.settings(g.hook.engineDrawProfile()))||'',/ body=1| srcHide=[1-9]/,engine);
 }
});

test('库里标成 AVG32 的游戏用 RealLive 的引擎文件，没校准过也能藏正文、在原位画字；程序名是引擎自带的，不会被当成有种子的 涙 ～流星のザドル～（泪 流星的萨德尔）',()=>{
 for(const engine of ['AVG32','RealLive'])for(const exe of ['AVG3216D.EXE','AVG3217D.EXE']){
  const p=Profiles.profileFor({engine,exe});
  assert.equal(p.engine,'reallive');assert.match(p.layers,/engine-uncalibrated/,exe);assert.equal(B.asked(p),true);
 }
 const seed=JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'..','The Seed','reallive','namida-ryuusei-no-zadoru','game.json'),'utf8'));
 assert.match(Profiles.profileFor({engine:'AVG32',exe:'AVG3216D.EXE',exeSha256:seed.builds[0]}).layers,/seed-skeleton/,'那一部自己仍然认得出');
});

test('一条消息超过 2000 字：每个字都在阅读层里，一个不丢',t=>{
 for(const engine of ENGINES){
  const g=live(t,Profiles.profileFor({engine,exe:'Game.exe',layoutReady:engine}),{client:[800,600]}),all=[];
  for(let at=0;at<2100;at+=15){const text='あいうえおかきくけこさしすせそ';all.push(text);
   B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} body=1 at=${at} canvas=800,600 size=8 color=- pen=${[...text].map((_,i)=>`${(at%90+i)*8},${Math.floor(at/90)*24},8`).join(';')} text=${text}`);}
  assert.equal(g.page().lines.map(l=>l.text).join(''),all.join(''),engine);
 }
});

test('收回隐藏时引擎说 restored：阅读层不再画这一页，原文归游戏；再打开隐藏，下一页照旧画',t=>{
 for(const engine of ENGINES){
  const g=live(t,Profiles.profileFor({engine,exe:'Game.exe',layoutReady:engine})),say=l=>B.receive(g.hook,'ToMe_DRAWRUN engine='+engine+' '+l),row=(n,text)=>`body=${n} at=0 canvas=1280,720 size=26 color=- pen=${[...text].map((_,i)=>`${200+i*26},534,26`).join(';')} text=${text}`;
  say(row(1,'夜。'));assert.deepEqual(g.page().lines.map(l=>l.text),['夜。'],engine);
  g.hook.hidingWanted=false;say('restored=1');assert.deepEqual(g.page().lines,[],engine);
  const last=g.events.filter(e=>e.type==='hookCharRects').at(-1);assert.equal(last.hidden,false,engine);assert.equal(last.text,'夜。',engine);
  g.hook.hidingWanted=true;say(row(2,'朝。'));assert.deepEqual(g.page().lines.map(l=>l.text),['朝。'],engine);
 }
});

test('按住快进键时阅读层让开，这时原文由游戏画；松开后照旧藏原文、在原位画字',t=>{
 for(const engine of ENGINES){
  const g=live(t,Profiles.profileFor({engine,exe:'Game.exe',layoutReady:engine}));g.hook.enabled=true;
  const sent=[];g.hook.drawSync=()=>{sent.push(/ srcHide=[13] body=1\r\n/.test(ED.krkrControlText(ED.settings(g.hook.engineDrawProfile()))||''));};
  g.hook.drawSync();g.hook.skipHeld(true);g.hook.skipHeld(false);
  assert.deepEqual(sent,[true,false,true],engine);
 }
});

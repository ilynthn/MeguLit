// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 没有种子、没人校准过的 CMVS 游戏：多数句子还是游戏原文，译文落在下面，点词会翻页，关掉以后当前句空白。引擎侧认出文本对象后
   （native/megulithook/CmvsBody.h）从引擎的字表读每个字的位置；藏字和还原由 selftest/cmvsbody.cpp 断言，这里走真实的
   HookNative → OverlayPlacement，断言阅读层收到的内容 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const S=require('../tools/engine-sigs/cmvs-body.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=cmvs ',client=[1280,720],at='canvas=1280,720 size=26 color=ff336677 pen=';
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*26},${y},26`).join(';');
const unseeded=ready=>Profiles.profileFor({engine:'cmvs',exe:'cmvs32.exe',...(ready&&{layoutReady:'cmvs'})});

test('引擎侧没认出这一版：什么都不要求，和以前一样；认出以后要求不画正文和名字，正文走它自己的文本流',t=>{
 const before=unseeded(false);
 assert.equal(B.asked(before),false);assert.doesNotMatch(ED.krkrControlText(ED.settings(before)),/srcHide|body=/);
 assert.equal(live(t,before,{client}).hook.bridgeProfile().bodyStream,undefined);
 const g=live(t,unseeded(true),{client}),q=g.hook.bridgeProfile();g.hook.preferences={hookHideNames:true};
 assert.match(ED.krkrControlText(ED.settings(g.hook.profile)),/^#cfg [^\r\n]*srcHide=3 body=1\r\n/);assert.equal(g.hook.sourceHideWanted(),3);
 const skip=new RegExp(q.autoSelectSkip.join('|'));
 assert.equal(q.bodyStream,'MeguLitBody');assert.equal(skip.test('MeguLitBody'),false);assert.equal(skip.test('EmbedCMVS_2'),true);
});

test('校准过的 ハピメア（幸福噩梦）照旧',()=>{
 const p=Profiles.profileFor({engine:'cmvs',exe:'cmvs32.exe',title:'ハピメア',gameKey:'hapymaher',layoutReady:'cmvs'});
 assert.equal(p.gameKey,'hapymaher');assert.equal(B.asked(p),false);assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=/);
});

test('每一句都画在引擎报的位置，点得到每个字；清页时一起收走，窗口回来还在',t=>{
 const g=live(t,unseeded(true),{client}),feed=(...l)=>{for(const x of l)B.receive(g.hook,P+x);};
 feed(`typing=1 at=0 ${at}${row(2,200,600)} text=朝だ`);assert.deepEqual(g.page().lines.map(l=>l.text),['朝だ']);
 feed(`body=1 at=0 ${at}${row(2,200,600)};200,630,26 text=朝だよ`);
 assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects.map(r=>r.slice(0,2))]),[['朝だよ',[[200,600],[226,600],[200,630]]]]);
 feed('cleared=1');assert.deepEqual(g.page().lines,[]);
});

test('桥转发的 ready 和正文走到同一条路，第一句就画在引擎报的位置',async t=>{
 assert.deepEqual(await throughBridge(t,unseeded(true),[P+'ready stream=own',P+`body=1 at=0 ${at}${row(2,200,600)} text=夜。`]),['夜。']);
});

test('签名：认出文本对象和两个文字函数；任何一处差一个字节就不认，不藏不画',()=>{
 const fx=JSON.parse(fs.readFileSync(S.JSON_FILE,'utf8'));assert.ok(Object.keys(fx.games).length);
 for(const [name,g] of Object.entries(fx.games)){
  const whole=S.find(S.image(g));assert.deepEqual(S.describe(whole),g.expect,name);
  for(const part of ['Tick','Due','Show','Shown','Append','Fields_']){const m=S.image(g);m.mem[whole.at[part]-g.va]^=1;assert.equal(S.find(m).ok,false,name+' '+part);}
 }
 assert.equal(fs.readFileSync(S.HEADER,'utf8').replace(/\r\n/g,'\n'),S.header(fx).replace(/\r\n/g,'\n'));
});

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

test('选项由引擎报字和位置：阅读层在原位画，译文和注音用的框也拿得到；选完就收走',t=>{
 const g=live(t,unseeded(true),{client}),rows=require('../core/engine-text-rows.cjs'),T='ToMe_ENGINE_TEXT engine=cmvs ';
 const emit=g.hook.emit;g.hook.emit=m=>{emit(m);if(m.type==='hookGlyphExtra')g.place.extras(g.hook.state.hookGlyphExtras);};/* as core/gal-native.cjs */
 const last=type=>g.sent.filter(m=>m.type===type).at(-1)?.items||[],drawn=()=>last('textPlaceExtra').filter(i=>i.kind==='o').map(i=>[i.text,i.rects[0].map(Math.round)]);
 rows.receive(g.hook,T+'ev=text role=choice id=o1.0 x=500 y=300 size=26 canvas=1280x720 hidden=1 text=はい');
 rows.receive(g.hook,T+'ev=text role=choice id=o1.1 x=500 y=360 size=26 canvas=1280x720 hidden=1 text=いいえ');
 assert.deepEqual(drawn(),[['はい',[500,300,26,26]],['いいえ',[500,360,26,26]]]);assert.deepEqual(last('placeChoiceBoxes').map(i=>i.text),['はい','いいえ']);
 for(const id of ['o1.0','o1.1'])rows.receive(g.hook,T+'ev=gone id='+id);
 assert.deepEqual(drawn(),[]);assert.deepEqual(last('placeChoiceBoxes'),[]);
});

/* 2026-12-24 云端实测 クナド国記（久那土国记）体验版：只有一个选项「はい」，原位画上了，下面没有译文 */
test('只有一个选项也给译文：阅读层的选项层打开；别的文本流再送一遍、问句晚到，都不收走，引擎说没了才收',t=>{
 const g=live(t,unseeded(true),{client}),rows=require('../core/engine-text-rows.cjs'),T='ToMe_ENGINE_TEXT engine=cmvs ',emit=g.hook.emit,looked=[];
 g.hook.locateChoices=o=>looked.push(o);
 g.hook.emit=m=>{emit(m);if(m.type==='hookGlyphExtra'){const n=g.sent.length;g.place.extras(g.hook.state.hookGlyphExtras);for(const s of g.sent.slice(n))if(s.type==='placeChoiceBoxes')g.hook.choiceBoxes({...s,status:'placed'});}};/* as core/gal-native.cjs */
 const up=()=>g.hook.state.hookChoices?.items.map(i=>[i.text,i.x0,i.y0,i.x1,i.y1]);
 rows.receive(g.hook,T+'ev=text role=choice id=o1.0 x=608 y=298 size=32 canvas=1280x720 hidden=1 text=はい');
 assert.deepEqual(up(),[['はい',608,298,672,330]]);
 g.hook.auxText({type:'hookAuxText',sourceName:'EmbedCMVS',role:0,text:'はい'});g.hook.requestChoices(0);g.hook.emitSource('準備はいいですか？','live');
 assert.deepEqual(up(),[['はい',608,298,672,330]]);assert.deepEqual(looked,[]);
 rows.receive(g.hook,T+'ev=gone id=o1.0');assert.equal(up(),undefined);assert.equal(g.hook.state.hookChoices,null);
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

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 Softpal 游戏：以前正文靠写回等宽空白来藏，写回以后引擎只报得出空白的一行，阅读层只有一个起点，
   换行和每个字的位置要靠校准。未校准层让引擎照原文排版、每个字画成空白，位置按文字精灵逐字上报（native/megulithook/PalBody.h，
   记录格式由 selftest/palbody.cpp 断言）。这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=softpal ',at='canvas=1280,720 size=26 color=- pen=';
const UNSEEDED=Profiles.profileFor({engine:'softpal',exe:'game.exe'});
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*26},${y},26`).join(';');
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};

test('没有种子的 Softpal 游戏：控制文件要求藏正文并上报位置，名字交给名字开关，正文流从第一句起就是台词',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.match(ED.krkrControlText(ED.settings(UNSEEDED)),/^#cfg [^\r\n]*softpalMessage=1[^\r\n]* srcHide=1 body=1\r\n/);
 const {HookNative}=require('../core/hook-native.cjs'),h=Object.create(HookNative.prototype);h.profile=UNSEEDED;h.profileInput={};h.state={};
 assert.equal(h.bridgeProfile().bodyStream,'Pal:1');
});

/* 第一次开局还没有记住的流：标题菜单先经文字精灵出字，桥把它当成第一句台词，带注音画在画面下方 */
test('引擎认出正文以后，标题菜单走的文字精灵流不会被当成台词；没认出时照旧可选',()=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const skipped=(profile,name)=>{const h=Object.create(HookNative.prototype);h.profile=profile;h.profileInput={};h.state={};return (h.bridgeProfile().autoSelectSkip||[]).some(x=>new RegExp(x).test(name));};
 const ready=Profiles.profileFor({engine:'softpal',exe:'game.exe',layoutReady:'softpal'});
 assert.match(ready.layers,/engine-uncalibrated-ready/);
 for(const name of ['PalSpriteCreateText','PalSpriteCreateTextEx','PalFontDrawText'])assert.equal(skipped(ready,name),true,name);
 assert.equal(skipped(ready,'Pal'),false,'正文流');
 assert.equal(skipped(UNSEEDED,'PalSpriteCreateText'),false,'没认出正文的版本只有它们可读');
 const seeded=Profiles.profileFor({engine:'softpal',exe:'LeyLine.exe',exeSha256:'9a502090106c713c6a7ee1b9ca2cfb57eb3c6ef375c9d2006ae89dbe356ffb77'});
 assert.equal(skipped(seeded,'PalSpriteCreateText'),false,'有种子的游戏不变');
});

test('有种子的 時計仕掛けのレイライン -黄昏時の境界線-（时钟机关的地脉 -黄昏时的境界线-）与原来一字不差',()=>{
 const p=Profiles.profileFor({engine:'softpal',exe:'LeyLine.exe',exeSha256:'9a502090106c713c6a7ee1b9ca2cfb57eb3c6ef375c9d2006ae89dbe356ffb77'});
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);assert.equal(B.asked(p),false);
 assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=| srcHide=|softpalMessage/);
});

test('一句两行：每个字画在引擎排的位置，读音跟着自己的字；下一句来时上一句整句收走',t=>{
 const g=live(t,UNSEEDED);
 feed(g,'ruby=1 at=0 n=2 text=そら',`body=1 at=0 ${at}${row(3,200,534)};${row(1,200,574)} text=宇宙の声`);
 const [line]=g.page().lines;
 assert.equal(line.text,'宇宙の声');
 assert.deepEqual(line.rects.map(r=>r.slice(0,2)),[[200,534],[226,534],[252,534],[200,574]]);
 assert.equal(line.color,undefined,'引擎没说颜色，不冒充白色');
 assert.deepEqual(g.hook.sourceRuby.get('宇宙の声'),[['宇宙','そら',0]]);
 feed(g,'cleared=1');assert.deepEqual(g.page().lines,[]);
 feed(g,`body=2 at=0 ${at}${row(2,200,534)} text=夜。`);assert.deepEqual(g.page().lines.map(l=>l.text),['夜。']);
});

test('桥转发的记录走到阅读层',async t=>{
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+`body=1 at=0 ${at}${row(2,200,534)} text=夜。`]),['夜。']);
});

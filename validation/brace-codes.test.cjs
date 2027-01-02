// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）: the reader showed 「『{W4}お{W4}や{W4}す{W6}み…』」, wait codes and all. The hook hands over the
   line as the script has it; whatever the script puts in braces is an order to the engine. */
const test=require('node:test'),assert=require('node:assert/strict');
const {engineMarkup,japaneseTrack}=require('../core/language-tracks.cjs');
const P=require('../core/profiles/index.cjs');
const {replay}=require('./helpers/hook-replay.cjs');
const GAME={exe:'D:/games/ut/Utawarerumono Prelude to the Fallen.exe',exeSha256:'0'.repeat(64),engine:'aquaplussdat'};
const send=text=>replay([{t:1000,m:{type:'hookSource',text,sourceName:'UserHook',sourceCode:'HQ-8@1000:game.exe'}}],{name:'Utawarerumono Prelude to the Fallen.exe',profile:P.profileFor(GAME)}).events;
const shown=text=>send(text).map(e=>e?.hookSource).filter(t=>typeof t==='string'&&t);

test('うたわれるもの: the line reaches the reader without its wait, colour, picture and key codes',()=>{
 assert.deepEqual(shown('『{W4}お{W4}や{W4}す{W6}み…』'),['『おやすみ…』']);
 assert.deepEqual(shown('「{c5}ハクオロ{c-1}さん、{W30}起きて」'),['「ハクオロさん、起きて」']);
});
test('no event of the line carries a code: readings, translation and cards start from the same text',()=>{
 const events=send('『{W4}お{W4}や{W4}す{W6}み…』');assert.ok(events.some(e=>e?.hookSource));
 assert.doesNotMatch(JSON.stringify(events),/\{W\d/);
});
test('the four codes of the engine go, in Japanese and in a translation alike',()=>{
 for(const clean of [engineMarkup,japaneseTrack]){
  assert.equal(clean('{g0}で決定、{g12}で戻る'),'で決定、で戻る');
  assert.equal(clean('{i1}薬草を{c15}三つ{c-1}手に入れた'),'薬草を三つ手に入れた');
  assert.equal(clean('{W75}……そうか'),'……そうか');
 }
});
test('a brace that is the line\'s own stays',()=>{
 for(const line of ['「{A1}の席だ」','{x}を求めよ','集合{1,2,3}だ','{W}と書いてある','{w4}の紙','{秘密}の扉','{}','{W4の記号'])assert.equal(engineMarkup(line),line);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A Unity text box (TMP / UI.Text setter) holding a quote that wraps: the game indents the next line one full-width space under
   the bracket, 「……あんたを届けられるのはここまでだ。\n　どうか神のご加護があらんことを」. core/unity-source.cjs split paragraphs at every
   indented line, so the reader got only 「　どうか神のご加護があらんことを」 and the first half of the quote was lost. Inside an open 「 or 『
   the indent is a wrap of the same quote. Lines: 薄桜鬼異聞 ベレジンスキーの魔女 1.0.0, read live from TMP_Text.set_text (2026-12-18). */
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs'),{paragraphs}=require('../core/unity-source.cjs');
const CODE='EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY';

function rig(t){
 t.mock.timers.enable({apis:['setTimeout']});
 let clock=1000;const out=[];const h=Object.create(HookNative.prototype);
 Object.assign(h,{profile:P.profileFor({exe:'game.exe',engine:'unity'}),preferences:{},state:{hookSequence:0},now:()=>clock,trace(){},
  clearChoices(){},emit(){},palFlush(){},artCandidate(){},textEffectsFrame(){},recoverPageAside(){return false;},requestChoices(){},
  notify(p){h.state={...h.state,...p};out.push(p);}});
 return {set(text){clock+=3000;t.mock.timers.tick(3000);h.source({text,sourceCode:CODE,sourceName:'TMP_Text'},'game.exe');},
  wait(ms){clock+=ms;t.mock.timers.tick(ms);},lines:()=>out.filter(p=>typeof p.hookSource==='string'&&p.hookSource).map(p=>p.hookSource)};
}

test('Unity 文本框：引号换行后全角空格缩进的下一行属于同一句，阅读层拿到整句',t=>{
 const r=rig(t);
 for(const raw of ['<line-height=2em>「…………」','<line-height=2em>「……あんたを届けられるのはここまでだ。\n　どうか神のご加護があらんことを」',
  '<line-height=2em>「どうか我が身を――いいえ、\n　<color=#db6464>ヴ</color><color=#db6464>ィ</color>スニュルの皆をお守りください」',
  '<line-height=2em>私は目の前の深い森の中に、\nゆっくりと足を踏み入れていく。'])r.set(raw);
 r.wait(4000);
 assert.deepEqual(r.lines(),['「…………」','「……あんたを届けられるのはここまでだ。どうか神のご加護があらんことを」',
  '「どうか我が身を――いいえ、ヴィスニュルの皆をお守りください」','私は目の前の深い森の中に、ゆっくりと足を踏み入れていく。']);
});

test('缩进只在引号没闭合时算换行：闭合后的缩进行、新开的引号仍是新段落',()=>{
 assert.deepEqual(paragraphs('「はい」\n　次の段落。'),['「はい」','　次の段落。']);
 assert.deepEqual(paragraphs('「まだ続く、\n「別の台詞」'),['「まだ続く、','「別の台詞」']);
 assert.deepEqual(paragraphs('『本の題、\n　続き』'),['『本の題、続き』']);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）): a line of three rows, the first two ending in 「‥‥」, had no readings at all.
   Sudachi gives 「‥‥」 as a token with the text and one of no length after it. The one of no length stood behind the line break, so the
   break came back twice, and looking for the second one went past the whole next row. */
const test=require('node:test'),assert=require('node:assert/strict');
const {LocalLearning}=require('../core/learning-native.cjs');
const {annotations}=require('../web/reader/modules/furigana.js');

/* what the tokenizer answers for the line without its breaks: [surface, reading, start, end] */
const row=(rows)=>{let at=0;return rows.map(([surface,reading])=>{const start=at,end=at+=[...surface].length;return {surface,reading,start,end};});};
const words=row([['あァ','アア'],['‥‥','…'],['','．'],['それにしても','ソレニシテモ'],['‥','．'],['','．'],['‥','．'],['','．'],
 ['コの','コノ'],['そよ風','ソヨカゼ'],['と','ト'],['日','ヒ'],['の','ノ'],['光','ヒカリ'],['‥‥','…'],['','．'],
 ['なんと','ナント'],['心地良い','ココチヨイ'],['‥','．'],['','．'],['‥','．'],['','．']]);
const whole=(text)=>LocalLearning.prototype.tokenizeWhole.call({tokenize:async flat=>{assert.equal(flat,words.map(t=>t.surface).join(''));return words;}},text);

test('a line whose rows end in 「‥‥」 keeps the readings of every row',async()=>{
 for(const br of ['\n','\r\n']){
  const text=['あァ‥‥それにしても‥‥','コのそよ風と日の光‥‥','なんと心地良い‥‥'].join(br),tokens=await whole(text),chars=[...text];
  const read=annotations(text,tokens).map(a=>[chars.slice(a.start,a.end).join(''),a.reading]);
  assert.deepEqual(read,[['風','かぜ'],['日','ひ'],['光','ひかり'],['心地良','ここちよ']]);
  assert.equal(tokens.map(t=>t.surface).join(''),text,'every character of the line comes back once');
  assert.ok(tokens.every(t=>t.end>=t.start&&chars.slice(t.start,t.end).join('')===t.surface),'and where it stands');
 }
});

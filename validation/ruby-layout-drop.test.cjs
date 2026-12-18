// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 live test (owner, 素晴らしき日々～不連続存在～ (美好的每一天～不连续的存在～)): a whole line lost its readings. The line
   ran past the cover frame on its right, so the last reading had no room; readings on the reader layer never shrink there
   (gal.js measureRuby, minFont 1e9), and the layout dropped the line's lowest-priority reading instead of the one in the way, one
   after another, until every reading in front of it was gone. What a player sees: each word keeps its reading unless that very
   reading has no room. */
const test=require('node:test'),assert=require('node:assert/strict');
const {layout}=require('../web/reader/modules/ruby-layout.js');

/* one row of words 40 px apart, each reading 24 px wide over a 30 px word; the room ends at 300 px */
const row=(words,limitRight=300)=>words.map(([reading,priority],i)=>({reading,priority,top:100,left:20+i*40,right:50+i*40,width:24,font:12,limitLeft:0,limitRight}));

test('a reading past the edge of the room is the only one dropped; the others keep theirs',()=>{
 /* 重く 真っ青 空 覆 被 … 私達 見せて: the last word, with the most characters, reaches past 300 px */
 const items=row([['おも',1],['まっさお',2],['そら',1],['おお',1],['かぶ',1],['わたし',2],['み',3]],300);
 items[6].left=280;items[6].right=310;
 const shown=layout(items,{minFont:1e9}).map(i=>i.visible);
 assert.deepEqual(shown,[true,true,true,true,true,true,false],'only the reading with no room goes');
});

test('two readings that overlap: one of those two goes, not a reading elsewhere on the line',()=>{
 const items=row([['ひと',1],['ふた',1],['みっつ',3],['よっつ',3]],1000);
 /* the last two words touch: their readings overlap */
 items[3].left=items[2].left+10;items[3].right=items[2].right+10;
 const shown=layout(items,{minFont:1e9}).map(i=>i.visible);
 assert.deepEqual(shown.slice(0,2),[true,true],'the first two keep their readings');
 assert.equal(shown.slice(2).filter(Boolean).length,1,'one of the two overlapping readings stays');
});

test('with room to shrink, readings still shrink together before any is dropped',()=>{
 const items=row([['おも',1],['まっさお',2],['み',3]],1000);
 items[2].left=items[1].left+12;items[2].right=items[1].right+12;
 const out=layout(items,{minFont:4});
 assert.ok(out.every(i=>i.visible),'nothing dropped');
 assert.equal(new Set(out.map(i=>i.font)).size,1,'one size for the line');
 assert.ok(out[0].font<12,'shrunk');
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, page turns in the cloud runs: the reader keeps the old sentence until the next one is there when it knows that the player has gone on.
   The bridge's poll (readerInput) told that up to 370 ms late; the mouse hook's own word (hostFrame, native/ReaderPointerGate.cs GameClick) goes to the
   reader page at once, for the left button and for a press the game got. What the page does with it: advance-no-blink.test.cjs */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Reader}=require('../services/reader.cjs');

test('a left press the game got is told to the reader page at once; no other one is',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-press-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.mkdirSync(path.join(root,'logs'));
 const told=m=>{const sent=[],reader=Object.assign(Object.create(Reader.prototype),{root,active:()=>true,gal:{hooks:{}},emit:(name,e)=>sent.push([name,e])});reader.event({type:'hostFrame',gameX:9,gameY:9,...m});return sent;};
 assert.deepEqual(told({pointer:'down',button:0,isolated:false,dismissLookup:false}),[['reader-event',{type:'gamePress'}]]);
 assert.deepEqual(told({pointer:'up',button:0,isolated:false,dismissLookup:false}),[],'the release');
 assert.deepEqual(told({pointer:'down',button:1,isolated:false,dismissLookup:false}),[],'the right button');
 assert.deepEqual(told({pointer:'down',button:0,isolated:true}),[],'a press on MeguLit\'s own text');
 assert.deepEqual(told({pointer:'down',button:0,isolated:false,dismissLookup:true}).map(s=>s[1].method),['closeLocalSelection'],'the press that closes the word card');
 assert.deepEqual(told({pointerHook:true}),[]);
});

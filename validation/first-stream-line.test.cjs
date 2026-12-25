// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 うたわれるもの (utawarerumono hook, read only): the first line 「ゥ‥‥ア‥‥‥」 never chose the stream, on no start, and a
   line of pauses came out as one 「‥」. The rules of the bridge run in HookBridge --self-test (FirstReadSelfTest,
   --source-frame-self-test); here: the reader's side of a line of pauses, and that the bridge asks its rules. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {RepeatNormalizer}=require('../core/repeat-normalizer.cjs'),{DoubleLine}=require('../core/double-line.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('a line of pauses or dashes is shown as long as it is written',()=>{
 for(const line of ['‥‥‥‥‥‥‥‥','‥‥‥‥‥‥‥‥‥‥‥‥','――――――――――――','！？！？！？！？']){
  assert.equal(new RepeatNormalizer().normalize('s',line),line);
  assert.equal(new DoubleLine(()=>0).fix('s',line,line.slice(0,line.length/2)).text,line);}
});

test('lines of pauses teach nothing: a line that says a word twice after them stays whole',()=>{
 const n=new RepeatNormalizer(),d=new DoubleLine(()=>0);
 for(let i=0;i<4;i++){n.normalize('s','‥‥‥‥');d.fix('s','‥‥‥‥','');}
 assert.equal(n.normalize('s','はい。はい。'),'はい。はい。');assert.equal(d.fix('s','はい。はい。','').text,'はい。はい。');
});

test('a stream that draws every line twice still has its line of pauses folded',()=>{
 const d=new DoubleLine(()=>0);d.fix('s','そうだ。そうだ。','そうだ。');
 assert.equal(d.fix('s','……。……。','').text,'……。');
});

test('HookBridge: the read-only stream is remembered, read before the game connects and asked for the first line',()=>{
 const src=read('native/HookBridge.cs');
 assert.match(src,/if\(Selected==""&&\(RememberedRead\(c,text\)\|\|ProfileFirstSentence&&ShortSpoken\(text\)\)\)return true;/);
 assert.ok(src.lastIndexOf('LoadReadMemory();')<src.indexOf('Luna_ConnectProcess(Pid);Emit('));
 assert.match(src,/if\(DialogueLike\(text\)\)RememberRead\(\);/);
 assert.match(src,/if\(!FirstReadSelfTest\(\)\)\{/);
});

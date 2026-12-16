// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* KAG scripts name the speaker on a label line of its own (【名前】) before the speech. The label used to be kept as a line
   (a fake dialogue line) and the speech had no speaker; now the label is the speech's who, like NeXAS (speaker-colors.test.cjs). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const scenes=require('../services/original-engines/scenes.cjs'),original=require('../services/original-text.cjs');
const tmp=(t,name)=>{const r=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),name));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;};
const KS=['*start|','@bg storage=room','【隼人】','「もう、大丈夫','なのか？」[p]','　窓の外は雨だ。[p]','@voice storage=ao0001','【葵】','「行くぞ」[p]','【葵】','「ここで[r]','待ってて」[p]','　そう言って、葵は出ていった。[p]',''].join('\r\n');

test('KiriKiri .ks: an inline speaker belongs to who, with voice and ruby on the dialogue',()=>{
 const scene=scenes.parseKs(Buffer.from("@voice storage=ao0001\n【葵】　「[明日'あした]ね」[p]\n【注意】雨天中止。[p]"));
 assert.deepEqual(scene.lines,['「明日ね」','【注意】雨天中止。']);
 assert.deepEqual(scene.who,['葵','']);
 assert.deepEqual(scene.ruby,[[['明日','あした']],null]);
 assert.deepEqual(scene.voices,['ao0001',null]);
});

test('KiriKiri .ks: a label line is no line; who names the speech after it and the lines of the same message',()=>{
 const r=scenes.parseKs(Buffer.from(KS));
 assert.deepEqual(r.lines,['「もう、大丈夫','なのか？」','窓の外は雨だ。','「行くぞ」','「ここで','待ってて」','そう言って、葵は出ていった。']);
 assert.deepEqual(r.who,['隼人','隼人','','葵','葵','葵','']);
 assert.deepEqual(r.voices,[null,null,null,'ao0001',null,null,null],'the voice still goes to the speech after the label');
 assert.equal(scenes.parseKs(Buffer.from('　窓の外は雨だ。[p]\r\n')).who,undefined,'a script without labels stores nothing');
 const unclosed=scenes.parseKs(Buffer.from(['【隼人】','「閉じ忘れた台詞[p]','　雨が降る。[p]'].join('\r\n')));
 assert.deepEqual(unclosed.who,['隼人',''],'a 「 never closed does not carry the speaker past [p] into narration');
});

test('KiriKiri .ks: the script index keeps the speakers and the provider gives them with a resolved line',t=>{
 const root=tmp(t,'ks-who-'),dir=path.join(root,'game');fs.mkdirSync(dir,{recursive:true});
 const executable=path.join(dir,'Game.exe');fs.writeFileSync(executable,'MZ');fs.writeFileSync(path.join(dir,'first.ks'),Buffer.from(KS));
 const state=original.scanRunning(root,'1',executable);assert.equal(state.runtime?.engine,'kirikiri');
 assert.deepEqual(JSON.parse(fs.readFileSync(state.runtime.index,'utf8')).who,['隼人','隼人','','葵','葵','葵','']);
 const p=original.provider(root,executable,{id:'1'});assert.ok(p);
 assert.equal(p.resolve('「行くぞ」')?.speaker,'葵');
 assert.equal(p.resolve('窓の外は雨だ。')?.speaker,undefined,'narration has no speaker');
});

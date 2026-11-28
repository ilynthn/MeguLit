// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
/* SoftPal scripts name the speaker of each message. The name used to be pushed as a line of its own (a fake dialogue
   line that also lost who speaks); now it is the parallel who array, like NeXAS (speaker-colors.test.cjs). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures.cjs'),softpal=require('../services/original-engines/softpal.cjs'),original=require('../services/original-text.cjs');
const tmp=(t,name)=>{const r=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),name));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;};
const SCRIPT=[{kind:'say',name:'満琉',text:'「お前、試しただろ」'},{kind:'say',text:'窓の外は雨だ。'},{kind:'say',name:'葵',text:'「行くぞ」'},{kind:'choice',text:'学園へ行く'}];

test('SoftPal: the speaker is not a line of its own; who gives each line its speaker, narration and choices have none',()=>{
 const a=F.softpalPair(SCRIPT),r=softpal.parse(Buffer.concat([a.src,softpal.JOIN,a.text]));
 assert.deepEqual(r.lines,['「お前、試しただろ」','窓の外は雨だ。','「行くぞ」','学園へ行く']);
 assert.deepEqual(r.who,['満琉','','葵','']);
 const plain=F.softpalPair([{kind:'say',text:'窓の外は雨だ。'}]);
 assert.equal(softpal.parse(Buffer.concat([plain.src,softpal.JOIN,plain.text])).who,undefined,'a script without speakers stores nothing');
});

test('SoftPal: the script index keeps the speakers and the provider gives them with a resolved line',t=>{
 const root=tmp(t,'softpal-who-'),dir=path.join(root,'game');fs.mkdirSync(dir,{recursive:true});
 const executable=path.join(dir,'Game.exe');fs.writeFileSync(executable,'MZ');fs.mkdirSync(path.join(dir,'dll'));fs.writeFileSync(path.join(dir,'dll','PAL.dll'),'x');
 const a=F.softpalPair(SCRIPT);fs.writeFileSync(path.join(dir,'data.pac'),F.softpalPac({'SCRIPT.SRC':a.src,'TEXT.DAT':a.text}));
 const state=original.scanRunning(root,'1',executable);assert.equal(state.runtime?.engine,'softpal');
 assert.deepEqual(JSON.parse(fs.readFileSync(state.runtime.index,'utf8')).who,['満琉','','葵','']);
 const p=original.provider(root,executable,{id:'1'});assert.ok(p);
 assert.equal(p.resolve('「お前、試しただろ」')?.speaker,'満琉');
 assert.equal(p.resolve('「行くぞ」')?.speaker,'葵');
 assert.equal(p.resolve('窓の外は雨だ。')?.speaker,undefined,'narration has no speaker');
});

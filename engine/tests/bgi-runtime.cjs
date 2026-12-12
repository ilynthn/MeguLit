// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const {profileFor} = require('../../core/profiles/index.cjs');
const {HookNative} = require('../../core/hook-native.cjs');
const {bind} = require('../../services/script-model.cjs');
const {executable} = require('../../services/original-engines/rust-reader.cjs');

// Original code and string offsets in aiy00060, SHA-256
// 5a2e135ef62e6f4ce5ab2281afae1a3ade0c4666aa2391932cb8a5e2092a5e80.
// Three short message sites, their callable voice wrapper and one two-way choice.
// Unrelated instructions, debug source paths and string-pool entries are zeroed.
async function replay() {
  const profile=profileFor({engine:'Ethornell'});
  assert.equal(profile.source.scriptSemantics,true);
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bgi-model-'));
  try {
    const native=path.join(root,'native'), game=path.join(root,'trial'), exe=path.join(game,'BGI.exe');
    fs.mkdirSync(native);fs.mkdirSync(game);
    fs.copyFileSync(process.env.TEST_ENGINE,executable(root));
    const data=require('node:zlib').gunzipSync(fs.readFileSync(path.join(__dirname,'bgi-eustia.gz')));
    const header=Buffer.alloc(48);
    header.write('PackFile    ');header.writeUInt32LE(1,12);header.write('aiy00060',16);header.writeUInt32LE(data.length,36);
    fs.writeFileSync(path.join(game,'data01000.arc'),Buffer.concat([header,data]));
    const hook=new HookNative({native,hook:root,logs:root},()=>{},()=>{});
    clearInterval(hook.timer);hook.trace=()=>{};
    await bind(hook,root,exe,profile,true);
    const text='「んん～、よく寝ました」';
    hook.emitSource(text,'live','BGI',1);
    assert.equal(hook.state.hookScriptFields?.voice,'aiy010000710');
    assert.equal(hook.state.hookScriptFields.read,'unknown');
    assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[text,'dialogue','少女']);
    assert.equal(hook.scriptSync.observe(text).voice,'aiy010000710');
    assert.equal(hook.scriptSync.observe('少女').kind,'speaker-name');
    assert.equal(hook.scriptSync.observe('少女が目を覚ましたのは、昼前だった。').kind,'narration');
    const ruby=hook.scriptSync.observe('訝しみつつも穏やかな笑顔で応じた。');
    assert.deepEqual(ruby.readings,[{start:0,end:1,reading:'いぶか'}]);
    assert.ok(hook.state.hookScriptId.startsWith('aiy00060@'));
    assert.deepEqual(hook.scriptSync.choiceGroup(['機嫌を取る']).options.map(o=>o.text),['機嫌を取る','機嫌を取らない']);
    assert.equal(hook.semanticTranslation('aiy010000710'),false);
    fs.writeFileSync(path.join(game,'aiy00060'),data);
    for(const slug of ['subahibi','aiyoku-no-eustia']){
      const seed=require('../../The Seed/bgi/'+slug+'/game.json');
      const previous=profileFor({engine:'BGI',exe,exeSha256:seed.builds[0],title:seed.match.titles[0]});
      assert.equal(previous.gameKey,slug);
      await bind(hook,root,exe,previous);
      assert.equal(hook.scriptSync,null);
      hook.emitSource('差し替えた場面','live','BGI',2);
      assert.equal(hook.state.hookSource,'差し替えた場面');
    }
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
// The retail release of the same work: its voice routine checks the voice switches first and plays its last parameter (frame
// 0x20, the string at 0x1c) about sixty words in; the trial's routine above has one parameter. The words are the routine's
// own instructions (debug-line markers left out); the three strings are the first voiced line of aiy00060.
async function retailVoice() {
  const profile=profileFor({engine:'Ethornell'});
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bgi-retail-'));
  try {
    const native=path.join(root,'native'), game=path.join(root,'retail'), exe=path.join(game,'BGI.exe');
    fs.mkdirSync(native);fs.mkdirSync(game);
    fs.copyFileSync(process.env.TEST_ENGINE,executable(root));
    const routine=[0x10,0,0x20,0x20,0x11, 2,0x1c,0xa,2,1,0xfff0,0x1e, 2,8,2,0x18,9,2, 0,2,0,3,2,0x1c,8,2,2,8,8,2,0x99,
      2,4,2,8,8,2,0xa8,9,2, 0,0x80,2,0x1c,8,2,0,0,0x1a8, 0x1f,0x10,0,0x20,0x21,0x11,0x1b];
    const voice=Buffer.from('aiy010000710\0','latin1');
    const name=Buffer.from([0x8f,0xad,0x8f,0x97,0]);                                   // 少女
    const text=Buffer.from([0x81,0x75,0x82,0xf1,0x82,0xf1,0x81,0x60,0x81,0x41,0x82,0xe6,0x82,0xad,0x90,0x51,0x82,0xdc,0x82,0xb5,0x82,0xbd,0x81,0x76,0]); // 「んん～、よく寝ました」
    const site=routine.length*4, pool=site+11*4, v=pool, n=v+voice.length, t=n+name.length;
    const code=Buffer.alloc(pool);
    [...routine, 3,v,1,0,0x1a, 3,n,3,t,0x140, 0x1f].forEach((w,i)=>code.writeUInt32LE(w,i*4));
    const head=Buffer.alloc(32);head.write('BurikoCompiledScriptVer1.00');head.writeUInt32LE(4,28);
    const data=Buffer.concat([head,code,voice,name,text]);
    const header=Buffer.alloc(48);
    header.write('PackFile    ');header.writeUInt32LE(1,12);header.write('aiy00060',16);header.writeUInt32LE(data.length,36);
    fs.writeFileSync(path.join(game,'data01000.arc'),Buffer.concat([header,data]));
    const hook=new HookNative({native,hook:root,logs:root},()=>{},()=>{});
    clearInterval(hook.timer);hook.trace=()=>{};
    await bind(hook,root,exe,profile,true);
    const line=hook.scriptSync.observe('「んん～、よく寝ました」');
    assert.equal(line.kind,'dialogue');
    assert.equal(line.voice,'aiy010000710','the retail voice routine: the line keeps the voice played before it');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
}
replay().then(retailVoice).catch(e=>{console.error(e);process.exitCode=1;});

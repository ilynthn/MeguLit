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
replay().catch(e=>{console.error(e);process.exitCode=1;});

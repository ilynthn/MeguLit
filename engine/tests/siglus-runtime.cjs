// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const os = require('node:os'), zlib = require('node:zlib');
const {profileFor} = require('../../core/profiles/index.cjs');
const {HookNative} = require('../../core/hook-native.cjs');
const {bind} = require('../../services/script-model.cjs');
const bridge = require('../../services/original-engines/rust-reader.cjs');

// 銀色、遥か（银色遥远）: compiled opcode excerpts from two scenes, with their original string
// IDs, read flags and source lines. Omitted code is padding. Each fixture records its full DAT hash.
async function run() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'siglus-replay-'));
  try {
    const native = path.join(root,'native');
    fs.mkdirSync(native);
    fs.copyFileSync(process.env.TEST_ENGINE, bridge.executable(root));
    const hook = new HookNative({native,hook:root,logs:root},()=>{},()=>{});
    clearInterval(hook.timer); hook.trace = ()=>{};
    const profile=profileFor({engine:'SiglusEngine'});
    assert.equal(profile.source.scriptSemantics,true);
    const fixture=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'siglus-ginharu.gz'))));
    const records=bridge.extract(root,(work,out)=>{
      const fields = [Buffer.from(JSON.stringify({names:{},colors:{}}))];
      for(const sc of fixture) fields.push(Buffer.from(sc.name),Buffer.from(sc.dat,'base64'),Buffer.from(sc.source));
      const input=path.join(work,'scenes.bin');
      fs.writeFileSync(input,Buffer.concat(fields.flatMap(b=>{const n=Buffer.alloc(4);n.writeUInt32LE(b.length);return [n,b];})));
      return ['parse','siglus',input,out];
    });
    hook.setScriptModel(records);
    const line='「…それで、遅刻してしまったというわけか」';
    hook.emitSource(line,'live','SiglusEngine',1);
    assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker],[line,'dialogue','体育教師']);
    assert.equal(hook.scriptSync.observe(line).voice,'110200022');
    assert.ok(hook.state.hookScriptId.startsWith(fixture[0].name+'#'));
    assert.equal(hook.scriptSync.observe('体育教師').kind,'speaker-name');
    assert.equal(hook.scriptSync.observe('…入学式には、ぎりぎり間に合った。').kind,'narration');
    assert.equal(hook.semanticTranslation('選択肢（挨拶する，様子を見る）'),false);
    assert.deepEqual(hook.scriptSync.choiceGroup(['様子を見る']).options.map(o=>o.text),['挨拶する','様子を見る']);
    const ruby=records.flatMap(s=>s.records).find(r=>r.readings?.some(v=>v.reading==='ゆづき'));
    assert.ok(ruby);
    const span=ruby.readings.find(v=>v.reading==='ゆづき');
    assert.equal(ruby.text.slice(span.start,span.end),'雪月');
    // Both existing Seeds can use a localized message database. Source binding must yield to it.
    fs.mkdirSync(path.join(root,'dat'));
    const dbs=require('../../validation/helpers/siglus-dbs-table.cjs');
    fs.writeFileSync(path.join(root,'dat','text00.dbs'),dbs([['【体育教師】',line,line,20]],[50,0,2,500]));
    fs.writeFileSync(path.join(root,'Scene.pck'),Buffer.alloc(92));
    for(const slug of ['clannad','summer-pockets']) {
      const seed=require('../../The Seed/siglus/'+slug+'/game.json');
      const exe=path.join(root,'SiglusEngine_Steam.exe');
      const previous=profileFor({engine:'siglus',exe,exeSha256:seed.builds[0],title:seed.match?.titles?.[0]});
      assert.equal(previous.gameKey,slug);
      await bind(hook,root,exe,previous,true);
      assert.equal(hook.scriptSync,null);
      assert.equal(hook.semanticTranslation(line),true);
      hook.emitSource(line,'live','SiglusEngine',2);
      assert.equal(hook.state.hookSource,line);
    }
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

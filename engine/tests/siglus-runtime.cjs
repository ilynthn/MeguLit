// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const os = require('node:os'), zlib = require('node:zlib');
const test = require('node:test');
const {profileFor} = require('../../core/profiles/index.cjs');
const {HookNative} = require('../../core/hook-native.cjs');
const {bind} = require('../../services/script-model.cjs');
const bridge = require('../../services/original-engines/rust-reader.cjs');

// 銀色、遥か（银色遥远）: compiled opcode excerpts with their original string
// IDs, read flags and source lines. Omitted code is padding. Each fixture records its full DAT hash.
function extract(root, scenes) {
  return bridge.extract(root,(work,out)=>{
    const fields = [Buffer.from(JSON.stringify({names:{},colors:{}}))];
    for(const sc of scenes) fields.push(Buffer.from(sc.name),Buffer.from(sc.dat,'base64'),Buffer.from(sc.source));
    const input=path.join(work,'scenes.bin');
    fs.writeFileSync(input,Buffer.concat(fields.flatMap(b=>{const n=Buffer.alloc(4);n.writeUInt32LE(b.length);return [n,b];})));
    return ['parse','siglus',input,out];
  });
}

test('Siglus compiled scenes reach the reader',async t=>{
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
    const records=extract(root,fixture);
    hook.setScriptModel(records);
    const line='「…それで、遅刻してしまったというわけか」';
    await t.test('an IF-dispatched menu keeps its real buttons and scene text',()=>{
      const body='空欄があります。';
      hook.emitSource(body,'live','SiglusEngine',1);
      assert.equal(hook.state.hookScriptFields?.kind,'narration');
      assert.equal(hook.state.hookScriptFields.read,'unknown');
      assert.equal(hook.state.hookSource,body);
      assert.equal(hook.state.hookSourceKind,'narration');
      assert.ok(hook.state.hookScriptId.startsWith('_00name_cng.dat#'));
      const choice=hook.scriptSync.choiceGroup(['名前を書きなおす']);
      assert.deepEqual(choice?.options.map(o=>[o.text,o.target]),[['これでＯＫ',undefined],['名前を書きなおす','#name_chg']]);
      assert.equal(hook.scriptSync.choiceGroup(['■位置ずらし用■']),null);
      assert.equal(hook.semanticTranslation(body),true);
    });
    await t.test('a standalone KOE survives the name opcode',()=>{
      const original=fixture[0];
      // Keep the trial's exact compiled bytes and read flags. Move only the source
      // annotation onto the preceding blank line so the body cannot restore voice.
      const source=original.source.replace(/\n([ \t]*\r?\n)(KOE\(110200022,061\))【体育教師】/,'\n$2$1【体育教師】');
      assert.notEqual(source,original.source);
      hook.setScriptModel(extract(root,[{...original,source}]));
      try {
        hook.emitSource(line,'live','SiglusEngine',2);
        assert.equal(hook.state.hookSpeaker,'体育教師');
        assert.equal(hook.scriptSync.observe(hook.state.hookSource).voice,'110200022');
        assert.equal(hook.scriptSync.observe('「…はい、すみません…」').voice,undefined);
      } finally {hook.setScriptModel(records);}
    });
    await t.test('a name-prefixed hook line resolves to the same authored position',()=>{
      const prefixed='【体育教師】'+line;
      const expected=hook.scriptSync.observe(line);
      assert.equal(hook.semanticTranslation(prefixed),true);
      hook.emitSource(prefixed,'live','SiglusEngine',3);
      assert.deepEqual([hook.state.hookSource,hook.state.hookSourceKind,hook.state.hookSpeaker,
        hook.state.hookScriptId],[line,'dialogue','体育教師',expected.id]);
      assert.equal(hook.scriptSync.observe(prefixed).id,expected.id);
      assert.equal(hook.semanticTranslation('体育教師'),false);
    });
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
});

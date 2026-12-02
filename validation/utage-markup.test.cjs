// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 星空鉄道とシロの旅（星空列车与白的旅行）, test pack combined-1201a: the reader showed 「旅の前の日<dash=2>。」 and the
   translation carried the tag too. Utage's <dash=N> is a dash N characters long; its display-only tags go. Replayed from an Utage
   scenario book (the real reader, services/original-engines/utage.cjs) through the game's profile and HookNative, on the IL2CPP
   setter path of this game and on the TextMeshPro setter path of 制服カノジョ３（制服女友3）, the other Utage game. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const P = require('../core/profiles/index.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {replay} = require('./helpers/hook-replay.cjs');
const {serializedFile, monoBook} = require('./helpers/utage-book.cjs');

const HOSHIZORA = {exe:'D:/games/hoshizora/星空列车与白的旅行.exe', exeSha256:'515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9', engine:'unity'};
const SEIFUKU3 = {exe:'D:/games/seifuku3/SEIFUKU3.exe', exeSha256:'6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf', engine:'unity'};
const TMP = 'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY';
const LINE = '旅の前の日<dash=2>。', SHOWN = '旅の前の日――。', ZH = '旅行的前一天――。';

function scenes(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'utage-markup-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const data = path.join(root, 'game', 'Demo_Data');
  fs.mkdirSync(path.join(data, 'Managed'), {recursive:true});
  fs.writeFileSync(path.join(data, 'Managed', 'Utage.dll'), '');
  fs.writeFileSync(path.join(data, 'resources.assets'), serializedFile([monoBook('story.book', [['Scene', [
    ['Command','Arg1','Japanese','SC'],
    ['','',LINE,'旅行的前一天<dash=2>。'],
    ['','','<speed=2>ゆっくり</speed>、<em>ここ</em>まで来た。','慢慢地来到了这里。'],
  ]]])]));
  return require('../services/original-engines/utage.cjs').semanticScenes(path.dirname(data));
}

test('星空鉄道とシロの旅: the scenario row is the line Utage shows, its Chinese the same', t => {
  const rows = scenes(t).flatMap(s => s.records);
  assert.deepEqual(rows.map(r => [r.text, r.langs?.['zh-Hans']]), [[SHOWN, ZH], ['ゆっくり、ここまで来た。', '慢慢地来到了这里。']]);
});

test('星空鉄道とシロの旅: the IL2CPP setter line reaches the reader as 「旅の前の日――。」 and pairs with the game Chinese', async t => {
  const I = require('../core/unity-il2cpp-source.cjs');
  const OWNER = {pid:process.pid, started:'638000000000000000'}, SCOPE = 'a'.repeat(32);
  const packet = (seq, text, kind='full') => I.PREFIX + [SCOPE, seq, OWNER.pid, OWNER.started, kind === 'hello' ? '0' : 'abc', kind, Buffer.from(text).toString('base64')].join('\t');
  const events = [];
  const h = new HookNative({native:__dirname, hook:__dirname, logs:'Z:/no-fixture-log'}, m => events.push(m), () => {}, Date.now);
  clearInterval(h.timer); t.after(() => h.stop()); h.trace = () => {}; h.send = () => {};
  h.setProfile(P.profileFor(HOSHIZORA));
  h.setScriptModel(scenes(t));
  const s = new I.UnityIl2CppSource({scope:SCOPE, canUse:() => true, onSource:m => h.source(m, 'Unity IL2CPP setter'), holdMs:40, quickHoldMs:20});
  t.after(() => s.stop());
  h.target = OWNER; h.textPath = {blockIl2CppSource:(m, o) => s.block(m, o)};
  s.accept(packet(1, '', 'hello'));
  s.accept(packet(2, LINE));
  for (let n = 0; n < 50 && !events.some(e => e.hookSource); n++) await new Promise(r => setTimeout(r, 10));
  const shown = events.filter(e => typeof e.hookSource === 'string' && e.hookSource).map(e => e.hookSource);
  assert.deepEqual(shown, [SHOWN]);
  assert.equal(h.scriptSync.find(SHOWN)?.row?.langs?.['zh-Hans'], ZH);
  assert.equal(h.semanticTranslation(SHOWN, false, true), true, 'the line is the script line, so its translation is the game Chinese');
});

test('制服カノジョ３: the TextMeshPro setter path of the same engine reads the same tags', () => {
  const text = '<speed=2>ゆっくり</speed>、<em>ここ</em>まで来た<dash=3>';
  const {events} = replay([{t:1000, m:{type:'hookSource', text, sourceName:'TMP_Text', sourceCode:TMP}}], {name:'SEIFUKU3.exe', profile:P.profileFor(SEIFUKU3)});
  assert.deepEqual(events.filter(e => typeof e?.hookSource === 'string' && e.hookSource).map(e => e.hookSource), ['ゆっくり、ここまで来た―――']);
});

test('other engines keep their hook text as it was', () => {
  assert.equal(P.profileFor({}).source.utageMarkup, false);
  for (const e of ['unity', 'kirikiri', 'artemis']) assert.equal(P.profileFor({engine:e, exe:'D:/x/other.exe'}).source.utageMarkup, false, e);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const scenes = require('../services/original-engines/scenes.cjs');
const pairing = require('../tools/megulit-adapter/pairing.cjs');
const {capabilities} = require('../tools/megulit-adapter/engines.cjs');
const {plan} = require('../tools/megulit-adapter/plan.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

function outputLine(ja, zh) {
  function str(text) {
    const bytes = Buffer.from(text);
    assert.ok(bytes.length < 128);
    return Buffer.concat([Buffer.from([3, 0, bytes.length]), bytes]);
  }
  const operation = Buffer.concat([
    Buffer.from([2, 0, 16, 0, 1, 0]), str(ja),
    Buffer.from([1, 0]), str(zh), Buffer.from([2, 0, 0, 0, 0, 0]),
  ]);
  const header = Buffer.alloc(24);
  header.write('MGSC');
  header.writeInt32LE(1, 4);
  header.writeInt32LE(1, 12);
  header.writeInt32LE(operation.length, 16);
  return Buffer.concat([header, operation]);
}

test('Higurashi reads installed bilingual MGSC before mod and stock text, without duplicate scenes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'higurashi-compiled-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  function put(relative, body) {
    const file = path.join(dir, 'Game_Data', 'StreamingAssets', relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, body);
  }
  const line = ja => `OutputLine(NULL, "${ja}", NULL, "English", Line_Normal);`;
  put('Scripts/chapter.txt', line('旧版です'));
  put('Update/chapter.txt', line('更新版です'));
  put('CompiledUpdateScripts/chapter.mg', outputLine('更新版です', 'English'));
  put('CompiledChineseScripts/Chapter.mg', outputLine('日文です', '这是简体中文'));
  put('Scripts/stock.txt', line('元の台詞です'));
  put('CompiledUpdateScripts/extra.mg', outputLine('前の更新です', 'English'));
  put('Update/extra.txt', line('追加の台詞です'));
  fs.utimesSync(path.join(dir, 'Game_Data/StreamingAssets/CompiledUpdateScripts/extra.mg'), 1, 1);

  const read = scenes.read('higurashi', dir);
  assert.deepEqual(read.map(scene => scene.lines), [['日文です'], ['追加の台詞です'], ['元の台詞です']]);
  const patched = scenes.ENGINES.higurashi.patchLines(read);
  assert.deepEqual(patched[0].lines, ['这是简体中文']);
  assert.deepEqual(patched[1].lines, ['追加の台詞です']);
  assert.deepEqual(pairing.chineseHints(dir, 'Game.exe'), ['Higurashi CompiledChineseScripts']);
});

test('the adapter limits legacy Unity hiding to the Higurashi reader', () => {
  const caps = capabilities('unity');
  const probe = {step: 'ok', japaneseLines: 40, lines: 40};
  assert.equal(plan({caps, probe: {...probe, detected: 'higurashi'}}).hide.kind, 'engine');
  assert.equal(plan({caps, probe: {...probe, detected: 'naninovel'}}).hide.kind, 'generic');
});

test('the shared VNDB work does not mix up the two Higurashi chapters', () => {
  const common = {engine: 'unity', vndb: 'v67'};
  const first = profileFor({...common, exe: 'HigurashiEp01.exe', steamAppId: '310360'});
  const second = profileFor({...common, exe: 'HigurashiEp02.exe', steamAppId: '410890'});
  assert.equal(first.gameKey, 'higurashi-hou-ch1-onikakushi');
  assert.equal(second.gameKey, 'higurashi-hou-ch2-watanagashi');
  assert.equal(second.seedStatus, 'skeleton');
});

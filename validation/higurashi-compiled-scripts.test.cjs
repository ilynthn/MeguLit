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
const {suggest} = require('../tools/megulit-adapter/craft.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

function stringBytes(text) {
  const bytes = Buffer.from(text);
  const length = [];
  let rest = bytes.length;
  while (rest >= 128) {
    length.push((rest & 127) | 128);
    rest >>>= 7;
  }
  length.push(rest);
  return Buffer.concat([Buffer.from(length), bytes]);
}
const literal = text => Buffer.concat([Buffer.from([3, 0]), stringBytes(text)]);
const mode = Buffer.from([2, 0, 0, 0, 0, 0]);

function mgsc(operation) {
  const header = Buffer.alloc(20);
  header.write('MGSC');
  header.writeInt32LE(1, 4);
  header.writeInt32LE(1, 8);
  header.writeInt32LE(1, 12);
  header.writeInt32LE(operation.length, 16);
  return Buffer.concat([header, stringBytes('main'), Buffer.alloc(8), operation]);
}
function outputLine(ja, zh, opcode = 16) {
  const command = Buffer.from([2, 0, opcode, 0, 1, 0]);
  return mgsc(Buffer.concat([command, literal(ja), Buffer.from([1, 0]), literal(zh), mode]));
}

test('newer Higurashi MGSC uses the same bilingual arguments with opcode 17', () => {
  const engine = scenes.ENGINES.higurashi;
  const late = engine.parse(outputLine('新しい章の台詞です', '新章节的台词', 17));
  assert.deepEqual(late.lines, ['新しい章の台詞です']);
  assert.deepEqual(late.zh, ['新章节的台词']);
  // The older opcode 17 is OutputLineAll, whose third argument is the integer mode.
  const oneLanguage = mgsc(Buffer.concat([Buffer.from([2, 0, 17, 0, 1, 0]), literal('片方の台詞です'), mode]));
  assert.deepEqual(engine.parse(oneLanguage).lines, []);
});

test('Higurashi update text pairs dialogue whose line mode comes from a flag', () => {
  const engine = scenes.ENGINES.higurashi;
  const script = 'OutputLine(NULL, "日本語の台詞", NULL, "这里是简体中文台词", GetGlobalFlag(GLinemodeSp));';
  const result = engine.parse(Buffer.from(script));
  assert.deepEqual(result.lines, ['日本語の台詞']);
  assert.deepEqual(result.zh, ['这里是简体中文台词']);
});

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
  const japanese = '日文です'.repeat(12);
  const chinese = '这是简体中文'.repeat(12);
  put('CompiledChineseScripts/Chapter.mg', outputLine(japanese, chinese));
  put('Scripts/stock.txt', line('元の台詞です'));
  put('CompiledUpdateScripts/extra.mg', outputLine('前の更新です', 'English'));
  put('Update/extra.txt', line('追加の台詞です'));
  fs.utimesSync(path.join(dir, 'Game_Data/StreamingAssets/CompiledUpdateScripts/extra.mg'), 1, 1);
  put('Update/kept.txt', line('以前の更新です'));
  fs.utimesSync(path.join(dir, 'Game_Data/StreamingAssets/Update/kept.txt'), 1, 1);
  put('CompiledUpdateScripts/kept.mg', outputLine('最新の更新です', 'English'));

  const read = scenes.read('higurashi', dir);
  assert.deepEqual(read.map(scene => scene.lines), [[japanese], ['追加の台詞です'], ['最新の更新です'], ['元の台詞です']]);
  assert.deepEqual(read[0].anchors, ['void main']);
  const patched = scenes.ENGINES.higurashi.patchLines(read);
  assert.deepEqual(patched[0].lines, [chinese]);
  assert.deepEqual(patched[1].lines, ['追加の台詞です']);
  assert.deepEqual(pairing.chineseHints(dir, 'Game.exe'), ['Higurashi CompiledChineseScripts']);
});

test('the adapter limits legacy Unity hiding to the Higurashi reader', () => {
  const caps = capabilities('unity');
  const probe = {step: 'ok', japaneseLines: 40, lines: 40};
  assert.equal(plan({caps, probe: {...probe, detected: 'higurashi'}}).hide.kind, 'engine');
  assert.equal(plan({caps, probe: {...probe, detected: 'naninovel'}}).hide.kind, 'generic');
});

test('an in-place Higurashi translation triggers the adapter pairing check', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'higurashi-update-patch-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const update = path.join(dir, 'Game_Data', 'StreamingAssets', 'Update');
  fs.mkdirSync(update, {recursive: true});
  const script = path.join(update, 'chapter.txt');
  const lines = other => `OutputLine(NULL, "日本語の台詞", NULL, "${other}", Line_Normal);\n`.repeat(20);
  fs.writeFileSync(script, lines('English dialogue'));
  assert.deepEqual(pairing.chineseHints(dir, 'Game.exe'), []);
  const commented = lines('这里是简体中文台词').split('\n').map(line=>'// '+line).join('\n');
  fs.writeFileSync(script, lines('English dialogue')+'\n'+commented+'\n/*\n'+lines('这里是简体中文台词')+'\n*/');
  assert.deepEqual(pairing.chineseHints(dir, 'Game.exe'), [], 'commented translations cannot select the bilingual reader');
  fs.writeFileSync(script, lines('这里是简体中文台词'));
  assert.deepEqual(pairing.chineseHints(dir, 'Game.exe'), ['Higurashi bilingual update']);
});

test('craft preserves its FreeType warning before a Unity script reader has been identified', () => {
  const study = {
    ok: true,
    engines: [],
    folder: {game: {engine: 'unity', clue: 'Naninovel runtime'}},
    unity: {backend: 'il2cpp', kits: ['Naninovel']},
    textApis: [{id: 'gdi-text'}],
    freetype: true,
    credits: [],
  };
  const result = suggest(study, capabilities('unity'));
  assert.equal(result.hide, 'engine-needed');
  assert.ok(result.notes.some(note => note.includes('FreeType')));
});

test('the shared VNDB work does not mix up the two Higurashi chapters', () => {
  const common = {engine: 'unity', vndb: 'v67'};
  const first = profileFor({...common, exe: 'HigurashiEp01.exe', steamAppId: '310360'});
  const second = profileFor({...common, exe: 'HigurashiEp02.exe', steamAppId: '410890'});
  assert.equal(first.gameKey, 'higurashi-hou-ch1-onikakushi');
  assert.equal(second.gameKey, 'higurashi-hou-ch2-watanagashi');
  assert.equal(second.seedStatus, 'skeleton');
});

test('each Higurashi chapter resolves its own Seed from its Steam app ID', () => {
  const chapters = [
    ['472870', 'higurashi-hou-ch3-tatarigoroshi'],
    ['526490', 'higurashi-hou-ch4-himatsubushi'],
    ['577480', 'higurashi-hou-ch5-meakashi'],
    ['668350', 'higurashi-hou-ch6-tsumihoroboshi'],
    ['1034940', 'higurashi-hou-ch7-minagoroshi'],
    ['1243670', 'higurashi-hou-ch8-matsuribayashi'],
    ['2491040', 'higurashi-hou-plus'],
  ];
  for (const [steamAppId, slug] of chapters) {
    const profile = profileFor({engine: 'unity', steamAppId});
    assert.equal(profile.gameKey, slug, steamAppId);
    assert.equal(profile.seedStatus, 'skeleton', steamAppId);
  }
});

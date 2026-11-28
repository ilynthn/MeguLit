// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
/* The CMVS reader pairs each line with its speaker; the script index keeps that speaker (who, parallel to lines)
   so the provider names it for a resolved line. Fixtures: the classified PS3 script of cmvs-dialogue.test.cjs. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const cmvs = require('../services/original-engines/cmvs.cjs');
const original = require('../services/original-text.cjs');
const F = {...require('./helpers/engine-fixtures.cjs'), ...require('./helpers/engine-fixtures-d.cjs')};

function script(encode, body, label = 4, command = 0x2152, returnBytes = 28, functions) {
  const code = [], strings = [], labels = Buffer.alloc((label + 1) * 4);
  let codeSize = 0, textSize = 0;
  function emit(...words) {
    const bytes = Buffer.alloc(words.length * 2);
    words.forEach((word, i) => bytes.writeUInt16LE(word & 0xffff, i * 2));
    code.push(bytes);
    codeSize += bytes.length;
    return bytes;
  }
  function push(value) {
    if (typeof value === 'number') {
      emit(0x0200, 0x0100, value, value >>> 16, 0x020f, 0x0430);
      return;
    }
    const bytes = Buffer.concat([encode(value), Buffer.from([0])]);
    emit(0x0201, 0x0120, textSize, textSize >>> 16, 0x020f, 0x0430);
    strings.push(bytes);
    textSize += bytes.length;
  }
  function message(values, id = 42, callee = label) {
    [...values, -1, 0, 0, id].forEach(push);
    emit(0x0410, callee);
  }
  function setLabel(index) { labels.writeUInt32LE(codeSize, index * 4); }
  function jump(op) {
    const bytes = op === 0x0403 || op === 0x0407 ? emit(op, 0, 0, 0, 0) : emit(op, 0, 0);
    return (offset = 0) => bytes.writeUInt32LE(codeSize + offset, bytes.length - 4);
  }
  const builder = {emit, message, push, setLabel, jump};
  body(builder);
  emit(0x0414, 0);
  setLabel(label);
  if (functions) functions(builder);
  else emit(command, 0x2153, 0x0411, returnBytes);
  const header = Buffer.alloc(0x30);
  header.write('PS2A');
  header.writeUInt32LE(label + 1, 0x10);
  header.writeUInt32LE(codeSize, 0x14);
  header.writeUInt32LE(textSize, 0x1c);
  return Buffer.concat([header, labels, ...code, ...strings]);
}

const ja = ['テスト役', '本番に備えます。', '二つ目の例です。', '次へ進みましょう。', '古い窓が開きます。',
  '青い鉛筆を置きました。', '今の頁を読みましょう。', 'ここで話は終わります。'];
const zh = ['测试角色', '为正式测试做准备。', '这是第二个例子。', '继续往下进行。', '旧窗户打开了。',
  '我放下了蓝色铅笔。', '把这一页读完。', '故事到这里结束。'];

function classified(encode, texts, label) {
  return script(encode, ({ emit, message, push }) => {
    push('data\\pack\\demo.cpz');
    push(0);
    emit(0x2011);
    push(0);
    push('「');
    push('。');
    push(1);
    emit(0x211e);
    const [speaker, first, ...rest] = texts;
    message([first + '\\t' + first, 'voice001.ogg', speaker]);
    rest.forEach((text, i) => message([text, '', ''], 43 + i));
  }, label);
}


const name = '測試役', named = '「本番に備えます。」', other = '蓮', reply = '「二つ目の例です。」', narration = '古い窓が開きます。';
const rows = [[named, 'voice001.ogg', name], [narration, '', ''], [reply, 'voice002.ogg', other]];
const scene = (encode = F.sjis, list = rows, label = 2) => script(encode, ({ emit, message, push }) => {
  push('data\pack\demo.cpz'); push(0); emit(0x2011); push(0); push('「'); push('。'); push(1); emit(0x211e);
  list.forEach((row, i) => message(row, 42 + i));
}, label);
const chinese = [['「为正式测试做准备。」', 'voice001.ogg', '测试角色'], ['旧窗户打开了。', '', ''], ['「这是第二个例子。」', 'voice002.ogg', '莲']];

test('the CMVS reader gives who parallel to lines: the speaker of each line, empty for narration', () => {
  const parsed = cmvs.parse(scene());
  const speakerOf = (who, lines, text) => who[lines.indexOf(text)];
  assert.equal(parsed.who?.length, parsed.lines.length);
  assert.equal(parsed.identityProjection.who?.length, parsed.identityProjection.lines.length);
  for (const [text, , speaker] of rows) {
    assert.equal(speakerOf(parsed.who, parsed.lines, text), speaker, text);
    assert.equal(speakerOf(parsed.identityProjection.who, parsed.identityProjection.lines, text), speaker, text);
  }
  assert.deepEqual(parsed.records.map(row => row.voice), ['voice001.ogg', '', 'voice002.ogg']);
});

test('a long speaker name is cut to 24 characters and a script without speakers stores no who', () => {
  const long = 'あ'.repeat(30);
  const cut = cmvs.parse(script(F.sjis, ({ message }) => message(['「長い名前。」', '', long]), 2));
  assert.equal(cut.who[cut.lines.indexOf('「長い名前。」')], 'あ'.repeat(24));
  const none = cmvs.parse(script(F.sjis, ({ message }) => message([narration, '', '']), 2));
  assert.equal(none.who, undefined);
});

test('the script index keeps the CMVS speakers and the provider gives them with a resolved line', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-cmvs-who-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'game'), exe = path.join(game, 'cmvs32.exe');
  F.writeTree(game, { 'cmvs32.exe': 'MZ', 'data/pack/script.cpz': F.cpz7({ 's1.ps3': scene() }), 'FileHook/s1.ps3': scene(F.gbk, chinese, 7) });
  const state = original.scanRunning(root, 'cmvs-who', exe);
  assert.equal(state.runtime?.engine, 'cmvs');
  const index = JSON.parse(fs.readFileSync(state.runtime.index, 'utf8'));
  assert.equal(index.who?.length, index.lines.length);
  assert.equal(index.who[index.lines.indexOf(chinese[0][0])], '测试角色');
  assert.equal(index.who[index.lines.indexOf(chinese[2][0])], '莲');
  const provider = original.provider(root, exe, { id: 'cmvs-who' });
  assert.ok(provider);
  assert.equal(provider.resolve(chinese[0][0])?.speaker, '测试角色');
  assert.equal(provider.resolve(chinese[2][0])?.speaker, '莲');
  assert.equal(provider.resolve(chinese[1][0])?.speaker, undefined, 'narration has no speaker');
});

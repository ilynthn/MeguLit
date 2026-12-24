// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* One damaged byte in a UTF-8 TXT, or a download that stops in the middle of a character, made the whole book
   unreadable: it was no longer strict UTF-8, so it was read as GB18030. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { decode } = require('../services/novel/parse-txt.cjs');

const JA = '桜の木の下で、彼女は静かに本を読んでいた。\n「どこへ行くの？」と私は聞いた。\n'.repeat(20);
const ZH = '春天的一天，她在樱花树下安静地看书。\n“你要去哪里？”我问道。\n'.repeat(20);
/* the bytes of a text in an encoding Node can only read */
function encode(text, label) {
  const decoder = new TextDecoder(label), table = new Map();
  for (let a = 0x81; a < 0xff; a++) for (let b = 0x40; b < 0xff; b++) {
    const c = decoder.decode(Uint8Array.of(a, b));
    if (!table.has(c)) table.set(c, [a, b]);
  }
  return Buffer.from([...text].flatMap(c => c < '\x80' ? [c.charCodeAt(0)] : table.get(c)));
}

test('a UTF-8 text with a few damaged bytes stays readable', () => {
  for (const text of [JA, ZH]) {
    const cut = Buffer.from(text + '桜').subarray(0, -1);
    assert.deepEqual(decode(cut), { encoding: 'utf-8', text: text + '\uFFFD' });
    const damaged = Buffer.concat([Buffer.from(text.slice(0, 20)), Buffer.of(0xff), Buffer.from(text.slice(20))]);
    assert.equal(decode(damaged).encoding, 'utf-8');
    assert.equal(decode(damaged).text.replace(/\uFFFD/g, ''), text);
    // one byte missing every line
    const lines = Buffer.concat(text.split('\n').filter(Boolean).map(line => Buffer.concat([Buffer.from(line).subarray(1), Buffer.from('\n')])));
    assert.equal(decode(lines).encoding, 'utf-8');
  }
});

test('GB18030 and Shift_JIS texts are still recognized, damaged or not', () => {
  for (const [text, label] of [[JA, 'shift_jis'], [ZH, 'gb18030'], [JA, 'gb18030'], ['https://example.com/book/1 '.repeat(50) + JA.slice(0, 40), 'shift_jis'], ['第一章', 'gb18030']]) {
    assert.deepEqual(decode(encode(text, label)), { encoding: label, text });
  }
  assert.equal(decode(encode(JA, 'shift_jis').subarray(0, -2)).encoding, 'shift_jis');
  // a short file name whose bytes happen to look like UTF-8
  assert.deepEqual(decode(encode('凶巴巴加班车.txt', 'gb18030')), { encoding: 'gb18030', text: '凶巴巴加班车.txt' });
  // a text with three times as many characters that look like UTF-8 as ones that do not
  assert.equal(decode(encode('巴加班车'.repeat(20), 'gb18030')).encoding, 'gb18030');
  // a longer GB18030 text added to a UTF-8 one
  const mixed = Buffer.concat([Buffer.from(JA.repeat(300)), encode(ZH, 'gb18030'), Buffer.from(encode(ZH, 'gb18030').toString('latin1').repeat(1200), 'latin1')]);
  assert.equal(decode(mixed).encoding, 'gb18030');
});

test('an imported book with a damaged byte can be read', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-damaged-txt-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const file = path.join(root, '桜.txt');
  fs.writeFileSync(file, Buffer.from(JA + '桜').subarray(0, -1));
  const { imported: [{ id }] } = await dispatch({ action: 'novel_import', paths: [file] }, { root, db });
  const chapter = JSON.parse(fs.readFileSync(path.join(root, 'data', 'novel-cache', id, '0.json'), 'utf8'));
  assert.equal(chapter.paragraphs[0], '桜の木の下で、彼女は静かに本を読んでいた。');
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {python} = require('../core/macos-reading.cjs');

test('macOS learning uses the selected interpreter, including paths with spaces', () => {
  const selected = path.resolve('Python Fixture', 'python3');
  const staged = path.resolve('runtime', 'python', 'bin', 'python3');
  const installed = file => [selected, staged].includes(file);
  assert.equal(python(path.resolve('.'), {MEGULIT_PYTHON: selected}, installed), selected);
  assert.equal(python(path.resolve('.'), {PATH: ''}, installed), staged);
  assert.throws(() => python('.', {MEGULIT_PYTHON: 'relative'}, installed), /PYTHON_UNAVAILABLE/);
  assert.throws(() => python('.', {PATH: '/usr/bin'}, file => file === '/usr/bin/python3'), /PYTHON_UNAVAILABLE/);
});

test('the native worker returns Japanese text, reading and exact source indices', {
  skip: process.env.MEGULIT_TEST_MAC_LEARNING !== '1' || process.platform !== 'darwin'
}, async t => {
  const {LocalLearning} = require('../core/learning-native.cjs');
  const layout = require('../core/layout.cjs');
  const reader = new LocalLearning(layout.config);
  t.after(() => reader.stop());
  const result = await reader.tokenize('猫が眠る');
  assert.equal(result.map(token => token.surface).join(''), '猫が眠る');
  const cat = result.find(token => token.surface === '猫');
  assert.ok(cat);
  assert.equal(require('../core/furigana.js').kana(cat.reading), 'ねこ');
  assert.deepEqual([cat.start, cat.end], [0, 1]);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {gameFrame} = require('../services/macos/capture.cjs');
const {ocr} = require('../services/cardinal/screen-ocr.cjs');
const {spawn} = require('node:child_process');

test('card preview accepts only a validated JPEG from the selected host window', async () => {
  const bytes = Buffer.from([0xff, 0xd8, 1, 2, 0xff, 0xd9]);
  const target = {owner: 7, id: 99};
  const capture = (exe, args, options, done) => {
    assert.deepEqual(args, ['capture', '7', '99']);
    done(null, bytes);
  };
  assert.equal(await gameFrame('.', target, capture), bytes.toString('base64'));
  for (const wrong of [null, {pid: 7, hwnd: 99}, {owner: 0, id: 99}, {owner: 7, id: 2**32}])
    assert.equal(await gameFrame('.', wrong, assert.fail), '');
  for (const [error, output] of [[null, Buffer.from('not an image')], [new Error('permission denied'), bytes]])
    assert.equal(await gameFrame('.', target, (_exe, _args, _options, done) => done(error, output)), '');
});

test('failed Vision invocation is distinguished from an image with no text', async () => {
  for (const [code, expected] of [[0, []], [1, null]]) {
    const spawnImpl = (_exe, args, options) => {
      assert.equal(args[0], 'ocr');
      return spawn(process.execPath, ['-e', 'process.stdout.write("[]");process.exitCode='+code], options);
    };
    assert.deepEqual(await ocr('fixture.png', {platform: 'darwin', spawnImpl}), expected);
  }
});

test('Apple Vision recognizes the Japanese fixture in original top-left pixels',
  {skip: !process.env.MEGULIT_VISION_FIXTURE}, async () => {
    const rows = await ocr(process.env.MEGULIT_VISION_FIXTURE);
    const line = rows?.find(row => row.text.replace(/\s/g, '') === '日本語の勉強');
    assert.ok(line, JSON.stringify(rows));
    assert.ok(line.x >= 45 && line.x <= 90 && line.y >= 55 && line.y <= 115, JSON.stringify(line));
    assert.ok(line.w >= 220 && line.h >= 36 && line.confidence > 0, JSON.stringify(line));
});

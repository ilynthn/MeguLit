// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* CI (wa2-movie-track.test.cjs:45): after `await gal.stop()` the test removed its folder and got ENOTEMPTY. The hook's log lines go
   through core/log-sink.cjs, which writes them asynchronously and is never waited on (a slow log drive must not hold the bridge's
   pipe, 2026-11-20), so stop() returned while hook-events.log was still being appended: the folder was emptied and written again.
   stop() now waits until the lines already queued for its log folder are written (or dropped), without making logging itself wait. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sink = require('../core/log-sink.cjs');
const { GalNative } = require('../core/gal-native.cjs');

test('settled(dir) waits for the lines queued for that folder, and only that folder', async () => {
  sink._reset();
  const writes = [];
  const io = { appendFile(file, text, done) { writes.push(file); setTimeout(() => done(null), 30); } };
  const a = path.join('A', 'logs', 'one.log'), b = path.join('B', 'logs', 'two.log');
  sink.append(a, 'x\n', {}, io); sink.append(a, 'y\n', {}, io);
  let held = true; io.appendFile = (file, text, done) => { writes.push(file); if (file !== b) setTimeout(() => done(null), 30); else io.release = () => done(null); };
  sink.append(b, 'z\n', {}, io);
  await sink.settled(path.join('A', 'logs'));
  assert.deepEqual(sink.pending(a), { queued: 0, busy: false, dropped: 0 }, 'everything queued for A is written');
  assert.equal(sink.pending(b).busy, true, 'B is still being written: A did not wait for it');
  const all = sink.settled().then(() => { held = false; });
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(held, true, 'settled() for every folder waits for B too');
  io.release(); await all;
  assert.equal(held, false);
  assert.equal(await Promise.race([sink.settled(path.join('C', 'logs')).then(() => 'now'), new Promise(r => setTimeout(() => r('late'), 50))]), 'now',
    'nothing queued: resolves at once');
});

test('gal.stop() returns after the hook log lines already queued are written: the folder can then be removed', async () => {
  sink._reset();
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'gal-stop-logs-'));
  try {
    const gal = new GalNative({ native: root, hook: root, config: root, logs: root }, 0, () => {});
    for (let i = 0; i < 400; i++) gal.hooks.trace('line ' + i + ' ' + 'x'.repeat(200));
    const file = path.join(root, 'hook-events.log');
    assert.equal(sink.pending(file).busy, true, 'the lines are still being written when stop() is called');
    await gal.stop();
    assert.deepEqual(sink.pending(file), { queued: 0, busy: false, dropped: 0 }, 'stop() waited for them');
    assert.equal(fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length, 400, 'every line reached the file');
  } finally {
    /* no retries on purpose: a write still running here is the bug */
    fs.rmSync(root, { recursive: true, force: true });
  }
});

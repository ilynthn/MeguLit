// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 (owner: 恢复日文 needs a real progress bar and an idea of how long, without locking the window). The service side:
   1. a restore asked for in the background answers at once with its job; the job reports files and bytes while it runs and
      holds the result when it ends, and the folder stays reserved (no second write, no launch) until then;
   2. putting back the Japanese files a patch kept beside the game reports each file and every byte it reads or writes;
   3. the quick check of such a game says how many bytes the restore will move, so the window can say about how long.
   A caller that does not ask for the background still gets the result as before. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const jobs = require('../services/embedded-japanese-jobs.cjs'), jio = require('../core/japanese-import-original.cjs'), jr = require('../core/japanese-restore.cjs');
const base = process.env.MEGULIT_TEST_TMP || os.tmpdir(); fs.mkdirSync(base, { recursive: true });
const gbk = (...bytes) => Buffer.from(bytes);
/* 「汉化补丁」 in GBK, as a patch's readme is usually saved */
const README = Buffer.concat([gbk(0xBA, 0xBA, 0xBB, 0xAF, 0xB2, 0xB9, 0xB6, 0xA1), Buffer.from(' v1.2\r\n')]);
/* the 2003 沙耶の唄 shape: the Chinese patch replaced the archives and kept the Japanese ones in bakup/ */
function sayaLike() {
  const root = fs.mkdtempSync(path.join(base, 'megulit-progress-')), g = path.join(root, 'Game');
  const files = { 'saya.exe': Buffer.alloc(300000), 'readme.txt': README, 'script.pak': Buffer.alloc(3 << 20, 1), 'system.pak': Buffer.alloc(1 << 20, 2), 'voice.pak': Buffer.alloc(9 << 20, 3),
    'bakup/script.pak': Buffer.alloc(2 << 20, 4), 'bakup/system.pak': Buffer.alloc(1 << 20, 5), 'bakup/voice.pak': Buffer.alloc(10 << 20, 6), 'save/s1.sav': 'mine' };
  for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(g, f)), { recursive: true }); fs.writeFileSync(path.join(g, f), c); }
  return { root, g };
}
const flush = () => new Promise(r => setImmediate(r));

test('a background restore answers with its running job, reports progress, keeps the folder reserved and ends with the result', async () => {
  const root = fs.mkdtempSync(path.join(base, 'megulit-progress-')), dir = path.join(root, 'game');fs.mkdirSync(dir);
  let release, report;const gate = new Promise(r => { release = r; });
  try {
    const dto = await jobs.runLegacy('g-progress', dir, { operation: 'restore', requestId: 'progress-request-1', background: true }, async tell => { report = tell; tell({ phase: 'copy', done: 0, total: 4, bytes: 0, totalBytes: 4000 }); await gate; tell({ phase: 'copy', done: 4, total: 4, bytes: 4000, totalBytes: 4000 }); return { applied: 4, cells: 0 }; });
    assert.equal(dto.state, 'running', 'the reply is the job, not the result');assert.equal(dto.legacy, true);assert.equal(dto.cancellable, false);assert.equal(dto.requestId, 'progress-request-1');
    await flush();report({ phase: 'copy', done: 2, total: 4, bytes: 2500, totalBytes: 4000 });
    const running = jobs.status('g-progress', { jobId: dto.jobId });
    assert.deepEqual(running.progress, { phase: 'copy', done: 2, total: 4, bytes: 2500, totalBytes: 4000 });
    assert.deepEqual(jobs.status('g-progress', {}).jobId, dto.jobId, 'a window opened later finds the running job by the game alone');
    assert.throws(() => jobs.assertLaunchSafe(dir), /EMBEDDED_JOB_BUSY/, 'the game cannot be started while its files are written');
    assert.throws(() => jobs.reserveLegacyWrite(dir), /EMBEDDED_JOB_BUSY/, 'no second write at the same time');
    report({ phase: 'copy', done: 9, total: 4, bytes: 9000, totalBytes: 4000, file: 'X:/private/path' });
    assert.deepEqual(jobs.status('g-progress', { jobId: dto.jobId }).progress, { phase: 'copy', total: 4, totalBytes: 4000 }, 'impossible counts and anything else are dropped');
    release();for (let i = 0; i < 5; i++) await flush();
    const done = jobs.status('g-progress', { jobId: dto.jobId });
    assert.equal(done.state, 'done');assert.deepEqual(done.result, { applied: 4, cells: 0 });
    assert.doesNotThrow(() => jobs.assertLaunchSafe(dir), 'the folder is free again');
    assert.equal((await jobs.runLegacy('g-progress', dir, { operation: 'restore', requestId: 'progress-request-1', background: true }, () => { throw Error('RAN_TWICE'); })).jobId, dto.jobId, 'the same request is never run twice');
  } finally { release?.();fs.rmSync(root, { recursive: true, force: true }); }
});

test('without the background the caller still waits for the result, and a failure is the job\'s error', async () => {
  const root = fs.mkdtempSync(path.join(base, 'megulit-progress-')), dir = path.join(root, 'game');fs.mkdirSync(dir);
  try {
    assert.deepEqual(await jobs.runLegacy('g-wait', dir, { operation: 'restore', requestId: 'progress-wait-1' }, async () => ({ applied: 1, cells: 2 })), { applied: 1, cells: 2 });
    const dto = await jobs.runLegacy('g-wait', dir, { operation: 'restore', requestId: 'progress-wait-2', background: true }, async () => { throw Error('GAME_RUNNING'); });
    for (let i = 0; i < 5; i++) await flush();
    const failed = jobs.status('g-wait', { jobId: dto.jobId });assert.equal(failed.state, 'failed');assert.equal(failed.error, 'GAME_RUNNING');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('putting back the Japanese files a patch kept reports every file and byte, ending at the totals', async () => {
  const { root, g } = sayaLike();
  try {
    const d = jr.detect(g);assert.equal(d.state, 'restorable');assert.equal(d.adapter, 'overlay-patch');
    /* each patched file is hashed before it moves aside, each kept Japanese file is copied and hashed */
    assert.equal(d.bytes, (3 + 1 + 9) * (1 << 20) + 2 * (2 + 1 + 10) * (1 << 20), 'the quick check says how much the restore moves');
    const seen = [];const r = await jio.apply(g, g, path.join(g, 'saya.exe'), { onProgress: p => seen.push(p) });
    assert.equal(r.replaced, 3);
    const copy = seen.filter(p => p.phase === 'copy');
    assert.ok(copy.length >= 4, 'progress while copying: ' + copy.length);
    assert.deepEqual(copy[0], { phase: 'copy', done: 0, total: 3, bytes: 0, totalBytes: d.bytes });
    assert.deepEqual(copy.at(-1), { phase: 'copy', done: 3, total: 3, bytes: d.bytes, totalBytes: d.bytes });
    for (let i = 1; i < copy.length; i++) assert.ok(copy[i].bytes >= copy[i - 1].bytes && copy[i].done >= copy[i - 1].done, 'never goes back');
    assert.ok(copy.some(p => p.bytes > 0 && p.bytes < d.bytes && p.done < 3), 'progress inside the work, not only at its ends');
    assert.deepEqual(fs.readFileSync(path.join(g, 'voice.pak')), Buffer.alloc(10 << 20, 6), 'the Japanese file is back');
    assert.equal(fs.readFileSync(path.join(g, 'save', 's1.sav'), 'utf8'), 'mine', 'saves untouched');
    const u = jio.restore(g);assert.deepEqual(u.skipped, []);
    assert.deepEqual(fs.readFileSync(path.join(g, 'voice.pak')), Buffer.alloc(9 << 20, 3), 'undo returns the patched build');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

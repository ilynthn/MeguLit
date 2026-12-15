// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 (#2301 review): the 换成日文 window asks for the restore in the background, so dispatch answers with the job and
   closes the request's database at once (bridge.cjs, E456). The restore then went on writing the game files and failed with
   "database is not open" when it recorded the Japanese program, leaving the library saying Chinese. Through the real
   dispatch: the background restore finishes after the request is closed and its record reaches the library; its undo too. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const childProcess = require('node:child_process'), { execFileSync } = childProcess;

test('a background restore records the Japanese program after its request has closed the database', async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-bg-db-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }));
  process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root; process.env.MEGULIT_OFFLINE = '1';
  /* only the native running-game query and the translation pairing worker are simulated; files and library writes are real */
  t.mock.method(childProcess, 'execFileSync', (file, args, options) => {
    if (path.basename(file) === 'GameProcess.exe' && args[0] === '--patch-check') return 'absent';
    if (/powershell/i.test(path.basename(file))) return '';
    return execFileSync(file, args, { ...options, windowsHide: true });
  });
  t.mock.method(require('../services/text-source-worker.cjs'), 'run', async () => ({ hasPairs: false }));
  const { openStore } = require('../services/store.cjs'), { dispatch } = require('../services/bridge.cjs');
  /* the 沙耶の唄 shape: a Chinese patch replaced the archives and kept the Japanese ones in bakup/ beside a 「汉化补丁」 readme */
  const game = path.join(root, 'games', 'saya'), exe = path.join(game, 'saya.exe');
  const files = { 'saya.exe': Buffer.alloc(300000), 'readme.txt': Buffer.concat([Buffer.from([0xBA, 0xBA, 0xBB, 0xAF, 0xB2, 0xB9, 0xB6, 0xA1]), Buffer.from(' v1.2\r\n')]),
    'script.pak': Buffer.from('CHINESE SCRIPT'), 'system.pak': Buffer.from('CN'), 'bakup/script.pak': Buffer.from('JP SCRIPT'), 'bakup/system.pak': Buffer.from('JP') };
  for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(game, f)), { recursive: true }); fs.writeFileSync(path.join(game, f), c); }
  const db = openStore(root);
  db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)').run('saya', '沙耶の唄', exe, JSON.stringify({ library: { dir: game, contentLanguage: 'zh' } }));
  db.close();
  const library = () => { const d = openStore(root); try { return JSON.parse(d.prepare('SELECT original FROM games WHERE id=?').get('saya').original).library; } finally { d.close(); } };
  const finish = async jobId => { for (let i = 0; i < 200; i++) { const s = await dispatch({ action: 'jp_restore_scan_status', id: 'saya', jobId }); if (s.state !== 'running') return s; await new Promise(r => setTimeout(r, 50)); } throw Error('JOB_NEVER_ENDED'); };

  const job = await dispatch({ action: 'jp_restore_apply', id: 'saya', requestId: 'background-db-apply-1', background: true });
  assert.equal(job.state, 'running', 'the window gets the job back at once');
  const done = await finish(job.jobId);
  assert.equal(done.error, undefined, 'no "database is not open"');
  assert.equal(done.state, 'done');
  assert.equal(fs.readFileSync(path.join(game, 'script.pak'), 'utf8'), 'JP SCRIPT', 'the Japanese script is in place');
  assert.notEqual(library().contentLanguage, 'zh', 'the library no longer calls this program Chinese');

  const undo = await dispatch({ action: 'jp_restore_undo', id: 'saya', requestId: 'background-db-undo-1', background: true });
  const undone = await finish(undo.jobId);
  assert.equal(undone.state, 'done', undone.error);
  assert.equal(fs.readFileSync(path.join(game, 'script.pak'), 'utf8'), 'CHINESE SCRIPT');
  assert.equal(library().contentLanguage, 'zh', 'undo records the translated program again');
});

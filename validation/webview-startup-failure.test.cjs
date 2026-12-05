// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const host = process.env.MEGULIT_TEST_DESKTOP_EXE || path.resolve(__dirname, '../desktop/target/release/megulit.exe');

async function runFixture(mode, root) {
  const interactive = mode === 'dialog';
  const blocked = mode === 'blocked' || interactive;
  const cache = path.join(root, 'cache');
  fs.mkdirSync(cache);
  const env = { ...process.env, MEGULIT_ROOT: root, MEGULIT_WORK: root, APPDATA: root, LOCALAPPDATA: root,
    MEGULIT_SIDE_BY_SIDE: '1', MEGULIT_DIALOG_FIXTURE: interactive ? '1' : '0' };
  const holder = path.join(root, 'MeguLit.exe');
  if (mode !== 'available') {
    const csc = path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
    const build = spawnSync(csc, ['/nologo', '/out:' + holder, path.join(__dirname, 'helpers/WebviewProfileHolder.cs')]);
    assert.equal(build.status, 0, String(build.stdout));
    fs.copyFileSync(holder, path.join(root, 'msedgewebview2.exe'));
    assert.equal(spawnSync(holder, ['--launch', blocked ? 'another-app.exe' : path.basename(host)], { env, stdio: 'ignore' }).status, 0);
    const start = Date.now();
    while (!fs.existsSync(path.join(root, 'locked'))) {
      assert.ok(Date.now() - start < 5000, 'orphan failed to lock the profile');
      await delay(25);
    }
  }
  if (interactive) {
    for (const dir of ['native','services','runtime/python/Lib/encodings','runtime/python/Lib/zipfile']) {
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    }
    fs.copyFileSync(holder, path.join(root, 'native/StartupIsland.exe'));
    fs.copyFileSync(process.execPath, path.join(root, 'runtime/node.exe'));
    for (const file of ['python.exe','Lib/encodings/__init__.py','Lib/zipfile/__init__.py']) {
      fs.writeFileSync(path.join(root, 'runtime/python', file), '');
    }
    fs.writeFileSync(path.join(root, 'services/server.cjs'),
      `require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
        const { id, request } = JSON.parse(line);
        if (request.action === '__shutdown') process.exit(0);
        console.log(JSON.stringify({ id, ok: true, data: { language: 'en' } }));
      });`);
  }
  const child = spawn(host, interactive ? ['--side-by-side'] : ['--headless-ui-check'], {
    cwd: root, stdio: 'ignore', windowsHide: true,
    env
  });
  const exited = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  try {
    const timeline = path.join(root, 'logs/startup-timeline.log');
    const expected = blocked ? 'webview-failed' : 'webview-built';
    const start = Date.now();
    while (!(fs.existsSync(timeline) && fs.readFileSync(timeline, 'utf8').includes(expected))) {
      if (!blocked && fs.existsSync(timeline) && fs.readFileSync(timeline, 'utf8').includes('webview-failed')) {
        const journal = path.join(root, 'logs/yui');
        assert.fail('home failed to open: ' + fs.readFileSync(path.join(journal, fs.readdirSync(journal)[0]), 'utf8'));
      }
      assert.equal(child.exitCode, null, 'host exited before recording ' + expected);
      assert.ok(Date.now() - start < 30000, 'missing ' + expected + ': ' + (fs.existsSync(timeline) && fs.readFileSync(timeline, 'utf8')));
      await delay(50);
    }
    if (blocked) {
      if (interactive) {
        assert.equal(spawnSync(holder, ['--confirm', String(child.pid)], { env }).status, 0,
          'expected a native error dialog with the reason and recovery action');
        const splashPid = Number(fs.readFileSync(path.join(root, 'splash.pid'), 'utf8'));
        assert.throws(() => process.kill(splashPid, 0), { code: 'ESRCH' }, 'the splash must close before the dialog');
      }
      const code = await Promise.race([exited, delay(2000, 'still running')]);
      assert.equal(code, 1, 'a host without a WebView must exit after reporting its creation failure');
      assert.doesNotThrow(() => process.kill(Number(fs.readFileSync(path.join(root, 'locked'), 'utf8')), 0),
        'the process for a different application must survive');
    }
  } finally {
    if (child.exitCode === null) child.kill();
    await exited;
  }
}

if (process.argv[2] === '--fixture') {
  runFixture(process.argv[3], process.argv[4]).catch(e => { console.error(e); process.exitCode = 1; });
} else {
  const test = require('node:test');
  for (const mode of ['orphan', 'blocked', 'dialog', 'available']) {
    test('desktop startup with ' + mode + ' WebView2 user data directory', {
      skip: process.platform !== 'win32' || !fs.existsSync(host) ? 'requires built Windows desktop host' : false
    }, t => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-webview-start-'));
      t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }));
      const result = spawnSync(process.execPath, [
        path.resolve(__dirname, '../tools/run-isolated.cjs'), process.execPath, __filename, '--fixture', mode, root
      ], { encoding: 'utf8', windowsHide: true, timeout: 50000 });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr + result.stdout);
    });
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

const host = process.env.MEGULIT_TEST_DESKTOP_EXE || path.resolve(__dirname, '../desktop/target/release/megulit.exe');
const currentSid = () => spawnSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true }).stdout.match(/S-1-[0-9-]+/)[0];
// An elevated host runs WebView2 with the desktop shell's standard token.
const elevated = process.platform === 'win32' && /S-1-16-(12288|16384)/.test(spawnSync('whoami.exe', ['/groups'], { encoding: 'utf8', windowsHide: true }).stdout);

async function waitForHome(root, child) {
  const timeline = path.join(root, 'logs/startup-timeline.log');
  const start = Date.now();
  while (!(fs.existsSync(timeline) && fs.readFileSync(timeline, 'utf8').includes('pid=' + child.pid + ' webview-built'))) {
    assert.equal(child.exitCode, null, 'host exited before building its home');
    assert.ok(Date.now() - start < 20000, 'home did not open');
    await delay(50);
  }
}

async function runFixture(mode, root) {
  const interactive = mode === 'dialog';
  const blocked = mode === 'blocked' || interactive;
  const task = mode === 'task-reopen';
  const shared = mode === 'shared-owner';
  const closed = mode === 'closed-home';
  const legacyFallback = mode === 'legacy-fallback';
  const damaged = mode === 'damaged-profile' || legacyFallback;
  const deniedFiles = mode === 'denied-files';
  const locked = mode === 'locked-install';
  const fallback = ['foreign-browser', 'scanner', 'different-options'].includes(mode) || damaged || deniedFiles;
  const legacy = mode === 'legacy-selection';
  const needsHelper = !['available', 'stale-lock', 'different-options'].includes(mode) && !damaged && !deniedFiles && !legacy && !locked;
  const cache = path.join(root, 'cache');
  const dataCache = path.join(root, 'data', 'cache');
  fs.mkdirSync(cache);
  const env = { ...process.env, MEGULIT_ROOT: root, MEGULIT_WORK: root, APPDATA: root, LOCALAPPDATA: root,
    MEGULIT_SIDE_BY_SIDE: '1', MEGULIT_DIALOG_FIXTURE: interactive ? '1' : '0' };
  const holder = path.join(root, 'MeguLit.exe');
  if (deniedFiles) {
    // New child directories inherit a denial of FILE_ADD_FILE. Creating EBWebView still succeeds.
    // The receipt and the application log stay writable outside those child directories.
    // The host cannot change those permissions either (no WRITE_DAC, and OWNER RIGHTS replaces the owner's implicit one),
    // so it falls back to data/cache.
    const sid = currentSid();
    for (const args of [['/deny', '*' + sid + ':(CI)(IO)(WD,WDAC)'], ['/grant', '*S-1-3-4:(CI)(IO)(RX)']]) {
      const acl = spawnSync('icacls.exe', [cache, ...args], { encoding: 'utf8', windowsHide: true });
      assert.equal(acl.status, 0, acl.stderr);
    }
    fs.writeFileSync(path.join(cache, 'keep'), 'original');
  }
  if (locked) {
    // 12-06 feedback: services/elevation.cjs leaves cache and data read-only for Users, and its grant did not reach
    // the account WebView2 runs as. The host may create and re-permission these directories, the browser cannot
    // write them: here the host owns them, in the field it is elevated.
    for (const dir of [path.join(cache, 'smoke-profile', 'EBWebView'), path.join(cache, 'webview-recovery'), path.join(root, 'data')]) {
      fs.mkdirSync(dir, { recursive: true });
    }
    for (const dir of [path.join(cache, 'smoke-profile'), path.join(cache, 'webview-recovery'), path.join(root, 'data')]) {
      const acl = spawnSync('icacls.exe', [dir, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F',
        '*S-1-5-32-545:(OI)(CI)RX', '/C', '/Q'], { encoding: 'utf8', windowsHide: true });
      assert.equal(acl.status, 0, acl.stdout + acl.stderr);
    }
  }
  if (legacy) {
    for (const name of ['smoke-profile', 'smoke-profile-admin']) {
      fs.mkdirSync(path.join(cache, 'webview-recovery', name + '-7'), { recursive: true });
      fs.writeFileSync(path.join(cache, name + '.active-profile'), '7');
    }
  }
  if (legacyFallback) {
    fs.mkdirSync(dataCache, { recursive: true });
    fs.writeFileSync(path.join(dataCache, 'webview-recovery'), 'data recovery directory unavailable');
  }
  if (needsHelper) {
    const csc = path.join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
    const build = spawnSync(csc, ['/nologo', '/out:' + holder, path.join(__dirname, 'helpers/WebviewProfileHolder.cs')], { windowsHide: true });
    assert.equal(build.status, 0, String(build.stdout));
  }
  if (needsHelper && !task && !closed) {
    fs.copyFileSync(holder, path.join(root, mode === 'scanner' ? 'FixtureScanner.exe' : 'msedgewebview2.exe'));
    assert.equal(spawnSync(holder, ['--launch', mode === 'scanner' ? 'scanner' : (blocked || fallback ? 'another-app.exe' : path.basename(host))], { env, stdio: 'ignore', windowsHide: true }).status, 0);
    const start = Date.now();
    while (!fs.existsSync(path.join(root, 'locked'))) {
      assert.ok(Date.now() - start < 5000, 'orphan failed to lock the profile');
      await delay(25);
    }
  }
  if (blocked) {
    fs.mkdirSync(dataCache, { recursive: true });
    for (const parent of [cache, dataCache]) fs.writeFileSync(path.join(parent, 'webview-recovery'), 'fresh profiles unavailable');
  }
  if (mode === 'stale-lock' || damaged) {
    for (const name of ['smoke-profile', 'smoke-profile-admin']) {
      const dir = path.join(cache, name, 'EBWebView');
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      if (damaged) fs.writeFileSync(dir, 'preserve the original');
      else {
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, 'lockfile'), '');
      }
    }
  }
  if (interactive || shared || task || closed) {
    for (const dir of ['native','services','runtime/python/Lib/encodings','runtime/python/Lib/zipfile']) {
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    }
    if (interactive) fs.copyFileSync(holder, path.join(root, 'native/StartupIsland.exe'));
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
  if (closed) {
    fs.mkdirSync(path.join(root, 'data'), { recursive: true });
    fs.writeFileSync(path.join(root, 'data/preferences.json'), JSON.stringify({ closeToTray: false }));
  }
  let owner;
  if (shared || task || closed) {
    // A second, live host publishes its real installation record and show channel.
    // The smoke-profile lock holder's original parent has already exited.
    owner = spawn(host, ['--side-by-side'], { cwd: root, stdio: 'ignore', windowsHide: true, env });
    const start = Date.now();
    while (!fs.existsSync(path.join(cache, 'desktop-instance.json'))) {
      assert.equal(owner.exitCode, null);
      assert.ok(Date.now() - start < 20000, 'owner did not register');
      await delay(50);
    }
    assert.equal(JSON.parse(fs.readFileSync(path.join(cache, 'desktop-instance.json'))).pid, owner.pid);
    if (!closed) assert.equal(spawnSync(holder, ['--hide-home', String(owner.pid)], { env, windowsHide: true }).status, 0);
  }
  if (closed) {
    // 12-14: with "close to tray" off, Alt+F4 / the taskbar's "Close window" destroyed the home window while the hidden
    // tray menu and reader windows kept the host running. It still held the installation and its WebView2 data, and every
    // later start only asked it to show a home it no longer had, which reported a WebView2 failure.
    try {
      assert.equal(spawnSync(holder, ['--visible-home', String(owner.pid)], { env, windowsHide: true }).status, 0, 'home never showed');
      assert.equal(spawnSync(holder, ['--close-home', String(owner.pid)], { env, windowsHide: true }).status, 0, 'home window not found');
      const start = Date.now();
      while (owner.exitCode === null && Date.now() - start < 8000) await delay(50);
      assert.equal(owner.exitCode, 0, 'closing home with close-to-tray off must end MeguLit, not leave it running without a home');
      const journalDir = path.join(root, 'logs/yui');
      const journal = fs.readFileSync(path.join(journalDir, fs.readdirSync(journalDir).find(f => f.endsWith('-' + owner.pid + '.log'))), 'utf8');
      assert.match(journal, /\bclosed\b/);
      assert.doesNotMatch(journal, /home-window-unavailable/);
    } finally { if (owner.exitCode === null) owner.kill(); }
    return;
  }
  if (mode === 'different-options') {
    const other = path.join(root, 'DifferentWebviewHost.exe');
    fs.copyFileSync(host, other);
    fs.copyFileSync(path.join(path.dirname(host), 'WebView2Loader.dll'), path.join(root, 'WebView2Loader.dll'));
    owner = spawn(other, ['--headless-ui-check'], { cwd: root, stdio: 'ignore', windowsHide: true,
      env: { ...env, MEGULIT_WEBVIEW_ARGS: '--disable-pinch' } });
    await waitForHome(root, owner);
  }
  const child = spawn(host, task ? ['--from-task', '--side-by-side'] : interactive ? ['--side-by-side'] : ['--headless-ui-check'], {
    cwd: root, stdio: 'ignore', windowsHide: true,
    env
  });
  const exited = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', resolve); });
  try {
    const timeline = path.join(root, 'logs/startup-timeline.log');
    if (shared || task) {
      const browserPid = shared && Number(fs.readFileSync(path.join(root, 'locked'), 'utf8'));
      const start = Date.now();
      while (child.exitCode === null) {
        assert.equal(owner.exitCode, null, 'reopening terminated the current host');
        if (shared) assert.doesNotThrow(() => process.kill(browserPid, 0), 'recovery terminated the shared browser');
        assert.ok(Date.now() - start < 12000, 'second launch did not forward to the owner');
        await delay(50);
      }
      assert.equal(await exited, 0);
      if (shared) assert.doesNotThrow(() => process.kill(browserPid, 0), 'the shared browser must survive activation');
      assert.equal(spawnSync(holder, ['--visible-home', String(owner.pid)], { env, windowsHide: true }).status, 0,
        'the registered host must show its previously hidden home');
      const events = fs.readFileSync(timeline, 'utf8').split(/\r?\n/).filter(line => line.includes('pid=' + child.pid + ' ')).join('\n');
      if (shared) assert.match(events, /webview-owner-activated/);
      assert.doesNotMatch(events, /webview-orphan-retry|webview-built|webview-profile-fallback/);
      return;
    }
    const expected = 'pid=' + child.pid + ' ' + (blocked ? 'webview-failed' : 'webview-built');
    const start = Date.now();
    while (!(fs.existsSync(timeline) && fs.readFileSync(timeline, 'utf8').includes(expected))) {
      if (!blocked && fs.existsSync(timeline) && fs.readFileSync(timeline, 'utf8').includes('webview-failed')) {
        const journal = path.join(root, 'logs/yui');
        const entry = fs.readdirSync(journal).find(f => f.endsWith('-' + child.pid + '.log'));
        assert.fail('home failed to open: ' + fs.readFileSync(path.join(journal, entry), 'utf8'));
      }
      assert.equal(child.exitCode, null, 'host exited before recording ' + expected);
      assert.ok(Date.now() - start < 30000, 'missing ' + expected + ': ' + (fs.existsSync(timeline) && fs.readFileSync(timeline, 'utf8')));
      await delay(50);
    }
    if (legacy) {
      const slots = path.join(cache, 'webview-recovery');
      assert.ok(fs.readdirSync(slots).some(name => fs.existsSync(path.join(slots, name, 'EBWebView', 'Default'))),
        'the host must open the existing browser data selected by the old receipt');
      assert.equal(fs.existsSync(path.join(dataCache, 'webview-recovery')), false);
    }
    if (mode === 'orphan') {
      const pid = Number(fs.readFileSync(path.join(root, 'locked'), 'utf8'));
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'the confirmed orphan must have exited');
      assert.ok(fs.readFileSync(timeline, 'utf8').includes('pid=' + child.pid + ' webview-orphan-retry'));
      assert.equal(fs.existsSync(path.join(cache, 'webview-recovery')), false);
    }
    if (fallback) {
      const selectedCache = legacyFallback ? cache : dataCache;
      const marker = fs.readdirSync(selectedCache).find(f => f.endsWith('.active-profile'));
      assert.ok(marker, 'expected a working fresh profile to be selected');
      const slot = marker.replace('.active-profile', '') + '-' + fs.readFileSync(path.join(selectedCache, marker), 'utf8');
      assert.ok(fs.existsSync(path.join(selectedCache, 'webview-recovery', slot, 'EBWebView')));
      const journalDir = path.join(root, 'logs/yui');
      const journal = fs.readFileSync(path.join(journalDir, fs.readdirSync(journalDir).find(f => f.endsWith('-' + child.pid + '.log'))), 'utf8');
      assert.ok(journal.includes('~webview-profile-selected ' + (legacyFallback ? 'cache' : 'data/cache') + '/webview-recovery/'));
      assert.ok(!journal.includes(root), 'diagnostics must omit absolute profile and executable paths');
      if (deniedFiles) {
        assert.equal(fs.readFileSync(path.join(cache, 'keep'), 'utf8'), 'original');
        assert.match(journal, /~webview-profile-error 0x800700AA/);
        assert.match(journal, /host-file-probe=win32-5/);
        assert.match(journal, /~webview-acl dir=cache\/smoke-profile sids=S-1-[0-9-]+\(host\) access=grant-failed-win32-5 /);
      } else if (damaged) {
        const original = path.join(cache, marker.replace('.active-profile', ''), 'EBWebView');
        assert.equal(fs.readFileSync(original, 'utf8'), 'preserve the original');
      } else if (mode === 'different-options') {
        assert.equal(owner.exitCode, null);
        assert.match(journal, /~webview-profile-error 0x[0-9A-F]{8}/);
      } else {
        const pid = Number(fs.readFileSync(path.join(root, 'locked'), 'utf8'));
        assert.doesNotThrow(() => process.kill(pid, 0), 'the external lock holder must survive');
        assert.match(journal, /lockfile=win32-32/);
        const name = mode === 'scanner' ? 'FixtureScanner.exe' : 'msedgewebview2.exe';
        assert.ok(journal.toLowerCase().includes(name.toLowerCase() + ' pid=' + pid + ' parent='), 'expected lock holder in journal: ' + journal);
      }
      child.kill(); await exited;
      const reopened = spawn(host, ['--headless-ui-check'], { cwd: root, stdio: 'ignore', windowsHide: true, env });
      try {
        await waitForHome(root, reopened);
        assert.ok(!fs.readFileSync(timeline, 'utf8').includes('pid=' + reopened.pid + ' webview-profile-fallback'));
        assert.equal(marker.replace('.active-profile', '') + '-' + fs.readFileSync(path.join(selectedCache, marker), 'utf8'), slot,
          'reopening must reuse the working profile');
      } finally { if (reopened.exitCode === null) reopened.kill(); }
    }
    if (locked) {
      const events = fs.readFileSync(timeline, 'utf8').split(/\r?\n/).filter(line => line.includes('pid=' + child.pid + ' ')).join('\n');
      assert.doesNotMatch(events, /webview-profile-fallback/, 'the original browser data directory must open');
      const journalDir = path.join(root, 'logs/yui');
      const journal = fs.readFileSync(path.join(journalDir, fs.readdirSync(journalDir).find(f => f.endsWith('-' + child.pid + '.log'))), 'utf8');
      const sid = currentSid();
      assert.match(journal, new RegExp('~webview-acl dir=cache/smoke-profile sids=' + sid + '\\(host\\) access=granted owner=S-1-[0-9-]+ acl=.*S-1-5-32-545:A:RX'));
      assert.ok(!journal.includes(root), 'diagnostics must omit absolute profile paths');
      // icacls prints the account name for the SID
      const account = spawnSync('whoami.exe', [], { encoding: 'utf8', windowsHide: true }).stdout.trim().toLowerCase();
      const aces = dir => spawnSync('icacls.exe', [dir], { encoding: 'utf8', windowsHide: true }).stdout.toLowerCase();
      assert.ok(aces(path.join(cache, 'smoke-profile')).includes(account + ':(oi)(ci)(m)'), aces(path.join(cache, 'smoke-profile')));
      for (const dir of [root, cache, path.join(cache, 'webview-recovery'), path.join(root, 'data')]) {
        assert.ok(!aces(dir).includes(account + ':(oi)(ci)(m)'), 'only the browser data directory in use is opened: ' + aces(dir));
      }
    }
    if (mode === 'stale-lock') assert.equal(fs.existsSync(path.join(cache, 'webview-recovery')), false);
    if (blocked) {
      if (interactive) {
        assert.equal(spawnSync(holder, ['--confirm', String(child.pid)], { env, windowsHide: true }).status, 0,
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
    if (owner && owner.exitCode === null) owner.kill();
  }
}

if (process.argv[2] === '--fixture') {
  runFixture(process.argv[3], process.argv[4]).catch(e => { console.error(e); process.exitCode = 1; });
} else {
  const test = require('node:test');
  for (const mode of ['closed-home', 'shared-owner', 'task-reopen', 'orphan', 'foreign-browser', 'scanner', 'different-options', 'damaged-profile', 'stale-lock', 'legacy-selection', 'legacy-fallback', 'denied-files', 'locked-install', 'blocked', 'dialog', 'available']) {
    test('desktop startup with ' + mode + ' WebView2 user data directory', {
      skip: process.platform !== 'win32' || !fs.existsSync(host) ? 'requires built Windows desktop host'
        : mode === 'locked-install' && elevated ? 'an elevated host starts its browser through the desktop shell, outside the test desktop' : false
    }, t => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-webview-start-'));
      t.after(() => {
        if (mode === 'locked-install') spawnSync('icacls.exe', [root, '/reset', '/T', '/C', '/Q'], { windowsHide: true });
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
      });
      const result = spawnSync(process.execPath, [
        path.resolve(__dirname, '../tools/run-isolated.cjs'), process.execPath, __filename, '--fixture', mode, root
      ], { encoding: 'utf8', windowsHide: true, timeout: 50000 });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr + result.stdout);
    });
  }
}

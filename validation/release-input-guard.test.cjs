// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

test('unsigned release refuses changed and untracked package inputs before building', {
  skip: process.platform !== 'win32' || spawnSync('git', ['--version']).status !== 0,
}, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-inputs-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (name, data) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), data);
  };
  const git = (...args) => execFileSync('git', args, { cwd: dir, windowsHide: true });
  for (const name of ['Release.ps1', 'tools/release-signing.ps1']) {
    put(name, fs.readFileSync(path.join(__dirname, '..', name)));
  }
  put('tools/adapt-component-release-keys.cjs', '');
  put('tools/release-assets.ps1', '');
  put('tools/publish-signed-release.ps1', '');
  put('web/about.js', "export const VERSION='2.0.0';");
  put('Install MeguLit.cmd', 'original');
  put('.gitignore', '*.exe\n');
  put('notes.md', 'zh\n---\nen');
  put('run.ps1', "function Invoke-RestMethod { throw 'reached previous release lookup' }\n& ./Release.ps1 -Unsigned -Version 2.0.0 -Notes notes.md");
  git('init', '-qb', 'main');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  git('remote', 'add', 'origin', '.');
  const env = { ...process.env, TEMP: dir, GH_TOKEN: 'fixture', MEGULIT_ROOT: dir, MEGULIT_WORK: dir };
  delete env.PSModulePath;
  const run = () => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'run.ps1'],
    { cwd: dir, windowsHide: true, env, encoding: 'utf8' }).stderr;
  put('notes-local.md', 'local notes');
  put('native/HookBridge.exe', 'build output');
  assert.match(run(), /reached previous release lookup/);
  for (const name of ['core/new.cjs', 'services/new.cjs', 'web/new.js', 'setup/new.ps1', 'The Seed/new.json', 'Install MeguLit.cmd']) {
    put(name, 'local change');
    const error = run();
    assert.match(error, /Uncommitted program files/, name + ': ' + error);
    assert.ok(error.includes(name), error);
    if (name.startsWith('Install')) git('restore', '--', name);
    else fs.unlinkSync(path.join(dir, name));
  }
});

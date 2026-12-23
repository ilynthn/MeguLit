// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const windowsGit = {
  skip: process.platform !== 'win32' || spawnSync('git', ['--version']).status !== 0,
};

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, TEMP: dir, MEGULIT_ROOT: dir, MEGULIT_WORK: dir };
  delete env.PSModulePath;
  const put = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  };
  put('tools/release-signing.ps1', '');
  fs.copyFileSync(path.join(__dirname, '../tools/Release.ps1'), path.join(dir, 'tools/Release.ps1'));
  const parentTool = path.join(__dirname, '../tools/release-ci-parent.cjs');
  if (fs.existsSync(parentTool)) fs.copyFileSync(parentTool, path.join(dir, 'tools/release-ci-parent.cjs'));
  put('web/about.js', "export const VERSION='2.0.0';");
  put('desktop/Cargo.toml', '[package]\nname = "megulit"\nversion = "2.0.0"\n[dependencies]\nlog = "2.0.0"\n');
  put('desktop/Cargo.lock', '[[package]]\nname = "megulit"\nversion = "2.0.0"\n\n[[package]]\nname = "other"\nversion = "5.0.0"\n');
  put('desktop/tauri.conf.json', '{\n  "version": "2.0.0",\n  "productName": "MeguLit"\n}\n');
  put('README.md', '[下载 v2.0.0](MeguLit-v2.0.0-win-x64-setup.exe)');
  put('tools/Build.ps1', "Set-Content build-args.txt ('build ' + ($args -join ' ')); Set-Content MeguLit.exe built");
  put('mock.ps1', `$ErrorActionPreference = 'Stop'
function Invoke-RestMethod { @{ tag_name='v1.0.0'; name='v1.0.0'; assets=@(@{name='MeguLit-v1.0.0-win-x64.zip'}) } }
function gh {
  $global:LASTEXITCODE = 0
  $route = $args[-1]
  if ($route -like '*/actions/workflows/ci.yml/runs?*') {
    if ($env:CASE -eq 'history' -and $route -notlike "*head_sha=$($env:GREEN_COMMIT)&*") {
      if ($route -like "*head_sha=$($env:PENDING_COMMIT)&*") {
        return '[{"workflow_runs":[{"event":"push","status":"queued","conclusion":null,"check_suite_id":42}]}]'
      }
      return '[{"workflow_runs":[]}]'
    }
    if ($env:CASE -eq 'missing') { return '[{"workflow_runs":[]}]' }
    return '[{"workflow_runs":[{"event":"push","status":"completed","conclusion":"success","check_suite_id":42}]}]'
  }
  if ($route -notlike '*/check-suites/42/check-runs*') { throw "Unexpected route $route" }
  $state = if ($env:CASE -eq 'pending') { 'queued' } else { 'completed' }
  $result = if ($env:CASE -eq 'red') { 'failure' } else { 'success' }
  if ($env:CASE -eq 'empty') { return '[{"check_runs":[]}]' }
  ConvertTo-Json -InputObject @(@{check_runs=@(@{name='syntax';status='completed';conclusion='skipped'},@{name='tests';status=$state;conclusion=$result})}) -Depth 5 -Compress
}
if ($env:CASE -eq 'native') { Remove-Item Function:\\gh }
if ($env:CASE -eq 'dry') { & ./tools/Release.ps1 -Version 2.1.0 -DryRun -TrustMainCi }
else { & ./tools/Release.ps1 -Version $env:RELEASE_VERSION -Prepare -TrustMainCi }`);
  const git = (...args) => execFileSync('git', args, { cwd: dir, windowsHide: true });
  git('init', '-qb', 'main');
  git('config', 'core.autocrlf', 'false');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('add', '.');
  const commit = message => {
    git('commit', '-qm', message);
    return git('rev-parse', 'HEAD').toString().trim();
  };
  const base = commit('fixture');
  git('remote', 'add', 'origin', '.');
  env.RELEASE_VERSION = '2.0.0';
  const run = (mode, failAfter = '') => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'mock.ps1'],
    { cwd: dir, env: { ...env, CASE: mode, MEGULIT_RELEASE_FAIL_AFTER: failAfter }, encoding: 'utf8', windowsHide: true });
  return { dir, env, put, git, commit, base, run };
}

test('trusted CI builds require green checks and can resume their own version bump', windowsGit, t => {
  const { dir, env, put, run } = fixture(t);
  for (const mode of ['red', 'pending', 'missing', 'empty']) {
    const result = run(mode);
    assert.notEqual(result.status, 0, mode + ' CI allowed the release build');
    assert.match(result.stderr, /ci\.yml/i);
    assert.equal(fs.existsSync(path.join(dir, 'build-args.txt')), false);
  }
  /* 1.4.29: the real gh is a native program writing UTF-8, and the run JSON carries the commit message (Chinese here,
     pretty-printed over several lines). Windows PowerShell 5.1 decoded it with the console code page and the JSON broke. */
  put('api', `const route = process.argv[process.argv.length - 1];
const body = route.includes('/runs?')
  ? [{ workflow_runs: [{ event: 'push', status: 'completed', conclusion: 'success', check_suite_id: 42, head_commit: { message: 'v1.4.29 版本号与更新说明「書架」\\n\\n本棚・ひぐらしのなく頃に奉' } }] }]
  : [{ check_runs: [{ name: 'tests', status: 'completed', conclusion: 'success' }] }];
process.stdout.write(JSON.stringify(body, null, 2) + '\\n');`);
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.copyFileSync(process.execPath, path.join(dir, 'bin', 'gh.exe')); /* a real native gh: node running ./api */
  const pathKey = Object.keys(env).find(k => k.toLowerCase() === 'path') || 'PATH';
  const native = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'mock.ps1'],
    { cwd: dir, env: { ...env, CASE: 'native', [pathKey]: path.join(dir, 'bin') + path.delimiter + env[pathKey] }, encoding: 'utf8', windowsHide: true });
  assert.equal(native.status, 0, String(native.error || '') + native.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'build-args.txt'), 'utf8').trim(), 'build');
  fs.rmSync(path.join(dir, 'build-args.txt'));
  const result = run('green');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'build-args.txt'), 'utf8').trim(), 'build');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'megulit-release-stamp.json'), 'utf8').replace(/^\uFEFF/, '')).version, '2.0.0');
  assert.match(run('dry', 'bump').stderr, /injected failure after stage bump/);
  const bumped = fs.readFileSync(path.join(dir, 'web/about.js'));
  put('web/about.js', 'unrelated local code');
  assert.match(run('dry', 'build').stderr, /exact version bump/);
  put('web/about.js', bumped);
  assert.match(run('dry', 'build').stderr, /injected failure after stage build/);
});

test('release builds reuse the nearest green CI across a version bump and HANDOFF', windowsGit, t => {
  const { dir, env, put, git, commit, run } = fixture(t);
  put('services/app.cjs', 'module.exports = 1;');
  git('add', 'services/app.cjs');
  env.GREEN_COMMIT = commit('tested code');
  env.RELEASE_VERSION = '2.0.1';
  for (const file of ['web/about.js', 'desktop/Cargo.toml', 'desktop/Cargo.lock', 'desktop/tauri.conf.json', 'README.md']) {
    const before = fs.readFileSync(path.join(dir, file), 'utf8');
    put(file, file === 'README.md' ? before.replaceAll('2.0.0', '2.0.1') : before.replace('2.0.0', '2.0.1'));
    git('add', file);
  }
  for (const file of ['docs/release-notes.md', 'site/public/assets/updates.json']) {
    put(file, 'release notes');
    git('add', '-f', file);
  }
  env.PENDING_COMMIT = commit('bump version');
  for (const file of ['HANDOFF.md', 'docs/HANDOFF-done.md']) {
    put(file, 'claim');
    git('add', '-f', file);
  }
  const head = commit('claim work');
  const result = run('history');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'build-args.txt'), 'utf8').trim(), 'build');
  for (const sha of [env.GREEN_COMMIT, env.PENDING_COMMIT, head]) assert.ok(result.stdout.includes(sha), sha);
});

for (const [label, file, change] of [
  ['reverted code', 'services/app.cjs', () => 'module.exports = 1;'],
  ['a merge containing reverted code', 'services/app.cjs', () => 'module.exports = 1;'],
  ['code beside the version', 'web/about.js', s => s.replace('2.0.0', '2.0.1') + 'run();'],
  ['another lockfile package', 'desktop/Cargo.lock', s => s.replace('5.0.0', '5.0.1')],
  ['a manifest dependency', 'desktop/Cargo.toml', s => s.replace('log = "2.0.0"', 'log = "2.0.1"')],
  ['another Tauri setting', 'desktop/tauri.conf.json', s => s.replace('MeguLit', 'changed')],
  ['a changed download link', 'README.md', s => s.replace('-setup.exe', '-other.exe')],
]) {
  test('release requires HEAD CI after ' + label, windowsGit, t => {
    const { env, dir, put, git, commit, base, run } = fixture(t);
    env.GREEN_COMMIT = base;
    const merge = label.startsWith('a merge');
    if (merge) git('checkout', '-qb', 'topic');
    const name = path.join(dir, file);
    put(file, change(fs.existsSync(name) ? fs.readFileSync(name, 'utf8') : ''));
    git('add', file);
    commit(label);
    if (file === 'services/app.cjs') {
      git('rm', file);
      commit('revert code');
    }
    if (merge) {
      git('checkout', '-q', 'main');
      git('merge', '--no-ff', '-qm', 'merge topic', 'topic');
    }
    const result = run('history');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /ci\.yml/i);
    assert.equal(fs.existsSync(path.join(dir, 'build-args.txt')), false);
  });
}

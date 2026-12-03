// SPDX-License-Identifier: GPL-3.0-or-later
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

test('trusted CI builds require green checks and can resume their own version bump', {
  skip: process.platform !== 'win32' || spawnSync('git', ['--version']).status !== 0,
}, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-ci-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, TEMP: dir, MEGULIT_ROOT: dir, MEGULIT_WORK: dir };
  delete env.PSModulePath;
  const put = (name, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  };
  fs.copyFileSync(path.join(__dirname, '../Release.ps1'), path.join(dir, 'Release.ps1'));
  put('tools/release-signing.ps1', '');
  put('web/about.js', "export const VERSION='2.0.0';");
  put('desktop/Cargo.toml', 'version = "2.0.0"');
  put('desktop/Cargo.lock', 'name = "megulit"\nversion = "2.0.0"');
  put('desktop/tauri.conf.json', '{"version": "2.0.0"}');
  put('README.md', 'release');
  put('Build.ps1', "Set-Content build-args.txt ('build ' + ($args -join ' ')); Set-Content MeguLit.exe built");
  put('mock.ps1', `$ErrorActionPreference = 'Stop'
function Invoke-RestMethod { @{ tag_name='v1.0.0'; name='v1.0.0'; assets=@(@{name='MeguLit-v1.0.0-win-x64.zip'}) } }
function gh {
  $global:LASTEXITCODE = 0
  $route = $args[-1]
  if ($route -like '*/actions/workflows/ci.yml/runs?*') {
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
if ($env:CASE -eq 'dry') { & ./Release.ps1 -Version 2.1.0 -DryRun -TrustMainCi }
else { & ./Release.ps1 -Version 2.0.0 -Prepare -TrustMainCi }`);
  const git = (...args) => execFileSync('git', args, { cwd: dir, windowsHide: true });
  git('init', '-qb', 'main');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  git('remote', 'add', 'origin', '.');
  const run = (mode, failAfter = '') => spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'mock.ps1'],
    { cwd: dir, env: { ...env, CASE: mode, MEGULIT_RELEASE_FAIL_AFTER: failAfter }, encoding: 'utf8', windowsHide: true });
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

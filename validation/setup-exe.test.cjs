// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('the installer embeds the exact update ZIP and runs its setup in disposable scratch space', {
  skip: process.platform !== 'win32',
}, t => {
  const repo = path.join(__dirname, '..');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-setup-exe-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const packageRoot = path.join(temp, 'fixture', 'MeguLit');
  fs.mkdirSync(path.join(packageRoot, 'setup'), { recursive: true });
  fs.writeFileSync(path.join(packageRoot, 'MeguLit.exe'), 'application fixture');
  fs.writeFileSync(path.join(packageRoot, 'setup', 'setup-runtime.ps1'), [
    'param([string]$Root, [switch]$InstallFromPackage, [switch]$FromSetupLauncher)',
    'if (!$InstallFromPackage -or !$FromSetupLauncher -or $Root -ne (Get-Location).Path) { exit 99 }',
    'if (!(Test-Path (Join-Path $Root MeguLit.exe))) { exit 98 }',
    'exit 3',
  ].join('\n'));
  const zip = path.join(temp, 'fixture.zip');
  const exe = path.join(temp, 'installer.exe');
  const ps = (args, extraEnv = {}) => execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', ...args,
  ], { cwd: repo, env: { ...process.env, ...extraEnv }, encoding: 'utf8', windowsHide: true });
  ps(['-Command', [
    'Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem',
    '$zip = [IO.Compression.ZipFile]::Open($env:FIXTURE_ZIP, "Create")',
    'try { foreach ($entry in "MeguLit.exe", "setup/setup-runtime.ps1") {',
    '  [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $env:FIXTURE $entry), "MeguLit/$entry")',
    '} } finally { $zip.Dispose() }',
  ].join('\n')], { FIXTURE: packageRoot, FIXTURE_ZIP: zip });
  ps(['-File', 'tools/package-setup-exe.ps1', '-ZipPath', zip, '-OutputPath', exe]);
  const bytes = fs.readFileSync(exe);
  assert.equal(bytes.subarray(0, 2).toString(), 'MZ');
  assert.ok(bytes.indexOf(fs.readFileSync(zip)) >= 0, 'the signed-update ZIP is embedded byte-for-byte');

  const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const harness = path.join(temp, 'harness.exe');
  execFileSync(compiler, [
    '/nologo', '/codepage:65001', '/main:SetupLauncherTest', '/out:' + harness,
    '/reference:System.Windows.Forms.dll', '/reference:System.IO.Compression.dll',
    '/reference:System.IO.Compression.FileSystem.dll',
    path.join(repo, 'setup', 'SetupLauncher.cs'), path.join(__dirname, 'helpers', 'SetupLauncherTest.cs'),
  ], { cwd: repo, encoding: 'utf8', windowsHide: true });
  execFileSync(harness, [zip, temp], { encoding: 'utf8', timeout: 15000, windowsHide: true });
  assert.equal(ps(['-File', path.join(__dirname, 'helpers', 'setup-exe-target.ps1'), '-Work', temp]).trim(), 'verified');
});

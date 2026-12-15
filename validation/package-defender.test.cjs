// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const path = require('node:path');

test('PR 脚本扫描只在 Defender 定义可用且未过期时继续，即使更新 RPC 失败', {skip:process.platform !== 'win32'}, () => {
  // Exercise the workflow up to scanner discovery, without touching local Defender.
  const workflow = readFileSync(path.join(__dirname, '../.github/workflows/package-defender.yml'), 'utf8');
  const gate = workflow.match(/\$ErrorActionPreference = 'Stop'[\s\S]*?(?=\$scanner = )/)[0];
  const script = `
    function Update-MpSignature { if ($failUpdate) { throw 'RPC failed' } }
    function Get-MpComputerStatus { return $state }
    function Write-Warning { 'warning' }
    foreach ($failUpdate in $false, $true) {
      foreach ($stale in $false, $true, $null) {
        foreach ($version in '1.0', '') {
          $state = @{ AntivirusEnabled = $true; AntivirusSignatureVersion = $version; DefenderSignaturesOutOfDate = $stale }
          try {
            & { ${gate} }
            'scan'
          } catch { 'stop' }
        }
      }
    }`;
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    {windowsHide:true, encoding:'utf8'});
  const expected = ['scan', 'stop', 'stop', 'stop', 'stop', 'stop'];
  assert.deepEqual(output.trim().split(/\r?\n/), [...expected, ...expected.flatMap(result => ['warning', result])]);
});

test('Defender waits for service and provider before updating and scanning both jobs', {skip:process.platform !== 'win32'}, () => {
  const workflow = readFileSync(path.join(__dirname, '../.github/workflows/package-defender.yml'), 'utf8');
  const release = readFileSync(path.join(__dirname, '../tools/scan-release-package.ps1'), 'utf8');
  const [pr, packages] = workflow.split(/\n  packages:/);
  const results = [];
  for (const [job, source, marker] of [[pr, pr, 'Update-MpSignature'], [packages, release, './tools/scan-release-package.ps1']]) {
    const before = job.slice(0, job.indexOf(marker));
    const wait = before.match(/run: (\.\/\.github\/workflows\/wait-defender\.ps1)/)?.[1] ?? '';
    const gate = source.match(/\$ErrorActionPreference = 'Stop'[\s\S]*?(?=\$scanner = )/)[0];
    const script = `
      $ErrorActionPreference = 'Stop'
      function Get-Service($Name) {
        if ($Name -ne 'WinDefend' -or $case -eq 'missing') { throw 'not found' }
        $service = [pscustomobject]@{ Status = 'Stopped'; StartType = 'Automatic' }
        if ($case -eq 'disabled') { $service.StartType = 'Disabled' }
        if ($case -eq 'running') { $service.Status = 'Running'; $global:ready = $true }
        if ($case -eq 'pending') { $service.Status = 'StartPending' }
        $service | Add-Member ScriptMethod Start {
          $global:started = $true
          if ($this.Status -eq 'StartPending') { throw 'duplicate start' }
          $this.Status = 'StartPending'
        }
        $service | Add-Member ScriptMethod WaitForStatus {
          param($target, $timeout)
          if ($this.Status -ne 'StartPending' -or $target -ne 'Running' -or $timeout.TotalSeconds -ne 30) { throw 'bad wait' }
          $this.Status = 'Running'
          $global:ready = $true
        }
        $service
      }
      function Start-Sleep {}
      function Write-Host {}
      function Get-MpComputerStatus {
        $global:polls++
        if (!$global:ready -or $global:polls -eq 1 -or $case -eq 'timeout') { throw 'Provider load failure' }
        if ($global:polls -eq 2) { return }
        $global:available = $true
        @{ AntivirusEnabled = $true; AMServiceEnabled = $true; AntivirusSignatureVersion = '1'; DefenderSignaturesOutOfDate = $false }
      }
      function Update-MpSignature { $global:updated = $true; $global:early = !$global:available }
      foreach ($case in 'cold','running','missing','disabled','timeout','pending') {
        $global:ready = $global:started = $global:available = $global:updated = $global:early = $false
        $global:polls = 0
        try {
          ${wait}
          & { ${gate} }
          $result = 'scan'
        } catch { $result = $_.Exception.Message }
        "$case $started $updated $early $result"
      }`;
    results.push(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      {cwd:path.join(__dirname, '..'), windowsHide:true, encoding:'utf8'}).trim().split(/\r?\n/));
  }
  for (const lines of results) {
    assert.equal(lines[0], 'cold True True False scan');
    assert.equal(lines[1], 'running False True False scan');
    assert.match(lines[2], /^missing False False False .*WinDefend.*not found/i);
    assert.match(lines[3], /^disabled False False False .*WinDefend.*disabled/i);
    assert.match(lines[4], /^timeout True False False .*timed out.*Provider load failure/i);
    assert.equal(lines[5], 'pending False True False scan');
  }
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const path = require('node:path');

const workflow = readFileSync(path.join(__dirname, '../.github/workflows/package-defender.yml'), 'utf8');
const [pr, packages] = workflow.split(/\n  packages:/);
function preparation(job) {
  const step = job.match(/- name: Prepare Defender [\s\S]*?(?=\n      - name: Scan )/)[0];
  assert.match(step, /timeout-minutes: 2\s/);
  return step.split('run: |')[1];
}

test('PR 脚本扫描只在 Defender 定义可用且未过期时继续，即使更新 RPC 失败', {skip:process.platform !== 'win32'}, () => {
  const gate = preparation(pr);
  const script = `
    function Get-Service { @{ Status = 'Running'; StartType = 'Automatic' } }
    function Write-Host {}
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
    {cwd:path.join(__dirname, '..'), windowsHide:true, encoding:'utf8'});
  const expected = ['scan', 'stop', 'stop', 'stop', 'stop', 'stop'];
  assert.deepEqual(output.trim().split(/\r?\n/), [...expected, ...expected.flatMap(result => ['warning', result])]);
});

test('Defender waits for service and provider before updating and scanning both jobs', {skip:process.platform !== 'win32'}, () => {
  const results = [];
  for (const job of [pr, packages]) {
    const gate = preparation(job);
    const script = `
      $ErrorActionPreference = 'Stop'
      function Get-Service($Name) {
        if ($Name -ne 'WinDefend' -or $case -eq 'missing') { throw 'not found' }
        $service = [pscustomobject]@{ Status = 'Stopped'; StartType = 'Automatic' }
        if ($case -eq 'disabled') { $service.StartType = 'Disabled' }
        if ($case -in 'running','rpc' -or $global:ready) { $service.Status = 'Running'; $global:ready = $true }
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
      function Write-Warning {}
      function Get-MpComputerStatus {
        $global:polls++
        if ($case -in 'rpc','restart','offline','stale') {
          if ($global:updated -and ($global:polls -eq 1 -or $case -eq 'offline')) { throw 'Provider load failure' }
          $global:available = $true
          return @{ AntivirusEnabled = $true; AMServiceEnabled = $true; AntivirusSignatureVersion = '1'; DefenderSignaturesOutOfDate = ($global:updated -and $case -eq 'stale') }
        }
        if (!$global:ready -or $global:polls -eq 1 -or $case -eq 'timeout') { throw 'Provider load failure' }
        if ($global:polls -eq 2) { return }
        $global:available = $true
        @{ AntivirusEnabled = $true; AMServiceEnabled = $true; AntivirusSignatureVersion = '1'; DefenderSignaturesOutOfDate = $false }
      }
      function Update-MpSignature {
        if ($global:updated) { throw 'duplicate update' }
        $global:updated = $true
        $global:early = !$global:available
        $global:polls = 0
        if ($case -eq 'rpc') { throw 'RPC failed' }
      }
      foreach ($case in 'cold','running','missing','disabled','timeout','pending','rpc','restart','offline','stale') {
        $global:ready = $global:started = $global:available = $global:updated = $global:early = $false
        $global:polls = 0
        try {
          & { ${gate} }
          $result = 'scan'
        } catch { $result = $_.Exception.Message }
        "$case $started $updated $early $result"
      }`;
    results.push(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      {cwd:path.join(__dirname, '..'), windowsHide:true, encoding:'utf8'}).trim().split(/\r?\n/));
  }
  assert.equal(results[0][6], 'rpc False True False scan');
  assert.equal(results[1][6], 'rpc False True False RPC failed');
  for (const lines of results) {
    assert.equal(lines[0], 'cold True True False scan');
    assert.equal(lines[1], 'running False True False scan');
    assert.match(lines[2], /^missing False False False .*WinDefend.*not found/i);
    assert.match(lines[3], /^disabled False False False .*WinDefend.*disabled/i);
    assert.match(lines[4], /^timeout True False False .*timed out.*Provider load failure/i);
    assert.equal(lines[5], 'pending False True False scan');
    assert.equal(lines[7], 'restart True True False scan');
    assert.match(lines[8], /^offline True True False .*timed out.*Provider load failure/i);
    assert.match(lines[9], /^stale True True False .*definitions/i);
  }
});

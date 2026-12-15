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

const mockPlatform = `
  function Get-ChildItem {
    if ($source -eq 'legacy') { return }
    foreach ($version in 1,3,2) {
      [pscustomobject]@{ FullName = "MockScanner$version"; VersionInfo = @{ FileVersionRaw = $version } }
    }
  }
  function Get-Item { [pscustomobject]@{ FullName = 'LegacyScanner' } }
  function Add-Content { param($LiteralPath, $Value, $Encoding) $global:exported = $Value }
  function Write-Host {}
  function Get-Service { @{ Status = 'Running'; StartType = 'Automatic' } }
`;

test('RPC failure leaves stale definitions; MpCmdRun updates from the default source then MMPC only on failure', {skip:process.platform !== 'win32'}, () => {
  for (const job of [pr, packages]) {
    const script = `
      ${mockPlatform}
      function Write-Warning {}
      function Update-MpSignature { $global:events += 'RPC'; throw 'RPC failed' }
      function Get-MpComputerStatus {
        @{ AntivirusEnabled = $true; AMServiceEnabled = $true; AntivirusSignatureVersion = '1'; DefenderSignaturesOutOfDate = !$global:fresh }
      }
      function MockScanner3 {
        $global:events += ($args -join ' ')
        $global:fresh = $source -eq 'default' -or ($source -eq 'fallback' -and $args[1] -eq '-MMPC')
        $global:LASTEXITCODE = [int](!$global:fresh)
      }
      function LegacyScanner {
        $global:events += ($args -join ' ')
        $global:fresh = $true
        $global:LASTEXITCODE = 0
      }
      foreach ($source in 'default','fallback','failed','legacy') {
        $global:fresh = $false
        $global:events = @()
        $global:exported = ''
        try { Update-MpSignature } catch { }
        try { & { ${preparation(job)} }; $result = 'scan' } catch { $result = 'stop' }
        "$($events -join '|') $result $exported"
      }`;
    const lines = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
      {cwd:path.join(__dirname, '..'), windowsHide:true, encoding:'utf8'}).trim().split(/\r?\n/);
    assert.equal(lines[0], 'RPC|-SignatureUpdate scan DEFENDER_SCANNER=MockScanner3');
    assert.equal(lines[1], 'RPC|-SignatureUpdate|-SignatureUpdate -MMPC scan DEFENDER_SCANNER=MockScanner3');
    assert.match(lines[2], /^RPC\|-SignatureUpdate\|-SignatureUpdate -MMPC stop\b/);
    assert.equal(lines[3], 'RPC|-SignatureUpdate scan DEFENDER_SCANNER=LegacyScanner');
  }
});

test('PR 脚本扫描只在 Defender 定义可用且未过期时继续，即使两种更新源都失败', {skip:process.platform !== 'win32'}, () => {
  const gate = preparation(pr);
  const script = `
    ${mockPlatform}
    function MockScanner3 { $global:LASTEXITCODE = [int]$failUpdate }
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
      ${mockPlatform}
      function Get-Service($Name) {
        if ($Name -ne 'WinDefend' -or $case -eq 'missing') { throw 'not found' }
        $service = [pscustomobject]@{ Status = 'Stopped'; StartType = 'Automatic' }
        if ($case -eq 'disabled') { $service.StartType = 'Disabled' }
        if ($case -in 'running','failedUpdate' -or $global:ready) { $service.Status = 'Running'; $global:ready = $true }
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
      function Write-Warning {}
      function Get-MpComputerStatus {
        $global:polls++
        if ($case -in 'failedUpdate','restart','offline','stale') {
          if ($global:updated -and ($global:polls -eq 1 -or $case -eq 'offline')) { throw 'Provider load failure' }
          $global:available = $true
          return @{ AntivirusEnabled = $true; AMServiceEnabled = $true; AntivirusSignatureVersion = '1'; DefenderSignaturesOutOfDate = ($global:updated -and $case -eq 'stale') }
        }
        if (!$global:ready -or $global:polls -eq 1 -or $case -eq 'timeout') { throw 'Provider load failure' }
        if ($global:polls -eq 2) { return }
        $global:available = $true
        @{ AntivirusEnabled = $true; AMServiceEnabled = $true; AntivirusSignatureVersion = '1'; DefenderSignaturesOutOfDate = $false }
      }
      function MockScanner3 {
        if ($global:updated -and $args[1] -ne '-MMPC') { throw 'duplicate update' }
        $global:updated = $true
        $global:early = !$global:available
        $global:polls = 0
        $global:LASTEXITCODE = [int]($case -eq 'failedUpdate')
      }
      foreach ($case in 'cold','running','missing','disabled','timeout','pending','failedUpdate','restart','offline','stale') {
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
  assert.equal(results[0][6], 'failedUpdate False True False scan');
  assert.match(results[1][6], /^failedUpdate False True False Defender MMPC update failed/);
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

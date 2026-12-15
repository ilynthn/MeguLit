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

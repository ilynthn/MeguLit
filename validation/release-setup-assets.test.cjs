// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('a release stays drafted until GitHub reports the right digests for both files', {
  skip: process.platform !== 'win32',
}, () => {
  const output = execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(__dirname, 'helpers', 'release-setup-assets.ps1'),
  ], { cwd: path.join(__dirname, '..'), encoding: 'utf8', windowsHide: true });
  assert.equal(output.trim(), 'verified');
});

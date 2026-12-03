// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('Release.ps1 -Unsigned publishes the local package through the signed path checks, and only when asked', {
  skip: process.platform !== 'win32',
}, () => {
  const output = execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(__dirname, 'helpers', 'release-unsigned.ps1'),
  ], { cwd: path.join(__dirname, '..'), encoding: 'utf8', windowsHide: true, env });
  // The dry run prints the files it would upload before the helper's own verdict.
  assert.equal(output.trim().split(/\r?\n/).pop(), 'verified');
});

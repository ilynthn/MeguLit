// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Windows PowerShell 5.1 reads a .ps1 without a BOM in the system code page, so any Chinese or Japanese text in it
// comes out garbled (v1.4.27's release page showed 「猬?Windows 瀹夎绋嬪簭」 and 「涓枃」 from Release.ps1).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('every PowerShell script with non-ASCII text starts with a UTF-8 BOM', () => {
  const root = path.join(__dirname, '..');
  const files = execFileSync('git', ['ls-files', '*.ps1'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const missing = files.filter(f => {
    const b = fs.readFileSync(path.join(root, f));
    const bom = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf;
    return !bom && b.some(x => x > 0x7f);
  });
  assert.deepEqual(missing, []);
});

test('Windows PowerShell 5.1 reads the release page download label and Chinese heading from Release.ps1', { skip: process.platform !== 'win32' }, () => {
  // Parse only (no execution): the string literals Release.ps1 writes into the release body, as powershell.exe sees them.
  const env = { ...process.env };
  delete env.PSModulePath; // pwsh's module path breaks 5.1 module loading (same as release-unsigned.test.cjs)
  const file = path.join(__dirname, '..', 'tools', 'Release.ps1').replace(/'/g, "''");
  const script = "$t=$null;$e=$null;$a=[System.Management.Automation.Language.Parser]::ParseFile('" + file + "',[ref]$t,[ref]$e);" +
    "$v=$a.FindAll({param($n) $n -is [System.Management.Automation.Language.StringConstantExpressionAst] -or " +
    "$n -is [System.Management.Automation.Language.ExpandableStringExpressionAst]},$true)|ForEach-Object{$_.Value};" +
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Console]::Out.Write(($v -join [char]10))";
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { encoding: 'utf8', windowsHide: true, env });
  assert.match(out, /Windows 安装程序 \/ Windows installer/);
  assert.match(out, /<summary><b>中文<\/b><\/summary>/);
});

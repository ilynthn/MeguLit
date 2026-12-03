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

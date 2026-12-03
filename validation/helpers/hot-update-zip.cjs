// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

module.exports = function makeZip(dir, files, manifest) {
  const source = path.join(dir, 'zsrc', 'MeguLit');
  for (const [name, body] of Object.entries(files)) {
    const target = path.join(source, ...name.split('/'));
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.writeFileSync(target, body);
  }
  fs.writeFileSync(path.join(source, 'hot.json'), JSON.stringify(manifest));
  const zip = path.join(dir, 'hot-src.zip');
  // Match the release ZIP, including its MeguLit base directory, independently of installed PowerShell modules.
  const env = {...process.env, S: source, Z: zip};
  delete env.PSModulePath;
  const command = [
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    'if(Test-Path -LiteralPath $env:Z){Remove-Item -LiteralPath $env:Z -Force}',
    '[IO.Compression.ZipFile]::CreateFromDirectory($env:S,$env:Z,[IO.Compression.CompressionLevel]::Optimal,$true)'
  ].join('; ');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {windowsHide: true, env});
  assert.equal(result.status, 0, String(result.stderr));
  return zip;
};

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');

const {readAt} = require('../../../services/original-engines/file-key.cjs');
let cached;

function il2cpp(data) {
  const file = path.join(data, 'il2cpp_data', 'Metadata', 'global-metadata.dat');
  const stat = fs.statSync(file, {throwIfNoEntry:false});
  if (!stat || stat.size < 32) return false;
  if (cached?.file === file && cached.size === stat.size && cached.mtime === stat.mtimeMs) return cached.match;
  const header = readAt(file, 0, 32);
  const offset = header.readUInt32LE(24), length = header.readUInt32LE(28);
  let match = false;
  if (header.readUInt32LE(0) === 0xfab11baf && offset >= 32 && offset + length <= stat.size) {
    const names = readAt(file, offset, length);
    match = ['Utage','AdvScenarioData','AdvEngine'].every(s => names.includes('\0'+s+'\0'));
  }
  cached = {file,size:stat.size,mtime:stat.mtimeMs,match};
  return match;
}

function matches(exe) {
  const {dir, name} = path.parse(exe);
  const data = path.join(dir, name + '_Data');
  return fs.existsSync(path.join(data, 'Managed', 'Utage.dll')) || il2cpp(data);
}

module.exports = {engine:'utage', parent:'unity', matches, settings:{draw:{roles:true},source:{scriptSemantics:true,speakerColors:true,scriptNameLines:true,scriptWholeBox:true,utageMarkup:true}}};

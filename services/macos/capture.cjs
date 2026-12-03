// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path = require('node:path');
const {execFile} = require('node:child_process');

function executable(root) { return path.join(root, 'runtime', 'megulit-capture'); }

async function gameFrame(root, bound, run = execFile) {
  if (!bound || !Number.isInteger(bound.owner) || bound.owner <= 0 || bound.owner > 0x7fffffff ||
      !Number.isInteger(bound.id) || bound.id <= 0 || bound.id > 0xffffffff) return '';
  return new Promise(resolve => {
    run(executable(root), ['capture', String(bound.owner), String(bound.id)],
      {timeout: 4000, maxBuffer: 16 * 1024 * 1024, encoding: 'buffer'}, (error, bytes) => {
        if (error || !Buffer.isBuffer(bytes) || bytes.length < 4 ||
            bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return resolve('');
        resolve(bytes.toString('base64'));
      });
  });
}
module.exports = {executable, gameFrame};

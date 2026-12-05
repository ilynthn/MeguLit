// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path'), { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const windowsTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
async function run(args, signal) {
  try {
    const command = exec(fs.existsSync(windowsTar) ? windowsTar : 'tar', args, { windowsHide:true, maxBuffer:16 * 1024 ** 2,
      env:{ ...process.env, LC_ALL:'C' }, signal });
    command.child.stdin.end();
    return (await command).stdout;
  } catch (e) { signal?.throwIfAborted(); throw Object.assign(Error('IMPORT_EXTRACT_FAILED'), { detail:String(e.stderr || '').trim().slice(-300) }); }
}
const extract = (archive, directory, { signal, exclusive = false } = {}) => run(exclusive
  ? ['-xkf', archive, '--no-same-owner', '--no-same-permissions', '-C', directory]
  : ['-xf', archive, '-C', directory], signal);
const inventory = (archive, signal) => run(['--numeric-owner', '-tvf', archive], signal);
module.exports = { extract, inventory };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const childProcess = require('node:child_process');
const {createInterface} = require('node:readline');

const marker = 'MEGULIT_PROBE_READY';
const readyLine = "[Console]::Error.WriteLine('" + marker + "')";

// PowerShell startup (including Add-Type where needed) and the actual system
// query can hang independently. Keep the query's budget for the query itself.
function runProbe(args, {timeout, env, input, exec} = {}) {
  if (exec) return Promise.resolve().then(() => exec('powershell.exe', args, {timeout, input}));
  return new Promise(resolve => {
    let timer, expired = false;
    const child = childProcess.execFile('powershell.exe', args, {windowsHide:true, env, encoding:'utf8', maxBuffer:4 << 20},
      (error, out) => { clearTimeout(timer); resolve(error || expired ? null : out); });
    const expire = () => { expired = true; child.kill(); };
    const lines = createInterface({input:child.stderr});
    const onReady = line => {
      if (line !== marker || expired) return;
      lines.off('line', onReady);
      clearTimeout(timer);
      timer = setTimeout(expire, timeout);
    };
    timer = setTimeout(expire, 30000);
    lines.on('line', onReady);
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

module.exports = {runProbe, readyLine};

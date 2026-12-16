// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const childProcess = require('node:child_process');
const {createInterface} = require('node:readline');

const startupTimeout = 30000;
const compiling = 'MEGULIT_PROBE_COMPILING';
const compilingLine = "[Console]::Error.WriteLine('" + compiling + "')";
const marker = 'MEGULIT_PROBE_READY';
const readyLine = "[Console]::Error.WriteLine('" + marker + "')";

// Startup, optional compilation and the query can each hang independently.
// Only real forward progress earns a new deadline, once per stage.
function runProbe(args, {timeout, env, input, exec} = {}) {
  if (exec) return Promise.resolve().then(() => exec('powershell.exe', args, {timeout, input}));
  return new Promise(resolve => {
    let timer, expired = false, startedCompile = false;
    const child = childProcess.execFile('powershell.exe', args, {windowsHide:true, env, encoding:'utf8', maxBuffer:4 << 20},
      (error, out) => { clearTimeout(timer); resolve(error || expired ? null : out); });
    const expire = () => { expired = true; child.kill(); };
    const lines = createInterface({input:child.stderr});
    const onProgress = line => {
      if (expired) return;
      if (line === compiling && !startedCompile) {
        startedCompile = true;
        clearTimeout(timer);
        timer = setTimeout(expire, startupTimeout);
        return;
      }
      if (line !== marker) return;
      lines.off('line', onProgress);
      clearTimeout(timer);
      timer = setTimeout(expire, timeout);
    };
    timer = setTimeout(expire, startupTimeout);
    lines.on('line', onProgress);
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

module.exports = {runProbe, readyLine, compilingLine};

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* temporary diagnosis: logs the debugging pipe of every browser a test starts */
const cp = require('node:child_process'), fs = require('node:fs'), path = require('node:path');
const out = process.env.FLAKE_TRACE, real = cp.spawn, t0 = Date.now();
let n = 0;
if (out) cp.spawn = function (bin, args, options) {
  const child = real.apply(this, arguments);
  if (!/msedge/i.test(String(bin)) || !child.stdio?.[4]) return child;
  const id = ++n, log = s => fs.appendFileSync(out, `${((Date.now() - t0) / 1000).toFixed(2)} #${id} ${s}\n`);
  log('spawn ' + args.join(' ')); child.on('exit', c => log('exit ' + c));
  const write = child.stdio[3].write.bind(child.stdio[3]);
  let folder = '';
  child.stdio[3].write = (s, ...rest) => { log('> ' + String(s).slice(0, 260));
    const m = /"downloadPath":("[^"]*")/.exec(s); if (m) folder = JSON.parse(m[1]);
    return write(s, ...rest); };
  let packet = '';
  child.stdio[4].on('data', d => { packet += d; for (let i; (i = packet.indexOf('\0')) >= 0; packet = packet.slice(i + 1)) log('< ' + packet.slice(0, i).slice(0, 300)); });
  let last = '';
  const timer = setInterval(() => { if (!folder) return; let s = ''; try { s = fs.readdirSync(folder).map(f => f + ':' + fs.statSync(path.join(folder, f)).size).join(' '); } catch {} if (s !== last) log('dir ' + (last = s)); }, 250);
  timer.unref(); child.on('exit', () => clearInterval(timer));
  return child;
};

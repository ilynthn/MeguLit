// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* temporary diagnosis: slowest browser answers, completed → file taken, close → process exit */
const lines = require('node:fs').readFileSync(process.argv[2], 'utf8').split('\n'), sent = new Map(), slow = [], out = [];
const completed = {}, closed = {};
for (const line of lines) {
  const m = /^([\d.]+) #(\d+) (\S+) ?(.*)$/.exec(line); if (!m) continue;
  const at = +m[1], n = m[2];
  if (m[3] === '>') { const id = /"id":(\d+),"method":"([^"]+)"/.exec(m[4]); if (id) { sent.set(n + ':' + id[1], [at, id[2]]); if (id[2] === 'Browser.close') closed[n] = at; } }
  if (m[3] === '<') { const id = /^\{"id":(\d+)/.exec(m[4]), s = id && sent.get(n + ':' + id[1]); if (s) { slow.push([at - s[0], n, s[1]]); sent.delete(n + ':' + id[1]); }
    if (/Browser\.downloadProgress.*"completed"/.test(m[4])) completed[n] = at; }
  if (m[3] === 'exit' && closed[n]) out.push(`#${n} close→exit ${(at - closed[n]).toFixed(1)}`);
  if (m[3] === 'dir' && !m[4].trim()) for (const k of Object.keys(completed)) { out.push(`#${k} completed→taken ${(at - completed[k]).toFixed(1)}`); delete completed[k]; }
}
slow.sort((a, b) => b[0] - a[0]);
console.log('   ' + out.join(', ') + ' | slowest ' + slow.slice(0, 3).map(s => `#${s[1]} ${s[2]} ${s[0].toFixed(1)}`).join(', ') + (sent.size ? ' | unanswered ' + [...sent].map(([k, v]) => k + ' ' + v[1] + '@' + v[0]).join(', ') : ''));

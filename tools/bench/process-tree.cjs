// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

function tree(rows, root) {
  const byParent = new Map(), seen = new Set();
  let first;
  for (const row of rows) {
    if (row.pid === root) first = row;
    if (!byParent.has(row.parent)) byParent.set(row.parent, []);
    byParent.get(row.parent).push(row);
  }
  if (!first) throw Error('Benchmark process has exited');
  const result = [first];
  seen.add(first.pid);
  for (const p of result) {
    for (const child of byParent.get(p.pid) || []) {
      if (child.birth < p.birth || seen.has(child.pid)) continue;
      result.push(child);
      seen.add(child.pid);
    }
  }
  return result;
}

const round = n => Math.round(n * 100) / 100;
function summarize({time, rows}, previous, cpus = os.cpus().length) {
  const before = new Map(previous?.rows.map(p => [p.pid, p]));
  let ws = 0, priv = 0, cpu = 0, handles = 0;
  for (const p of rows) {
    ws += p.ws;
    priv += p.priv;
    handles += p.handles;
    const old = before.get(p.pid);
    if (old?.birth === p.birth) cpu += Math.max(0, p.cpu - old.cpu);
  }
  // CPU in 100 ns ticks, wall time in ms. Report % of the entire machine.
  const ms = previous && time - previous.time;
  return {processes:rows.length, workingMiB:round(ws / 2**20), privateMiB:round(priv / 2**20), handles,
    cpuPct:ms > 0 ? round(cpu / (100 * ms * cpus)) : null, intervalMs:ms > 0 ? Math.round(ms) : null};
}

// Compile once in the newly-created test directory, using the same compiler
// as run-isolated. Timestamp in the collector, before counters are read.
function sample(pid, root) {
  const exe = path.join(root,'ProcessSnapshot.exe');
  const opts = {encoding:'utf8', windowsHide:true, timeout:10000};
  if (!fs.existsSync(exe)) {
    const csc = path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
    execFileSync(csc,['/nologo','/out:'+exe,path.join(__dirname,'ProcessSnapshot.cs')],opts);
  }
  const [stamp,...lines] = execFileSync(exe,[String(pid)],opts).trim().split(/\r?\n/);
  const rows = lines.map(line => {
    const [id, parent, birth, ws, priv, cpu, handles, ...name] = line.split(' ');
    return {pid:+id, parent:+parent, birth, ws:+ws, priv:+priv, cpu:+cpu, handles:+handles, name:name.join(' ')};
  });
  return {time:+stamp, rows:tree(rows, pid)};
}

module.exports = {tree, summarize, sample};

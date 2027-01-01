#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* core/reading-rules.cjs over folders of MeguLit logs, read only:
     node tools/reading-rules.cjs <folder> [<folder> ...] [--json] [--text] [--all]
   A folder is searched for every folder inside it that holds a hook-events.log. --text prints the lines too: they are the game's script, so
   keep that output on this computer. --all also lists the folders with nothing to report. Exit code 1 when something was found. */
const fs = require('node:fs'), path = require('node:path'), rules = require('../core/reading-rules.cjs');

/* a log and the part of it that was rotated away; cut: its beginning is gone */
function read(dir) {
  const logs = { cut: [] };
  for (const name of rules.LOGS) {
    const now = path.join(dir, name + '.log'), old = now + '.previous', parts = [old, now].filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8'));
    logs[name] = parts.join('\n'); if (parts.length > 1) logs.cut.push(name);
  }
  return logs;
}
function folders(root, depth = 8, out = []) {
  let list; try { list = fs.readdirSync(root, { withFileTypes: true }); } catch { return out; }
  if (list.some(f => f.name === 'hook-events.log')) out.push(root);
  if (depth) for (const f of list) if (f.isDirectory() && f.name !== 'node_modules') folders(path.join(root, f.name), depth - 1, out);
  return out;
}
const inspect = (dir, options) => rules.run(read(dir), options);
function print(dir, r) {
  const seen = Object.entries(r.checked).filter(([, n]) => n).map(([k, n]) => k + ' ' + n).join(', ') || 'nothing to check';
  console.log(`\n${dir}\n  checked: ${seen}`);
  for (const f of r.findings) console.log(`  ${f.at} ${f.rule}/${f.mechanism} ${f.engine || '-'} after=${f.after}${f.line !== undefined ? ' line=' + f.line : ''}${f.chars ? ' chars=' + f.chars : ''}${f.ms ? ' ' + f.ms + ' ms' : ''}${f.detail ? ' | ' + f.detail : ''}${f.text ? ' | ' + f.text.replace(/\s+/g, ' ') : ''}`);
}
function main(argv) {
  const flags = new Set(argv.filter(a => a.startsWith('--'))), roots = argv.filter(a => !a.startsWith('--'));
  if (!roots.length) { console.error('node tools/reading-rules.cjs <folder> [...] [--json] [--text] [--all]'); return 2; }
  const rows = [], totals = {}; let found = 0;
  for (const dir of [...new Set(roots.flatMap(r => folders(path.resolve(r))))]) {
    const r = inspect(dir, { text: flags.has('--text') }); found += r.findings.length;
    for (const f of r.findings) { const k = `${f.rule}/${f.mechanism}`; (totals[k] ||= {})[f.engine || '-'] = (totals[k][f.engine || '-'] || 0) + 1; }
    if (flags.has('--json')) rows.push({ dir, ...r }); else if (r.findings.length || flags.has('--all')) print(dir, r);
  }
  if (flags.has('--json')) console.log(JSON.stringify(rows)); else { console.log('\nby mechanism'); for (const [k, v] of Object.entries(totals).sort()) console.log(`  ${k}: ` + Object.entries(v).map(([e, n]) => `${e} ${n}`).join(', ')); }
  return found ? 1 : 0;
}
module.exports = { read, folders, inspect };
if (require.main === module) process.exitCode = main(process.argv.slice(2));

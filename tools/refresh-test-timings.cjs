// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Refreshes tools/test-timings.json from CI. Every Tests shard uploads test-file-times-<n> (tools/test-file-times.mjs);
   this downloads them from the most recent green CI runs and stores each file's median, so the shards stay balanced
   as tests are added or get slower. Only runs whose every shard uploaded its record are used.
   Usage: node tools/refresh-test-timings.cjs [--runs 8] [--repo owner/name]
   Needs the GitHub CLI (gh), signed in. Commit the updated tools/test-timings.json in its own pull request. */
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { readTimings, mergeTimings, writeTimings, testFiles, shards } = require('./test-shards.cjs');

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const wanted = Number(opt('--runs', '8'));
const repo = opt('--repo', 'ilynthn/MeguLit');
const gh = argv => execFileSync('gh', [...argv, '--repo', repo], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 });

const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'ci.yml'), 'utf8');
const shardCount = workflow.match(/^\s+shard: \[([\d, ]+)\]/m)[1].split(',').length;

const runs = JSON.parse(gh(['run', 'list', '--workflow', 'ci.yml', '--status', 'success', '--limit', String(wanted * 4),
  '--json', 'databaseId']));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-test-timings-'));
const records = [];
let used = 0;
try {
  for (const { databaseId } of runs) {
    if (used >= wanted) break;
    const runDir = path.join(dir, String(databaseId));
    try { gh(['run', 'download', String(databaseId), '--pattern', 'test-file-times-*', '--dir', runDir]); } catch { continue; }
    const found = fs.existsSync(runDir) ? fs.readdirSync(runDir).map(d => path.join(runDir, d, 'test-file-times.json')).filter(f => fs.existsSync(f)) : [];
    // Runs from before a shard-count change are fine too: a run counts once its shards cover most of the current files.
    const recs = found.map(f => readTimings(f));
    const covered = new Set(recs.flatMap(Object.keys));
    if (!recs.length || testFiles().filter(f => covered.has(f)).length < testFiles().length * 0.9) continue;
    records.push(...recs);
    used++;
    console.log('run ' + databaseId + ': ' + recs.length + ' shard records');
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
if (!used) { console.error('no green CI run with test-file-times artifacts'); process.exit(1); }
const timings = mergeTimings(records);
writeTimings(timings);
console.log('recorded ' + Object.keys(timings).length + ' of ' + testFiles().length + ' test files from ' + used + ' runs');
shards(testFiles(), timings, shardCount).forEach((s, i) =>
  console.log('shard ' + (i + 1) + '/' + shardCount + ': ' + (s.total / 60000).toFixed(1) + ' min predicted'));

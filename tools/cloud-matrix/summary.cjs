// SPDX-License-Identifier: GPL-3.0-or-later
// One table out of all sealed results: node summary.cjs <folder of .sealed files> '["S01",...]'. Public: numbers, verdicts and reason codes only.
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { open } = require('./seal.cjs');
function read(folder, planned) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'sum-'));
  try { return planned.map(id => { const f = path.join(folder, id + '.sealed'); if (!fs.existsSync(f)) return { id, verdict: 'not-run', reasons: [{ code: 'no-result' }] }; open(f, path.join(t, id)); const r = path.join(t, id, 'result.json'); return fs.existsSync(r) ? JSON.parse(fs.readFileSync(r, 'utf8')) : { id, verdict: 'not-run', reasons: [{ code: 'no-result' }] }; }); }
  finally { fs.rmSync(t, { recursive: true, force: true }); }
}
if (require.main === module) {
  const rows = read(process.argv[2], JSON.parse(process.argv[3])), count = v => rows.filter(r => r.verdict === v).length;
  console.log(`pass ${count('pass')}, partial ${count('partial')}, fail ${count('fail')}, not run ${count('not-run')}\n\n| Sample | Verdict | Reasons |\n|---|---|---|`);
  for (const r of rows) console.log(`| ${r.id} | ${r.verdict || 'not-run'} | ${r.reasons.map(x => x.code).join(', ')} |`);
}

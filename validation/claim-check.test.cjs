// SPDX-License-Identifier: GPL-3.0-or-later
/* tools/claim-check.cjs reads HANDOFF.md tables and sorts its arguments; the gh and git calls are not exercised here. */
const test = require('node:test'), assert = require('node:assert/strict');
const { classifyArgs, overlap, tableRows, branchesIn } = require('../tools/claim-check.cjs');

const HANDOFF = `# HANDOFF
## 已适配的游戏

| 游戏 | VNDB | 发行版 | 引擎 | 状态 | 谁 | PR / seed |
|---|---|---|---|---|---|---|
| 千恋＊万花 | v19073 | 待补 | KiriKiri | verified | 魚魚棟 | kirikiri/senren-banka |

## 进行中

| 谁 | 做什么 | issue | 分支 | 开始 | 状态 |
|---|---|---|---|---|---|
| 魚魚棟 | 名字框 | — | fix/revert-1436、fix/speaker-name-channel | 11-29 | 等 CI |
| 魚魚棟 | 文库迁移 | — | （未开） | 11-29 | 暂停 |
`;

test('arguments split into keywords, files and VNDB works', () => {
  const r = classifyArgs(['原声', 'services/reader.cjs', 'web/', 'V19073', 'HANDOFF.md', '--no-fetch'], new Set(['HANDOFF.md']));
  assert.deepEqual(r.keywords, ['原声']);
  assert.deepEqual(r.files, ['services/reader.cjs', 'web/', 'HANDOFF.md']);
  assert.deepEqual(r.vndb, ['v19073']);
  assert.equal(r.fetch, false);
});

test('a trailing slash covers the directory, a plain path only itself', () => {
  assert.deepEqual(overlap(['web/'], ['web/app.js', 'services/reader.cjs']), ['web/app.js']);
  assert.deepEqual(overlap(['web/app.js'], ['web/app.json', 'web/app.js']), ['web/app.js']);
});

test('table rows come from their own section only, without header and divider', () => {
  const doing = tableRows(HANDOFF, '进行中');
  assert.equal(doing.length, 2);
  assert.equal(doing[0][1], '名字框');
  assert.deepEqual(tableRows(HANDOFF, '已适配的游戏').map((r) => r[1]), ['v19073']);
  assert.deepEqual(tableRows(HANDOFF, '没有这节'), []);
});

test('branch cells list several branches and skip placeholders', () => {
  assert.deepEqual(branchesIn('fix/revert-1436、fix/speaker-name-channel'), ['fix/revert-1436', 'fix/speaker-name-channel']);
  assert.deepEqual(branchesIn('（未开）'), []);
});

const { staleRow, doneLine, sweep, prRefs, tableLines } = require('../tools/claim-check.cjs');
const pr = (number, state, headRefName, at = '2026-11-28T17:00:00Z') => [number, { number, state, headRefName, at }];
const PRS = new Map([pr(1439, 'MERGED', 'fix/revert-1436'), pr(1442, 'OPEN', 'fix/speaker-name-channel'),
  pr(1420, 'MERGED', 'fix/game-voice-replay'), pr(1330, 'CLOSED', 'fix/old'), pr(1436, 'MERGED', 'fix/name-hide')]);
const row = (branch, state, what = '某事') => ['魚魚棟', what, '—', branch, '11-28', state];

test('only the 状态 cell names the PRs of a row', () => {
  assert.deepEqual(prRefs('等 CI（PR #1439 撤回、PR #1442 按引擎）'), [1439, 1442]);
  assert.equal(staleRow(row('fix/game-voice-replay', '等合并（PR #1420）', '跟进 #1436'), PRS)[0].number, 1420);
});

test('a row stays live while any of its PRs or branches is open, or it says 在做', () => {
  assert.equal(staleRow(row('fix/revert-1436、fix/speaker-name-channel', '等 CI（PR #1439）'), PRS), null);
  assert.equal(staleRow(row('fix/x', '等 CI（PR #1439）；按引擎声明在做'), PRS), null);
  assert.equal(staleRow(row('fix/x', '等 CI（PR #9999）'), PRS), null, 'unknown PR: cannot judge');
  assert.equal(staleRow(row('（未开）', '暂停：等合并'), PRS), null, 'no PR and no branch');
  assert.equal(staleRow(row('（未开）', '暂停：等 #1439 合并'), PRS), null, 'a paused row names the PR it waits for');
});

test('a row without #numbers is judged by the PRs of its branches', () => {
  assert.equal(staleRow(row('fix/game-voice-replay', '等合并'), PRS)[0].number, 1420);
  assert.equal(staleRow(row('fix/never-pushed', '等 CI'), PRS), null);
});

test('done line carries the merge day in Beijing time, and closed-only rows are marked 放弃', () => {
  assert.equal(doneLine(row('b', 's', '点原声'), [PRS.get(1420)]), '- 11-29 · 魚魚棟 · 点原声 · — · #1420');
  assert.match(doneLine(row('b', 's'), [PRS.get(1330)]), /#1330（放弃：PR 已关闭未合并）$/);
});

test('sweep drops the stale rows and puts their lines on top of the done list, keeping CRLF', () => {
  const handoff = HANDOFF.replace(/\n/g, '\r\n');
  const stale = tableLines(handoff, '进行中').slice(0, 1).map((r) => ({ line: r.line, done: '- 新' }));
  const out = sweep(handoff, '# done\r\n\r\n- 旧\r\n', stale);
  assert.equal(tableLines(out.handoff, '进行中').length, 1);
  assert.ok(out.handoff.includes('\r\n') && !/[^\r]\n/.test(out.handoff));
  assert.equal(out.done, '# done\r\n\r\n- 新\r\n- 旧\r\n');
});

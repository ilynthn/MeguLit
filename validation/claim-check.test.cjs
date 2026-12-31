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

test('done line carries the merge day in Beijing time, and a given-up PR is marked 放弃', () => {
  assert.equal(doneLine(row('b', 's', '点原声'), [PRS.get(1420)]), '- 11-29 · 魚魚棟 · 点原声 · — · #1420');
  assert.match(doneLine(row('b', 's'), [PRS.get(1330)], new Map([[1330, '放弃：PR 已关闭未合并']])), /#1330（放弃：PR 已关闭未合并）$/);
});

test('sweep drops the stale rows and puts their lines on top of the done list, keeping CRLF', () => {
  const handoff = HANDOFF.replace(/\n/g, '\r\n');
  const stale = tableLines(handoff, '进行中').slice(0, 1).map((r) => ({ line: r.line, done: '- 新' }));
  const out = sweep(handoff, '# done\r\n\r\n- 旧\r\n', stale);
  assert.equal(tableLines(out.handoff, '进行中').length, 1);
  assert.ok(out.handoff.includes('\r\n') && !/[^\r]\n/.test(out.handoff));
  assert.equal(out.done, '# done\r\n\r\n- 新\r\n- 旧\r\n');
});

/* #2489: PRs closed because a collecting PR carried them in were archived as 放弃. The comments are the ones those PRs were closed with. */
const { sweepRows } = require('../tools/claim-check.cjs');
const said = (body, authorAssociation = 'OWNER') => ({ authorAssociation, body });
async function sweepOne(state, comments, prs) {
  const all = new Map(prs.map(([number, st, baseRefName = 'main']) => [number, { number, state: st, baseRefName, headRefName: 'b' + number, at: '2026-12-15T19:06:28Z' }]));
  const line = { line: '| x |', cells: row('（无）', state) };
  const out = await sweepRows([line], all, async (n) => (n in comments ? comments[n] : []));
  return { done: out.stale[0]?.done.split(' · ').pop(), review: out.review[0]?.why.join('；') };
}

test('a closed PR that another PR carried into main is archived with that PR, not as 放弃', async () => {
  const merged = [[2364, 'CLOSED'], [2420, 'MERGED']];
  assert.equal((await sweepOne('等合并（#2364）', { 2364: [said('bot 摘要 #1', 'NONE'), said('已包含在 #2420，随它合入 main。')] }, merged)).done, '#2364（随 #2420 合入）');
  assert.equal((await sweepOne('等合并（#2317）', { 2317: [said('已随 #2353（squash 7eeba4af0）一起合入 main：#2353 包含本 PR 的全部提交，且 CI 全绿。')] }, [[2317, 'CLOSED'], [2353, 'MERGED']])).done, '#2317（随 #2353 合入）');
  assert.equal((await sweepOne('等合并（#2355、#2366）', { 2355: [said('已包含在 #2420，随它合入 main。')], 2366: [said('已包含在 #2420，随它合入 main。')] }, [[2355, 'CLOSED'], [2366, 'CLOSED'], [2420, 'MERGED']])).done, '#2355、#2366（随 #2420 合入）');
});

test('a merged PR keeps its plain number, a given-up one says so, and a mixed row marks each PR', async () => {
  assert.equal((await sweepOne('#10', {}, [[10, 'MERGED']])).done, '#10');
  assert.equal((await sweepOne('#11', { 11: [said('方向不对，放弃。')] }, [[11, 'CLOSED']])).done, '#11（放弃：PR 已关闭未合并）');
  assert.equal((await sweepOne('#10、#11、#12', { 11: [said('放弃')], 12: [said('已并入 #20，已合入 main')] }, [[10, 'MERGED'], [11, 'CLOSED'], [12, 'CLOSED'], [20, 'MERGED']])).done, '#10、#11（放弃：PR 已关闭未合并）、#12（随 #20 合入）');
});

test('a row stays for a person when the comments do not settle it', async () => {
  const prs = [[11, 'CLOSED'], [20, 'MERGED'], [21, 'OPEN'], [22, 'MERGED', 'feat/stack'], [23, 'MERGED']];
  for (const [comments, why] of [
    [null, /读不到/], [[], /没说去向/], [[said('已包含在 #20，随它合入 main。', 'NONE')], /没说去向/],
    [[said('已包含在 #21，随它合入 main。')], /#21 没有合入 main/], [[said('已包含在 #22，随它合入 main。')], /#22 没有合入 main/], [[said('已包含在 #99，随它合入 main。')], /#99 没有合入 main/],
    [[said('等随 #20 合入 main 后重开')], /不明确/], [[said('没有随 #20 合入 main')], /不明确/], [[said('部分包含在 #20，已合入 main')], /不明确/], [[said('包含在 #20')], /不明确/],
    [[said('已随 #20 合入 main'), said('已随 #23 合入 main')], /不明确/], [[said('已随 #20 合入 main'), said('放弃')], /不明确/],
    [[said('放弃，改用 #20')], /不明确/], [[said('> 已随 #20 合入 main\n\n看过了')], /没说去向/]]) {
    const r = await sweepOne('#11', { 11: comments }, prs);
    assert.equal(r.done, undefined, JSON.stringify(comments)); assert.match(r.review, why, JSON.stringify(comments));
  }
});

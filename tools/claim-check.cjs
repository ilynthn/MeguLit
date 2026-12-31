// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Pre-work duplicate check: prints only the rows that collide with the work you are about to start, so an agent does
   not have to read all of HANDOFF.md (16 KB, edited 180 times in a week) before every task.
     node tools/claim-check.cjs [关键词...] [文件或目录/...] [v<VNDB 号>...] [--no-fetch] [--json]
   Each argument is sorted by shape: a tracked path or anything with a slash is a file (a trailing slash means the
   whole directory), v<digits> is a VNDB work, everything else is a keyword (case-insensitive substring).
   With no file argument, the files this branch changes against origin/main (committed and uncommitted) are used.
   It reports, newest data first (origin/main is fetched unless --no-fetch):
     - open PRs that change the same files (the real source of merge conflicts), and open PRs whose title or branch
       matches a keyword; the PR for the current branch is skipped
     - HANDOFF.md 进行中 rows that match a keyword, and rows whose pushed branch (no PR yet) changes the same files
     - HANDOFF.md 已适配的游戏 rows for each VNDB work
     - docs/HANDOFF-done.md lines and merged PRs that match a keyword (already done: do not redo)
   Exit code 1 when an open PR or in-progress row collides, 0 otherwise.
   A 进行中 row whose PRs (the #numbers in its 状态 cell, or the PRs of its branches) are all merged or closed, and whose
   状态 says neither 在做 nor 暂停, is stale: it is not reported as a collision, only counted.
     node tools/claim-check.cjs --sweep
   moves the stale rows from HANDOFF.md to the top of docs/HANDOFF-done.md in the working tree (rule 3 of HANDOFF.md); commit
   the two files and push them to main. A PR closed unmerged is looked up in its own comments: 「已随 #N 合入 main」 with #N
   merged to main is written as such, 「放弃」 as given up; a row with any other closed PR stays and is listed for a person. */
const fs = require('node:fs'), path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const LIMIT = 5;
const DONE = 'docs/HANDOFF-done.md';

function git(args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}
function run(cmd, args) {
  return new Promise((resolve) => execFile(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 },
    (err, stdout) => resolve(err ? null : stdout)));
}

/* Sort arguments into keywords, files and VNDB works. */
function classifyArgs(argv, tracked) {
  const out = { keywords: [], files: [], vndb: [], fetch: true, json: false, sweep: false };
  for (const a of argv) {
    if (a === '--no-fetch') out.fetch = false;
    else if (a === '--sweep') out.sweep = true;
    else if (a === '--json') out.json = true;
    else if (/^v\d+$/i.test(a)) out.vndb.push(a.toLowerCase());
    else if (a.includes('/') || a.includes('\\') || tracked.has(a)) out.files.push(a.replace(/\\/g, '/').replace(/^\.\//, ''));
    else out.keywords.push(a);
  }
  return out;
}

/* A file argument ending in "/" covers everything under it. */
function overlap(mine, theirs) {
  const hits = [];
  for (const t of theirs) {
    if (mine.some((m) => (m.endsWith('/') ? t.startsWith(m) : t === m))) hits.push(t);
  }
  return hits;
}

function matchesAny(text, keywords) {
  const low = String(text || '').toLowerCase();
  return keywords.some((k) => low.includes(k.toLowerCase()));
}

/* Rows of the markdown table under a "## <heading>" in HANDOFF.md: { line (as written), cells (trimmed) }. */
function tableLines(markdown, heading) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start < 0) return [];
  const rows = [];
  for (let i = start + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    const l = lines[i].trim();
    if (!l.startsWith('|') || /^\|[\s|:-]+\|$/.test(l)) continue;
    rows.push({ line: lines[i], cells: l.slice(1, l.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim()) });
  }
  return rows.slice(1); /* drop the header row */
}
const tableRows = (markdown, heading) => tableLines(markdown, heading).map((r) => r.cells);

/* PR numbers a 进行中 row points at: only the 状态 cell, since 做什么 often names the PR being reverted or followed up. */
const prRefs = (state) => [...new Set([...String(state || '').matchAll(/#(\d+)/g)].map((m) => Number(m[1])))];

/* The PRs a 进行中 row stands for, or null when the row is still live or cannot be judged. prs: number -> {state,
   headRefName, at}; a row is stale only when every PR it names (or, naming none, every PR of its branches) is known and
   merged or closed, none of its branches has an open PR, and its 状态 says neither 在做 nor 暂停. */
function staleRow(cells, prs) {
  const [, , , branchCell, , state] = cells;
  if (/在做|暂停/.test(state || '')) return null; /* 暂停：等 #1400 names a dependency, not the row's own PR */
  const branches = branchesIn(branchCell);
  const all = [...prs.values()];
  if (all.some((p) => p.state === 'OPEN' && branches.includes(p.headRefName))) return null;
  let refs = prRefs(state).map((n) => prs.get(n));
  if (!refs.length) refs = branches.map((b) => all.find((p) => p.headRefName === b));
  if (!refs.length || refs.some((p) => !p || p.state === 'OPEN')) return null;
  return refs;
}

/* What became of a PR closed unmerged, from its comments ([{authorAssociation, body}], null when they could not be read):
   {mark} for the done line, or {review: why} when a person has to look. Only people who can close PRs here are believed, and
   only one plain statement: 「已随 #N 合入 main」 with #N merged to main, or 「放弃」. */
const TRUSTED = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
const INTO = /(?:包含在|并入|合进|随)\s*(?:PR\s*)?#(\d+)/g;
const UNSURE = /未|没|尚|等|待|若|如果|部分|将|计划|不|再|[?？]/;
function closedFate(comments, prs) {
  if (!Array.isArray(comments)) return { review: '评论读不到' };
  const said = comments.filter((c) => TRUSTED.has(c.authorAssociation))
    .flatMap((c) => String(c.body || '').replace(/```[\s\S]*?```|^\s*>.*$/gm, '').split(/[。；;\r\n]+/));
  const into = new Set();
  let unsure = false, dropped = false;
  for (const s of said) {
    const named = [...s.matchAll(INTO)].map((m) => Number(m[1]));
    if (named.length) {
      if (UNSURE.test(s) || !/合入|合并/.test(s) || !/main|主线/.test(s)) unsure = true;
      else named.forEach((n) => into.add(n));
    } else if (/放弃|废弃|不做了/.test(s)) {
      if (/#\d+|[不没未别]放弃|[?？]|如果|若/.test(s)) unsure = true;
      else dropped = true;
    }
  }
  if (unsure || into.size > 1 || (into.size && dropped)) return { review: '评论说法不一或不明确' };
  if (into.size) {
    const [n] = into, target = prs.get(n);
    if (target?.state !== 'MERGED' || target.baseRefName !== 'main') return { review: `评论说随 #${n} 合入，但 #${n} 没有合入 main` };
    return { mark: `随 #${n} 合入` };
  }
  return dropped ? { mark: '放弃：PR 已关闭未合并' } : { review: '评论没说去向' };
}

/* HANDOFF-done.md line for a stale row: "- MM-DD · 谁 · 做什么 · issue · PR". marks: PR number -> what became of a closed
   one (closedFate); one mark shared by every PR of the row is written once, at the end. */
function doneLine(cells, refs, marks = new Map()) {
  const [who, what, issue] = cells;
  const last = refs.map((p) => p.at).filter(Boolean).sort().pop();
  const day = last ? new Date(Date.parse(last) + 8 * 3600e3).toISOString().slice(5, 10) : '--';
  const mark = (p) => (marks.has(p.number) ? `（${marks.get(p.number)}）` : '');
  const shared = refs.every((p) => mark(p) === mark(refs[0]));
  const pr = shared ? refs.map((p) => `#${p.number}`).join('、') + mark(refs[0]) : refs.map((p) => `#${p.number}${mark(p)}`).join('、');
  return `- ${day} · ${who} · ${what} · ${issue || '—'} · ${pr}`;
}

/* The rows --sweep moves (stale: line + done line) and those a person has to look at (review: what + why). comments(n)
   resolves to the comments of PR n, or null when they cannot be read. */
async function sweepRows(rows, prs, comments) {
  const stale = [], review = [];
  for (const row of rows) {
    const refs = staleRow(row.cells, prs);
    if (!refs) continue;
    const marks = new Map(), why = [];
    for (const p of refs.filter((x) => x.state !== 'MERGED')) {
      const fate = closedFate(await comments(p.number), prs);
      if (fate.mark) marks.set(p.number, fate.mark); else why.push(`#${p.number} ${fate.review}`);
    }
    if (why.length) review.push({ what: row.cells[1], why });
    else stale.push({ line: row.line, done: doneLine(row.cells, refs, marks) });
  }
  return { stale, review };
}

/* Remove the stale rows from HANDOFF.md and put their done lines on top of HANDOFF-done.md's list. */
function sweep(handoff, done, stale) {
  const nl = handoff.includes('\r\n') ? '\r\n' : '\n', dnl = done.includes('\r\n') ? '\r\n' : '\n';
  const drop = new Set(stale.map((s) => s.line));
  const kept = handoff.split(/\r?\n/).filter((l) => !drop.has(l)).join(nl);
  const lines = done.split(/\r?\n/);
  let at = lines.findIndex((l) => l.startsWith('- '));
  if (at < 0) at = lines.length;
  lines.splice(at, 0, ...stale.map((s) => s.done));
  return { handoff: kept, done: lines.join(dnl) };
}

/* Branch names written in a 分支 cell: "fix/a、fix/b", "（未开）" -> ["fix/a", "fix/b"]. */
function branchesIn(cell) {
  return String(cell || '').split(/[、,，\s]+/).filter((b) => /^[\w.-]+\/[\w./-]+$/.test(b));
}

const clip = (s, n = 48) => { s = String(s).replace(/\s+/g, ' '); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

function repoSlug() {
  const url = git(['remote', 'get-url', 'origin']).trim();
  const m = url.match(/github\.com[:/]([^/]+\/[^/.]+)/);
  return m ? m[1] : 'ilynthn/MeguLit';
}

function myFiles() {
  const names = new Set();
  const add = (s) => s.split(/\r?\n/).filter(Boolean).forEach((f) => names.add(f));
  try { add(git(['diff', '--name-only', 'origin/main...HEAD'])); } catch {}
  try { add(git(['diff', '--name-only', 'HEAD'])); } catch {}
  try { add(git(['ls-files', '--others', '--exclude-standard'])); } catch {}
  return [...names];
}

async function main() {
  let tracked = new Set();
  try { tracked = new Set(git(['ls-files']).split(/\r?\n/)); } catch {}
  const opt = classifyArgs(process.argv.slice(2), tracked);
  if (opt.fetch) { try { git(['fetch', '-q', 'origin', 'main']); } catch {} }
  const branch = (() => { try { return git(['rev-parse', '--abbrev-ref', 'HEAD']).trim(); } catch { return ''; } })();
  const autoFiles = opt.files.length === 0;
  const files = autoFiles ? myFiles() : opt.files;
  const slug = repoSlug();
  const show = (p) => { try { return git(['show', `origin/main:${p}`]); } catch { return fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p), 'utf8') : ''; } };
  const handoff = show('HANDOFF.md'), done = show(DONE);

  const [openJson, allJson] = await Promise.all([
    opt.sweep ? '[]' : run('gh', ['pr', 'list', '-R', slug, '--state', 'open', '--limit', '200',
      '--json', 'number,title,headRefName,author,files']),
    run('gh', ['pr', 'list', '-R', slug, '--state', 'all', '--limit', '3000',
      '--json', 'number,state,headRefName,baseRefName,mergedAt,closedAt'])]);
  const prs = new Map();
  for (const p of allJson ? JSON.parse(allJson) : []) prs.set(p.number, { ...p, at: p.mergedAt || p.closedAt });
  const staleOf = (cells) => (allJson ? staleRow(cells, prs) : null);

  if (opt.sweep) {
    if (!allJson) { console.error('gh pr list 失败，没挪任何行'); return 2; }
    const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
    const norm = (s) => s.replace(/\r\n/g, '\n');
    if (norm(read('HANDOFF.md')) !== norm(handoff) || norm(read(DONE)) !== norm(done)) {
      console.error('工作区的 HANDOFF.md / docs/HANDOFF-done.md 和 origin/main 不一样：先更新到 origin/main 再挪'); return 2;
    }
    const { stale, review } = await sweepRows(tableLines(handoff, '进行中'), prs, async (n) => {
      const out = await run('gh', ['pr', 'view', String(n), '-R', slug, '--json', 'comments']);
      return out && JSON.parse(out).comments;
    });
    if (review.length) {
      console.log(`要人看的（${review.length} 行，没挪）：在 PR 里评论「已随 #N 合入 main」或「放弃」后重跑，或手动归档`);
      review.forEach((x) => console.log(`  ${clip(x.what)}：${x.why.join('；')}`));
    }
    if (!stale.length) { console.log(review.length ? '没有可以自动挪的行' : '没有过期的行'); return 0; }
    const out = sweep(read('HANDOFF.md'), read(DONE), stale);
    fs.writeFileSync(path.join(ROOT, 'HANDOFF.md'), out.handoff);
    fs.writeFileSync(path.join(ROOT, DONE), out.done);
    stale.forEach((s) => console.log(clip(s.done, 100)));
    console.log(`挪走 ${stale.length} 行。看一眼 git diff，再只提交这两个文件直推 main。`);
    return 0;
  }

  const open = openJson ? JSON.parse(openJson).filter((p) => p.headRefName !== branch) : null;
  const openHeads = new Set((open || []).map((p) => p.headRefName));

  const r = { files, autoFiles, keywords: opt.keywords, vndb: opt.vndb, openFiles: [], openKeyword: [], doing: [],
    doingFiles: [], adapted: [], done: [], merged: [], stale: 0, warnings: [] };
  if (!open) r.warnings.push('gh pr list 失败：没查 open PR');
  if (!allJson) r.warnings.push('查不到 PR 状态：进行中的过期行也当成在做');

  for (const p of open || []) {
    const hit = overlap(files, (p.files || []).map((f) => f.path));
    const who = p.author && p.author.login;
    if (hit.length) r.openFiles.push({ pr: p.number, branch: p.headRefName, who, title: p.title, files: hit });
    else if (opt.keywords.length && matchesAny(`${p.title} ${p.headRefName}`, opt.keywords))
      r.openKeyword.push({ pr: p.number, branch: p.headRefName, who, title: p.title });
  }

  const doing = tableRows(handoff, '进行中');
  const pending = [];
  for (const row of doing) {
    const [who, what, , cell, , state] = row;
    if (branchesIn(cell).includes(branch)) continue;
    if (staleOf(row)) { r.stale++; continue; }
    if (opt.keywords.length && matchesAny(row.join(' '), opt.keywords)) r.doing.push({ who, what, branch: cell, state });
    for (const b of branchesIn(cell)) if (!openHeads.has(b) && files.length) pending.push({ b, who, what });
  }
  /* Branches registered as in progress but without an open PR: compare the pushed branch, if any, with main. */
  await Promise.all(pending.map(async ({ b, who, what }) => {
    const out = await run('gh', ['api', `repos/${slug}/compare/main...${encodeURIComponent(b)}`, '--jq', '[.files[].filename]']);
    if (!out) return; /* not pushed yet */
    const hit = overlap(files, JSON.parse(out));
    if (hit.length) r.doingFiles.push({ who, what, branch: b, files: hit });
  }));

  for (const v of opt.vndb) {
    for (const row of tableRows(handoff, '已适配的游戏')) if (row.some((c) => c.toLowerCase() === v)) r.adapted.push({ vndb: v, row });
  }

  if (opt.keywords.length) {
    r.done = done.split(/\r?\n/).filter((l) => l.startsWith('- ') && matchesAny(l, opt.keywords));
    for (const k of opt.keywords) {
      const out = await run('gh', ['pr', 'list', '-R', slug, '--state', 'merged', '--limit', String(LIMIT),
        '--search', `${k} in:title`, '--json', 'number,title,mergedAt']);
      /* GitHub search splits CJK text loosely ("名字" finds unrelated titles), so keep exact substring hits only. */
      if (out) for (const p of JSON.parse(out)) if (matchesAny(p.title, [k]) && !r.merged.some((m) => m.pr === p.number))
        r.merged.push({ pr: p.number, title: p.title, mergedAt: String(p.mergedAt).slice(0, 10) });
    }
  }

  const collide = r.openFiles.length + r.openKeyword.length + r.doing.length + r.doingFiles.length > 0;
  if (opt.json) { process.stdout.write(JSON.stringify(r, null, 1) + '\n'); return collide ? 1 : 0; }

  const lines = [];
  const section = (title, items, fmt) => {
    if (!items.length) return;
    lines.push(`${title}（${items.length}）`);
    items.slice(0, LIMIT).forEach((x) => lines.push('  ' + fmt(x)));
    if (items.length > LIMIT) lines.push(`  …另有 ${items.length - LIMIT} 条，加 --json 看全部`);
  };
  const fileList = (fs) => clip(fs.join(' '), 60);
  section('撞文件的 open PR', r.openFiles, (x) => `#${x.pr} ${x.who} ${x.branch}「${clip(x.title, 36)}」 ${fileList(x.files)}`);
  section('撞文件的进行中分支（还没开 PR）', r.doingFiles, (x) => `${x.who} ${x.branch}「${clip(x.what, 36)}」 ${fileList(x.files)}`);
  section('关键词命中的 open PR', r.openKeyword, (x) => `#${x.pr} ${x.who} ${x.branch}「${clip(x.title)}」`);
  section('关键词命中的进行中', r.doing, (x) => `${x.who}「${clip(x.what)}」 ${clip(x.branch, 30)} | ${clip(x.state, 30)}`);
  section('已适配', r.adapted, (x) => `${x.vndb} ${clip(x.row.join(' | '), 90)}`);
  section('已完成（HANDOFF-done）', r.done, (x) => clip(x.slice(2), 90));
  section('已合并 PR', r.merged, (x) => `#${x.pr} ${x.mergedAt}「${clip(x.title)}」`);
  r.warnings.forEach((w) => lines.push('注意：' + w));
  if (r.stale) lines.push(`「进行中」有 ${r.stale} 行的 PR 都已合并或关闭，没算撞车；跑 --sweep 挪进 HANDOFF-done。`);
  const scope = `${files.length} 个文件${autoFiles ? '（本分支改动）' : ''}`;
  lines.push(collide ? `有撞车：先和上面的人确认再动手。查了 ${scope}。` : `无冲突。查了 ${scope}。`);
  process.stdout.write(lines.join('\n') + '\n');
  return collide ? 1 : 0;
}

module.exports = { classifyArgs, overlap, tableRows, tableLines, branchesIn, matchesAny, prRefs, staleRow, closedFate, doneLine, sweepRows, sweep };
if (require.main === module) main().then((code) => { process.exitCode = code; });

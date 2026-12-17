// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const {
  FULL_SHARDS, SHARD_TARGET_MS, shards, shardPlan, ciMatrix, testFiles, readFileList, readTimings, mergeTimings,
  detectBrowserFiles,
} = require('../tools/test-shards.cjs');
const script = path.join(__dirname, '..', 'tools', 'test-shards.cjs');

test('every test file lands in exactly one shard, whatever the timings', () => {
  const files = testFiles(), timings = readTimings();
  for (const count of [1, 2, 3, 5]) {
    const all = shards(files, timings, count).flatMap(s => s.files);
    assert.equal(all.length, files.length, count + ' shards');
    assert.deepEqual([...all].sort(), files, count + ' shards');
  }
});

test('long files are spread out and files without a record count as the median', () => {
  // e has no record: it counts as the median 90, so b and e share a shard and the two short files join a.
  const s = shards(['a', 'b', 'c', 'd', 'e'], { a: 100, b: 90, c: 10, d: 10 }, 2);
  assert.deepEqual(s.map(x => x.files), [['a', 'c', 'd'], ['b', 'e']]);
  assert.deepEqual(s.map(x => x.total), [120, 180]);
});

test('the real-time replay consumes all test slots while it runs alone', () => {
  const replay = 'validation/games-regression.test.cjs';
  const files = [replay, 'a', 'b', 'c', 'd'];
  const timings = { [replay]: 100, a: 90, b: 90, c: 90, d: 90 };
  const assigned = shards(files, timings, 2, 3);
  assert.deepEqual(assigned, [
    { total: 300, files: [replay] },
    { total: 360, files: ['a', 'b', 'c', 'd'] },
  ]);
});

test('recorded timings keep each file\'s median across runs and drop files that no longer exist', () => {
  const runs = [{ a: 100, b: 10, gone: 5 }, { a: 400, b: 12 }, { a: 120, b: 11, c: 7 }];
  assert.deepEqual(mergeTimings(runs, ['a', 'b', 'c']), { a: 120, b: 11, c: 7 });
});

test('with the recorded timings, every CI shard is planned to finish its tests within 15 minutes', () => {
  // Four shards took 20-29 minutes against the job's 30-minute limit and one was cancelled (#1994). The workflow's shard
  // count and tools/test-timings.json must keep every shard well inside it; refresh with tools/refresh-test-timings.cjs.
  const count = FULL_SHARDS;
  const files = testFiles(), timings = readTimings();
  assert.ok(files.filter(f => Number.isFinite(timings[f])).length >= files.length * 0.9, 'most test files have a recorded time');
  for (const [i, s] of shards(files, timings, count).entries()) {
    assert.ok(s.total <= 15 * 60000, `shard ${i + 1}/${count} is planned at ${(s.total / 60000).toFixed(1)} minutes`);
  }
});

test('a pull request gets one shard per 12 recorded minutes of its selected tests, and runs only those', t => {
  const files = ['a', 'b', 'c', 'd', 'e', 'f'];
  const min = 60000;
  const timings = { a: 5 * min, b: 4 * min, c: 3 * min, d: 3 * min, e: 2 * min, f: 1 * min };
  assert.equal(SHARD_TARGET_MS, 12 * min);
  // 3 + 1 minutes: one shard with both files.
  assert.deepEqual(ciMatrix(files, timings, ['c', 'f']), { shard: [1], files: ['c', 'f'] });
  // 5 + 4 + 3 + 3 = 15 minutes: two shards; a file outside the suite (deleted, or not a test) is dropped.
  const four = ciMatrix(files, timings, ['d', 'a', 'gone', 'b', 'c']);
  assert.deepEqual(four, { shard: [1, 2], files: ['a', 'b', 'c', 'd'] });
  const split = shards(four.files, timings, four.shard.length).map(s => s.files);
  assert.deepEqual([...split.flat()].sort(), four.files, 'each selected file runs in exactly one shard');
  assert.ok(split.every(list => list.length > 0), 'no shard is empty');
  // Never more than a full run's shards, however long the selection.
  const many = Array.from({ length: 40 }, (_, i) => 'x' + i);
  assert.equal(ciMatrix([...many, 'y'], Object.fromEntries(many.map(f => [f, 4 * min])), many).shard.length, FULL_SHARDS);

  // The same, through the CLI the workflow calls, on the real suite.
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'test-shards-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const picked = testFiles().slice(0, 3);
  const list = path.join(dir, 'selected.txt');
  fs.writeFileSync(list, picked.join('\n'));
  const matrix = JSON.parse(execFileSync(process.execPath, [script, '--matrix', '--files', list], { encoding: 'utf8' }));
  assert.deepEqual(matrix, { shard: [1], files: picked });
  // A shard of the selection runs only selected files; a BOM and CRLF line ends in the list do not matter.
  const crlf = path.join(dir, 'selected-crlf.txt');
  fs.writeFileSync(crlf, '\uFEFF' + picked.join('\r\n') + '\r\n');
  const run = execFileSync(process.execPath, [script, '1', '1', '--files', crlf], { encoding: 'utf8' }).trim().split(/\r?\n/);
  assert.deepEqual(run, picked);
});

test('a pull request that selects no test runs no shard, and a whole-suite selection runs the full shards', t => {
  const files = testFiles(), timings = readTimings();
  assert.deepEqual(ciMatrix(files, timings, []), { shard: [], files: [] });
  assert.throws(() => ciMatrix(files, timings, ['validation/no-such.test.cjs']), /missing from suite/);
  const full = { shard: Array.from({ length: FULL_SHARDS }, (_, i) => i + 1), files: null };
  assert.deepEqual(ciMatrix(files, timings, files), full);
  assert.deepEqual(ciMatrix(files, timings, null), full);
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [script, '--matrix'], { encoding: 'utf8' })), full);
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'test-shards-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const empty = path.join(dir, 'selected.txt');
  fs.writeFileSync(empty, '');
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [script, '--matrix', '--files', empty], { encoding: 'utf8' })),
    { shard: [], files: [] });
});

test('the pull request selection the workflow makes: full shards for shared ground, none for a change no test reaches', t => {
  // The syntax job's steps on a small repository: tools/changed-tests.cjs --base HEAD^1 --rev HEAD --out, then the matrix.
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-shards-git-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args],
    { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
  const write = (f, text) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); };
  const suite = ['validation/a.test.cjs', 'validation/b.test.cjs', 'validation/c.test.cjs'];
  write('core/a.cjs', 'module.exports = 1;\n');
  write('core/b.cjs', 'module.exports = 2;\n');
  write('docs/notes.txt', 'notes\n');
  write('.github/workflows/ci.yml', 'name: CI\n');
  write(suite[0], "require('../core/a.cjs');\n");
  write(suite[1], "require('../core/b.cjs');\n");
  write(suite[2], "require('../core/b.cjs');\n");
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  const changedTests = path.join(__dirname, '..', 'tools', 'changed-tests.cjs');
  const out = path.join(dir, 'selected.txt');
  const matrixAfter = (file, text) => {
    write(file, text);
    git('commit', '-q', '-am', 'change ' + file);
    execFileSync(process.execPath, [changedTests, '--root', dir, '--base', 'HEAD^1', '--rev', 'HEAD', '--out', out],
      { windowsHide: true, stdio: 'pipe' });
    return ciMatrix(suite, {}, readFileList(out));
  };
  const all = Array.from({ length: FULL_SHARDS }, (_, i) => i + 1);
  assert.deepEqual(matrixAfter('.github/workflows/ci.yml', 'name: CI 2\n'), { shard: all, files: null });
  assert.deepEqual(matrixAfter('docs/notes.txt', 'more notes\n'), { shard: [], files: [] });
  assert.deepEqual(matrixAfter('core/b.cjs', 'module.exports = 3;\n'), { shard: [1], files: [suite[1], suite[2]] });
});

test('the split is the same on every runner', () => {
  const files = testFiles(), timings = readTimings();
  assert.deepEqual(shards(files, timings, 3, 3), shards([...files].reverse(), timings, 3, 3));
});

test('shardPlan partitions every file into replay, browser, or standard lanes without overlap or omission', () => {
  const files = testFiles(), timings = readTimings();
  const browsers = detectBrowserFiles(files);
  assert.ok(browsers.has('validation/altt-panel-contrast.test.cjs'));
  assert.ok(browsers.has('validation/reader-log-panel.test.cjs'));
  assert.ok(!browsers.has('validation/games-regression.test.cjs'));
  assert.ok(!browsers.has('validation/layout-browser-stop.test.cjs'));
  assert.ok(!browsers.has('validation/test-windows-hidden.test.cjs'));

  const plan = shardPlan(files, timings, 3, 3);
  assert.deepEqual(plan, shardPlan([...files].reverse(), timings, 3, 3));
  const seen = [];
  for (const s of plan) {
    const laneFiles = [...s.replay, ...s.browser, ...s.standard];
    assert.deepEqual([...laneFiles].sort(), s.files);
    assert.ok(s.browser.length > 0, 'each shard receives browser tests');
    assert.ok(s.standard.length > 0 && s.standard.length < files.length * 0.5, 'standard files stay balanced across shards');
    seen.push(...laneFiles);
  }
  assert.equal(seen.length, files.length);
  assert.deepEqual([...seen].sort(), files);
});

test('unrecorded browser tests fall back to the browser median rather than the fast unit-test median', () => {
  const files = ['b1', 'b2', 'b_new', 's1', 's2', 's3', 's4'];
  const timings = { b1: 30000, b2: 20000, s1: 100, s2: 100, s3: 100, s4: 100 };
  const plan = shardPlan(files, timings, 2, 3, { browserFiles: ['b1', 'b2', 'b_new'] });
  // b1 (30s) goes to shard 0, b_new (browser median 30s) goes to shard 1, b2 (20s) goes to shard 0 or 1.
  // Crucially b1 and b_new are separated instead of treating b_new as 100 ms.
  assert.notEqual(plan[0].browser.includes('b1'), plan[0].browser.includes('b_new'));

  // When no browser file has a timing record yet, browser fallback drops back to the overall median.
  const noBrowserTimings = shardPlan(['b_new', 's1', 's2', 's3'], { s1: 1000, s2: 1000, s3: 1000 }, 2, 3, { browserFiles: ['b_new'] });
  assert.equal(noBrowserTimings[0].browser.length + noBrowserTimings[1].browser.length, 1);
  assert.equal(noBrowserTimings[0].standard.length + noBrowserTimings[1].standard.length, 3);
  // Shard without browser tests keeps all 3 slots and receives more standard work than the 2-slot browser shard.
  const withBrowser = noBrowserTimings.find(s => s.browser.length === 1);
  const withoutBrowser = noBrowserTimings.find(s => s.browser.length === 0);
  assert.ok(withoutBrowser.standard.length >= withBrowser.standard.length);
});

test('CLI --plan prints shard JSON lanes and exits 2 on invalid arguments', () => {
  const raw = execFileSync(process.execPath, [script, '--plan', '1', '3', '3'], { encoding: 'utf8' });
  const parsed = JSON.parse(raw);
  assert.ok(Array.isArray(parsed.replay) && Array.isArray(parsed.browser) && Array.isArray(parsed.standard));
  assert.ok(parsed.browser.length > 0 && parsed.standard.length > 0);
  assert.throws(
    () => execFileSync(process.execPath, [script, '--plan', '4', '3', '3'], { stdio: 'pipe' }),
    err => err.status === 2
  );
});

test('a CI shard runs an indirect browser fixture without competing test-file workers', {
  skip: process.platform !== 'win32',
}, t => {
  const fs = require('node:fs'), os = require('node:os');
  const root = path.join(__dirname, '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-shard-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const name of ['native', 'tools', 'validation', 'results']) fs.mkdirSync(path.join(dir, name));
  // Use the workflow's PowerShell, planner, Node runner and timing reporter with a tiny, offline suite.
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8').replaceAll('\r\n', '\n');
  // Step metadata (e.g. the id used by the cache save) can precede the shell.
  const unit = workflow.split(/^      - /m).find(text => text.startsWith('name: Unit and integration tests\n'));
  assert.match(unit, /^        shell: pwsh$/m);
  const step = unit.match(/^        run: \|\n((?:(?: {10}[^\n]*|)\n)+)/m)[1];
  const shardCount = FULL_SHARDS;
  assert.match(workflow, /^        shard: \$\{\{ fromJSON\(needs\.syntax\.outputs\.shards\) \}\}$/m);
  fs.writeFileSync(path.join(dir, 'run.ps1'), "\uFEFF$ErrorActionPreference='Stop'\n" + step
    .replace(/^ {10}/gm, '').replaceAll('$' + '{{ matrix.shard }}', '1')
    .replaceAll('$' + '{{ strategy.job-total }}', String(shardCount)));
  fs.writeFileSync(path.join(dir, 'native/Build-HookBridge.ps1'), '');
  for (const name of ['test-shards.cjs', 'test-discovery.cjs', 'test-file-times.mjs', 'no-live-relay.cjs', 'no-real-anki.cjs']) {
    fs.copyFileSync(path.join(root, 'tools', name), path.join(dir, 'tools', name));
  }

  // Record the actual interval during which a worker holds its fixture. One suite reaches it via a helper
  // like home-card-motion, one calls startEdge directly, and one represents an ordinary service test.
  fs.writeFileSync(path.join(dir, 'validation/fixture.cjs'), [
    "const fs = require('node:fs'), path = require('node:path');",
    "exports.record = async file => {",
    "  const start = Date.now();",
    "  await new Promise(resolve => setTimeout(resolve, 1000));",
    "  fs.writeFileSync(path.join('results', path.basename(file)), JSON.stringify([start, Date.now()]));",
    "};",
  ].join('\n'));
  for (let i = 0; i < shardCount; i++) {
    for (const [name, enter] of [['direct', 'startEdge'], ['helper', 'openHome'], ['service', 'serve']]) {
      fs.writeFileSync(path.join(dir, 'validation', name + i + '.test.cjs'),
        "const " + enter + " = require('./fixture.cjs').record;\n" +
        "require('node:test')('" + name + "', () => " + enter + "(__filename));\n");
    }
  }
  const env = { ...process.env, RUNNER_TEMP: dir, TEMP: dir, TMP: dir, MEGULIT_ROOT: dir, MEGULIT_WORK: dir,
    GITHUB_EVENT_NAME: 'pull_request' };
  delete env.NODE_TEST_CONTEXT;
  // A pull request run sets MEGULIT_TEST_LIST to its own selection; this fixture suite is not in it.
  delete env.MEGULIT_TEST_LIST;
  delete env.PSModulePath;
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'run.ps1'],
    { cwd: dir, env, windowsHide: true, stdio: 'pipe' });
  const files = fs.readdirSync(path.join(dir, 'results'));
  assert.deepEqual(files.map(f => f.replace(/\d+\.test\.cjs$/, '')).sort(), ['direct', 'helper', 'service']);
  const runs = files.map(file => ({ file, times: JSON.parse(fs.readFileSync(path.join(dir, 'results', file))) }))
    .sort((a, b) => a.times[0] - b.times[0]);
  for (let i = 1; i < runs.length; i++) {
    assert.ok(runs[i].times[0] >= runs[i - 1].times[1], runs[i].file + ' overlaps ' + runs[i - 1].file);
  }

  // A pull request's shard runs only the files of its selection (MEGULIT_TEST_LIST, one per line).
  fs.rmSync(path.join(dir, 'results'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'results'));
  fs.writeFileSync(path.join(dir, 'run.ps1'), "﻿$ErrorActionPreference='Stop'\n" + step
    .replace(/^ {10}/gm, '').replaceAll('$' + '{{ matrix.shard }}', '1').replaceAll('$' + '{{ strategy.job-total }}', '1'));
  const selected = ['validation/direct1.test.cjs', 'validation/service2.test.cjs'];
  fs.writeFileSync(path.join(dir, 'selected-tests.txt'), selected.join('\n'));
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'run.ps1'],
    { cwd: dir, env: { ...env, MEGULIT_TEST_LIST: path.join(dir, 'selected-tests.txt') }, windowsHide: true, stdio: 'pipe' });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'results')).sort(), selected.map(f => path.basename(f)));
});

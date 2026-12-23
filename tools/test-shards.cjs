// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Splits validation/*.test.cjs into CI shards of similar duration. tools/test-timings.json holds each file's
   recorded milliseconds (from tools/test-file-times.mjs); a file without a record counts as the median. Files go,
   longest first, to the shard with the least total so far, so every file lands in exactly one shard.
   CI runs the whole suite in FULL_SHARDS shards on pushes to main, tags and manual runs. A pull request runs only the
   tests its change reaches (tools/changed-tests.cjs) in as many shards as their recorded time needs at SHARD_TARGET_MS
   each, at most FULL_SHARDS, and none when nothing is selected (--matrix).
   Usage: node tools/test-shards.cjs <shard> <count> [parallelism]  prints that shard's files, one per line
          node tools/test-shards.cjs --plan <shard> <count> [parallelism]  prints JSON lanes {replay,browser,standard}
          node tools/test-shards.cjs --report <count>  prints each shard's predicted minutes
          node tools/test-shards.cjs --matrix  prints the CI matrix as JSON {shard:[1..n],files:[...]|null}; files is
            null when the whole suite runs
          node tools/test-shards.cjs --update <times.json>...  replaces the timings with the median of the recorded ones
          (tools/refresh-test-timings.cjs downloads the CI artifacts of recent green runs and runs --update on them)
   --files <list> (with any of the above but --update) limits the suite to the test files of <list>, one per line, as
   tools/changed-tests.cjs --out writes it. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const timingsFile = path.join(root, 'tools', 'test-timings.json');
/* The CI shard count of a full run; tools/refresh-test-timings.cjs and the tests read it from here. */
const FULL_SHARDS = 12;
/* A pull request gets one shard per this much recorded test time. */
const SHARD_TARGET_MS = 12 * 60000;
const REPLAY_TEST = 'validation/games-regression.test.cjs';
const BROWSER_TEST_RE = /\bstartEdge\s*\(|require\([^)\r\n(]*cardinal\/cdp|--headless=new/;
const NON_BROWSER_MOCKS = new Set([
  REPLAY_TEST,
  'validation/layout-browser-stop.test.cjs',
  'validation/test-windows-hidden.test.cjs',
]);

const { discover, isTest } = require('./test-discovery.cjs');
function testFiles(repoRoot = root) {
  return discover(repoRoot);
}

function readFileList(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map(f => f.trim().replace(/\\/g, '/')).filter(Boolean);
}

/* The files of the suite that the list names; the whole suite without a list. */
function scopeFiles(files, list) {
  if (!list) return files;
  const wanted = new Set(list);
  const scoped = files.filter(f => wanted.has(f));
  const found = new Set(scoped);
  for (const f of wanted) {
    if (isTest(f) && !found.has(f)) throw new Error('Selected test missing from suite: ' + f);
  }
  return scoped;
}

/* The CI tests matrix. selected is null for the whole suite, else the selected test files: a selection that covers the
   whole suite runs as a full run. Each shard gets about SHARD_TARGET_MS of recorded time. */
function ciMatrix(files, timings, selected = null) {
  const range = n => Array.from({ length: n }, (_, i) => i + 1);
  const scoped = scopeFiles(files, selected);
  if (scoped.length === files.length) return { shard: range(FULL_SHARDS), files: null };
  if (!scoped.length) return { shard: [], files: [] };
  const total = shardPlan(scoped, timings, 1)[0].total;
  return { shard: range(Math.min(FULL_SHARDS, Math.max(1, Math.ceil(total / SHARD_TARGET_MS)))), files: scoped };
}

function readTimings(file = timingsFile) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
}

function median(values) {
  if (!values.length) return 1;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function isBrowserTest(file, repoRoot = root) {
  if (NON_BROWSER_MOCKS.has(file)) return false;
  try {
    const src = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    return BROWSER_TEST_RE.test(src);
  } catch {
    return false;
  }
}

function detectBrowserFiles(files, repoRoot = root) {
  return new Set(files.filter(f => isBrowserTest(f, repoRoot)));
}

function shardPlan(files, timings, count, parallelism = 1, { browserFiles } = {}) {
  const browsers = browserFiles ? new Set(browserFiles) : detectBrowserFiles(files);
  const allKnown = files.map(f => timings[f]).filter(Number.isFinite);
  const fallback = median(allKnown);
  const browserKnown = files.filter(f => browsers.has(f)).map(f => timings[f]).filter(Number.isFinite);
  const browserFallback = browserKnown.length ? median(browserKnown) : fallback;
  const dur = f => (Number.isFinite(timings[f]) ? timings[f] : (browsers.has(f) ? browserFallback : fallback));

  if (parallelism <= 1 || browsers.size === 0) {
    // CI runs the real-time replay alone. Each millisecond reserves every test slot on that runner.
    const cost = f => dur(f) * (f === REPLAY_TEST ? parallelism : 1);
    const order = [...files].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : a > b ? 1 : 0));
    const out = Array.from({ length: count }, () => ({ total: 0, files: [], replay: [], browser: [], standard: [] }));
    for (const f of order) {
      let best = out[0];
      for (const s of out) if (s.total < best.total) best = s;
      best.files.push(f);
      if (f === REPLAY_TEST) best.replay.push(f);
      else if (browsers.has(f)) best.browser.push(f);
      else best.standard.push(f);
      best.total += cost(f);
    }
    return out.map(s => ({
      total: s.total,
      files: s.files.sort(),
      replay: s.replay.sort(),
      browser: s.browser.sort(),
      standard: s.standard.sort(),
    }));
  }

  // Two-lane balancing: replay runs alone; browser tests run one at a time in parallel with standard tests.
  const stdSlots = Math.max(1, parallelism - 1);
  const out = Array.from({ length: count }, () => ({ solo: 0, browserMs: 0, standardMs: 0, replay: [], browser: [], standard: [] }));
  const wallOf = (s, addBrowser = 0, addStandard = 0) => {
    const b = s.browserMs + addBrowser;
    const st = s.standardMs + addStandard;
    const slots = (b > 0 || s.browser.length > 0) ? stdSlots : parallelism;
    return s.solo + Math.max(b, st / slots);
  };

  if (files.includes(REPLAY_TEST)) {
    out[0].solo += dur(REPLAY_TEST);
    out[0].replay.push(REPLAY_TEST);
  }
  const browserOrder = files.filter(f => f !== REPLAY_TEST && browsers.has(f))
    .sort((a, b) => dur(b) - dur(a) || (a < b ? -1 : a > b ? 1 : 0));
  for (const f of browserOrder) {
    const t = dur(f);
    let best = out[0], bestW = wallOf(out[0], t, 0);
    for (const s of out) {
      const w = wallOf(s, t, 0);
      if (w < bestW || (w === bestW && s.browserMs < best.browserMs)) { best = s; bestW = w; }
    }
    best.browserMs += t;
    best.browser.push(f);
  }
  const standardOrder = files.filter(f => f !== REPLAY_TEST && !browsers.has(f))
    .sort((a, b) => dur(b) - dur(a) || (a < b ? -1 : a > b ? 1 : 0));
  const FILE_OVERHEAD_MS = 200;
  for (const f of standardOrder) {
    const t = dur(f) + FILE_OVERHEAD_MS;
    let best = out[0], bestLoad = Infinity;
    for (const s of out) {
      const slots = s.browser.length > 0 ? stdSlots : parallelism;
      const load = s.solo + (s.standardMs + t) / slots;
      if (load < bestLoad || (load === bestLoad && s.standard.length < best.standard.length)) {
        best = s;
        bestLoad = load;
      }
    }
    best.standardMs += t;
    best.standard.push(f);
  }

  return out.map(s => {
    const replay = s.replay.sort(), browser = s.browser.sort(), standard = s.standard.sort();
    return {
      total: Math.round(wallOf(s) * parallelism),
      files: [...replay, ...browser, ...standard].sort(),
      replay,
      browser,
      standard,
    };
  });
}

/* Several runs of the same file differ by up to a third on CI runners; the median of each file's records keeps one
   slow or fast run from moving the split. Inputs are { file: ms } objects (one per shard artifact). */
function mergeTimings(records, files = testFiles()) {
  const current = new Set(files), all = {};
  for (const rec of records) {
    for (const [f, ms] of Object.entries(rec)) if (current.has(f) && Number.isFinite(ms)) (all[f] ??= []).push(ms);
  }
  return Object.fromEntries(Object.keys(all).sort().map(f => [f, Math.round(median(all[f]))]));
}

function writeTimings(timings, file = timingsFile) {
  fs.writeFileSync(file, JSON.stringify(timings, null, 1) + '\n');
}

function shards(files, timings, count, parallelism = 1, options) {
  return shardPlan(files, timings, count, parallelism, options).map(({ total, files: list }) => ({ total, files: list }));
}

module.exports = {
  FULL_SHARDS, SHARD_TARGET_MS, shards, shardPlan, ciMatrix, testFiles, readFileList, readTimings, mergeTimings,
  writeTimings, median, isBrowserTest, detectBrowserFiles,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--files');
  let selected = null;
  if (at >= 0) {
    if (args[0] === '--update' || !args[at + 1]) { console.error('usage: --files <list> needs a file and does not go with --update'); process.exit(2); }
    selected = readFileList(path.resolve(args[at + 1]));
    args.splice(at, 2);
  }
  const suite = () => scopeFiles(testFiles(), selected);
  if (args[0] === '--matrix') {
    console.log(JSON.stringify(ciMatrix(testFiles(), readTimings(), selected)));
  } else if (args[0] === '--update') {
    const kept = mergeTimings(args.slice(1).map(f => readTimings(path.resolve(f))));
    writeTimings(kept);
    console.log('recorded ' + Object.keys(kept).length + ' of ' + testFiles().length + ' test files');
  } else if (args[0] === '--report') {
    const count = Number(args[1]);
    if (!Number.isInteger(count) || count < 1) { console.error('usage: node tools/test-shards.cjs --report <count>'); process.exit(2); }
    shards(suite(), readTimings(), count).forEach((s, i) =>
      console.log('shard ' + (i + 1) + '/' + count + ': ' + (s.total / 60000).toFixed(1) + ' min, ' + s.files.length + ' files'));
  } else if (args[0] === '--plan') {
    const index = Number(args[1]), count = Number(args[2]), parallelism = Number(args[3] ?? 1);
    if (!Number.isInteger(count) || count < 1 || !Number.isInteger(index) || index < 1 || index > count ||
        !Number.isSafeInteger(parallelism) || parallelism < 1) {
      console.error('usage: node tools/test-shards.cjs --plan <shard 1..count> <count> [parallelism]'); process.exit(2);
    }
    const s = shardPlan(suite(), readTimings(), count, parallelism)[index - 1];
    console.log(JSON.stringify({ replay: s.replay, browser: s.browser, standard: s.standard }));
  } else {
    const index = Number(args[0]), count = Number(args[1]), parallelism = Number(args[2] ?? 1);
    if (!Number.isInteger(count) || count < 1 || !Number.isInteger(index) || index < 1 || index > count ||
        !Number.isSafeInteger(parallelism) || parallelism < 1) {
      console.error('usage: node tools/test-shards.cjs <shard 1..count> <count> [parallelism]'); process.exit(2);
    }
    for (const f of shards(suite(), readTimings(), count, parallelism)[index - 1].files) console.log(f);
  }
}

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify, transferableAbortController } = require('node:util');
const { bundledPython, withPipIndex, pipProgress } = require('../../core/python-installer.cjs');
const { Worker } = require('node:worker_threads');
const run = promisify(execFile);

const source = 'https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/resolve/e8f8c211226b894fcb81acc59f3b34ba3efd5f42/';
const files = [
  ['onnx/model_quint8_avx2.onnx', 118453870, '98a01d88b7de996cdea58c32ca71208c09968d143798814b2ea09d3439dc334f'],
  ['tokenizer.json', 9081518, '2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8']
].map(([file, size, sha256]) => ({
  name: path.basename(file), size, sha256,
  urls: ['https://dl.megulit.com/files/' + sha256 + '/' + path.basename(file), source + file]
}));
const folder = root => path.join(root, 'runtime', 'novel-minilm');
const python = process.platform === 'darwin' ? require('../../core/macos-reading.cjs').python : bundledPython;
const script = path.join(__dirname, 'translation-screen.py');
const jobs = new Map();
const checks = new Map();
const marker = root => path.join(folder(root), 'ready-v1');
const has = (dir, name) => fs.existsSync(path.join(dir, name, '__init__.py'));

function runtime(root) {
  return [path.join(root, 'runtime', 'comic-ocr', 'managed', 'pylib'),
    ...['vocal-sep', 'cg-rating'].map(name => path.join(root, 'data', name, 'pylib')), path.join(folder(root), 'pylib')]
    .find(dir => has(dir, 'numpy') && has(dir, 'onnxruntime'));
}

function status(root) {
  const job = jobs.get(root);
  if (job) {
    const { state, stage, received, total } = job;
    return { state, stage, received, total };
  }
  const ready = fs.existsSync(marker(root)) && fs.existsSync(python(root)) && runtime(root) &&
    has(path.join(folder(root), 'pylib'), 'tokenizers') &&
    files.every(f => fs.statSync(path.join(folder(root), f.name), { throwIfNoEntry: false })?.size === f.size);
  return { state: ready ? 'ready' : 'absent' };
}

async function verified(file, item) {
  if (fs.statSync(file, { throwIfNoEntry: false })?.size !== item.size) return false;
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  return hash.digest('hex') === item.sha256;
}

async function install(root, download = require('../../core/fast-download.cjs').download, command = run,
  ensurePip = require('../../core/python-installer.cjs').ensurePip, job = {}) {
  const signal = job.controller?.signal;
  const dir = folder(root), lib = path.join(dir, 'pylib');
  const py = python(root);
  if (!fs.existsSync(py)) throw Error('NOVEL_PYTHON_REQUIRED');
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.rm(marker(root), { force: true });
  let complete = 0;
  job.total = files.reduce((sum, item) => sum + item.size, 0);
  for (const item of files) {
    signal?.throwIfAborted();
    job.stage = 'check';
    const dest = path.join(dir, item.name);
    if (!await verified(dest, item)) {
      job.stage = 'download';
      await download({ dest, urls: item.urls, size: item.size, sha256: item.sha256, signal,
        onProgress: ({ received }) => { job.received = complete + received; },
        onVerify: () => { job.stage = 'check'; } });
    }
    complete += item.size;
    job.received = complete;
  }
  signal?.throwIfAborted();
  job.stage = 'pip';
  // Clear only this model's private packages, including interrupted installations.
  await fs.promises.rm(lib, { recursive: true, force: true });
  const options = { windowsHide: true, timeout: 600000, maxBuffer: 4 << 20, signal };
  await ensurePip(py, root);
  const pip = packages => withPipIndex(index => {
    job.index = new URL(index).hostname;
    return pipProgress(command(py, ['-I', '-m', 'pip', '--isolated', 'install', '--index-url', index,
      '--no-input', '--no-cache-dir', '--only-binary=:all:', '--disable-pip-version-check', '--no-compile',
      '--progress-bar', 'raw', '--no-warn-script-location', '--upgrade', '--target', lib, ...packages], options), job);
  }, signal);
  // Tokenizer.from_file needs no Hub client. Keep dependency resolution for ORT.
  await pip(['--no-deps', 'tokenizers==0.23.3']);
  if (!runtime(root)) await pip(['onnxruntime==1.31.1', 'numpy==2.5.4']);
  signal?.throwIfAborted();
  job.stage = 'probe';
  await command(py, ['-I', script, dir, runtime(root), '--probe'], options);
  signal?.throwIfAborted();
  await fs.promises.writeFile(marker(root), '1');
}

function similarities(root, pairs, signal) {
  return new Promise((resolve, reject) => {
    const child = execFile(python(root), ['-I', script, folder(root), runtime(root)],
      { windowsHide: true, timeout: 180000, maxBuffer: 4 << 20, signal }, (error, stdout) => {
        if (error) return reject(Error('NOVEL_SCREEN_FAILED'));
        try { resolve(JSON.parse(stdout)); } catch { reject(Error('NOVEL_SCREEN_FAILED')); }
      });
    child.stdin.on('error', reject);
    child.stdin.end(JSON.stringify(pairs));
  });
}

// Lower 0.5th percentile of correctly aligned control sentences, calibrated
// separately for standalone translations and the individual clauses of a merge.
async function check(root, units, alignment, infer = similarities, signal) {
  const { joined, sentences } = alignment;
  const merged = new Set(Object.values(joined));
  const edited = new Set(alignment.corrected);
  const rows = [];
  for (const { key, text } of units) {
    const target = joined[key] || key;
    if (!sentences[target] || edited.has(key) || edited.has(target)) continue;
    rows.push({ key, text, target });
  }
  if (!rows.length) return [];
  signal?.throwIfAborted();
  const scores = await infer(root, rows.map(row => [row.text, sentences[row.target]]), signal);
  if (scores.length !== rows.length || !scores.every(Number.isFinite)) throw Error('NOVEL_SCREEN_FAILED');
  return rows.flatMap(({ key, text, target }, i) =>
    scores[i] < (merged.has(target) ? .26199615001678467 : .4117139609158039) ? [{ key, text }] : []);
}

function startInstall(root) {
  const job = { state: 'installing', controller: new AbortController(), received: 0, stage: 'prepare' };
  jobs.set(root, job);
  job.done = install(root, undefined, undefined, undefined, job).then(() => jobs.delete(root), error => {
    if (job.controller.signal.aborted) return jobs.delete(root);
    jobs.set(root, { state: 'failed' });
    // Avoid pip stderr, download URLs and user paths in diagnostics.
    const code = error.code || error.message;
    const reason = /^[A-Z0-9_]{1,64}$/.test(code) ? code : error.name;
    try {
      const logs = path.join(root, 'logs');
      fs.mkdirSync(logs, { recursive: true });
      fs.appendFileSync(path.join(logs, 'novel-minilm.log'),
        [new Date().toISOString(), job.stage, job.index, reason].filter(Boolean).join(' ') + '\n');
    } catch {}
  });
}

async function runCheck(db, root, id, index, to, signal) {
  const bilingual = require('./bilingual.cjs');
  if (!bilingual.screenPair(db, root, id, to)) return { hints: [] };
  const alignment = await bilingual.chapter(db, root, id, index, undefined, to);
  if (signal.aborted || !alignment.target) return { hints: [] };
  return new Promise((resolve, reject) => {
    const worker = new Worker(require.resolve('./bilingual.cjs'), {
      workerData: { screen: true, root, id, index, alignment, signal }, transferList: [signal]
    });
    worker.once('message', hints => hints ? resolve({ target: alignment.target, hints }) : reject(Error('NOVEL_SCREEN_FAILED')));
    worker.once('error', reject);
    worker.once('exit', () => reject(Error('NOVEL_SCREEN_FAILED')));
  });
}

async function dispatch(db, root, { screen, id, index, to }) {
  const job = jobs.get(root);
  if (screen === 'cancel' && job?.state === 'installing') {
    job.controller.abort();
    await job.done;
    return status(root);
  }
  const active = checks.get(root);
  if (screen === 'stop' && active && active.id === id && active.index === index) active.controller.abort();
  if (screen === 'remove' && (!job || job.state === 'failed')) {
    jobs.set(root, { state: 'removing' });
    try {
      active?.controller.abort();
      await active?.done;
      await fs.promises.rm(folder(root), { recursive: true, force: true, maxRetries: 4 });
    } finally { jobs.delete(root); }
    return status(root);
  }
  const current = status(root);
  if (screen === 'install' && ['absent', 'failed'].includes(current.state)) {
    startInstall(root);
    return status(root);
  }
  if (screen !== 'check' || current.state !== 'ready') return current;
  if (!Number.isSafeInteger(index) || index < 0 || !/^novel-[a-f0-9]{16}$/.test(id)) throw Error('NOVEL_INVALID_CHAPTER');
  // A new visible chapter supersedes the previous job, including a running Python child.
  active?.controller.abort();
  const controller = transferableAbortController();
  const task = { controller, id, index };
  checks.set(root, task);
  task.done = runCheck(db, root, id, index, to, controller.signal).catch(error => {
    if (controller.signal.aborted) return { hints: [] };
    throw error;
  }).finally(() => {
    if (checks.get(root) === task) checks.delete(root);
  });
  return task.done;
}

module.exports = { dispatch, install, check, files };

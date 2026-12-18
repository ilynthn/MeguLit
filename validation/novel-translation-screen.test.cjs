// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { screenUnits, screenPair } = require('../services/novel/bilingual.cjs');
const screen = require('../services/novel/translation-screen.cjs');

function isolated(t, close = () => {}) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'screen-install-'));
  t.after(() => { close(); fs.rmSync(root, { recursive: true, force: true }); });
  const dir = path.join(root, 'runtime', 'python');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  for (const name of ['python.exe', 'bin/python3']) fs.writeFileSync(path.join(dir, name), '', { mode: 0o755 });
  return root;
}

test('漏译检查安装依次回退到清华、阿里云，成功后停止换源', async t => {
  const root = isolated(t), indexes = [];
  await screen.install(root, async () => {}, async (_, args) => {
    if (!args.includes('tokenizers==0.23.3')) return;
    indexes.push(args[args.indexOf('--index-url') + 1]);
    if (indexes.length < 3) throw Error('timeout');
  }, async () => {});
  assert.deepEqual(indexes, ['https://pypi.org/simple', 'https://pypi.tuna.tsinghua.edu.cn/simple',
    'https://mirrors.aliyun.com/pypi/simple/']);
});

test('全新安装仅给 tokenizers 传 --no-deps，ONNX Runtime 保留必需依赖', async t => {
  const root = isolated(t), calls = [];
  await screen.install(root, async () => {}, async (_, args) => {
    if (args.includes('pip')) calls.push(args);
  }, async () => {});
  assert.ok(calls.find(args => args.includes('tokenizers==0.23.3')).includes('--no-deps'));
  const ort = calls.find(args => args.includes('onnxruntime==1.31.1'));
  assert.ok(ort.includes('numpy==2.5.4') && !ort.includes('--no-deps'));
});

test('取消 pip 后不再发起镜像下载', async t => {
  const root = isolated(t), controller = new AbortController();
  let attempts = 0;
  await assert.rejects(screen.install(root, async () => {}, async (_, args, { signal }) => {
    assert.ok(args.includes('tokenizers==0.23.3'));
    attempts++;
    controller.abort();
    signal.throwIfAborted();
  }, async () => {}, { controller }), { name: 'AbortError' });
  assert.equal(attempts, 1);
});

test('取消下载会中止传输并保留断点，安装失败日志不包含源地址和个人路径', { timeout: 5000 }, async t => {
  const root = isolated(t), request = screen => dispatch({ action: 'novel_bilingual', screen }, { root });
  const started = Promise.withResolvers();
  const fail = 'https://invalid.example/private?token=secret';
  let first = true;
  t.mock.method(require('../core/fast-download.cjs'), 'download', async ({ signal, onProgress, dest }) => {
    if (!first) throw Object.assign(Error(fail), { code: 'HASH_MISMATCH' });
    first = false;
    fs.writeFileSync(dest + '.part', 'partial');
    onProgress({ received: 7 });
    started.resolve({ dest, signal });
    await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  assert.equal((await request('install')).state, 'installing');
  const { dest, signal } = await started.promise;
  const status = await request('status');
  assert.equal(status.received, 7);
  assert.equal(status.total, 127535388);
  assert.equal((await request('cancel')).state, 'absent');
  assert.ok(signal.aborted);
  assert.equal(fs.readFileSync(dest + '.part', 'utf8'), 'partial');
  const log = path.join(root, 'logs', 'novel-minilm.log');
  assert.equal(fs.existsSync(log), false);
  await request('install');
  while ((await request('status')).state === 'installing') await new Promise(resolve => setImmediate(resolve));
  assert.equal((await request('status')).state, 'failed');
  const entry = fs.readFileSync(log, 'utf8');
  assert.match(entry, /download HASH_MISMATCH/);
  assert.ok(!entry.includes(root) && !entry.includes(fail));
});

test('羅生門删一句，未安装时保留 #2416 的逐字结果，安装后仅提示该原句', async t => {
  const root = isolated(t, () => db.close());
  const db = openStore(root);
  const id = 'novel-0000000000000001', target = 'novel-0000000000000002';
  const fixture = require('./fixtures/novel-local-align/rashomon.json');
  const zh = fixture.zh.slice(), key = '4:295';
  const [p, start, end] = fixture.expected[key];
  zh[p] = zh[p].slice(0, start) + zh[p].slice(end);
  const title = '羅生門';
  for (const [book, lang, paragraphs] of [[id, 'ja', fixture.ja], [target, 'zh', zh]]) {
    db.prepare('INSERT INTO novels (id,title,author,languages,local_path,added_at) VALUES (?,?,?,?,?,?)')
      .run(book, '日本小說集', '編者', lang, book + '.epub', 1);
    const folder = path.join(root, 'data', 'novel-cache', book);
    fs.mkdirSync(folder, { recursive: true });
    db.prepare('INSERT INTO novel_chapters (novel_id,idx,title,chars) VALUES (?,?,?,?)')
      .run(book, 0, title, paragraphs.join('').length);
    fs.writeFileSync(path.join(folder, '0.json'), JSON.stringify({ title, paragraphs }));
  }
  const request = screen => dispatch({ action: 'novel_bilingual', id, index: 0, screen }, { root, db });
  const before = await request();
  // Frozen JSON of main 5cd2e2a39 without the check (#2416, then #2513 and #2517), including joined addresses and perfect.
  assert.equal(createHash('sha256').update(JSON.stringify(before)).digest('hex'),
    '727cd376886be69a8ef590735e8085f8153ab276493e09c528b893857fded847');
  assert.equal(before.perfect, true);
  assert.deepEqual(await request('check'), { state: 'absent' });
  assert.equal(fs.existsSync(path.join(root, 'runtime', 'novel-minilm')), false);

  const touch = file => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
  };
  const shared = path.join(root, 'runtime', 'comic-ocr', 'managed', 'pylib');
  for (const pkg of ['onnxruntime', 'numpy']) touch(path.join(shared, pkg, '__init__.py'));
  const downloads = [];
  await screen.install(root, async ({ dest, urls, size, sha256 }) => {
    assert.match(sha256, /^[a-f0-9]{64}$/);
    assert.equal(urls[0], 'https://dl.megulit.com/files/' + sha256 + '/' + path.basename(dest));
    downloads.push(path.basename(dest));
    touch(dest);
    fs.truncateSync(dest, size);
  }, async (_, args, options) => {
    assert.equal(options.windowsHide, true);
    if (args.includes('--probe')) return assert.ok(args.includes(shared));
    assert.ok(!args.some(arg => /^(onnxruntime|numpy)==/.test(arg)));
    touch(path.join(args[args.indexOf('--target') + 1], 'tokenizers', '__init__.py'));
  }, async (py, dir) => assert.equal(py, path.join(dir, 'runtime', 'python', process.platform === 'darwin' ? 'bin/python3' : 'python.exe')));
  assert.deepEqual(downloads, ['model_quint8_avx2.onnx', 'tokenizer.json']);
  assert.deepEqual(await request('status'), { state: 'ready' });
  const units = screenUnits(root, id, 0, before);
  const hints = await screen.check(root, units, before, async (_, pairs) =>
    pairs.map(([ja]) => ja.startsWith('申の刻下り') ? 0.05 : 0.9));
  assert.deepEqual(hints.map(h => h.key), [key]);
  assert.match(hints[0].text, /^申の刻下り/);
  assert.equal(JSON.stringify(await request()), JSON.stringify(before));
  assert.deepEqual(await request('remove'), { state: 'absent' });
  assert.equal(fs.existsSync(path.join(root, 'runtime', 'novel-minilm')), false);
  assert.ok(fs.existsSync(path.join(shared, 'onnxruntime', '__init__.py')));
  assert.equal(JSON.stringify(await request()), JSON.stringify(before));
});

test('独立句与合译分开筛查，已补译和缺译不送模型', async () => {
  const aligned = { sentences: { a: '甲', b: '乙丙', d: '丁' }, joined: { c: 'b' }, corrected: ['d'] };
  const units = Array.from('abcde', key => ({ key, text: key }));
  const hints = await screen.check('', units, aligned, async (_, pairs) => {
    assert.deepEqual(pairs, [['a', '甲'], ['b', '乙丙'], ['c', '乙丙']]);
    return [0.35, 0.35, 0.2];
  });
  assert.deepEqual(hints, [units[0], units[2]]);
  await assert.rejects(screen.check('', units, aligned, async () => [NaN]), /NOVEL_SCREEN_FAILED/);
});

test('漏译检查只用于日文原书配中文译本，其他语言对不检查', () => {
  const book = (n, language) => ({ id: 'novel-000000000000000' + n, language, format: 'epub' });
  const ja = book(1, 'ja'), hans = book(2, 'zh-Hans'), hant = book(3, 'zh-Hant'), en = book(4, 'en');
  assert.equal(screenPair(null, null, ja.id, undefined, [ja, hans]), true);
  assert.equal(screenPair(null, null, ja.id, 'zh-Hant', [ja, hans, hant]), true);
  assert.equal(screenPair(null, null, ja.id, 'en', [ja, hans, en]), false, '日文配英文');
  assert.equal(screenPair(null, null, ja.id, undefined, [ja, en]), false, '没有中文译本');
  assert.equal(screenPair(null, null, en.id, undefined, [en, ja]), false, '英文原书配日文');
  assert.equal(screenPair(null, null, hans.id, undefined, [hans, ja]), false, '中文原书配日文');
});

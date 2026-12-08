// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网文对照的逐句对齐放在工作线程里算（services/novel/webnovel/align-worker.cjs）。
   原来在服务进程里同步算：平常一话半秒，几千句的一话一两秒，这期间别的请求都得等。这里测：
   结果和同步算的一模一样；对齐期间服务进程照常响应（50 毫秒内）；可以取消、有时限，取消或超时以后下一话照常算。
   输入都是现做的（自己编的句子、随机假名和常用字），不用任何作品的正文。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const align = require('../services/novel/webnovel/align.cjs');
const worker = require('../services/novel/webnovel/align-worker.cjs');

test.after(() => worker.shutdown());

const p = text => ({ t: 'p', text });
/* count 句的一话。anchored：两边每句带同一个数字（是同一话）；否则两边不相干，一个锚点也没有（最慢的情形） */
function longChapter(count, anchored, seed = 20261208) {
  const next = size => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % size; };
  const kana = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
  const hanzi = '的一是了我不人在他有这个上们来到时大地为子中你说生国年着就那和要她出也得里后自以会';
  const pick = (set, length) => Array.from({ length }, () => set[next(set.length)]).join('');
  const ja = [];
  const zh = [];
  for (let index = 0; index < count; index++) {
    const mark = anchored ? String(10000 + index * 7) : '';
    ja.push(p(pick(kana, 8 + next(30)) + mark + '。'));
    zh.push(p(pick(hanzi, 6 + next(22)) + mark + '。'));
  }
  return { ja, zh };
}
const STORY_JA = [p('雨は夕方になっても止まなかった。'), { t: 'br' }, p('「この傘を使いなさい。返すのは明日でいい」'), p('源蔵が差し出したのは黒い大きな傘だった。'),
  p('美咲は礼を言って、川沿いのアパートへ歩いていった。'), { t: 'img', src: 'https://img.example.invalid/1.jpg' }, p('家に着いたのは夜の七時だった。猫が窓辺で彼女を待っていた。')];
const STORY_ZH = [p('雨到了傍晚也没有停。'), p('「这把伞你拿去用吧。明天再还就行。」'), p('源藏递过来的是一把黑色的大伞。'), p('这一句是书籍版加的。'),
  p('美咲道了谢，朝着河边的公寓走去。'), p('回到家已经是晚上七点了。猫正趴在窗边等她。'), { t: 'gap' }];
/* 辞书线索（gloss.cjs 给的那种）：日文句 → [[词, [中文释义], 是不是实词]] */
const GLOSSES = new Map([['源蔵が差し出したのは黒い大きな傘だった。', [['差し出す', ['递', '伸出'], true], ['傘', ['伞'], true]]],
  ['美咲は礼を言って、川沿いのアパートへ歩いていった。', [['礼', ['道谢', '礼'], true], ['歩く', ['走'], true]]]]);

test('工作线程算出来的和同步算的一模一样：有没有辞书线索、截断、没筛过、长话、不相干的两话都是', async () => {
  const cases = [
    ['小故事', STORY_JA, STORY_ZH, {}],
    ['小故事 + 辞书线索', STORY_JA, STORY_ZH, { glosses: GLOSSES }],
    ['没筛过的汉化', STORY_JA, STORY_ZH.slice(0, -1), { unfiltered: true }],
    ['没有汉化', STORY_JA, [], {}],
    ['一千句的同一话', ...Object.values(longChapter(1000, true)), {}],
    ['八百句不相干的两话', ...Object.values(longChapter(800, false)), {}],
  ];
  for (const [name, ja, zh, { glosses, unfiltered }] of cases) {
    const expected = align.alignChapter(ja, zh, { ...(glosses ? { glossOf: text => glosses.get(text) } : {}), unfiltered: Boolean(unfiltered) });
    const got = await worker.alignChapter(ja, zh, { glosses, unfiltered });
    assert.equal(JSON.stringify(got), JSON.stringify(expected), name);
  }
  assert.equal(await worker.chapterEvidence(STORY_JA, STORY_ZH), align.chapterEvidence(STORY_JA, STORY_ZH));
  assert.deepEqual(await worker.pieces(STORY_JA), align.units(STORY_JA, 'ja').flatMap(unit => unit.pieces.map(piece => piece.text)));
});

/* 「别的请求」从服务进程外面来：另开一个线程当客户端，每 10 毫秒发一个带发出时刻的请求；服务进程（主线程）收到时记下等了多久。
   主线程被卡住时，这期间发来的请求都要等它算完才处理得到，等的时间就是卡住的时间。
   量之前把本进程的调度优先级调高：机器上别的程序（比如 Process Lasso 这类调度工具）会让一个吃 CPU 的进程的线程醒得慢，
   那和这里要量的「主线程有没有被我们自己的计算占着」无关——同步算时主线程照样被占两秒，调优先级改变不了这一点。
   另外直接量主线程这段时间里忙了多久（eventLoopUtilization），不受调度影响。 */
const os = require('node:os');
const { Worker } = require('node:worker_threads');
const CLIENT = `
const { parentPort } = require('node:worker_threads');
const timer = setInterval(() => parentPort.postMessage(performance.timeOrigin + performance.now()), 10);
parentPort.on('message', () => clearInterval(timer));`;
async function requestsDuring(work) {
  const client = new Worker(CLIENT, { eval: true });
  const waits = [];
  let counting = false;
  client.on('message', at => { if (counting) waits.push(performance.timeOrigin + performance.now() - at); });
  await new Promise(resolve => setTimeout(resolve, 60));
  counting = true;
  const busy = performance.eventLoopUtilization();
  const started = performance.now();
  const value = await work();
  const took = performance.now() - started;
  const used = performance.eventLoopUtilization(busy);
  /* 算完以后积压的请求也要处理完、记上 */
  await new Promise(resolve => setTimeout(resolve, 40));
  counting = false;
  client.postMessage('stop');
  await client.terminate();
  return { value, took, waits, slowest: Math.max(...waits), busy: used.active };
}

test('对齐在工作线程里算的时候，服务进程照常响应：别的请求 50 毫秒内处理', async t => {
  const { ja, zh } = longChapter(3000, false);
  const priority = os.getPriority();
  try { os.setPriority(os.constants.priority.PRIORITY_HIGH); } catch { /* 调不了就按原来的优先级量 */ }
  t.after(() => { try { os.setPriority(priority); } catch { /* 原样 */ } });
  /* 先热一次线程，量的是算的时候，不是开线程 */
  await worker.alignChapter([p('あ。')], [p('啊。')]);
  /* 对照：同样的一话在服务进程里同步算，期间来的请求都要等它算完 */
  const blocked = await requestsDuring(async () => align.alignChapter(ja, zh));
  assert.ok(blocked.slowest > 200, `同步算时请求最久等了 ${blocked.slowest.toFixed(0)} 毫秒（这个对照证明下面量的东西有意义）`);

  const { value, took, waits, slowest, busy } = await requestsDuring(() => worker.alignChapter(ja, zh));
  t.diagnostic(`同步：请求最久等 ${blocked.slowest.toFixed(0)} ms，主线程忙 ${blocked.busy.toFixed(0)} ms；`
    + `工作线程：算 ${took.toFixed(0)} ms，期间 ${waits.length} 个请求最久等 ${slowest.toFixed(1)} ms，主线程忙 ${busy.toFixed(0)} ms`);
  assert.equal(value.stats.ja, 3000);
  assert.ok(took > 200, `这一话确实算了一阵（${took.toFixed(0)} 毫秒）`);
  assert.ok(waits.length >= 10, `算的期间来了 ${waits.length} 个请求`);
  assert.ok(slowest < 50, `请求最久等了 ${slowest.toFixed(1)} 毫秒`);
  assert.ok(busy < took * 0.2, `这期间主线程只忙了 ${busy.toFixed(0)} 毫秒（交出去、收回来、回请求）`);
});

test('取消：正在算的停掉线程重开，排着队的直接拿掉；之后照常算', async () => {
  const { ja, zh } = longChapter(3000, false);
  const before = worker.state();
  const running = new AbortController();
  const queued = new AbortController();
  const first = worker.alignChapter(ja, zh, { signal: running.signal });
  const second = worker.alignChapter(ja, zh, { signal: queued.signal });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(worker.state().queued, 1);
  queued.abort();
  await assert.rejects(second, { message: 'WEBNOVEL_ALIGN_CANCELLED' });
  const stopped = performance.now();
  running.abort();
  await assert.rejects(first, { message: 'WEBNOVEL_ALIGN_CANCELLED' });
  assert.ok(performance.now() - stopped < 50, '取消马上生效，不等它算完');
  assert.equal(worker.state().started - before.started, 1, '排着队的那个没开始算');
  /* 已经取消了的不进队 */
  const gone = new AbortController();
  gone.abort();
  await assert.rejects(worker.alignChapter(ja, zh, { signal: gone.signal }), { message: 'WEBNOVEL_ALIGN_CANCELLED' });
  /* 线程停掉以后，下一话开新线程照常算 */
  const after = await worker.alignChapter(STORY_JA, STORY_ZH);
  assert.equal(JSON.stringify(after), JSON.stringify(align.alignChapter(STORY_JA, STORY_ZH)));
  assert.equal(worker.state().threads - before.threads, 1, '只为被打断的那次重开了一个线程');
});

test('超时：算太久的报 WEBNOVEL_ALIGN_TIMEOUT，线程重开，排在后面的照常算', async () => {
  const { ja, zh } = longChapter(3000, false);
  const slow = worker.alignChapter(ja, zh, { timeout: 100 });
  const next = worker.alignChapter(STORY_JA, STORY_ZH);
  await assert.rejects(slow, { message: 'WEBNOVEL_ALIGN_TIMEOUT' });
  assert.equal(JSON.stringify(await next), JSON.stringify(align.alignChapter(STORY_JA, STORY_ZH)));
});

test('服务的一话对照走工作线程：被取消时给出错误结果，不抛到外面', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
  const webnovel = require('../services/novel/webnovel/index.cjs');
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-align-worker-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const page = '<h1 class="p-novel__title">第二話</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text">'
    + STORY_JA.filter(block => block.t === 'p').map(block => `<p>${block.text}</p>`).join('') + '</div></div>';
  const options = { fetcher: createFetcher({ transport: async () => ({ status: 200, body: page }), sleep: async () => {} }), proxy: '' };
  const result = await webnovel.chapter(root, { id: 'n9669bk', chapter: '2' }, options);
  assert.equal(result.align.stats.ja, 7, '没配汉化的一话也照常对（只有原文，切成 7 句）');
  assert.equal(result.align.reason, 'none');
  const controller = new AbortController();
  controller.abort();
  assert.deepEqual(await webnovel.chapter(root, { id: 'n9669bk', chapter: '2' }, { ...options, signal: controller.signal }),
    { error: 'WEBNOVEL_ALIGN_CANCELLED', attempts: [], side: 'align' });
});

/* ---------------- 阅读页翻走、换话：前一话没算完的对齐不要了 ---------------- */

const NCODE = 'n9669bk';
const syosetuPage = blocks => '<h1 class="p-novel__title">話</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text">'
  + blocks.filter(block => block.t === 'p').map(block => `<p>${block.text}</p>`).join('') + '</div></div>';
/* 原文站点的替身：第 n 话是 pages[n]；asked 记下问过哪几话 */
function site(pages, asked = []) {
  const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
  const transport = async url => {
    const found = /\/n9669bk\/(\d+)\/$/.exec(url);
    if (found) asked.push(found[1]);
    return found && pages[found[1]] ? { status: 200, body: syosetuPage(pages[found[1]]) } : { status: 404, body: 'not found' };
  };
  return { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' };
}
const tempRoot = t => {
  const fs = require('node:fs');
  const dir = fs.mkdtempSync(require('node:path').join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-align-reader-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const until = async (ready, what) => { for (let i = 0; i < 500 && !ready(); i++) await new Promise(resolve => setTimeout(resolve, 5)); assert.ok(ready(), what); };

test('快速连翻 5 话：同一个阅读页只算最后一话，前四话的对齐都没开始算', async t => {
  const webnovel = require('../services/novel/webnovel/index.cjs');
  const root = tempRoot(t);
  const pages = Object.fromEntries([1, 2, 3, 4, 5].map(n => [n, [p(`第${n}話の一文目。`), p(`第${n}話の二文目だ。`)]]));
  const asked = [];
  const options = site(pages, asked);
  await worker.alignChapter([p('あ。')], [p('啊。')]);
  const before = worker.state().started;
  const results = await Promise.all([1, 2, 3, 4, 5].map(n => webnovel.chapter(root, { reader: 'reader-a', id: NCODE, chapter: String(n) }, options)));
  assert.deepEqual(results.slice(0, 4), Array(4).fill({ error: 'WEBNOVEL_ALIGN_CANCELLED', attempts: [], side: 'align' }), '前四话都说「不要了」');
  assert.deepEqual(results[4].align.rows.map(row => row.ja.text), ['第5話の一文目。', '第5話の二文目だ。'], '最后一话照常算出来');
  assert.equal(worker.state().started - before, 1, '工作线程只算了最后一话');
  assert.equal(worker.state().queued, 0);
});

test('换话时前一话正在算：马上停掉，新的一话照常算；别的阅读页不受影响；阅读页关掉时 novel_web_cancel 停掉它的', async t => {
  const webnovel = require('../services/novel/webnovel/index.cjs');
  const { dispatch } = require('../services/novel/index.cjs');
  const root = tempRoot(t);
  /* 第 1 话很长（算得要一阵），第 2、3 话很短 */
  const pages = { 1: longChapter(3000, false).ja, 2: [p('短い話だ。')], 3: [p('もう一つの短い話。')] };
  const options = site(pages);
  await worker.alignChapter([p('あ。')], [p('啊。')]);

  const long = webnovel.chapter(root, { reader: 'reader-b', id: NCODE, chapter: '1' }, options);
  await until(() => worker.state().running, '第 1 话开始算了');
  const switched = performance.now();
  const next = webnovel.chapter(root, { reader: 'reader-b', id: NCODE, chapter: '2' }, options);
  assert.deepEqual(await long, { error: 'WEBNOVEL_ALIGN_CANCELLED', attempts: [], side: 'align' });
  assert.ok(performance.now() - switched < 200, `换话以后 ${(performance.now() - switched).toFixed(0)} 毫秒就停了，不等它算完`);
  assert.deepEqual((await next).align.rows.map(row => row.ja.text), ['短い話だ。']);

  /* 两个阅读页各读各的：一个换话不停掉另一个的 */
  const other = webnovel.chapter(root, { reader: 'reader-c', id: NCODE, chapter: '3' }, options);
  await webnovel.chapter(root, { reader: 'reader-d', id: NCODE, chapter: '2' }, options);
  assert.deepEqual((await other).align.rows.map(row => row.ja.text), ['もう一つの短い話。']);

  /* 阅读页关掉：走服务分发层的 novel_web_cancel，它正在算的那一话停掉 */
  const leaving = webnovel.chapter(root, { reader: 'reader-e', id: NCODE, chapter: '1' }, options);
  await until(() => worker.state().running, '又开始算长的那一话');
  assert.deepEqual(await dispatch({ action: 'novel_web_cancel', reader: 'reader-e' }, { root, db: null }), { cancelled: true });
  assert.deepEqual(await leaving, { error: 'WEBNOVEL_ALIGN_CANCELLED', attempts: [], side: 'align' });
  assert.deepEqual(await dispatch({ action: 'novel_web_cancel', reader: 'reader-e' }, { root, db: null }), { cancelled: false }, '没有在算的就什么都不做');
  assert.deepEqual(webnovel.cancel({ reader: '../不是号' }), { cancelled: false });
  /* 不带 reader 号的请求（测试、旧调用方）照旧，不会被别人停掉 */
  assert.equal((await webnovel.chapter(root, { id: NCODE, chapter: '2' }, options)).align.rows.length, 1);
});

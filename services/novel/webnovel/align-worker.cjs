// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 逐句对齐放在工作线程里算。
   align.cjs 的对齐是同步的：平常一话约半秒，几千句的一话封顶后也要一两秒，这期间服务进程什么都做不了
   （别的请求、点读、翻译都得等）。这里开一个工作线程专门算，服务进程只管把两边的正文交过去、把结果接回来。
   算的还是 align.cjs 的同一个函数、同样的输入，所以结果和在服务进程里直接算的一模一样。

   一个线程，排队一个一个算（阅读页一次只等一话）；闲两分钟自己收掉，下次用到再开。
   每个任务有时限，可以取消（options.signal）：正在算的那个被取消或超时就把线程停掉重开，排着队的直接拿掉。
   出错时抛的 message：WEBNOVEL_ALIGN_TIMEOUT 算了太久 / WEBNOVEL_ALIGN_CANCELLED 被取消 / WEBNOVEL_INTERNAL 线程出了错。 */
const { isMainThread, parentPort, Worker, workerData } = require('node:worker_threads');

/* ---------------- 工作线程这一头 ---------------- */
if (!isMainThread && workerData?.novelAlign === true) {
  const { alignChapter, chapterEvidence, units } = require('./align.cjs');
  const tasks = {
    /* 和服务进程里原来的调用写法一样：有辞书线索才给 glossOf */
    align({ ja, zh, glosses, unfiltered }) {
      const known = new Map(glosses || []);
      return alignChapter(ja, zh, { ...(known.size ? { glossOf: text => known.get(text) } : {}), unfiltered: Boolean(unfiltered) });
    },
    evidence: ({ ja, zh }) => chapterEvidence(ja, zh),
    /* 日文切成句子以后每一行的文字：查辞书线索要用（切句本身也要算一阵，所以也放在这边） */
    pieces: ({ ja }) => units(ja, 'ja').flatMap(unit => unit.pieces.map(piece => piece.text)),
    /* 每一话开头用了哪些词（折成简体的汉字二字组、数字）：导入的整本汉化里粗筛「哪几话像这一话」用（webnovel/index.cjs importedChapter） */
    words: ({ chapters, lang, head }) => chapters.map(blocks => {
      const words = new Set();
      for (const unit of units(blocks.filter(block => block.t === 'p').slice(0, head), lang)) {
        if (!unit.gap) for (const token of unit.tokens) if (token[0] === 'b' || token[0] === '#') words.add(token);
      }
      return [...words];
    }),
  };
  parentPort.on('message', job => {
    try {
      if (!tasks[job.kind]) throw Error('WEBNOVEL_INTERNAL');
      /* 结果按 JSON 字符串交回：几千行的结果，服务进程解 JSON 比收结构化克隆快好几倍（3 毫秒对 13 毫秒），收的那一下不卡服务 */
      parentPort.postMessage({ id: job.id, json: JSON.stringify(tasks[job.kind](job.payload)) });
    } catch (error) { parentPort.postMessage({ id: job.id, error: String(error?.message || error) }); }
  });
}

/* ---------------- 服务进程这一头 ---------------- */
const TIMEOUT = 30000;
const IDLE = 120000;
let thread = null;
let current = null;
let idle = null;
let serial = 0;
const queue = [];
const counts = { started: 0, threads: 0 };

function start() {
  const worker = new Worker(__filename, { workerData: { novelAlign: true } });
  counts.threads++;
  worker.on('message', message => {
    if (worker !== thread || !current || message.id !== current.id) return;
    if (message.error !== undefined) settle(Error(/^WEBNOVEL_[A-Z_]+$/.test(message.error) ? message.error : 'WEBNOVEL_INTERNAL'));
    else {
      let value;
      try { value = JSON.parse(message.json); } catch { settle(Error('WEBNOVEL_INTERNAL')); return; }
      settle(null, value);
    }
  });
  /* 线程自己没了（出错、被系统收掉）：正在算的那个算失败，下一个任务会开新线程 */
  const lost = () => {
    if (worker !== thread) return;
    thread = null;
    if (current) settle(Error('WEBNOVEL_INTERNAL'));
  };
  worker.on('error', lost);
  worker.on('exit', lost);
  return worker;
}
/* 停掉线程：正在算的东西也就停了（同步的计算没有别的办法中途打断） */
function stop() {
  const worker = thread;
  thread = null;
  if (worker) void worker.terminate();
}
function settle(error, value) {
  const job = current;
  current = null;
  clearTimeout(job.timer);
  job.signal?.removeEventListener('abort', job.onAbort);
  if (error) job.reject(error);
  else job.resolve(value);
  pump();
}
function pump() {
  clearTimeout(idle);
  if (current) return;
  if (!queue.length) {
    /* 没活了：线程不拦着进程退出，闲久了收掉 */
    thread?.unref();
    idle = setTimeout(stop, IDLE);
    idle.unref();
    return;
  }
  current = queue.shift();
  thread ||= start();
  thread.ref();
  counts.started++;
  current.timer = setTimeout(() => { stop(); settle(Error('WEBNOVEL_ALIGN_TIMEOUT')); }, current.timeout);
  try { thread.postMessage({ id: current.id, kind: current.kind, payload: current.payload }); }
  catch { settle(Error('WEBNOVEL_INTERNAL')); }
}

/* kind：align / evidence / pieces。options：{ signal?, timeout? }（timeout 从开始算这一个起计，排队的时间不算） */
function run(kind, payload, { signal, timeout } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(Error('WEBNOVEL_ALIGN_CANCELLED')); return; }
    const job = { id: ++serial, kind, payload, timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : TIMEOUT, signal, resolve, reject };
    job.onAbort = () => {
      const at = queue.indexOf(job);
      if (at >= 0) { queue.splice(at, 1); reject(Error('WEBNOVEL_ALIGN_CANCELLED')); }
      else if (current === job) { stop(); settle(Error('WEBNOVEL_ALIGN_CANCELLED')); }
    };
    signal?.addEventListener('abort', job.onAbort, { once: true });
    queue.push(job);
    pump();
  });
}

/* 和 align.cjs 的 alignChapter 结果相同。glosses：Map(日文句 → 辞书线索)，gloss.cjs 的 glossary() 给的那个，没有就不传 */
const alignChapter = (ja, zh, { glosses, unfiltered, ...wait } = {}) =>
  run('align', { ja, zh, glosses: glosses?.size ? [...glosses] : null, unfiltered: Boolean(unfiltered) }, wait);
const chapterEvidence = (ja, zh, wait) => run('evidence', { ja, zh }, wait);
const pieces = (ja, wait) => run('pieces', { ja }, wait);
const headWords = (chapters, lang, head, wait) => run('words', { chapters, lang, head }, wait);
/* 服务退出、测试收尾：停掉线程，没算完的都算取消 */
function shutdown() {
  clearTimeout(idle);
  for (const job of queue.splice(0)) { job.signal?.removeEventListener('abort', job.onAbort); job.reject(Error('WEBNOVEL_ALIGN_CANCELLED')); }
  stop();
  if (current) settle(Error('WEBNOVEL_ALIGN_CANCELLED'));
}
/* 测试看的：排着几个、有没有在算、一共开始算过几个、开过几个线程 */
const state = () => ({ queued: queue.length, running: Boolean(current), started: counts.started, threads: counts.threads, alive: Boolean(thread) });

module.exports = { alignChapter, chapterEvidence, pieces, headWords, shutdown, state, TIMEOUT };

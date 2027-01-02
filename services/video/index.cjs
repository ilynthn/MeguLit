// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 视频服务的门面。真正干活的 core.cjs 跑在单独一个线程里：来源给的坏数据、解析、转手播放都在那边，
   卡住或内存用超了只结束那个线程，下次用时重新起。没看过视频的人不起这个线程：库的列表在这边直接读。
   数据库各开各的连接（store.cjs 的几张表），请求里的东西都是能复制的普通数据。 */
const path = require('node:path');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const TIME = 120000, MEMORY = 512, STILLS = 8;

class Host {
  constructor(root) { this.root = root; this.pending = new Map(); this.next = 0; }
  start() {
    if (this.worker) return this.worker;
    const worker = this.worker = new Worker(__filename, { workerData: { video: true, root: this.root }, resourceLimits: { maxOldGenerationSizeMb: MEMORY } });
    worker.unref();
    worker.on('message', ({ id, value, error }) => { const one = this.pending.get(id); if (!one) return; this.pending.delete(id); clearTimeout(one.timer); if (error) one.reject(Error(error)); else one.resolve(value); });
    const gone = () => { if (this.worker === worker) this.worker = null; for (const [id, one] of [...this.pending]) if (one.worker === worker) { this.pending.delete(id); clearTimeout(one.timer); one.reject(Error('VIDEO_SOURCE_BROKEN')); } };
    worker.on('error', gone); worker.on('exit', gone);
    return worker;
  }
  call(job, value) {
    const worker = this.start(), id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(Error('VIDEO_SOURCE_SLOW')); void worker.terminate(); }, TIME);
      this.pending.set(id, { resolve, reject, timer, worker });
      worker.postMessage({ id, job, value });
    });
  }
  async stop() {
    const worker = this.worker;
    if (!worker) return;
    await Promise.race([this.call('stop'), new Promise(done => setTimeout(done, 3000))]).catch(() => {});
    this.worker = null;
    await worker.terminate();
  }
}
/* 要放日语片了：片子还在打开，先把分词组件叫醒（冷启动要小半秒），第一句出来时注音已经好了。
   没装组件的不叫，叫了会去下载；也不等它，叫不醒不耽误播放 */
function wake(db, id, learning) {
  try {
    const store = require('./store.cjs');
    if (!/^ja\b/.test(store.row(db, id).study || store.lastStudy(db) || 'ja')) return;
    const words = learning();
    if (words.installed()) words.ready().catch(() => {});
  } catch { /* 作品已经删了之类的，播放那边会说 */ }
}
const hosts = new Map();
const hostOf = root => { if (!hosts.has(root)) hosts.set(root, new Host(root)); return hosts.get(root); };

function shelf(db, root) {
  const store = require('./store.cjs'), pictures = require('./pictures.cjs'), works = store.shelf(db);
  /* 剧照只有最近看过的几部要用 */
  const recent = new Set(works.filter(one => one.openedAt).sort((a, b) => b.openedAt - a.openedAt).slice(0, STILLS).map(one => one.id));
  return { suggestion: store.suggestion(works), works: works.map(({ guess, apart, ...one }) => ({ ...one, guess, cover: pictures.readCover(root, one.cover), still: recent.has(one.id) || !one.cover ? pictures.readCover(root, one.still) : '' })) };
}
const dispatch = async (request, { db, root }) => request.action === 'video_shelf' ? shelf(db, root) : hostOf(root).call('dispatch', request);
const captured = (root, clip) => hosts.has(root) ? hostOf(root).call('captured', clip) : Promise.resolve(null);
/* 做卡时交给制卡那边的出处：哪部作品、第几季第几集、放到几秒。进哪个牌组由那边定；title 是卡上写的一行 */
function source(db, id, episode, time) {
  const store = require('./store.cjs');
  try {
    const work = store.row(db, id), one = store.episode(db, work.id, episode), at = (work.ref.seasons || []).findIndex(season => season.id === work.ref.item);
    return { kind: 'video', workId: work.id, title: work.title, season: require('./names.cjs').parse(work.title).season ?? (at >= 0 ? at + 1 : null), episode: one.number, episodeTitle: (work.info && JSON.parse(work.info).titles?.rows[one.episode_id]?.own) || one.title, time: Number.isFinite(time) && time >= 0 ? Math.round(time * 100) / 100 : null };
  } catch { return null; }
}
async function stop(root) { const host = hosts.get(root); hosts.delete(root); await host?.stop(); }

if (!isMainThread && workerData?.video) {
  const { root } = workerData, core = require('./core.cjs'), store = require('./store.cjs');
  const run = async request => {
    const db = store.open(root);
    try { return await core.dispatch(request, { db, root }); } finally { db.close(); }
  };
  const jobs = { dispatch: run, captured: clip => core.captured(root, clip), stop: () => core.stop(root) };
  parentPort.on('message', async ({ id, job, value }) => {
    try { parentPort.postMessage({ id, value: await jobs[job](value) }); }
    catch (error) { parentPort.postMessage({ id, error: /^[A-Z_]+$/.test(error?.message || '') ? error.message : 'VIDEO_SOURCE_BROKEN' }); }
  });
}
module.exports = { dispatch, wake, captured, source, stop, shelf };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 一个大来源或坏来源不许拖垮别的：同一来源最多四个请求同时跑，页面翻走了就取消还没完的，每件事有总时限，连着出错就先停用。
   正在跑的这件事的取消信号放在 AsyncLocalStorage 里，来源各自的代码用 signal() 取，不用一层层传。 */
const { AsyncLocalStorage } = require('node:async_hooks');

const LANE = 4, WAITING = 200, STRIKES = 3, LIMIT = 30000;
const running = new AsyncLocalStorage();
/* 各处等多久都从这里过：测试把 scale 调小，不用真等半分钟 */
const pace = { scale: 1 }, wait = ms => Math.ceil(ms * pace.scale);
/* 每个请求自己的时限，加上整件事的取消信号 */
const signal = (ms = 15000) => AbortSignal.any([AbortSignal.timeout(wait(ms)), ...(running.getStore() ? [running.getStore()] : [])]);
/* 这几种不是来源坏了，是登录、东西不在或者用户自己取消 */
const HARMLESS = /^VIDEO_(SERVER_(AUTH|GONE|VAULT|INSECURE|CERT|ADDRESS)|SERVICE_(ADDRESS|PRIVATE)|LIST_(GONE|ADDRESS)|CANCELLED|SOURCE_PAUSED|NOT_FOUND|NO_EPISODES)$/;

/* 取画面时出的错换成页面有说法的那几种，别的层的代码和 Node 的英文原话不往外带 */
function plain(error) {
  const said = String(error?.message || '');
  if (/^VIDEO_/.test(said)) return Error(said);
  if (error?.name === 'TimeoutError') return Error('VIDEO_SOURCE_SLOW');
  return Error({ HOSTED_ORIGIN: 'VIDEO_STREAM_ORIGIN', HOSTED_REDIRECT: 'VIDEO_STREAM_ORIGIN', HOSTED_AUTH: 'VIDEO_SERVER_AUTH' }[said] || 'VIDEO_STREAM_OFFLINE');
}

class Guard {
  constructor() { this.lanes = new Map(); this.views = new Map(); this.strikes = new Map(); }
  cancel(view) { const one = this.views.get(view); if (one) { this.views.delete(view); one.abort(Error('VIDEO_CANCELLED')); } }
  stop() { for (const view of [...this.views.keys()]) this.cancel(view); }
  async run(source, { view = '', retry = false, limit = LIMIT, quiet = false } = {}, work) {
    if (retry) this.strikes.delete(source);
    if ((this.strikes.get(source) || 0) >= STRIKES) throw Error('VIDEO_SOURCE_PAUSED');
    if (view && !this.views.has(view)) { this.views.set(view, new AbortController()); while (this.views.size > 50) this.cancel(this.views.keys().next().value); }
    const cancel = view ? this.views.get(view).signal : null;
    await this.enter(source, cancel);
    const deadline = AbortSignal.timeout(wait(limit)), all = cancel ? AbortSignal.any([cancel, deadline]) : deadline;
    try {
      const value = await running.run(all, () => Promise.race([work(), new Promise((_, reject) => all.addEventListener('abort', () => reject(cancel?.aborted ? Error('VIDEO_CANCELLED') : Error('VIDEO_SOURCE_SLOW')), { once: true }))]));
      if (!quiet) this.strikes.delete(source);
      return value;
    } catch (error) {
      if (cancel?.aborted) throw Error('VIDEO_CANCELLED');
      if (!quiet && !HARMLESS.test(error?.message)) this.strikes.set(source, (this.strikes.get(source) || 0) + 1);
      throw error;
    } finally { this.leave(source); }
  }
  enter(source, cancel) {
    if (!this.lanes.has(source)) this.lanes.set(source, { busy: 0, queue: [] });
    const lane = this.lanes.get(source);
    if (lane.busy < LANE) { lane.busy++; return null; }
    if (lane.queue.length >= WAITING) throw Error('VIDEO_CANCELLED');
    return new Promise((resolve, reject) => {
      const one = { resolve };
      lane.queue.push(one);
      cancel?.addEventListener('abort', () => { const at = lane.queue.indexOf(one); if (at >= 0) { lane.queue.splice(at, 1); reject(Error('VIDEO_CANCELLED')); } }, { once: true });
    });
  }
  leave(source) { const lane = this.lanes.get(source), next = lane.queue.shift(); if (next) next.resolve(); else if (!--lane.busy) this.lanes.delete(source); }
}
module.exports = { Guard, signal, plain, pace, wait, LANE };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 没有搜索接口的文件服务器：把文件名列一遍存在本机（cache/resources/<编号>.json），以后在这份名单里搜。
   第一次搜时边列边给结果，不等列完；名单过了一天，先用旧的搜，后台再列一份。只存相对路径，没有地址和账号。 */
const fs = require('node:fs');
const path = require('node:path');

const LIMITS = { folders: 5000, rows: 100000, fresh: 24 * 3600000, wait: 1200, answer: 60 };
const fold = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[\s_\-.・·~〜～]+/g, '');
const wordsOf = query => String(query || '').normalize('NFKC').split(/\s+/).map(fold).filter(Boolean);
const fileOf = (root, id) => path.join(root, 'cache', 'resources', id + '.json');
const running = new Map();

function kept(root, id) {
  try {
    const saved = JSON.parse(fs.readFileSync(fileOf(root, id), 'utf8'));
    return Array.isArray(saved.rows) && saved.rows.every(row => typeof row?.[0] === 'string') ? saved : null;
  } catch { return null; }
}
/* 一行是 [路径, 是不是文件夹] */
async function crawl(source, job) {
  const pending = ['/'], seen = new Set(pending);
  let failures = 0;
  for (let at = 0; at < pending.length; at++) {
    job.controller.signal.throwIfAborted();
    try {
      for await (const item of source.list(pending[at])) {
        job.rows.push([item.path, item.dir ? 1 : 0]);
        if (job.rows.length >= LIMITS.rows) { job.cut = true; return; }
        if (item.dir && !seen.has(item.path)) { if (seen.size >= LIMITS.folders) job.cut = true; else { seen.add(item.path); pending.push(item.path); } }
      }
      failures = 0;
    } catch (error) {
      /* 个别文件夹没权限就跳过；第一层就列不出来，或者一连好几个都不行，是服务器的问题 */
      if (!at || ++failures >= 5) throw error;
    }
    job.tell();
  }
}
function start(root, id, open) {
  const key = root + '|' + id;
  if (running.has(key)) return running.get(key);
  const job = { rows: [], done: false, cut: false, error: null, controller: new AbortController(), waiting: [], tell() { for (const one of this.waiting.splice(0)) one(); } };
  running.set(key, job);
  job.promise = (async () => {
    try {
      await crawl(await open(job.controller.signal), job);
      const file = fileOf(root, id);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify({ at: Date.now(), cut: job.cut, rows: job.rows }));
      if (running.get(key) === job) fs.renameSync(file + '.tmp', file); else fs.rmSync(file + '.tmp', { force: true });
    } catch (error) { job.error = error; }
    finally { job.done = true; if (running.get(key) === job) running.delete(key); job.tell(); }
  })();
  return job;
}
function drop(root, id) {
  const key = root + '|' + id, job = running.get(key);
  running.delete(key); job?.controller.abort();
  fs.rmSync(fileOf(root, id), { force: true });
}
const jobs = new Map();
/* open(signal) 给出能列文件夹的来源；match(row) 决定这一行要不要。
   返回 { rows, next }：next 不是 null 就拿着它再问，后面的还在列 */
async function search(root, id, open, match, cursor = 0) {
  const from = Math.max(0, Number(cursor) || 0), key = root + '|' + id;
  let source = jobs.get(key);
  if (!from || !source) {
    const saved = kept(root, id);
    if (!saved || Date.now() - saved.at > LIMITS.fresh) source = start(root, id, open);
    if (saved) source = { ...saved, done: true, error: null };
    jobs.delete(key); jobs.set(key, source);
    while (jobs.size > 8) jobs.delete(jobs.keys().next().value);
  }
  if (!source.done && source.rows.length <= from) await new Promise(resolve => { const timer = setTimeout(resolve, LIMITS.wait); source.waiting.push(() => { clearTimeout(timer); resolve(); }); });
  const rows = [];
  let at = from;
  for (; at < source.rows.length && rows.length < LIMITS.answer; at++) if (match(source.rows[at])) rows.push(source.rows[at]);
  const over = source.done && at >= source.rows.length;
  if (over && source.error && !source.rows.length) { jobs.delete(key); throw source.error; }
  if (over) jobs.delete(key);
  return { rows, next: over ? null : at };
}
/* 一次要齐：书架那边的搜索没有「再问一次」 */
async function whole(root, id, open, match, { limit = 24, time = 15000 } = {}) {
  const until = Date.now() + time, found = [];
  for (let cursor = 0; cursor !== null && found.length < limit && Date.now() < until;) {
    const page = await search(root, id, open, match, cursor);
    found.push(...page.rows); cursor = page.next;
  }
  return found.slice(0, limit);
}
module.exports = { search, whole, drop, wordsOf, fold, LIMITS };

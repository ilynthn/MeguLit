// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 书架的下载 / 导入任务：发现页的「导入书架」、书架统一搜索点的联网书、下载管理器都用这一个队列。
   每个任务一种来源：
   - book-site  自定义来源的 PDF / EPUB 下载（有字节进度，可暂停：暂停即中断，继续时重新下载）
   - syosetu    成为小说家吧加入书架（读目录，中文版配对在阅读时做）
   - hosted     我的书库下载（链接只在本次运行有效，重启后要重新搜索）
   - catalog    只有书目的书：到现有来源找正文（discover-import.cjs），找到就导入，找不到作为待读书进书架
   - website    自定义网站：在它的浏览器会话里下载，导入由 websites.cjs 的下载目录监视完成（书号只在本次运行有效）
   选了双语或补一种语言时，任务带 pairing：{ group } 同一次选的几种语言，{ partner } 书架上已有的那本。
   同组的都结束后，把下成的书和 partner 连成一个语言组（library.linkLanguages），结果写在 pairing.state：paired / failed。
   组里已下成的书另记在 groups 里，读者清掉或移除下载记录也不影响配对，配完才删。
   同时跑的任务数由 settings.concurrency 限（1–6，默认 3）。任务列表存在 data/novel-download-queue.json，
   应用重启后没做完的重新排队。 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { openStore } = require('../../store.cjs');
const online = require('../online.cjs');
const library = require('../library.cjs');
const bookSite = require('./book-site.cjs');

const { reasonOf } = require('./failure.cjs');
const ACTIVE = new Set(['resolving', 'matching', 'downloading', 'importing']);
const TERMINAL = new Set(['done', 'failed', 'canceled']);
const KINDS = new Set(['book-site', 'syosetu', 'hosted', 'catalog', 'website', 'aozora', 'preset']);
/* 链接只在上一次运行里有效的来源：重启后标失败，请重新搜索 */
const SESSION_KINDS = new Set(['hosted', 'website', 'preset']);
const KEEP_FINISHED = 60;
const queues = new Map();

const fileOf = root => path.join(root, 'data', 'novel-download-queue.json');
const clip = (value, size = 200) => String(value ?? '').slice(0, size);
const errorCode = (error, fallback) => /^(?:BOOK_SITE|NOVEL|HOSTED|WEBNOVEL)_[A-Z_]+$/.test(error?.message) ? error.message : fallback;

function keyOf(request, root) {
  if (request.kind === 'preset') return 'preset\0' + clip(request.id, 40);
  if (request.kind === 'book-site') {
    const config = bookSite.configForOrigin(root, request.origin);
    const { id, hash } = bookSite.bookRef(request, config);
    return ['book-site', config.origin, id, hash].join('\0');
  }
  if (request.kind === 'aozora') return 'aozora\0' + clip(request.id, 40);
  if (request.kind === 'syosetu') return 'syosetu\0' + clip(request.id, 40);
  if (request.kind === 'hosted') return ['hosted', clip(request.libraryId, 80), clip(request.ref, 80)].join('\0');
  if (request.kind === 'website') return ['website', clip(request.siteId, 40), clip(request.bookId, 120)].join('\0');
  return ['catalog', clip(request.provider, 20), clip(request.id, 40)].join('\0');
}
const idOf = key => createHash('sha1').update(key).digest('hex').slice(0, 16);

/* 任务里只留重启后能接着做的参数 */
function payload(request) {
  const pick = names => Object.fromEntries(names.filter(name => request[name] != null).map(name => [name, request[name]]));
  if (request.kind === 'book-site') return pick(['kind', 'origin', 'id', 'hash', 'extension', 'title']);
  if (['syosetu', 'aozora', 'preset'].includes(request.kind)) return pick(['kind', 'id']);
  if (request.kind === 'hosted') return pick(['kind', 'libraryId', 'ref', 'title']);
  if (request.kind === 'website') return pick(['kind', 'siteId', 'bookId', 'title']);
  return pick(['kind', 'bookKind', 'provider', 'id', 'title', 'author', 'alternate', 'aliases', 'cover', 'url', 'isbn', 'year', 'publisher', 'intro']);
}

// 只清理本队列生成且一个月没有更新的断点和渲染页。首次预置下载等清理结束再写。
async function prunePresetCache(root) {
  const cutoff = Date.now() - 30 * 86400000;
  let dir = root;
  for (const name of ['cache', 'novel-acquisitions', 'rendered', 'cache', 'novel-web']) {
    dir = path.join(dir, name);
    if (!(await fs.promises.lstat(dir)).isDirectory()) return;
    if (name !== 'novel-acquisitions' && name !== 'novel-web') continue;
    const pattern = name === 'novel-web' ? /^[a-f0-9]{40}\.json$/ : /^[a-f0-9]{64}\.epub\.part(?:\.json)?$/;
    for (const file of await fs.promises.readdir(dir)) {
      if (!pattern.test(file)) continue;
      const target = path.join(dir, file);
      try {
        const stat = await fs.promises.lstat(target);
        if (stat.isFile() && stat.mtimeMs < cutoff) await fs.promises.unlink(target);
      } catch { /* 文件已被清理或仍被占用 */ }
    }
  }
}

function queueFor(root) {
  let queue = queues.get(root);
  if (queue) return queue;
  queue = { root, tasks: new Map(), groups: new Map(), concurrency: 3, running: new Map(), ctx: null };
  queue.pruning = prunePresetCache(root).catch(() => {});
  queues.set(root, queue);
  try {
    const saved = JSON.parse(fs.readFileSync(fileOf(root), 'utf8'));
    queue.concurrency = Math.min(6, Math.max(1, Math.trunc(Number(saved.concurrency) || 3)));
    for (const task of Array.isArray(saved.tasks) ? saved.tasks : []) {
      if (!task?.id || !KINDS.has(task.request?.kind)) continue;
      if (ACTIVE.has(task.phase) || task.phase === 'queued') {
        /* 书库链接只在上次运行里有效；其余来源重新排队 */
        if (SESSION_KINDS.has(task.request.kind)) Object.assign(task, { phase: 'failed', error: 'NOVEL_DOWNLOAD_EXPIRED', reason: 'no_content', finishedAt: Date.now() });
        else Object.assign(task, { phase: 'queued', received: 0, speed: 0, restored: true });
      }
      queue.tasks.set(task.id, task);
    }
    for (const [group, ids] of Object.entries(saved.groups || {})) {
      const books = Array.isArray(ids) ? ids.filter(id => /^novel-[a-f0-9]{16}$/.test(id)) : [];
      if (/^[a-z0-9-]{6,40}$/.test(group) && books.length) queue.groups.set(group, books);
    }
  } catch { /* 第一次用，或文件坏了：从空队列开始 */ }
  return queue;
}

/* 只在任务状态变化时写（不是每个数据块），所以直接同步写 */
function save(queue) {
  const finished = [...queue.tasks.values()].filter(task => TERMINAL.has(task.phase)).sort((a, b) => b.finishedAt - a.finishedAt);
  for (const task of finished.slice(KEEP_FINISHED)) queue.tasks.delete(task.id);
  const file = fileOf(queue.root);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify({ concurrency: queue.concurrency, tasks: [...queue.tasks.values()].map(view),
      groups: Object.fromEntries(queue.groups) }));
    fs.renameSync(file + '.tmp', file);
  } catch { /* 写不进去只影响重启后恢复，下载本身照常 */ }
}

function view({ sample, ...task }) {
  const speed = task.phase === 'downloading' ? task.speed || 0 : 0;
  const eta = speed > 0 && task.total > 0 ? Math.ceil(Math.max(0, task.total - task.received) / speed) : null;
  return { ...task, speed, eta, pausable: task.request.kind === 'book-site' || task.phase === 'queued' };
}

function list(ctx) {
  const queue = queueFor(ctx.root);
  queue.ctx = { root: ctx.root, runtime: ctx.runtime, web: ctx.web };
  pump(queue);
  const tasks = [...queue.tasks.values()].sort((a, b) => b.createdAt - a.createdAt).map(view);
  return { tasks, concurrency: queue.concurrency, active: tasks.filter(task => !TERMINAL.has(task.phase) && task.phase !== 'paused').length };
}

function start(request, ctx) {
  if (!KINDS.has(request.kind)) throw Error('NOVEL_DOWNLOAD_KIND');
  const queue = queueFor(ctx.root);
  queue.ctx = { root: ctx.root, runtime: ctx.runtime, web: ctx.web };
  const key = keyOf(request, ctx.root);
  const id = idOf(key);
  const previous = queue.tasks.get(id);
  // 旧版本把分卷绑定到整部网文。再次点击时不能复用这个已完成任务。
  const wrongEdition = previous?.phase === 'done' && request.kind === 'catalog' &&
    previous.matched?.source === 'syosetu' && require('../search-all.cjs').volumeKey(request.title);
  const pairing = pairingOf(request);
  if (!wrongEdition && previous && !['failed', 'canceled'].includes(previous.phase) && !(previous.phase === 'done' && !alive(ctx, previous.bookId))) {
    /* 已经下过的同一本：这次选的配对照样记上，已经做完的当场连 */
    if (pairing) {
      previous.pairing = pairing;
      if (previous.phase === 'done') {
        const db = openStore(ctx.root);
        try { settlePairing(queue, previous, db); } finally { db.close(); }
      }
      save(queue);
    }
    return view(previous);
  }
  const task = {
    id, request: payload(request), phase: 'queued', received: 0, total: 0, speed: 0, step: '',
    title: clip(request.title || request.display?.title), author: clip(request.display?.author),
    cover: /^(?:https:\/\/|data:image\/)/.test(String(request.display?.cover || '')) ? clip(request.display.cover, 400000) : '',
    coverFrom: request.display?.coverFrom || null, source: clip(request.display?.source || request.kind, 40),
    sourceName: clip(request.display?.sourceName, 80), edition: clip(request.display?.edition, 80),
    episodes: Math.max(0, Math.trunc(Number(request.display?.episodes) || 0)),
    createdAt: Date.now(), finishedAt: 0, bookId: '', error: '', ...(pairing ? { pairing } : {}),
  };
  queue.tasks.set(id, task);
  save(queue);
  pump(queue);
  return view(task);
}

function pairingOf(request) {
  const value = request.pairing;
  if (!value || typeof value !== 'object') return null;
  const group = /^[a-z0-9-]{6,40}$/.test(value.group) ? value.group : '';
  const partner = /^novel-[a-f0-9]{16}$/.test(value.partner) ? value.partner : '';
  return group || partner ? { group, partner, lang: clip(value.lang, 8), state: 'waiting' } : null;
}

/* 同组的任务都结束后再连：下成的书 + 书架上原有的那本，至少两本才算配上 */
function settlePairing(queue, task, db) {
  if (!task.pairing) return;
  const { group } = task.pairing;
  const siblings = group ? [...queue.tasks.values()].filter(other => other.pairing?.group === group) : [task];
  const members = siblings.flatMap(other => [other.phase === 'done' && !other.wish ? other.bookId : '', other.pairing.partner]);
  const ids = [...new Set([...(group && queue.groups.get(group)) || [], ...members].filter(Boolean))];
  if (siblings.some(other => !TERMINAL.has(other.phase))) {
    if (group && ids.length) queue.groups.set(group, ids);
    return;
  }
  if (group) queue.groups.delete(group);
  let state = 'failed';
  if (ids.length >= 2) {
    try { library.linkLanguages(db, ids); state = 'paired'; }
    catch { /* 语言重复、格式不能配：留给读者在详情里手动配 */ }
  }
  for (const other of siblings) other.pairing.state = state;
}

/* 移除的是组里最后一个没结束的（暂停的）任务时，用已下成的书把这一组结了 */
function settleRemoved(queue, removed, ctx) {
  const group = removed.pairing?.group;
  if (!group || !queue.groups.has(group)) return;
  const rest = [...queue.tasks.values()].find(other => other.pairing?.group === group);
  const db = openStore(ctx.root);
  try { settlePairing(queue, rest || { pairing: { group, partner: '' }, phase: 'canceled' }, db); } finally { db.close(); }
}

/* 做完的任务还能不能直接用：书还在书架上；下载来的文件书（EPUB / PDF / 书库漫画）文件也还在。
   网文、待读书没有本地文件，只看书在不在 */
function alive(ctx, bookId) {
  if (!bookId) return false;
  const db = openStore(ctx.root);
  try {
    const row = db.prepare("SELECT local_path FROM novels WHERE id=? AND status='active'").get(bookId);
    if (!row) return false;
    if (!row.local_path) return true;
    try { library.sourceFile(db, ctx.root, bookId); return true; }
    catch (error) {
      if (['NOVEL_NOT_FOUND', 'NOVEL_LOCAL_FILE_MISSING'].includes(error.message)) return false;
      throw error;
    }
  } finally { db.close(); }
}

function control(request, ctx) {
  const queue = queueFor(ctx.root);
  const operation = String(request.operation || '');
  if (operation === 'settings') {
    queue.concurrency = Math.min(6, Math.max(1, Math.trunc(Number(request.concurrency) || queue.concurrency)));
    save(queue);
    pump(queue);
    return list(ctx);
  }
  if (operation === 'clear') {
    for (const task of [...queue.tasks.values()]) if (TERMINAL.has(task.phase)) queue.tasks.delete(task.id);
    save(queue);
    return list(ctx);
  }
  const task = queue.tasks.get(String(request.id || ''));
  if (!task) throw Error('NOVEL_DOWNLOAD_NOT_FOUND');
  if (operation === 'pause' && (task.phase === 'queued' || (ACTIVE.has(task.phase) && task.request.kind === 'book-site'))) {
    release(queue, task, 'NOVEL_DOWNLOAD_PAUSED');
    Object.assign(task, { phase: 'paused', speed: 0 });
  } else if (operation === 'resume' && task.phase === 'paused') {
    Object.assign(task, { phase: 'queued', received: 0, error: '' });
  } else if (operation === 'cancel' && !TERMINAL.has(task.phase)) {
    release(queue, task, 'NOVEL_DOWNLOAD_CANCELED');
    Object.assign(task, { phase: 'canceled', speed: 0, finishedAt: Date.now() });
    if (task.pairing) {
      const db = openStore(ctx.root);
      try { settlePairing(queue, task, db); } finally { db.close(); }
    }
  } else if (operation === 'retry' && ['failed', 'canceled'].includes(task.phase)) {
    Object.assign(task, { phase: 'queued', received: 0, total: 0, error: '', reason: '', finishedAt: 0 });
    if (task.pairing) task.pairing.state = 'waiting';
  } else if (operation === 'remove' && (TERMINAL.has(task.phase) || task.phase === 'paused')) {
    queue.tasks.delete(task.id);
    if (task.phase === 'paused') settleRemoved(queue, task, ctx);
  }
  save(queue);
  pump(queue);
  return list(ctx);
}

/* 暂停 / 取消：中断这次传输并马上让出并发名额（还在收尾的请求结束时不再改这个任务） */
function release(queue, task, reason) {
  queue.running.get(task.id)?.abort(Error(reason));
  queue.running.delete(task.id);
}

function pump(queue) {
  if (!queue.ctx) return;
  /* 同一个自定义网站一次只下一本：它的完成状态是按网站记的（websites.cjs 只记最后完成的那本），并发会把别的任务也认成完成 */
  const sites = new Set([...queue.running.keys()].map(id => queue.tasks.get(id)?.request).filter(request => request?.kind === 'website').map(request => request.siteId));
  for (const task of [...queue.tasks.values()].sort((a, b) => a.createdAt - b.createdAt)) {
    if (queue.running.size >= queue.concurrency) return;
    if (task.phase !== 'queued' || queue.running.has(task.id)) continue;
    if (task.request.kind === 'website') {
      if (sites.has(task.request.siteId)) continue;
      sites.add(task.request.siteId);
    }
    run(queue, task);
  }
}

function progress(task, update) {
  const now = Date.now();
  if (update.phase === 'downloading' && Number.isFinite(update.received)) {
    const last = task.sample;
    if (last && now - last.at >= 400) {
      const rate = (update.received - last.received) * 1000 / (now - last.at);
      task.speed = Math.max(0, Math.round(task.speed ? task.speed * 0.6 + rate * 0.4 : rate));
      task.sample = { at: now, received: update.received };
    } else if (!last) task.sample = { at: now, received: update.received };
  }
  const { phase, received, total, step } = update;
  Object.assign(task, Object.fromEntries(Object.entries({ phase, received, total, step }).filter(([, value]) => value !== undefined)));
}

function run(queue, task) {
  const controller = new AbortController();
  queue.running.set(task.id, controller);
  Object.assign(task, { phase: task.request.kind === 'catalog' ? 'matching' : 'resolving', received: 0, total: 0, speed: 0, step: '', sample: null });
  save(queue);
  const ctx = queue.ctx;
  setImmediate(async () => {
    let db;
    try {
      db = openStore(ctx.root);
      const own = { ...ctx, db, signal: controller.signal };
      if (task.request.kind === 'preset') {
        await queue.pruning;
        controller.signal.throwIfAborted();
      }
      const result = await perform(task, own, update => { if (!controller.signal.aborted) progress(task, update); });
      if (controller.signal.aborted) return;
      const book = db.prepare('SELECT title,author,chapter_count FROM novels WHERE id=?').get(result.bookId);
      if (book) Object.assign(task, { title: book.title, author: book.author, episodes: book.chapter_count });
      const source = result.matched?.source || task.request.kind;
      if (result.matched || ['syosetu', 'aozora'].includes(source)) {
        Object.assign(task, { source, sourceName: result.matched?.library || '', edition: source === 'syosetu' ? 'web' : source === 'aozora' ? 'txt' : 'hosted' });
        if (result.matched && book) result.matched.title = book.title;
      }
      Object.assign(task, { phase: 'done', reason: result.wish ? result.reason || 'no_content' : '', bookId: result.bookId, duplicate: Boolean(result.duplicate), wish: Boolean(result.wish),
        matched: result.matched || null, readPair: result.readPair, pairFailed: result.pairFailed, speed: 0 });
      /* 私有书库的书不送去公开书目补全（和 novel_shelf / novel_detail 一样排除 hosted） */
      if (result.fresh && !result.private) {
        try { online.schedule(ctx.root, ctx.runtime, [result.bookId]); }
        catch { /* 书架打开时会再排一次书目查询 */ }
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      Object.assign(task, { phase: 'failed', speed: 0, reason: reasonOf(error, ctx.runtime), error: errorCode(error, 'NOVEL_SOURCE_FAILED') });
    } finally {
      if (TERMINAL.has(task.phase)) {
        try { settlePairing(queue, task, db); } catch { /* 配对失败不影响下载结果 */ }
      }
      db?.close();
      delete task.sample;
      if (queue.running.get(task.id) === controller) queue.running.delete(task.id);
      if (TERMINAL.has(task.phase)) task.finishedAt ||= Date.now();
      save(queue);
      pump(queue);
    }
  });
}

async function perform(task, ctx, report) {
  const request = task.request;
  if (request.kind === 'preset') return require('./presets.cjs').download(request.id, ctx, report);
  if (request.kind === 'book-site') {
    const result = await bookSite.download(request, { root: ctx.root, db: ctx.db, signal: ctx.signal }, report);
    const book = result.imported[0] || result.skipped[0];
    if (!book) throw Error(result.failed[0]?.error || 'NOVEL_PARSE_FAILED');
    return { bookId: book.id, duplicate: Boolean(result.skipped.length), fresh: Boolean(result.imported.length) };
  }
  if (request.kind === 'aozora') return require('./public-books.cjs').download(request.id, ctx, report);
  if (request.kind === 'syosetu') {
    const existing = library.remoteBook(ctx.db, 'syosetu', request.id);
    if (existing) return { bookId: existing, duplicate: true };
    report({ phase: 'importing', step: 'toc' });
    const webnovel = require('../webnovel/index.cjs');
    const entry = await webnovel.shelfEntry(ctx.root, { id: request.id }, ctx.web);
    /* 读目录期间被取消：不再把书加进书架 */
    ctx.signal.throwIfAborted();
    return { bookId: library.addRemote(ctx.db, entry), fresh: true };
  }
  if (request.kind === 'hosted') {
    report({ phase: 'downloading', received: 0, total: 0 });
    const book = await require('../hosted/index.cjs').dispatch({ operation: 'download', libraryId: request.libraryId, ref: request.ref }, {
      ...ctx,
      onDownloadProgress: (received, total) => report({ phase: 'downloading', received, total }),
      onDownloadImport: () => report({ phase: 'importing', step: 'read' })
    });
    return { bookId: book.id, fresh: true, private: true };
  }
  if (request.kind === 'website') return websiteDownload(request, ctx, report);
  /* 只有书目：先找正文，找到第一个就导入它，找不到作为待读书 */
  const discover = require('../discover-import.cjs');
  const found = await discover.findText(request, ctx);
  ctx.signal.throwIfAborted();
  /* 要的是哪一部 / 卷：书库里只有同一部作品的别的卷时不能拿来顶替，整部网文必须让读者另选；
     没有对得上的就作为待读书进书架，读者之后自己挂文件或换来源 */
  const { volumeKey } = require('../search-all.cjs');
  const wanted = volumeKey(request.title);
  const best = found.items.find(item => !item.requiresConfirmation &&
    (!wanted || (item.source === 'hosted' && volumeKey(item.title) === wanted)));
  if (best?.shelfId) return { bookId: best.shelfId, duplicate: true, matched: { source: best.source, title: best.title } };
  if (best) {
    const inner = await perform({ request: best.source === 'syosetu' ? { kind: 'syosetu', id: best.id }
      : { kind: 'hosted', libraryId: best.libraryId, ref: best.ref } }, ctx, report);
    return { ...inner, matched: { source: best.source, title: best.title, library: best.library || '' } };
  }
  report({ phase: 'importing', step: 'wish' });
  return { ...(await discover.addWish(request, ctx)), wish: true, reason: found.reason };
}

/* 自定义网站：和发现页书页同一套（下载 → 等下载目录监视导入完成）；要登录时失败成 BOOK_SITE_AUTH，页面去登录后重试 */
async function websiteDownload(request, ctx, report) {
  const websites = require('./websites.cjs');
  const call = (operation, extra = {}) => websites.dispatch({ operation, id: request.siteId, ...extra }, ctx);
  const before = await call('status');
  const started = await call('download', { bookId: request.bookId });
  if (started.auth) throw Error('BOOK_SITE_AUTH');
  report({ phase: 'downloading' });
  for (let i = 0; i < 400 && !ctx.signal.aborted; i++) {
    await new Promise(resolve => setTimeout(resolve, 1300));
    const now = await call('status');
    if (now.last?.at && now.last.at !== before.last?.at) return { bookId: now.last.bookId, fresh: true };
    if (now.failed > before.failed || (now.failed && now.error !== before.error)) throw Error(now.error || 'NOVEL_PARSE_FAILED');
    if (now.importing) report({ phase: 'importing', step: 'read' });
  }
  throw Error('BOOK_SITE_FILE_NETWORK');
}

/* 发现页书页沿用的两个动作：按书号查自定义来源下载的任务 */
function status(request, ctx) {
  const queue = queueFor(ctx.root);
  const task = queue.tasks.get(idOf(keyOf({ ...request, kind: 'book-site' }, ctx.root)));
  if (!task || task.phase === 'canceled') return { phase: 'idle' };
  if (task.phase === 'done' && !alive(ctx, task.bookId)) return { phase: 'idle' };
  return view(task);
}

function legacyStart(request, ctx) {
  return start({ ...request, kind: 'book-site', display: { title: request.title, source: 'book-site', ...(request.display || {}) } }, ctx);
}

function busy(root) {
  const queue = queues.get(root);
  return Boolean(queue && [...queue.tasks.values()].some(task => ACTIVE.has(task.phase) || task.phase === 'queued'));
}

function dispatch(request, ctx) {
  const operation = String(request.operation || 'list');
  if (operation === 'list') return list(ctx);
  if (operation === 'start') return { task: start(request.task || {}, ctx), ...list(ctx) };
  return control(request, ctx);
}

/* 测试用：清掉内存里的队列（不删文件），模拟应用重启 */
function forget(root) {
  const queue = queues.get(root);
  if (!queue) return;
  for (const controller of queue.running.values()) controller.abort(Error('NOVEL_DOWNLOAD_CANCELED'));
  queues.delete(root);
}

module.exports = { start: legacyStart, status, busy, dispatch, list, forget };

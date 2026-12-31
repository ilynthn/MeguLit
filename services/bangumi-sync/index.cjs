// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Bangumi 收藏和库的状态双向同步。用户贴了自己的 Access Token 才开，断开就停。
   一轮：分页拉收藏（store.cjs 存一份）→ 给库里的作品对条目（types.cjs）→ 按 merge.cjs 决定每一部往哪边写。
   第一次只拉和对，不写任何一边；用户在设置里确认过（apply）之后才自动同步：
     库里改了状态   几秒后推那一部
     每 10 分钟     把还没推上去的补推（断网时改的就靠它，本机和上次对过的不一样就是队列，不另存一份）
     每 6 小时      整份再拉一次
   写 Bangumi 前先读那一条的最新样子：重新比一遍，记下原值（撤回用），再只写要改的字段。
   令牌单独存在 data/config/bangumi/secrets.dpapi，界面只拿得到昵称。 */
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { BangumiApi, EPISODE, PAGE: LIMIT } = require('./api.cjs');
const { TYPES, typeOf, typeName, sources } = require('./types.cjs');
const { merge, choose, differs, values, body, TYPE_OF, STATUS_OF } = require('./merge.cjs');
const store = require('./store.cjs');

const POKE = 3000;
const TICK = 10 * 60000;
const PULL = 6 * 3600000;
const PAGE = 40;
const PRIVACY = ['adult', 'all', 'none'];
/* 状态相同、改得最晚的那个说了算；没有时间的按走得远的算 */
const ORDER = ['finished', 'playing', 'onhold', 'dropped', 'unplayed'];

const codeOf = error => error?.status === 401 ? 'BANGUMI_TOKEN_EXPIRED'
  : error?.status === 429 ? 'BANGUMI_BUSY'
    : error?.status ? 'BANGUMI_REFUSED'
      : /^[A-Z][A-Z_]+$/.test(error?.message || '') ? error.message
        : error?.message === 'fetch failed' || error?.name === 'TimeoutError' || /^(?:E[A-Z]+|UND_|ERR_)/.test(error?.code || '') && !/SQLITE/.test(error.code) ? 'BANGUMI_OFFLINE' : 'BANGUMI_FAILED';

class BangumiSync {
  constructor(root, { runtime, vault, fetcher, gap, poke = POKE } = {}) {
    Object.assign(this, { root, runtime, vault, pokeDelay: poke });
    this.folder = path.join(root, 'data', 'config', 'bangumi');
    this.api = new BangumiApi({ root, fetcher, gap, token: () => this.token() });
    this.job = null;
    this.again = false;
    this.retryAt = 0;
    /* 这次运行里 Bangumi 拒绝过的写入：同样的内容不再反复发 */
    this.refused = new Map();
  }

  /* ---------------- 设置和令牌 ---------------- */

  settings() {
    if (!this.saved) try { this.saved = JSON.parse(fs.readFileSync(path.join(this.folder, 'sync.json'), 'utf8')) || {}; } catch { this.saved = {}; }
    return this.saved;
  }
  save(patch) {
    this.saved = { ...this.settings(), ...patch };
    fs.mkdirSync(this.folder, { recursive: true });
    const file = path.join(this.folder, 'sync.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(this.saved));
    fs.renameSync(file + '.tmp', file);
  }
  secrets() {
    fs.mkdirSync(this.folder, { recursive: true });
    return new (require('../../core/secrets.cjs').SecretStore)(this.folder, this.vault, path.join(this.root, 'native', 'KeyVault.exe'));
  }
  token() {
    if (this.cachedToken === undefined) {
      this.cachedToken = fs.existsSync(path.join(this.folder, 'secrets.dpapi')) ? this.secrets().values.token || '' : '';
    }
    return this.cachedToken;
  }
  /* 界面问状态时不解密：连上时写了 user，断开时清掉 */
  get connected() { return Boolean(this.settings().user); }
  get ready() { return this.connected && !this.settings().expired; }

  with(work) {
    const db = require('../store.cjs').openStore(this.root);
    const close = () => db.close();
    let result;
    try { result = work(store.ensure(db)); } catch (error) { close(); throw error; }
    if (typeof result?.then === 'function') return result.finally(close);
    close();
    return result;
  }

  async connect(raw) {
    /* 复制时常带上两头的空白和引号；网址、整句话这些不是令牌的，不发出去 */
    const token = String(raw || '').replace(/^[\s"'`“”‘’「」]+|[\s"'`“”‘’「」]+$/g, '').replace(/^Bearer\s+/i, '');
    if (!/^[\w.-]{16,400}$/.test(token)) throw Error('BANGUMI_TOKEN_SHAPE');
    let user;
    const probe = new BangumiApi({ root: this.root, fetcher: this.api.fetcher, gap: this.api.gap, token: () => token });
    try { user = await probe.me(); }
    catch (error) { throw Error(error?.status === 401 ? 'BANGUMI_TOKEN_INVALID' : codeOf(error)); }
    await this.cancel();
    this.secrets().set('token', token);
    this.cachedToken = token;
    /* lastUser：断开后接回同一个账号，对照记录和撤回都还能用；换了账号就从头来 */
    const same = this.settings().lastUser === user.id;
    if (!same) this.with(store.wipe);
    this.save({ user, lastUser: user.id, expired: false, error: '', ...(same && this.connected ? {} : { previewed: false }) });
    this.sync();
    return this.status();
  }

  async disconnect() {
    await this.cancel();
    this.secrets().set('token', '');
    fs.rmSync(path.join(this.folder, 'secrets.dpapi'), { force: true });
    this.cachedToken = '';
    this.save({ user: null, expired: false, previewed: false, error: '' });
    return this.status();
  }

  /* ---------------- 后台活：一次一件，能取消 ---------------- */

  run(kind, work) {
    if (this.stopped) throw Error('RUNTIME_STOPPED');
    if (this.job) throw Error('BANGUMI_WORKING');
    if (!this.connected) throw Error('BANGUMI_NOT_CONNECTED');
    if (this.settings().expired) throw Error('BANGUMI_TOKEN_EXPIRED');
    const abort = new AbortController();
    const job = this.job = { kind, phase: 'start', done: 0, total: 0, abort, signal: abort.signal, changed: false };
    job.promise = (async () => {
      try {
        await work(job);
        this.retryAt = 0;
        this.save({ error: '', ...(kind === 'undo' ? {} : { left: [] }) });
      } catch (error) {
        if (abort.signal.aborted) return;
        const code = codeOf(error);
        if (error?.status === 429) this.retryAt = Date.now() + Math.max(60000, error.retryAfter || 0);
        this.save({ error: code, ...(code === 'BANGUMI_TOKEN_EXPIRED' ? { expired: true } : {}) });
      } finally {
        this.job = null;
        if (job.changed) this.runtime?.emit?.('library-updated', {});
        if (this.again && !this.stopped) { this.again = false; this.poke(); }
      }
    })();
    return { started: true };
  }
  async cancel() {
    clearTimeout(this.poked);
    this.again = false;
    this.job?.abort.abort();
    await this.job?.promise;
    return { cancelled: true };
  }
  /* 等手上的活做完（测试和撤回后的界面刷新用） */
  async idle() { while (this.job) await this.job.promise; }

  start() {
    if (this.timer || this.stopped) return;
    this.timer = setInterval(() => this.tick(), TICK);
    this.timer.unref?.();
    this.tick();
  }
  tick() {
    if (!this.ready || !this.settings().previewed || this.job || Date.now() < this.retryAt) return;
    if (Date.now() - (this.settings().pulledAt || 0) > PULL) this.sync();
    else this.run('push', job => this.reconcile(job));
  }
  poke() {
    if (!this.ready || !this.settings().previewed || this.stopped) return;
    if (this.job) { this.again = true; return; }
    clearTimeout(this.poked);
    this.poked = setTimeout(() => {
      if (this.job) this.again = true;
      else if (this.ready && Date.now() >= this.retryAt) this.run('push', job => this.reconcile(job));
    }, this.pokeDelay);
    this.poked.unref?.();
  }
  async stop() {
    this.stopped = true;
    clearInterval(this.timer);
    await this.cancel();
  }

  /* ---------------- 一轮同步 ---------------- */

  sync() {
    return this.run('sync', async job => {
      await this.pull(job);
      await this.match(job);
      if (this.settings().previewed) await this.reconcile(job);
      this.save({ syncedAt: Date.now() });
    });
  }

  async pull(job) {
    job.phase = 'pull';
    const at = Date.now(), { username } = this.settings().user;
    let before = 0;
    const kinds = this.with(db => Object.values(TYPES).filter(type => type.ready?.(db) !== false).flatMap(type => type.subjectTypes));
    for (const subjectType of kinds) {
      let offset = 0, total = 1;
      while (offset < total) {
        const page = await this.api.collectionPage(username, subjectType, offset, job.signal);
        total = page.total;
        /* 一页一页落库，几千条也只在内存里留一页 */
        this.with(db => store.saveCollections(db, page.items, at));
        offset += LIMIT;
        job.total = before + total;
        job.done = before + Math.min(offset, total);
      }
      before += total;
      this.with(db => store.finishPull(db, subjectType, at));
    }
    this.save({ pulledAt: at });
  }

  /* 还没对过条目的游戏：先拿收藏里同名的比，不用联网；剩下的一部一部问。小说漫画由书目那边自己配 */
  async match(job) {
    const reviews = this.runtime?.reviews?.();
    if (!reviews) return;
    job.phase = 'match';
    const { ids, marked, among } = this.with(db => ({
      ids: db.prepare('SELECT id FROM games WHERE removed_at IS NULL AND hidden_at IS NULL ORDER BY last_launched_at DESC').all().map(row => row.id),
      marked: new Set(db.prepare("SELECT item_id FROM library_item_statuses WHERE item_id LIKE 'game:%' UNION SELECT item_id FROM library_ratings").all().map(row => row.item_id)),
      among: db.prepare('SELECT subject_id id, name, name_cn FROM bangumi_collections WHERE subject_type=4').all()
    }));
    const saved = sources(this.root);
    const open = ids.filter(id => {
      const entry = saved[id]?.bangumi;
      return !entry || (entry.id ? !entry.manual && !entry.exact : marked.has('game:' + id));
    });
    const { pick } = require('../../core/bangumi.cjs');
    const near = [], far = [];
    for (const id of open) {
      try { (pick(among, reviews.game(id).titles) ? near : far).push(id); } catch { /* 这期间被移除了 */ }
      if ((near.length + far.length) % 50 === 0) await sleep(0, null, { signal: job.signal });
    }
    far.sort((a, b) => marked.has('game:' + b) - marked.has('game:' + a));
    job.done = 0;
    job.total = near.length + far.length;
    let failed = 0;
    for (const id of [...near, ...far]) {
      job.signal.throwIfAborted();
      /* 搜索很慢，偶尔超时：这一部下次再找，不耽误已经对上的同步。连着三次不行就是搜索那边有问题，这一轮先不找了 */
      try { await reviews.bangumiEntry(id, among, job.signal); failed = 0; }
      catch { job.signal.throwIfAborted(); if (++failed === 3) break; }
      job.done++;
    }
  }

  /* 库里每一部对着哪个条目。skipped：用户说不同步的 */
  collect(db) {
    const skipped = new Set(db.prepare('SELECT item_id FROM bangumi_skipped').all().map(row => row.item_id));
    const units = [], unsure = [], off = [], covered = new Set();
    for (const type of Object.values(TYPES)) {
      const found = type.collect(db, this.root);
      for (const id of found.hidden) covered.add(id);
      for (const unit of found.units) {
        covered.add(unit.id);
        (unit.items.some(item => skipped.has(item)) ? off : units).push(unit);
      }
      for (const row of found.unsure) {
        covered.add(row.candidate.id);
        if (!row.items.some(item => skipped.has(item))) unsure.push(row);
      }
    }
    return { units, unsure, off, covered };
  }

  /* 这一份在库里的状态、评分和进度，以及状态和评分是什么时候改的 */
  local(db, unit, collection) {
    const status = db.prepare('SELECT s.status value, t.at at FROM library_item_statuses s LEFT JOIN library_status_times t USING(item_id) WHERE s.item_id=?');
    const rate = db.prepare('SELECT rate value, at FROM library_ratings WHERE item_id=?');
    const latest = (query, items, order = () => 0) => items.map(item => query.get(item)).filter(Boolean)
      .sort((a, b) => (b.at || 0) - (a.at || 0) || order(a.value) - order(b.value))[0];
    const type = TYPES[unit.type];
    const items = unit.whole?.length ? unit.whole.map(part => part.item) : unit.items;
    const marked = unit.fields.includes('status') ? latest(status, items, value => ORDER.indexOf(value)) : null;
    const rated = unit.fields.includes('rate') ? latest(rate, items) : null;
    return {
      local: { status: marked?.value || null, rate: rated?.value || null,
        ep: unit.fields.includes('ep') ? type.episode(unit, collection?.eps || 0) : null,
        vol: unit.fields.includes('vol') ? type.volume(unit, item => status.get(item)?.value) : null },
      times: { status: marked?.at || 0, rate: rated?.at || 0 }
    };
  }

  plan(db, unit, side) {
    const collection = store.collection(db, unit.id), remote = values(collection), { local, times } = this.local(db, unit, collection);
    const base = store.base(db, unit.id);
    const steps = side ? choose(unit.fields, local, remote, side)
      : merge(unit.fields, local, remote, base, { times, remoteAt: collection?.updatedAt || 0, since: this.settings().previewedAt || 0 });
    return { collection, remote, local, ...steps };
  }

  async reconcile(job) {
    const units = this.with(db => this.collect(db).units);
    await this.write(job, units.map(unit => ({ unit })));
  }

  /* list: [{ unit, side? }]。先把只写本机的做完，再一条一条写 Bangumi */
  async write(job, list) {
    job.phase = 'write';
    job.done = job.total = 0;
    const run = Date.now(), pushes = [];
    for (let at = 0; at < list.length; at += 50) {
      this.with(db => store.transaction(db, () => {
        for (const { unit, side } of list.slice(at, at + 50)) {
          const plan = this.plan(db, unit, side);
          if (Object.keys(plan.pull).length) this.saveLocal(db, unit, plan, run, job);
          if (Object.keys(plan.push).length) pushes.push({ unit, side });
          else this.settle(db, unit);
        }
      }));
      await sleep(0, null, { signal: job.signal });
    }
    job.total = pushes.length;
    for (const { unit, side } of pushes) {
      job.signal.throwIfAborted();
      await this.push(job, unit, side, run);
      job.done++;
    }
    this.with(store.trimJournal);
  }

  settle(db, unit) {
    const collection = store.collection(db, unit.id);
    store.settle(db, unit.id, unit.fields, this.local(db, unit, collection).local, values(collection));
  }

  /* 写本机。改之前的样子一起记下 */
  saveLocal(db, unit, { pull, collection }, run, job) {
    const before = { type: unit.type }, items = unit.whole?.length ? unit.whole.map(part => part.item) : unit.items;
    const actions = require('../library-item-actions.cjs');
    if (pull.status) {
      const read = db.prepare('SELECT status FROM library_item_statuses WHERE item_id=?');
      before.status = items.map(item => [item, read.get(item)?.status || null]);
      actions.restoreStatuses(db, items.map(item => [item, pull.status]));
    }
    if (pull.rate) {
      before.rate = this.readRates(db, items);
      this.writeRates(db, items.map(item => [item, { rate: pull.rate, at: Date.now() }]));
    }
    if (pull.ep) {
      before.ep = TYPES[unit.type].saveEpisode(db, unit, collection.eps, pull.ep);
    }
    store.journal(db, run, { id: unit.id, side: 'local', title: unit.title, before, after: pull });
    job.changed = true;
  }
  readRates(db, items) {
    const read = db.prepare('SELECT rate,at FROM library_ratings WHERE item_id=?');
    return items.map(item => { const row = read.get(item); return [item, row ? { rate: row.rate, at: row.at } : null]; });
  }
  writeRates(db, rows) {
    const put = db.prepare('INSERT INTO library_ratings VALUES (?,?,?) ON CONFLICT(item_id) DO UPDATE SET rate=excluded.rate, at=excluded.at');
    const drop = db.prepare('DELETE FROM library_ratings WHERE item_id=?');
    for (const [item, value] of rows) if (value) put.run(item, value.rate, value.at); else drop.run(item);
  }

  async push(job, unit, side, run) {
    const fresh = await this.api.collection(this.settings().user.username, unit.id, job.signal);
    const plan = this.with(db => store.transaction(db, () => {
      if (fresh) store.saveCollections(db, [fresh], this.settings().pulledAt || 0); else store.forget(db, unit.id);
      const next = this.plan(db, unit, side);
      if (Object.keys(next.pull).length) this.saveLocal(db, unit, next, run, job);
      return next;
    }));
    const { byEpisode } = TYPES[unit.type], sent = JSON.stringify(plan.push);
    const fields = this.writable(plan.push, byEpisode);
    if (!Object.keys(plan.push).length) return this.with(db => this.settle(db, unit));
    if (this.refused.get(unit.id) === sent) return;
    if (!fresh && await this.hidden(unit, job.signal)) fields.private = true;
    const episodes = byEpisode && plan.push.ep ? (await this.api.watchList(unit.id, Boolean(fresh), job.signal)).slice(0, plan.push.ep).filter(one => one.state !== EPISODE.done).map(one => [one.id, one.state]) : [];
    const before = fresh ? { ...plan.remote, episodes, comment: fresh.comment, tags: fresh.tags, private: fresh.private } : null;
    const key = this.with(db => store.journal(db, run, { id: unit.id, side: 'bangumi', title: unit.title, before, after: plan.push }));
    let wrote = false;
    try {
      if (Object.keys(fields).length) { await this.api.saveCollection(unit.id, fields, job.signal); wrote = true; }
      if (episodes.length) await this.api.saveEpisodes(unit.id, episodes.map(([id]) => id), EPISODE.done, job.signal);
    } catch (error) {
      /* Bangumi 明确拒绝了才算没写；超时的可能已经写上，记录留着，撤回时会先看那边是不是改后的样子 */
      if (error.status && !wrote) this.with(db => store.dropJournal(db, key));
      if (![400, 403, 404, 422].includes(error.status)) throw error;
      this.refused.set(unit.id, sent);
      return;
    }
    this.with(db => store.transaction(db, () => {
      const blank = { id: unit.id, type: TYPES[unit.type].subjectTypes[0], collect: 0, rate: 0, ep: 0, vol: 0, private: fields.private === true, name: unit.title, nameCn: '', date: '', cover: '', eps: 0, volumes: 0 };
      this.saveRemote(db, fresh || blank, plan.push);
      const old = store.base(db, unit.id) || { local: {}, remote: {} };
      store.saveBase(db, unit.id, { ...old.local, ...plan.push }, { ...old.remote, ...plan.push });
      this.settle(db, unit);
    }));
  }
  /* 动画和三次元的集数另走单集接口 */
  writable(change, byEpisode) {
    const { ep, ...rest } = change;
    return body(byEpisode ? rest : change);
  }
  saveRemote(db, collection, change) {
    const next = { ...collection, updatedAt: Date.now() };
    if ('status' in change) next.collect = TYPE_OF[change.status] || next.collect;
    for (const field of ['rate', 'ep', 'vol']) if (field in change) next[field] = change[field] || 0;
    store.saveCollections(db, [next], this.settings().pulledAt || 0);
  }

  /* 新建的收藏要不要「仅自己可见」。已有的收藏维持用户在 Bangumi 的设置。成人作品按 VNDB 的分级，
     VNDB 说不准的看 Bangumi 条目；两边都看不出来的当成人作品算 */
  async hidden(unit, signal) {
    const privacy = this.privacy();
    if (privacy !== 'adult') return privacy === 'all';
    const age = unit.vndb ? require('../nsfw.cjs').ageOf(this.root, unit.vndb, { fetcher: null }) : 'unknown';
    if (age !== 'unknown') return age === 'adult';
    return (await this.api.subject(unit.id, signal))?.nsfw !== false;
  }
  privacy() { return PRIVACY.includes(this.settings().privacy) ? this.settings().privacy : 'adult'; }

  /* ---------------- 界面 ---------------- */

  status() {
    const { user, expired, error, previewed, syncedAt } = this.settings();
    if (!user) return { connected: false };
    const job = this.job && { kind: this.job.kind, phase: this.job.phase, done: this.job.done, total: this.job.total };
    return { connected: true, name: user.nickname || user.username, expired: expired === true, error: error || '', previewed: previewed === true,
      syncedAt: syncedAt || 0, privacy: this.privacy(), job };
  }

  /* 两边不一样的、拿不准的、库里没有的 */
  lists() {
    return this.with(db => {
      const { units, unsure, covered } = this.collect(db);
      const different = [];
      for (const unit of units) {
        const { local, remote } = this.plan(db, unit, 'megulit');
        const kept = store.base(db, unit.id)?.local.kept || {};
        const fields = differs(unit.fields, local, remote).filter(field => kept[field]?.[0] !== local[field] || kept[field]?.[1] !== remote[field]);
        if (fields.length) different.push({ id: unit.id, type: unit.type, item: unit.items[0], title: unit.title, fields: fields.map(field => ({ field, megulit: local[field], bangumi: remote[field] })) });
      }
      const last = store.lastRun(db);
      return { different, unsure, missing: this.missingIds(db, covered).length,
        undo: last && { at: last.run, count: new Set(last.entries.map(entry => entry.id)).size } };
    });
  }
  missingIds(db, covered) {
    return db.prepare('SELECT subject_id id, subject_type type FROM bangumi_collections ORDER BY updated_at DESC, subject_id').all()
      .filter(row => !covered.has(row.id) && TYPES[typeName(row.type)]?.add).map(row => row.id);
  }
  missing({ offset = 0, query = '' } = {}) {
    return this.with(db => {
      const word = String(query).trim().toLowerCase(), read = db.prepare('SELECT * FROM bangumi_collections WHERE subject_id=?');
      const rows = this.missingIds(db, this.collect(db).covered).map(id => store.row(read.get(id)))
        .filter(row => !word || (row.name + ' ' + row.nameCn).toLowerCase().includes(word));
      const from = Math.max(0, Math.trunc(Number(offset)) || 0);
      return { total: rows.length, items: rows.slice(from, from + PAGE).map(row => ({ id: row.id, type: typeName(row.type),
        title: row.nameCn || row.name, name: row.name, year: row.date.slice(0, 4), status: STATUS_OF[row.collect], rate: row.rate || null })) };
    });
  }

  /* 第一次确认，或之后处理「不一样的」。side：全部以哪边为准；picks：{ 条目编号: 'megulit' | 'bangumi' }。
     没选的两边都不动，记成「已经看过」，之后谁再改才听谁的 */
  apply({ side = null, picks = {} } = {}) {
    const valid = value => value === 'megulit' || value === 'bangumi';
    return this.run('apply', async job => {
      if (!this.settings().pulledAt) await this.pull(job);
      const list = this.with(db => {
        const chosen = [], { units } = this.collect(db);
        store.transaction(db, () => {
          for (const unit of units) {
            const want = valid(side) ? side : picks[unit.id];
            if (valid(want)) {
              chosen.push({ unit, side: want });
              /* 推到一半断网或取消，剩下的下次接着推：记成「本机后来改过」 */
              const { push, pull, local, remote } = this.plan(db, unit, want), old = store.base(db, unit.id) || { local: {}, remote: {} };
              for (const field of Object.keys(push)) { old.local[field] = null; old.remote[field] = remote[field]; }
              /* 选的那边空着：另一边照旧留着，也不再问，两边的值没变就一直算选过 */
              const kept = differs(unit.fields, local, remote).filter(field => !(field in push) && !(field in pull));
              for (const field of kept) {
                old.local[field] = local[field]; old.remote[field] = remote[field];
                old.local.kept = { ...old.local.kept, [field]: [local[field], remote[field]] };
              }
              if (Object.keys(push).length || kept.length) store.saveBase(db, unit.id, old.local, old.remote);
            } else if (!this.settings().previewed) store.settle(db, unit.id, unit.fields, this.local(db, unit, store.collection(db, unit.id)).local, values(store.collection(db, unit.id)), { all: true });
          }
        });
        return chosen;
      });
      if (!this.settings().previewed) this.save({ previewed: true, previewedAt: Date.now() });
      await this.write(job, list);
    });
  }

  undo() {
    return this.run('undo', async job => {
      job.phase = 'undo';
      const last = this.with(store.lastRun);
      if (!last) return;
      const { units, off } = this.with(db => this.collect(db));
      const known = new Map([...units, ...off].map(unit => [unit.id, unit])), left = [];
      job.total = last.entries.length;
      for (const entry of last.entries) {
        job.signal.throwIfAborted();
        if (entry.side === 'local') this.with(db => store.transaction(db, () => { this.undoLocal(db, entry); store.undone(db, entry.key); }));
        else {
          if (await this.undoRemote(entry, job.signal)) left.push({ id: entry.id, title: entry.title });
          this.with(db => store.undone(db, entry.key));
        }
        /* 两边现在的样子就是新的起点，撤回的内容不会又被同步回来 */
        const unit = known.get(entry.id);
        if (unit) this.with(db => store.settle(db, unit.id, unit.fields, this.local(db, unit, store.collection(db, unit.id)).local, values(store.collection(db, unit.id)), { all: true }));
        job.done++;
      }
      job.changed = true;
      this.save({ left });
    });
  }
  /* 同步之后用户又改过的不动 */
  undoLocal(db, { before, after }) {
    if (before.status) {
      const read = db.prepare('SELECT status FROM library_item_statuses WHERE item_id=?');
      require('../library-item-actions.cjs').restoreStatuses(db, before.status.filter(([item]) => read.get(item)?.status === after.status));
    }
    if (before.rate) this.writeRates(db, before.rate.filter(([item]) => this.readRates(db, [item])[0][1]?.rate === after.rate));
    if (before.ep) TYPES[before.type].restoreEpisode(db, before.ep, after.ep);
  }
  /* true：这一条是同步时新建的，接口没有删除，要用户自己去网页删 */
  async undoRemote({ id, before, after }, signal) {
    const fresh = await this.api.collection(this.settings().user.username, id, signal);
    if (!fresh) { this.with(db => store.forget(db, id)); return false; }
    if (!before) { this.with(db => store.saveCollections(db, [fresh], this.settings().pulledAt || 0)); return true; }
    const current = values(fresh), back = {};
    for (const field of Object.keys(after)) if (current[field] === after[field]) back[field] = before[field];
    const byEpisode = TYPES[typeName(fresh.type)]?.byEpisode, fields = this.writable(back, byEpisode);
    if (Object.keys(fields).length) await this.api.saveCollection(id, fields, signal);
    if (byEpisode && 'ep' in back) for (const state of new Set(before.episodes.map(([, old]) => old))) {
      await this.api.saveEpisodes(id, before.episodes.filter(([, old]) => old === state).map(([episode]) => episode), state, signal);
    }
    this.with(db => this.saveRemote(db, fresh, back));
    return false;
  }

  /* 库里没有的，用户挑着加进来 */
  add({ ids }) {
    const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(Number.isSafeInteger))].slice(0, 500);
    if (!wanted.length) throw Error('BANGUMI_NOTHING_CHOSEN');
    return this.run('add', async job => {
      job.phase = 'add';
      job.total = wanted.length;
      for (const id of wanted) {
        job.signal.throwIfAborted();
        await this.addOne(id, job);
        job.done++;
      }
    });
  }
  async addOne(id, job) {
    const { collection, covered } = this.with(db => ({ collection: store.collection(db, id), covered: this.collect(db).covered.has(id) }));
    if (!collection || covered) return;
    const type = TYPES[typeName(collection.type)];
    const subject = await this.api.subject(id, job.signal);
    if (!subject) return;
    await this.with(async db => {
      const item = await type.add({ db, root: this.root, runtime: this.runtime, subject, signal: job.signal });
      const { status, rate } = values(collection);
      store.transaction(db, () => {
        if (status) require('../library-item-actions.cjs').restoreStatuses(db, [[item, status]]);
        if (rate) this.writeRates(db, [[item, { rate, at: Date.now() }]]);
        const unit = this.collect(db).units.find(entry => entry.id === id);
        if (unit) this.settle(db, unit);
      });
      job.changed = true;
    });
  }

  /* ---------------- 详情页的一行 ---------------- */

  entry({ item }) {
    if (!this.connected) return { connected: false };
    return this.with(db => {
      const { units, off, unsure } = this.collect(db);
      const has = unit => unit.items.includes(item);
      const unit = units.find(has) || off.find(has), doubt = unit ? null : unsure.find(has);
      const rate = this.readRates(db, unit?.items || [item]).map(([, row]) => row).filter(Boolean).sort((a, b) => b.at - a.at)[0]?.rate || null;
      const skipped = db.prepare('SELECT 1 FROM bangumi_skipped WHERE item_id=?').get(item) !== undefined;
      if (!unit) return { connected: true, id: 0, rate, skipped, ...(doubt ? { unsure: doubt.reason, candidate: doubt.candidate } : {}) };
      const collection = store.collection(db, unit.id);
      return { connected: true, id: unit.id, title: collection?.nameCn || collection?.name || this.entryTitle(item, unit), status: values(collection).status, rate, skipped: skipped || off.includes(unit),
        series: !unit.fields.includes('status') };
    });
  }
  entryTitle(item, unit) {
    const id = item.slice(5);
    if (unit.type === 'game') return sources(this.root)[id]?.bangumi?.title || unit.title;
    const online = require('../novel/library.cjs').readOnlineInfo(this.root, id);
    return online?.alternate || online?.title || unit.title;
  }
  async search({ item, query }) {
    const type = typeOf(item), word = String(query || '').trim().slice(0, 120);
    if (!type || !word) return { items: [] };
    try {
      const { find } = require('../../core/bangumi.cjs');
      const found = [];
      for (const subjectType of type.subjectTypes) found.push(...await find(word, subjectType, { fetcher: this.api.fetcher, timeout: 20000, ...(this.api.gap === undefined ? {} : { gap: this.api.gap }) }));
      return { items: found.slice(0, 10).map(row => ({ id: Number(row.id), title: String(row.name_cn || row.name || '').slice(0, 200), name: String(row.name || '').slice(0, 200), year: String(row.air_date || '').slice(0, 4) })) };
    } catch (error) { throw Error(codeOf(error)); }
  }
  async bind({ item, id }) {
    const type = typeOf(item);
    if (!type || !Number.isSafeInteger(Number(id))) throw Error('BANGUMI_ENTRY_INVALID');
    let subject;
    try { subject = await this.api.subject(Number(id)); } catch (error) { throw Error(codeOf(error)); }
    if (!subject) throw Error('BANGUMI_ENTRY_MISSING');
    if (!type.subjectTypes.includes(subject.type)) throw Error('BANGUMI_ENTRY_TYPE');
    await this.with(async db => {
      const { units, off, unsure } = this.collect(db);
      const items = [...units, ...off, ...unsure].find(entry => entry.items.includes(item))?.items || [item];
      /* 系列条目下面挂着好几卷，用户改的是手上这一卷 */
      const chosen = units.find(unit => unit.items.includes(item))?.volumes?.length ? [item] : items;
      await type.bind({ db, root: this.root, runtime: this.runtime, items: chosen, subject });
      const drop = db.prepare('DELETE FROM bangumi_skipped WHERE item_id=?');
      for (const each of chosen) drop.run(each);
      /* 刚定下的条目：库里标着的状态算现在说的，Bangumi 那边没有就推过去 */
      db.prepare(`UPDATE library_status_times SET at=? WHERE item_id IN (${chosen.map(() => '?')})`).run(Date.now(), ...chosen);
    });
    this.poke();
    return this.entry({ item });
  }
  skip({ item, on }) {
    if (!typeOf(item)) throw Error('BANGUMI_ENTRY_INVALID');
    this.with(db => {
      if (on) return db.prepare('INSERT OR IGNORE INTO bangumi_skipped VALUES (?)').run(item);
      const { off } = this.collect(db), drop = db.prepare('DELETE FROM bangumi_skipped WHERE item_id=?');
      for (const each of off.find(unit => unit.items.includes(item))?.items || [item]) drop.run(each);
    });
    this.poke();
    return this.entry({ item });
  }
  rate({ item, rate }) {
    const value = Number(rate) || 0;
    if (!typeOf(item) || !Number.isInteger(value) || value < 0 || value > 10) throw Error('BANGUMI_RATE_INVALID');
    this.with(db => {
      const { units, off } = this.collect(db);
      const items = [...units, ...off].find(unit => unit.items.includes(item))?.items || [item];
      this.writeRates(db, items.map(each => [each, value ? { rate: value, at: Date.now() } : null]));
    });
    this.poke();
    return this.entry({ item });
  }

  /* 设置和详情页的请求（bridge.cjs 的 bangumi_*） */
  handle(request) {
    if (!this.connected && !['bangumi_status', 'bangumi_connect', 'bangumi_lists', 'bangumi_missing', 'bangumi_entry'].includes(request.action)) throw Error('BANGUMI_NOT_CONNECTED');
    switch (request.action) {
      case 'bangumi_status': return { ...this.status(), left: this.settings().left || [] };
      case 'bangumi_connect': return this.connect(request.token);
      case 'bangumi_disconnect': return this.disconnect();
      case 'bangumi_sync': return this.sync();
      case 'bangumi_cancel': return this.cancel();
      case 'bangumi_privacy':
        if (!PRIVACY.includes(request.privacy)) throw Error('INVALID_ACTION');
        this.save({ privacy: request.privacy });
        return this.status();
      case 'bangumi_lists': return this.connected ? this.lists() : { different: [], unsure: [], missing: 0, undo: null };
      case 'bangumi_missing': return this.connected ? this.missing(request) : { total: 0, items: [] };
      case 'bangumi_apply': return this.apply(request);
      case 'bangumi_undo': return this.undo();
      case 'bangumi_add': return this.add(request);
      case 'bangumi_entry': return this.entry(request);
      case 'bangumi_search': return this.search(request);
      case 'bangumi_bind': return this.bind(request);
      case 'bangumi_skip': return this.skip(request);
      case 'bangumi_rate': return this.rate(request);
      default: throw Error('UNKNOWN_ACTION');
    }
  }
}

module.exports = { BangumiSync };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品的日语难度，取自 jiten.moe 的公开接口（CC BY-SA 4.0，署名在 THIRD-PARTY.md 和鸣谢里）。
   条款：https://jiten.moe/terms 第 5 (b)(c)、8 条，https://jiten.moe/guides/api-and-scraping。
   允许配合学习的工具调用公开接口；不许整批搬走他们的库。所以这里只问用户自己库里的作品，一部一部问，
   请求之间留空隙，后台每天最多 DAILY 部，从不取列表接口，也不经过我们的服务器转发。
   只发作品编号（动画没有共用的编号，发 Bangumi 条目的原名），不带任何用户信息。

   一部作品怎么对上 Jiten：
     游戏  VNDB 作品号（game-metadata.cjs 的 workId，和详情页同一个判定）
     小说、漫画  成为小说家吧的作品号，或已经对好的 AniList 条目号
     动画、日剧、电影  已经对好的 Bangumi 条目：原名完全相同、首播日期相差不到一个月，而且只有一部
   对不上就是没有，不按相近的名字猜。结果存 data/cache/work-difficulty.json，删掉只是下次重问。 */
const fs = require('node:fs');
const path = require('node:path');

const JITEN = 'https://api.jiten.moe/api/media-deck';
const LINK = { vndb: 2, anilist: 4, syosetu: 9 };
const DAY = 864e5;
const FRESH = 90 * DAY;
const MISS = 30 * DAY;
const REST = 10 * 6e4;
const DAILY = 50;
const GAP = 1500;
const TIMEOUT = 8000;
const SPAN = 31 * DAY;

const offline = env => env.MEGULIT_OFFLINE === '1' || env.MEGULIT_RELAY_BASE === 'off';
const fileOf = root => path.join(root, 'data', 'cache', 'work-difficulty.json');
const fold = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const parse = value => { try { return JSON.parse(value || '{}') || {}; } catch { return {}; } };
const pause = ms => new Promise(resolve => { setTimeout(resolve, ms).unref?.(); });

const ofGame = (root, row) => {
  const id = require('./game-metadata.cjs').workId(root, row, parse(row.original));
  return id ? [`vndb:${id}`] : [];
};
/* 网页版和书籍版是两份文本：先问这一份自己的作品号，没有再用 AniList 条目 */
function ofBook(root, row) {
  const keys = [];
  if (row.source === 'syosetu' && /^n\d{1,5}[a-z]{1,3}$/i.test(row.remote_id || '')) keys.push('syosetu:' + row.remote_id.toLowerCase());
  const anilist = require('./novel/library.cjs').readOnlineInfo(root, row.id, 'anilist')?.recordId;
  if (/^[1-9]\d{0,9}$/.test(anilist || '')) keys.push('anilist:' + anilist);
  return keys;
}
const ofVideo = row => {
  const id = Number(parse(row.info).bangumi);
  return Number.isSafeInteger(id) && id > 0 ? ['bangumi:' + id] : [];
};
const hasVideos = db => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='video_works'").get();

/* 一个库条目（game:… / book:… / book:video:…）→ 依次去问的编号 */
function keysOf(db, root, item) {
  const [, kind, id] = /^(game|book:video|book):(.+)$/.exec(String(item || '')) || [];
  if (kind === 'game') { const row = db.prepare('SELECT * FROM games WHERE id=? AND removed_at IS NULL').get(id); return row ? ofGame(root, row) : []; }
  if (kind === 'book') { const row = db.prepare("SELECT id,source,remote_id FROM novels WHERE id=?").get(id); return row ? ofBook(root, row) : []; }
  if (kind === 'book:video' && hasVideos(db)) { const row = db.prepare('SELECT info FROM video_works WHERE id=? AND removed_at IS NULL').get(id); return row ? ofVideo(row) : []; }
  return [];
}
/* 库里的全部作品（藏起来的不问） */
function libraryKeys(db, root) {
  const out = new Map();
  for (const row of db.prepare('SELECT * FROM games WHERE removed_at IS NULL AND hidden_at IS NULL').all()) out.set('game:' + row.id, ofGame(root, row));
  for (const row of db.prepare("SELECT id,source,remote_id FROM novels WHERE status='active' AND source!='hosted-preview'").all()) out.set('book:' + row.id, ofBook(root, row));
  if (hasVideos(db)) for (const row of db.prepare('SELECT id,info FROM video_works WHERE removed_at IS NULL AND listed=1').all()) out.set('book:video:' + row.id, ofVideo(row));
  return out;
}

class WorkDifficulty {
  constructor(root, { fetcher = (...args) => globalThis.fetch(...args), env = process.env, now = Date.now, gap = GAP } = {}) {
    Object.assign(this, { root, fetcher, env, now, gap, asking: new Map(), restUntil: 0, filling: false });
    const saved = parse((() => { try { return fs.readFileSync(fileOf(root), 'utf8'); } catch { return ''; } })());
    this.works = saved.works && typeof saved.works === 'object' ? saved.works : {};
    this.spent = saved.spent || { day: '', count: 0 };
  }

  save() {
    const file = fileOf(this.root);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify({ works: this.works, spent: this.spent }));
      fs.renameSync(file + '.tmp', file);
    } catch (error) { console.warn('work difficulty cache', error.code || error.message); }
  }

  stale(key) {
    const kept = this.works[key];
    return !kept || this.now() - kept.at > (kept.score == null ? MISS : FRESH);
  }
  resting() { return offline(this.env) || this.now() < this.restUntil; }

  async get(url) {
    const response = await this.fetcher(JITEN + url, { headers: { Accept: 'application/json', 'User-Agent': 'MeguLit' }, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT) });
    if (response.status === 429) this.restUntil = this.now() + Math.max(REST, (Number(response.headers.get('retry-after')) || 0) * 1000);
    if (!response.ok) throw Error('DIFFICULTY_HTTP_' + response.status);
    return response.json();
  }

  async byNumber(key) {
    const [site, id] = key.split(':'), type = LINK[site];
    const decks = await this.get(`/by-link-id/${type}/${id}`);
    if (!Array.isArray(decks)) throw Error('DIFFICULTY_BAD_ANSWER');
    const found = [];
    for (const deck of decks.filter(Number.isSafeInteger).slice(0, 3)) {
      const one = (await this.get(`/${deck}/detail`))?.data?.mainDeck;
      const linked = one?.links?.some(link => link?.linkType === type && String(link.url).replace(/\/+$/, '').toLowerCase().endsWith('/' + id));
      if (linked) found.push(one);
    }
    /* 同一个编号下有几份文本时，字数最多的是正篇 */
    return found.sort((a, b) => (b.characterCount || 0) - (a.characterCount || 0))[0];
  }

  async byBangumi(key) {
    const { api, routedFetch } = require('./novel/bangumi-network.cjs');
    const subject = await (await routedFetch(this.root, this.fetcher, `${api}/subjects/${key.split(':')[1]}`, { headers: { Accept: 'application/json' } })).json();
    const name = fold(subject?.name), day = Date.parse(subject?.date || ''), types = { 2: [1], 6: [2, 3] }[subject?.type];
    if (!name || !Number.isFinite(day) || !types) return null;
    const found = [];
    for (const mediaType of types) {
      const page = await this.get('/get-media-decks?' + new URLSearchParams({ titleFilter: subject.name, mediaType }));
      if (!Array.isArray(page?.data)) throw Error('DIFFICULTY_BAD_ANSWER');
      found.push(...page.data.filter(one => fold(one.originalTitle) === name && Math.abs(Date.parse(one.releaseDate) - day) <= SPAN));
    }
    return found.length === 1 ? found[0] : null;
  }

  /* 问一部。查到、确实没有，都记下；网络不通不记，歇一会儿再问，旧的结果照用 */
  ask(key) {
    if (!this.stale(key) || this.resting()) return Promise.resolve();
    if (!this.asking.has(key)) this.asking.set(key, (async () => {
      try {
        const deck = await (key.startsWith('bangumi:') ? this.byBangumi(key) : this.byNumber(key)), score = Number(deck?.difficultyRaw);
        this.works[key] = deck && deck.difficultyRaw != null && score >= 0 && score <= 5 ? { score: Math.round(score * 100) / 100, deck: deck.deckId, at: this.now() } : { at: this.now() };
        this.save();
      } catch { this.restUntil = Math.max(this.restUntil, this.now() + REST); }
      finally { this.asking.delete(key); }
    })());
    return this.asking.get(key);
  }

  read(keys) {
    for (const key of keys) {
      const kept = this.works[key];
      if (kept?.score != null) return { score: kept.score, url: `https://jiten.moe/decks/media/${kept.deck}/detail` };
    }
    return null;
  }

  /* 详情页：存过就直接给，没有就现问 */
  async work(keys) {
    for (const key of keys) {
      await this.ask(key);
      if (this.works[key]?.score != null) break;
    }
    return this.read(keys);
  }

  /* 库：立刻给出存着的，缺的在后台慢慢问。more：还在问，过一会儿再来取 */
  library(items) {
    const out = {};
    for (const [item, keys] of items) { const one = this.read(keys); if (one) out[item] = one.score; }
    void this.fill([...items.values()].filter(keys => keys.length));
    return { items: out, more: this.filling };
  }

  async fill(works) {
    if (this.filling || this.resting()) return;
    const needs = keys => { for (const key of keys) { if (this.stale(key)) return true; if (this.works[key].score != null) return false; } return false; };
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (this.spent.day !== day) this.spent = { day, count: 0 };
    const queue = works.filter(needs);
    if (!queue.length || this.spent.count >= DAILY) return;
    this.filling = true;
    try {
      for (const keys of queue) {
        if (this.resting() || this.spent.count >= DAILY) break;
        if (!needs(keys)) continue;
        this.spent.count++;
        await this.work(keys);
        await pause(this.gap);
      }
    } finally { this.filling = false; this.save(); }
  }
}

const shared = new Map();
const of = root => { if (!shared.has(root)) shared.set(root, new WorkDifficulty(root)); return shared.get(root); };
module.exports = { WorkDifficulty, keysOf, libraryKeys,
  work: (db, root, item) => of(root).work(keysOf(db, root, item)),
  library: (db, root) => of(root).library(require('../core/request-cache.cjs').within(() => libraryKeys(db, root))) };

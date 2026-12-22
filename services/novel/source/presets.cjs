// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const library = require('../library.cjs');
const comic = require('../comic-pair.cjs');
const editions = require('../editions.cjs');
const { searchKey } = require('../search-titles.cjs');
const { simplify } = require('../forms.cjs');
const storage = require('./storage.cjs');
const bookSite = require('./book-site.cjs');
const catalog = require('./preset-catalog.cjs');
const siteCode = require('../../site-code.cjs');
const consent = root => path.join(root, 'data', 'novel-preset-consent');
const consentVersion = '4';
const accepted = root => {
  try { return fs.readFileSync(consent(root), 'utf8') === consentVersion; } catch { return false; }
};

// 内置清单随应用更新，其余来自作品来源清单（source-config.cjs）。每次打开重读，条目撤下后已发出的目录引用也失效。
function sites() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'presets.json'), 'utf8')).concat(require('../../source-config.cjs').current.books).flatMap(({ languages, ...site }) =>
    (languages || [site.language]).map(language => ({ ...site, language, key: site.id + '-' + language,
      ...site.api && { api: site.api.replace('{language}', language) } }))).filter(catalog.readable);
}

const tickets = new Map();
const verdicts = new Map();
const identity = (root, site, item) => JSON.stringify([root, site.key, item.series, item.id, item.first]);
/* 本机组件的读取器可以声明：serial 按日文原文作品号取的连载、workId 按作品号对应的漫画、traditional 书名是繁体、
   volumes 按卷列出 */
const declared = (site, flag) => Boolean(siteCode.reader('books', site.id)?.[flag]);
const serial = site => site.id === 'syosetu' || declared(site, 'serial');
function provenance(site, item) {
  return { source: site.id, series: item.series, workId: site.id === 'pepper' || declared(site, 'workId') ? item.id : undefined,
    ncode: serial(site) ? item.id : undefined, first: item.first };
}
function offer(root, site, item, partner = '') {
  const { title, author, episodes, pages, series } = item;
  const info = { title, author, episodes: item.first || episodes, pages, detail: item.detail, source: site.name, language: site.language,
    variant: editions.variantOf({ language: site.language, title, author, intro: item.detail }), first: item.first, release: editions.release({ title, preset: provenance(site, item) }),
    sourceId: site.id,
    format: site.format || (site.kind === 'comic' ? 'cbz' : 'txt'), machine: site.machine, ...declared(site, 'volumes') && { volumes: true } };
  if (!item.id && series) return { ...info, series };
  const id = randomUUID();
  tickets.set(id, { root, site, item, partner });
  if (tickets.size > 2000) tickets.delete(tickets.keys().next().value);
  return { ...info, task: { kind: 'preset', id } };
}

// 先在本地判断。排除私有书库、待读、已配好或明确取消配对的书。
function local(ctx, id) {
  const { db, root } = ctx;
  const group = library.editionsFor(db, root, id);
  const book = group.find(b => b.id === id);
  if (!book || book.source !== 'local') return null;
  if (['comic', 'pdf'].includes(book.format)) {
    const { self, pair, disabled } = comic.dispatch(db, root, { id });
    if (disabled || pair) return null;
    return { book, kind: 'comic', language: self.language };
  }
  if (!editions.pairable(book) || group.some(other => editions.canPair(book, other)) ||
      db.prepare('SELECT 1 FROM novel_edition_pairs WHERE novel_id=? OR partner_id=?').get(id, id)) return null;
  return { book, kind: 'novel', language: editions.languageOf(book) };
}

const key = name => searchKey(simplify(name || ''));
const names = book => [book.title, book.alternate, ...(book.aliases || [])].filter(Boolean);
function matches(anchor, item, site) {
  const { book, kind } = anchor;
  if (!item.id) return false;
  if (kind === 'comic') {
    if (book.preset?.source === site.id && book.preset.workId) return book.preset.workId === item.id;
    const a = comic.comicTitle(book.title);
    const b = comic.comicTitle(item.title);
    if (a.chapter !== b.chapter || (a.volume != null && a.volume !== b.volume)) return false;
    if (book.preset?.source === site.id && book.preset.series) return book.preset.series === item.series;
    return names(book).some(n => names(item).some(m => comic.comicTitle(n).key === comic.comicTitle(m).key));
  }
  if (!editions.compatibleRelease(book, { title: item.title, preset: provenance(site, item) })) return false;
  const a = editions.label(book.title), b = editions.label(item.title);
  if (a.compound || b.compound || a.volume !== b.volume || a.part !== b.part) return false;
  const romanized = value => /^[\p{Script=Latin}\s.,-]+$/u.test(value);
  if (book.author && item.author && key(book.author) !== key(item.author) &&
      !(a.volume != null && romanized(book.author) !== romanized(item.author) &&
        (site.id === 'archive' || book.preset?.source === 'archive'))) return false;
  if (book.preset?.ncode && serial(site)) return item.id === book.preset.ncode;
  const keys = new Set(names(book).map(n => key(editions.label(n).name)).filter(Boolean));
  return names(item).some(n => keys.has(key(editions.label(n).name)));
}

async function find(ctx, anchor) {
  let { book } = anchor;
  const { language, kind } = anchor;
  const target = language === 'ja' ? 'zh' : 'ja';
  const edition = editions.label(book.title);
  if (kind === 'novel' && edition.volume != null && editions.release(book) !== 'web') {
    // 只取首个跨语言书名。书目服务还会给出同系列其它卷的 ISBN，不能当作本卷标识。
    const expand = ctx.web?.titleVariants || bookSite.titleVariants;
    const aliases = await expand(edition.name, ctx, bookSite.readConfig(ctx.root).proxy, []).catch(() => []);
    const translated = aliases.find(name => !/^\d+$/.test(name) && /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name) === (target === 'ja'));
    if (translated) book = { ...book, aliases: [translated, ...(book.aliases || [])] };
  }
  const rank = site => site.machine ? 2 : site.classic ? 1 : 0;
  const sources = sites().filter(site => {
    if (site.kind !== kind || site.language !== target) return false;
    if (kind === 'comic') return !book.preset?.workId || site.id === book.preset.source;
    if (book.preset?.ncode) return serial(site);
    if (serial(site) || site.id === 'kakuyomu') return editions.release(book) !== 'print';
    return true;
  }).sort((a, b) => rank(a) - rank(b));
  let offline = false, rejected = '';
  const search = async site => {
    // 检索保留原文（例如「の」），归一化后的 key 只用于本机核对
    const queries = serial(site) && book.preset?.ncode ? [book.preset.ncode] :
      [...new Set(names(book).map(n => kind === 'comic' ?
        comic.comicTitle(n, { keepName: true, traditional: declared(site, 'traditional') }).name : editions.label(n).name).filter(Boolean))].slice(0, 3);
    const own = book.preset?.source === site.id ? book.preset : null;
    const ref = kind === 'comic' ? { ...comic.comicTitle(book.title), series: own?.series, workId: own?.workId } : { author: book.author };
    for (const query of ref.series || ref.workId ? [queries[0] || ''] : queries) {
      const { items } = await catalog.browse(site, ctx, query.slice(0, 120), 0, ref);
      const found = items.map(item => book.preset?.first ? { ...item, first: book.preset.first } : item)
        .filter(item => matches({ ...anchor, book }, item, site));
      const choices = [];
      for (const item of found) {
        const prior = verdicts.get(identity(ctx.root, site, item));
        if (prior?.reason) { rejected = prior.reason; continue; }
        try {
          const quality = prior ? 2 : await catalog.quality(site, item, ctx);
          choices.push({ rank: rank(site), quality, value: offer(ctx.root, site, item, book.id) });
        } catch (error) {
          if (error.message === 'NOVEL_TEXT_QUALITY') rejected = 'quality';
          else if (error.message !== 'NOVEL_EMPTY') offline = true;
        }
      }
      if (choices.length) return choices;
    }
    return [];
  };
  // 有可用原文或译本时，连机译站的查询请求也不发。
  for (const machine of [false, true]) {
    const results = await Promise.allSettled(sources.filter(site => !!site.machine === machine).map(search));
    const items = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
    if (items.length) return { items: items.sort((a, b) => a.rank - b.rank || b.quality - a.quality).map(i => i.value) };
    offline ||= results.some(r => r.status === 'rejected');
  }
  return { items: [], reason: rejected || (offline ? 'offline' : 'missing') };
}

async function dispatch(request, ctx) {
  const { root } = ctx;
  if (request.operation === 'accept') {
    fs.mkdirSync(path.dirname(consent(root)), { recursive: true });
    fs.writeFileSync(consent(root), consentVersion);
    return { accepted: true };
  }
  if (request.operation === 'status') {
    const anchor = request.id && local(ctx, request.id);
    return { accepted: accepted(root), sites: sites().map(site =>
      ({ key: site.key, name: site.name, language: site.language, kind: site.kind, machine: site.machine, ...declared(site, 'volumes') && { volumes: true } })),
      /* the local lists and reader components left out (source-config.cjs): the browse dialog names them, as the game entries do */
      problems: require('../../source-config.cjs').current.packProblems.map(({ file, error }) => ({ file, error })),
      book: anchor ? { title: anchor.book.title, language: anchor.language, kind: anchor.kind } : null };
  }
  if (!accepted(root)) throw Error('NOVEL_CONSENT_REQUIRED');
  if (request.operation === 'find') {
    const anchor = local(ctx, request.id);
    if (!anchor) return { skip: true };
    if (!['ja', 'zh'].includes(anchor.language)) return { items: [], reason: 'unknown' };
    return find(ctx, anchor);
  }
  const site = sites().find(s => s.key === request.site);
  if (!site || request.operation !== 'browse') throw Error('NOVEL_SOURCE_FAILED');
  const page = Math.min(499, Math.max(0, Math.trunc(Number(request.page) || 0)));
  const query = String(request.query || '').trim().slice(0, 120);
  const { items, more } = await catalog.browse(site, ctx, query, page, request.series ? { series: String(request.series) } : null);
  return { items: items.map(item => offer(root, site, request.first === 5 && serial(site) && item.episodes > 5
    ? { ...item, first: 5 } : item)), more: !!more };
}

async function importBook(ctx, site, item, report) {
  if (site.id === 'aozora') return require('./public-books.cjs').download(item.id, ctx, report);
  report({ phase: 'downloading' });
  const content = await catalog.bytes(site, item, ctx, report);
  const chapters = Array.isArray(content) ? content : null;
  const data = chapters ? chapters.map(c => c.title + '\n' + c.text).join('\n\n') : content;
  ctx.signal.throwIfAborted();
  const base = path.join(ctx.root, 'cache', 'novel-acquisitions');
  fs.mkdirSync(base, { recursive: true });
  const temp = fs.mkdtempSync(path.join(base, 'preset-'));
  try {
    const title = item.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 70);
    const file = path.join(temp, site.language + '-' + title + (site.kind === 'comic' ? '.cbz' : site.format === 'epub' ? '.epub' : '.txt'));
    await fs.promises.writeFile(file, data, { signal: ctx.signal });
    ctx.signal.throwIfAborted();
    report({ phase: 'importing' });
    const preset = provenance(site, item);
    const result = await library.importFiles(ctx.root, ctx.db, [file], { runtime: ctx.runtime,
      downloadDirectory: storage.directoryForDownload(ctx.root), publicText: { ...item, language: site.language, preset, chapters,
        title: item.first ? item.title + ' (WEB版 1–' + item.first + ')' : item.title } });
    const entry = result.imported[0] || result.skipped[0];
    if (!entry) throw Error(result.failed[0]?.error || 'NOVEL_PARSE_FAILED');
    return { bookId: entry.id, fresh: !!result.imported.length, duplicate: !!result.skipped.length };
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}

async function download(id, ctx, report) {
  const { root } = ctx;
  const ticket = tickets.get(id);
  if (!accepted(root) || !ticket || ticket.root !== root) throw Error('NOVEL_DOWNLOAD_EXPIRED');
  const site = sites().find(s => s.key === ticket.site.key);
  if (!site || JSON.stringify(site) !== JSON.stringify(ticket.site)) throw Error('NOVEL_DOWNLOAD_EXPIRED');
  const { item, partner } = ticket;
  if (partner && !local(ctx, partner)) throw Error('NOVEL_INVALID_PAIR');
  const key = identity(root, site, item);
  if (verdicts.size >= 2000) verdicts.delete(verdicts.keys().next().value);
  const result = await importBook(ctx, site, item, report).catch(error => {
    if (error.message === 'NOVEL_TEXT_QUALITY') verdicts.set(key, { reason: 'quality' });
    if (error.message === 'NOVEL_VOLUME_INCOMPLETE') verdicts.set(key, { reason: 'incomplete' });
    throw error;
  });
  if (site.kind === 'novel') verdicts.set(key, { reason: '' });
  if (!partner) return result;
  ctx.signal.throwIfAborted();
  try {
    pairDownloaded(ctx, site, partner, result.bookId);
  } catch (error) {
    if (!['NOVEL_INVALID_PAIR', 'NOVEL_NOT_FOUND'].includes(error.message)) throw error;
    return { ...result, pairFailed: true };
  }
  return { ...result, readPair: site.language === 'ja' ? result.bookId : partner };
}

function pairDownloaded({ db, root }, site, partner, other) {
  if (other === partner) throw Error('NOVEL_INVALID_PAIR');
  if (site.kind === 'comic') {
    for (const [self, expected] of [[partner, other], [other, partner]]) {
      const state = comic.dispatch(db, root, { id: self });
      if (state.disabled || (state.pair && state.pair.id !== expected)) throw Error('NOVEL_INVALID_PAIR');
    }
    comic.dispatch(db, root, { id: partner, operation: 'set', other });
  } else {
    if (db.prepare('SELECT 1 FROM novel_edition_pairs WHERE novel_id IN (?,?) OR partner_id IN (?,?)')
      .get(partner, other, partner, other)) throw Error('NOVEL_INVALID_PAIR');
    // 同哈希可能复用了书架上的旧书，按实际入库的发行版再次核对。
    const rows = db.prepare("SELECT * FROM novels WHERE id IN (?,?) AND status='active'").all(partner, other);
    if (rows.length !== 2 || !editions.compatibleRelease(...library.editionRecords(db, root, rows))) throw Error('NOVEL_INVALID_PAIR');
    library.setEditionPair(db, partner, other);
  }
}

module.exports = { dispatch, download };

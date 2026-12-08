// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 内置网文书源：syosetu（日文原文）+ linovelib（中文汉化），以及两边的作品配对和对照阅读。
   设置：data/config/novel-web.json（开关）；手动配对：data/config/novel-web-pairs.json。代理沿用书源设置里的 HTTP 代理。 */
const fs = require('node:fs');
const path = require('node:path');
const { createFetcher, RELAY, MIRRORS } = require('./fetch.cjs');
const syosetu = require('./syosetu.cjs');
const linovelib = require('./linovelib.cjs');
const { coreTitle, rankWorks, matchChapters } = require('./match.cjs');
/* 逐句对齐在工作线程里算（align-worker.cjs），服务进程不被一话的对齐卡住 */
const aligner = require('./align-worker.cjs');
const { glossary } = require('./gloss.cjs');
const { simplify } = require('../forms.cjs');

const BUILTIN = ['syosetu', 'linovelib'];
const settingsFile = root => path.join(root, 'data', 'config', 'novel-web.json');
const pairsFile = root => path.join(root, 'data', 'config', 'novel-web-pairs.json');
/* 哔哩轻小说验证码通过后的会话 cookie（desktop/src/linovelib_verify.rs 交回）：放 cache，不进设置、日志和诊断 */
const sessionFile = root => path.join(root, 'cache', 'novel-web-session.json');
/* 每一话的汉化能不能完整对上（alignChapter 的 perfect）：读过的话记在这里，作品页据此说这本书的汉化能不能用 */
const verdictFile = root => path.join(root, 'cache', 'novel-web-align.json');
const sessionCookie = root => {
  const saved = readJson(sessionFile(root), {})?.linovelib;
  return typeof saved?.cookie === 'string' ? saved.cookie : '';
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 1));
  fs.renameSync(file + '.tmp', file);
}

function readSettings(root) {
  const saved = readJson(settingsFile(root), {});
  const enabled = {};
  for (const id of BUILTIN) enabled[id] = saved?.enabled?.[id] !== false;
  return { enabled };
}

const proxyOf = root => {
  try { return require('../source/book-site.cjs').readConfig(root).proxy || ''; } catch { return ''; }
};

/* 每个服务实例一份抓取器（限速队列与「上次通的线路」在进程内共享） */
const fetchers = new Map();
function sources(root, options = {}) {
  const proxy = options.proxy ?? proxyOf(root);
  const cacheKey = root + '\n' + proxy;
  let fetcher = options.fetcher || fetchers.get(cacheKey);
  if (!fetcher) {
    fetcher = createFetcher({ root, proxy });
    fetchers.set(cacheKey, fetcher);
  }
  return { syosetu: syosetu.create(fetcher), linovelib: linovelib.create(fetcher, { cookie: () => sessionCookie(root) }), fetcher, proxy };
}

const failure = error => ({ error: /^WEBNOVEL_[A-Z_]+$/.test(error?.message) ? error.message : 'WEBNOVEL_INTERNAL',
  attempts: error?.attempts || [], ...(error?.url ? { url: error.url } : {}) });

function routeList(root, proxy) {
  const describe = (name, site) => ({
    name,
    state: name === 'proxy' ? (proxy ? 'ready' : 'unset') : name === 'direct' ? 'ready'
      : name === 'relay' ? (RELAY.enabled ? 'ready' : 'not-deployed') : (MIRRORS.some(entry => entry.site === site) ? 'ready' : 'none-approved'),
  });
  return {
    syosetu: syosetu.SITE.routes.map(name => describe(name, 'syosetu')),
    linovelib: linovelib.SITE.routes.map(name => describe(name, 'linovelib')),
  };
}

function config(root, request) {
  if (request.operation === 'session') {
    const cookie = String(request.cookie ?? '');
    if (request.source !== 'linovelib' || cookie.length > 8192 || /[\r\n]/.test(cookie)) throw Error('WEBNOVEL_BAD_ID');
    writeJson(sessionFile(root), { linovelib: { cookie, at: Date.now() } });
    return { saved: true };
  }
  const current = readSettings(root);
  if (request.operation === 'save' && request.enabled && typeof request.enabled === 'object') {
    for (const id of BUILTIN) if (typeof request.enabled[id] === 'boolean') current.enabled[id] = request.enabled[id];
    writeJson(settingsFile(root), current);
  }
  const proxy = proxyOf(root);
  const routes = routeList(root, proxy);
  return {
    sources: BUILTIN.map(id => ({ id, lang: id === 'syosetu' ? 'ja' : 'zh', origin: id === 'syosetu' ? 'https://syosetu.com/' : 'https://www.linovelib.com/',
      enabled: current.enabled[id], routes: routes[id] })),
    proxy: Boolean(proxy),
  };
}

const pairKey = id => 'syosetu:' + id;
function readPairs(root) { return readJson(pairsFile(root), {}) || {}; }

/* 找中文版：手动配过的优先；否则按作者作品页打分，够把握才自动选 */
async function counterpart(root, src, work) {
  const saved = readPairs(root)[pairKey(work.id)];
  if (saved?.zh === null) return { zh: null, candidates: [], manual: true };
  if (saved?.zh) return { zh: await src.linovelib.toc(saved.zh), candidates: [], manual: true };
  const authors = [...new Set([work.author, simplify(work.author)].map(name => String(name || '').replace(/[\s　]+/g, '')).filter(Boolean))];
  const found = [];
  for (const author of authors) {
    for (const item of await src.linovelib.byAuthor(author)) if (!found.some(entry => entry.id === item.id)) found.push({ ...item, author });
    if (found.length) break;
  }
  const ranked = rankWorks(work, found);
  const best = ranked.find(item => item.match.sure);
  return { zh: best ? await src.linovelib.toc(best.id) : null, candidates: ranked.slice(0, 8), manual: false };
}

async function work(root, request, options) {
  const src = sources(root, options);
  const settings = readSettings(root);
  if (!settings.enabled.syosetu) return { error: 'WEBNOVEL_SOURCE_DISABLED', source: 'syosetu' };
  let ja;
  try { ja = await src.syosetu.toc(request.id); } catch (error) { return { ...failure(error), side: 'ja' }; }
  const result = { ja, zh: null, candidates: [], chapters: [], manual: false };
  if (!settings.enabled.linovelib) return { ...result, zhDisabled: true };
  /* 作品页先画目录，再找中文版：pair:false 只读目录 */
  if (request.pair === false) return { ...result, pairing: true };
  try {
    Object.assign(result, await counterpart(root, src, ja));
  } catch (error) {
    result.zhError = failure(error);
  }
  result.searchUrl = src.linovelib.searchUrl(simplify(coreTitle(result.zh?.title || ja.title)));
  if (result.zh) {
    Object.assign(result, bookVerdict(root, ja.id, result.zh.id));
    const overrides = readPairs(root)[pairKey(ja.id)]?.chapters || {};
    result.chapters = matchChapters(ja.chapters, result.zh.chapters).map((entry, index) => {
      const forced = overrides[ja.chapters[index].id];
      if (forced === null) return { zh: null, score: 0, sure: true, manual: true };
      if (forced !== undefined) {
        /* 有书号的章按书号记；目录里是坏链接的章按位置记成 #序号 */
        const target = String(forced).startsWith('#') ? Number(String(forced).slice(1))
          : result.zh.chapters.findIndex(chapter => chapter.id === forced);
        if (target >= 0 && target < result.zh.chapters.length) return { zh: target, score: 1, sure: true, manual: true };
      }
      return entry;
    });
  }
  return result;
}

function pair(root, request) {
  const id = syosetu.ncodeOf(request.id);
  if (!id) throw Error('WEBNOVEL_BAD_ID');
  const pairs = readPairs(root);
  const entry = pairs[pairKey(id)] || {};
  if ('zh' in request) {
    const zh = request.zh === null ? null : request.zh === '' ? undefined : linovelib.bookIdOf(request.zh);
    if (zh === '') throw Error('WEBNOVEL_BAD_ID');
    if (entry.zh !== zh) delete entry.chapters;
    entry.zh = zh;
  }
  if (request.chapter !== undefined) {
    entry.chapters ||= {};
    const value = request.zhChapter;
    if (value === undefined) delete entry.chapters[String(request.chapter)];
    else entry.chapters[String(request.chapter)] = value === null ? null : String(value);
  }
  if (entry.zh === undefined && !Object.keys(entry.chapters || {}).length) delete pairs[pairKey(id)];
  else pairs[pairKey(id)] = entry;
  writeJson(pairsFile(root), pairs);
  return { saved: true };
}

/* 这本书的汉化能不能当译文用，按读过的话算：perfect 为 null 表示还一话都没判定过，否则是「判定过的话里至少一半能完整对上」；
   judged 是判定过的话（{ 话号: true | false }）。没取全的（truncated）、没筛过的（unfiltered）、没有可比的（none）不算数，那是取页面的事，不是版本的事 */
function bookVerdict(root, id, zh) {
  const saved = readJson(verdictFile(root), {})?.[pairKey(id)];
  const judged = saved?.zh === String(zh) ? saved.chapters || {} : {};
  const votes = Object.values(judged);
  return { perfect: votes.length ? votes.filter(Boolean).length * 2 >= votes.length : null, judged };
}
function rememberVerdict(root, id, zh, chapterId, align) {
  if (!id || !zh || ['truncated', 'none', 'unfiltered'].includes(align.reason)) return;
  const all = readJson(verdictFile(root), {}) || {};
  const entry = all[pairKey(id)]?.zh === String(zh) ? all[pairKey(id)] : { zh: String(zh), chapters: {} };
  if (entry.chapters[String(chapterId)] === align.perfect) return;
  entry.chapters[String(chapterId)] = align.perfect;
  all[pairKey(id)] = entry;
  try { writeJson(verdictFile(root), all); } catch { /* 记不下来不影响阅读 */ }
}

/* 一话对照：request { id, chapter, zh?, zhChapter?, zhIndex?, reader? }。
   reader 是阅读页这一个实例的号：同一个阅读页又要了一话（翻到下一话、换了话），前一话还没算完的对齐就不要了——
   排着队的拿掉，正在算的停掉（align-worker.cjs）；阅读页关掉时发 novel_web_cancel。对齐的 30 秒时限只是最后的保护 */
const reading = new Map();
const READER = /^[\w-]{1,64}$/;
async function chapter(root, request, options = {}) {
  const reader = typeof request.reader === 'string' && READER.test(request.reader) ? request.reader : '';
  if (!reader) return chapterOnce(root, request, options);
  reading.get(reader)?.abort();
  const controller = new AbortController();
  reading.set(reader, controller);
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  try { return await chapterOnce(root, request, { ...options, signal }); }
  finally { if (reading.get(reader) === controller) reading.delete(reader); }
}
/* 阅读页关掉了：它还没算完的那一话不要了。request { reader } */
function cancel(request) {
  const reader = typeof request.reader === 'string' && READER.test(request.reader) ? request.reader : '';
  const controller = reader ? reading.get(reader) : null;
  controller?.abort();
  if (controller) reading.delete(reader);
  return { cancelled: Boolean(controller) };
}
async function chapterOnce(root, request, options) {
  const src = sources(root, options);
  let ja;
  try { ja = await src.syosetu.chapter(request.id, request.chapter); } catch (error) { return { ...failure(error), side: 'ja' }; }
  const result = { ja, zh: null };
  const candidates = Array.isArray(request.candidates) ? [...new Set(request.candidates.filter(Number.isInteger))].slice(0, 3) : [];
  if (request.zh && (request.zhChapter || Number.isInteger(request.zhIndex) || candidates.length)) {
    const browser = [];
    try {
      if (candidates.length) {
        const { chapters } = await src.linovelib.toc(request.zh);
        const ranked = [];
        let failed;
        for (const index of candidates) {
          if (!chapters[index] || chapters[index].extra) continue;
          try {
            const page = await zhChapter(root, src, request.zh, chapters[index].id, { chapters, index });
            ranked.push({ page, index, score: await aligner.chapterEvidence(ja.blocks, page.blocks, { signal: options?.signal }) });
          } catch (error) { failed = error; }
        }
        if (!ranked.length && failed) throw failed;
        ranked.sort((a, b) => b.score - a.score);
        if (ranked[0]?.score >= 2 && ranked[0].score > (ranked[1]?.score || 0) * 1.25) {
          result.zh = ranked[0].page;
          result.zhIndex = ranked[0].index;
        }
      } else {
        const toc = Number.isInteger(request.zhIndex) && !request.zhChapter ? (await src.linovelib.toc(request.zh)).chapters : [];
        result.zh = await zhChapter(root, src, request.zh, request.zhChapter || '', { chapters: toc, index: request.zhIndex });
      }
      if (result.zh) needsBrowser(result.zh, request.zh, browser);
    } catch (error) { result.zhError = failure(error); }
    if (result.zh) {
      const volume = await volumePlates(root, src, request.zh, result.zh.id, browser, result.zhIndex ?? request.zhIndex);
      result.volumePictures = volume.pictures;
      if (volume.opening) result.plates = volume.pictures;
    }
    /* 纯 HTTP 拿不全的章（正文被截断、插图块没给）：交给阅读页用隐藏 WebView 取整章（desktop/src/linovelib_verify.rs 的 page），
       取回来经 novel_web_zh_pages 存进按章缓存，下次直接读缓存 */
    if (browser.length) result.browser = browser;
  }
  /* 装了本地辞书（学习组件）时，日文每句的词的中文释义也拿去当对齐的线索；都在本机，不联网 */
  const runtime = options?.runtime;
  const zhBlocks = result.zh?.blocks || [];
  const glosses = runtime && zhBlocks.length
    ? await glossary(runtime, await aligner.pieces(ja.blocks, { signal: options?.signal })) : new Map();
  try {
    result.align = await aligner.alignChapter(ja.blocks, zhBlocks, { glosses, unfiltered: Boolean(result.zh?.unfiltered), signal: options?.signal });
  } catch (error) { return { ...failure(error), side: 'align' }; }
  if (result.zh && request.zh) rememberVerdict(root, syosetu.ncodeOf(request.id), linovelib.bookIdOf(request.zh), request.chapter ?? '', result.align);
  /* 日文段落的分词和注音走日报同一套（services/daily.cjs paragraphTokens），点读卡片也复用日报的 */
  if (runtime) {
    const paragraphs = result.align.rows.flatMap(row => row.ja ? [row.ja] : []);
    try {
      const tokenized = await require('../../daily.cjs').paragraphTokens(runtime, paragraphs.map(block => block.text));
      paragraphs.forEach((block, index) => { if (tokenized[index]?.tokens?.length) block.tokens = tokenized[index].tokens; });
    } catch { /* 没有分词也能读 */ }
  }
  /* 这一卷的彩页（「插图」章）放在卷首第一话的最前面，像文库本开头的彩页 */
  if (result.plates?.length) result.align.rows.unshift(...result.plates.map(src => ({ t: 'img', src, side: 'zh', plate: true })));
  delete result.plates;
  return result;
}

/* 隐藏 WebView 取回的整章：按章存在 cache 里，30 天。
   SHOWN：只收「页面上实际显示的段落」。哔哩轻小说的页面里混着藏起来不显示的重复段落（每页二十来段），
   早先的缓存把它们也存进去了，对照里就成了重复、错位的汉化；没有这个记号的旧缓存不再用，重新取 */
const BROWSER_TTL = 30 * 24 * 60 * 60e3;
const SHOWN = 2;
const browserFile = (root, book, cid) => path.join(root, 'cache', 'novel-web-browser', `linovelib-${book}-${cid}.json`);
function browserChapter(root, book, cid) {
  const id = linovelib.bookIdOf(book);
  if (!id || !/^\d{1,9}$/.test(String(cid))) return null;
  const saved = readJson(browserFile(root, id, cid), null);
  if (!saved || saved.v !== SHOWN || !Array.isArray(saved.blocks) || Date.now() - saved.at > BROWSER_TTL) return null;
  return { title: saved.title || '', blocks: saved.blocks, url: `https://www.linovelib.com/novel/${id}/${cid}.html`, route: 'browser',
    complete: saved.complete !== false, imagesHidden: false, id: String(cid), browser: true };
}
/* 汉化的一章：有整章缓存（隐藏 WebView 取回、筛过的）就用缓存，没有走 HTTP */
async function zhChapter(root, src, book, cid, options) {
  if (!cid) cid = await src.linovelib.resolve(book, options.chapters, options.index);
  return browserChapter(root, book, cid) || src.linovelib.chapter(book, cid);
}
/* HTTP 拿到的不够用的章要隐藏 WebView 重取：正文被截断、插图块没给，或者正文没筛过（可能混着不显示的重复段落） */
function needsBrowser(zh, book, list) {
  if (zh.browser || (zh.complete && !zh.imagesHidden && !zh.unfiltered)) return;
  list.push({ zh: linovelib.bookIdOf(book), chapter: zh.id, url: zh.url, viaProxy: zh.route === 'proxy' });
}

/* 隐藏 WebView 取回的各页 HTML：用同一个解析器解析，整章存进缓存。只收哔哩轻小说的章节页结构 */
function savePages(root, request) {
  const book = linovelib.bookIdOf(request.zh);
  const cid = String(request.chapter || '');
  const pages = Array.isArray(request.pages) ? request.pages.slice(0, 12).map(String) : [];
  if (!book || !/^\d{1,9}$/.test(cid) || !pages.length || pages.some(html => html.length > 2e6)) throw Error('WEBNOVEL_BAD_ID');
  let parsed;
  try { parsed = pages.map(html => linovelib.parsePage(html, book, cid)); } catch { throw Error('WEBNOVEL_RESPONSE'); }
  /* 桌面端交来的必须是筛过的页面：只留显示出来的段落（desktop/src/linovelib_verify.rs 的 READ_PAGE 打上记号） */
  if (!parsed.every(page => page.shown)) throw Error('WEBNOVEL_RESPONSE');
  const blocks = parsed.flatMap(page => page.blocks);
  if (!blocks.length) throw Error('WEBNOVEL_RESPONSE');
  const complete = parsed.every(page => !page.truncated);
  writeJson(browserFile(root, book, cid), { v: SHOWN, at: Date.now(), title: parsed[0].title, blocks, complete });
  return { saved: true, complete, paragraphs: blocks.filter(block => block.t === 'p').length, images: blocks.filter(block => block.t === 'img').length };
}

/* 本卷彩页可从任一话的插图页签查看，只有卷首第一话也在正文开头排入彩页 */
async function volumePlates(root, src, book, chapterId, browser, index) {
  const pictures = new Set();
  let opening = false;
  try {
    const { chapters } = await src.linovelib.toc(book);
    const at = Number.isInteger(index) ? index : chapters.findIndex(chapter => chapter.id === chapterId);
    if (!chapters[at]) return { pictures: [], opening };
    let first = at;
    while (first > 0 && chapters[first - 1].volume === chapters[at].volume) first--;
    let i = first;
    for (; chapters[i]?.volume === chapters[at].volume && chapters[i].extra; i++) {
      const page = await zhChapter(root, src, book, chapters[i].id, { chapters, index: i });
      needsBrowser(page, book, browser);
      for (const block of page.blocks) if (block.t === 'img') pictures.add(block.src);
    }
    opening = i === at;
  } catch { /* A missing plate must not discard the readable chapter. */ }
  return { pictures: [...pictures], opening };
}

/* 插图图片：只取两个书源和它们的图床，带上书源页面作 Referer；落盘缓存（抓取层的缓存，90 天），同一张图不重复下载 */
const IMAGE_HOSTS = /^https:\/\/(?:[a-z0-9-]+\.)*(?:linovelib\.com|readpai\.com|mitemin\.net|syosetu\.com)\//i;
const IMAGE_SITE = { id: 'webnovel-image', routes: ['direct', 'proxy'], gap: 300 };
const IMAGE_TTL = 90 * 24 * 60 * 60e3;
function imageMime(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (bytes.slice(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (bytes.slice(0, 4).toString() === 'RIFF' && bytes.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (bytes.slice(0, 4).toString() === 'GIF8') return 'image/gif';
  return '';
}
async function image(root, request, options) {
  const url = String(request.url || '');
  if (!IMAGE_HOSTS.test(url)) throw Error('URL_NOT_ALLOWED');
  const { fetcher } = sources(root, options);
  const referer = /(?:^|\.)(?:mitemin\.net|syosetu\.com)$/i.test(new URL(url).hostname) ? 'https://ncode.syosetu.com/' : 'https://www.linovelib.com/';
  try {
    const { body, cached } = await fetcher.get(url, {
      site: IMAGE_SITE, ttl: IMAGE_TTL, encoding: 'base64', headers: { Referer: referer, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
      /* 不是图片（错误页、验证页）就不算成功，也不进缓存 */
      parse: data => { if (!imageMime(Buffer.from(data, 'base64'))) throw Error('WEBNOVEL_RESPONSE'); return data; },
    });
    return { mime: imageMime(Buffer.from(body, 'base64')), data: body, cached };
  } catch (error) { return failure(error); }
}

/* 只打开两个书源的页面和浏览器搜索页 */
const OPENABLE = /^https:\/\/(?:ncode\.syosetu\.com|syosetu\.com|www\.linovelib\.com|www\.bing\.com\/search)(?:[/?]|$)/;
function open(request) {
  const url = String(request.url || '');
  if (!OPENABLE.test(url)) throw Error('URL_NOT_ALLOWED');
  require('../../../core/explorer.cjs').browse(url, require('node:child_process').spawn);
  return { opened: true };
}

async function test(root, request, options) {
  const src = sources(root, options);
  const id = BUILTIN.includes(request.source) ? request.source : 'syosetu';
  try { return { source: id, ...(await src[id].test()) }; }
  catch (error) { return { source: id, ok: false, ...failure(error) }; }
}

async function search(root, request, options) {
  const source = request.source === 'linovelib' ? 'linovelib' : 'syosetu';
  if (!readSettings(root).enabled[source]) return { error: 'WEBNOVEL_SOURCE_DISABLED', items: [] };
  const src = sources(root, options);
  if (source === 'linovelib') {
    const keyword = String(request.keyword || '').trim();
    return keyword ? { items: [], searchUrl: src.linovelib.searchUrl(keyword) } : { items: [] };
  }
  try {
    const items = await src.syosetu.search(request.keyword, request);
    return request.page ? { items: items.slice(0, 20), more: items.length > 20 && request.page < 100 } : { items };
  }
  catch (error) { return { items: [], ...failure(error) }; }
}

/* 加入书架要存的一份：目录取书源的作品页，简介取搜索接口（作品页上没有） */
async function shelfEntry(root, request, options) {
  const src = sources(root, options);
  const toc = await src.syosetu.toc(request.id);
  const listed = await src.syosetu.search(toc.id).catch(() => []);
  return { source: 'syosetu', language: 'ja', id: toc.id, title: toc.title, author: toc.author, url: toc.url,
    intro: listed.find(item => item.id === toc.id)?.intro || '', chapters: toc.chapters };
}

module.exports = { shelfEntry, config, work, pair, chapter, cancel, image, savePages, test, search, open, readSettings, sources, OPENABLE, IMAGE_HOSTS };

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
const { alignChapter, chapterEvidence } = require('./align.cjs');
const { simplify } = require('../forms.cjs');

const BUILTIN = ['syosetu', 'linovelib'];
const settingsFile = root => path.join(root, 'data', 'config', 'novel-web.json');
const pairsFile = root => path.join(root, 'data', 'config', 'novel-web-pairs.json');
/* 哔哩轻小说验证码通过后的会话 cookie（desktop/src/linovelib_verify.rs 交回）：放 cache，不进设置、日志和诊断 */
const sessionFile = root => path.join(root, 'cache', 'novel-web-session.json');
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

/* 一话对照：request { id, chapter, zh?, zhChapter?, zhIndex? } */
async function chapter(root, request, options) {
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
            ranked.push({ page, index, score: chapterEvidence(ja.blocks, page.blocks) });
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
  /* 日文段落的分词和注音走日报同一套（services/daily.cjs paragraphTokens），点读卡片也复用日报的 */
  result.align = alignChapter(ja.blocks, result.zh?.blocks || []);
  const runtime = options?.runtime;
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

/* 隐藏 WebView 取回的整章：按章存在 cache 里，30 天 */
const BROWSER_TTL = 30 * 24 * 60 * 60e3;
const browserFile = (root, book, cid) => path.join(root, 'cache', 'novel-web-browser', `linovelib-${book}-${cid}.json`);
function browserChapter(root, book, cid) {
  const id = linovelib.bookIdOf(book);
  if (!id || !/^\d{1,9}$/.test(String(cid))) return null;
  const saved = readJson(browserFile(root, id, cid), null);
  if (!saved || !Array.isArray(saved.blocks) || Date.now() - saved.at > BROWSER_TTL) return null;
  return { title: saved.title || '', blocks: saved.blocks, url: `https://www.linovelib.com/novel/${id}/${cid}.html`, route: 'browser',
    complete: saved.complete !== false, imagesHidden: false, id: String(cid), browser: true };
}
/* 汉化的一章：有整章缓存就用缓存，没有走 HTTP */
async function zhChapter(root, src, book, cid, options) {
  if (!cid) cid = await src.linovelib.resolve(book, options.chapters, options.index);
  return browserChapter(root, book, cid) || src.linovelib.chapter(book, cid);
}
function needsBrowser(zh, book, list) {
  if (zh.browser || (zh.complete && !zh.imagesHidden)) return;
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
  const blocks = parsed.flatMap(page => page.blocks);
  if (!blocks.length) throw Error('WEBNOVEL_RESPONSE');
  const complete = parsed.every(page => !page.truncated);
  writeJson(browserFile(root, book, cid), { at: Date.now(), title: parsed[0].title, blocks, complete });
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
  try { return { items: await src.syosetu.search(request.keyword) }; }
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

module.exports = { shelfEntry, config, work, pair, chapter, image, savePages, test, search, open, readSettings, sources, OPENABLE, IMAGE_HOSTS };

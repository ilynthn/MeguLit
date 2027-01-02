// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 网文：syosetu（日文原文）＋配对来源（中文译文，由本机签名组件提供，site-code.cjs partner()），以及两边的作品配对和对照阅读。
   没装提供配对来源的组件时只有日文原文和用户自己导入的译文。
   设置：data/config/novel-web.json（开关）；手动配对：data/config/novel-web-pairs.json。代理沿用书架设置里的 HTTP 代理。 */
const fs = require('node:fs');
const path = require('node:path');
const { createFetcher, RELAY, MIRRORS } = require('./fetch.cjs');
const syosetu = require('./syosetu.cjs');
const siteCode = require('../../site-code.cjs');
const { coreTitle, rankWorks, matchChapters } = require('./match.cjs');
/* 逐句对齐在工作线程里算（align-worker.cjs），服务进程不被一话的对齐卡住 */
const aligner = require('./align-worker.cjs');
const { glossary } = require('./gloss.cjs');
const { readTranslation } = require('../translation-import.cjs');
const { simplify } = require('../forms.cjs');

/* the paired-translation source a local signed pack provides, or null: { id, origin, imageHost, SITE, create, bookIdOf, parsePage, verify } */
const partner = () => siteCode.partner();
const builtin = () => { const p = partner(); return p?.origin ? ['syosetu', p.id] : ['syosetu']; };
const settingsFile = root => path.join(root, 'data', 'config', 'novel-web.json');
const pairsFile = root => path.join(root, 'data', 'config', 'novel-web-pairs.json');
/* 配对来源验证码通过后的会话 cookie（desktop/src/source_verify.rs 交回）：放 cache，不进设置、日志和诊断。按来源 id 存 */
const sessionFile = root => path.join(root, 'cache', 'novel-web-session.json');
/* 每一话的汉化能不能完整对上（alignChapter 的 perfect）：读过的话记在这里，作品页据此说这本书的汉化能不能用 */
const verdictFile = root => path.join(root, 'cache', 'novel-web-align.json');
/* 用户自己导入的汉化（services/novel/translation-import.cjs 读出来的章节）：一部作品一份，只存在本机，不上传 */
const IMPORTED = 'import';
const translationFile = (root, id) => path.join(root, 'data', 'novel-translations', id + '.json');
const importedBooks = new Map();
function importedBook(root, id) {
  if (!id) return null;
  const file = translationFile(root, id);
  let stamp;
  try { stamp = fs.statSync(file).mtimeMs; } catch { importedBooks.delete(file); return null; }
  if (importedBooks.get(file)?.stamp !== stamp) {
    const saved = readJson(file, null);
    importedBooks.set(file, { stamp, book: saved && Array.isArray(saved.chapters) && saved.chapters.length ? saved : null, heads: null });
  }
  return importedBooks.get(file).book;
}
const importedToc = saved => ({ source: IMPORTED, id: IMPORTED, title: saved.title || '', author: '', url: '', files: saved.files || [],
  chapters: saved.chapters.map((chapter, index) => ({ id: String(index + 1), title: chapter.title || '', volume: chapter.volume || '' })) });

/* 每一话开头的前 HEAD 段：拿来在整本导入的汉化里粗筛「哪几话像这一话」（用了哪些词在工作线程里算） */
const HEAD = 40;
/* 导入的汉化里哪一话是这一话。整本都在本机，可以拿正文比（配对来源那边每比一话都要取一次页面，只比得起目录上相邻的三话）：
   用户手动配的照用；按话名配上的先看正文开头对不对得上，对得上就是它；
   对不上、或者话名没配上的，在整本里挑开头用词最像的几话比正文，有一话明显对得上才换过去；都对不上就留着话名配的那一话，交给逐句对齐去判定 */
async function importedChapter(root, id, own, jaBlocks, request, candidates, signal) {
  const at = index => Number.isInteger(index) && own.chapters[index] ? { index, page: { title: own.chapters[index].title || '', blocks: own.chapters[index].blocks,
    url: '', route: IMPORTED, complete: true, imagesHidden: false, id: String(index + 1) } } : null;
  const named = request.zhChapter ? Number(request.zhChapter) - 1 : Number.isInteger(request.zhIndex) ? request.zhIndex : null;
  if (readPairs(root)[pairKey(id)]?.chapters?.[String(request.chapter)] !== undefined) return at(named);
  const scores = new Map();
  const evidence = async index => {
    if (!scores.has(index)) scores.set(index, await aligner.chapterEvidence(jaBlocks, own.chapters[index].blocks, { signal }));
    return scores.get(index);
  };
  if (at(named) && await evidence(named) >= 2) return at(named);
  /* 整本的开头用词只算一次（导入的文件变了才重算） */
  const entry = importedBooks.get(translationFile(root, id));
  entry.heads ||= aligner.headWords(own.chapters.map(chapter => chapter.blocks), 'zh', HEAD).then(list => list.map(words => new Set(words)));
  let heads;
  try { heads = await entry.heads; } catch (error) { entry.heads = null; throw error; }
  const words = new Set((await aligner.headWords([jaBlocks], 'ja', HEAD, { signal }))[0]);
  const alike = heads.map((head, index) => {
    let shared = 0;
    for (const word of words) if (head.has(word)) shared++;
    return { index, value: shared / Math.sqrt(Math.max(1, words.size) * Math.max(1, head.size)) };
  }).filter(item => item.value > 0).sort((a, b) => b.value - a.value).slice(0, 3).map(item => item.index);
  const indexes = [...new Set([...candidates.filter(index => at(index)), ...alike, ...(at(named) ? [named] : [])])]
    .sort((a, b) => a - b);
  const ranked = [];
  for (const index of indexes) ranked.push({ index, score: await evidence(index) });
  ranked.sort((a, b) => b.score - a.score);
  if (ranked[0]?.score >= 2 && ranked[0].score > (ranked[1]?.score || 0) * 1.25) return at(ranked[0].index);
  return at(named);
}
const sessionCookie = root => {
  const p = partner();
  const saved = p && readJson(sessionFile(root), {})?.[p.id];
  return p && saved?.origin === p.origin && typeof saved?.cookie === 'string' ? saved.cookie : '';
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
  for (const id of builtin()) enabled[id] = saved?.enabled?.[id] !== false;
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
  const p = partner();
  return { syosetu: syosetu.create(fetcher), partner: p ? p.create(fetcher, { cookie: () => sessionCookie(root) }) : null, fetcher, proxy };
}

const failure = error => ({ error: /^WEBNOVEL_[A-Z_]+$/.test(error?.message) ? error.message : 'WEBNOVEL_INTERNAL',
  attempts: error?.attempts || [], ...(error?.url ? { url: error.url } : {}) });

function routeList(root, proxy) {
  const describe = (name, site) => ({
    name,
    state: name === 'proxy' ? (proxy ? 'ready' : 'unset') : name === 'direct' ? 'ready'
      : name === 'relay' ? (RELAY.enabled ? 'ready' : 'not-deployed') : (MIRRORS.some(entry => entry.site === site) ? 'ready' : 'none-approved'),
  });
  const p = partner();
  return {
    syosetu: syosetu.SITE.routes.map(name => describe(name, 'syosetu')),
    ...p && { [p.id]: p.SITE.routes.map(name => describe(name, p.id)) },
  };
}

function config(root, request) {
  if (request.operation === 'session') {
    const cookie = String(request.cookie ?? '');
    const p = partner();
    if (!p || request.source !== p.id || cookie.length > 8192 || /[\r\n]/.test(cookie)) throw Error('WEBNOVEL_BAD_ID');
    writeJson(sessionFile(root), { [p.id]: { cookie, origin:p.origin, at: Date.now() } });
    return { saved: true };
  }
  const current = readSettings(root);
  if (request.operation === 'save' && request.enabled && typeof request.enabled === 'object') {
    for (const id of builtin()) if (typeof request.enabled[id] === 'boolean') current.enabled[id] = request.enabled[id];
    /* the switch of a source no list or local component provides right now stays in the file as it was, so it is still off when it comes back */
    const saved = readJson(settingsFile(root), {});
    const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
    const kept = plain(saved?.enabled) ? Object.fromEntries(Object.entries(saved.enabled).filter(([, on]) => typeof on === 'boolean')) : {};
    writeJson(settingsFile(root), { ...(plain(saved) ? saved : {}), enabled: { ...kept, ...current.enabled } });
  }
  const proxy = proxyOf(root);
  const routes = routeList(root, proxy);
  return {
    sources: builtin().map(id => ({ id, lang: id === 'syosetu' ? 'ja' : 'zh', origin: id === 'syosetu' ? 'https://syosetu.com/' : partner().origin + '/',
      enabled: current.enabled[id], routes: routes[id] })),
    proxy: Boolean(proxy),
  };
}

const pairKey = id => 'syosetu:' + id;
function readPairs(root) { return readJson(pairsFile(root), {}) || {}; }

/* 找中文版：手动配过的优先；否则按作者作品页打分，够把握才自动选 */
async function counterpart(root, src, work) {
  /* 用户导入了自己的汉化：就用它，不去配对来源找 */
  const own = importedBook(root, work.id);
  if (own) return { zh: importedToc(own), candidates: [], manual: true };
  const saved = readPairs(root)[pairKey(work.id)];
  if (saved?.zh === null) return { zh: null, candidates: [], manual: true };
  if (saved?.zh) return { zh: await src.partner.toc(saved.zh), candidates: [], manual: true };
  const authors = [...new Set([work.author, simplify(work.author)].map(name => String(name || '').replace(/[\s　]+/g, '')).filter(Boolean))];
  const found = [];
  for (const author of authors) {
    for (const item of await src.partner.byAuthor(author)) if (!found.some(entry => entry.id === item.id)) found.push({ ...item, author });
    if (found.length) break;
  }
  const ranked = rankWorks(work, found);
  const best = ranked.find(item => item.match.sure);
  return { zh: best ? await src.partner.toc(best.id) : null, candidates: ranked.slice(0, 8), manual: false };
}

/* 作品页（目录 + 中文版配对）的上一次结果：cache/novel-web-work/，读过的书点开就画，后台再刷新。
   手动配对、改章节对应（pair）时删掉，下次重新算 */
const workFile = (root, id) => path.join(root, 'cache', 'novel-web-work', `syosetu-${id}.json`);
function savedWork(root, id) {
  const saved = id ? readJson(workFile(root, id), null) : null;
  return saved?.ja?.id === id && Array.isArray(saved.ja.chapters) ? saved : null;
}

/* request.pair === false：马上能给的那份——读过的书给上一次的结果（refresh: true，调用方接着发完整请求刷新）；
   没读过的只取目录第一页（partial，其余几页和中文版在完整请求里并行取）。
   完整请求：目录（只补新页）和找中文版同时进行，算完存一份 */
const working = new Map();
async function work(root, request, options) {
  const settings = readSettings(root);
  if (!settings.enabled.syosetu) return { error: 'WEBNOVEL_SOURCE_DISABLED', source: 'syosetu' };
  const id = syosetu.ncodeOf(request.id);
  const saved = savedWork(root, id);
  /* 配对来源关着（或没装）、也没导入自己的汉化（#2064）：只读日文 */
  const zhOn = Boolean(settings.enabled[partner()?.id]) || Boolean(importedBook(root, id));
  /* 存下来的记录里有当时配对来源的搜索地址；配对来源现在不在（组件没装），这个地址就不能再给界面，
     否则界面照样画出「去配对来源搜」的按钮，点了却落到日文原站上 */
  const zhOff = { ...(zhOn ? {} : { zhDisabled: true, zh: null, chapters: [], candidates: [] }), ...(partner()?.origin ? {} : { searchUrl: '' }) };
  if (request.pair === false) {
    /* 这本汉化能不能用（bookVerdict）按读过的话算，存下来之后又读过的话也要算进去：每次现算 */
    if (saved) return { ...saved, ...(saved.zh ? bookVerdict(root, id, saved.zh.id) : {}), ...zhOff, cached: true, refresh: true };
    const src = sources(root, options);
    let ja;
    try { ja = await src.syosetu.toc(request.id, { pages: 1 }); } catch (error) { return { ...failure(error), side: 'ja' }; }
    const result = { ja, zh: null, candidates: [], chapters: [], manual: false };
    return zhOn ? { ...result, pairing: true } : { ...result, ...zhOff, refresh: Boolean(ja.partial) };
  }
  const key = root + '|' + id;
  if (!working.has(key)) working.set(key, freshWork(root, request, options, saved, settings).finally(() => working.delete(key)));
  return working.get(key);
}

async function freshWork(root, request, options, saved, settings) {
  const src = sources(root, options);
  /* 找中文版只要书名和作者：目录第一页（上一次的结果、或刚取过的缓存）一到就开始，不等后面几页 */
  let head;
  try { head = saved?.ja || await src.syosetu.toc(request.id, { pages: 1 }); } catch (error) { return { ...failure(error), side: 'ja' }; }
  const pairing = settings.enabled[partner()?.id] || importedBook(root, head.id) ? counterpart(root, src, head).catch(error => ({ zhError: failure(error) })) : null;
  let ja;
  try { ja = await src.syosetu.toc(request.id, { known: saved?.ja.chapters }); } catch (error) { return { ...failure(error), side: 'ja' }; }
  const result = { ja, zh: null, candidates: [], chapters: [], manual: false };
  if (!pairing) return { ...result, zhDisabled: true };
  Object.assign(result, await pairing);
  result.searchUrl = partner()?.origin ? src.partner.searchUrl(simplify(coreTitle(result.zh?.title || ja.title))) : '';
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
  /* 中文版这次没找成（网络、验证码）不存：下次打开仍显示上一次的配对 */
  if (!result.zhError) writeJson(workFile(root, ja.id), result);
  return result;
}

function pair(root, request) {
  const id = syosetu.ncodeOf(request.id);
  if (!id) throw Error('WEBNOVEL_BAD_ID');
  const pairs = readPairs(root);
  const entry = pairs[pairKey(id)] || {};
  if ('zh' in request) {
    const zh = request.zh === null ? null : request.zh === '' ? undefined : (partner()?.bookIdOf(request.zh) || '');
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
  fs.rmSync(workFile(root, id), { force: true });
  return { saved: true };
}

/* 这本书的汉化能不能当译文用，按读过的话算：perfect 为 null 表示还一话都没判定过，否则是「判定过的话里至少一半能完整对上」；
   judged 是判定过的话（{ 话号: true | false }）。没取全的（truncated）、没筛过的（unfiltered）、没有可比的（none）不算数，那是取页面的事，不是版本的事 */
function bookVerdict(root, id, zh) {
  const saved = readJson(verdictFile(root), {})?.[pairKey(id)];
  const judged = saved?.zh === String(zh) ? saved.chapters || {} : {};
  const votes = Object.values(judged);
  /* coverage：判定过的话各配上了多少（{ 话号: [原文配上的比例, 汉化配上的比例] }），给界面解释「为什么对不上」 */
  return { perfect: votes.length ? votes.filter(Boolean).length * 2 >= votes.length : null, judged, coverage: saved?.zh === String(zh) ? saved.coverage || {} : {} };
}
function rememberVerdict(root, id, zh, chapterId, align) {
  if (!id || !zh || ['truncated', 'none', 'unfiltered'].includes(align.reason)) return;
  const all = readJson(verdictFile(root), {}) || {};
  const entry = all[pairKey(id)]?.zh === String(zh) ? all[pairKey(id)] : { zh: String(zh), chapters: {} };
  const share = [align.coverage.ja, align.coverage.zh];
  entry.coverage ||= {};
  if (entry.chapters[String(chapterId)] === align.perfect && String(entry.coverage[String(chapterId)]) === String(share)) return;
  entry.chapters[String(chapterId)] = align.perfect;
  entry.coverage[String(chapterId)] = share;
  all[pairKey(id)] = entry;
  try { writeJson(verdictFile(root), all); } catch { /* 记不下来不影响阅读 */ }
}

/* 一话对照：request { id, chapter, zh?, zhChapter?, zhIndex?, reader?, only?, tokens? }。
   only: 'ja' 只给原文：阅读页先画原文，中文版（配对来源同站常是几秒一页，一话要好几页）再用完整请求后补；
   tokens: false 不分词（plain: true）：一话四五百段分词要 3～4 秒，先出带作者注音的原文，分好词的再换上。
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
  const result = { ja, zh: null, ...(request.only === 'ja' ? { only: 'ja' } : {}), ...(request.tokens === false ? { plain: true } : {}) };
  const candidates = Array.isArray(request.candidates) ? [...new Set(request.candidates.filter(Number.isInteger))].slice(0, 3) : [];
  if (request.only === 'ja') { /* 只要原文：不碰汉化 */ }
  else if (request.zh === IMPORTED) {
    const own = importedBook(root, syosetu.ncodeOf(request.id));
    let found = null;
    try { found = own ? await importedChapter(root, syosetu.ncodeOf(request.id), own, ja.blocks, request, candidates, options?.signal) : null; }
    catch (error) { return { ...failure(error), side: 'align' }; }
    if (found) { result.zh = found.page; result.zhIndex = found.index; }
  } else if (request.zh && (request.zhChapter || Number.isInteger(request.zhIndex) || candidates.length)) {
    const browser = [];
    try {
      if (candidates.length) {
        const { chapters } = await src.partner.toc(request.zh);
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
        const toc = Number.isInteger(request.zhIndex) && !request.zhChapter ? (await src.partner.toc(request.zh)).chapters : [];
        result.zh = await zhChapter(root, src, request.zh, request.zhChapter || '', { chapters: toc, index: request.zhIndex });
      }
      if (result.zh) needsBrowser(result.zh, request.zh, browser);
    } catch (error) { result.zhError = failure(error); }
    if (result.zh) {
      const volume = await volumePlates(root, src, request.zh, result.zh.id, browser, result.zhIndex ?? request.zhIndex);
      result.volumePictures = volume.pictures;
      if (volume.opening) result.plates = volume.pictures;
    }
    /* 纯 HTTP 拿不全的章（正文被截断、插图块没给）：交给阅读页用隐藏 WebView 取整章（desktop/src/source_verify.rs 的 page），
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
  if (result.zh && request.zh) rememberVerdict(root, syosetu.ncodeOf(request.id), request.zh === IMPORTED ? IMPORTED : partner()?.bookIdOf(request.zh), request.chapter ?? '', result.align);
  /* 只要判定（check）：到这儿就够了 */
  if (request.verdict) return result;
  /* 日文段落的分词和注音走日报同一套（services/daily.cjs paragraphTokens），点读卡片也复用日报的 */
  if (runtime && request.tokens !== false) {
    const paragraphs = result.align.rows.flatMap(row => row.ja ? [row.ja] : []);
    const tokenized = await tokensOf(runtime, paragraphs.map(block => block.text));
    paragraphs.forEach((block, index) => { if (tokenized[index]?.length) block.tokens = tokenized[index]; });
  }
  /* 这一卷的彩页（「插图」章）放在卷首第一话的最前面，像文库本开头的彩页 */
  if (result.plates?.length) result.align.rows.unshift(...result.plates.map(src => ({ t: 'img', src, side: 'zh', plate: true })));
  delete result.plates;
  return result;
}

/* 库的大卡上读到的那一段：这一话读过就在 30 天的页面缓存里，没有才向来源取一次（和打开这一话同一个请求）。
   place 是阅读页记下的那一块原文和第几次出现，找不到就从这一话开头。取不到、等太久都返回空，页面退回章名 */
const EXCERPT_CHARS = 240, EXCERPT_WAIT = 10e3;
async function excerpt(root, { id, index, place }, options = {}) {
  if (!readSettings(root).enabled.syosetu) return [];
  const ncode = syosetu.ncodeOf(id), toc = savedWork(root, ncode)?.ja.chapters;
  let timer;
  const late = new Promise(resolve => { timer = setTimeout(resolve, EXCERPT_WAIT, null); });
  const page = await Promise.race([sources(root, options).syosetu.chapter(ncode, toc?.[index]?.id ?? String(index + 1)).catch(() => null), late]);
  clearTimeout(timer);
  const lines = (page?.blocks || []).filter(block => block.t === 'p' && block.text.trim());
  let seen = 0, from = lines.findIndex(block => block.text === place?.text && seen++ === (Number(place.nth) || 0));
  if (from < 0 && place?.text) from = lines.findIndex(block => block.text.startsWith(place.text) || String(place.text).startsWith(block.text));
  const out = [];
  for (let at = Math.max(0, from), taken = 0; at < lines.length && taken < EXCERPT_CHARS; taken += lines[at++].text.length) out.push({ text: lines[at].text, ruby: rubySpans(lines[at]) });
  return out;
}
/* 作者注音换成书架正文的区间写法：[字头, 字尾, 读音, 括号尾] */
function rubySpans({ text, ruby }) {
  const spans = [];
  let at = 0;
  for (const part of ruby || []) {
    const start = text.indexOf(part.text, at);
    if (start < 0) return [];
    at = start + part.text.length;
    if (part.rt) spans.push([start, at, part.rt, at]);
  }
  return spans;
}

/* 导入汉化：request { id, paths }。paths 是用户选的文件或文件夹；读出章节存在本机，这部作品从此用这份汉化。
   换了汉化，原来手动配的话和按话记的判定都作废 */
function forgetPairing(root, id) {
  const pairs = readPairs(root);
  if (pairs[pairKey(id)]?.chapters) {
    delete pairs[pairKey(id)].chapters;
    if (pairs[pairKey(id)].zh === undefined) delete pairs[pairKey(id)];
    writeJson(pairsFile(root), pairs);
  }
  const verdicts = readJson(verdictFile(root), {}) || {};
  if (verdicts[pairKey(id)]) { delete verdicts[pairKey(id)]; writeJson(verdictFile(root), verdicts); }
  /* 作品页存的那一份配的是原来的汉化 */
  fs.rmSync(workFile(root, id), { force: true });
}
async function importTranslation(root, request) {
  const id = syosetu.ncodeOf(request.id);
  const paths = Array.isArray(request.paths) ? request.paths.map(String).filter(Boolean).slice(0, 200) : [];
  if (!id || !paths.length) throw Error('WEBNOVEL_BAD_ID');
  const book = await readTranslation(paths);
  const summary = { title: book.title, chapters: book.chapters.length, files: book.files, skipped: book.skipped };
  if (!book.chapters.length) return { imported: false, ...summary };
  writeJson(translationFile(root, id), { v: 1, at: Date.now(), title: book.title, files: book.files,
    chapters: book.chapters.map(({ title, volume, blocks }) => ({ title, volume, blocks })) });
  forgetPairing(root, id);
  return { imported: true, ...summary };
}
/* 只判定一话对不对得上，不排版：导入汉化以后「检查全部」一话一话地问。原文照常取（取过的有缓存），汉化在本机 */
async function check(root, request, options) {
  if (request.zh !== IMPORTED) throw Error('WEBNOVEL_BAD_ID');
  const result = await chapter(root, { ...request, verdict: true }, options);
  if (result.error) return result;
  return result.zh ? { perfect: result.align.perfect, reason: result.align.reason, coverage: result.align.coverage, zhIndex: result.zhIndex }
    : { perfect: null, reason: 'none', coverage: { ja: 0, zh: 0 }, zhIndex: null };
}
function removeTranslation(root, request) {
  const id = syosetu.ncodeOf(request.id);
  if (!id) throw Error('WEBNOVEL_BAD_ID');
  fs.rmSync(translationFile(root, id), { force: true });
  forgetPairing(root, id);
  return { removed: true };
}

/* 分好的词按段记在内存里（最多约十几话）：同一话的原文请求和带中文版的请求、预取和打开，同一段只分一次。
   没分出来（没装词典）的不记，装好后下次就有 */
const TOKEN_LIMIT = 6000;
const tokenMemo = new Map();
async function tokensOf(runtime, texts) {
  const todo = [...new Set(texts.filter(text => !tokenMemo.has(text)))];
  if (todo.length) {
    const job = require('../../daily.cjs').paragraphTokens(runtime, todo).catch(() => []);
    todo.forEach((text, i) => {
      const tokens = job.then(out => out[i]?.tokens?.length ? out[i].tokens : null);
      tokenMemo.set(text, tokens);
      tokens.then(value => { if (!value && tokenMemo.get(text) === tokens) tokenMemo.delete(text); });
    });
  }
  const wanted = texts.map(text => tokenMemo.get(text) || null);
  for (const old of [...tokenMemo.keys()].slice(0, Math.max(0, tokenMemo.size - TOKEN_LIMIT))) tokenMemo.delete(old);
  return Promise.all(wanted);
}

/* 隐藏 WebView 取回的整章：按章存在 cache 里，30 天。
   SHOWN：只收「页面上实际显示的段落」。配对来源的页面里可能混着藏起来不显示的重复段落，
   早先的缓存把它们也存进去了，对照里就成了重复、错位的汉化；没有这个记号的旧缓存不再用，重新取 */
const BROWSER_TTL = 30 * 24 * 60 * 60e3;
const SHOWN = 2;
const browserFile = (root, source, book, cid) => path.join(root, 'cache', 'novel-web-browser', `${source}-${book}-${cid}.json`);
function browserChapter(root, book, cid) {
  const p = partner();
  const id = p?.bookIdOf(book);
  if (!id || !/^\d{1,9}$/.test(String(cid))) return null;
  const saved = readJson(browserFile(root, p.id, id, cid), null);
  if (!saved || saved.v !== SHOWN || !Array.isArray(saved.blocks) || Date.now() - saved.at > BROWSER_TTL) return null;
  return { title: saved.title || '', blocks: saved.blocks, url: p.chapterUrl(id, cid), route: 'browser',
    complete: saved.complete !== false, imagesHidden: false, id: String(cid), browser: true };
}
/* 汉化的一章：有整章缓存（隐藏 WebView 取回、筛过的）就用缓存，没有走 HTTP */
async function zhChapter(root, src, book, cid, options) {
  if (!cid) cid = await src.partner.resolve(book, options.chapters, options.index);
  return browserChapter(root, book, cid) || src.partner.chapter(book, cid);
}
/* HTTP 拿到的不够用的章要隐藏 WebView 重取：正文被截断、插图块没给，或者正文没筛过（可能混着不显示的重复段落） */
function needsBrowser(zh, book, list) {
  if (zh.browser || (zh.complete && !zh.imagesHidden && !zh.unfiltered)) return;
  const p = partner(), id = p.bookIdOf(book);
  /* next：同一章下一页链接的正则（第一组是地址），阅读页一页一页取时用 */
  list.push({ zh: id, chapter: zh.id, url: zh.url, viaProxy: zh.route === 'proxy', next: p.nextPage?.(id, zh.id) || '' });
}

/* 隐藏 WebView 取回的各页 HTML：用配对来源自己的解析器解析，整章存进缓存 */
function savePages(root, request) {
  const p = partner();
  const book = p?.bookIdOf(request.zh);
  const cid = String(request.chapter || '');
  const pages = Array.isArray(request.pages) ? request.pages.slice(0, 12).map(String) : [];
  if (!book || !/^\d{1,9}$/.test(cid) || !pages.length || pages.some(html => html.length > 2e6)) throw Error('WEBNOVEL_BAD_ID');
  let parsed;
  try { parsed = pages.map(html => p.parsePage(html, book, cid)); } catch { throw Error('WEBNOVEL_RESPONSE'); }
  /* 桌面端交来的必须是筛过的页面：只留显示出来的段落（desktop/src/source_verify.rs 的 READ_PAGE 打上记号） */
  if (!parsed.every(page => page.shown)) throw Error('WEBNOVEL_RESPONSE');
  const blocks = parsed.flatMap(page => page.blocks);
  if (!blocks.length) throw Error('WEBNOVEL_RESPONSE');
  const complete = parsed.every(page => !page.truncated);
  writeJson(browserFile(root, p.id, book, cid), { v: SHOWN, at: Date.now(), title: parsed[0].title, blocks, complete });
  return { saved: true, complete, paragraphs: blocks.filter(block => block.t === 'p').length, images: blocks.filter(block => block.t === 'img').length };
}

/* 本卷彩页可从任一话的插图页签查看，只有卷首第一话也在正文开头排入彩页 */
async function volumePlates(root, src, book, chapterId, browser, index) {
  const pictures = new Set();
  let opening = false;
  try {
    const { chapters } = await src.partner.toc(book);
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

/* 插图图片：只取原文来源、配对来源和它们的图床，带上来源页面作 Referer；落盘缓存（抓取层的缓存，90 天），同一张图不重复下载 */
const IMAGE_HOSTS = /^https:\/\/(?:[a-z0-9-]+\.)*(?:mitemin\.net|syosetu\.com)\//i;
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
  if (!IMAGE_HOSTS.test(url)) {
    const u=URL.canParse(url) && new URL(url), p=partner(), h=p?.imageHost;
    if (!u || !p?.origin || u.username || u.password || u.protocol!=='https:' || u.port ||
        !(u.origin===p.origin || (h && (u.hostname===h || u.hostname.endsWith('.'+h))))) throw Error('URL_NOT_ALLOWED');
  }
  const { fetcher } = sources(root, options);
  const referer = /(?:^|\.)(?:mitemin\.net|syosetu\.com)$/i.test(new URL(url).hostname) ? 'https://ncode.syosetu.com/' : partner().origin + '/';
  try {
    const { body, cached } = await fetcher.get(url, {
      site: IMAGE_SITE, ttl: IMAGE_TTL, encoding: 'base64', headers: { Referer: referer, Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
      /* 不是图片（错误页、验证页）就不算成功，也不进缓存 */
      parse: data => { if (!imageMime(Buffer.from(data, 'base64'))) throw Error('WEBNOVEL_RESPONSE'); return data; },
    });
    return { mime: imageMime(Buffer.from(body, 'base64')), data: body, cached };
  } catch (error) { return failure(error); }
}

/* 少年ジャンプ＋ 免费期内的一话：jump-plus.cjs 定下只给原站阅读链接、不解析它的阅读器，所以这一处仍在无地址栏的
   MeguLit 窗口里打开（services/novel/pages.cjs open），不是系统浏览器。其他网页都在书架里读（novel_page_read） */
function open(request, root) {
  const url = String(request.url || '');
  if (!require('../source/jump-plus.cjs').episode.test(url)) throw Error('URL_NOT_ALLOWED');
  return require('../pages.cjs').open(root, url, request.locale);
}

/* 桌面端验证码后备窗口和整章读取（desktop/src/source_verify.rs）要的规则：配对来源的根地址、profile 名和页面选择器。
   桌面端不写任何来源的信息，每次都来这里要；没有配对来源时回 WEBNOVEL_SOURCE_DISABLED */
function verifyRules() {
  const p = partner();
  if (!p?.origin || !p.verify) return { error: 'WEBNOVEL_SOURCE_DISABLED' };
  return { origin: p.origin + '/', profile: p.verify.profile, title: p.verify.title, captcha: p.verify.captcha, page: p.verify.page };
}

async function test(root, request, options) {
  const src = sources(root, options);
  const id = builtin().includes(request.source) ? request.source : 'syosetu';
  try { return { source: id, ...(await (id === 'syosetu' ? src.syosetu : src.partner).test()) }; }
  catch (error) { return { source: id, ok: false, ...failure(error) }; }
}

async function search(root, request, options) {
  const p = partner();
  const source = p && request.source === p.id ? p.id : 'syosetu';
  if (!readSettings(root).enabled[source]) return { error: 'WEBNOVEL_SOURCE_DISABLED', items: [] };
  const src = sources(root, options);
  if (source !== 'syosetu') {
    const keyword = String(request.keyword || '').trim();
    if (!keyword) return { items: [] };
    const searchUrl = src.partner.searchUrl(keyword);
    /* native:true：书架自己列结果（配对面板里在配对来源搜）；要验证码时回 WEBNOVEL_CHALLENGE，书架弹验证码小窗后重搜 */
    if (!request.native) return { items: [], searchUrl };
    try { return { items: (await src.partner.search(keyword)).slice(0, 30), searchUrl }; }
    catch (error) { return { items: [], searchUrl, ...failure(error) }; }
  }
  try {
    const items = await src.syosetu.search(request.keyword, request);
    return request.page ? { items: items.slice(0, 20), more: items.length >= 20 && request.page < 100 } : { items };
  }
  catch (error) { return { items: [], ...failure(error) }; }
}

/* 加入书架要存的一份：目录取来源的作品页，简介取搜索接口（作品页上没有） */
async function shelfEntry(root, request, options) {
  const src = sources(root, options);
  const toc = await src.syosetu.toc(request.id);
  if (!toc.title || !toc.chapters.length) throw Error('WEBNOVEL_RESPONSE');
  const listed = await src.syosetu.search(toc.id).catch(() => []);
  return { source: 'syosetu', language: 'ja', id: toc.id, title: toc.title, author: toc.author, url: toc.url,
    intro: listed.find(item => item.id === toc.id)?.intro || '', chapters: toc.chapters };
}

module.exports = { verifyRules, excerpt, shelfEntry, config, work, pair, chapter, cancel, image, savePages, importTranslation, removeTranslation, check, test, search, open, readSettings, sources, IMAGE_HOSTS };

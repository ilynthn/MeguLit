// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 哔哩轻小说：中文汉化，多为书籍版（文库本）的译文。
   2026-11 实测（PR 正文有记录）：
     - 书页 /novel/{id}.html 的 og:novel:* meta 给书名、作者、目录地址；目录 /novel/{id}/catalog 按卷列章，
       个别章节链接是 javascript:cid(0)，要从上一章末页的「下一页」反推；
     - 正文 /novel/{id}/{cid}.html，长章分 {cid}_2.html …；对非浏览器请求每页只给前面几段，
       末尾是「……（內容加載失敗！請刷新或更換瀏覽器）」占位。我们不绕过这个限制：去掉占位、把该页标成不完整，
       对照阅读里缺的段落标「汉化缺失」，可以用 MeguLit 翻译补；
     - 站内搜索（POST /S6/）要图片验证码，不自动搜索；匹配走作者作品页 /authorarticle/{作者}.html（不需要验证），
       找不到时让用户粘贴书页链接；
     - robots.txt 不禁止 /novel/ 与 /authorarticle/。同站串行、每次请求间隔 3 秒，结果落盘缓存。
   2026-12-08 实测（無職転生 /novel/2013/72050.html，在浏览器里看）：浏览器里铺满的正文，每一页的 <p> 之间混着 20 段不显示的
   重复段落（同一页里别的段落的副本，位置随机；每个 <p> 都带一个随机的 data-k… 属性，其中 20 个被脚本插进样式表的规则
   position:absolute; transform:scale(0) 藏起来）。读者在网页上看不到它们；从 HTML 上分不出来，只能在浏览器里看哪些段落真的显示了。
   所以由隐藏 WebView（desktop/src/linovelib_verify.rs 的 READ_PAGE）只交回显示出来的段落，并给页面打上 data-shown 记号。
   选择器与 ZWolken/Light-Novel-Yuedu-Source（MIT）的「哔哩轻小说」阅读书源核对过（#TextContent、li.col-4、下一页）。 */
const { attr, text, inner, meta } = require('./html.cjs');

const configured = require('../../source-config.cjs').current.books.find(s=>s.id==='linovelib');
const ORIGIN = configured ? new URL(configured.api).origin : '';
const SITE = { id: 'linovelib', routes: ['direct', 'proxy'], gap: 3000 };
const TTL = { book: 6 * 60 * 60e3, toc: 60 * 60e3, chapter: 30 * 24 * 60 * 60e3, author: 6 * 60 * 60e3 };
const TRUNCATED = /(?:……)?\s*（內容加載失敗！請刷新或更換瀏覽器）\s*$/;
const MAX_PAGES = 12;
/* 2026-12-06 实测（無職転生 /novel/2013/72034.html）：请求头 Accept-Language 里带 zh-CN（抓取层默认的
   「ja,zh-CN;q=0.8,en;q=0.5」也算）时，一部分作品的正文页只回「沒有可閱讀的章節 / 內容可能審核未通過」；
   不带 zh-CN（zh-TW、ja、en 或不带这个头）时正常给正文。哔哩轻小说的请求一律用下面这个，不带 zh-CN。 */
const LANGUAGE = 'zh-TW,zh;q=0.9,ja;q=0.8,en;q=0.5';

const bookIdOf = value => {
  const input = String(value || '').trim();
  const found = (ORIGIN && input.startsWith(ORIGIN + '/') && /^\/novel\/(\d{1,7})(?:[/.]|$)/i.exec(input.slice(ORIGIN.length))) || /^(\d{1,7})$/.exec(input);
  return found ? found[1] : '';
};

function parseBook(body, id) {
  const title = meta(body, 'og:novel:book_name') || meta(body, 'og:title');
  if (!title) throw Error('WEBNOVEL_RESPONSE');
  return {
    source: 'linovelib', id, title, author: meta(body, 'og:novel:author'), intro: meta(body, 'og:description').slice(0, 400),
    category: meta(body, 'og:novel:category'), status: meta(body, 'og:novel:status'), url: `${ORIGIN}/novel/${id}.html`,
  };
}

function parseCatalog(body, id) {
  const chapters = [];
  const volumes = String(body).split(/<div\b[^>]*class="volume(?:\s[^"]*)?"[^>]*>/i).slice(1);
  for (const part of volumes) {
    const volume = text((/<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(part) || [])[1]);
    for (const item of part.matchAll(/<li\b[^>]*class="[^"]*col-4[^"]*"[^>]*>\s*(<a\b[^>]*>)([\s\S]*?)<\/a>/gi)) {
      const href = attr(item[1], 'href');
      const cid = (new RegExp(`^/novel/${id}/(\\d+)\\.html$`).exec(href) || [])[1] || '';
      const title = text(item[2]);
      /* 插图页只有图，没有可对照的正文 */
      chapters.push({ id: cid, title, volume, extra: /^(?:插[图圖画畫]|彩[页頁])$/.test(title) });
    }
  }
  return chapters;
}

/* 一页正文：{ title, blocks, next, truncated } */
function parsePage(body, id, cid) {
  const title = text((/<div id="mlfy_main_text">\s*<h1>([\s\S]*?)<\/h1>/i.exec(body) || /<h1>([\s\S]*?)<\/h1>/i.exec(body) || [])[1])
    .replace(/（\d+\/\d+）$/, '');
  const holder = /<div\b[^>]*id="TextContent"[^>]*>([\s\S]*?)<\/div>/i.exec(body);
  if (!holder) throw Error('WEBNOVEL_RESPONSE');
  const note = /<center\b[^>]*class="center-note"[^>]*>([\s\S]*?)<\/center>/i.exec(holder[1]);
  if (note && /沒有可閱讀的章節|没有可阅读的章节/.test(text(note[1]))) throw Error('WEBNOVEL_CHAPTER_UNAVAILABLE');
  let truncated = false;
  const blocks = [];
  /* 插图不一定包在 <p> 里（正文里的插画、「插图」页的彩页常是一串裸 <img>，也可能套在里层 div 里）：
     正文取到页码栏为止，每张图先换成单独的一段，再和文字一起按原顺序切开。「点击查看完整插图」按钮不是正文 */
  const start = body.search(/<div\b[^>]*id="TextContent"/i);
  const end = body.indexOf('<div class="mlfy_page"', start);
  const content = body.slice(start, end > start ? end : undefined)
    .replace(/<center\b[^>]*id="show-more-images"[^>]*>[\s\S]*?<\/center>/gi, '')
    .replace(/<img\b[^>]*>/gi, tag => {
      const src = imageSource(tag);
      /* 图前后各断一段：同一个 <p> 里图后面的字成为下一段，不会被丢掉 */
      return src ? `</p><p>${IMAGE_MARK}${src}</p><p>` : '';
    });
  /* 最后一段常常没有 </p>，按 <p> 切开 */
  for (const piece of content.split(/<p\b[^>]*>/i).slice(1)) {
    const html = piece.replace(/<\/p>[\s\S]*$/i, '');
    if (html.startsWith(IMAGE_MARK)) { blocks.push({ t: 'img', src: html.slice(IMAGE_MARK.length) }); continue; }
    let plain = text(html);
    if (TRUNCATED.test(plain)) { truncated = true; plain = plain.replace(TRUNCATED, '').trim(); }
    if (plain) blocks.push({ t: 'p', text: plain });
  }
  /* 「点击查看完整插图」按钮在、插图块却没给：非浏览器请求拿不到这一页的插图 */
  const imagesHidden = /id="show-more-images"/i.test(body) && !/id="hidden-images"/i.test(body);
  /* 隐藏 WebView 交来的页面带这个记号：正文里只剩页面上实际显示的段落（站点混进去的、不显示的重复段落已经去掉） */
  const shown = /<div id="mlfy_main_text" data-shown="1">/.test(body);
  /* 站点给完整正文时每段都带一个随机名字的属性（data-k123…），里面混着不显示的重复段落，藏哪几段是页面脚本现算的，
     从 HTML 分不出来。这样的页面没经隐藏 WebView 筛过（没有上面的记号）就是「没筛过」：要交给隐藏 WebView 重取，
     这一次的对齐不拿来判定这本汉化能不能用（重复段落会把配上的比例拉低） */
  const unfiltered = !shown && /<p\b[^>]*\sdata-k\d+/i.test(content);
  return { title, blocks, truncated, imagesHidden, shown, unfiltered, ...parseNavigation(body, id, cid) };
}

/* 正文里图片换成的占位段落的开头（不会出现在真正的正文里） */
const IMAGE_MARK = '\u0001img:';
/* 懒加载的图把真地址放在 data-src / data-original，src 是占位图；协议相对和站内相对地址补全 */
function imageSource(tag) {
  for (const name of ['data-src', 'data-original', 'src']) {
    let src = attr(tag, name).trim();
    if (!src) continue;
    if (src.startsWith('//')) src = 'https:' + src;
    else if (src.startsWith('/')) src = ORIGIN + src;
    if (/^https:\/\/[^/]+\/\S+\.(?:jpe?g|png|webp|gif)(?:[?#]\S*)?$/i.test(src) && !/\/images\/[^/]*(?:no|loading|blank)[^/]*$/i.test(src)) return src;
  }
  return '';
}

function parseNavigation(body, id, cid) {
  const pager = /<div class="mlfy_page">([\s\S]*?)<\/div>/i.exec(body)?.[1] || '';
  const nextHref = [...pager.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>\s*下一[页章]\s*<\/a>/g)].map(found => found[1])[0] || '';
  const samePage = new RegExp(`^/novel/${id}/${cid}_(\\d+)\\.html$`).exec(nextHref);
  const nextChapter = new RegExp(`^/novel/${id}/(\\d+)\\.html$`).exec(nextHref);
  return { nextPage: samePage ? Number(samePage[1]) : 0, nextChapter: nextChapter ? nextChapter[1] : '' };
}

function requiredNextLink(body, id, cid) {
  const nav = parseNavigation(body, id, cid);
  if (!nav.nextPage && !nav.nextChapter) throw Error('WEBNOVEL_BAD_ID');
  return nav;
}

function parseAuthor(body) {
  const out = [];
  for (const cell of String(body).split(/<div class="list-cell\b/).slice(1)) {
    const link = /<p class="tit"><a href="\/novel\/(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/i.exec(cell);
    if (!link) continue;
    out.push({ source: 'linovelib', id: link[1], title: text(link[2]),
      intro: text((/<p class="ac">([\s\S]*?)<\/p>/i.exec(cell) || [])[1]).slice(0, 200), url: `${ORIGIN}/novel/${link[1]}.html` });
  }
  return out;
}

/* 站内搜索的结果页：和作者页同一种列表（list-cell）；没有列表时按书页链接认；只有一本时站点直接跳到那本书的书页 */
function parseSearch(body) {
  const listed = parseAuthor(body);
  if (listed.length) return listed;
  const out = [];
  for (const [, id, title] of String(body).matchAll(/<a\b[^>]*href="(?:https:\/\/[\w.-]+)?\/novel\/(\d{1,9})\.html"[^>]*>([\s\S]{1,300}?)<\/a>/gi)) {
    const name = text(title);
    if (name && !/^\d+$/.test(name) && !out.some(item => item.id === id)) out.push({ source: 'linovelib', id, title: name, intro: '', url: `${ORIGIN}/novel/${id}.html` });
  }
  if (out.length) return out;
  const single = /property="og:url"\s+content="https:\/\/[\w.-]+\/novel\/(\d{1,9})\.html"/i.exec(body)?.[1];
  if (single && meta(body, 'og:novel:book_name')) return [parseBook(body, single)];
  return [];
}

/* cookie：用户在验证码小窗里通过后，桌面端交回的这个站点的会话（index.cjs 存在 cache/novel-web-session.json） */
function create(fetcher, { cookie = () => '' } = {}) {
  const headers = referer => {
    const session = cookie();
    return { Referer: referer, 'Accept-Language': LANGUAGE, ...(session ? { Cookie: session } : {}) };
  };
  /* 书页、目录、作者页变得慢：过期了先用缓存，后台换新（同站 3 秒一次，等它们会让配对和读一话多等十几秒） */
  const get = (url, ttl, referer) => {
    if (!ORIGIN || !url.startsWith(ORIGIN+'/')) throw Error('WEBNOVEL_BAD_ID');
    return fetcher.get(url, { site: SITE, ttl, stale: ttl > 0, headers: headers(referer || ORIGIN + '/') });
  };
  const readPage = (id, cid, page, parse = parsePage) => !ORIGIN ? Promise.reject(Error('WEBNOVEL_BAD_ID')) : fetcher.get(`${ORIGIN}/novel/${id}/${cid}${page > 1 ? '_' + page : ''}.html`, {
    site: SITE, ttl: TTL.chapter, headers: headers(`${ORIGIN}/novel/${id}/catalog`),
    parse: body => parse(body, id, cid),
  });
  const api = {
    id: 'linovelib', lang: 'zh', origin: ORIGIN && ORIGIN + '/',
    bookIdOf,
    async test() {
      const started = Date.now();
      const { route } = await get(`${ORIGIN}/novel/73.html`, 0);
      return { ok: true, route, ms: Date.now() - started };
    },
    async book(value) {
      const id = bookIdOf(value);
      if (!id) throw Error('WEBNOVEL_BAD_ID');
      return parseBook((await get(`${ORIGIN}/novel/${id}.html`, TTL.book)).body, id);
    },
    async byAuthor(name) {
      const author = String(name || '').normalize('NFC').replace(/\s+/g, '').slice(0, 40);
      if (!author || /[/\\?#%]/.test(author)) return [];
      try {
        return parseAuthor((await get(`${ORIGIN}/authorarticle/${encodeURIComponent(author)}.html`, TTL.author)).body);
      } catch (error) {
        if (error.message === 'WEBNOVEL_NOT_FOUND') return [];
        throw error;
      }
    },
    /* 站内搜索：要验证码时抛 WEBNOVEL_CHALLENGE（fetch.cjs 认出「搜索验证」页），书架弹验证码小窗（web/novel-captcha.js），
       用户填完后带着站点会话再搜；结果在书架里列出来配对，不开网页 */
    async search(keyword) {
      const term = String(keyword || '').trim().slice(0, 80);
      if (!term) return [];
      return parseSearch((await get(api.searchUrl(term), 0)).body);
    },
    searchUrl: keyword => `${ORIGIN}/S6/?${new URLSearchParams({ searchkey: String(keyword || '').trim().slice(0, 80) })}`,
    async toc(value) {
      const book = await api.book(value);
      const chapters = parseCatalog((await get(`${ORIGIN}/novel/${book.id}/catalog`, TTL.toc, book.url)).body, book.id);
      return { ...book, chapters };
    },
    /* 目录里的坏链接（没有 id）传 chapters + index，用前一章反推 */
    async chapter(value, chapterId, { chapters = [], index = -1 } = {}) {
      const id = bookIdOf(value);
      let cid = String(chapterId || '');
      if (!cid) cid = await api.resolve(id, chapters, index);
      if (!id || !/^\d{1,9}$/.test(cid)) throw Error('WEBNOVEL_BAD_ID');
      const blocks = [];
      let title = '';
      let truncated = false;
      let imagesHidden = false;
      let unfiltered = false;
      let page = 1;
      let route = '';
      for (; page <= MAX_PAGES; page++) {
        let fetched;
        try { fetched = await readPage(id, cid, page); }
        catch (error) {
          if (error.message !== 'WEBNOVEL_CHAPTER_UNAVAILABLE' || !blocks.length) throw error;
          truncated = true;
          blocks.push({ t: 'gap' });
          break;
        }
        route = fetched.route;
        const parsed = fetched.body;
        title ||= parsed.title;
        truncated ||= parsed.truncated;
        imagesHidden ||= parsed.imagesHidden;
        unfiltered ||= parsed.unfiltered;
        /* 页尾被截断时补一个占位，对齐时知道这里缺了内容 */
        blocks.push(...parsed.blocks);
        if (parsed.truncated) blocks.push({ t: 'gap' });
        if (!parsed.nextPage) break;
      }
      return { title, blocks, url: `${ORIGIN}/novel/${id}/${cid}.html`, route, complete: !truncated, imagesHidden, unfiltered, id: cid };
    },
    /* 目录里 javascript:cid(0) 的章：读前一章最后一页的「下一页」 */
    async resolve(id, chapters, index) {
      const previous = index > 0 ? chapters[index - 1] : null;
      if (!previous?.id) throw Error('WEBNOVEL_BAD_ID');
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { body: parsed } = await readPage(id, previous.id, page, requiredNextLink);
        if (!parsed.nextPage) return parsed.nextChapter;
      }
      throw Error('WEBNOVEL_BAD_ID');
    },
  };
  return api;
}

module.exports = { origin:ORIGIN, imageHost:configured?.images, create, parseBook, parseCatalog, parsePage, parseAuthor, parseSearch, bookIdOf, imageSource, SITE, LANGUAGE };

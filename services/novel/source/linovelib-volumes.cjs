// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const { setTimeout: pause } = require('node:timers/promises');
const { zip } = require('../../diagnostics.cjs');
const { sources, readSettings } = require('../webnovel/index.cjs');
const linovelib = require('../webnovel/linovelib.cjs');
const { coreTitle, rankWorks } = require('../webnovel/match.cjs');
const { simplify } = require('../forms.cjs');
const { text } = require('../webnovel/html.cjs');
const { filter } = require('./book-archives.cjs');
const { withPages } = require('./preset-pages.cjs');

async function browse(site, ctx, query, page, anchor) {
  if (!readSettings(ctx.root).enabled.linovelib) return { items: [] };
  const { fetcher } = sources(ctx.root, ctx.web);
  const api = linovelib.create(fetcher);
  let series = anchor?.series || linovelib.bookIdOf(query);
  if (!series) {
    // 首页和作者的公开作品列表。站内关键词搜索需要图片验证码，不提交搜索表单。
    const { body } = await fetcher.get(site.api, { site: linovelib.SITE, ttl: 3600000 });
    const works = new Map();
    for (const match of body.matchAll(/<a\b[^>]*href="\/novel\/(\d{1,7})\.html"[^>]*>([^<]+)<\/a>/gi)) {
      const title = text(match[2]);
      if (title) works.set(match[1], { title, series: match[1] });
    }
    if (!anchor) return filter([...works.values()], query, page);
    const hits = filter([...works.values()], coreTitle(query), 0, anchor).items;
    series = hits.find(w => simplify(coreTitle(w.title)) === simplify(coreTitle(query)))?.series;
    if (!series && anchor.author && !/^[\p{Script=Latin}\s.,-]+$/u.test(anchor.author)) {
      const entries = await api.byAuthor(simplify(anchor.author));
      const ranked = rankWorks({ title: query, author: anchor.author }, entries.map(b => ({ ...b, author: anchor.author })));
      if (ranked[0]?.match.sure) series = ranked[0].id;
    }
  }
  if (!/^\d{1,7}$/.test(series)) return { items: [] };
  const book = await api.toc(series);
  const volumes = new Map();
  for (const chapter of book.chapters) {
    if (!chapter.volume || chapter.extra) continue;
    if (!volumes.has(chapter.volume)) volumes.set(chapter.volume, []);
    volumes.get(chapter.volume).push(chapter);
  }
  const items = [];
  for (const [detail, chapters] of volumes) {
    if (chapters.some(chapter => !chapter.id)) continue;
    const suffix = detail.startsWith(book.title) ? detail.slice(book.title.length).trim() : detail;
    const number = /^(?:第\s*)?([一二两三四五六七八九十百零〇\d]+)(?:卷|巻|\s|$)/u.exec(suffix.normalize('NFKC'));
    const title = book.title + ' ' + (number ? '第' + number[1] + '卷' : suffix);
    items.push({ id: chapters[0].id, series, title, author: book.author, detail: suffix, episodes: chapters.length, chapters });
  }
  return filter(items, '', page, anchor?.series ? null : anchor);
}

// 只取排版后读者能看到的文字。站点给出的加载失败占位不能当正文。
async function renderedText() {
  for (let i = 0; i < 25; i++) {
    const box = document.getElementById('TextContent');
    const pager = document.querySelector('.mlfy_page');
    if (document.readyState === 'complete' && box && pager && !/內容加載失敗|内容加载失败/.test(box.innerText)) {
      const paragraphs = [...box.querySelectorAll('p')].filter(p => {
        const rect = p.getBoundingClientRect();
        return rect.width && rect.height && p.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      });
      const lines = paragraphs.map(p => p.innerText.trim()).filter(Boolean);
      const plates = !box.innerText.trim() && box.querySelector('img');
      if (lines.length || plates) {
        const visible = document.createElement('div');
        visible.id = 'TextContent';
        for (const line of lines) visible.appendChild(document.createElement('p')).textContent = line;
        const next = [...pager.querySelectorAll('a[href]')].find(a => /下[一個个]?[页頁章]/.test(a.innerText));
        const link = document.createElement('a');
        if (next && next.origin === location.origin && !next.search && !next.hash) {
          link.setAttribute('href', next.pathname);
          link.textContent = '下一页';
        }
        return { html: visible.outerHTML + '<div class="mlfy_page">' + link.outerHTML + '</div>', plates: !!plates };
      }
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return null;
}

const xml = s => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function epub(item, parts) {
  const html = (title, body) => '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>' +
    xml(title) + '</title></head><body>' + body + '</body></html>';
  const files = parts.map(({ title, lines }, i) => ({ name: i + '.xhtml',
    data: html(title, '<h1>' + xml(title) + '</h1>' + lines.map(line => '<p>' + xml(line) + '</p>').join('')) }));
  const nav = parts.map(({ title }, i) => '<li><a href="' + i + '.xhtml">' + xml(title) + '</a></li>').join('');
  const opf = '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    '<dc:identifier id="id">urn:linovelib:' + item.series + ':' + item.id + '</dc:identifier><dc:title>' + xml(item.title) +
    '</dc:title><dc:creator>' + xml(item.author) + '</dc:creator><dc:language>zh</dc:language></metadata><manifest>' +
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' +
    files.map((f, i) => '<item id="c' + i + '" href="' + f.name + '" media-type="application/xhtml+xml"/>').join('') +
    '</manifest><spine>' + files.map((_, i) => '<itemref idref="c' + i + '"/>').join('') + '</spine></package>';
  return zip([{ name: 'mimetype', data: 'application/epub+zip' },
    { name: 'META-INF/container.xml', data: '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>' },
    { name: 'book.opf', data: opf }, { name: 'nav.xhtml', data: html(item.title, '<nav epub:type="toc"><ol>' + nav + '</ol></nav>') },
    ...files], new Date(2000, 0, 1));
}

async function download(site, item, ctx, report) {
  if (!readSettings(ctx.root).enabled.linovelib) throw Error('WEBNOVEL_SOURCE_DISABLED');
  return withPages(site, ctx, async read => {
    const parts = [];
    let received = 0, last = 0;
    for (const [index, chapter] of item.chapters.entries()) {
      const lines = [];
      let page = 1;
      do {
        if (page > 12) throw Error('NOVEL_EMPTY');
        await pause(Math.max(0, last + linovelib.SITE.gap - Date.now()), undefined, { signal: ctx.signal });
        last = Date.now();
        const route = '/novel/' + item.series + '/' + chapter.id + (page > 1 ? '_' + page : '') + '.html';
        const rendered = await read(route, renderedText);
        const data = linovelib.parsePage(rendered.html, item.series, chapter.id);
        if (data.truncated || (!data.blocks.length && !rendered.plates)) throw Error('NOVEL_EMPTY');
        for (const { text: line } of data.blocks) {
          received += Buffer.byteLength(line);
          if (received > 24 * 1024 ** 2) throw Error('NOVEL_FILE_TOO_LARGE');
          lines.push(line);
        }
        if (data.nextPage ? data.nextPage !== page + 1 : !data.nextChapter && index + 1 < item.chapters.length) throw Error('NOVEL_EMPTY');
        page = data.nextPage;
        report({ phase: 'downloading', received, step: (index + 1) + '/' + item.chapters.length });
      } while (page);
      if (lines.length) parts.push({ title: chapter.title, lines });
    }
    if (!parts.length) throw Error('NOVEL_EMPTY');
    return epub(item, parts);
  });
}

module.exports = { browse, download };

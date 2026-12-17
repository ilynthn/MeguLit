// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const { gunzip } = require('node:zlib');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const fast = require('../../../core/fast-download.cjs');
const { promisify } = require('node:util');
const { inner, text } = require('../webnovel/html.cjs');
const { simplify } = require('../forms.cjs');
const { searchKey } = require('../search-titles.cjs');
const { fields } = require('./aozora.cjs');
const { isbnOf } = require('../identity.cjs');
const { requestStream } = require('./book-site.cjs');
const { sources } = require('../webnovel/index.cjs');
const key = value => searchKey(simplify(value));
const PAGE = 20;

function filter(rows, query, page, anchor) {
  const terms = query.split(/\s+/).map(key).filter(Boolean);
  const matches = rows.filter(row => {
    if (anchor?.workId) return row.id === anchor.workId;
    if (!terms.length) return true;
    const label = key([row.title, row.author, ...(row.aliases || [])].join(' '));
    return terms.every(term => label.includes(term));
  });
  if (anchor) return { items: matches };
  return { items: matches.slice(page * PAGE, (page + 1) * PAGE), more: matches.length > (page + 1) * PAGE };
}

function state(html) {
  const json = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  return JSON.parse(json).props.pageProps.__APOLLO_STATE__;
}

async function kakuyomu(site, get, query, page) {
  const records = state(await get(site.api + '/search?' + new URLSearchParams({ q: query, page: page + 1 }), 'text'));
  const works = Object.values(records).filter(row => row?.__typename === 'Work');
  const items = works.filter(row => /^\d+$/.test(row.id) && row.publicEpisodeCount > 0 && !row.kakuyomuNextWork)
    .map(row => ({ id: row.id, title: row.title, author: row.alternateAuthorName || records[row.author?.__ref]?.activityName,
      episodes: row.publicEpisodeCount }));
  return { items, more: works.length >= PAGE };
}

async function kakuyomuText(site, item, get, report) {
  const base = site.api + '/works/' + item.id;
  const records = state(await get(base, 'text'));
  const work = records['Work:' + item.id];
  const chapters = work.tableOfContentsV2.flatMap(ref => records[ref.__ref].episodeUnions.map(row => records[row.__ref]));
  if (work.kakuyomuNextWork || !chapters.length || chapters.length !== work.publicEpisodeCount ||
      chapters.some(c => c?.__typename !== 'Episode' || !/^\d+$/.test(c.id))) throw Error('NOVEL_EMPTY');
  const parts = [];
  let received = 0;
  for (const c of chapters) {
    const html = await get(base + '/episodes/' + c.id, 'text');
    const body = inner(html, 'widget-episodeBody');
    const lines = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m => text(m[1]));
    if (!lines.join('').trim()) throw Error('NOVEL_EMPTY');
    const title = '第' + (parts.length + 1) + '章 ' + c.title;
    const bodyText = lines.join('\n');
    received += Buffer.byteLength(title) + Buffer.byteLength(bodyText) + 3;
    if (received > 24 * 1024 ** 2) throw Error('NOVEL_FILE_TOO_LARGE');
    parts.push({ title, text: bodyText });
    report({ phase: 'downloading', received, step: parts.length + '/' + chapters.length });
  }
  return parts;
}

// 只读公开清单内有分卷文件的数据。下载地址用固定发布仓库、书号和卷号组成，不执行网页脚本。
async function mojimoon(site, get, query, page, anchor) {
  const html = await get(site.api, 'text');
  const data = JSON.parse(/<script type="application\/json" id="data">([\s\S]+?)<\/script>/.exec(html)?.[1]);
  const rows = [];
  for (const book of data.items) {
    if (book.k || !/^\d+$/.test(book.n) || !book.t || !Array.isArray(book.B)) continue;
    const edition = book.B.find(b => !b.d) || book.B[0];
    if (!edition || (edition.d && !/^[\w-]+$/.test(edition.d))) continue;
    edition.v.forEach(([volume], index) => {
      const id = book.n + '-' + (edition.d ? edition.d + '-' : '') + 'v' + String(index + 1).padStart(2, '0');
      const label = /^第[一二三四五六七八九十百〇零\d]+卷/u.exec(volume)?.[0];
      rows.push({ id, title: book.t + ' ' + (label || volume), detail: volume, author: book.au, aliases: book.a ? [book.a] : [],
        file: site.files + 'book-' + book.n + '/' + id + '.epub' });
    });
  }
  return filter(rows, query, page, anchor);
}

async function haodoo(site, get, query, page, anchor) {
  const rows = new Map();
  for (const section of site.sections) {
    const html = await get(site.api + '?M=hd&P=' + section, 'text');
    let author = '';
    for (const m of html.matchAll(/<font color="CC0000">([^<]+)<\/font>|<a\b[^>]*href="\?M=(book|Share)&P=([a-z\d]+)"[^>]*>([^<]+)<\/a>/gi)) {
      if (m[1]) { author = text(m[1]); continue; }
      const title = text(m[4]).replace(/^[【《]|[】》]$/gu, '');
      if (title) rows.set(m[3], { id: m[3], title, author, section: m[2] });
    }
    if (!query && rows.size > (page + 1) * PAGE) break;
  }
  return filter([...rows.values()], query, page, anchor);
}

// 只用 Project Gutenberg 供机器读取的目录，不抓取网页搜索结果
const indexes = new WeakMap();
async function gutenberg(site, get, ctx, query, page, anchor) {
  const { fetcher } = sources(ctx.root, ctx.web);
  const url = site.api + 'feeds/pg_catalog.csv.gz';
  const cached = indexes.get(fetcher);
  if (!cached || cached.url !== url || cached.until < Date.now()) {
    const rows = (async () => {
      const data = await get(url, 'gzip');
      const csv = await promisify(gunzip)(data, { maxOutputLength: 48 * 1024 ** 2 });
      const all = [];
      for (const line of csv.toString().split(/\r?\n/)) {
        if (!/^\d+,Text,/.test(line) || !/,(ja|zh|en|ko),/.test(line)) continue;
        const [id, , , title, language, author] = fields(line);
        if (title && ['ja', 'zh', 'en', 'ko'].includes(language)) all.push({ id, title, author, language,
          file: site.api + id + '/pg' + id + '.epub' });
      }
      return all;
    })().catch(e => { indexes.delete(fetcher); throw e; });
    indexes.set(fetcher, { url, rows, until: Date.now() + 86400000 });
  }
  const rows = await indexes.get(fetcher).rows;
  return filter(rows.filter(row => row.language === site.language), query, page, anchor);
}

// 完整 OPDS 目录只对赞助者开放，这里只读公开检索页。
async function standardebooks(site, get, query, page, anchor) {
  const html = await get(site.api + 'ebooks?' + new URLSearchParams({ query, page: page + 1, 'per-page': PAGE }), 'text');
  const items = [];
  for (const m of html.matchAll(/<li typeof="schema:Book" about="\/ebooks\/([a-z0-9-]+(?:\/[a-z0-9-]+)+)">([\s\S]*?)<\/li>/g)) {
    const [title, ...authors] = [...m[2].matchAll(/<span property="schema:name">([^<]+)<\/span>/g)].map(n => text(n[1]));
    if (title) items.push({ id: m[1], title, author: authors.join(', ') });
  }
  if (anchor) return { items };
  return { items, more: /<a\b[^>]*rel="next"/.test(html) };
}

async function archive(site, get, query, page) {
  const isbn = isbnOf(query);
  const term = query.replace(/["\\\x00-\x1f]/g, ' ').trim();
  const language = site.language === 'ja' ? 'jpn' : '(chi OR zho)';
  const field = isbn ? 'isbn:' + isbn : term ? 'title:"' + term + '"' : '';
  const q = ['mediatype:texts', 'format:EPUB', 'language:' + language, '-access-restricted-item:true', field].filter(Boolean).join(' AND ');
  const params = new URLSearchParams({ q, 'fl[]': 'identifier,title,creator,language', rows: PAGE, page: page + 1, output: 'json' });
  const { response } = await get(site.api + 'advancedsearch.php?' + params);
  const items = response.docs.filter(d => /^[a-zA-Z0-9_-][\w.-]{0,150}$/.test(d.identifier) && typeof d.title === 'string')
    .map(d => ({ id: d.identifier, title: d.title, author: typeof d.creator === 'string' ? d.creator : '' }));
  return { items, more: response.numFound > (page + 1) * PAGE };
}

async function archiveFile(site, item, get) {
  const { metadata, files } = await get(site.api + 'metadata/' + item.id);
  if (metadata.identifier !== item.id || metadata['access-restricted-item'] || metadata.title !== item.title) throw Error('NOVEL_EMPTY');
  const candidates = files.filter(f => !f.private && f.format === 'EPUB' &&
    /^[^/\\\x00-\x1f]+\.epub$/i.test(f.name) && !/_lcp\.epub$/i.test(f.name));
  // 合集和加密借阅文件不能顶替单卷。
  if (candidates.length !== 1) throw Error('NOVEL_EMPTY');
  const file = candidates[0];
  if (file.source === 'derivative' && (metadata.ocr || /_hocr\.html$|\.pdf$/i.test(file.original))) throw Error('NOVEL_TEXT_QUALITY');
  return site.api + 'download/' + item.id + '/' + encodeURIComponent(file.name);
}

async function epub(site, item, get, ctx, report) {
  let link = item.file;
  if (site.id === 'archive') link = await archiveFile(site, item, get);
  if (site.id === 'haodoo') {
    const detail = await get(site.api + '?M=' + item.section + '&P=' + item.id, 'text');
    const code = /DownloadEpub\('([A-Z][A-Za-z0-9]+)'\)/.exec(detail)?.[1];
    if (!code || code.slice(1) !== item.id) throw Error('NOVEL_EMPTY');
    link = site.api + 'PDB/' + code[0] + '/' + code.slice(1) + '.epub';
  }
  if (site.id === 'standardebooks') {
    // 下载页先给出带一次性令牌的跳转地址，令牌之外的路径必须和条目一致。
    const file = 'ebooks/' + item.id + '/downloads/' + item.id.replaceAll('/', '_') + '.epub';
    const page = await get(site.api + file, 'text');
    const next = /http-equiv="refresh" content="0; url=\/([^"?]+)\?download-token=([\w.]+)"/.exec(page);
    if (next?.[1] !== file) throw Error('NOVEL_EMPTY');
    link = site.api + file + '?download-token=' + next[2];
  }
  const { proxy } = sources(ctx.root, ctx.web);
  const stream = ctx.web?.requestStream || requestStream;
  const fetch = async (url, { headers, signal }) => {
    const options = { headers, signal, timeout: 90000, idle: 15000 };
    let response = await stream(new URL(url), proxy, options);
    for (let hop = 0; hop < 3 && (site.redirect || site.id === 'archive') && [301, 302, 303, 307, 308].includes(response.statusCode); hop++) {
      response.destroy();
      const next = new URL(response.headers.location, url);
      const allowed = site.id === 'archive' ? /^(?:[\w-]+\.)*archive\.org$/.test(next.hostname) : next.hostname === site.redirect;
      if (next.protocol !== 'https:' || !allowed || next.port || next.username || next.password) throw Error('BOOK_SITE_DOWNLOAD_LINK');
      response = await stream(next, proxy, options);
    }
    const status = response.statusCode;
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(response.headers['content-range']);
    const length = Number(response.headers['content-length']) || 0;
    const limit = 64 * 1024 ** 2;
    if (status === 206 && (!range || !headers.Range?.startsWith('bytes=' + range[1] + '-') || +range[2] >= +range[3])) {
      response.destroy();
      throw Error('NOVEL_DOWNLOAD_INTERRUPTED');
    }
    if (length > limit || Number(range?.[3]) > limit) {
      response.destroy();
      throw Error('NOVEL_FILE_TOO_LARGE');
    }
    async function* chunks() {
      let received = 0;
      for await (const chunk of response) {
        received += chunk.length;
        if (received > limit) throw Object.assign(Error('NOVEL_FILE_TOO_LARGE'), { fatal: true });
        yield chunk;
      }
    }
    const ok = status === 200 || status === 206;
    if (!ok || /^text\/html/i.test(response.headers['content-type'])) response.destroy();
    return { status, ok, headers: response.headers, body: chunks() };
  };
  const key = createHash('sha256').update(link).digest('hex');
  const dest = path.join(ctx.root, 'cache', 'novel-acquisitions', key + '.epub');
  // 相同下载只允许一个写入者，未完成的区间由 fast-download 持有，永远不交给书架。
  if (active.has(dest)) throw Error('NOVEL_DOWNLOAD_INTERRUPTED');
  active.add(dest);
  try {
    await fast.download({ urls: [link], dest, fetch, signal: ctx.signal, connections: 1, maxConnections: 1,
      maxStrikes: 1, endgame: false, probeCapMs: 15000,
      onProgress: ({ received, total }) => report({ phase: 'downloading', received, total }) }).catch(error => {
      ctx.signal.throwIfAborted();
      const cause = error.last || error;
      if (['NOVEL_FILE_TOO_LARGE', 'BOOK_SITE_DOWNLOAD_LINK'].includes(cause.message) || cause.code === 'ENOSPC') throw cause;
      if ([401, 403, 429].includes(cause.status) || cause.code === 'HTML') throw Error('BOOK_SITE_WEB_REQUIRED');
      throw Error('NOVEL_DOWNLOAD_INTERRUPTED');
    });
    const buffer = await fs.readFile(dest);
    if (buffer.toString('latin1', 0, 4) !== 'PK\x03\x04') throw Error('NOVEL_EPUB_DAMAGED');
    return buffer;
  } finally {
    try { await fs.rm(dest, { force: true }); }
    finally { active.delete(dest); }
  }
}

const active = new Set();
module.exports = { kakuyomu, kakuyomuText, mojimoon, haodoo, gutenberg, standardebooks, archive, archiveFile, epub, filter };

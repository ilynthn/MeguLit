// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const sax = require('../vendor/sax/sax.js');
const { error } = require('../remote-connections.cjs');
const { childLink, entry } = require('./paths.cjs');

/* pick：给了就由它决定留下什么（看视频那边不受存盘文件名的限制） */
function webdav(bytes, base, parent, pick) {
  const parser = sax.parser(true, { xmlns:true, strictEntities:true }), result = [], tags = [];
  let record, prop, text = '', collection = false;
  parser.ondoctype = () => { throw error('FORMAT'); };
  /* sax 出错后默认还会把剩下的字一个个报一遍：8 MB 的乱内容要占住线程几十秒 */
  parser.onerror = () => { throw error('FORMAT'); };
  parser.onopentag = node => {
    const tag = node.uri === 'DAV:' ? node.local : '';
    tags.push(tag); text = '';
    if (tags.length === 1 && tag !== 'multistatus') throw error('FORMAT');
    if (tag === 'response' && tags.length === 2) record = {};
    if (record && tag === 'propstat') prop = {};
    if (prop && tag === 'resourcetype') collection = false;
    if (prop && tag === 'collection' && tags.at(-2) === 'resourcetype') collection = true;
  };
  parser.ontext = parser.oncdata = value => { text += value; };
  parser.onclosetag = () => {
    const tag = tags.pop();
    if (!record) return;
    if (tag === 'href' && tags.at(-1) === 'response') record.href = text.trim();
    if (prop) {
      if (tag === 'status') prop.ok = /^HTTP\/\S+\s+2\d\d\b/i.test(text.trim());
      if (tag === 'getcontentlength') prop.size = text.trim();
      if (tag === 'getlastmodified') prop.modified = text.trim();
      if (tag === 'getetag') prop.etag = text.trim();
      if (tag === 'resourcetype') prop.dir = collection;
      if (tag === 'propstat') { if (prop.ok) Object.assign(record, prop); prop = null; }
    }
    if (tag === 'response') {
      if (pick) { if (record.ok && record.href) result.push(pick(record)); record = null; text = ''; return; }
      const item = record.ok && record.href && childLink(base, parent, record.href);
      if (item) result.push(entry(parent, item.name, record.dir ?? item.dir, record.size, record.etag || record.modified, record.modified));
      record = null;
    }
    text = '';
  };
  try {
    const data = bytes.toString('utf8');
    /* 一个标签里塞几十万个属性，sax 每多一个就从头比一遍；套得很深的也不是目录。分段喂，过了头就停 */
    for (let at = 0; at < data.length; at += 65536) { parser.write(data.slice(at, at + 65536)); if (parser.attribList.length > 200 || tags.length > 100) throw 0; }
    parser.close();
  } catch { throw error('FORMAT'); }
  return result;
}

function directoryIndex(bytes, type, base, parent) {
  const data = bytes.toString('utf8').trim();
  if (/json/i.test(type) || data.startsWith('[')) {
    let rows;
    try { rows = JSON.parse(data); } catch { throw error('FORMAT'); }
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row.name !== 'string' ||
        !['file','directory','other'].includes(row.type) && typeof row.is_dir !== 'boolean')) throw error('FORMAT');
    return rows.flatMap(row => {
      // nginx autoindex and Caddy file_server browse JSON.
      if (!row || typeof row.name !== 'string' ||
          !['file','directory'].includes(row.type) && typeof row.is_dir !== 'boolean') return [];
      const item = entry(parent, row.name.replace(/\/$/, ''), row.is_dir ?? (row.type === 'directory'), row.size, row.mtime || row.mod_time, row.mtime || row.mod_time);
      return item ? [item] : [];
    });
  }
  // Only the directory table/list in an autoindex page. Ignore sort links, breadcrumbs, external links and script content.
  const html = data.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const indexHeading = /<(?:h1|title)\b[^>]*>\s*(?:Index of|Directory listing for)\s+\//i.test(html);
  const caddy = /<div\s+id=["']summary["']/i.test(html) && /class=["']breadcrumbs["']/i.test(html) &&
    /<div\s+class=["']listing(?: grid)?["']/i.exec(html);
  const iis=/<title>[^<>]+ - \/[^<]*<\/title>/i.test(html) && /<pre>.*?(?:&lt;dir&gt;|\d+\s+<a\b)/is.test(html);
  const browser=/<(?:table|ul)\b[^>]*\b(?:id|class)=["'][^"']*\b(?:h5ai|file-list|filelist|directory-listing|fallback)\b/i.exec(html);
  if (!indexHeading && !caddy && !iis && !browser) throw error('FORMAT');
  const listing = browser ? html.slice(browser.index).split(/<\/(?:table|ul)>/i)[0] : caddy ? html.slice(caddy.index).split(/<\/main>|<footer\b/i)[0] : html.match(/<(pre|table|ul)\b[^>]*>[\s\S]*?<\/\1\s*>/i)?.[0];
  if (!listing) throw error('FORMAT');
  const items = new Map();
  for (const link of listing.matchAll(/<a\s[^<>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)) {
    const href = (link[1] ?? link[2] ?? link[3]).replace(/&amp;/gi, '&');
    const item = childLink(base, parent, href);
    if (item) items.set(item.path, item);
  }
  return [...items.values()];
}
module.exports = { webdav, directoryIndex };

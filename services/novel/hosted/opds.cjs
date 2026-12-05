// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const sax = require('../../vendor/sax/sax.js');
const { sameOrigin, error } = require('../../remote-connections.cjs');

const ATOM = 'http://www.w3.org/2005/Atom';
const PSE = 'http://vaemendis.net/opds-pse/stream';
const ACQUIRE = 'http://opds-spec.org/acquisition';
const types = new Map([['application/epub+zip', 'epub'], ['application/pdf', 'pdf'], ['application/zip', 'zip'],
  ['application/x-cbz', 'cbz'], ['application/vnd.comicbook+zip', 'cbz']]);
const feedType = type => /application\/(?:atom\+xml|opds(?:-publication)?\+json)/i.test(type);
const accept = 'application/atom+xml, application/opds+json, application/opds-publication+json, application/json, application/xml';
const name = value => typeof value === 'string' ? value : value?.name ? name(value.name) : Object.values(value || {}).find(x => typeof x === 'string') || '';
const names = value => (Array.isArray(value) ? value : [value]).map(name).filter(Boolean).join(', ');

function xml(bytes, base) {
  const parser = sax.parser(true, { xmlns: true, strictEntities: true });
  const stack = [];
  let root, nodes = 0;
  parser.ondoctype = () => { throw error('RESPONSE'); };
  parser.onopentag = tag => {
    if (++nodes > 64000 || stack.length > 48) throw error('SIZE');
    const parent = stack.at(-1), attrs = Object.create(null);
    for (const a of Object.values(tag.attributes)) attrs[a.name] = a.value;
    const count = Object.values(tag.attributes).find(a => a.uri === 'http://vaemendis.net/opds-pse/ns' && a.local === 'count');
    const node = { tag: tag.local, ns: tag.uri, attrs, count: count?.value, text: '', children: [],
      base: new URL(attrs['xml:base'] || '', parent?.base || base).href };
    if (parent) parent.children.push(node); else root = node;
    stack.push(node);
  };
  parser.ontext = parser.oncdata = text => { if (stack.length) stack.at(-1).text += text; };
  parser.onclosetag = () => { stack.pop(); };
  try { parser.write(bytes.toString('utf8').replace(/^\uFEFF/, '')).close(); }
  catch { throw error('RESPONSE'); }
  if (!root) throw error('RESPONSE');
  return root;
}

const children = (node, tag) => node.children.filter(c => c.tag === tag && c.ns === node.ns);
const field = (node, tag) => children(node, tag)[0]?.text.trim() || '';
function linksAt(address, base, links) {
  return (Array.isArray(links) ? links : []).flatMap(link => {
    if (!link?.href || typeof link.href !== 'string') return [];
    try {
      // Keep RFC 6570 expressions intact when resolving a relative path (including {?query}).
      const expressions = [];
      const path = link.href.replace(/\{[^{}]+\}/g, token => { expressions.push(token); return '__opdsvar' + expressions.length + '__'; });
      const href = sameOrigin(address, path, link.base || base).href.replace(/__opdsvar(\d+)__/g, (all, n) => expressions[n - 1] || all);
      return (Array.isArray(link.rel) ? link.rel : String(link.rel || '').split(/\s+/)).map(rel => ({ ...link, rel, href }));
    } catch { return []; }
  });
}
function publication(metadata, links) {
  const title = name(metadata.title);
  const acquisition = links.find(l => (l.rel === ACQUIRE || l.rel === ACQUIRE + '/open-access') && types.has(l.type?.split(';')[0]));
  const pages = links.find(l => l.rel === PSE && l.href.includes('{pageNumber}') && Number(l.count) > 0);
  const manifest = links.find(l => /application\/(?:divina|webpub)\+json/i.test(l.type) && !/sample|preview/.test(l.rel));
  const detail = links.find(l => ['alternate', 'self'].includes(l.rel) && feedType(l.type));
  const target = links.find(l => feedType(l.type) && ['', 'subsection', 'collection', 'http://opds-spec.org/sort/new'].includes(l.rel));
  if (!acquisition && !pages && !manifest && !detail) return target && { kind: 'folder', title, target: { url: target.href } };
  if (!title) return null;
  return { kind: 'book', title, author: names(metadata.author), key: name(metadata.identifier) || (acquisition || pages || manifest || detail).href,
    file: acquisition && { href: acquisition.href, ext: types.get(acquisition.type.split(';')[0]) },
    stream: pages && { count: Number(pages.count), template: pages.href }, manifest: manifest?.href, detail: detail?.href };
}
function parse(net, response) {
  const { bytes, url } = response;
  if (/^\s*</u.test(bytes.toString('utf8', 0, 128))) {
    const doc = xml(bytes, url);
    if (doc.ns !== ATOM || !['entry', 'feed'].includes(doc.tag)) throw error('RESPONSE');
    const links = node => linksAt(net.address, node.base, children(node, 'link').map(l => ({ ...l.attrs, count: l.count, base: l.base })));
    const entries = doc.tag === 'entry' ? [doc] : children(doc, 'entry');
    const items = entries.map(e => publication({ title: field(e, 'title'), identifier: field(e, 'id'),
      author: children(e, 'author').map(a => field(a, 'name')) }, links(e))).filter(Boolean);
    return catalog(items, links(doc));
  }
  let doc;
  try { doc = JSON.parse(bytes); } catch { throw error('RESPONSE'); }
  if (!doc?.metadata || ![doc.links, doc.navigation, doc.publications, doc.groups].some(Array.isArray)) throw error('RESPONSE');
  const links = value => linksAt(net.address, url, value);
  const items = [];
  for (const group of [doc, ...(doc.groups || [])]) {
    for (const nav of links(group.navigation)) {
      if (feedType(nav.type) || !nav.type) items.push({ kind: 'folder', title: name(nav.title), target: { url: nav.href } });
    }
    for (const pub of group.publications || []) items.push(publication(pub.metadata || {}, links(pub.links)));
  }
  if (!doc.groups && !doc.navigation && !doc.publications) items.push(publication(doc.metadata, links(doc.links)));
  return catalog(items.filter(Boolean), links(doc.links));
}
function catalog(items, links) {
  const next = links.find(l => l.rel === 'next');
  return { items, next: next && { url: next.href }, search: links.find(l => l.rel === 'search') };
}
function expandSearch(template, query) {
  let used = false;
  const values = { query, searchTerms: query, count: '30', startPage: '1', startIndex: '1', inputEncoding: 'UTF-8', outputEncoding: 'UTF-8' };
  const result = template.replace(/\{([?&]?)([^{}]+)\}/g, (_, operator, list) => {
    const parts = [];
    for (const variable of list.split(',')) {
      const key = variable.replace(/\?$/, '');
      if (key === 'query' || key === 'searchTerms') used = true;
      if (Object.hasOwn(values, key)) parts.push((operator ? key + '=' : '') + encodeURIComponent(values[key]));
    }
    return (parts.length ? operator : '') + parts.join('&');
  });
  if (!used) throw error('SEARCH');
  return result;
}
async function browse(net, target = {}, query = '') {
  const first = parse(net, await net.request(target.url || net.address, { accept }));
  if (!query || target.url) return first;
  if (!first.search) throw error('SEARCH');
  let template = first.search.href;
  if (/opensearchdescription\+xml/i.test(first.search.type)) {
    const response = await net.request(template);
    const descriptor = xml(response.bytes, response.url);
    if (descriptor.tag !== 'OpenSearchDescription') throw error('SEARCH');
    const tag = children(descriptor, 'Url').find(n => feedType(n.attrs.type) && n.attrs.template);
    if (!tag) throw error('SEARCH');
    template = linksAt(net.address, tag.base, [{ href: tag.attrs.template }])[0]?.href;
    if (!template) throw error('ORIGIN');
  }
  return parse(net, await net.request(expandSearch(template, query), { accept }));
}
async function resolve(net, item) {
  if (!item.file && !item.stream && !item.manifest && item.detail) {
    const doc = parse(net, await net.request(item.detail, { accept }));
    const full = doc.items.find(x => x.kind === 'book' && x.key === item.key) || (doc.items.length === 1 && doc.items[0]);
    if (full?.kind === 'book') item = { ...full, key: item.key };
  }
  if (!item.stream && item.manifest) {
    const response = await net.request(item.manifest);
    let manifest;
    try { manifest = JSON.parse(response.bytes); } catch { throw error('RESPONSE'); }
    const order = manifest.readingOrder;
    if (Array.isArray(order) && order.length && order.every(l => /^image\/(?:png|jpeg|gif|webp)$/i.test(l?.type))) {
      const pages = order.map(l => sameOrigin(net.address, l.href, response.url).href);
      item = { ...item, stream: { pages, count: pages.length } };
    }
  }
  return item;
}
module.exports = { browse, resolve };

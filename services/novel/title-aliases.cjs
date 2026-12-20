// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 小说和漫画搜索的别名：只此一处。书架的统一搜索（search-all.cjs）各来源都问这里，不各自再解析。
   2026-12-19 店主：搜「re0」什么都找不到。原来只有纯汉字的搜索词会去 Bangumi 查日文原名，别名、简称、罗马字、繁体和错一两个字都不认。
   - resolve(query)：查这个搜索词说的是哪部作品，给出日文原名和中文名。
     先用维基百科的条目名和重定向（中文维基「Re0」「リゼロ」都重定向到《Re:從零開始的異世界生活》，跨语言链接给日文原名），
     没有这个条目名就用维基百科的全文搜索，只认书名和搜索词对得上、又有日文条目的那一条（「从零开始」排第一的是《太极1从零开始》，没有日文条目，跳过）；
     纯汉字的再问 Bangumi 的书目（原来 search-all.cjs 的 originalTitle）。罗马字的搜索词也按假名查一遍（rizero → リゼロ）。
     结果按搜索词缓存一阵，同一个搜索词各来源同时问时只发一次请求。
   - key / matches / relevance：书名和搜索词怎么比。都转成简体（OpenCC，日文新字体也转：異 → 异）、平假名、小写，假名另有一份罗马字，
     对不上的再用 fuse.js 容错（rezrro 也找得到 Re:ゼロ）。
   搜索词只在问公开来源时才发出去（维基百科、Bangumi），书架上有什么不会发出去。 */
const path = require('node:path'), { pathToFileURL } = require('node:url');
const { romajiKana, kanaRomaji } = require('../../core/name-reading.cjs');
const { zeroTitleForms } = require('../../web/book-search.js');
const Fuse = require('../../web/vendor/fuse/fuse.basic.min.cjs');

const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u, HAN = /\p{Script=Han}/u, LATIN = /^[a-z' -]+$/i;
/* OpenCC 还没载入时先用这几个常见字顶上（原来 search-titles.cjs 的那张表） */
const COMMON = { 見: '见', 憶: '忆', 記: '记', 書: '书', 聲: '声', 戀: '恋', 愛: '爱', 與: '与', 傳: '传', 異: '异', 學: '学', 國: '国',
  圖: '图', 図: '图', 館: '馆', 龍: '龙', 夢: '梦', 時: '时', 間: '间', 門: '门', 場: '场', 澤: '泽', 沢: '泽', 關: '关', 関: '关', 灣: '湾',
  陰: '阴', 陽: '阳', 稱: '称', 總: '总', 読: '读', 讀: '读', 從: '从', 開: '开' };
let hans = text => [...text].map(char => COMMON[char] || char).join('');
const ready = import(pathToFileURL(path.join(__dirname, '..', '..', 'web', 'vendor', 'opencc-js', 'opencc.js')).href)
  .then(O => { const jp = O.Converter({ from: 'jp', to: 'cn' }), tw = O.Converter({ from: 't', to: 'cn' }); hans = text => tw(jp(text)); })
  .catch(() => {});

const hira = text => text.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
/* 比较用的写法：简体、平假名、小写，去掉标点和空格 */
function key(value) {
  const text = String(value || '').normalize('NFKC').toLowerCase();
  return hira(HAN.test(text) ? hans(text) : text).replace(/[^\p{L}\p{N}]/gu, '');
}
/* 一个书名或搜索词的几种写法：原样的 key、假名换成罗马字的、罗马字搜索词换成假名的 */
function forms(value) {
  const base = key(value), out = new Set(base ? [base] : []);
  if (KANA.test(base)) out.add(kanaRomaji(base));
  const latin = String(value || '').normalize('NFKC').trim();
  if (LATIN.test(latin)) { const kana = romajiKana(latin.replace(/[\s-]+/g, '')); if (kana) out.add(kana); }
  return [...out].filter(Boolean);
}
/* 0–400：一样 400，开头 300，包含 200，容错 120，对不上 0 */
function relevance(name, query) {
  const names = forms(name), terms = forms(query);
  if (!names.length || !terms.length) return 0;
  const variants = [...terms, ...zeroTitleForms(query).map(key)];
  if (variants.some(term => names.includes(term))) return 400;
  if (variants.some(term => names.some(text => text.startsWith(term)))) return 300;
  if (variants.some(term => term.length > 1 && names.some(text => text.includes(term)))) return 200;
  const longest = Math.max(...terms.map(term => term.length));
  if (longest < 4) return 0;
  const fuse = new Fuse(names, { includeScore: true, threshold: .34, ignoreLocation: true, minMatchCharLength: 3 });
  return terms.some(term => term.length >= 4 && fuse.search(term).some(hit => hit.score <= .34)) ? 120 : 0;
}
const matches = (name, query) => relevance(name, query) > 0;

/* ── resolve ── */
const cache = new Map(), TTL = 10 * 60_000;
const cacheId = (text, ctx) => JSON.stringify([ctx.root || '', key(text)]);
const empty = () => ({ original: '', names: [] });

// Local searches may reuse a completed public result, but never start or wait for a request.
function cached(query, ctx = {}) {
  const hit = cache.get(cacheId(query, ctx));
  return hit && Date.now() - hit.at < TTL && hit.result ? hit.result : empty();
}
const plain = title => String(title || '').replace(/\s*[(（](?:小説|小说|ライトノベル|輕小說|轻小说|漫画|漫畫|アニメ|動畫|动画)[)）]\s*$/u, '').trim();
const ja = title => KANA.test(title) || HAN.test(title);

/* 维基百科走文库的抓取器（webnovel/fetch.cjs：按设置走代理、同一地址同时只抓一次、同一站点隔开请求、在磁盘上缓存一天） */
const WIKI_SITE = { id: 'wikipedia', routes: ['direct', 'proxy'], gap: 300 };
const readWith = fetcher => async url => (await fetcher.get(url, { site: WIKI_SITE, ttl: 86_400_000, parse: JSON.parse })).body;

/* 维基百科：先按条目名（带重定向），没有再全文搜索；要有另一种语言的条目，日文维基给中文，中文维基给日文 */
async function wiki(host, query, read) {
  const other = host === 'zh' ? 'ja' : 'zh';
  const base = { action: 'query', redirects: '1', prop: 'langlinks', lllang: other, format: 'json', formatversion: '2' };
  const url = params => `https://${host}.wikipedia.org/w/api.php?` + new URLSearchParams({ ...base, ...params });
  const pair = page => {
    const title = plain(page?.title), linked = plain(page?.langlinks?.[0]?.title);
    if (!title || !linked) return null;
    return host === 'ja' ? { ja: title, zh: linked } : { ja: linked, zh: title };
  };
  const exact = await read(url({ titles: query }));
  const page = (exact?.query?.pages || []).find(item => !item.missing);
  if (pair(page)) return pair(page);
  const found = await read(url({ generator: 'search', gsrsearch: query, gsrnamespace: '0', gsrlimit: '5' }));
  return (found?.query?.pages || []).sort((a, b) => (a.index || 0) - (b.index || 0)).map(pair)
    .find(item => item && ja(item.ja) && (matches(item.ja, query) || matches(item.zh, query))) || null;
}

/* Bangumi 书目：纯汉字的搜索词等于哪本书的中文名或别名，就用那本书的日文名 */
async function bangumi(query, ctx) {
  if (!HAN.test(query) || KANA.test(query) || key(query).length < 2) return null;
  const result = await require('./source/catalogs.cjs').discover('bangumi', { query, page: 1, order: 'match' }, ctx);
  const { searchTitle } = require('./discover-import.cjs');
  for (const book of result.books || []) {
    if (![book.alternate, ...(book.aliases || [])].some(alias => key(alias) === key(query))) continue;
    return { ja: searchTitle(book.title) || book.title, zh: book.alternate || '' };
  }
  return null;
}

async function lookup(query, ctx) {
  if (!ctx.web?.fetcher) return null;
  const read = readWith(ctx.web.fetcher);
  const latin = String(query).normalize('NFKC').trim();
  const kana = LATIN.test(latin) ? romajiKana(latin.replace(/[\s-]+/g, '')) : '';
  const words = [query, ...(kana ? [kana.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60))] : [])];
  for (const word of words) {
    for (const host of KANA.test(word) ? ['ja', 'zh'] : ['zh', 'ja']) {
      const found = await wiki(host, word, read).catch(() => null);
      if (found) return found;
    }
  }
  return bangumi(query, ctx).catch(() => null);
}

/* { original: 日文原名, names: [日文原名, 中文名] }；查不到时 names 为空 */
function resolve(query, ctx = {}) {
  const text = String(query || '').normalize('NFKC').trim().slice(0, 160), id = cacheId(text, ctx);
  if (key(text).length < 2) return Promise.resolve(empty());
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const entry = { at: Date.now() };
  const value = ready.then(() => lookup(text, ctx)).then(found => {
    const names = [...new Set([found?.ja, found?.zh && hans(found.zh)].filter(Boolean))].filter(name => key(name) !== key(text));
    return { original: found?.ja && key(found.ja) !== key(text) ? found.ja : '', names };
  }).catch(empty).then(result => (entry.result = result));
  entry.value = value;
  cache.set(id, entry);
  if (cache.size > 256) cache.delete(cache.keys().next().value);
  return value;
}

module.exports = { resolve, cached, relevance, matches, key, forms, zeroTitleForms, ready };

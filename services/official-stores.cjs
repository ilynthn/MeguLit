// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 正版商店搜索（维护者 2026-12-25）：库的搜索框输入作品名时，同时列出官方商店的结果（web/official-stores.js 显示）。
   只问商店公开的搜索，只发搜索词和界面需要的语言、地区代码；不登录，不带 Cookie，不带推广代码，不跟随跳转。点开的是商店自己的作品页，
   由系统浏览器打开。商店清单只有一份：remote-games/stores.json；用户在「我的书库与网盘」里移除的商店这里也不问。

   各家用的地址（2026-12-25 按公开资料和下列项目里保存的真实回应写成，字段来源见 THIRD-PARTY.md）：
     Steam   store.steampowered.com/api/storesearch（商店网页自己用的，官方没有写文档）；成人内容关着时再用
             api.steampowered.com/IStoreBrowseService/GetItems 取内容描述码，3（仅限成人的色情内容）和 4（频繁裸露或色情内容）不要
     DLsite  www.dlsite.com/<floor>/fsr/ajax 取作品号，再用 <floor>/product/info/ajax 取名称、价格、封面和年龄分级（网页自己用的，没有文档）
     GOG     catalog.gog.com/v1/catalog（商店网页自己用的，没有文档）
     FANZA   搜索页要先过年龄确认，正式接口（DMM Web Service）要申请 ID 并带推广 ID，两样这里都不做；只给一个入口，用浏览器打开它的搜索页
   成人内容跟库设置里的 NSFW 开关走（nsfw.cjs enabled，录屏过滤优先）：关着时只问全年龄区，分不清是不是成人的一律不显示，FANZA 也不出现。
   一家出错只影响那一家：每家单独问、单独超时；同一家同时只有一个请求，新词会挤掉还没发出的旧词；被拒绝（403、429）后歇十分钟。
   回应一律当作不可信：一家搜一次，几个请求合起来最多 2 MB、8 秒（按解压以后算，边收边数，超了就断开，这家算没搜成），封面一张最多 1 MB、长宽各 4096（超了只少这张图）；
   只取需要的字段，封面和链接只认下面写死的主机。 */
const nsfw = require('./nsfw.cjs');
const AGENT = 'MeguLit/1.0 (+https://github.com/ilynthn/MeguLit)';
const TIMEOUT = 8000, GAP = 1000, FRESH = 10 * 6e4, REST = 10 * 6e4;
const MAX_SEARCH = 2 * 1024 * 1024, MAX_IMAGE = 1024 * 1024, MAX_SIDE = 4096, MAX_ITEMS = 20;
const fail = code => Object.assign(Error('STORE_' + code), { store:code });
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value, max = 200) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const list = value => { if (!Array.isArray(value)) throw fail('RESPONSE'); return value.filter(plain); };
/* https, one of the hosts, nothing else in the authority */
function address(value, hosts) {
  let url;
  try { url = new URL(String(value).replace(/^\/\//, 'https://')); } catch { return null; }
  return url.protocol === 'https:' && !url.username && !url.password && !url.port && hosts.includes(url.hostname) ? url : null;
}
function price(amount, currency) {
  const n = typeof amount === 'string' && /^\d{1,9}(?:\.\d{1,2})?$/.test(amount) ? Number(amount) : amount;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e9 && /^[A-Z]{3}$/.test(currency || '') ? { amount:n, currency } : null;
}

const STEAM_ADULT = new Set([3, 4]);
const GOG_ADULT = new Set(['nsfw', 'hentai', 'sexual-content']);
const COUNTRY = { zh:'CN', ja:'JP', en:'US' };
/* the country this Windows is set to; the interface language only where it names none */
const countryOf = (locale, system = Intl.DateTimeFormat().resolvedOptions().locale) => { try { const region = new Intl.Locale(system).region; if (/^[A-Z]{2}$/.test(region || '')) return region; } catch {} return COUNTRY[locale]; };
const STORES = {
  steam: {
    images:['shared.akamai.steamstatic.com', 'shared.fastly.steamstatic.com', 'shared.cloudflare.steamstatic.com', 'cdn.akamai.steamstatic.com', 'cdn.cloudflare.steamstatic.com'],
    page:url => url.hostname === 'store.steampowered.com' && /^\/app\/\d{1,10}\/$/.test(url.pathname) && !url.search,
    async search(ask, { query, adult, country }) {
      /* l=japanese gives the Japanese name where the store has one. Without cc the store answers with no results at all (asked
         2026-12-31, every word); with it, with what is sold in that country and its prices. */
      const find = async language => list((await ask('https://store.steampowered.com/api/storesearch/?' + new URLSearchParams({ term:query, l:language, cc:country }))).items)
        .filter(item => item.type === 'app' && Number.isSafeInteger(item.id) && item.id > 0).slice(0, MAX_ITEMS);
      let found = await find('japanese');
      if (!found.length && /\p{Script=Han}/u.test(query) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(query)) found = await find('schinese');
      let clean = null;
      if (!adult && found.length) {
        const input = { ids:found.map(item => ({ appid:item.id })), context:{ language:'japanese', country_code:'JP' }, data_request:{ include_basic_info:true } };
        const answer = await ask('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?' + new URLSearchParams({ input_json:JSON.stringify(input) }));
        if (!plain(answer.response)) throw fail('RESPONSE');
        /* the store leaves the codes out when a work has none; anything it did not answer for stays out */
        clean = new Set(list(answer.response.store_items).filter(item => item.success === 1 && item.visible === true
          && (item.content_descriptorids === undefined || Array.isArray(item.content_descriptorids) && !item.content_descriptorids.some(id => STEAM_ADULT.has(Number(id))))).map(item => item.appid));
      }
      return found.filter(item => !clean || clean.has(item.id)).map(item => ({ title:item.name, url:`https://store.steampowered.com/app/${item.id}/`, cover:item.tiny_image,
        /* every currency in hundredths, yen too; no price field: free, not out yet or not sold here, so nothing is written */
        price:plain(item.price) && Number.isSafeInteger(item.price.final) ? price(item.price.final / 100, item.price.currency) : null, adult:!clean }));
    }
  },
  dlsite: {
    images:['img.dlsite.jp'],
    page:url => url.hostname === 'www.dlsite.com' && /^\/[a-z-]{2,20}\/(?:work|announce)\/=\/product_id\/[A-Z]{2}\d{6,8}\.html$/.test(url.pathname) && !url.search,
    async search(ask, { query, adult }) {
      const base = 'https://www.dlsite.com/' + (adult ? 'maniax' : 'home');
      /* the words are one part of the path: a slash would end it, and the store refuses %20 */
      const words = encodeURIComponent(query.replace(/[/\\]/g, ' ').replace(/\s+/g, ' ').trim()).replace(/%20/g, '+');
      if (!words) return [];
      const part = (name, value) => `/${name}%5B0%5D/${value}`;
      const page = await ask(`${base}/fsr/ajax/=/language/jp/keyword/${words}${adult ? '' : part('age_category', 'general')}${part('work_type_category', 'game')}/per_page/30/page/1`);
      if (typeof page.search_result !== 'string' || !plain(page.page_info)) throw fail('RESPONSE');
      const ids = [...new Set([...page.search_result.matchAll(/data-list_item_product_id="([A-Z]{2}\d{6,8})"/g)].map(m => m[1]))].slice(0, MAX_ITEMS);
      if (!ids.length) { if (Number(page.page_info.count) > 0) throw fail('RESPONSE'); return []; }
      const works = await ask(`${base}/product/info/ajax?product_id=${ids.join(',')}`);
      /* the row's own link: its section is not always the site_id the details give */
      const link = id => page.search_result.match(new RegExp(`https://www\\.dlsite\\.com/[a-z-]{2,20}/(?:work|announce)/=/product_id/${id}\\.html`))?.[0];
      /* age_category: 1 all ages, 2 R-15, 3 adult */
      return ids.map(id => [id, works[id]]).filter(([, work]) => plain(work) && [1, 2, 3].includes(work.age_category) && (adult || work.age_category !== 3))
        .map(([id, work]) => ({ title:work.work_name, url:link(id), cover:work.work_image,
          price:Number.isSafeInteger(work.price) ? price(work.price, 'JPY') : null, adult:work.age_category === 3 }));
    }
  },
  gog: {
    images:['images.gog-statics.com'],
    page:url => url.hostname === 'www.gog.com' && /^\/(?:[a-z]{2}\/)?game\/[a-z0-9_]{1,200}$/.test(url.pathname) && !url.search,
    async search(ask, { query, adult, locale }) {
      const page = await ask('https://catalog.gog.com/v1/catalog?' + new URLSearchParams({ limit:String(MAX_ITEMS), query:'like:' + query, order:'desc:score', productType:'in:game,pack', page:'1',
        countryCode:COUNTRY[locale], locale:'en-US', currencyCode:'USD' }));
      return list(page.products).map(item => ({ item, adult:!Array.isArray(item.tags) || item.tags.some(tag => GOG_ADULT.has(tag?.slug)) })).filter(row => adult || !row.adult)
        .map(({ item, adult }) => ({ title:item.title, url:item.storeLink, adult,
          /* the picture service cuts the cover to size by the name's ending */
          cover:typeof item.coverVertical === 'string' ? item.coverVertical.replace(/\.(?:jpg|png|webp)$/, '_glx_vertical_cover.jpg') : '',
          price:plain(item.price?.finalMoney) ? price(item.price.finalMoney.amount, item.price.finalMoney.currency) : null }));
    }
  },
  fanza: {
    images:[], adultOnly:true,
    page:url => url.hostname === 'dlsoft.dmm.co.jp' && url.pathname === '/search/',
    link:query => 'https://dlsoft.dmm.co.jp/search/?' + new URLSearchParams({ service:'pcgame', floor:'digital_pcgame', searchstr:query })
  }
};

/* what one search or one cover may still receive, and until when; every request of it takes from the same allowance */
const allowance = (left, timeout) => ({ left, signal:AbortSignal.timeout(timeout) });
async function bytes(response, allowed) {
  if (Number(response.headers?.get?.('content-length')) > allowed.left) { await response.body?.cancel?.().catch(() => {}); throw fail('RESPONSE'); }
  const parts = [];
  /* fetch has unpacked it already: a small answer that unpacks to a huge one stops here too */
  for await (const part of response.body || []) { allowed.left -= part.length; if (allowed.left < 0) throw fail('RESPONSE'); parts.push(part); }
  return Buffer.concat(parts);
}

class OfficialStores {
  constructor({ fetch:fetcher = (...args) => globalThis.fetch(...args), now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), timeout = TIMEOUT, env = process.env, country = countryOf } = {}) {
    Object.assign(this, { fetcher, now, wait, timeout, env, country });
    this.answers = new Map(); this.running = new Map(); this.lanes = new Map(); this.covers = new Map(); this.pages = new Set(); this.pictures = new Map();
  }
  /* the stores to ask now, in the order of the one list; none while the network functions are off (as in cn-version-guide.cjs) */
  list(root) {
    if (this.env.MEGULIT_OFFLINE === '1' || this.env.MEGULIT_RELAY_BASE === 'off') return [];
    const { Sites } = require('./remote-games/sites.cjs'), adult = nsfw.enabled(root);
    return new Sites(root).state().sites.filter(site => site.storefront && STORES[site.id] && (adult || !STORES[site.id].adultOnly)).map(({ id, name }) => ({ id, name }));
  }
  async get(url, allowed, accept) {
    let response;
    try {
      response = await this.fetcher(url, { redirect:'manual', credentials:'omit', headers:{ 'User-Agent':AGENT, Accept:accept, 'Accept-Language':'ja' }, signal:allowed.signal });
      if (response.status === 403 || response.status === 429) throw fail('BLOCKED');
      /* an age page or a login is a redirect: not followed, not answered */
      if (response.status !== 200) throw fail(response.status >= 300 && response.status < 400 ? 'MOVED' : 'RESPONSE');
      return await bytes(response, allowed);
    } catch (error) {
      await response?.body?.cancel?.().catch(() => {});
      throw error.store ? error : fail(error.name === 'TimeoutError' || error.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK');
    }
  }
  async json(url, allowed) {
    const body = await this.get(url, allowed, 'application/json');
    let value;
    try { value = JSON.parse(body.toString('utf8')); } catch { throw fail('RESPONSE'); }
    if (!plain(value)) throw fail('RESPONSE');
    return value;
  }
  /* one search of a store at a time, a second apart; words typed since then take the place of ones still waiting */
  async turn(id, run) {
    const lane = this.lanes.get(id) || { newest:0, at:-Infinity, last:Promise.resolve(), restUntil:0 };
    this.lanes.set(id, lane);
    const mine = ++lane.newest;
    const work = lane.last.then(async () => {
      if (this.now() < lane.restUntil) throw fail('BLOCKED');
      const left = GAP - (this.now() - lane.at);
      if (left > 0) await this.wait(left);
      if (mine !== lane.newest) throw fail('STALE');
      try { return await run(); }
      catch (error) { if (error.store === 'BLOCKED') lane.restUntil = this.now() + REST; throw error; }
      finally { lane.at = this.now(); }
    });
    lane.last = work.catch(() => {});
    return work;
  }
  /* what a store answered, cut down to rows that hold up: a name, a page of that store, a picture from that store */
  rows(store, items) {
    const seen = new Set();
    return items.flatMap(item => {
      const title = text(item.title), url = address(item.url, ['store.steampowered.com', 'www.dlsite.com', 'www.gog.com', 'dlsoft.dmm.co.jp']), cover = address(item.cover, store.images);
      if (!title || !url || url.hash || !store.page(url) || seen.has(url.href)) return [];
      seen.add(url.href);
      return [{ title, url:url.href, cover:cover?.href || '', price:item.price || null, adult:item.adult !== false }];
    }).slice(0, MAX_ITEMS);
  }
  remember(items) {
    for (const item of items) {
      this.pages.add(item.url);
      if (item.cover) this.covers.set(item.cover, item.adult);
    }
    for (const kept of [this.pages, this.covers]) while (kept.size > 2000) kept.delete(kept.keys().next().value);
  }
  async search(root, request) {
    const id = String(request.store || ''), store = STORES[id], query = text(String(request.query || ''), 100);
    const known = this.list(root).find(entry => entry.id === id);
    if (!known || !query) throw Error('STORE_REQUEST');
    const locale = COUNTRY[request.locale] ? request.locale : 'zh', adult = nsfw.enabled(root), base = { id, name:known.name };
    if (store.link) { const url = store.link(query); this.remember([{ url }]); return { ...base, items:[], link:url }; }
    const key = JSON.stringify([id, query.toLowerCase(), locale, adult]), hit = this.answers.get(key);
    try {
      let items;
      if (hit && this.now() - hit.at < FRESH) items = hit.items;
      else {
        if (!this.running.has(key)) this.running.set(key, this.turn(id, async () => {
          const allowed = allowance(MAX_SEARCH, this.timeout);
          return this.rows(store, await store.search(url => this.json(url, allowed), { query, adult, locale, country:this.country(locale) }));
        }).finally(() => this.running.delete(key)));
        items = await this.running.get(key);
        this.answers.set(key, { at:this.now(), items });
        while (this.answers.size > 120) this.answers.delete(this.answers.keys().next().value);
      }
      /* the switch may have been turned off while the store was answering */
      if (adult && !nsfw.enabled(root)) return { ...base, items:[], error:'STALE' };
      this.remember(items);
      return { ...base, items:items.map(({ adult, ...item }) => item) };
    } catch (error) {
      return { ...base, items:[], error:error.store || 'RESPONSE' };
    }
  }
  /* a data: address, the only kind of picture the app shows (its CSP); only of a cover a store's answer named. The tag veils an adult
     cover that is still on the page after the switch was turned off (web/nsfw.js). */
  async cover(url) {
    if (!this.covers.has(url)) return { src:'' };
    let picture = this.pictures.get(url);
    if (!picture) {
      picture = this.get(url, allowance(MAX_IMAGE, this.timeout), 'image/jpeg, image/png, image/webp').then(body => {
        /* a small file can unpack to a picture that holds the page up while it is drawn */
        const type = require('./seed-catalog.cjs').imageType(body), sides = require('./story-image.cjs').dimensions(body);
        return type && sides?.every(side => side > 0 && side <= MAX_SIDE) ? `data:image/${type === 'jpg' ? 'jpeg' : type};base64,` + body.toString('base64') : '';
      });
      this.pictures.set(url, picture);
      picture.catch(() => this.pictures.delete(url));
      while (this.pictures.size > 80) this.pictures.delete(this.pictures.keys().next().value);
    }
    const src = await picture.catch(() => '');
    return { src:src && this.covers.get(url) ? src + '#r18' : src };
  }
  async open(url, start) {
    if (!this.pages.has(url)) throw Error('URL_NOT_ALLOWED');
    await require('../core/explorer.cjs').browse(url, start);
    return { opened:true };
  }
}
const shared = new OfficialStores();
module.exports = { OfficialStores, STORES, shared, countryOf };

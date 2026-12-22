// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 浏览器驱动的下载站（2026-12-14 店主：看起来要和 shinnku 一样能直接浏览目录）。作品来源清单（source-config.cjs）里 driver 为 browser 的站，
   用清单里它那套规则（rules 字段）在后台浏览器会话（site-browser.cjs）里读页面，交给游戏库原有的目录界面：
     /            站点的作品列表（规则 list），搜索用站点自己的搜索页（规则 search）
     /<作品>       这部作品的资源条目（规则 detail / card），名字、大小、生肉或汉化标签都是站点自己写的
     /<作品>/<指纹> 一个资源（名字和大小的指纹，站点会调整资源顺序）：下载时在后台点开它的链接（规则 reveal），链接是网盘分享页时在 MeguLit 的下载窗口里打开，
                  用户在网盘页点下载，文件由 MeguLit 接管（downloads.cjs viaBrowser）；站点写的解压码交给解压。
   所有站共用这一份代码，每站只是数据；规则读不了的站不在这里，常用下载站按钮在内置窗口里打开它（sites.cjs）。 */
const { error } = require('../remote-connections.cjs');
const { driveOf, FILE } = require('./drives.cjs');
const { remotePath, onSite } = require('./paths.cjs');

const clean = s => String(s || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 150);
const UNITS = { KB:1024, MB:1024 ** 2, GB:1024 ** 3, TB:1024 ** 4 };

/* page scripts: each runs inside the site's page with the rule as its argument and returns plain data */
const LIST = async r => {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const pattern = new RegExp(r.work);
  const collect = () => {
    const rows = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      const m = pattern.exec(a.getAttribute('href') || '');
      if (!m || rows.has(m[1])) continue;
      const text = ((r.title && a.querySelector(r.title)?.textContent) || a.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) rows.set(m[1], { id:m[1], title:text.slice(0, 200) });
    }
    return [...rows.values()];
  };
  let before = null;
  /* the site's own search box; a page that has not finished starting ignores it, so it is typed again once if nothing came */
  const ask = () => {
    const input = document.querySelector(r.search.input);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, r.query);
    input.dispatchEvent(new Event('input', { bubbles:true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key:'Enter', code:'Enter', keyCode:13, bubbles:true }));
    setTimeout(() => { if (r.search.submit) [...document.querySelectorAll('button')].filter(b => b.textContent.trim() === r.search.submit).at(-1)?.click(); }, 300);
  };
  if (r.query) {
    for (let i = 0; i < 40 && !document.querySelector(r.search.input); i++) await wait(150);
    if (!document.querySelector(r.search.input)) return { error:'FORMAT' };
    before = JSON.stringify(collect());
    await wait(800);
    ask();
  }
  let last = '', stable = 0;
  for (let i = 0; i < 60; i++) {
    await wait(200);
    if (r.query && i === 20 && JSON.stringify(collect()) === before) ask();
    const now = JSON.stringify(collect());
    if (now !== '[]' && now !== before && now === last) { if (++stable >= 3) break; } else stable = 0;
    last = now;
  }
  return { rows:last === before ? [] : collect() };
};
/* a resource's box: from the nearest ancestor of its download button that has a title (rule name), up to two more levels
   (where the sites put the resource's chips: 生肉, 日本語…) while it still holds no other resource's button */
const BOX = `const boxOf = (button, r) => {
  const single = el => el && el !== document.body && el.querySelectorAll(r.card).length === 1;
  let box = button.parentElement, widest = box;
  while (single(box) && !box.querySelector(r.name)) { widest = box; box = box.parentElement; }
  if (!single(box)) return widest;
  for (let i = 0; i < 2 && single(box.parentElement); i++) box = box.parentElement;
  return box;
};`;
/* a box without a title is named by its chips when the site has them (kungal: 游戏本体 · 汉化全CG · Windows 电脑版, the size
   left out), else by its first words that are not a bare count (touchgal's own release) */
const NAME = `const nameOf = (box, r) => {
  const title = box.querySelector(r.name)?.textContent.trim();
  if (title) return title;
  const size = new RegExp(r.size, 'i');
  const chips = r.label ? [...box.querySelectorAll(r.label)].map(c => c.textContent.trim()).filter(t => t && !size.test(t)) : [];
  return chips.join(' · ') || box.innerText.split('\\n').map(l => l.trim()).find(l => l && !/^\\d+$/.test(l)) || '';
};`;
/* a resource is known by its name and size, not its place: kungal lists the most recently touched first, so the order
   changes between the listing and the download. The same name and size twice get -2, -3 … */
const CARDS_OF = `const cardsOf = r => {
  const seen = new Map(), size = new RegExp(r.size, 'i');
  return [...document.querySelectorAll(r.card)].map(button => {
    const box = boxOf(button, r), name = nameOf(box, r);
    let hash = 0x811c9dc5;
    for (const c of name + '|' + (size.exec(box.innerText)?.[0] || '')) { hash ^= c.codePointAt(0); hash = Math.imul(hash, 0x01000193) >>> 0; }
    const print = hash.toString(16).padStart(8, '0'), n = (seen.get(print) || 0) + 1;
    seen.set(print, n);
    return { button, box, name, key:n > 1 ? print + '-' + n : print };
  });
};`;
const CARDS = async r => {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  for (let i = 0; i < 60 && !document.querySelector(r.card); i++) await wait(200);
  return { rows:cardsOf(r).map(({ box, name, key }) => ({ key, name, text:box.innerText.slice(0, 3000) })) };
};
/* open one resource the way a visitor does (its download button, then the site's reveal button once); its links are the
   links that were not on the page before. The text around them carries the codes. */
const REVEAL = async r => {
  const wait = ms => new Promise(done => setTimeout(done, ms));
  for (let i = 0; i < 60 && !document.querySelector(r.card); i++) await wait(200);
  const card = cardsOf(r).find(c => c.key === r.key);
  if (!card) return { error:'MISSING' };
  const { button, box } = card;
  const external = () => {
    const out = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      let url;
      try { url = new URL(a.href); } catch { continue; }
      if (url.origin === location.origin) {
        const target = r.redirect && url.searchParams.get(r.redirect);
        if (!target) continue;
        try { url = new URL(target); } catch { continue; }
      }
      if (/^https?:$/.test(url.protocol) && !out.has(url.href)) out.set(url.href, a);
    }
    return out;
  };
  const before = new Set(external().keys());
  const fresh = () => [...external()].filter(([href]) => !before.has(href));
  button.click();
  let revealed = false;
  for (let i = 0; i < 40 && !fresh().length; i++) {
    await wait(250);
    const more = !revealed && [...document.querySelectorAll('button')].find(b => b.textContent.trim() === r.reveal && !b.disabled && b.offsetParent);
    if (more) { more.click(); revealed = true; }
  }
  const found = fresh();
  let around = box;
  while (found.length && around.parentElement && !around.contains(found[0][1]) && around.parentElement.querySelectorAll(r.card).length < 2) around = around.parentElement;
  /* the links may sit in a dialog the site puts outside the resource (kungal) */
  if (found.length && !around.contains(found[0][1])) around = found[0][1].closest('[role=dialog]') || around;
  /* each link's own words: its 提取码 belongs to it, not to the link before it */
  const own = a => {
    let el = a;
    while (el.parentElement && el.parentElement !== around && found.filter(([, other]) => el.parentElement.contains(other)).length === 1) el = el.parentElement;
    return el.innerText;
  };
  return { links:found.map(([href, a]) => ({ href, text:own(a).slice(0, 500) })), name:nameOf(box, r), text:around.innerText.slice(0, 3000) };
};
const script = (fn, rule) => '(() => { ' + BOX + NAME + CARDS_OF + ' return (' + fn.toString() + ')(' + JSON.stringify(rule) + '); })()';

function rulesOf(site) {
  const rules = { ...require('../source-config.cjs').current.rules[site.rules], ...site.overrides };
  if (!rules.work || !rules.id || !rules.detail || !rules.card) throw error('ADDRESS');
  return rules;
}
function fields(rules, text, fallback) {
  const size = new RegExp(rules.size, 'i').exec(text);
  const tags = Object.entries(rules.tags || {}).filter(([, re]) => new RegExp(re).test(text)).map(([kind]) => ({ kind }));
  return {
    size:size ? Math.round(Number(size[1]) * UNITS[size[2].toUpperCase()]) : null,
    tags:tags.length === 1 ? tags : [],
    code:rules.code && new RegExp(rules.code).exec(text)?.[1] || '',
    password:rules.password && new RegExp(rules.password).exec(text)?.[1] || fallback || ''
  };
}

/* a resource's link stays the same for a while, and some sites count every reveal (otoame lets a visitor see about five a day):
   listing a resource and downloading from it reuse one reveal */
const revealed = new Map();
const REVEAL_TTL = 20 * 60000;

function open({ site, root, browser, signal }) {
  if (!browser) throw error('SITEINDEX');
  const rules = rulesOf(site);
  /* a site may move to another domain (path dropped); pages are read on the live one */
  let live = null;
  const origin = async () => live ??= await browser.read(root + '/', 'location.origin', signal);
  /* a route of the rules (list, detail, search) is a path on the page's own origin, never text glued to it */
  const page = async (route, fn, extra = {}) => {
    const url = onSite(await origin(), route);
    const result = await browser.read(url.href, script(fn, { ...rules, ...extra }), signal);
    if (!result || result.error) throw error(result?.error || 'FORMAT');
    return result;
  };
  /* /作品/资源/文件：文件是网盘分享里的第几个（f0、f1…），或 page（网盘页本身，窗口里下载） */
  const work = key => {
    const [id, resource, item, extra] = remotePath(key).split('/').slice(1);
    if (!id || !new RegExp(rules.id).test(id) || extra != null || (resource != null && !/^[0-9a-f]{8}(?:-\d+)?$/.test(resource))
      || (item != null && !/^(?:page|f\d{1,3})$/.test(item))) throw error('PATH');
    return { id, resource, item };
  };
  const detail = id => rules.detail.replace('{id}', encodeURIComponent(id));
  const works = rows => rows.map(r => ({ path:'/' + r.id, name:clean(r.title) || r.id, dir:true, size:null })).filter(r => work(r.path));
  /* a resource is a folder: opening it reveals its link and lists what the drive holds (drives.cjs) */
  async function resources(id) {
    const { rows } = await page(detail(id), CARDS);
    return rows.map((r, i) => {
      const { size, tags } = fields(rules, r.text);
      return { path:'/' + id + '/' + r.key, name:clean(r.name || r.text.split('\n').find(Boolean)) || String(i + 1), dir:true, size, tags };
    });
  }
  async function reveal(id, resource) {
    const key = site.id + '\n' + id + '\n' + resource, hit = revealed.get(key);
    if (hit && Date.now() - hit.at < REVEAL_TTL) return hit;
    const found = await page(detail(id), REVEAL, { key:resource });
    const link = found.links[0];
    const all = fields(rules, found.text, site.archivePassword), own = link ? fields(rules, link.text) : {};
    const entry = { at:Date.now(), link, name:clean(found.name || found.text.split('\n').find(Boolean)) || id,
      code:link ? own.code : all.code, password:own.password || all.password, drive:link ? driveOf(link.href) : null };
    revealed.set(key, entry);
    if (revealed.size > 200) revealed.delete(revealed.keys().next().value);
    return entry;
  }
  /* the drive's files; a drive that cannot be read (expired share, a site change) is the share page itself */
  async function driveFiles(entry) {
    if (!entry.drive) return null;
    /* in name order, so part1 of a split archive comes before part2 (drives list them in upload order) */
    entry.files ??= (await entry.drive.files(browser, entry.code, signal).catch(() => null))
      ?.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric:true })) || null;
    return entry.files?.length ? entry.files : null;
  }
  async function contents(id, resource) {
    const entry = await reveal(id, resource), files = await driveFiles(entry), base = '/' + id + '/' + resource;
    if (files) return files.map((file, i) => ({ path:base + '/f' + i, name:clean(file.name) || entry.name, dir:false, size:file.size ?? null,
      kind:/\.(?:exe|msi)$/i.test(file.name) ? 'program' : FILE.test(file.name) ? 'archive' : 'drive' }));
    const host = entry.link ? new URL(entry.drive?.href || entry.link.href).hostname : new URL(await origin()).hostname;
    return [{ path:base + '/page', name:host, dir:false, size:null, kind:'page' }];
  }
  return {
    site:site.id, browser:true, singleFile:true,
    urlFor:key => onSite(live || root, detail(work(key).id)).href,
    async *list(key) {
      if (key === '/') { yield* works((await page(rules.list, LIST)).rows); return; }
      const { id, resource, item } = work(key);
      if (item != null) throw error('PATH');
      yield* resource != null ? await contents(id, resource) : await resources(id);
    },
    async *search(parent, query) {
      if (parent === '/') { yield* works((await page(rules.search.path, LIST, { query })).rows); return; }
      const needle = query.toLowerCase();
      const { id, resource, item } = work(parent);
      if (item != null) throw error('PATH');
      for (const row of resource != null ? await contents(id, resource) : await resources(id)) if (row.name.toLowerCase().includes(needle)) yield row;
    },
    async file() { throw error('FORMAT'); },
    /* the download itself (downloads.cjs viaBrowser). A file the drive hands out directly is downloaded by the hidden session, no
       window. Otherwise (the drive wants an account, a drive MeguLit does not read, no link at all) the share page or the resource
       page opens in the download window, and the download the user starts there is followed. */
    async fetch(key, { signal:stop, onProgress } = {}) {
      const { id, resource, item } = work(key);
      if (!resource) throw error('PATH');
      const entry = await reveal(id, resource);
      const files = item && item !== 'page' ? await driveFiles(entry) : null;
      const file = files?.[Number(item?.slice(1))];
      if (item && item !== 'page' && !file) throw error('MISSING');
      const name = file ? clean(file.name) || entry.name : entry.name;
      onProgress?.({ received:0, total:0, name });
      const direct = file && await entry.drive.url(browser, entry.code, file, stop).catch(() => null);
      const capture = direct ? await browser.fetchFile(direct, { signal:stop, onProgress })
        : await browser.download(entry.drive?.href || entry.link?.href || onSite(await origin(), detail(id)).href, { title:browser.text('download', name, entry.code), signal:stop, onProgress });
      return { file:capture.file, name:capture.name, password:entry.password };
    }
  };
}
/* a page of a site read by rules (a 聚合搜索 result, say), as the place the game library shows it: the site's connection
   address and the work's folder. null when the page is not one of those sites' works or their front page. */
function route(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  const site = require('../source-config.cjs').current.indexes.find(s => s.driver === 'browser' && s.hosts.includes(url.hostname));
  if (!site || url.protocol !== 'https:') return null;
  const rules = rulesOf(site), path = url.pathname.replace(/\/$/, '');
  const work = new RegExp(rules.work).exec(path);
  if (!work && path) return null;
  return { address:'https://' + site.hosts[0] + '/', name:site.hosts[0], hosts:site.hosts, path:work ? '/' + work[1] : '/' };
}
module.exports = { open, rulesOf, fields, route };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { openStore } = require('../../store.cjs');
const { importFiles } = require('../library.cjs');
const storage = require('./storage.cjs');
const { schedule } = require('../online.cjs');
const bookSite = require('./book-site.cjs');
const catalog = require('./website-catalog.cjs');
const builtin = require('./builtin-catalog.cjs');
const { browserPath, launchArgs, initializeProfile } = require('../../browser/profile.cjs');
const { interfaceLocale } = require('../../browser/titles.cjs');
const notes = require('../../resources/notes.cjs');

const settingsPath = root => path.join(root, 'data', 'config', 'novel-websites.json');
const sourceId = /^[a-f\d]{16}$/;
const watches = new Map();

function originSite(url, mode = 'system') {
  const key = mode === 'system' ? url : mode + ':' + url;
  return { id: createHash('sha256').update(key).digest('hex').slice(0, 16), name: new URL(url).hostname, url, mode };
}

function websiteUrl(raw) {
  let url;
  try { url = new URL(String(raw ?? '').trim()); }
  catch { throw Error('BOOK_SITE_INVALID_ORIGIN'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.href.length > 2048) {
    throw Error('BOOK_SITE_INVALID_ORIGIN');
  }
  return url.href;
}

function readSites(root) {
  try {
    const sites = JSON.parse(fs.readFileSync(settingsPath(root), 'utf8'));
    return Array.isArray(sites) ? sites.filter(site => sourceId.test(site?.id) && URL.canParse(site.url)) : [];
  } catch (error) {
    if (error.code !== 'ENOENT') return [];
    const { origin, alternate } = bookSite.readConfig(root);
    const saved = [...new Set([origin, alternate].filter(Boolean))].map(url => originSite(url));
    return saved.length ? saved : stock();
  }
}
/* 从没改过列表时默认有的两家正版书店；不算用户加的资源 */
const stock = () => [
  { ...originSite('https://bookwalker.jp/'), name:'BOOK☆WALKER' },
  { ...originSite('https://ebookjapan.yahoo.co.jp/'), name:'ebookjapan' }
];
/* 用户自己加的（「添加资源」的列表要的） */
const own = root => fs.existsSync(settingsPath(root)) ? readSites(root).filter(site => !stock().some(one => one.id === site.id)) : [];
/* 停用的、重复的、说好用系统浏览器开的、不放小说漫画的，小说这边不列也不搜 */
function usable(root, sites) {
  const view = notes.view(root), mine = new Set(own(root).map(site => site.id));
  return sites.filter(site => {
    if (!mine.has(site.id)) return true;
    const note = view.of(site.id);
    return notes.active(note) && note.open === 'app' && (!note.kinds.length || note.kinds.some(kind => ['novel', 'comic'].includes(kind)));
  });
}
function rename(root, id, name) {
  writeSites(root, readSites(root).map(site => site.id === id ? { ...site, name: String(name).slice(0, 60) } : site));
}

// The browser session for a protected catalog remains addressable after editing the website list.
function catalogSite(root, origin, mode, sites = readSites(root)) {
  return sites.find(site => new URL(site.url).href === origin + '/' && site.mode === mode) ||
    originSite(origin, mode);
}

function accessibleSites(root) {
  const sites = readSites(root);
  const config = bookSite.readConfig(root);
  for (const url of [config.origin, config.alternate].filter(Boolean)) {
    for (const proxy of bookSite.connectionRoutes(config, url)) {
      const site = catalogSite(root, url, proxy ? 'proxy' : 'direct', sites);
      if (!sites.some(entry => entry.id === site.id)) sites.push(site);
    }
  }
  return sites;
}

function writeSites(root, sites) {
  const file = settingsPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(sites));
  fs.renameSync(temp, file);
}

function save(root, request) {
  const sites = readSites(root);
  const url = websiteUrl(request.url);
  const existing = sites.find(site => site.id === request.id);
  if (request.id && !existing) throw Error('NOVEL_WEBSITE_NOT_FOUND');
  const mode = ['direct', 'proxy'].includes(request.mode) ? request.mode : 'system';
  if (mode === 'proxy' && !bookSite.readConfig(root).proxy) throw Error('BOOK_SITE_INVALID_PROXY');
  const name = String(request.name || '').trim().slice(0, 60) || new URL(url).hostname;
  const id = existing && new URL(existing.url).origin === new URL(url).origin ? existing.id : randomBytes(8).toString('hex');
  const next = { id, name, url, mode };
  if (existing) sites[sites.indexOf(existing)] = next;
  else sites.push(next);
  writeSites(root, sites);
  if (existing && existing.id !== id) notes.drop(root, existing.id);
  /* 从小说页加的照旧在 MeguLit 里打开 */
  notes.added(root, id, { open: request.open === 'system' ? 'system' : 'app' });
  return { sites: usable(root, sites), site: next };
}

function folders(root, id, route = '') {
  const base = path.join(root, 'cache', 'novel-websites', id);
  return { profile: path.join(base, 'browser' + route), incoming: path.join(base, 'downloads') };
}

function watchState(root) {
  let state = watches.get(root);
  if (!state) {
    state = { seen: new Map(), completed: new Map(), failed: new Map(), importing: null, timer: null, scanning: false };
    watches.set(root, state);
  }
  return state;
}

const supported = /\.(?:epub|pdf)$/i;
const inProgress = /\.(?:crdownload|part|tmp)$/i;

function entries(folder) {
  try { return fs.readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isFile()); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

async function scan(root, runtime) {
  const state = watchState(root);
  if (state.scanning || runtime?.stopped) return;
  state.scanning = true;
  try {
    for (const site of accessibleSites(root)) {
      if (runtime?.stopped) break;
      const { incoming } = folders(root, site.id);
      for (const entry of entries(incoming)) {
        if (!supported.test(entry.name) || runtime?.stopped) continue;
        const filename = path.join(incoming, entry.name);
        const stat = fs.lstatSync(filename,{throwIfNoEntry:false});
        if (!stat?.isFile() || !stat.size) continue;
        const key = `${stat.size}:${stat.mtimeMs}:${storage.settings(root).directory}`;
        const previous = state.seen.get(filename);
        const failure = state.failed.get(filename);
        state.seen.set(filename, key);
        if (previous !== key || (failure?.key === key && failure.retryAt > Date.now())) continue;
        let db;
        state.importing = site.id;
        try {
          db = openStore(root);
          const catalogue = catalog.catalogueFor(folders(root, site.id, routeFor(root, site)).profile);
          const result = await importFiles(root, db, [filename], { downloadDirectory: storage.directoryForDownload(root), catalogue });
          const book = result.imported[0] || result.skipped[0];
          if (!book) throw Error(result.failed[0]?.error || 'NOVEL_PARSE_FAILED');
          if (book.localPath !== filename) fs.unlinkSync(filename);
          state.seen.delete(filename);
          state.failed.delete(filename);
          state.completed.set(site.id, { bookId: book.id, at: Date.now() });
          if (result.imported.length) {
            try { schedule(root, runtime, [book.id]); } catch { /* The file is already in the shelf. */ }
          }
        } catch (error) {
          const transient = ['NOVEL_DOWNLOAD_DIRECTORY_UNAVAILABLE', 'NOVEL_DOWNLOAD_WRITE_FAILED'].includes(error.message);
          state.failed.set(filename, { key, id: site.id, code: error.message, retryAt: transient ? Date.now() + 5000 : Infinity });
        } finally {
          db?.close();
          state.importing = null;
        }
      }
    }
  } finally {
    state.scanning = false;
  }
}

function watch(root, runtime) {
  const state = watchState(root);
  if (!runtime || runtime.stopped || state.timer) return;
  state.timer = setInterval(() => {
    if (runtime.stopped) {
      clearInterval(state.timer);
      watches.delete(root);
      return;
    }
    void scan(root, runtime).catch(() => {});
  }, 1600);
  state.timer.unref();
}

function routeFor(root, site) {
  if (site.mode === 'direct') return '-direct';
  if (site.mode === 'proxy') return '-' + createHash('sha256').update(bookSite.readConfig(root).proxy).digest('hex').slice(0, 12);
  return '';
}

function browserOptions(root, site) {
  const { id } = site;
  const url = websiteUrl(site.url);
  const proxy = bookSite.readConfig(root).proxy;
  if (site.mode === 'proxy' && !proxy) throw Error('BOOK_SITE_INVALID_PROXY');
  // A running Chromium process reuses the profile's network flags. Route-specific profiles avoid stale proxy settings.
  const { profile, incoming } = folders(root, id, routeFor(root, site));
  const browser = browserPath();
  initializeProfile(profile, incoming);
  return { key: profile, binary: browser, args: launchArgs(profile, proxy, site.mode), url };
}

async function dispatch(request, ctx) {
  const { root, runtime, db } = ctx;
  const { operation, id } = request;
  if (operation === 'save') return save(root, request);
  if (operation === 'remove') {
    writeSites(root, readSites(root).filter(site => site.id !== id));
    notes.drop(root, id);
    return { sites: usable(root, readSites(root)) };
  }
  if (['browse', 'cover', 'download', 'page', 'fetch', 'authenticate', 'authStatus', 'session', 'logout'].includes(operation)) {
    const site = accessibleSites(root).find(item => item.id === id);
    if (!site) throw Error('NOVEL_WEBSITE_NOT_FOUND');
    const provider = builtin.providerFor(site.url);
    if (operation === 'browse' && provider) return { ...await builtin.discover(provider, request, ctx), website: null };
    const options = browserOptions(root, site);
    const proxy = site?.mode === 'proxy' ? bookSite.readConfig(root).proxy : '';
    options.titleVariants = (query, books) => bookSite.titleVariants(query, { root, runtime, db }, proxy, books);
    if (['fetch', 'download', 'authenticate'].includes(operation)) watch(root, runtime);
    return catalog.handle(options, { ...request, locale: interfaceLocale(root, request.locale) });
  }
  if (operation === 'status') {
    if (!accessibleSites(root).some(site => site.id === id)) throw Error('NOVEL_WEBSITE_NOT_FOUND');
    const state = watchState(root);
    const list = entries(folders(root, id).incoming);
    const incoming = folders(root, id).incoming;
    const failed = list.filter(entry => state.failed.has(path.join(incoming, entry.name))).length;
    const error = [...state.failed.values()].find(value => value.id === id)?.code;
    return { downloading: list.some(entry => inProgress.test(entry.name)), importing: state.importing === id,
      failed, error, last: state.completed.get(id) || null };
  }
  return { sites: resume(root, runtime) };
}

function resume(root, runtime) {
  const sites = usable(root, readSites(root));
  if (runtime && accessibleSites(root).some(site => fs.existsSync(folders(root, site.id).incoming))) watch(root, runtime);
  return sites;
}

module.exports = { dispatch, scan, resume, catalogSite, own, rename, save };

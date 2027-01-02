// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「添加资源」：游戏、小说、漫画、影视、有声书共用的一份列表。
   连接本身还在原来三处存着（remote-connections.cjs、novel-websites.json、本机清单），读它们、连它们、搜它们也都用原来的代码；
   这里只做四件事：认出地址是什么、交给对应的那一处存、把三处合成一份列表、记住用户给每条定的名字和开关（notes.cjs）。 */
const fs = require('node:fs');
const path = require('node:path');
const { SecretStore } = require('../../core/secrets.cjs');
const connections = require('../remote-connections.cjs');
const websites = require('../novel/source/websites.cjs');
const notes = require('./notes.cjs');
const address = require('./address.cjs');
const detect = require('./detect.cjs');
const search = require('./search.cjs');
const { fail } = address;

const LIST = 'list:', CHECK = 10000, MEDIA = ['jellyfin', 'emby', 'video-list', 'video-service'];
const where = id => id.startsWith(LIST) ? 'list' : /^[a-f\d]{16}$/.test(id) ? 'site' : 'saved';
/* 自己没有账号这回事的 */
const OPEN = ['website', 'link', 'video-list', 'video-service', 'smb'];
const originOf = at => /^https?:/i.test(at) ? new URL(at).origin : at.toLowerCase();
const books = kinds => kinds.some(kind => ['novel', 'comic'].includes(kind));
const told = error => /^(?:HOSTED|RESOURCE|VIDEO|BOOK_SITE|NOVEL)_[A-Z_]+$|^OPEN_FAILED$/.test(error?.message) ? error : connections.error('NETWORK');
const TYPED = { HOSTED_FORMAT: 1, HOSTED_RESPONSE: 1, HOSTED_ADDRESS: 1, HOSTED_WEBSITE: 1, VIDEO_SERVER_RESPONSE: 1, VIDEO_SERVICE_RESPONSE: 1, VIDEO_SERVICE_ADDRESS: 1, VIDEO_LIST_FORMAT: 1, VIDEO_SERVER_GONE: 1 };

class Resources {
  /* games：RemoteGames；video(request)：影视那边的服务；novel()：小说书库要的 { root, db, runtime } */
  constructor(root, { crypt, games, video, novel, openSystem } = {}) {
    Object.assign(this, { root, crypt, games, video, novel, openSystem: openSystem || (url => require('../../core/explorer.cjs').browse(url)) });
    this.queue = Promise.resolve();
    this.known = new Map();
  }
  /* 改东西的一件一件来：同时点两次也不会存出两条 */
  alone(work) { const done = this.queue.then(work); this.queue = done.catch(() => {}); return done; }

  /* ---------- 列表 ---------- */
  rows() {
    const view = notes.view(this.root), own = [
      ...connections.list(this.root, undefined, { every: true }).map(one => ({ id: one.id, name: one.name, type: one.protocol === 'video-dav' ? 'webdav' : one.protocol, protocol: one.protocol })),
      ...websites.own(this.root).map(one => ({ id: one.id, name: one.name, type: 'website', protocol: 'novel-site', url: one.url })),
      ...this.games.sites.visible({ every: true }).filter(one => !this.shop(one)).map(one => ({ id: LIST + one.id, name: one.name, type: 'website', protocol: 'list', url: one.url }))
    ];
    return own.map(one => ({ ...one, note: view.of(one.id) }));
  }
  /* 软件自带的正版商店按钮不是用户的资源 */
  shop(site) { return require('../remote-games/stores.json').sites.some(one => one.id === site.id && one.hosts[0] === site.hosts[0]); }
  kinds(row) {
    if (row.note.kinds.length) return row.note.kinds;
    return address.usual(row.protocol).length ? address.usual(row.protocol) : row.protocol === 'novel-site' ? ['novel'] : ['game'];
  }
  origin(row) { return row.protocol === 'list' ? 'config' : row.note.origin; }
  /* 还没算过摘要的（升级前就有的、外部写进来的）算一次，以后不用再解密。外部写进来的和用户自己的重了，留用户那条 */
  settle() {
    notes.begin(this.root);
    const rows = this.rows(), { salt } = notes.view(this.root), fresh = new Map();
    for (const row of rows) {
      if (row.note.key) continue;
      try { const config = row.url ? { address: row.url } : this.load(row.id); fresh.set(row.id, this.marks(salt, row.type, config)); this.known.set(row.id, config.address); this.stale = true; } catch { /* 解不开的照样列，能改名能删 */ }
    }
    const rank = row => ({ manual: 0, import: 1, earlier: 2, config: 3 })[this.origin(row)], first = new Map(), copies = new Map();
    for (const row of [...rows].sort((a, b) => rank(a) - rank(b) || a.note.added - b.note.added)) {
      const { key, account } = fresh.get(row.id) || row.note, whole = key && key + '|' + account;
      if (!whole) continue;
      if (!first.has(whole)) first.set(whole, row.id);
      else if (this.origin(row) === 'config') copies.set(row.id, first.get(whole));
    }
    if (fresh.size || rows.some(row => (copies.get(row.id) || '') !== row.note.copyOf)) notes.write(this.root, items => {
      for (const row of rows) {
        const mark = fresh.get(row.id), copyOf = copies.get(row.id) || '';
        if (!mark && copyOf === row.note.copyOf) continue;
        const note = Object.hasOwn(items, row.id) ? items[row.id] : items[row.id] = { origin: row.protocol === 'list' ? 'config' : row.note.origin, open: row.note.open };
        Object.assign(note, mark);
        if (copyOf) note.copyOf = copyOf; else delete note.copyOf;
      }
    });
    if (this.stale) this.addresses(rows);
    return this.rows().filter(row => !row.note.copyOf);
  }
  marks(salt, type, config) {
    let account = config.username || '';
    if (!account && config.secret) account = ['jellyfin', 'emby'].includes(type) ? 'device:' + (() => { try { return JSON.parse(config.secret).device; } catch { return ''; } })() : 'key:' + config.secret;
    return { key: address.keyOf(salt, type, config.address), account: address.accountOf(salt, account) };
  }
  load(id) { return connections.load(this.root, id, this.crypt); }
  /* 列表上要写地址。地址里可能有口令，所以和连接一样加密存：合在一份里，列一次只解一次密 */
  addresses(rows) {
    const mine = rows.filter(row => !row.url), dir = path.join(this.root, 'data', 'config', 'resources'), store = () => new SecretStore(dir, this.crypt, path.join(this.root, 'native', 'KeyVault.exe'));
    if (!this.opened) {
      this.opened = true;
      try { for (const [id, at] of Object.entries(JSON.parse(Object.fromEntries(store().entries()).addresses))) if (!this.known.has(id)) this.known.set(id, String(at)); } catch { /* 还没有，或者换了 Windows 账户 */ }
    }
    for (const row of mine) if (!this.known.has(row.id)) { try { this.known.set(row.id, this.load(row.id).address); this.stale = true; } catch { /* 解不开的不写地址 */ } }
    for (const id of this.known.keys()) if (!mine.some(row => row.id === id)) { this.known.delete(id); this.stale = true; }
    if (!this.stale) return;
    this.stale = false;
    try { fs.mkdirSync(dir, { recursive: true }); store().set('addresses', JSON.stringify(Object.fromEntries(this.known))); } catch { /* 下次再存 */ }
  }
  /* 写在列表上的：带口令的那一截不露出来 */
  place(row) {
    const at = row.url || this.known.get(row.id) || '';
    if (!/^https?:/i.test(at)) return at;
    const url = new URL(at);
    return connections.hasUrlCredential(url, row.type) ? url.origin + '/…' : url.pathname === '/' && !url.search ? url.origin : url.href;
  }
  shown(row) {
    return { id: row.id, name: row.note.name || row.name, type: row.type, kinds: this.kinds(row), origin: this.origin(row), disabled: row.note.disabled, login: row.note.login,
      open: row.type === 'website' ? row.note.open : '', fixed: row.protocol === 'list', address: this.place(row) };
  }
  list() { const rows = this.settle(); this.addresses(this.rows()); return { items: rows.sort((a, b) => b.note.added - a.note.added).map(row => this.shown(row)) }; }
  row(id) {
    const row = this.rows().find(one => one.id === id);
    if (!row) throw fail('GONE');
    return row;
  }

  /* ---------- 加一条 ---------- */
  async detect(request) {
    const found = await this.recognise(request);
    return { type: found.type, kinds: found.kinds || [], login: found.login === true, name: found.name || '' };
  }
  async recognise(request) {
    const input = this.input(request);
    if (!request.type || request.type === 'auto') {
      const found = await detect.auto(this.games, input);
      return { ...found, kinds: found.kinds || address.usual(found.type) };
    }
    if (![...address.TYPES, 'aggregate'].includes(request.type)) throw fail('TYPE');
    return { type: request.type, kinds: request.type === 'aggregate' ? ['game'] : address.usual(request.type), chosen: true, login: ['jellyfin', 'emby'].includes(request.type) && !input.secret };
  }
  input(request) {
    const username = String(request.username || '').trim(), secret = String(request.secret || '');
    return { address: address.typed(request.address), username, secret, auth: username ? 'basic' : secret ? 'key' : 'none', allowHttp: request.allowHttp === true };
  }
  /* 已经有一样的就不再加；停用着的顺手打开。换了密码的走 login() */
  twin(type, input) {
    const { salt } = notes.view(this.root), key = address.keyOf(salt, type, input.address), account = address.accountOf(salt, input.username);
    return this.settle().find(row => row.note.key === key && (!account || !row.note.account || row.note.account === account || ['jellyfin', 'emby'].includes(type) && !input.username));
  }
  async save(request, { replace = '' } = {}) {
    const input = this.input(request), found = await this.recognise(request), { type } = found;
    if (found.login) throw fail('LOGIN');
    const kinds = notes.KINDS.filter(kind => (request.kinds || []).includes(kind));
    let chosen = kinds.length ? kinds : found.kinds;
    const twin = !replace && this.twin(type, input);
    if (twin && !kinds.length) chosen = this.kinds(twin);
    /* 网页和文件服务器看不出里面放的是什么 */
    if (!chosen.length) throw fail('KIND');
    if (twin && !(input.secret && !['website', 'link'].includes(type))) {
      if (twin.note.disabled) notes.update(this.root, twin.id, { disabled: false });
      return { id: twin.id, already: true, item: this.shown(this.row(twin.id)) };
    }
    const id = await this.store(type, { ...input, name: String(request.name || '').trim().slice(0, 100) || found.name || '', locale: request.locale, config: found.config, chosen: found.chosen }, chosen, replace || twin?.id || '');
    const open = request.open === 'app' ? 'app' : 'system';
    this.known.delete(id);
    notes.added(this.root, id, { kinds: chosen, ...(twin || replace ? {} : { open }), key: '', account: '' });
    search.drop(this.root, id);
    this.settle();
    return { id, already: false, type, item: this.shown(this.row(id)) };
  }
  /* 交给各自原来的地方存，返回编号 */
  async store(type, input, kinds, replace) {
    try {
      /* 聚合搜索：同意过本机清单说明才连，只能有一个 */
      if (type === 'aggregate') { const saved = await this.games.handle({ operation: 'save', protocol: type, address: input.address, name: input.name, auth: 'none', locale: input.locale }); this.games.resetAggregate(); return saved.id; }
      if (MEDIA.includes(type)) {
        const saved = await this.video({ action: 'video_servers', operation: 'connect', protocol: type, address: input.address, username: input.username, password: input.secret, allowHttp: input.allowHttp, replace });
        if (input.name && !replace) connections.rename(this.root, saved.id, input.name);
        return saved.id;
      }
      /* 放小说漫画的网站归小说那边管：它会在站里找书、记住登录。它只收 https */
      if (type === 'website' && books(kinds) && /^https:/.test(input.address) && !replace) return websites.save(this.root, { url: input.address, name: input.name }).site.id;
      let config = input.config;
      const request = { protocol: type, address: input.address, auth: type === 'website' ? 'none' : input.auth, username: type === 'website' ? '' : input.username, secret: type === 'website' ? '' : input.secret, allowHttp: input.allowHttp, locale: input.locale };
      if (connections.books.includes(type)) { const novel = this.novel(); await require('../novel/hosted/index.cjs').dispatch({ ...request, operation: 'test' }, { ...novel, root: this.root, crypt: this.crypt }); }
      else if (!config && !['website', 'link'].includes(type)) config = await detect.files(this.games, type, request);
      const base = config ? { ...config } : request, before = replace && connections.list(this.root, undefined, { every: true }).find(one => one.id === replace)?.name;
      /* 本机清单认得的网站用网址当名字，网盘那边照名字找它 */
      const name = type === 'site-index' ? new URL(config.address).hostname : before || input.name || (connections.books.includes(type) ? new URL(input.address).hostname : '');
      return connections.save(this.root, connections.settings({ ...base, name, locale: input.locale }), this.crypt, replace).id;
    } catch (error) {
      if (input.chosen && TYPED[error.message]) throw fail('NOT_MATCHED');
      throw error;
    }
  }

  /* ---------- 改一条 ---------- */
  async update(request) {
    let row = this.row(request.id);
    const patch = {}, kinds = Array.isArray(request.kinds) ? notes.KINDS.filter(kind => request.kinds.includes(kind)) : null;
    if (kinds && !kinds.length) throw fail('KIND');
    /* 地址和连接方式先换，换不成就什么都不改 */
    const type = request.type && request.type !== 'auto' ? request.type : row.type, at = typeof request.address === 'string' ? address.typed(request.address) : '';
    if (type !== row.type || at) row = this.row(await this.move(row, type, at, kinds || this.kinds(row), request.allowHttp === true));
    if (typeof request.name === 'string' && request.name.trim()) {
      const name = request.name.trim().slice(0, 100);
      if (where(row.id) === 'saved' && row.type !== 'site-index') connections.rename(this.root, row.id, name);
      else if (where(row.id) === 'site') websites.rename(this.root, row.id, name);
      patch.name = name;
    }
    if (kinds) patch.kinds = kinds;
    if (['system', 'app'].includes(request.open)) patch.open = request.open;
    if (typeof request.disabled === 'boolean') patch.disabled = request.disabled;
    if (Object.keys(patch).length) {
      notes.update(this.root, row.id, { origin: this.origin(row), open: row.note.open, ...patch });
      if (patch.disabled || patch.kinds) await this.release(row);
    }
    return { item: this.shown(this.row(row.id)) };
  }
  /* 换地址或连接方式：先按新的连上，连不上原来那条不动。返回编号（可能换了） */
  async move(row, type, at, kinds, allowHttp) {
    if (row.protocol === 'list' || row.type === 'aggregate') { if (type === row.type && at === address.typed(row.url || this.load(row.id).address)) return row.id; throw fail('FIXED'); }
    const old = row.url ? { address: row.url } : this.load(row.id), to = at || old.address, same = type === row.type, media = ['jellyfin', 'emby'];
    if (same && to === address.typed(old.address)) return row.id;
    if (![...address.TYPES, 'site-index'].includes(type)) throw fail('TYPE');
    if (!same && (media.includes(type) || media.includes(row.type))) throw fail('LOGIN');
    const key = address.keyOf(notes.view(this.root).salt, type, to), { account, name, origin, open, disabled } = row.note;
    if (this.settle().some(one => one.id !== row.id && one.note.key === key && (!one.note.account || !account || one.note.account === account))) throw fail('HAVE');
    const away = originOf(to) !== originOf(old.address), stays = where(row.id) === 'saved' && !(type === 'website' && books(kinds));
    let id;
    if (stays && (media.includes(type) || away && old.secret && !OPEN.includes(type))) {
      /* 换了服务器，原来的账号不发过去，等用户重新登录 */
      id = connections.save(this.root, { protocol: type, address: to, auth: 'none', name: row.name }, this.crypt, row.id).id;
      notes.added(this.root, id, { kinds, login: true });
    } else if (where(row.id) === 'site' && type === 'website' && books(kinds) && /^https:/.test(to)) {
      id = websites.save(this.root, { id: row.id, url: to, name: row.name, mode: websites.own(this.root).find(one => one.id === row.id)?.mode, open }).site.id;
    } else {
      const login = away ? {} : { username: old.username, secret: old.secret, allowHttp: old.allowHttp };
      ({ id } = await this.save({ type: type === 'site-index' ? 'website' : type, address: to, ...login, ...(allowHttp ? { allowHttp } : {}), kinds, name: this.shown(row).name }, { replace: stays ? row.id : '' }));
      if (id !== row.id) await this.remove(row.id);
    }
    this.known.delete(id);
    notes.update(this.root, id, { name, origin, open, disabled, kinds, key: '', account: '' });
    if (id === row.id) await this.release(this.row(id));
    this.settle();
    return id;
  }
  /* 导入的要登录、或者密码改了 */
  async login(request) {
    const row = this.row(request.id);
    if (where(row.id) !== 'saved') throw fail('FIXED');
    const { address: at, allowHttp } = this.load(row.id);
    await this.save({ type: row.type === 'site-index' ? 'website' : row.type, address: at, username: request.username, secret: request.secret, allowHttp: request.allowHttp === true || allowHttp, kinds: this.kinds(row) }, { replace: row.id });
    await this.release(this.row(row.id));
    return { item: this.shown(this.row(row.id)) };
  }
  /* 正在用它的都停下、忘掉记着的登录 */
  async release(row) {
    search.drop(this.root, row.id);
    if (where(row.id) !== 'saved') return;
    await this.games.release(row.id);
    const novel = this.novel?.();
    if (novel) require('../novel/hosted/index.cjs').release({ ...novel, root: this.root }, row.id);
    if (connections.videos.includes(row.protocol) || this.kinds(row).includes('video')) await this.video({ action: 'video_servers', operation: 'forget', id: row.id });
  }
  async remove(id) {
    const row = this.row(id);
    if (row.protocol === 'list') this.games.sites.hide(id.slice(LIST.length));
    else if (where(id) === 'site') await websites.dispatch({ operation: 'remove', id }, { root: this.root });
    else { await this.release(row); connections.remove(this.root, id); if (row.type === 'aggregate') this.games.resetAggregate(); }
    notes.drop(this.root, id);
  }
  async bulk({ ids, does }) {
    if (!Array.isArray(ids) || !['remove', 'disable', 'enable'].includes(does)) throw fail('GONE');
    const failed = [];
    for (const id of new Set(ids.map(String))) {
      try { if (does === 'remove') await this.remove(id); else await this.update({ id, disabled: does === 'disable' }); } catch { failed.push(id); }
    }
    return { ...this.list(), failed };
  }

  /* 现在连不连得上：各自用原来的路列第一页，连不上就抛出原因。网页不去碰 */
  async check({ id }) {
    const row = this.row(id);
    if (!notes.active(row.note)) throw fail('OFF');
    if (['website', 'site-index', 'aggregate'].includes(row.type)) return { ok: true };
    const signal = AbortSignal.timeout(CHECK), late = new Promise((_, no) => signal.addEventListener('abort', () => no(connections.error('NETWORK')), { once: true }));
    await Promise.race([this.knock(row, signal), late]);
    return { ok: true };
  }
  async knock(row, signal) {
    if (MEDIA.includes(row.type)) return this.video({ action: 'video_browse', connection: row.id, retry: true });
    if (connections.books.includes(row.type)) return require('../novel/hosted/index.cjs').dispatch({ operation: 'browse', libraryId: row.id }, { ...this.novel(), root: this.root, crypt: this.crypt });
    const config = this.load(row.id);
    /* 关着的共享文件夹会让系统等上半分钟，先看那台机器在不在 */
    if (row.type === 'smb') return new Promise((yes, no) => {
      const socket = require('node:net').connect({ host: config.address.split('\\')[2], port: 445, signal });
      socket.once('connect', () => { socket.destroy(); yes(); }).once('error', () => no(connections.error('NETWORK')));
    });
    const source = await this.games.open(config.protocol === 'video-dav' ? { ...config, protocol: 'webdav' } : config, signal);
    for await (const one of source.list('/')) { void one; break; }
  }

  /* ---------- 打开 ---------- */
  /* page：这条资源里的某个文件；不给就是资源自己 */
  async open({ id, path: file }) {
    const row = this.row(id);
    if (!notes.active(row.note)) throw fail('OFF');
    if (file) return this.openFile(row, file);
    if (row.type !== 'website') throw fail('GONE');
    const url = address.web(row.url || this.load(id).address);
    if (row.note.open !== 'app') { await this.openSystem(url); return { opened: 'system' }; }
    if (where(id) === 'site') return { opened: 'novel', site: { id, name: this.shown(row).name, url } };
    await this.games.sites.open(url);
    return { opened: 'app' };
  }
  /* 有声书交给系统里的播放器或浏览器，视频交给影视那边 */
  async openFile(row, file) {
    const kind = address.kindOf(file), config = { ...this.load(row.id) };
    if (!['video', 'audiobook'].includes(kind)) throw fail('GONE');
    const { remotePath, relativeURL } = require('../remote-games/paths.cjs'), at = remotePath(file);
    if (config.protocol === 'smb') {
      const target = config.address.replace(/\\+$/, '') + at.replaceAll('/', '\\');
      if (kind === 'video') return { video: (await this.video({ action: 'video_open_local', path: target })).id };
      await require('../../core/explorer.cjs').open(target);
      return { opened: 'system' };
    }
    if (kind === 'video' && ['webdav', 'video-dav'].includes(config.protocol)) return { video: (await this.video({ action: 'video_add', connection: row.id, id: at.slice(1).split('/').map(encodeURIComponent).join('/') })).id };
    let url = config.protocol === 'link' ? config.address : relativeURL(config.address, at).href;
    if (config.protocol === 'alist') {
      const source = await this.games.open(config, AbortSignal.timeout(20000));
      ({ url } = await source.file({ path: at, name: at.split('/').pop(), dir: false }));
    }
    url = address.web(url);
    if (kind === 'video') {
      /* 视频链接那边把整条地址存进加密存储，账号跟着放进去；明文传的外网地址不带账号 */
      if (config.protocol !== 'alist' && config.auth === 'basic') {
        const whole = new URL(url);
        if (whole.protocol === 'http:' && !config.allowHttp && !address.home(whole.hostname)) throw connections.error('INSECURE');
        whole.username = encodeURIComponent(config.username); whole.password = encodeURIComponent(config.secret);
        url = whole.href;
      }
      return { video: (await this.video({ action: 'video_open_link', url, title: at.split('/').pop().replace(/\.[^.]+$/, '') })).id };
    }
    await this.openSystem(url);
    return { opened: 'system' };
  }

  /* ---------- 搜索 ---------- */
  /* 要搜的资源。小说漫画和本机清单那两边各有自己的搜索，这里不重复搜 */
  sources() {
    const asks = row => MEDIA.includes(row.type) || ['alist', 'webdav', 'smb', 'http-index', 'link'].includes(row.type) && this.kinds(row).some(kind => !['novel', 'comic'].includes(kind));
    const rows = this.settle();
    this.addresses(this.rows());
    return { sources: rows.filter(row => notes.active(row.note) && asks(row)).map(row => ({ id: row.id, name: this.shown(row).name, type: row.type, kinds: this.kinds(row) })) };
  }
  async search({ id, query, cursor = 0 }) {
    const row = this.row(id), words = search.wordsOf(query), kinds = this.kinds(row);
    if (!notes.active(row.note)) throw fail('OFF');
    if (!words.length) return { items: [], next: null };
    if (MEDIA.includes(row.type)) {
      const page = await this.video({ action: 'video_browse', connection: id, query: String(query).slice(0, 200), view: 'resources' });
      return { items: page.items.filter(one => one.kind !== 'folder').slice(0, 30).map(one => ({ kind: 'video', name: one.title, video: one.id })), next: null };
    }
    const leaf = at => at.slice(at.lastIndexOf('/') + 1), hit = at => words.every(word => search.fold(at).includes(word));
    /* 只放游戏的，一个文件夹就是一部；什么都放的分不清文件夹里是什么，只认里面的文件 */
    const folders = kinds.length === 1 && kinds[0] === 'game', under = folders ? ['video', 'audiobook'] : ['game', 'video', 'audiobook'];
    const item = ([at, dir]) => {
      if (dir && !folders) return null;
      const name = leaf(at), kind = dir ? 'game' : address.kindOf(name);
      if (!kinds.includes(kind)) return null;
      /* 一部片子常常文件夹才写着片名 */
      return hit(name) || under.includes(kind) && hit(at.split('/').slice(-2).join('')) ? { kind, name, path: at, dir: !!dir } : null;
    };
    if (row.type === 'link') {
      const at = this.known.get(id) || this.load(id).address, title = this.shown(row).name, kind = kinds[0];
      const source = await this.games.open({ protocol: 'link', address: at, auth: 'none' });
      for await (const file of source.list('/')) return { items: hit(title + file.name) ? [{ kind, name: title, path: file.path, dir: false }] : [], next: null };
    }
    const load = signal => { const config = this.load(id); return this.games.open(config.protocol === 'video-dav' ? { ...config, protocol: 'webdav' } : config, signal); };
    if (row.type === 'alist' && !cursor) {
      const source = await load(AbortSignal.timeout(20000)), rows = [];
      try {
        for await (const one of source.search('/', String(query).slice(0, 200))) { const found = item([one.path, one.dir ? 1 : 0]); if (found) rows.push(found); if (rows.length >= 60) break; }
        return { items: rows, next: null };
      } catch (error) { if (error.message !== 'HOSTED_NOINDEX') throw error; }
    }
    const page = await search.search(this.root, id, load, one => item(one) !== null, cursor);
    return { items: page.rows.map(item), next: page.next };
  }

  /* ---------- 导入导出 ---------- */
  export() {
    const items = [], left = { local: 0, secret: 0, unread: 0 };
    for (const row of this.settle()) {
      let config;
      try { config = row.url ? { address: row.url, auth: 'none' } : this.load(row.id); } catch { left.unread++; continue; }
      if (!/^https?:/i.test(config.address)) { left.local++; continue; }
      if (row.type === 'aggregate') { left.local++; continue; }
      const type = row.type === 'site-index' ? 'website' : row.type;
      /* 地址本身带着口令的不写出去 */
      if (connections.hasUrlCredential(new URL(config.address), type)) { left.secret++; continue; }
      const one = this.shown(row);
      items.push({ name: one.name, address: config.address, type, kinds: one.kinds, ...(type === 'website' ? { open: one.open } : {}), ...(config.auth !== 'none' || one.login ? { account: true } : {}), ...(one.disabled ? { disabled: true } : {}) });
    }
    return { text: JSON.stringify({ megulitResources: address.FORMAT, items }, null, 2) + '\n', count: items.length, left };
  }
  /* 每条怎么办：add 会加、have 已经有了、bad 用不了（problem 说为什么） */
  preview(text) {
    const rows = address.parse(text), { salt } = (notes.begin(this.root), notes.view(this.root)), have = new Set(this.settle().map(row => row.note.key));
    return rows.map(row => {
      if (row.problem) return { ...row, does: 'bad' };
      const key = address.keyOf(salt, row.type, row.address), does = have.has(key) ? 'have' : 'add';
      have.add(key);
      return { ...row, does };
    });
  }
  async import(text) {
    /* 预览以后列表可能变过，写之前按现在的再算一遍 */
    const rows = this.preview(text).filter(row => row.does === 'add'), ids = [];
    let failed = 0;
    for (const row of rows) {
      try {
        const site = row.type === 'website' && books(row.kinds) && /^https:/.test(row.address);
        const id = site ? websites.save(this.root, { url: row.address, name: row.name }).site.id : connections.save(this.root, { protocol: row.type, address: row.address, auth: 'none', name: row.name }, this.crypt).id;
        notes.added(this.root, id, { origin: 'import', name: row.name, kinds: row.kinds, open: row.open, disabled: row.disabled, login: row.login, added: Date.now() });
        ids.push(id);
      } catch { failed++; }
      await new Promise(setImmediate);
    }
    return { ...this.list(), added: ids.length, failed };
  }

  async handle(request) {
    try {
      switch (request.operation || 'list') {
        case 'list': return this.list();
        case 'detect': return await this.detect(request);
        case 'save': return await this.alone(() => this.save(request));
        case 'update': return await this.alone(() => this.update(request));
        case 'login': return await this.alone(() => this.login(request));
        case 'address': { const row = this.row(request.id); return { address: row.url || this.load(row.id).address }; }
        case 'bulk': return await this.alone(() => this.bulk(request));
        case 'check': return await this.check(request);
        case 'open': return await this.open(request);
        case 'sources': return this.sources();
        case 'search': return await this.search(request);
        case 'export': return this.export();
        case 'preview': return { items: this.preview(request.text) };
        case 'import': return await this.alone(() => this.import(request.text));
        default: throw fail('GONE');
      }
    } catch (error) { throw told(error); }
  }
}
module.exports = { Resources };

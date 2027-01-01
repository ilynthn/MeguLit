// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { randomUUID } = require('node:crypto');
const connections = require('../remote-connections.cjs');
const notes = require('../resources/notes.cjs');
const { provider, browse } = require('./providers.cjs');
const volumes=require('./volumes.cjs');
const { Downloads } = require('./downloads.cjs');
const { archive, remotePath } = require('./paths.cjs');
const { Sites } = require('./sites.cjs');
const { SiteBrowser } = require('../browser/site-browser.cjs');

class RemoteGames {
  constructor(root, { crypt, onAdded, open = provider, openSite, combinedSearch, browser } = {}) {
    this.root = root; this.crypt = crypt; this.open = open; this.pages = new Map(); this.combinedSearch = combinedSearch;
    this.sources = require('../source-config.cjs').current;
    /* the built-in browser every list entry opens in (site-browser.cjs): never the system browser */
    this.browser = browser || new SiteBrowser(root, { folder:() => require('node:path').join(this.downloads.destination, '.megulit-browser'),
      onCapture:capture => this.downloads.adopt(capture), locale:() => this.locale || 'zh', fail:connections.error });
    this.sites = new Sites(root, { open:openSite || (url => this.browser.browse(url)) });
    this.downloads = new Downloads(root, (id, signal) => this.open(this.config(id), signal), onAdded, { follow:(capture, options) => this.browser.follow(capture, options),
      siteOf:id => { if (id === 'browser') return 'browser'; const c = this.config(id); return c.protocol === 'smb' ? 'smb' : c.address || c.protocol; } });
  }
  authorize(config) {
    if (config.protocol === 'site-index' && this.sites?.accepted() !== true) throw connections.error('CONSENT');
    // not saved with the connection: the session a browser-read site (site-rules.cjs) is read through
    if (config.protocol === 'site-index') Object.defineProperty(config, 'browser', { value:this.browser, enumerable:false, configurable:true });
    return config;
  }
  config(id) {
    if (!notes.active(notes.view(this.root).of(id))) throw connections.error('LIBRARY');
    const config = connections.load(this.root,id,this.crypt);
    /* 影视那边加的 WebDAV，用户说里面也有游戏 */
    if (config.protocol === 'video-dav') config.protocol = 'webdav';
    if (!connections.games.includes(config.protocol)) throw connections.error('LIBRARY');
    return this.authorize(config);
  }
  async page(request) {
    for (const [id, page] of this.pages) if (Date.now() - page.at > 600000 && !page.busy) this.pages.delete(id);
    const id = request.cursor || randomUUID();
    let page = this.pages.get(id);
    if (!page) {
      if (request.cursor) throw connections.error('EXPIRED');
      const parent = remotePath(request.path || '/'), query = String(request.query || '').trim().slice(0,300);
      const config = this.config(request.libraryId);
      if (['website','aggregate'].includes(config.protocol)) throw connections.error('ADDRESS');
      const source = await this.open(config);
      page = { site:!!source.site, libraryId:request.libraryId, rows:browse(source,parent,query), at:Date.now() };
      if (this.pages.size >= 50) this.pages.delete(this.pages.keys().next().value);
      this.pages.set(id,page);
    }
    if (page.libraryId !== request.libraryId || page.busy) throw connections.error('EXPIRED');
    if (page.site && !this.sites?.accepted()) throw connections.error('CONSENT');
    page.busy = true;
    try {
      const items = [];
      let directories = 0;
      while (items.length < 100 && directories < 8) {
        const row = await page.rows.next();
        if (row.done) { this.pages.delete(id); return { items, cursor:null }; }
        if (!row.value) { directories++; continue; }
        if (!volumes.visible(row.value)) continue;
        const { path,name,dir,size,time,tags,kind } = row.value;
        const job=this.downloads.existing(request.libraryId,path);
        items.push({ path,name,dir,size,...(tags?.length?{tags}:{}),...(job?{downloadStatus:job.status,gameId:job.gameId}:{}),modified:time ?? null,kind:dir ? 'folder' : kind || (archive(name) ? 'archive' : /\.exe$/i.test(name) ? 'program' : 'file') });
      }
      page.at = Date.now();
      return { items, cursor:id };
    } catch (e) { this.pages.delete(id); throw e; }
    finally { page.busy = false; }
  }
  /* 重新下载 (2026-12-19 店主): a game whose files are gone, downloaded through MeguLit, whose program sat in the folder that download
     made, and whose source connection is still there. check:true only answers whether the button applies */
  redownload(gameId, check) {
    const id = String(gameId || ''), origin = this.downloads.origin(id);
    let exe = '';
    if (origin) { const db = require('../store.cjs').openStore(this.root); try { exe = db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(id)?.executable || ''; } finally { db.close(); } }
    const path = require('node:path'), inside = exe && origin && (rel => rel && !rel.startsWith('..') && !path.isAbsolute(rel))(path.relative(origin.final, exe));
    const known = !!inside && !require('node:fs').existsSync(exe) && connections.list(this.root, connections.games).some(l => l.id === origin.source);
    if (check) return { possible:known };
    if (!known) throw connections.error('MISSING');
    return { job:this.downloads.redownload(id,exe) };
  }
  resetAggregate() {
    if (this.aggregate) for (const id of this.aggregate.sessions.keys()) this.aggregate.cancel(id);
    this.aggregate = null;
  }
  /* 这条连接要删、停用或改地址了：停下它的下载，丢掉翻到一半的目录 */
  async release(libraryId) {
    for (const job of this.downloads.jobs.filter(j => j.source === libraryId && !['done','unrecognized'].includes(j.status))) {
      if (this.downloads.running?.j === job || job.status === 'queued') await this.downloads.action(job.id,'pause');
    }
    for (const [id,page] of this.pages) if (page.libraryId === libraryId) this.pages.delete(id);
  }
  libraries() {
    const libraries = connections.list(this.root,connections.games);
    for (const entry of libraries) {
      if (entry.protocol !== 'site-index') continue;
      if (!this.sources.indexes.length) entry.protocol='website';
      else if (!connections.siteSupported('https://'+entry.name+'/')) {
        try { entry.protocol=connections.load(this.root,entry.id,this.crypt).protocol; } catch {}
      }
    }
    return libraries;
  }
  async handle(request) {
    const { operation = 'list', libraryId } = request;
    if (['zh','en','ja'].includes(request.locale)) this.locale = request.locale;
    try {
      if (operation === 'list') return {libraries:this.libraries()};
      if (operation === 'groups') {
        const books = require('node:fs').existsSync(require('node:path').join(__dirname,'../novel/hosted/index.cjs'));
        return { groups:books ? ['books','games'] : ['games'] };
      }
      if (operation==='cancel') return await this.downloads.action(request.id,'cancel');
      if (operation === 'local_archive') return this.downloads.local(request.path,request.password,request.site);
      if (operation === 'select_exe') return await this.downloads.select(request.id,request.executable);
      if (operation === 'state') return this.downloads.state();
      if (operation === 'redownload') return this.redownload(request.gameId, request.check === true);
      if (operation === 'hide_site') return this.sites.hide(request.site);
      if (operation === 'set_sources') return require('../source-config.cjs').save(this.root, request.text);
      if (operation === 'sites') {
        const configured = !!(this.combinedSearch || this.sources.search || connections.list(this.root,['aggregate']).length);
        return { ...this.sites.state(), configured };
      }
      if (operation === 'sites_consent') {
        if (!request.accepted) this.resetAggregate();
        return this.sites.consent(request.accepted);
      }
      if (operation === 'open_website') {
        const config = this.config(libraryId);
        if (config.protocol !== 'website') throw connections.error('LIBRARY');
        if (!this.sites.accepted()) throw connections.error('CONSENT');
        await this.sites.open(config.address);
        return { opened:true };
      }
      if (operation === 'site_open') return await this.sites.launch(request.site, request.host);
      /* 聚合搜索 results and the like: one page of a third-party site, in the same built-in window */
      if (operation === 'site_page') return await this.sites.page(request.url, { nativeOnly:request.nativeOnly === true });
      if (operation === 'destination') return this.downloads.setDestination(request.directory);
      if (operation === 'move') return this.downloads.move(request.id,request.to);
      if (['pause','resume','dismiss'].includes(operation)) return await this.downloads.action(request.id,operation,request.password);
      if (operation === 'test' || operation === 'save') {
        const config=await require('./detect.cjs').detect(this,request);
        if (operation==='save' && config.protocol==='aggregate' && connections.list(this.root,['aggregate'],{every:true}).length) throw connections.error('DUPLICATE');
        return operation==='save'?connections.save(this.root,config,this.crypt):{connected:true,protocol:config.protocol};
      }
      if (operation==='search') return await require('./search.cjs').search(this,request);
      if (/^aggregate_(search|cancel|download|fetch)$/.test(operation)) return await require('./aggregate.cjs').handle(this,request);
      if (operation==='detail') return await require('./search.cjs').detail(this,libraryId,request.path);
      if (operation === 'browse') return await this.page(request);
      const config = operation==='remove'?connections.load(this.root,libraryId,this.crypt):this.config(libraryId);
      if (!connections.games.includes(config.protocol)) throw connections.error('LIBRARY');
      if (operation !== 'remove' && ['website','aggregate'].includes(config.protocol)) throw connections.error('ADDRESS');
      if (operation === 'http_origin' && config.protocol !== 'smb') return { origin:new URL(config.address).origin };
      if (operation === 'allow_http') {
        connections.allowHttp(this.root,libraryId,request.origin,this.crypt);
        return { allowed:true };
      }
      if (operation === 'install' && request.confirmed!==true) throw connections.error('CONSENT');
      if (operation==='install' && config.protocol==='site-index' && /^\/\d+$/.test(request.path)) {
        const info=await require('./search.cjs').detail(this,libraryId,request.path);
        if (info.files.length!==1) throw connections.error('FORMAT');
        return this.downloads.start(libraryId,info.files[0].path,{install:true,password:request.password,cover:request.cover||info.cover,work:request.work||info.title});
      }
      if (operation === 'download'||operation==='install') return this.downloads.start(libraryId,request.path,{password:request.password,install:operation==='install'||config.protocol==='site-index',cover:request.cover,work:request.work});
      if (operation === 'remove') {
        await this.release(libraryId);
        connections.remove(this.root,libraryId);
        if (config.protocol==='aggregate') this.resetAggregate(); return { removed:true };
      }
      throw connections.error('FORMAT');
    } catch (e) { throw /^HOSTED_[A-Z]+$/.test(e.message) ? e : connections.error('NETWORK'); }
  }
}
module.exports = { RemoteGames };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { randomUUID } = require('node:crypto');
const connections = require('../remote-connections.cjs');
const { provider, browse } = require('./providers.cjs');
const { Downloads } = require('./downloads.cjs');
const { archive, remotePath } = require('./paths.cjs');
const { Sites } = require('./sites.cjs');

class RemoteGames {
  constructor(root, { crypt, onAdded, open = provider, openSite } = {}) {
    this.root = root; this.crypt = crypt; this.open = open; this.pages = new Map();
    this.sites = new Sites(root, openSite ? { open:openSite } : {});
    this.downloads = new Downloads(root, (id, signal) => this.open(this.config(id), signal), onAdded);
  }
  config(id) {
    const config = connections.load(this.root,id,this.crypt);
    if (!connections.games.includes(config.protocol)) throw connections.error('LIBRARY');
    return config;
  }
  async page(request) {
    for (const [id, page] of this.pages) if (Date.now() - page.at > 600000 && !page.busy) this.pages.delete(id);
    const id = request.cursor || randomUUID();
    let page = this.pages.get(id);
    if (!page) {
      if (request.cursor) throw connections.error('EXPIRED');
      const parent = remotePath(request.path || '/'), query = String(request.query || '').trim().slice(0,300);
      const source = await this.open(this.config(request.libraryId));
      page = { libraryId:request.libraryId, rows:browse(source,parent,query), at:Date.now() };
      if (this.pages.size >= 50) this.pages.delete(this.pages.keys().next().value);
      this.pages.set(id,page);
    }
    if (page.libraryId !== request.libraryId || page.busy) throw connections.error('EXPIRED');
    page.busy = true;
    try {
      const items = [];
      let directories = 0;
      while (items.length < 100 && directories < 8) {
        const row = await page.rows.next();
        if (row.done) { this.pages.delete(id); return { items, cursor:null }; }
        if (!row.value) { directories++; continue; }
        const { path,name,dir,size,time } = row.value;
        items.push({ path,name,dir,size,modified:time ?? null,kind:dir ? 'folder' : archive(name) ? 'archive' : /\.exe$/i.test(name) ? 'program' : 'file' });
      }
      page.at = Date.now();
      return { items, cursor:id };
    } catch (e) { this.pages.delete(id); throw e; }
    finally { page.busy = false; }
  }
  async handle(request) {
    const { operation = 'list', libraryId } = request;
    try {
      if (operation === 'list') return { libraries:connections.list(this.root,connections.games) };
      if (operation === 'groups') {
        const books = require('node:fs').existsSync(require('node:path').join(__dirname,'../novel/hosted/index.cjs'));
        return { groups:books ? ['books','games'] : ['games'] };
      }
      if (operation === 'state') return this.downloads.state();
      if (operation === 'sites') return this.sites.state();
      if (operation === 'sites_consent') return this.sites.consent(request.accepted);
      if (operation === 'site_open') return this.sites.launch(request.site, request.host);
      if (operation === 'destination') return this.downloads.setDestination(request.directory);
      if (['pause','resume','dismiss'].includes(operation)) return await this.downloads.action(request.id,operation);
      if (operation === 'test' || operation === 'save') {
        if (!connections.games.includes(request.protocol)) throw connections.error('ADDRESS');
        const config = connections.settings(request), source = await this.open(config);
        for await (const row of source.list('/')) break; // An accessible empty directory is also a successful test.
        return operation === 'save' ? connections.save(this.root,config,this.crypt) : { connected:true };
      }
      if (operation === 'browse') return await this.page(request);
      const config = this.config(libraryId);
      if (operation === 'http_origin' && config.protocol !== 'smb') return { origin:new URL(config.address).origin };
      if (operation === 'allow_http') {
        connections.allowHttp(this.root,libraryId,request.origin,this.crypt);
        return { allowed:true };
      }
      if (operation === 'download') return this.downloads.start(libraryId,request.path);
      if (operation === 'remove') {
        for (const job of this.downloads.jobs.filter(j => j.source === libraryId && !['done','unrecognized'].includes(j.status))) {
          if (this.downloads.running?.j === job || job.status === 'queued') await this.downloads.action(job.id,'pause');
        }
        for (const [id,page] of this.pages) if (page.libraryId === libraryId) this.pages.delete(id);
        connections.remove(this.root,libraryId); return { removed:true };
      }
      throw connections.error('FORMAT');
    } catch (e) { throw /^HOSTED_[A-Z]+$/.test(e.message) ? e : connections.error('NETWORK'); }
  }
}
module.exports = { RemoteGames };

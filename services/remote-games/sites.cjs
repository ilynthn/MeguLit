// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 常用下载站 (2026-12-12, approved by the maintainer): third-party sites the storage browser offers as buttons. The list is
   download-sites.json; this module owns it, the user's consent and opening a site. Nothing here fetches, scrapes or signs in:
   a site only opens in the default browser, at its root, after the user has accepted that MeguLit has nothing to do with it.
   A site the site file index supports (connections.siteSupported, from the site-index backend) is marked connect, and the
   window adds it as a 'site-index' connection instead. accepted() is also what that backend checks before using a site. */
const fs = require('node:fs'), path = require('node:path');
const connections = require('../remote-connections.cjs');
const { browse } = require('../../core/explorer.cjs');
const LIST = path.join(__dirname, 'download-sites.json');
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function load(file = LIST) {
  const { sites } = JSON.parse(fs.readFileSync(file, 'utf8'));
  return sites.filter(s => s && typeof s.id === 'string' && ['galgame','otome'].includes(s.group) && Array.isArray(s.hosts) && s.hosts.length && s.hosts.every(h => HOST.test(h)))
    .map(s => ({ id:s.id, group:s.group, hosts:[...s.hosts], url:'https://' + s.hosts[0] + '/' }));
}
class Sites {
  constructor(root, { file = LIST, open = browse } = {}) {
    this.file = file; this.open = open;
    this.consentFile = path.join(root, 'data', 'remote-game-downloads', 'download-sites.json');
  }
  accepted() {
    try { return JSON.parse(fs.readFileSync(this.consentFile, 'utf8')).accepted === true; } catch { return false; }
  }
  state() {
    return { sites:load(this.file).map(s => ({ ...s, connect:connections.siteSupported?.(s.url) === true })), accepted:this.accepted() };
  }
  consent(accepted) {
    fs.mkdirSync(path.dirname(this.consentFile), { recursive:true });
    const temp = this.consentFile + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(accepted === true ? { accepted:true, at:new Date().toISOString() } : { accepted:false }));
    fs.renameSync(temp, this.consentFile);
    return { accepted:accepted === true };
  }
  launch(id, host) {
    if (!this.accepted()) throw connections.error('CONSENT');
    const site = load(this.file).find(s => s.id === id);
    if (!site) throw connections.error('ADDRESS');
    const chosen = host == null ? site.hosts[0] : String(host);
    if (!site.hosts.includes(chosen)) throw connections.error('ADDRESS');
    this.open('https://' + chosen + '/');
    return { opened:true, url:'https://' + chosen + '/' };
  }
}
module.exports = { Sites, load };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* List entries: the sites of the user's local lists that the storage browser offers as buttons. The list is
   source-config.cjs (the built-in stores in stores.json plus the user's local packs); this module owns showing it, the user's consent and opening a site. A site the site file index supports
   (connections.siteSupported: the indexes in source-config.cjs, including the sites read through the built-in browser) is marked connect, and the
   window adds it as a 'site-index' connection, browsed like a folder. Any other opens, at its root and only after the user has
   accepted that MeguLit has nothing to do with it, in MeguLit's built-in window (never the system browser;
   site-browser.cjs), whose downloads MeguLit takes over. accepted() is also what that backend checks before using a site. */
const fs = require('node:fs'), path = require('node:path');
const connections = require('../remote-connections.cjs');
const notes = require('../resources/notes.cjs');
const LIST = path.join(__dirname, 'stores.json');
/* the file the user's answer to the local list notice is kept in; existing installs already have it under this name */
const CONSENT_FILE = 'download-sites.json';
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

function load(file = LIST) {
  const { sites } = file === LIST ? require('../source-config.cjs').current : JSON.parse(fs.readFileSync(file, 'utf8'));
  return sites.filter(s => s && typeof s.id === 'string' && ['galgame','otome'].includes(s.group) && Array.isArray(s.hosts) && s.hosts.length && s.hosts.every(h => HOST.test(h)))
    .map(s => ({ id:s.id, group:s.group, name:s.name, hosts:[...s.hosts], url:'https://' + s.hosts[0] + '/' }));
}
class Sites {
  constructor(root, { file = LIST, open } = {}) {
    this.root = root; this.file = file; this.open = open;
    this.hiddenFile = path.join(root,'data','config','hidden-sites.json');
    this.consentFile = path.join(root, 'data', 'remote-game-downloads', CONSENT_FILE);
  }
  accepted() {
    try { return JSON.parse(fs.readFileSync(this.consentFile, 'utf8')).accepted === true; } catch { return false; }
  }
  /* every：在「添加资源」里停用的也给 */
  visible({ every = false } = {}) {
    let hidden = [];
    try { hidden = JSON.parse(fs.readFileSync(this.hiddenFile, 'utf8')); } catch {}
    const view = notes.view(this.root);
    return load(this.file).filter(s => (!Array.isArray(hidden) || !hidden.includes(s.url)) && (every || !view.of('list:' + s.id).disabled));
  }
  /* adds one entry to what the file already holds: an entry hidden earlier whose list is not loaded right now stays hidden */
  hide(id) {
    const site=this.visible({ every:true }).find(s=>s.id===id);
    if (!site) throw connections.error('ADDRESS');
    let saved = [];
    try { saved = JSON.parse(fs.readFileSync(this.hiddenFile, 'utf8')); } catch {}
    const hidden=[...new Set([...(Array.isArray(saved) ? saved : []), site.url])];
    fs.mkdirSync(path.dirname(this.hiddenFile), {recursive:true});
    fs.writeFileSync(this.hiddenFile+'.tmp', JSON.stringify(hidden));
    fs.renameSync(this.hiddenFile+'.tmp',this.hiddenFile);
    return {removed:true};
  }
  state() {
    const stores = require('./stores.json').sites;
    const sites = this.visible().map(s => {
      const nativeHosts = s.hosts.filter(host => connections.siteSupported('https://' + host + '/'));
      const storefront = s.hosts.length === 1 && stores.some(store => s.id === store.id && s.hosts[0] === store.hosts[0]);
      return { ...s, connect:nativeHosts.includes(s.hosts[0]), nativeHosts, storefront };
    });
    // local lists the app left out, with the reason, and the entries of the local configuration it skipped, shown above the site buttons;
    // labels: the words the local lists give for their own entries (site-packs.cjs), the window falls back to its own
    const { packProblems, configProblems, configUnread, labels } = require('../source-config.cjs').current;
    return { sites, accepted:this.accepted(), storefronts:sites.every(s => s.storefront), labels:labels || {},
      packProblems:packProblems.map(({ file, error }) => ({ file, error })), configProblems:[...configProblems || []], configUnread:configUnread === true };
  }
  consent(accepted) {
    fs.mkdirSync(path.dirname(this.consentFile), { recursive:true });
    const temp = this.consentFile + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(accepted === true ? { accepted:true, at:new Date().toISOString() } : { accepted:false }));
    fs.renameSync(temp, this.consentFile);
    return { accepted:accepted === true };
  }
  async launch(id, host) {
    if (!this.accepted()) throw connections.error('CONSENT');
    const site = this.visible().find(s => s.id === id);
    if (!site) throw connections.error('ADDRESS');
    const chosen = host == null ? site.hosts[0] : String(host);
    if (!site.hosts.includes(chosen)) throw connections.error('ADDRESS');
    await this.open('https://' + chosen + '/');
    return { opened:true, url:'https://' + chosen + '/' };
  }
  async page(raw, { nativeOnly = false } = {}) {
    if (!this.accepted()) throw connections.error('CONSENT');
    let url;
    try { url = new URL(String(raw)); } catch { throw connections.error('ADDRESS'); }
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password || !url.hostname) throw connections.error('ADDRESS');
    /* a work on a site read by rules is not a web page to MeguLit: the game library shows it as a folder */
    const route = require('./site-rules.cjs').route(url.href);
    if (route) return { route };
    if (nativeOnly) throw connections.error('SITEINDEX');
    await this.open(url.href);
    return { opened:true, url:url.href };
  }
}
module.exports = { Sites, load };

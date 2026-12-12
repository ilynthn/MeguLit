// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 常用下载站 (2026-12-12): the storage browser offers third-party download sites as buttons. The list is one data file; nothing
   opens before the user accepts, once, that the sites have nothing to do with MeguLit; the acceptance is remembered and can be
   withdrawn in Settings; only hosts on the list open; a site page added as an HTTP listing points at its button. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Sites, load } = require('../services/remote-games/sites.cjs');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { startWeb,startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p=>p && fs.existsSync(p));
const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(),'download-sites-')); t.after(() => fs.rmSync(dir,{ recursive:true,force:true })); return dir; };

test('the site list is one data file: every site has hosts, mirrors stay with their site', () => {
  const sites = load();
  assert.equal(sites.length,16);
  assert.deepEqual(sites.find(s => s.id === 'touchgal').hosts,['touchgal.us','touchgal.ink','touchgal.net','pan.touchgal.net']);
  assert.deepEqual(sites.find(s => s.id === 'kungal').hosts,['kungal.org','kungal.com']);
  assert.deepEqual(sites.filter(s => s.group === 'otome').map(s => s.hosts[0]),['otoame.top']);
  assert.equal(sites.find(s => s.id === 'shinnku').url,'https://shinnku.com/');
  const ui = fs.readFileSync(path.join(__dirname,'..','web','remote-games.js'),'utf8');
  assert.ok(!/shinnku|touchgal|otoame/.test(ui),'no site is written into the window code');
});

test('a site opens only after consent, only on its own hosts; consent is remembered and can be withdrawn', async t => {
  const root = temp(t), opened = [];
  const service = new RemoteGames(root,{ openSite:url => opened.push(url) });
  let state = await service.handle({ operation:'sites' });
  assert.equal(state.accepted,false); assert.equal(state.sites.every(s => s.connect === false),true,'no site file index yet: every site opens in the browser');
  await assert.rejects(service.handle({ operation:'site_open',site:'shinnku' }),/HOSTED_CONSENT/);
  await service.handle({ operation:'sites_consent',accepted:true });
  assert.equal((await new RemoteGames(root).handle({ operation:'sites' })).accepted,true,'remembered across restarts');
  assert.deepEqual(await service.handle({ operation:'site_open',site:'touchgal',host:'touchgal.ink' }),{ opened:true,url:'https://touchgal.ink/' });
  await assert.rejects(service.handle({ operation:'site_open',site:'touchgal',host:'example.com' }),/HOSTED_ADDRESS/);
  await assert.rejects(service.handle({ operation:'site_open',site:'nope' }),/HOSTED_ADDRESS/);
  assert.deepEqual(opened,['https://touchgal.ink/']);
  await service.handle({ operation:'sites_consent',accepted:false });
  await assert.rejects(service.handle({ operation:'site_open',site:'shinnku' }),/HOSTED_CONSENT/);
  assert.equal(new Sites(root).accepted(),false);
});

test('storage browser: site buttons, the consent dialog in three languages, mirrors, the settings row, the HTTP listing hint', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'download-sites-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:'+web.address().port+'/remote-games.js' });
  const sites = JSON.stringify(load().map(s => ({ ...s,connect:false })));
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { openRemoteGames,mountRemoteSettings } = await import('/remote-games.js');
    for (const href of ['/remote-connections.css','/remote-games.css']) { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = href; await new Promise(done => { css.onload = css.onerror = done; document.head.append(css); }); }
    const until = async (fn, what) => { for (let i=0;i<300;i++) { if (fn()) return; await new Promise(r=>setTimeout(r,10)); } throw Error('UI wait timed out: '+what); };
    const seen = el => !!el && el.getClientRects().length > 0;
    const out = {};
    for (const locale of ['zh','en','ja']) {
      document.body.replaceChildren();
      let accepted = false; const calls = [];
      const api = async (action,req) => {
        calls.push([req.operation, req.site, req.host, req.accepted]);
        switch (req.operation) {
          case 'groups': return { groups:['games'] };
          case 'list': return { libraries:[] };
          case 'state': return { jobs:[],destination:'D:/Games' };
          case 'sites': return { sites:${sites},accepted };
          case 'sites_consent': accepted = req.accepted; return { accepted };
          case 'site_open': return { opened:true };
          case 'test': throw Error('HOSTED_FORMAT');
        }
        return {};
      };
      const d = await openRemoteGames({ api,locale,invoke:async () => [] }), r = {};
      await until(() => d.dataset.mode === 'empty' && d.querySelector('.rg-sites'),'site block');
      r.buttons = [...d.querySelectorAll('[data-pane=empty] .rg-site')].map(b => b.textContent);
      r.mirrors = [...d.querySelectorAll('[data-pane=empty] [data-site=touchgal][data-host]')].map(b => b.dataset.host);
      r.note = d.querySelector('.rg-sites-head small').textContent;
      d.querySelector('[data-pane=empty] .rg-site[data-site=shinnku]').click();
      await until(() => document.querySelector('dialog.rg-consent[open]'),'consent dialog');
      const box = document.querySelector('dialog.rg-consent');
      r.consent = [box.querySelector('h2').textContent, [...box.querySelectorAll('.rg-consent-points li')].map(li => li.textContent), box.querySelector('[data-consent-accept]').textContent];
      r.openedBeforeConsent = calls.some(c => c[0] === 'site_open');
      box.querySelector('[data-consent-cancel]').click();
      await until(() => !document.querySelector('dialog.rg-consent'),'consent cancelled');
      r.afterCancel = [accepted, calls.some(c => c[0] === 'site_open')];
      d.querySelector('[data-pane=empty] .rg-site[data-site=shinnku]').click();
      await until(() => document.querySelector('dialog.rg-consent[open]'),'consent again');
      document.querySelector('dialog.rg-consent [data-consent-accept]').click();
      await until(() => calls.some(c => c[0] === 'site_open'),'site opened');
      r.opened = calls.filter(c => c[0] === 'site_open').map(c => [c[1],c[2]]);
      await until(() => d.querySelector('[data-pane=empty] .rg-sites')?.dataset.accepted === 'true' && d.querySelector('[data-sites-status]').textContent,'accepted state');
      r.status = d.querySelector('[data-pane=empty] [data-sites-status]').textContent;
      d.querySelector('[data-pane=empty] [data-site=touchgal][data-host="touchgal.ink"]').click();
      await until(() => calls.filter(c => c[0] === 'site_open').length === 2,'mirror opened');
      r.mirror = calls.filter(c => c[0] === 'site_open').at(-1).slice(1,3); r.askedAgain = !!document.querySelector('dialog.rg-consent');
      /* a shinnku page added as an HTTP listing */
      d.querySelector('[data-pane=empty] [data-kind-start="http-index"]').click();
      await until(() => d.querySelector('[data-pane=add] form'),'add form');
      const form = d.querySelector('[data-pane=add] form'); form.elements.address.value = 'https://www.shinnku.com/files/galgame0';
      form.querySelector('[data-test]').click();
      await until(() => form.querySelector('.rc-result').dataset.state === 'bad','format error');
      r.hint = form.querySelector('.rc-result span').textContent;
      d.querySelector('[data-close]').click();
      /* settings: the accepted notice can be withdrawn */
      await mountRemoteSettings(document.body,{ api,locale,heading:false },['games']);
      const row = document.querySelector('[data-download-sites]');
      r.row = !!row; row.click(); await until(() => row.hasAttribute('data-withdrawn'),'withdrawn');
      r.withdrawn = [accepted, row.querySelector('small').textContent];
      out[locale] = r;
    }
    return JSON.stringify(out);
  })()`));
  const words = {
    zh:{ title:'使用常用下载站之前', accept:'我已了解，开始使用', unrelated:/第三方网站，和 MeguLit 没有任何关系/, nothing:/不提供、不托管、也不审核/, own:/自己决定，并由你自己负责/, opened:'已在浏览器中打开：shinnku.com', hint:/shinnku\.com[\s\S]*常用下载站[\s\S]*shinnku\.com/ },
    en:{ title:'Before you use download sites', accept:'I understand, start using them', unrelated:/nothing to do with MeguLit/, nothing:/does not provide, host or review/, own:/your own decision and your own responsibility/, opened:'Opened in your browser: shinnku.com', hint:/shinnku\.com[\s\S]*Download sites/ },
    ja:{ title:'ダウンロードサイトを使う前に', accept:'理解しました。使い始める', unrelated:/MeguLit とは一切関係がありません/, nothing:/提供・ホスト・審査していません/, own:/ご自身の責任/, opened:'ブラウザーで開きました：shinnku.com', hint:/shinnku\.com[\s\S]*よく使うダウンロードサイト/ } };
  for (const [locale, r] of Object.entries(out)) {
    const w = words[locale];
    assert.equal(r.buttons.length,16,locale); assert.equal(r.buttons[0],'shinnku.com'); assert.equal(r.buttons.at(-1),'otoame.top');
    assert.deepEqual(r.mirrors,['touchgal.ink','touchgal.net','pan.touchgal.net'],'mirrors sit under their site');
    assert.equal(r.consent[0],w.title); assert.equal(r.consent[2],w.accept);
    for (const re of [w.unrelated,w.nothing,w.own]) assert.match(r.consent[1].join(' '),re,locale);
    assert.equal(r.openedBeforeConsent,false); assert.deepEqual(r.afterCancel,[false,false],'cancel opens nothing and remembers nothing');
    assert.deepEqual(r.opened,[['shinnku','shinnku.com']]);
    assert.equal(r.status,w.opened);
    assert.deepEqual(r.mirror,['touchgal','touchgal.ink']); assert.equal(r.askedAgain,false,'accepted once, not asked again');
    assert.match(r.hint,w.hint,'a download site page points at its button');
    assert.equal(r.row,true); assert.equal(r.withdrawn[0],false,'the settings row withdraws the consent');
  }
});

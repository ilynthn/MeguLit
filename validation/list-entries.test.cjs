// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* List entries: the storage browser offers the sites of the user's local lists as buttons. The list is one data file; nothing
   opens before the user accepts, once, that the entries have nothing to do with MeguLit; the acceptance is remembered and can be
   withdrawn in Settings; only hosts on the list open. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Sites, load } = require('../services/remote-games/sites.cjs');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const { startWeb,startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p=>p && fs.existsSync(p));
/* the built-in stores come first; the sites below them are the neutral test pack (helpers/site-pack.json) */
const STORES = require('../services/remote-games/stores.json').sites.map(s => s.id);
const packSites = () => load().filter(s => !STORES.includes(s.id));
const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(),'list-entries-')); t.after(() => fs.rmSync(dir,{ recursive:true,force:true })); return dir; };

test('the site list is one data file: every site has hosts, mirrors stay with their site', () => {
  const sites = load();
  assert.deepEqual(sites.slice(0,STORES.length).map(s => s.id),STORES);
  assert.equal(sites.length,STORES.length + 6);
  assert.deepEqual(sites.find(s => s.id === 'board-b').hosts,['board-b.invalid','board-b-alt.invalid','board-b-files.invalid','pan.board-b-files.invalid']);
  assert.deepEqual(sites.find(s => s.id === 'board-c').hosts,['board-c-alt.invalid','board-c.invalid']);
  assert.deepEqual(sites.filter(s => s.group === 'otome').map(s => s.hosts[0]),['board-e.invalid']);
  assert.equal(sites.find(s => s.id === 'files-a').url,'https://files-a.invalid/');
  const ui = fs.readFileSync(path.join(__dirname,'..','web','remote-games.js'),'utf8');
  assert.ok(!/files-a|board-b|board-e/.test(ui),'no site is written into the window code');
});

test('a site opens only after consent, only on its own hosts; consent is remembered and can be withdrawn', async t => {
  const root = temp(t), opened = [];
  const service = new RemoteGames(root,{ openSite:url => opened.push(url) });
  let state = await service.handle({ operation:'sites' });
  const connections = require('../services/remote-connections.cjs');
  assert.equal(state.accepted,false);
  for (const s of state.sites) assert.equal(s.connect,connections.siteSupported?.(s.url) === true,s.id+': connect follows the site file index backend, the rest open in the MeguLit window');
  await assert.rejects(service.handle({ operation:'site_open',site:'files-a' }),/HOSTED_CONSENT/);
  await service.handle({ operation:'sites_consent',accepted:true });
  assert.equal((await new RemoteGames(root).handle({ operation:'sites' })).accepted,true,'remembered across restarts');
  assert.deepEqual(await service.handle({ operation:'site_open',site:'board-b',host:'board-b-alt.invalid' }),{ opened:true,url:'https://board-b-alt.invalid/' });
  await assert.rejects(service.handle({ operation:'site_open',site:'board-b',host:'example.com' }),/HOSTED_ADDRESS/);
  await assert.rejects(service.handle({ operation:'site_open',site:'nope' }),/HOSTED_ADDRESS/);
  assert.deepEqual(opened,['https://board-b-alt.invalid/']);
  await service.handle({ operation:'sites_consent',accepted:false });
  await assert.rejects(service.handle({ operation:'site_open',site:'files-a' }),/HOSTED_CONSENT/);
  assert.equal(new Sites(root).accepted(),false);
});

test('storage browser: site buttons, the consent dialog in three languages, mirrors, local lists left out, the settings row', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'list-entries-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:'+web.address().port+'/remote-games.js' });
  const sites = JSON.stringify(packSites().map(s => ({ ...s,connect:['files-a','board-b'].includes(s.id) })));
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
        calls.push([req.operation, req.address, req.name, req.accepted]);
        switch (req.operation) {
          case 'groups': return { groups:['games'] };
          case 'list': return { libraries:[] };
          case 'state': return { jobs:[],destination:'D:/Games' };
          case 'sites': return { sites:${sites},accepted,packProblems:[{ file:'b.json',error:'JSON' },{ file:'c.json',error:'FORMAT pack.script' },{ file:'site-code/reader-a',error:'SITE_CODE SUPERSEDED' },{ file:'site-code/reader-b',error:'SITE_CODE DUPLICATE' },{ file:'site-code/reader-c',error:'SITE_CODE UNKNOWN_KEY' }],configProblems:['indexes[0]','search'] };
          case 'sites_consent': accepted = req.accepted; return { accepted };
          case 'save': return {};
        }
        return {};
      };
      const d = await openRemoteGames({ api,locale,invoke:async () => [] }), r = {};
      await until(() => d.dataset.mode === 'empty' && d.querySelector('.rg-sites'),'site block');
      r.buttons = [...d.querySelectorAll('[data-pane=empty] .rg-site')].map(b => b.textContent);
      r.mirrors = [...d.querySelectorAll('[data-pane=empty] [data-site=board-b][data-host]')].map(b => b.dataset.host);
      r.note = d.querySelector('.rg-sites-head small').textContent;
      r.problems = d.querySelector('[data-pane=empty] .rg-sites-problems')?.textContent;
      d.querySelector('[data-pane=empty] .rg-site[data-site=files-a]').click();
      await until(() => document.querySelector('dialog.rg-consent[open]'),'consent dialog');
      const box = document.querySelector('dialog.rg-consent');
      r.consent = [box.querySelector('h2').textContent, [...box.querySelectorAll('.rg-consent-points li')].map(li => li.textContent), box.querySelector('[data-consent-accept]').textContent];
      r.openedBeforeConsent = calls.some(c => c[0] === 'save');
      box.querySelector('[data-consent-cancel]').click();
      await until(() => !document.querySelector('dialog.rg-consent'),'consent cancelled');
      r.afterCancel = [accepted, calls.some(c => c[0] === 'save')];
      d.querySelector('[data-pane=empty] .rg-site[data-site=files-a]').click();
      await until(() => document.querySelector('dialog.rg-consent[open]'),'consent again');
      document.querySelector('dialog.rg-consent [data-consent-accept]').click();
      await until(() => calls.some(c => c[0] === 'save'),'native connection requested');
      r.opened = calls.filter(c => c[0] === 'save').map(c => [c[1],c[2]]);
      await until(() => d.querySelector('[data-pane=empty] .rg-sites')?.dataset.accepted === 'true','accepted state');
      d.querySelector('[data-pane=empty] [data-site=board-b][data-host="board-b-alt.invalid"]').click();
      await until(() => calls.filter(c => c[0] === 'save').length === 2,'native mirror requested');
      r.mirror = calls.filter(c => c[0] === 'save').at(-1).slice(1,3); r.askedAgain = !!document.querySelector('dialog.rg-consent');
      d.querySelector('[data-close]').click();
      /* settings: the accepted notice can be withdrawn */
      await mountRemoteSettings(document.body,{ api,locale,heading:false },['games']);
      const row = document.querySelector('[data-list-consent]');
      r.row = !!row; row.click(); await until(() => row.hasAttribute('data-withdrawn'),'withdrawn');
      r.withdrawn = [accepted, row.querySelector('small').textContent];
      out[locale] = r;
    }
    return JSON.stringify(out);
  })()`));
  const words = {
    zh:{ problems:'这些本机清单没有载入：b.json（JSON 写法有误）；c.json（这一项不符合要求：pack.script）。这些读取组件没有启用：reader-a（有同名的更新版本，用的是新版）；reader-c（没有有效的签名）。这些读取组件只用了一部分：reader-b（有的读取方式前面的组件已经有了，用的是前面那个）。导入的配置里这些条目没有使用：indexes[0]、search', title:'使用清单入口之前', accept:'我已了解，开始使用', unrelated:/不是 MeguLit 提供的，和 MeguLit 没有任何关系/, nothing:/不提供、不托管、也不审核/, own:/自己决定，并由你自己负责/, siteA:'甲站' },
    en:{ problems:'These local lists were not loaded: b.json (not valid JSON); c.json (this entry is not valid: pack.script). These reader components were not enabled: reader-a (a newer version with the same name is used instead); reader-c (no valid signature). These reader components are only partly used: reader-b (a component listed earlier already reads some of the same sources, so that one is used). These entries of the imported settings were not used: indexes[0], search', title:'Before you use list entries', accept:'I understand, start using them', unrelated:/MeguLit does not provide them and has nothing to do with them/, nothing:/does not provide, host or review/, own:/your own decision and your own responsibility/, siteA:'Site A' },
    ja:{ problems:'読み込まなかったローカルリスト：b.json（JSON の書き方が正しくありません）；c.json（この項目が正しくありません：pack.script）。有効にしなかった読み取りコンポーネント：reader-a（同じ名前の新しいバージョンを使っています）；reader-c（有効な署名がありません）。一部だけ使っている読み取りコンポーネント：reader-b（同じ読み取り方法を前のコンポーネントがすでに持っているので、そちらを使っています）。読み込んだ設定のうち使わなかった項目：indexes[0]、search', title:'リストの入口を使う前に', accept:'理解しました。使い始める', unrelated:/MeguLit が提供するものではなく、一切関係がありません/, nothing:/提供・ホスト・審査していません/, own:/ご自身の責任/, siteA:'サイトA' } };
  for (const [locale, r] of Object.entries(out)) {
    const w = words[locale];
    assert.equal(r.buttons.length,6,locale); assert.equal(r.buttons[0],w.siteA); assert.equal(r.buttons.at(-1),'Site E');
    assert.deepEqual(r.mirrors,['board-b-alt.invalid','board-b-files.invalid','pan.board-b-files.invalid'],'mirrors sit under their site');
    assert.equal(r.problems,w.problems,locale+': a local list or reader component left out is named with its reason, and the skipped entries of the imported settings');
    assert.doesNotMatch(r.problems,/site-code|SITE_CODE|SUPERSEDED|DUPLICATE/,locale+': no internal path or reason code');
    assert.equal(r.consent[0],w.title); assert.equal(r.consent[2],w.accept);
    for (const re of [w.unrelated,w.nothing,w.own]) assert.match(r.consent[1].join(' '),re,locale);
    assert.equal(r.openedBeforeConsent,false); assert.deepEqual(r.afterCancel,[false,false],'cancel opens nothing and remembers nothing');
    assert.deepEqual(r.opened,[['https://files-a.invalid/','files-a.invalid']]);
    assert.deepEqual(r.mirror,['https://board-b-alt.invalid/','board-b-alt.invalid']); assert.equal(r.askedAgain,false,'accepted once, not asked again');
    assert.equal(r.row,true); assert.equal(r.withdrawn[0],false,'the settings row withdraws the consent');
  }
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* List entries: the storage browser offers the sites of the user's local lists as buttons. The list is one data file; nothing
   opens before the user accepts, once, that the entries have nothing to do with MeguLit; the acceptance is remembered and can be
   withdrawn in Settings; only hosts on the list open; a site page added as an HTTP listing points at its button. */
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

test('storage browser: site buttons, the consent dialog in three languages, mirrors, local lists left out, the settings row, the HTTP listing hint', { skip:!edge }, async t => {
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
          case 'test': throw Error('HOSTED_FORMAT');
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
      /* a files-a page added as an HTTP listing */
      d.querySelector('[data-pane=empty] [data-kind-start="http-index"]').click();
      await until(() => d.querySelector('[data-pane=add] form'),'add form');
      const form = d.querySelector('[data-pane=add] form'); form.elements.address.value = 'https://www.files-a.invalid/files/pub0';
      form.querySelector('[data-test]').click();
      await until(() => form.querySelector('.rc-result').dataset.state === 'bad','format error');
      r.hint = form.querySelector('.rc-result span').textContent;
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
    zh:{ problems:'这些本机清单没有载入：b.json（JSON 写法有误）；c.json（这一项不符合要求：pack.script）。这些读取组件没有启用：reader-a（有同名的更新版本，用的是新版）；reader-c（没有有效的签名）。这些读取组件只用了一部分：reader-b（有的读取方式前面的组件已经有了，用的是前面那个）。导入的配置里这些条目没有使用：indexes[0]、search', title:'使用清单入口之前', accept:'我已了解，开始使用', unrelated:/不是 MeguLit 提供的，和 MeguLit 没有任何关系/, nothing:/不提供、不托管、也不审核/, own:/自己决定，并由你自己负责/, siteA:'甲站', hint:/files-a\.invalid[\s\S]*清单入口[\s\S]*files-a\.invalid/ },
    en:{ problems:'These local lists were not loaded: b.json (not valid JSON); c.json (this entry is not valid: pack.script). These reader components were not enabled: reader-a (a newer version with the same name is used instead); reader-c (no valid signature). These reader components are only partly used: reader-b (a component listed earlier already reads some of the same sources, so that one is used). These entries of the imported settings were not used: indexes[0], search', title:'Before you use list entries', accept:'I understand, start using them', unrelated:/MeguLit does not provide them and has nothing to do with them/, nothing:/does not provide, host or review/, own:/your own decision and your own responsibility/, siteA:'Site A', hint:/files-a\.invalid[\s\S]*List entries/ },
    ja:{ problems:'読み込まなかったローカルリスト：b.json（JSON の書き方が正しくありません）；c.json（この項目が正しくありません：pack.script）。有効にしなかった読み取りコンポーネント：reader-a（同じ名前の新しいバージョンを使っています）；reader-c（有効な署名がありません）。一部だけ使っている読み取りコンポーネント：reader-b（同じ読み取り方法を前のコンポーネントがすでに持っているので、そちらを使っています）。読み込んだ設定のうち使わなかった項目：indexes[0]、search', title:'リストの入口を使う前に', accept:'理解しました。使い始める', unrelated:/MeguLit が提供するものではなく、一切関係がありません/, nothing:/提供・ホスト・審査していません/, own:/ご自身の責任/, siteA:'サイトA', hint:/files-a\.invalid[\s\S]*リストの入口/ } };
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
    assert.match(r.hint,w.hint,'a list entry page points at its button');
    assert.equal(r.row,true); assert.equal(r.withdrawn[0],false,'the settings row withdraws the consent');
  }
});

/* 2026-12-12 (user: 说明要更清楚 好多人都不知道http是啥甚至): the games form opens on one paste box and lets the service detect the
   type; the type cards are folded under 高级 and say in plain words when to pick each; errors say what to do next with a button. */
test('add form: one paste box, plain type cards under 高级, errors with a next step, a list entry asks for the notice then retries', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'list-entries-form-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:'+web.address().port+'/remote-games.js' });
  const sites = JSON.stringify(packSites().map(s => ({ ...s,connect:s.id === 'files-a' })));
  const r = JSON.parse(await browser.evaluate(`(async () => {
    const { openRemoteGames } = await import('/remote-games.js');
    for (const href of ['/remote-connections.css','/remote-games.css']) { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = href; await new Promise(done => { css.onload = css.onerror = done; document.head.append(css); }); }
    const until = async (fn, what) => { for (let i=0;i<300;i++) { if (fn()) return; await new Promise(r=>setTimeout(r,10)); } throw Error('UI wait timed out: '+what); };
    const seen = el => !!el && el.getClientRects().length > 0;
    let accepted = false, next = []; const tests = [];
    const api = async (action,req) => {
      switch (req.operation) {
        case 'list': return { libraries:[] };
        case 'state': return { jobs:[],destination:'D:/Games' };
        case 'sites': return { sites:${sites},accepted };
        case 'sites_consent': accepted = req.accepted; return { accepted };
        case 'test': { tests.push([req.protocol,req.auth]); const n = next.shift(); if (n) throw Error('HOSTED_'+n); return { connected:true,protocol:/files-a/.test(req.address) ? 'site-index' : 'webdav' }; }
      }
      return {};
    };
    const d = await openRemoteGames({ api,locale:'zh',invoke:async () => [] }), out = {};
    await until(() => d.dataset.mode === 'empty','empty');
    out.kindText = [...d.querySelectorAll('[data-kind-start] small')].map(s => s.textContent).join(' | ');
    d.querySelector('[data-start]').click();
    await until(() => d.querySelector('[data-pane=add] form'),'form');
    const form = d.querySelector('[data-pane=add] form'), f = form.elements, result = form.querySelector('.rc-result');
    out.first = { label:form.querySelector('[data-address-label]').textContent, placeholder:f.address.placeholder, protocol:f.protocol.value,
      cards:seen(form.querySelector('.rc-types')), auth:seen(form.querySelector('[data-auth-row]')), help:seen(form.querySelector('[data-help]')) };
    form.querySelector('[data-help]').click(); out.helpText = form.querySelector('[data-help-body]').textContent;
    form.querySelector('[data-advanced]').click();
    out.advanced = [seen(form.querySelector('.rc-types')), f.protocol.value, [...form.querySelectorAll('.rc-types small')].map(s => s.textContent).join(' | ')];
    form.querySelector('[data-advanced]').click(); out.collapsed = [seen(form.querySelector('.rc-types')), f.protocol.value];
    const attempt = async (address, codes) => {
      next = codes; f.address.value = address; f.address.dispatchEvent(new Event('input',{ bubbles:true }));
      form.querySelector('[data-test]').click();
      await until(() => ['ok','bad'].includes(result.dataset.state),'result '+address);
      return { state:result.dataset.state, title:result.querySelector('strong').textContent, fix:result.querySelector('span').textContent,
        buttons:[...result.querySelectorAll('.rc-next')].map(b => b.textContent), detected:form.querySelector('[data-detected]').hidden ? '' : form.querySelector('[data-detected]').textContent };
    };
    out.website = await attempt('https://example.com/blog',['WEBSITE']);
    out.network = await attempt('http://192.168.1.99:5005',['NETWORK']);
    out.login = await attempt('http://192.168.1.10:5005',['AUTH']);
    result.querySelector('.rc-next').click(); out.loginShown = [f.auth.value, seen(f.username)];
    form.querySelector('.rc-seg [data-value=none]').click();
    out.consentTests = tests.length;
    next = ['CONSENT']; f.address.value = 'https://www.files-a.invalid/files/pub0'; f.address.dispatchEvent(new Event('input',{ bubbles:true }));
    form.querySelector('[data-test]').click();
    await until(() => document.querySelector('dialog.rg-consent[open]'),'notice');
    document.querySelector('dialog.rg-consent [data-consent-accept]').click();
    await until(() => result.dataset.state === 'ok','retried');
    out.afterConsent = [accepted, tests.length - out.consentTests, form.querySelector('[data-detected]').textContent];
    out.sitesButton = await (async () => { next = ['WEBSITE']; await attempt('https://example.com/x',['WEBSITE']); result.querySelector('.rc-next').click(); return d.dataset.mode; })();
    return JSON.stringify(out);
  })()`));
  assert.doesNotMatch(r.kindText + r.advanced[2],/HTTP|nginx|Caddy|\/dav/,'type cards speak plainly');
  assert.match(r.kindText,/网页左下角一般写着 AList[\s\S]*坚果云[\s\S]*共享文件夹[\s\S]*一列文件名/);
  assert.deepEqual(r.first,{ label:'网址或地址',placeholder:'粘贴网址、网盘分享链接或 NAS 地址',protocol:'auto',cards:false,auth:false,help:true });
  assert.match(r.helpText,/自己的 NAS[\s\S]*清单入口/);
  assert.equal(r.advanced[0],true); assert.equal(r.advanced[1],'alist'); assert.deepEqual(r.collapsed,[false,'auto']);
  assert.deepEqual([r.website.title,r.website.buttons],['这个网址是普通网页，没法直接列出文件',['保存为网站']]); assert.match(r.website.fix,/保存为网站/);
  assert.deepEqual([r.network.title,r.network.buttons],['连不上服务器',['重试']]); assert.match(r.network.fix,/检查网址或网络，或者稍后重试/);
  assert.deepEqual([r.login.title,r.login.buttons],['这个地址需要登录',['切到用户名和密码']]);
  assert.deepEqual(r.loginShown,['basic',true]);
  for (const e of [r.website,r.network,r.login]) assert.doesNotMatch(e.title + e.fix,/服务器和所选类型不符/);
  assert.deepEqual(r.afterConsent,[true,2,'识别为：files-a.invalid（清单入口）'],'the notice is asked, then the same test runs again and names the site');
  assert.equal(r.sitesButton,'add','saving a website stays in the form pending confirmation');
});

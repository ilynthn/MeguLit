// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 聚合搜索 (2026-12-14): the 外部网站 / NAS / 网盘 window searches the sites SearchGal indexes through its public service.
   A stub service answers in SearchGal's line format; the window is drawn in headless Edge from stub data. Checked: results
   arrive grouped by site while the search runs, only the keyword is sent, tags read as one line of words in three languages, a site that
   failed says why in its own card, a service that cannot be reached (refused, blocked, not SearchGal, cut off) says why, a
   shinnku file goes to the download queue through the site file index and any other result opens in the web window. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { Aggregate, CONFIG } = require('../services/remote-games/searchgal.cjs');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const connections = require('../services/remote-connections.cjs');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE,...['ProgramFiles(x86)','ProgramFiles'].map(v => path.join(process.env[v] || '','Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));
const temp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(),'searchgal-')); t.after(() => fs.rmSync(dir,{ recursive:true,force:true,maxRetries:10,retryDelay:200 })); return dir; };

const SHINNKU = 'https://www.shinnku.com/files/shinnku/zd/千恋万花.7z';
const RESULTS = [
  { name:'真红小站', color:'lime', tags:['NoReq','SuDrive','Unknown'], items:[{ name:'千恋万花', url:SHINNKU }, { name:'目录', url:'https://www.shinnku.com/files/shinnku/zd' }] },
  { name:'鲲Galgame', color:'lime', tags:['NoReq','SuDrive'], items:[{ name:'千恋＊万花', url:'https://www.kungal.com/galgame/1' }, { name:'bad', url:'javascript:alert(1)' }] },
  { name:'量子ACG', color:'red', tags:['Login','LoginRep'], items:[], error:'HTTP 503' },
  /* 2026-12-18 店主：要付费的站从在线搜索里彻底去掉 */
  { name:'FuFuACG', color:'red', tags:['Login','LoginPay'], items:[{ name:'千恋＊万花', url:'https://www.fufugal.com/game/1' }] }
];
/* a stub SearchGal: the first site's line comes at once, the rest after `gap` ms; `mode` breaks it the ways a real service can */
async function stub(t, { mode = 'ok', gap = 300 } = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', async () => {
      seen.push({ method:req.method, url:req.url, type:req.headers['content-type'], cookie:req.headers.cookie || null, body });
      if (mode === 'blocked') { res.writeHead(403,{ 'Content-Type':'text/html' }); res.end('<title>Attention Required! | Cloudflare</title>'); return; }
      if (mode === 'html') { res.writeHead(200,{ 'Content-Type':'text/html' }); res.end('<!doctype html><p>hello</p>'); return; }
      res.writeHead(200,{ 'Content-Type':'text/event-stream; charset=utf-8' });
      const line = data => res.write(JSON.stringify(data) + '\n');
      line({ total:5 });
      line({ progress:{ completed:1,total:5 }, result:RESULTS[0] });
      await new Promise(r => setTimeout(r, gap));
      if (mode === 'cut') { res.destroy(); return; }
      line({ progress:{ completed:2,total:5 } });
      line({ progress:{ completed:3,total:5 }, result:RESULTS[1] });
      line({ progress:{ completed:4,total:5 }, result:RESULTS[2] });
      line({ progress:{ completed:5,total:5 }, result:RESULTS[3] });
      line({ done:true }); res.end();
    });
  });
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  t.after(() => server.close());
  return { address:'http://127.0.0.1:' + server.address().port, seen };
}
async function drain(aggregate, query) {
  const pages = [];
  let page = await aggregate.next(aggregate.start(query));
  pages.push(page);
  while (!page.done) { page = await aggregate.next(page.cursor); pages.push(page); }
  return pages;
}

test('results arrive grouped by site while the search runs; only the keyword is sent', async t => {
  const { address, seen } = await stub(t);
  const pages = await drain(new Aggregate({ address }), '  千恋万花 ');
  assert.equal(pages[0].done, false, 'the first site shows before the others finish');
  assert.deepEqual(pages[0].groups.map(g => g.name), ['真红小站']);
  const groups = pages.flatMap(p => p.groups), last = pages.at(-1);
  assert.deepEqual(groups.map(g => g.name), ['真红小站','鲲Galgame','量子ACG'], 'a paid site never reaches the results');
  assert.deepEqual([last.done, last.total, last.completed, last.error, last.cursor], [true, 5, 5, null, null]);
  const [shinnku, kungal, failed] = groups;
  assert.deepEqual(shinnku.tags, ['NoReq','SuDrive'], 'a tag outside SearchGal\'s table is not shown');
  assert.deepEqual(shinnku.items.map(i => [i.name, i.direct]), [['千恋万花', true], ['目录', false]], 'a shinnku file downloads directly, a folder does not');
  assert.deepEqual(kungal.items.map(i => [i.name, i.direct]), [['千恋＊万花', false]], 'other sites open as pages; a non-web link is dropped');
  assert.deepEqual([failed.error, failed.items], ['HTTP 503', []], 'a site that failed keeps its own reason');
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0].method, seen[0].url, seen[0].cookie], ['POST', '/gal', null]);
  assert.match(seen[0].type, /^application\/x-www-form-urlencoded/);
  assert.deepEqual([...new URLSearchParams(seen[0].body)], [['game','千恋万花']], 'the trimmed keyword is all that is sent');
});

test('a service that cannot be used says why: unreachable, blocked, not SearchGal, cut off', async t => {
  const closed = http.createServer(); await new Promise(r => closed.listen(0,'127.0.0.1',r));
  const port = closed.address().port; await new Promise(r => closed.close(r));
  const unreachable = await drain(new Aggregate({ address:'http://127.0.0.1:' + port }), 'x');
  assert.deepEqual(unreachable.at(-1).error, { code:'NETWORK', host:'127.0.0.1:' + port });
  const blocked = await stub(t, { mode:'blocked' });
  assert.deepEqual((await drain(new Aggregate({ address:blocked.address }), 'x')).at(-1).error, { code:'STATUS', status:403, host:new URL(blocked.address).host });
  const html = await stub(t, { mode:'html' });
  assert.equal((await drain(new Aggregate({ address:html.address }), 'x')).at(-1).error.code, 'RESPONSE');
  const cut = await stub(t, { mode:'cut', gap:50 });
  const pages = await drain(new Aggregate({ address:cut.address }), 'x');
  assert.equal(pages.at(-1).error.code, 'INTERRUPTED');
  assert.deepEqual(pages.flatMap(p => p.groups).map(g => g.name), ['真红小站'], 'what arrived before the cut stays');
  assert.throws(() => new Aggregate({ address:cut.address }).start('   '), /HOSTED_FORMAT/);
});

test('the service answers through the storage window: project link, consent, a direct result joins the download queue', async t => {
  const root = temp(t), { address } = await stub(t, { gap:0 });
  /* the download itself is not under test: the stub source refuses, so nothing reaches the network */
  const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value,'base64').toString();
  const service = new RemoteGames(root, { crypt, searchgal:{ address }, open:async () => { throw Error('HOSTED_NETWORK'); } });
  let page = await service.handle({ operation:'aggregate_search', query:'千恋万花' });
  assert.equal(page.project, 'https://github.com/Moe-Sakura/SearchGal');
  assert.equal(CONFIG.address, 'https://searchgal.megulit.com', 'MeguLit runs its own unmodified SearchGal instance (the public one blocks non-browser clients); searchgal.json can point elsewhere');
  while (!page.done) page = await service.handle({ operation:'aggregate_search', cursor:page.cursor });
  await assert.rejects(service.handle({ operation:'aggregate_download', url:SHINNKU }), /HOSTED_CONSENT/, 'nothing third-party is touched before the notice');
  await service.handle({ operation:'sites_consent', accepted:true });
  await assert.rejects(service.handle({ operation:'aggregate_download', url:'https://www.kungal.com/galgame/1' }), /HOSTED_ADDRESS/);
  const tagged = SHINNKU.replace('千恋万花', '[170803][KEMCO] レイジングループ');
  const first = await service.handle({ operation:'aggregate_download', url:tagged, locale:'zh' });
  assert.equal(first.job.work, 'レイジングループ');
  assert.equal(first.job.name, '[170803][KEMCO] レイジングループ.7z');
  const added = connections.list(root, ['site-index']);
  assert.deepEqual(added.map(l => [l.id, l.name]), [[first.libraryId, 'shinnku.com']], 'the site file index connection is added once');
  const state = await service.handle({ operation:'state' });
  assert.ok(state.jobs.some(j => j.id === first.job.id), 'the job is in the download queue');
  const again = await service.handle({ operation:'aggregate_download', url:tagged });
  assert.equal(again.libraryId, first.libraryId, 'the connection is reused');
  assert.equal(connections.list(root, ['site-index']).length, 1);
  await service.handle({ operation:'pause', id:first.job.id }).catch(() => {});
});

const PAGES = JSON.stringify([
  { groups:[{ name:'真红小站', tags:['NoReq','SuDrive'], items:[{ name:'千恋＊万花（生肉）', url:SHINNKU, direct:true }], error:null }], total:5, completed:1, done:false, error:null, cursor:'c1', project:'https://github.com/Moe-Sakura/SearchGal' },
  { groups:[{ name:'鲲Galgame', tags:['NoReq','magic','SplDrive'], items:[{ name:'千恋＊万花', url:'https://www.kungal.com/topic/1', direct:false }, { name:'千恋＊万花（作品）', url:'https://www.kungal.com/galgame/1', direct:false }], error:null },
    { name:'量子ACG', tags:['Login','LoginRep'], items:[], error:'HTTP 503' }], total:5, completed:5, done:true, error:null, cursor:null, project:'https://github.com/Moe-Sakura/SearchGal' }
]);
test('window: 聚合搜索 entry, cards by site with tag capsules in three languages, quiet line for failed sites, download queue and web window', { skip:!edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'searchgal-ui-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root,{ recursive:true,force:true,maxRetries:10,retryDelay:200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root,'edge'));
  await browser.send('Page.navigate',{ url:'http://127.0.0.1:' + web.address().port + '/remote-games.js' });
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { openRemoteGames } = await import('/remote-games.js');
    for (const href of ['/remote-connections.css','/remote-games.css','/remote-aggregate.css','/downloads-panel.css']) { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = href; await new Promise(done => { css.onload = css.onerror = done; document.head.append(css); }); }
    const until = async (fn, what) => { for (let i = 0; i < 400; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };
    const shown = el => !!el && el.getClientRects().length > 0;
    const out = {};
    for (const locale of ['zh','en','ja']) {
      document.querySelectorAll('dialog').forEach(d => { try { d.close(); } catch {} d.remove(); });
      let accepted = false, failing = false; const calls = [], invoked = [], pages = ${PAGES}, libraries = [];
      const api = async (action, req) => {
        calls.push(req.operation === 'aggregate_search' ? [req.operation, req.query ?? null, req.cursor ?? null] : [req.operation, req.url ?? req.address ?? req.path ?? null]);
        switch (req.operation) {
          case 'list': return { libraries };
          /* the service: a work on a site read by rules is a folder of the game library, any other page the built-in window */
          case 'site_page': return req.url.includes('/galgame/') ? { route:{ address:'https://www.kungal.com/', name:'www.kungal.com', hosts:['www.kungal.com', 'kungal.org'], path:'/1' } } : { opened:true, url:req.url };
          case 'save': libraries.push({ id:'k1', name:req.name, protocol:'site-index' }); return libraries[0];
          case 'browse': return { items:[], cursor:null };
          case 'state': return { jobs:[], destination:'D:/Games' };
          case 'sites': return { sites:[], accepted };
          case 'sites_consent': accepted = req.accepted; return { accepted };
          case 'aggregate_search':
            if (failing) return { groups:[], total:null, completed:0, done:true, error:{ code:'NETWORK', host:'cf.api.searchgal.top' }, cursor:null };
            return req.cursor ? pages[1] : pages[0];
          case 'aggregate_download': return { libraryId:'l1', job:{ id:'j1', name:'x.7z' } };
        }
        return {};
      };
      const invoke = async (command, args) => { invoked.push([command, args?.url ?? null]); return []; };
      const d = await openRemoteGames({ api, locale, invoke }), r = {};
      await until(() => d.dataset.mode === 'empty', 'empty window');
      const entry = d.querySelector('[data-pane=empty] [data-show-aggregate]');
      r.entry = entry.querySelector('strong').textContent;
      entry.click();
      await until(() => d.dataset.mode === 'aggregate', 'aggregate mode');
      r.sideHidden = !shown(d.querySelector('.rg-side'));
      r.credit = d.querySelector('[data-ag-credit]').textContent;
      d.querySelector('[data-ag-query]').value = '千恋万花';
      d.querySelector('.ag-search [data-ag-go]').click();
      await until(() => d.querySelectorAll('.ag-group').length === 2 && !d.querySelector('[data-ag-quiet]').hidden && !d.querySelector('[data-ag-status]').textContent.includes('…'), 'two cards and the quiet line, search finished');
      r.searches = calls.filter(c => c[0] === 'aggregate_search');
      r.groups = [...d.querySelectorAll('.ag-group')].map(g => ({ site:g.querySelector('.ag-site').textContent, state:g.dataset.result,
        tags:[...g.querySelectorAll('.ag-tag')].map(p => [p.textContent, p.dataset.tone]), tagLine:g.querySelector('.ag-tags').textContent, items:[...g.querySelectorAll('.ag-item')].map(b => [b.querySelector('.ag-name').textContent, b.querySelector('.ag-action')?.getAttribute('aria-label') ?? null, b.querySelector('.ag-action')?.textContent.trim() ?? null]),
        error:g.querySelector('.ag-site-error')?.textContent || null }));
      /* a site with no results or an error folds into one line under the cards; opening it says which and why */
      const quiet = d.querySelector('[data-ag-quiet]');
      r.quiet = [quiet.querySelector('summary').textContent.trim(), quiet.open];
      quiet.open = true;
      r.quietSites = [...quiet.querySelectorAll('.ag-quiet-site')].map(li => [li.dataset.site, li.dataset.result, [...li.querySelectorAll('.ag-tag')].map(p => [p.textContent, p.dataset.tone]), li.querySelector('.ag-site-error')?.textContent || null]);
      r.status = d.querySelector('[data-ag-status]').textContent;
      r.wide = Math.round(d.querySelector('.ag-groups').getBoundingClientRect().width) >= Math.round(d.querySelector('.rg-body').getBoundingClientRect().width) - 60;
      /* a page result asks the third-party notice first, then opens in MeguLit's built-in window (the service), never a desktop web view */
      const [kungal, kungalWork] = d.querySelectorAll('.ag-group[data-site="鲲Galgame"] .ag-item');
      kungal.click();
      await until(() => document.querySelector('dialog.rg-consent[open]'), 'consent');
      r.beforeConsent = calls.filter(c => c[0] === 'site_page').length;
      document.querySelector('dialog.rg-consent [data-consent-accept]').click();
      await until(() => calls.some(c => c[0] === 'site_page'), 'MeguLit window');
      r.opened = calls.filter(c => c[0] === 'site_page');
      r.invoked = invoked.filter(c => /site_page|open/.test(c[0]));
      r.openedLine = d.querySelector('.ag-group[data-site="鲲Galgame"] .ag-line').textContent;
      /* a direct result joins the queue and the download panel opens */
      d.querySelector('.ag-group[data-site="真红小站"] .ag-item').click();
      await until(() => document.querySelector('dialog.dl-panel[open]'), 'download panel');
      r.download = calls.filter(c => c[0] === 'aggregate_download');
      r.askedAgain = !!document.querySelector('dialog.rg-consent');
      document.querySelector('dialog.dl-panel').close();
      /* the whole service unreachable */
      failing = true;
      d.querySelector('.ag-search [data-ag-go]').click();
      await until(() => d.querySelector('.ag-problem'), 'problem');
      r.problem = [d.querySelector('.ag-problem strong').textContent, d.querySelector('.ag-problem p').textContent, d.querySelectorAll('.ag-group').length];
      d.querySelector('[data-ag-back]').click();
      await until(() => d.dataset.mode === 'empty', 'back');
      /* a work on kungal: the game library shows it as a folder, no window */
      kungalWork.click();
      await until(() => d.dataset.mode === 'browse' && calls.some(c => c[0] === 'browse'), 'the work as a folder');
      r.routed = calls.filter(c => ['site_page', 'save', 'browse'].includes(c[0])).slice(1);
      r.invokedAfter = invoked.filter(c => /site_page|open/.test(c[0]));
      d.close();
      out[locale] = r;
    }
    return JSON.stringify(out);
  })()`));
  const words = {
    zh:{ entry:'聚合搜索', tags:[['需魔法','warn'],['限速盘','warn']], tagLine:'需魔法，限速盘', login:[['需登录','plain'],['需回复','plain']], actions:['下载','打开网页'], status:'搜了 5 个站，2 个站有结果', quiet:'1 个站出错',
      error:'这个站这次没搜成：HTTP 503', credit:/搜索结果来自 SearchGal[\s\S]*只把搜索词发给它/, opened:'已在 MeguLit 窗口中打开：千恋＊万花', problem:'连不上 SearchGal（cf.api.searchgal.top）' },
    en:{ entry:'Search all sites', tags:[['Needs proxy','warn'],['Throttled drive','warn']], tagLine:'Needs proxy, Throttled drive', login:[['Login','plain'],['Reply to unlock','plain']], actions:['Download','Open page'], status:'Searched 5 sites, 2 with results', quiet:'1 site failed',
      error:'This site could not be searched: HTTP 503', credit:/Results come from SearchGal[\s\S]*only your search words/, opened:'Opened in a MeguLit window: 千恋＊万花', problem:'Cannot reach SearchGal (cf.api.searchgal.top)' },
    ja:{ entry:'まとめて検索', tags:[['プロキシが必要','warn'],['速度制限あり','warn']], tagLine:'プロキシが必要、速度制限あり', login:[['要ログイン','plain'],['返信で解放','plain']], actions:['ダウンロード','ページを開く'], status:'5 サイトを検索、2 サイトで見つかりました', quiet:'1 サイトでエラー',
      error:'このサイトは検索できませんでした：HTTP 503', credit:/検索結果は SearchGal[\s\S]*検索語だけ/, opened:'MeguLit のウィンドウで開きました：千恋＊万花', problem:'SearchGal（cf.api.searchgal.top）につながりません' } };
  for (const [locale, r] of Object.entries(out)) {
    const w = words[locale];
    assert.equal(r.entry, w.entry, locale);
    assert.equal(r.sideHidden, true, 'edge to edge');
    assert.equal(r.wide, true, 'the results span the window');
    assert.match(r.credit, w.credit);
    assert.deepEqual(r.searches, [['aggregate_search','千恋万花',null],['aggregate_search',null,'c1']]);
    assert.deepEqual(r.groups.map(g => [g.site, g.state]), [['鲲Galgame','found'],['真红小站','found']], 'only sites with results get a card, the one with more results first');
    assert.deepEqual(r.groups[0].tags, w.tags, locale + ': only the tags that change what you do; no login and full speed go unsaid');
    assert.equal(r.groups[0].tagLine, w.tagLine, locale + ': the tags read as one line of words');
    assert.deepEqual(r.groups[1].tags, [], locale + ': a site with only no-login and its own storage shows no tags');
    assert.deepEqual([r.groups[1].items[0].slice(1), r.groups[0].items[0].slice(1)], [[w.actions[0], ''], [null, null]], 'a file says download by its icon; a page has no mark pointing out of MeguLit (2026-12-18 店主：去掉外部跳转按钮), the whole row opens it inside');
    assert.deepEqual(r.quiet, [w.quiet, false], 'the failed site is one folded line, closed until asked');
    assert.deepEqual(r.quietSites, [['量子ACG', 'failed', w.login, w.error]], 'opened, the line says why');
    assert.equal(r.groups[0].error, null);
    assert.equal(r.status, w.status);
    assert.equal(r.beforeConsent, 0, 'nothing opens before the notice');
    assert.deepEqual(r.opened, [['site_page','https://www.kungal.com/topic/1']]);
    assert.deepEqual(r.routed, [['site_page','https://www.kungal.com/galgame/1'], ['save','https://www.kungal.com/'], ['browse','/1']], 'the work opens as its folder on the site’s connection');
    assert.deepEqual(r.invokedAfter, []);
    assert.deepEqual(r.invoked, [], 'no desktop window or system browser');
    assert.equal(r.openedLine, w.opened);
    assert.deepEqual(r.download, [['aggregate_download', SHINNKU]]);
    assert.equal(r.askedAgain, false);
    assert.deepEqual(r.problem.slice(0, 1), [w.problem]);
    assert.equal(r.problem[2], 0);
  }
});

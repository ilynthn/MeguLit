// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 游戏库的主搜索框一个框搜所有（店主 2026-12-14：「我们的主要搜索框就可以直接集成searchgal啊或者我们的在线搜索啊 搜索可以同时调用这些才对
   而且本地有的话也会在下面被同步搜」）。真实的服务和 web/ 在无头 Edge 里（临时数据目录，作品是虚构的）；外部网站那一路
   （remote_game_library）由测试代答，不联网。查的是用户看得到的：本地结果立刻出来，停一下以后 SearchGal 和已接入的下载站
   同时搜、各自一到就显示在胶囊下面，一路失败只占一行不打断别的；连续打字只搜最后那次；本地有结果时在线部分收成一行，本地
   没有时自己展开；每个站一张卡只放三条，其余在抽屉里；没结果、出错的站收成底部一行；点结果走外部网站窗口原有的流程；
   「在聚合搜索里看全部」带着同一个词打开聚合搜索。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

const MANY = ['', ' -After Story-', ' ファンディスク', ' OST', ' 設定資料集', ' HD', ' 体験版', ' ドラマCD', ' 特典', ' PSV', ' Switch', ' 英語版']
  .map((tail, i) => ({ name: '月影の譚' + tail, url: 'https://example.invalid/k/' + i, direct: false }));
/* SearchGal 分两批回：第一批一个站，第二批一个多结果的站、一个没结果的站、一个出错的站。每个站过一遍服务自己的 group()
   （searchgal.cjs），和真的一样带上文件名读出来的作品名和标签 */
const { group:serviceGroup } = require('../services/remote-games/searchgal.cjs');
/* the service drops a paid site entirely; an empty site stays here so the quiet line under the blocks has something to fold */
const served = page => ({ ...page, groups:page.groups.map(g => serviceGroup(g) || (g.tags.includes('LoginPay') ? null : { ...g, items:[] })).filter(Boolean) });
const pages = query => [
  { groups: [{ name: '真红小站', tags: ['NoReq', 'SuDrive', 'magic', 'SplDrive'], items: [{ name: query + '（生肉）', url: 'https://example.invalid/a.7z', direct: true }], error: null }],
    total: 4, completed: 1, done: false, error: null, cursor: 'c1' },
  { groups: [{ name: '鲲Galgame', tags: ['NoReq'], items: MANY, error: null }, { name: '月幕Galgame', tags: ['Login'], items: [], error: null },
    { name: '量子ACG', tags: [], items: [], error: 'HTTP 503' }], total: 4, completed: 4, done: true, error: null, cursor: null }
];

/* 2026-12-18 店主搜 STEINS;GATE 时各站回的样子（真实的站名和标题，挑了几条）：同系列四部作品散在各站，一个真实的长文件名，一个要付费的站 */
const LONG = '[MAGES.×Nitroplus（ニトロプラス）][20100826]STEINS;GATE[v2002][Windows][KFC特创组×无节操汉化组&V1.1＋修正][20120614][CHS].rar';
const page = (name, tags, names) => ({ name, tags, error:null, items:names.map((n, i) => ({ name:n, url:'https://example.invalid/' + encodeURIComponent(name) + '/' + i })) });
/* 真红小站的真实样子：文件放在「命运石之门(STEINS;GATE)」文件夹里，文件名却少了开头的「命」；同一版本另有一份 zip，补全后和 Steam官中 那份读起来一模一样 */
const CUT = ['运石之门(STEINS;GATE)(Steam汉化版).7z', '运石之门(STEINS;GATE)(Steam官中).7z', '运石之门(STEINS;GATE)(原版汉化).7z'];
const TWIN = '命运石之门(STEINS;GATE)(Steam官中).zip';
const filed = name => ({ name, url:'https://example.invalid/files/' + encodeURIComponent('命运石之门(STEINS;GATE)') + '/' + encodeURIComponent(name) });
const STEINS = { total:9, completed:9, done:true, error:null, cursor:null, groups:[
  { name:'真红小站', tags:['NoReq'], error:null, items:[...CUT, TWIN].map(filed) },
  page('猫猫网盘', ['NoReq'], [LONG, '[MAGES.] STEINS;GATE RE BOOT 命运石之门:重启 汉化硬盘版 [全年龄] [官方简繁中日英文].rar']),
  page('FuFuACG', ['LoginPay'], ['命运石之门 (STEINS;GATE)', 'STEINS;GATE 0']),
  page('鲲Galgame', ['NoReq', 'magic'], ['命运石之门', '命运石之门 0', 'STEINS;GATE RE:BOOT（命运石之门：重启）', 'Steins;Gate：变移空间的八重奏']),
  page('紫缘Gal', ['NoReq'], ['命运石之门', '命运石之门 0']),
  page('忧郁的loli', ['NoReq'], ['STEINS;GATE', 'STEINS;GATE 0']),
  page('月谣', ['NoReq'], ['【官中】【汉化】STEINS;GATE／命运石之门', '【官中】【汉化】STEINS;GATE 0／命运石之门0']),
  page('稻荷GAL', ['NoReq'], ['命运石之门'])] };

async function openLibrary(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-online-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const db = require('../services/store.cjs').openStore(root);
    for (const [id, title] of [['game-a', '霧の館の証言'], ['game-b', '春風のソナタ']]) {
      db.prepare('INSERT INTO games(id,title,original,hidden_at) VALUES(?,?,?,?)').run(id, title, JSON.stringify({ library: { engine: 'KiriKiri' } }), null);
    }
    db.close();
  }
  const calls = [], state = { siteIndex: 'ok' };
  const remote = async request => {
    const op = request.operation;
    if (op === 'aggregate_search' || op === 'search') calls.push([op, request.query ?? null, request.cursor ?? null, Date.now()]);
    switch (op) {
      case 'site_page':
        calls.push([op, request.url, request.nativeOnly === true]);
        if (request.nativeOnly === true) throw Error('HOSTED_SITEINDEX');
        return { opened:true, url:request.url };
      case 'list': return { libraries: [] };
      case 'state': return { jobs: [], destination: 'Games' };
      case 'groups': return { groups: ['games'] };
      case 'sites': return { sites: [], accepted: true };
      case 'aggregate_search': {
        if (request.cursor) { await sleep(150); return state.second; }
        if (request.query === 'STEINS;GATE') return served(STEINS);
        const [first, second] = pages(request.query);
        if (request.query === '同名') first.groups[0].items[0].name = request.query;
        state.second = served(second); return served(first);
      }
      case 'aggregate_cancel': return {};
      case 'search':
        if (state.siteIndex === 'down') throw Error('HOSTED_NETWORK');
        await sleep(60);
        return { items: [{ site: 'shinnku.invalid', libraryId: 'l1', path: '/zd/x.7z', title: request.query, version: 'original' }], errors: [], done: true, cursor: null };
    }
    return {};
  };
  const service = startService(root), real = service.call;
  service.call = async (request, ms) => {
    if (request.action === 'remote_game_library') return remote(request);
    const data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    if (request.action === 'detail_banner') return /月影/.test(request.title || '') ? {} : { mime: 'image/png', data };
    if (state.books) {
      if (request.action === 'novel_search_sources') return { sources: ['bangumi','syosetu','hosted:nas','website:site','online'].map(id => ({ id, name:id })) };
      if (request.action === 'novel_search_all') {
        if (request.source === 'hosted:nas') return { error:'HOSTED_INSECURE', items:[] };
        if (request.source === 'website:site') return { error:'NOVEL_WEBSITE_LOGIN' };
        if (request.source === 'online' && !state.retry) return { error:'FAILED', reason:'network', items:[] };
        const comic = request.source === 'bangumi';
        return { items:[{ id:request.source, source:request.source, group:'online', kind:comic ? 'comic' : 'novel',
          workKey:'match', title:'试读作品', format:comic ? 'catalog' : 'web', task:comic
            ? { kind:'catalog', provider:'bangumi', id:'comic1' } : { kind:'syosetu', id:'novel1' } }] };
      }
      if (request.action === 'novel_text_find') return { items:[], failures:[] };
      if (request.action === 'novel_wish_add') { state.books.push({ id:'wish', title:'试读作品', wish:true }); return { bookId:'wish' }; }
      if (request.action === 'novel_shelf') return { books:state.books };
      if (request.action === 'novel_downloads') {
        if (request.operation === 'start') state.task = { id:'t1', request:request.task, phase:'queued' };
        return { tasks:state.task ? [state.task] : [], task:state.task };
      }
    }
    if (request.action === 'novel_search_sources') return { sources: [{ id: 'local' }, { id: 'bangumi' }, { id: 'syosetu' }] };
    if (request.action === 'novel_source_cover') { calls.push(['cover', request.source, request.title || null]); return { data: 'data:image/png;base64,' + data }; }
    if (request.action === 'novel_search_all') {
      calls.push([request.source, request.query, null, Date.now()]);
      if (request.query === '网文封面' && request.source === 'syosetu') return { items: [{ source:'syosetu', id:'n1', kind:'novel', workKey:'网文封面', title:'网文封面的作品', author:'某人',
        format:'web', cover:'', coverFrom:{ source:'syosetu', title:'网文封面的作品', author:'某人' } }] };
      if (request.query !== '同名') return { items: [] };
      const kind = request.source === 'bangumi' ? 'comic' : 'novel';
      return { items: [1, 2].map(n => ({ source: request.source, id: kind + n, kind, workKey: request.query, volumeKey: String(n),
        title: '同名' + kind, author: kind === 'novel' ? '木下' : undefined, format: 'catalog', cover: 'https://example.invalid/' + kind, coverFrom: { source: request.source } })) };
    }
    return real(request, ms);
  };
  let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  web = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(125); }
    assert.fail('没有等到：' + what + ' · ' + await edge.evaluate(`document.querySelector('[data-library-online]')?.outerHTML.slice(0, 600) || 'no panel'`).catch(() => ''));
  };
  return { edge, until, calls, state };
}

test('游戏库主搜索框：本地立刻出、在线各路同时搜各自显示、失败一行、抽屉和收起的站、点结果走原流程、看全部带词进聚合搜索', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until, calls, state } = await openLibrary(t);
  const type = text => edge.evaluate(`(()=>{const i=document.querySelector('#game-search');i.focus();i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
  const panel = "document.querySelector('.main [data-library-online]')";
  const cards = "[...document.querySelectorAll('#library-results [data-member-id]')].map(c=>c.dataset.memberId)";

  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#game-search')", '游戏库');

  /* 本地有结果：本地那张立刻在，在线还没发出去；停一下以后两路同时搜，只发搜索词 */
  await type('霧の館');
  assert.equal(calls.length, 0, '在线不随每个字发出去');
  await until(`${cards}.join()==='game-a' && !!${panel} && !${panel}.hidden`, '本地的那部立刻筛出来，胶囊下面有在线那一行');
  assert.equal(await edge.evaluate(`${panel}.dataset.state`), 'searching', '本地已经出来时在线还在等，不挡本地');
  await until(`${panel}.dataset.state==='found'`, '在线结果到了');
  const started = calls.filter(c => c[2] === null);
  assert.deepEqual(started.map(c => [c[0], c[1]]).sort(), [['aggregate_search', '霧の館'], ['search', '霧の館']], 'SearchGal 和已接入的下载站同时搜，只发搜索词');
  assert.ok(Math.abs(started[0][3] - started[1][3]) < 400, '两路是一起发出的，不是一路等另一路');
  const folded = await edge.evaluate(`(()=>{const p=${panel},r=p.getBoundingClientRect(),pod=document.querySelector('.field-search').getBoundingClientRect();
    return { open: p.hasAttribute('data-open'), below: r.top >= pod.bottom, status: p.querySelector('[data-lo-status]').textContent, local: ${cards} };})()`);
  assert.deepEqual(folded, { open: false, below: true, status: '3 个站有结果', local: ['game-a'] }, '本地有结果时在线收成胶囊下面一行，本地结果不受影响');
  await edge.evaluate(`${panel}.querySelector('[data-lo-toggle]').click();1`);
  await until(`${panel}.hasAttribute('data-open')`, '点开在线结果');

  /* 连续打字：只搜停下来的那次 */
  calls.length = 0;
  await type('月影');
  await sleep(200);
  await type('月影の');
  await sleep(200);
  await type('月影の譚');
  await until(`${panel}.dataset.state==='found' && ${panel}.querySelectorAll('.lo-game').length===12`, '新词的结果');
  assert.deepEqual(calls.filter(c => c[2] === null).map(c => c[1]), ['月影の譚', '月影の譚'], '打字途中的词没有发出去');

  /* 本地没有：在线自己展开；2026-12-18 起按作品分块：三个站的「月影の譚」归成一部，在最前面；每块固定四行，不够的留空位，块一样高；
     没结果和出错的站收成底部一行 */
  const open = await edge.evaluate(`(()=>{const p=${panel},blocks=[...p.querySelectorAll('.lo-game')],first=blocks[0];
    const h=blocks.map(b=>Math.round(b.getBoundingClientRect().height));
    return { open: p.hasAttribute('data-open'), local: ${cards}.length, first: first.dataset.work, rows: first.querySelectorAll('.lo-slots>li').length,
      sites: [...first.querySelectorAll('.ag-src-site')].map(n=>n.textContent), even: new Set(h).size===1, quiet: p.querySelector('[data-ag-quiet] summary').textContent.trim(),
      quietOpen: p.querySelector('[data-ag-quiet]').open };})()`);
  assert.equal(open.local, 0);
  assert.equal(open.open, true, '本地没有结果时在线部分自己展开');
  assert.deepEqual([open.first, open.rows], ['月影の譚', 4], '同名的归成一部、排在最前，一块四行');
  assert.deepEqual(open.sites.sort(), ['shinnku.invalid', '真红小站', '鲲Galgame'], '三个站的下载源挂在同一部下面');
  assert.equal(open.even, true, '作品块等高');
  assert.deepEqual([open.quiet, open.quietOpen], ['1 个站没有结果 · 1 个站出错', false], '没结果和出错的站收成一行');

  /* 点一条网页结果：走外部网站窗口原来的流程（这里已经同意过第三方提示），交给服务在 MeguLit 窗口里打开，不开系统浏览器 */
  await edge.evaluate(`[...${panel}.querySelectorAll('.lo-game[data-work="月影の譚"] .ag-source')].find(b=>b.querySelector('.ag-src-site').textContent==='鲲Galgame').click();1`);
  await until(`${panel}.querySelector('.lo-game[data-work="月影の譚"] .ag-line').textContent.includes('已在 MeguLit 窗口中打开')`, '在 MeguLit 窗口打开');
  assert.deepEqual(calls.filter(c => c[0] === 'site_page'), [['site_page', MANY[0].url, false]], 'the explicit web action went to the service, not the native-only download or a desktop command');

  /* 一路失败：只占一行，另一路和本地照常 */
  state.siteIndex = 'down';
  await type('霧の館の');
  await until(`${panel}.dataset.state==='found' && !${panel}.querySelector('[data-lo-fails]').hidden`, '失败的那一路');
  const failed = await edge.evaluate(`(()=>({ fails: ${panel}.querySelector('[data-lo-fails]').textContent, sites: [...new Set([...${panel}.querySelectorAll('.ag-src-site')].map(n=>n.textContent))], local: ${cards} }))()`);
  assert.equal(failed.fails, '已接入的下载站 这次没搜成，其他来源照常显示');
  assert.deepEqual([failed.sites.includes('真红小站'), failed.sites.includes('shinnku.invalid'), failed.local], [true, false, ['game-a']], 'SearchGal 和本地结果照常');

  /* 看全部：外部网站窗口直接进聚合搜索，框里是同一个词，已经在搜 */
  await edge.evaluate(`${panel}.querySelector('[data-lo-all]').click();1`);
  await until("document.querySelector('dialog.remote-games-dialog[open]')?.dataset.mode==='aggregate' && document.querySelector('dialog.remote-games-dialog .ag-group')", '聚合搜索');
  assert.equal(await edge.evaluate("document.querySelector('dialog.remote-games-dialog [data-ag-query]').value"), '霧の館の');
  await edge.evaluate("document.querySelector('dialog.remote-games-dialog').close();1");

  /* 清空：在线那块收起 */
  await type('');
  await until(`!${panel} || ${panel}.hidden`, '清空后在线收起');
});

/* 统一库（管理视图）用的是同一个框、同一套 search-all.js：在线结果放进主区工具条下面的一格（随页面滚动），不浮在胶囊下面盖住
   「搜索结果」标题和排序；主区重画（换排序）后还在那一格、结果不丢；换回旧视图时回到胶囊下面 */
test('管理视图：在线结果放在主区工具条下面，不盖住工具条，重画后还在；换回旧视图回到胶囊下面', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t);
  const type = text => edge.evaluate(`(()=>{const i=document.querySelector('#game-search');i.focus();i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
  const panel = "document.querySelector('.main [data-library-online]')";
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());localStorage.setItem('megulit-library-edition','new');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#library-results .lm-toolbar')", '管理视图');
  await type('霧の館');
  await until(`!!${panel} && ${panel}.dataset.state==='found'`, '在线结果到了');
  const place = () => edge.evaluate(`(()=>{const p=${panel},r=p.getBoundingClientRect(),bar=document.querySelector('#library-results .lm-toolbar').getBoundingClientRect();
    return { slot: p.parentElement.className, below: r.top >= bar.bottom - 1, status: p.querySelector('[data-lo-status]').textContent };})()`);
  assert.deepEqual(await place(), { slot: 'lm-online', below: true, status: '3 个站有结果' }, '在线结果在主区工具条下面那一格');
  /* 设计复审 12-15：作品库里的在线结果不要卡片套卡片：外面没有框，每个站也不是卡，站名和「库里已有」左对齐，高度随内容 */
  const flat = await edge.evaluate(`(()=>{const p=${panel},clear=e=>{const s=getComputedStyle(e);return s.borderTopWidth==='0px'&&s.backgroundColor==='rgba(0, 0, 0, 0)'};
    const groups=[...p.querySelectorAll('.lo-game')],head=document.querySelector('.lm-local-head').getBoundingClientRect();
    return { frame: clear(p), cards: groups.filter(g=>!clear(g)).map(g=>g.dataset.work), aligned: Math.abs(groups[0].getBoundingClientRect().left-head.left)<=1 };})()`);
  assert.deepEqual(flat, { frame: true, cards: [], aligned: true }, '在线结果和「库里已有」同级：没有外框，作品块不是卡片，左边对齐');
  const together = () => edge.evaluate(`(()=>{const local=document.querySelector('.lm-grid [data-member-id="game-a"]');
    const online=document.querySelector('.lm-online .lo-panel[data-open] .ag-item');
    return !!local && !!online && online.offsetHeight>0 && local.getBoundingClientRect().bottom<=online.getBoundingClientRect().top &&
      online.getBoundingClientRect().top<document.querySelector('.lm-main').getBoundingClientRect().bottom;})()`);
  assert.ok(await together(), '同一个关键词搜到的本地封面和可下载资源直接同屏显示');
  assert.match(await edge.evaluate("document.querySelector('.lm-local-head').textContent"), /库里已有/);
  await edge.evaluate("(()=>{const s=document.querySelector('#library-results [data-pref=sort]');s.value='recent';s.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()");
  await until("document.querySelector('#library-results [data-pref=sort]').value==='recent'", '换了排序');
  assert.deepEqual(await place(), { slot: 'lm-online', below: true, status: '3 个站有结果' }, '主区重画后在线结果还在原处，没丢');
  assert.ok(await together(), '切换排序后两类结果仍然同时可见');
  await edge.evaluate(`import('./library-manage.js').then(m=>{
    window.unregisterDetail=m.registerLibraryDetail({canShow:item=>item.type==='game',mount:(box,item,{back})=>{
      const button=document.createElement('button');button.textContent=item.id;button.onclick=back;box.append(button);
    }});
    document.querySelector('.lm-list [data-open-game="game-a"]').click();return true;
  })`);
  await until("document.querySelector('.lm-detail button')?.textContent==='game-a'", '从搜索结果进入作品详情');
  assert.ok(await edge.evaluate(`!!${panel} && ${panel}.parentElement.matches('.main.lm-detail-open') && getComputedStyle(${panel}).display==='none'`),
    '详情没有在线结果槽，暂时回到主容器的面板不能盖住详情');
  await edge.evaluate("document.querySelector('.lm-detail button').click();window.unregisterDetail();1");
  await until("!!document.querySelector('.main:not(.lm-detail-open) .lm-online .lo-panel[data-open]')", '退出详情时清除标记并恢复搜索结果');
  assert.ok(await together(), '退出详情后原有在线结果和库内封面恢复同屏显示');
  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');window.__megulitTest.navigate('home');1");
  await sleep(300);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#game-search')&&!document.querySelector('#library-results.lib-manage')", '列表视图');
  await type('霧の');
  await until(`!!${panel} && !${panel}.hidden && ${panel}.parentElement.classList.contains('main')`, '旧视图里在线结果回到胶囊下面');
});

test('新版库同一搜索并发查游戏、小说和漫画，配图、收卷并保留来源操作', { skip: !hasEdge, timeout: 90000 }, async t => {
  const { edge, until, calls } = await openLibrary(t);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-toolbar')", '新版库');
  await edge.evaluate("(()=>{const i=document.querySelector('#game-search');i.value='同名';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await until("document.querySelector('.lm-online .lo-panel')?.dataset.state==='found'", '有结果');
  const starts = calls.filter(c => c[2] === null && c[1] === '同名');
  assert.deepEqual(starts.map(c => c[0]).sort(), ['aggregate_search','bangumi','search','syosetu']);
  assert.ok(Math.max(...starts.map(c => c[3])) - Math.min(...starts.map(c => c[3])) < 500);
  await until("document.querySelector('.lm-online .lo-game[data-work=\"同名\"] img')?.naturalWidth && [...document.querySelectorAll('.lm-online summary img')].filter(i=>i.naturalWidth).length===2", '游戏和两种图书都显示图片');
  assert.equal(await edge.evaluate("document.querySelectorAll('.lm-online .lo-game[data-work=\"同名\"] .ag-source').length"), 2, '同名游戏共用封面，两个站的下载源挂在同一部下面');
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.lm-online .lo-work')].map(e=>e.dataset.kind).sort()"), ['comic','novel']);
  /* 12-17 搜索页复审：书目行读成一句「谁的小说」，不再每行都写「只有书目」 */
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.lm-online .lo-work')].map(e=>[e.dataset.kind,e.querySelector('summary small').textContent]).sort()"),
    [['comic','漫画'],['novel','木下的小说']]);
  const layout = `(() => {
    const box = selector => document.querySelector('.lm-online ' + selector).getBoundingClientRect();
    const games = box('.ag-results'), books = box('.nv-usearch');
    return games.width > 0 && books.width > 0 && (games.right <= books.left ? 'columns' : games.bottom <= books.top ? 'stack' : 'overlap');
  })()`;
  assert.equal(await edge.evaluate(layout), 'columns', '宽屏时游戏和图书并排');
  await edge.evaluate("document.querySelector('.lm-online').style.width='680px';1");
  await until(layout + "==='stack'", '窄屏时图书排在游戏下方');
  await edge.evaluate("document.querySelector('.lm-online').style.removeProperty('width');1");
  await edge.evaluate("document.querySelector('.lo-work[data-kind=comic] summary').click();1");
  await until("document.querySelectorAll('.lo-work[open] .nv-us-pick').length===2", '展开漫画两卷');
  await edge.evaluate("document.querySelector('[data-library-home]').click();1");
  await until("!document.querySelector('.lm-online .lo-work') && !document.querySelector('#game-search').value", '回到主页清空结果');
});

test('新版库搜索：库里没有时一行说清，不给排序分组；站点标签是一行字；没图的结果不拿首字占位', { skip: !hasEdge, timeout: 90000 }, async t => {
  const { edge, until } = await openLibrary(t);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-toolbar')", '新版库');
  await edge.evaluate("(()=>{const i=document.querySelector('#game-search');i.value='无图作品';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await until("document.querySelector('.lm-online .lo-panel')?.dataset.state==='found' && [...document.querySelectorAll('.lm-online .ag-src-site')].some(n=>n.textContent==='鲲Galgame')", '两个站有结果');
  const page = await edge.evaluate(`(()=>{const shown=e=>!!e&&e.getClientRects().length>0;
    return { head:[...document.querySelectorAll('.lm-local-head')].map(e=>e.textContent.trim()), list:!!document.querySelector('.lm-local-list'),
      empty:!!document.querySelector('.lm-empty-main'), tools:shown(document.querySelector('#library-results .lm-tools')) };})()`);
  assert.deepEqual(page, { head:['库里没有「无图作品」'], list:false, empty:false, tools:false }, '一行「库里没有」，没有空格子，也没有排序、分组、视图、大小');
  /* 2026-12-18 按作品分组以后：站点的提醒（需魔法、限速盘）跟在每条下载源的站名后面，还是一行字，不是胶囊 */
  const tags = await edge.evaluate(`[...new Map([...document.querySelectorAll('.lm-online .ag-source')].map(b=>{const t=b.querySelector('.ag-tags');
    return [b.querySelector('.ag-src-site').textContent,[t?.textContent||'',[...(t?.querySelectorAll('.ag-tag')||[])].map(p=>{const s=getComputedStyle(p);return s.borderTopLeftRadius==='0px'&&s.boxShadow==='none'&&s.backgroundColor==='rgba(0, 0, 0, 0)'})]];})).entries()].map(([k,v])=>[k,...v])`);
  assert.deepEqual(tags.sort(), [['shinnku.invalid','',[]],['真红小站','需魔法，限速盘',[true,true]],['鲲Galgame','',[]]], '只写会影响下载的标签，连成一行字，不是胶囊；免登录和自建盘不写');
  /* 作品块的封面：有图的显示图，查不到图的不画格子，也不拿首字顶替 */
  await until("document.querySelector('.lm-online .lo-game[data-work=\"无图作品\"] .lo-thumb img')", '配图都回来了');
  /* 名字里没有搜索词的作品（这里是鲲Galgame 回的「月影の譚」一系列）收在最下面一行「其他 N 部作品」里，不和要找的那部抢位置 */
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.lm-online .lo-game')].filter(b=>!b.closest('.ag-other-works')).map(b=>b.dataset.work)"), ['无图作品']);
  assert.equal(await edge.evaluate("document.querySelector('.lm-online .ag-other-works').open"), false, '其他作品默认收起');
  const thumbs = await edge.evaluate(`[...document.querySelectorAll('.lm-online .lo-game .lo-thumb')].map(b=>({ work:b.closest('.lo-game').dataset.work,
    img:!!b.querySelector('img'), text:b.textContent, none:'none' in b.dataset, shown:b.getClientRects().length>0 }))`);
  assert.deepEqual(thumbs.filter(b => b.work === '无图作品').map(b => [b.img, b.shown]), [[true, true]], '有图的作品显示图');
  assert.deepEqual(thumbs.filter(b => b.none && b.shown), [], '查不到图的不占格子');
  assert.deepEqual(thumbs.filter(b => b.text), [], '没有图的时候不拿作品名首字顶替');
});

async function searchBooks(t) {
  const app = await openLibrary(t);
  const { edge, until, state } = app;
  state.books = [];
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-toolbar')", '新版库');
  await edge.evaluate("(()=>{const i=document.querySelector('#game-search');i.value='试读';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await until("document.querySelector('.lm-online .lo-panel')?.dataset.state==='found' && document.querySelectorAll('.lo-work').length===2", '书源有结果');
  return app;
}

test('新版库保留失败书源的登录、HTTP 确认和重试入口，重试后更新站数', { skip: !hasEdge }, async t => {
  const { edge, until, state } = await searchBooks(t);
  const count = "document.querySelector('[data-lo-status]').textContent";
  assert.equal(await edge.evaluate(count), '5 个站有结果');
  for (const selector of ['[data-nv-us-login=site]', '[data-nv-us-consent=nas]', '[data-nv-fail-action=retry]']) {
    assert.ok(await edge.evaluate("!!document.querySelector('.lm-online " + selector + "')?.getClientRects().length"), selector);
  }
  state.retry = true;
  await edge.evaluate("document.querySelector('.lm-online [data-nv-fail-action=retry]').click();1");
  await until(count + "==='6 个站有结果' && !document.querySelector('.lm-online [data-nv-fail-action=retry]')", '失败书源重试成功');
  assert.equal(await edge.evaluate("document.querySelectorAll('.lo-work').length"), 2, '重试的同名小说合并，漫画独立');
});

for (const kind of ['comic', 'novel']) test('新版库从搜索' + (kind === 'comic' ? '加入待读立即刷新本地结果' : '开始下载，回到主页后完成也能显示新书'), { skip: !hasEdge }, async t => {
  const { edge, until, state } = await searchBooks(t);
  await edge.evaluate("(()=>{const work=document.querySelector('.lo-work[data-kind=" + kind + "]');work.open=true;work.querySelector('.nv-us-pick').click();return 1})()");
  const confirm = "document.querySelector('dialog[data-nv-acquire] [data-import-action=confirm]')";
  await until("!!" + confirm, '导入确认');
  await edge.evaluate(confirm + ".click();1");
  if (kind === 'comic') {
    await until("!!document.querySelector('.lm-item[data-open-book=wish]')", '待读书出现在本地匹配');
    assert.equal(await edge.evaluate("document.querySelector('#game-search').value"), '试读');
  } else {
    await until("!!document.querySelector('.lo-work [data-phase=queued]')", '已排队');
    await edge.evaluate("document.querySelector('[data-library-home]').click();1");
    await until("!document.querySelector('#game-search').value", '已清空搜索');
    state.books.push({ id:'imported', title:'试读作品' });
    state.task.phase = 'done';
    state.task.bookId = 'imported';
    await until("!!document.querySelector('.lm-item[data-open-book=imported]')", '下载完成后主页出现新书');
  }
});

/* 2026-12-18 店主：游戏在线结果按作品分开；每部默认 4 条下载源，不够留空位、块一样高，多的点展开；要付费的站默认和展开后都不出现；
   没有外链按钮；长文件名读成干净的名字加标签。 */
test('在线结果按作品分块：每块四行一样高、展开看其余、付费站不出现、没有外链按钮、长文件名读成名字加标签', { skip: !hasEdge, timeout: 90000 }, async t => {
  const { edge, until } = await openLibrary(t);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-toolbar')", '新版库');
  await edge.evaluate("(()=>{const i=document.querySelector('#game-search');i.value='STEINS;GATE';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await until("document.querySelector('.lm-online .lo-panel')?.dataset.state==='found' && document.querySelectorAll('.lm-online .lo-game').length>=4", '作品块');
  const blocks = await edge.evaluate(`[...document.querySelectorAll('.lm-online .lo-game')].map(b=>({ work:b.dataset.work, rows:b.querySelectorAll('.lo-slots>li').length,
    shown:b.querySelectorAll('.lo-slots .ag-source').length, all:b.querySelectorAll('.ag-source').length, height:Math.round(b.getBoundingClientRect().height),
    more:b.querySelector('[data-ag-more]')?.textContent.trim() || '' }))`);
  t.diagnostic(JSON.stringify(blocks));
  assert.deepEqual(blocks.map(b => b.rows), [4, 4, 4, 4], '每个作品块默认四行（不够四条的留空位）');
  assert.deepEqual(blocks.slice(0, 2).map(b => b.work), ['STEINS;GATE', 'STEINS;GATE 0'], '同系列的作品各占一块，和搜索词一样的那部在最前，作品名取最接近搜索词的写法');
  assert.ok(blocks[0].all > 4 && blocks[0].shown === 4 && blocks[0].more === '展开其余 ' + (blocks[0].all - 4) + ' 条', '多的收进展开');
  assert.deepEqual(blocks.slice(2).map(b => b.shown).sort(), [1, 2], 'RE:BOOT 两个站、変移空間一个站，也各自一块');
  assert.equal(new Set(blocks.map(b => b.height)).size, 1, '作品块一样高');
  const sites = () => edge.evaluate("[...new Set([...document.querySelectorAll('.lm-online .ag-src-site, .lm-online .ag-quiet-site .ag-site')].map(n=>n.textContent))]");
  assert.ok(!(await sites()).includes('FuFuACG'), '付费站默认不出现');
  await edge.evaluate("document.querySelector('.lm-online .lo-game [data-ag-more]').click();1");
  await until("!document.querySelector('.lm-online .lo-game .ag-drawer').inert", '展开');
  assert.ok(!(await sites()).includes('FuFuACG'), '展开后付费站也不出现');
  assert.equal(await edge.evaluate("[...document.querySelectorAll('.lm-online .lo-game')][0].querySelectorAll('.ag-source').length"), blocks[0].all);
  /* 点一条就在 MeguLit 里打开或下载：网页结果整行是按钮，没有指向外面的图标或链接 */
  assert.deepEqual(await edge.evaluate(`({ marks:document.querySelectorAll('.lm-online .ag-source[data-direct=false] .ag-action').length,
    links:document.querySelectorAll('.lm-online a[href]').length, rows:new Set([...document.querySelectorAll('.lm-online .lo-game:not([data-expanded]) .ag-source, .lm-online .lo-slots .ag-source')].map(b=>Math.round(b.getBoundingClientRect().height))).size })`),
    { marks:0, links:0, rows:1 }, '没有外链按钮；每条下载源一样高');
  const long = await edge.evaluate(`(()=>{const b=[...document.querySelectorAll('.lm-online .ag-source')].find(b=>(b.title||b.dataset.tooltip)===${JSON.stringify(LONG)});
    const n=b.querySelector('.ag-src-name'),s=getComputedStyle(n);
    return { text:n.textContent, oneLine:Math.round(n.getBoundingClientRect().height)===parseInt(s.lineHeight)&&s.whiteSpace==='nowrap', size:s.fontSize, align:s.textAlign,
      tags:[...b.querySelectorAll('.ag-src-tag')].map(t=>t.textContent), site:b.querySelector('.ag-src-site').textContent };})()`);
  assert.deepEqual(long, { text:'STEINS;GATE · KFC特创组×无节操汉化组', oneLine:true, size:'14px', align:'start', tags:['熟肉', '2010', 'Windows', 'v1.1'], site:'猫猫网盘' },
    '长文件名：干净的名字一行、正常字号左对齐，标签是生肉熟肉、年份、平台、版本；完整文件名在悬停提示里');
  assert.ok(!/20100826|20120614|CHS|v2002|MAGES|\.rar/.test(long.text), '主文字里没有已经变成标签的片段');
});

/* 2026-12-18 审图：真红小站的文件名少了开头的「命」，三条显示成「运石之门(STEINS;GATE)」；Steam汉化版、Steam官中、原版汉化读成一样的两行。
   作品名按所在文件夹补全；读起来完全一样的文件合成一行写「N 个文件」，展开后按各自文件名列出 */
test('来源名字不缺字、不同版本标签分得开、一样的文件合成一行写几个文件', { skip: !hasEdge, timeout: 90000 }, async t => {
  const { edge, until } = await openLibrary(t);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-toolbar')", '新版库');
  await edge.evaluate("(()=>{const i=document.querySelector('#game-search');i.value='STEINS;GATE';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await until("document.querySelectorAll('.lm-online .lo-game').length>=4", '作品块');
  const rows = () => edge.evaluate(`[...document.querySelector('.lm-online .lo-game').querySelectorAll('.ag-source')].filter(b=>b.querySelector('.ag-src-site').textContent==='真红小站')
    .map(b=>({ name:b.querySelector('.ag-src-name').textContent, tags:[...b.querySelectorAll('.ag-src-tag')].map(t=>t.textContent).join(' '), shown:!!b.closest('.lo-slots') }))`);
  const first = await rows();
  t.diagnostic(JSON.stringify(first));
  assert.ok(first.every(r => !r.name.startsWith('运石之门')), '文件名缺的「命」按文件夹补回来');
  assert.deepEqual(first.filter(r => r.shown).map(r => r.name + ' | ' + r.tags), [
    '命运石之门(STEINS;GATE) | 熟肉 Steam', '命运石之门(STEINS;GATE) | 熟肉 官中 Steam 2 个文件', '命运石之门(STEINS;GATE) | 熟肉 原版'
  ], '三个版本标签分得开，各一行；读起来一样的两个文件合成一行写明 2 个文件，默认四行里没有重复');
  await edge.evaluate("document.querySelector('.lm-online .lo-game [data-ag-more]').click();1");
  await until("!document.querySelector('.lm-online .lo-game .ag-drawer').inert", '展开');
  assert.ok((await rows()).some(r => r.name === TWIN && !r.shown), '展开后合并掉的那个文件按自己的文件名列出来');
});

/* 2026-12-18 店主：小说和漫画结果要用真封面。小説家になろう的作品自己没有封面地址，服务按书名去 Bangumi 找同一部作品的封面；
   以前前端看封面地址是空的就不去问，一律画成竖排书名卡 */
test('没有封面地址的网文也去问封面，问到了就显示真封面', { skip: !hasEdge, timeout: 90000 }, async t => {
  const { edge, until, calls } = await openLibrary(t);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-toolbar')", '新版库');
  await edge.evaluate("(()=>{const i=document.querySelector('#game-search');i.value='网文封面';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await until("!!document.querySelector('.lm-online .lo-work[data-kind=novel]')", '网文结果');
  await until("!!document.querySelector('.lm-online .lo-work[data-kind=novel] summary .nv-cover img')?.naturalWidth", '真封面');
  assert.equal(await edge.evaluate("document.querySelectorAll('.lm-online .lo-work[data-kind=novel] summary .nv-spine').length"), 0, '有封面就不画书名卡');
  assert.deepEqual(calls.filter(c => c[0] === 'cover'), [['cover', 'syosetu', '网文封面的作品']], '按书名和作者问了一次');
});

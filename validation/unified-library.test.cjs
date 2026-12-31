// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 统一库（游戏库 + 书架）：书架服务的书和游戏在同一个左栏和网格里，类型（Galgame / 乙女 / 小说 / 漫画）是一等维度；
   右栏详情由注册进来的详情组件原地显示，‹ › 按选中历史走。
   最后一个测试让真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，作品和书是虚构的，书架由测试代答，不联网）；没装 Edge 时跳过。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);
const NOW = new Date(2026, 11, 14, 12).getTime() / 1000;

const BOOKS = [
  { id: 'novel-aaaaaaaaaaaaaaaa', title: '坊っちゃん', author: '夏目漱石', aliases: ['Botchan'], classification: { kind: 'novel' }, format: 'epub', lastOpenedAt: NOW - 3600, addedAt: NOW - 86400, cover: '', progress: { percent: 0.42 } },
  { id: 'novel-bbbbbbbbbbbbbbbb', title: '鋼の街', author: '', classification: { kind: 'comic' }, format: 'pdf', lastOpenedAt: null, addedAt: NOW - 86400, cover: '', progress: null }
];

test('书进库：字段对应、类型取书架的分类、搜索用书架的规则', async () => {
  const { bookItem, stateItem, itemState } = await web('library-items.js');
  const { searchTerms, matchesBookSearch } = await web('book-search.js');
  const [novel, comic] = BOOKS.map(bookItem);
  assert.deepEqual([novel.id, novel.bookId, novel.kind, novel.isBook, novel.lastPlayedAt, novel.progress, novel.opened], ['book:novel-aaaaaaaaaaaaaaaa', 'novel-aaaaaaaaaaaaaaaa', 'novel', true, NOW - 3600, 0.42, true]);
  assert.deepEqual([comic.kind, comic.lastPlayedAt, comic.opened], ['comic', null, false]);
  assert.equal(matchesBookSearch(novel, searchTerms('ＢＯＴＣＨＡＮ')), true, '别名、全角大写也能搜到');
  assert.equal(matchesBookSearch(novel, searchTerms('漱石 坊')), true, '每个词都要出现');
  assert.equal(matchesBookSearch(comic, searchTerms('漱石')), false);
  assert.deepEqual(stateItem(itemState({ type: 'book', id: 'novel-aaaaaaaaaaaaaaaa' })), { type: 'book', id: 'novel-aaaaaaaaaaaaaaaa' });
  assert.equal(itemState(null), null);
  assert.equal(stateItem({ library: 'bogus' }), null);
});

test('类型是一等维度：筛选分类、侧栏下拉、按类型分组都认书；游戏才有的条件不放书进来', async () => {
  const { bookItem } = await web('library-items.js');
  const { gameFacets, passesFilters } = await web('library-filters.js');
  const { scopePasses, groupEntries, gridEntries, groupByKind } = await web('library-manage-model.js');
  const games = [
    { id: 'g', title: 'Gal', engine: 'KiriKiri', available: true, work: { genres: ['drama'], themes: [], developers: [] } },
    { id: 'o', title: 'Oto', engine: 'Unity', available: false, work: { genres: ['otome'], themes: [], developers: [] } }
  ];
  const [novel, comic] = BOOKS.map(bookItem);
  const all = [...games, novel, comic];
  assert.deepEqual(all.map(item => gameFacets(item, NOW).kind[0]), ['gal', 'otome', 'novel', 'comic']);
  assert.deepEqual(gameFacets(novel, NOW).engine, []);
  assert.deepEqual(all.filter(item => passesFilters(item, { kind: ['novel', 'comic'] }, NOW)).map(item => item.id), [novel.id, comic.id]);
  assert.deepEqual(all.filter(item => passesFilters(item, { installed: ['yes'] }, NOW)).map(item => item.id), ['g'], '勾了「已安装」书不在结果里');
  assert.deepEqual(all.filter(item => scopePasses(item, 'comic', new Set(), NOW)).map(item => item.id), [comic.id]);
  assert.deepEqual(all.filter(item => scopePasses(item, 'installed', new Set(), NOW)).map(item => item.id), ['g']);
  assert.deepEqual(all.filter(item => scopePasses(item, 'playing', new Set(), NOW)).map(item => item.id), [novel.id], '最近打开过的书算在读');
  const entries = gridEntries(all, null, 'recent', 'en');
  assert.deepEqual(entries.map(entry => [entry.id, entry.type]), [[novel.id, 'book'], ['g', 'game'], ['o', 'game'], [comic.id, 'book']]);
  assert.deepEqual(groupEntries(entries, 'kind', { now: NOW }).map(group => [group.kind, group.entries.map(entry => entry.id)]),
    [['gal', ['g']], ['otome', ['o']], ['novel', [novel.id]], ['comic', [comic.id]]]);
  assert.deepEqual(groupByKind(all, NOW, 'en').map(group => group.key), ['kind:gal', 'kind:otome', 'kind:novel', 'kind:comic']);
});

async function openLibrary(t, { webBook = false, banner } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-unified-library-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const store = require('../services/store.cjs');
    const db = store.openStore(root);
    for (const [id, title] of [['game-a', '霧の館'], ['game-b', '春風のソナタ']]) db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, title, JSON.stringify({ library: { engine: 'KiriKiri' } }));
    db.close();
  }
  const service = startService(root), real = service.call;
  let shelfBooks = BOOKS;
  service.call = (request, ms) => {
    if (banner && request?.action === 'detail_banner') return Promise.resolve(banner(request));
    if (request?.action === 'novel_remove') {
      shelfBooks = shelfBooks.filter(book => book.id !== request.id);
      return Promise.resolve({});
    }
    if (webBook && request?.action === 'novel_web_work') return Promise.resolve({ error:'WEBNOVEL_INTERNAL' });
    return request?.action === 'novel_shelf' ? Promise.resolve({ books: shelfBooks, collections: [], totals: {}, categoryLabels: {} })
    : request?.action === 'novel_detail' ? Promise.resolve({book:{...BOOKS[0],languages:'ja', ...(webBook ? {format:'web',remoteId:'n1234aa'} : {})},chapters:[{idx:0,title:'序章'}],progress:BOOKS[0].progress})
    : request?.action === 'game_enrich' ? real({ ...request, action: 'game_detail' }, ms)
    /* 主框的在线搜索（search-all.js）由测试代答，不联网：聚合搜索回一个站，已接入的清单入口没有结果 */
    : request?.action === 'remote_game_library' ? Promise.resolve(request.operation === 'aggregate_search'
      ? { groups: [{ name: '示例站甲', tags: [], items: [{ name: request.query, url: 'https://example.invalid/a', direct: false }], error: null }], total: 1, completed: 1, done: true, error: null, cursor: null }
      : request.operation === 'search' ? { items: [], errors: [], done: true, cursor: null } : {})
    : real(request, ms);
  };
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  return { edge, until };
}

test('统一库页面：书和游戏在同一个列表里；注册详情组件后右栏原地显示，‹ › 按选中历史走', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t);
  const side = "[...document.querySelectorAll('#library-results .lm-side .lm-item')].map(item=>item.dataset.openBook||item.dataset.openGame)";
  const grid = "[...document.querySelectorAll('#library-results .lm-grid .lm-card')].map(card=>card.dataset.bookId||card.dataset.memberId)";
  /* 只看漫画（或小说）时主区换成这一类的视图（library-book-view.js），不在 .lm-grid 里 */
  const kindView = "[...document.querySelectorAll('#library-results .lm-main .lbv-host [data-open-book]')].filter(n=>!n.closest('[inert]')).map(n=>n.dataset.openBook)";
  await edge.evaluate("localStorage.removeItem('megulit-library-view');localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
  await until(`${grid}.length===4`, '网格里两部游戏两本书');
  assert.deepEqual((await edge.evaluate(side)).sort(), ['game-a', 'game-b', 'novel-aaaaaaaaaaaaaaaa', 'novel-bbbbbbbbbbbbbbbb']);
  assert.equal(await edge.evaluate("document.querySelector('#library-results [data-book-id=\"novel-aaaaaaaaaaaaaaaa\"] .lm-meta').textContent"), '小说读到 42%');
  assert.equal(await edge.evaluate("!!document.querySelector('#library-results [data-book-id=\"novel-bbbbbbbbbbbbbbbb\"] .lm-cover .nv-spine')"), true, '没有封面的书用书架的布面封面');

  const pick = (selector, value) => edge.evaluate(`(()=>{const select=document.querySelector('#library-results ${selector}');select.value='${value}';select.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
  const click = selector => edge.evaluate(`document.querySelector('${selector}').click();1`);
  const kinds = "[...document.querySelectorAll('.lm-menu [role=menuitemcheckbox]')].map(b=>[b.dataset.menu,b.getAttribute('aria-checked'),b.querySelector('small').textContent])";
  /* 首次启动提示是模态的，先关闭，才能通过键盘操作库里的菜单。 */
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());1");
  await click('.lm-scope');
  assert.deepEqual(await edge.evaluate(kinds), [['all','true','4'],['gal','false','2'],['otome','false','0'],['novel','false','1'],['comic','false','1'],['video','false','0']], '全部、四种类型及数量，默认选全部');
  await click('.lm-menu [data-menu=comic]');
  assert.equal(await edge.evaluate(`!document.querySelector('#library-results .lm-main .lm-grid') && ${kindView}.join()`), 'novel-bbbbbbbbbbbbbbbb', '只看漫画');
  await click('.lm-menu [data-menu=gal]');
  assert.deepEqual((await edge.evaluate(grid)).sort(), ['game-a','game-b','novel-bbbbbbbbbbbbbbbb'], '连续勾选的类型取并集');
  assert.deepEqual(await edge.evaluate(`${kinds}.filter(k=>k[1]==='true').map(k=>k[0])`), ['gal','comic']);
  const focus = await edge.evaluate(`(()=>{
    const before = document.activeElement.dataset.menu;
    document.querySelector('button[data-layout="grid"]').click();
    const after = document.activeElement.dataset.menu;
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    return [before, after, !!document.querySelector('.lm-menu'), document.activeElement.className];
  })()`);
  assert.deepEqual(focus, ['gal','gal',false,'lm-scope'], '重绘时保留菜单焦点，Esc 关菜单并回到类型按钮');
  await click('.lm-scope');
  await click('.lm-menu [data-menu=all]');
  assert.equal(await edge.evaluate(`${grid}.length`), 4, '全部会取消类型限制');
  await click('.lm-scope');
  await pick('select[data-pref="grouping"]', 'kind');
  await until("[...document.querySelectorAll('#library-results .lm-side .lm-group:not([data-group=status],[data-group=folders]) .lm-group-head span')].map(n=>n.textContent).join('/')==='Galgame/小说/漫画'", '左栏跟着按类型分组');
  assert.equal(await edge.evaluate("[...document.querySelectorAll('#library-results .lm-section-head span')].map(n=>n.textContent).join('/')"), 'Galgame/小说/漫画');

  const type = word => edge.evaluate(`(()=>{const input=document.querySelector('#game-search');input.value=${JSON.stringify(word)};input.dispatchEvent(new Event('input'));return 1;})()`);
  await type('漱石');
  await until(`${grid}.join()==='novel-aaaaaaaaaaaaaaaa'`, '搜作者搜到书');
  /* 只有书对上时，书也是本地结果，在线在它下面展开 */
  await until("document.querySelector('#library-results .lm-online [data-library-online]')?.dataset.state==='found'", '在线结果到了');
  assert.equal(await edge.evaluate("document.querySelector('#library-results [data-library-online]').hasAttribute('data-open')"), true, '本地有书对上，在线同时展开');
  await type('');
  await until(`${grid}.length===4`, '清空搜索');

  /* 详情组件（书架 / 详情会话的共享组件）注册进来：只认书和 game-a，挂载时写一行字，卸载时记一笔 */
  await edge.evaluate(`import('./library-manage.js').then(m=>{window.__unmounted=[];window.__unregister=m.registerLibraryDetail({canShow:item=>item.type==='book'||item.id==='game-a',
    mount:(box,item,{back})=>{box.innerHTML='<p class="probe">'+item.type+':'+item.id+'</p><button class="probe-back">back</button>';box.querySelector('.probe-back').onclick=back;return()=>window.__unmounted.push(item.id);}});return 1;})`);
  await edge.evaluate("document.querySelector('#library-results .lm-side [data-open-book=\"novel-aaaaaaaaaaaaaaaa\"]').click();1");
  await until("document.querySelector('#library-results .lm-detail .probe')?.textContent==='book:novel-aaaaaaaaaaaaaaaa'", '点左栏的书，右栏原地显示');
  assert.equal(await edge.evaluate("window.__megulitRoute().route"), 'library', '没有离开库页');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-side [data-open-book=\"novel-aaaaaaaaaaaaaaaa\"]').getAttribute('aria-current')"), 'true');
  await edge.evaluate("document.querySelector('#library-results .lm-side [data-open-game=\"game-a\"]').click();1");
  await until("document.querySelector('#library-results .lm-detail .probe')?.textContent==='game:game-a'", '换成游戏');
  assert.deepEqual(await edge.evaluate('window.__unmounted'), ['novel-aaaaaaaaaaaaaaaa'], '换条目前先卸载上一项');

  await edge.evaluate("document.querySelector('[data-nav-step=\"-1\"]').click();1");
  await until("document.querySelector('#library-results .lm-detail .probe')?.textContent==='book:novel-aaaaaaaaaaaaaaaa'", '‹ 回到上一个选中的书');
  await edge.evaluate("document.querySelector('[data-nav-step=\"-1\"]').click();1");
  await until(`!document.querySelector('#library-results .lm-detail')&&${grid}.length===4`, '再 ‹ 回到首页网格');
  await edge.evaluate("document.querySelector('[data-nav-step=\"1\"]').click();1");
  await until("document.querySelector('#library-results .lm-detail .probe')?.textContent==='book:novel-aaaaaaaaaaaaaaaa'", '› 又到那本书');
  await edge.evaluate("document.querySelector('#library-results .probe-back').click();1");
  await until(`!document.querySelector('#library-results .lm-detail')&&${grid}.length===4`, '详情里的返回回到首页');

  /* 详情组件不认的条目（game-b）照旧打开作品页 */
  await edge.evaluate("document.querySelector('#library-results .lm-side [data-open-game=\"game-b\"]').click();1");
  await until("window.__megulitRoute().route==='game'", '不认的条目打开作品页');
});

test('库里从游戏切换到书和返回时，左栏常驻，操作行与资料分开', {skip:!hasEdge,timeout:120000}, async t=>{
  const {edge,until}=await openLibrary(t);
  await edge.evaluate("localStorage.setItem('megulit-library-view','manage');window.__megulitTest.navigate('library');1");
  await until("document.querySelectorAll('.lm-side .lm-item').length===4",'书与游戏就绪');
  const click = selector=>edge.evaluate("document.querySelector("+JSON.stringify(selector)+").click();1");
  const check = async type=>{
    await until("document.querySelector('.lm-detail .dh')?.dataset.dhKind==='"+type+"' && !!document.querySelector('.lm-side .is-current')",type);
    assert.ok(await edge.evaluate(`(()=>{const q=s=>document.querySelector('.lm-detail '+s),r=s=>q(s).getBoundingClientRect();
      const bar=r('.dh-bar'),tabs=r('.detail-tabs'),buttons=q('.detail-tabs').querySelectorAll('button');
      /* 小说、漫画的头部（library-book-head.js，店主定的 v4）用自己的大封面 .lbh-cover，外壳的 .dh-cover 不显示 */
      const cover=q('.dh-bookhead')?'.lbh-cover':'.dh-cover';
      /* 2026-12-17 库 v3 外壳：导航是库的分段控件（原来是铺满一行的等宽标签），封面并在标题左边（原来是右侧 36px 小封面） */
      return tabs.top>=bar.bottom-1 && tabs.top-bar.bottom<=8 && tabs.height>=34 && tabs.height<=40 && q('.detail-tabs').classList.contains('mg-seg') &&
        r(cover).width>=120 && r(cover).right<=r('.dh-title').left && !q('.dh-title .dh-eyebrow') && buttons.length>=4 &&
        (!q('[data-dh-kind=game]') || !!q('.dh-actions [data-language] + [data-jp-restore]'));
    })()`),'操作条下方是分段导航，封面在标题左边，游戏提供两个并排的语言操作');
    await until(`(()=>{const controls=[...document.querySelectorAll('.lm-detail .dh-bar :is(.dh-primary-group,.dh-secondary)')];return controls.length>=2&&controls.every(b=>parseFloat(getComputedStyle(b).borderTopLeftRadius)>=b.offsetHeight/2)&&getComputedStyle(controls[0]).backgroundImage.includes('gradient')})()`,'主次操作沿用共享胶囊，保留主操作渐变');
    /* 书的横幅只在右边垫读到的跨页，书名和操作条压在上面，不在它下方 */
    assert.ok(await edge.evaluate(`(()=>{const r=q=>document.querySelector(q).getBoundingClientRect(),book=!!document.querySelector('.lm-detail .dh-bookhead');return r('.lm-side').right<=r('.dh').left+1&&(book||r('.dh-bar').top>=r('.dh-landscape').bottom-1&&r('.dh-landscape').width>r('.dh-landscape').height*2)&&r('.lm-main').width>=r('.dh-bar').width&&r('.dh-primary-group').width>0})()`));
  };
  await click('.lm-side [data-open-game=game-a]');
  await check('game');
  await click('.lm-side [data-open-book=novel-aaaaaaaaaaaaaaaa]');
  await check('book');
  await click('[data-nav-step="-1"]');
  await check('game');
  await click('[data-nav-step="1"]');
  await check('book');
});

/* 2026-12-22 后台刷新库（启动时那次、或「更多」里的刷新库）回来时库整块重画，开着的游戏详情被重新挂载，空白几帧再出来。
   上面那条用例在 CI 上偶发 null.getBoundingClientRect 就是量到了这几帧。详情自己取数据，这部游戏的条目没变就不重新挂载 */
test('库里开着游戏详情时后台刷新库：详情原样留着，一帧都不空白', {skip:!hasEdge,timeout:120000}, async t=>{
  const {edge,until}=await openLibrary(t);
  await edge.evaluate("localStorage.setItem('megulit-library-view','manage');window.__megulitTest.navigate('library');1");
  await until("document.querySelectorAll('.lm-side .lm-item').length===4",'书与游戏就绪');
  await edge.evaluate("document.querySelector('.lm-side [data-open-game=game-a]').click();1");
  await until("document.querySelector('.lm-detail .dh')?.dataset.dhKind==='game'&&!!document.querySelector('.lm-detail .dh-title')",'游戏详情');
  const out = await edge.evaluate(`(async()=>{
    const dh=document.querySelector('.lm-detail .dh'),busy=()=>document.querySelector('#refresh-library')?.getAttribute('aria-busy')==='true';
    /* checked after every DOM change, not once per animation frame: a frame can only show what one of these states left,
       and CI throttles requestAnimationFrame under load (2c2e52e99 saw fewer than 10 frames in the whole refresh) */
    const side=document.querySelector('.lm-side');let redrawn=0,blank=0;
    const watch=new MutationObserver(records=>{
      if(!document.querySelector('.lm-detail .dh-title'))blank++;
      if(records.some(r=>r.type==='childList'&&!r.target.closest?.('.lm-detail')))redrawn++;
    });
    watch.observe(document.body,{childList:true,subtree:true});
    document.querySelector('#refresh-library').click();const started=busy();
    const end=Date.now()+30000;
    while(Date.now()<end&&busy())await new Promise(r=>setTimeout(r,50));
    await new Promise(r=>setTimeout(r,500));watch.disconnect();
    return {done:started&&!busy(),redrawn:redrawn>0&&!side.isConnected,blank,same:dh.isConnected};
  })()`);
  assert.equal(out.done, true, '点了刷新库、等到它做完（按钮的 aria-busy）');
  assert.equal(out.redrawn, true, '刷新回来时库真的整块重画了（侧栏换了一份），详情是在这次重画里被看着的');
  assert.equal(out.blank, 0, '刷新期间详情一刻都没有空白');
  assert.equal(out.same, true, '还是原来那份详情，没有重新挂载');
});

test('库内网文在侧栏刷新时不中断，退出后前进后退仍指向同一本书，移除只影响选中书', { skip: !hasEdge, timeout:90000 }, async t => {
  const { edge, until } = await openLibrary(t, { webBook:true });
  const click = selector => edge.evaluate("document.querySelector("+JSON.stringify(selector)+").click();1");
  const detail = "!!document.querySelector('.lm-detail [data-nv-read]')";
  const open = async () => {
    await click('.lm-side [data-open-book=novel-aaaaaaaaaaaaaaaa]');
    await until(detail, '书籍详情');
    await click('.lm-detail [data-nv-read]');
    await until("!!document.querySelector('.lm-detail [data-nw-back]')", '网文返回按钮');
  };
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("document.querySelectorAll('.lm-side [data-open-book]').length===2", '两本书');
  await open();
  const kept = await edge.evaluate(`(() => {
    const back = document.querySelector('.lm-detail [data-nw-back]');
    const recent = document.querySelector('[data-side-recent]');
    recent.click();
    return !recent.isConnected && back.isConnected;
  })()`);
  if (!kept) await open();
  await click('.lm-detail [data-nw-back]');
  await until(detail, '回到详情');
  await click('[data-nav-step="-1"]');
  await until("document.querySelector('[data-nav-step=\"1\"]:not([disabled])')", '前进可用');
  await click('[data-nav-step="1"]');
  const restored = await edge.evaluate("!!document.querySelector('.lm-detail[data-id=novel-aaaaaaaaaaaaaaaa]')");
  if (!restored) await click('.lm-side [data-open-book=novel-aaaaaaaaaaaaaaaa]');
  await until(detail, '前进到书籍详情');
  await click('.lm-detail [data-nv-remove]');
  await click('.lm-detail [data-nv-remove]');
  await until("!!document.querySelector('.lm-main .lm-grid')", '移除后返回主页');
  const remaining = await edge.evaluate("[...document.querySelectorAll('.lm-side [data-open-book]')].map(el=>el.dataset.openBook)");
  assert.deepEqual({kept,restored,remaining}, {kept:true,restored:true,remaining:['novel-bbbbbbbbbbbbbbbb']});
});

test('没有独立横图时游戏和书都可用透明标题，坏图保留原名', {skip:!hasEdge,timeout:90000}, async t=>{
  let data;
  const {edge,until} = await openLibrary(t,{banner:request=>({source:'wikimedia',logo:{
    mime:'image/png',data:request.id === 'game-b' ? 'AAAA' : data
  }})});
  data = await edge.evaluate(`(()=>{
    const c = document.createElement('canvas'), ctx=c.getContext('2d');
    c.width=320;c.height=100;ctx.fillStyle='#fff';ctx.fillRect(0,0,320,100);
    ctx.fillStyle='#235';
    for(let i=0;i<10;i++) ctx.fillRect(20+28*i,30,16,40);
    return c.toDataURL().split(',')[1];
  })()`);
  await edge.evaluate("localStorage.setItem('megulit-library-view','manage');window.__megulitTest.navigate('library');1");
  await until("document.querySelectorAll('.lm-side .lm-item').length===4",'作品列表');
  const open = selector=>edge.evaluate("document.querySelector('.lm-side "+selector+"').click();1");
  await open('[data-open-game=game-a]');
  await until("document.querySelector('.dh-independent .dh-logo')?.naturalWidth===268",'游戏标志已裁掉白边');
  await open('[data-open-book=novel-aaaaaaaaaaaaaaaa]');
  await until("document.querySelector('[data-dh-kind=book] .dh-independent .dh-logo')?.naturalHeight===40",'书籍标志已裁掉白边');
  await open('[data-open-game=game-b]');
  await until("document.querySelector('.lm-detail .dh-name')?.innerText.includes('春風')",'坏图保留游戏名');
  assert.equal(await edge.evaluate("!!document.querySelector('.lm-detail .dh-branded')"),false);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 顶栏合并（2026-12-15, owner: 不该再分两个）：管理视图里「游戏库」「书架」是一个入口「作品库」；旧的书架入口跳进作品库并选好「书」；
   书架的导入、发现页照旧打开，顶栏亮作品库；选回旧视图时两个标签都回来。
   第二个测试让真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，书架由测试代答，不联网）；没装 Edge 时跳过。 */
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

const BOOKS = [
  { id: 'novel-aaaaaaaaaaaaaaaa', title: '坊っちゃん', author: '夏目漱石', classification: { kind: 'novel' }, format: 'epub', lastOpenedAt: null, addedAt: 1, cover: '', progress: null },
  { id: 'novel-bbbbbbbbbbbbbbbb', title: '鋼の街', author: '', classification: { kind: 'comic' }, format: 'pdf', lastOpenedAt: null, addedAt: 1, cover: '', progress: null }
];

test('左栏下拉的两大类：游戏（Galgame + 乙女）和书（小说 + 漫画）', async () => {
  const { bookItem } = await web('library-items.js');
  const { scopePasses, SCOPES } = await web('library-manage-model.js');
  const items = [{ id: 'g', title: 'g', work: { genres: [] } }, { id: 'o', title: 'o', work: { genres: ['otome'] } }, ...BOOKS.map(bookItem)];
  assert.deepEqual(SCOPES.slice(0, 7), ['all', 'games', 'gal', 'otome', 'books', 'novel', 'comic']);
  assert.deepEqual(items.filter(item => scopePasses(item, 'games', new Set())).map(item => item.id), ['g', 'o']);
  assert.deepEqual(items.filter(item => scopePasses(item, 'books', new Set())).map(item => item.id), ['book:novel-aaaaaaaaaaaaaaaa', 'book:novel-bbbbbbbbbbbbbbbb']);
});

test('顶栏：管理视图里只有一个「库」，旧库入口进库的「书」，导入和发现照旧打开，旧视图两个标签都在', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-topbar-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const store = require('../services/store.cjs'), db = store.openStore(root);
    db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run('game-a', '霧の館', JSON.stringify({ library: { engine: 'KiriKiri' } }));
    db.close();
  }
  const service = startService(root), real = service.call;
  service.call = (request, ms) => request?.action === 'novel_shelf' ? Promise.resolve({ books: BOOKS, collections: [], totals: { books: 2, chapters: 0, chars: 0 }, categoryLabels: {}, downloads: [], flowSettings: {} }) : real(request, ms);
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
  /* 首启的说明弹窗是模态的，开着时页面其余部分不可聚焦：先关掉 */
  for (let i = 0; i < 4; i++) { await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());1"); await sleep(300); }
  const tabs = "[...document.querySelectorAll('.top-tabs-main .top-tab')].filter(b=>!b.hidden).map(b=>b.dataset.route+':'+b.textContent).join()";
  const grid = "[...document.querySelectorAll('#library-results .lm-grid .lm-card')].map(card=>card.dataset.bookId||card.dataset.memberId).sort().join()";
  const libraryCurrent = "document.querySelector('.top-tab[data-route=\"library\"]').getAttribute('aria-current')==='page'";

  assert.equal(await edge.evaluate(tabs), 'home:首页,library:库,learning:学习,leaderboard:社区,daily:日报', '没选过视图：库标签收进库，历史挪到第一行');
  /* 第一行照 Steam：「图标 + MeguLit」打头，后面是文字入口；「关于」第一行和应用菜单里都有（店主 12-16） */
  const utilRow = "[document.querySelector('.titlebar-end .brand-menu'),...document.querySelectorAll('.top-tabs-util .top-tab:not(.dl-entry)')].filter(b=>b&&b.offsetParent).map(b=>b.textContent.trim()).join()";
  assert.equal(await edge.evaluate(utilRow), 'MeguLit,历史,教程,工具,设置,关于,遇到问题？点这里反馈', '第一行：图标 + MeguLit，历史、教程、工具、设置、关于，反馈在最右');
  await edge.evaluate("document.querySelector('.top-tabs-util [data-route=about]').click();1");
  await until("window.__megulitRoute().route==='about' && document.querySelector('.top-tabs-util [data-route=about]').getAttribute('aria-current')==='page'", '第一行的关于打开关于页并亮起');
  await edge.evaluate("document.querySelector('.top-tab[data-route=\"library\"]').click();1");
  /* 顶栏先亮起，随后书架数据到达会重绘作品库并关闭菜单。等书卡出现再打开菜单。 */
  await until(`${libraryCurrent} && ${grid}.includes('novel-aaaaaaaaaaaaaaaa')`, '回到库并显示书卡');
  await edge.evaluate("document.querySelector('.brand-menu').click();1");
  await until("document.querySelectorAll('.brand-menu-list .lm-menu-item').length", '应用菜单');
  assert.equal(await edge.evaluate("[...document.querySelectorAll('.brand-menu-list > *')].map(e=>e.tagName==='HR'?'|':e.textContent).join()"),
    '个人主页,账号与登录…,|,检查更新…,数据与备份…,|,设置,关于 MeguLit,|,最小化,退出 MeguLit', '应用菜单按 Steam 的分组');
  assert.equal(await edge.evaluate("document.querySelector('.brand-menu').getAttribute('aria-expanded')"), 'true');
  await edge.evaluate("document.querySelector('.brand-menu-list [data-menu=about]').click();1");
  await until("window.__megulitRoute().route==='about'", '菜单里的关于打开关于页');
  assert.equal(await edge.evaluate("document.querySelector('.brand-menu').getAttribute('aria-expanded')"), 'false', '选完菜单关掉');
  await edge.evaluate("document.querySelector('.top-tab[data-route=\"library\"]').click();1");
  await until(libraryCurrent, '回到库');
  const navLayout = `(()=>{const r=sel=>document.querySelector(sel).getBoundingClientRect(),main=r('.top-tabs-main'),
      util=r('.top-tabs-util'),logo=r('.brand-menu > i'),brand=r('.brand-menu'),first=r('.top-tabs-util .top-tab'),actions=r('.window-actions'),history=r('.nav-history'),end=r('[data-route=daily]'),
      ink=r('.tab-ink'),tab=r('.top-tab[aria-current=page]'),center=tab.x+tab.width/2;
    return { two:util.bottom<=main.top+1 && brand.top>=0 && brand.bottom<=util.bottom+1 && brand.right<=first.left+1 && history.top>=brand.bottom-1 && history.left<=logo.left, fits:history.right<=main.left && end.right<=innerWidth &&
      r('.top-me').right<=actions.left+1 && actions.right<=innerWidth+1, aligned:Math.abs(center-ink.x)<2 };})()`;
  /* 学习模式开关在第一行右侧：文字入口之后、个人主页之前（下载入口 12-16 起移到底部），和文字入口同一行；顶栏里每段字都只占一行（不换行、不挤掉窗口按钮） */
  const rowOne = `(()=>{const r=sel=>document.querySelector(sel).getBoundingClientRect(),util=r('.top-tabs-util'),lm=r('.titlebar .learning-mode'),me=r('.top-me'),actions=r('.window-actions');
      const texts=[],walk=document.createTreeWalker(document.querySelector('.titlebar'),NodeFilter.SHOW_TEXT);
      while(walk.nextNode()){const n=walk.currentNode;if(n.textContent.trim()&&n.parentElement.offsetParent)texts.push(n);}
      const lines=n=>{const g=document.createRange();g.selectNodeContents(n);return new Set([...g.getClientRects()].filter(x=>x.width).map(x=>Math.round(x.top))).size;};
      return { learning:lm.top>=util.top-1 && lm.bottom<=util.bottom+1 && lm.left>=util.right-1 && lm.right<=me.left+1, oneLine:texts.every(n=>lines(n)===1),
        buttons:actions.width>=96 && actions.right<=innerWidth+1 };})()`;
  const topStyles = `(() => {
    const style = selector => getComputedStyle(document.querySelector('.titlebar ' + selector));
    const profile = style('.top-me'), learning = style('.learning-mode'), tab = style('.top-tabs-main .top-tab');
    return { profile: [profile.height, profile.fontSize], learning: [learning.height, learning.fontSize],
      tab: [tab.height, tab.fontSize] };
  })()`;
  for (const width of [840,900,1280,1920]) {
    await edge.send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await until(`document.querySelector('.top-me') && innerWidth===${width}`, '窗口宽度就绪');
    /* 改窗口宽度后，排版和星芒都要等它们落定（机器忙时重排晚于宽度生效），再逐项断言 */
    await until(`(v=>v.two&&v.fits&&v.aligned)(${navLayout}) && !document.querySelector('.tab-ink').getAnimations().length`, '缩放后的排版和星芒落定');
    assert.deepEqual(await edge.evaluate(topStyles), {
      profile: ['24px','12px'], learning: ['24px','12px'], tab: ['44px',width <= 1120 ? '14px' : '17px']
    }, '两行顶栏的个人主页、学习开关和导航保留各自的高度和字号，窗口宽度 '+width);
    assert.deepEqual(await edge.evaluate(navLayout), {two:true,fits:true,aligned:true}, '新版两行入口不重叠、「图标 + MeguLit」在第一行左上角、前进后退在它正下方，星芒在当前项下方，窗口宽度 '+width);
    assert.deepEqual(await edge.evaluate(rowOne), {learning:true,oneLine:true,buttons:true}, '学习模式在第一行右侧，顶栏没有下载入口（店主 12-16：下载从库底栏进），顶栏文字不换行，窗口按钮不被挤，窗口宽度 '+width);
  }
  /* 店主 12-19：当前页（主导航和第一行的「设置」两处）不要星芒和光晕，只用文字下面一条和文字同宽的细线 */
  const mark = `(()=>{const ink=document.querySelector('.tab-ink'),a=getComputedStyle(ink,'::after'),b=getComputedStyle(ink,'::before'),tab=document.querySelector('.top-tab[aria-current=page]'),
      cs=getComputedStyle(tab),text=tab.getBoundingClientRect().width-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
      return {star:a.content!=='none'&&a.display!=='none',glow:b.backgroundImage!=='none'||b.boxShadow!=='none',line:b.height,width:Math.abs(parseFloat(b.width)-text)<2};})()`;
  await until(`!document.querySelector('.tab-ink').getAnimations({subtree:true}).length`, '下划线落定');
  assert.deepEqual(await edge.evaluate(mark), {star:false,glow:false,line:'2px',width:true}, '主导航当前项只有一条和文字同宽的细线');
  await edge.evaluate("document.querySelector('.top-tabs-util [data-route=settings]').click();1");
  /* 细线在换页后的下一帧才动（grimoire.js moveTabInk），动画没开始时也没有动画在跑：等它动过来，再等它停 */
  await until(`window.__megulitRoute().route==='settings' && (tab=>{const cs=getComputedStyle(tab),want=tab.getBoundingClientRect().width-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
    return Math.abs(parseFloat(document.querySelector('.tab-ink').style.getPropertyValue('--ink-w'))-want)<.5;})(document.querySelector('.top-tab[aria-current=page]')) && !document.querySelector('.tab-ink').getAnimations({subtree:true}).length`, '打开设置');
  assert.deepEqual(await edge.evaluate(mark), {star:false,glow:false,line:'2px',width:true}, '第一行「设置」当前项和主导航同一个样子');
  await edge.evaluate("document.querySelector('.top-tab[data-route=\"library\"]').click();1");
  await until(libraryCurrent, '回到库');
  /* 学习模式开关的文字和圆点随状态变化，历史入口始终可见 */
  const learning = `(()=>{const b=document.querySelector('[data-learning-mode]'),l=b.closest('.learning-mode'),s=getComputedStyle(b,'::before');
      return {on:b.checked,label:getComputedStyle(l).color,knob:s.backgroundColor,shift:s.transform,history:!!document.querySelector('.top-tabs-util [data-route=history]').offsetParent};})()`;
  await edge.send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
  /* 基准要等过渡停下再取：机器忙时页面刚就绪，字色和圆点还在 160ms 过渡里，取到中间值后面就永远比不上 */
  await until(`${learning}.on && !document.querySelector('.titlebar .learning-mode').getAnimations({subtree:true}).length`, '学习模式默认开着');
  const on = await edge.evaluate(learning);
  assert.equal(on.history, true);
  await edge.evaluate("document.querySelector('[data-learning-mode]').click();1");
  await until(`!${learning}.on && !document.querySelector('[data-learning-mode]').hasAttribute('aria-busy') && !document.querySelector('.titlebar .learning-mode').getAnimations({subtree:true}).length`, '关掉学习模式');
  const off = await edge.evaluate(learning);
  assert.notEqual(off.label, on.label, '关着时字的颜色和开着不同');
  assert.notEqual(off.knob, on.knob, '关着时小开关的点不再是金色');
  assert.notEqual(off.shift, on.shift, '小开关的点回到左边');
  assert.equal(off.history, true, '关掉学习模式后历史仍然可见');
  await edge.evaluate("document.querySelector('[data-learning-mode]').click();1");
  /* 颜色和位置有 160ms 过渡：等它停下再比 */
  await until(`JSON.stringify(${learning})===${JSON.stringify(JSON.stringify(on))}`, '重新打开学习模式，样子和原来一样');
  await edge.evaluate("document.querySelector('.top-tab[data-route=\"library\"]').click();1");
  await until(libraryCurrent, '回到库');
  /* 店主 12-16：底栏「添加 / 管理下载 / 更多」和顶栏主导航同一套无衬线，不用宋体 */
  await until("!!document.querySelector('.lm-statusbar .lm-bar-btn span, .lm-statusbar .lm-bar-btn')", '底栏出现');
  const fonts = await edge.evaluate("(()=>{const f=el=>getComputedStyle(el).fontFamily;const b=document.querySelector('.lm-statusbar .lm-bar-btn');return {bar:f(b.querySelector('span')||b),nav:f(document.querySelector('.top-tabs-main .top-tab span')||document.querySelector('.top-tabs-main .top-tab'))};})()");
  assert.equal(fonts.bar, fonts.nav, '底栏按钮和顶栏主导航字体相同');
  assert.doesNotMatch(fonts.bar, /^\s*"?(Sitka|Noto Serif|SimSun|STSong)/, '底栏不是衬线体');
  /* 店主 12-16：底栏图标和字要在同一条中线上 */
  const mid = await edge.evaluate("[...document.querySelectorAll('.lm-statusbar .lm-bar-btn')].filter(b=>b.offsetParent).map(b=>{const i=b.querySelector('svg').getBoundingClientRect(),s=b.querySelector('span'),r=document.createRange();r.selectNodeContents(s);const g=r.getBoundingClientRect();return Math.abs((i.top+i.bottom)/2-(g.top+g.bottom)/2);})");
  assert.ok(mid.length===3 && mid.every(d=>d<=1), '底栏三个按钮的图标和文字中线对齐：'+mid.join());
  /* 店主 12-16：作品库不铺实色底，自定义背景透到「最近」后面；顶栏下面不能漏光（「像漏光一样」：光晕不能挂在顶栏层画到内容上，#main 顶部的透明遮罩也不能把左栏淡出去）；动态光晕作为背景装饰画在内容下面那层；左栏作品列表不用宋体，和顶部导航同一种无衬线 */
  const ground = await edge.evaluate("(()=>{const lib=document.querySelector('#library-results.lib-manage'),item=document.querySelector('.lm-side .lm-item'),nav=document.querySelector('.top-tab[data-route=library]');return {lib:getComputedStyle(lib).backgroundColor,leak:!!document.querySelector('.titlebar .grimoire-glow.ready')||getComputedStyle(document.querySelector('#main')).maskImage!=='none',glow:!!document.querySelector('.stage-cover > .grimoire-glow.ready'),side:getComputedStyle(item).fontFamily===getComputedStyle(nav).fontFamily&&!/serif\\b(?!-)/i.test(getComputedStyle(item).fontFamily.replace(/sans-serif/ig,''))};})()");
  assert.deepEqual(ground, {lib:'rgba(0, 0, 0, 0)',leak:false,glow:true,side:true}, '库透出自定义背景、顶栏下无光晕漏下、左栏无衬线：'+JSON.stringify(ground));
  /* 顶栏的下载入口去掉后，底栏「管理下载」自己打开下载面板，不再去找顶栏按钮代点 */
  await edge.evaluate("document.querySelector('.lm-statusbar [data-downloads]').click();1");
  await until("!!document.querySelector('dialog.dl-panel')", '底栏「管理下载」打开下载面板');
  await edge.evaluate("document.querySelectorAll('dialog.dl-panel').forEach(d=>{try{d.close()}catch{}d.remove()});1");
  await edge.evaluate("document.querySelector('.top-tab[data-route=\"novel\"]').click();1");
  await until(`window.__megulitRoute().route==='library'&&${grid}==='novel-aaaaaaaaaaaaaaaa,novel-bbbbbbbbbbbbbbbb'`, '旧的库入口进库，只列书');
  assert.equal(await edge.evaluate("document.querySelector('[data-section][aria-checked=true]').dataset.section + JSON.stringify(JSON.parse(localStorage.getItem('megulit-library-filters')).kind) + document.querySelectorAll('.lm-side-chips button').length"), 'all["novel","comic"]3', '原库入口对应两种书');
  assert.equal(await edge.evaluate(libraryCurrent), true);
  assert.equal(await edge.evaluate("document.querySelector('#game-search').placeholder"), '搜索');
  assert.equal(await edge.evaluate("document.querySelector('#game-search').getAttribute('aria-label')"), '在库中搜索');

  await edge.evaluate("document.querySelector('#library-results [data-add]').click();1");
  await until("document.querySelectorAll('.lm-menu .lm-menu-item').length>=3", '添加菜单');
  /* 统一库阶段 3 起最后多一项「新建收藏夹」（收藏夹表取到时才有） */
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.lm-menu .lm-menu-item')].map(b=>b.textContent).slice(0,3).join()"), '添加游戏,导入小说和漫画,找小说和漫画');
  assert.equal(await edge.evaluate("document.activeElement.dataset.menu"), 'game', '焦点在第一项');
  await edge.evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));document.activeElement.click();1");
  await until("JSON.stringify(window.__megulitRoute())===JSON.stringify({route:'novel',tab:'local'})", '导入小说和漫画打开库的导入页');
  assert.equal(await edge.evaluate("document.querySelector('.lm-menu')"), null, '菜单关掉了');
  assert.equal(await edge.evaluate(libraryCurrent), true, '在库的页面里顶栏亮库');

  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');dispatchEvent(new Event('megulit:library-view'));1");
  await until(`${tabs}==='home:首页,library:库,novel:小说,history:历史,learning:学习,leaderboard:社区,daily:日报'`, '选回旧视图，两个标签都回来，历史回到主导航');
  assert.equal((await edge.evaluate(navLayout)).two, false, '旧版仍然只有一行');
  await edge.evaluate("document.querySelector('.top-tab[data-route=\"novel\"]').click();1");
  await until("window.__megulitRoute().route==='novel'&&window.__megulitRoute().tab===''", '旧视图里库标签照旧打开库');
});

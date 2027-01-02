// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库 v3（店主 12-17 批）：左栏是 主页 / 类型下拉旁的「最近」「已安装」两颗开关（学 Steam）/ 搜索 / 可折叠的分组，折叠重启后还在；
   主页大卡是 B「CG 横幅」，没有合格 CG 时是清晰封面，任何地方都不垫封面模糊；底栏 添加 / 管理下载 / 更多。
   真实的服务和 web/ 在无头 Edge 里跑（临时数据目录，作品是虚构的，不联网）；启动游戏的请求由测试代答，不会真的启动。 */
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
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const NOW = Math.floor(Date.now() / 1000);

async function openLibrary(t, { cg = true, before = null, extra = 0 } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-v3-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const db = require('../services/store.cjs').openStore(root);
    const insert = db.prepare('INSERT INTO games(id,title,executable,source,original,last_launched_at) VALUES(?,?,?,?,?,?)');
    /* 两部装着（exe 在），一部没装；最近打开过的两部，一部是两个月前 */
    for (const [id, title, installed, opened] of [['game-a', '霧の館', true, NOW - 3600], ['game-b', '春風のソナタ', true, NOW - 70 * 86400], ['game-c', '月影の譚', false, null]]) {
      const exe = path.join(temp, 'games', id, 'game.exe');
      if (installed) { fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, ''); }
      insert.run(id, title, exe, 'folder', JSON.stringify({ library: { source: 'folder', key: 'scan-' + id, dir: path.dirname(exe), engine: 'KiriKiri' } }), opened);
    }
    /* 左栏要滚得动时多放几部没装的（名字排在三部之后） */
    for (let i = 0; i < extra; i++) insert.run(`game-x${i}`, `夜明けの頁 ${String(i).padStart(2, '0')}`, path.join(temp, 'games', `x${i}`, 'game.exe'), 'folder', JSON.stringify({ library: { source: 'folder', key: `scan-x${i}`, engine: 'KiriKiri' } }), null);
    db.close();
  }
  const service = startService(root), real = service.call, calls = [];
  service.call = (request, ms) => {
    const action = request?.action || '';
    if (request?.id === 'game-a' && action !== 'detail_banner') calls.push([action, request.id]);
    if (/^(launch|launch_prepare|focus_game)$/.test(action)) return Promise.resolve({});
    if (action === 'detail_banner' && request.format === 'cg') { calls.push([action, request.id]); return Promise.resolve(typeof cg === 'function' ? cg(request) : cg && request.id === 'game-a' ? { source: 'vndb', mime: 'image/png', data: PNG } : null); }
    return real(request, ms);
  };
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('megulit-first-run-folders', '1'); localStorage.setItem('megulit-library-view-intro', '1'); } catch {}" });
  const url = `http://127.0.0.1:${server.address().port}/#%7B%7D`;
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  const open = async target => {
    await openAppPage(edge, 'home', target);
    await until('!!window.__megulitTest', '页面就绪');
    await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
    // 收藏夹可能在首帧就已填好。只数作品列表，收藏夹里同一部游戏另有一行。
    await until(`(ids=>['game-a','game-b','game-c'].every(id=>ids.includes(id))&&ids.length===${3 + extra})([...document.querySelectorAll('.lm-side .lm-group:not([data-folder]) .lm-item')].map(n=>n.dataset.openGame))`, '左栏三部作品');
  };
  if (before) await before(real);
  await open(url);
  return { edge, until, calls, open, real, temp, evaluate: js => edge.evaluate(js) };
}

const sideNames = "[...document.querySelectorAll('.lm-side .lm-items:not([hidden]) .lm-item .lm-name')].map(n=>n.textContent)";
const groupNames = "[...document.querySelectorAll('.lm-side .lm-group')].map(g=>g.querySelector('.lm-group-head span').textContent+(g.hasAttribute('data-closed')?':closed':''))";

test('库 v3 左栏：主页一行，右边是「最近」「已安装」两颗开关和收起，下面一行切分区；分组折叠有动画，重启后还折着', { skip: !hasEdge, timeout: 180000 }, async t => {
  const { evaluate, until, open } = await openLibrary(t);
  /* 结构：主页一行（右边时钟、播放键、收起左栏），下一行五个分区 */
  const top = await evaluate(`(()=>{const home=document.querySelector('.lm-side-top [data-library-home]'),fold=document.querySelector('.lm-side-top [data-side-toggle]'),
    scope=document.querySelector('.lm-side-scope'),btns=[...document.querySelectorAll('.lm-side-end button')].map(b=>b.hasAttribute('data-side-recent')?'recent':b.hasAttribute('data-side-installed')?'installed':b.hasAttribute('data-side-toggle')?'fold':'?');
    return { home:home.textContent.trim(), fold:!!fold, row:btns, sections:[...scope.querySelectorAll('[data-section]')].map(b=>b.textContent).join(), below:home.getBoundingClientRect().bottom<=scope.getBoundingClientRect().top };})()`);
  assert.deepEqual(top, { home: '主页', fold: true, row: ['recent', 'installed', 'fold'], sections: '全部,游戏,小说,漫画,影视', below: true });
  assert.deepEqual(await evaluate(groupNames), ['状态', '收藏夹', '全部作品']);

  /* 播放键：只看已安装的，左栏和主区一起收窄；再点一次回来 */
  await evaluate("document.querySelector('[data-side-installed]').click();1");
  await until(`${sideNames}.join()==='春風のソナタ,霧の館' || ${sideNames}.join()==='霧の館,春風のソナタ'`, '只剩装着的两部');
  assert.equal(await evaluate("document.querySelector('[data-side-installed]').getAttribute('aria-pressed')"), 'true');
  assert.equal(await evaluate("[...document.querySelectorAll('.lm-grid .lm-card')].map(n=>n.dataset.memberId).sort().join()"), 'game-a,game-b', '主区也只剩装着的');
  await evaluate("document.querySelector('[data-side-installed]').click();1");
  await until(`${sideNames}.length===3`, '三部都回来');

  /* 时钟：按最近打开分段（最近 / 某月 / 没打开过） */
  await evaluate("document.querySelector('[data-side-recent]').click();1");
  await until(`${groupNames}.includes('最近')`, '分出「最近」');
  const segments = await evaluate(groupNames);
  assert.equal(segments[0], '状态');
  assert.equal(segments[2], '最近', '「最近」一段在收藏夹下面');
  assert.ok(segments.includes('还没开始'), '没打开过的一段：' + segments.join());
  assert.equal(await evaluate("document.querySelector('.lm-group[data-group=\"recent\"] .lm-name').textContent"), '霧の館');
  await evaluate("document.querySelector('[data-side-recent]').click();1");
  await until(`${groupNames}.at(-1)==='全部作品'`, '回到全部作品');

  /* 折叠：点组头收起，180ms 收完；重启后还是收着 */
  await evaluate("document.querySelector('.lm-group[data-group=\"all\"] [data-toggle-group]').click();1");
  const folding = await evaluate(`(()=>{const body=document.querySelector('.lm-group[data-group="all"] .lm-group-body'),s=getComputedStyle(body);
    return { transition:s.transitionProperty.includes('grid-template-rows') && s.transitionDuration.split(',')[0].trim(), hidden:body.querySelector('.lm-items').hidden };})()`);
  assert.deepEqual(folding, { transition: '0.18s', hidden: true }, '收起有 180ms 的高度动画，多选和键盘立刻就不认这组了');
  await sleep(400);
  assert.equal(await evaluate("Math.round(document.querySelector('.lm-group[data-group=\"all\"] .lm-group-body').getBoundingClientRect().height)"), 0, '收完高度是 0');
  await evaluate("document.querySelector('.lm-group[data-group=\"status\"] [data-toggle-group]').click();1");
  // 同一带片段的网址再次导航可能不换文档。省略 URL 走 Page.reload，并验证确实重启了页面。
  await evaluate('window.beforeLibraryReload=true');
  await open();
  assert.equal(await evaluate('!!window.beforeLibraryReload'), false);
  await until(`${groupNames}.length===3`, '重启后左栏画好');
  assert.deepEqual(await evaluate(groupNames), ['状态:closed', '收藏夹', '全部作品:closed'], '重启后折叠的组还是折着');
  await evaluate("document.querySelector('.lm-group[data-group=\"all\"] [data-toggle-group]').click();1");
  await until("!document.querySelector('.lm-group[data-group=\"all\"]').hasAttribute('data-closed')", '再点展开');
});

test('库 v3 主页大卡：有合格 CG 时铺 CG 横幅，按钮 36px 同高，「继续游玩」启动这部；没有任何模糊的封面底', { skip: !hasEdge, timeout: 120000 }, async t => {
  const { evaluate, until, calls } = await openLibrary(t);
  await until("!!document.querySelector('.lm-hero[data-cg] .lm-recent-cg img')", 'CG 横幅');
  const hero = await evaluate(`(()=>{const h=document.querySelector('.lm-hero'),acts=[...h.querySelectorAll('.lm-hero-acts button')];
    return { title:h.querySelector('.lm-recent-body strong').textContent, acts:acts.map(b=>b.textContent.trim()), heights:acts.map(b=>Math.round(b.getBoundingClientRect().height)),
      stats:[...h.querySelectorAll('.lm-stat')].map(s=>s.firstElementChild.tagName+'>'+s.lastElementChild.textContent), cg:h.querySelector('.lm-recent-cg img').src.startsWith('data:image/png') };})()`);
  assert.deepEqual(hero, { title: '霧の館', acts: ['继续游玩', '详情'], heights: [36, 36], stats: ['B>阅读', 'B>已读字数', 'B>上次打开'], cg: true }, '标题、两颗同高的按钮、数字在上标签在下');
  const blurred = await evaluate(`[...document.querySelectorAll('#library-results *')].filter(n=>/blur\\(/.test(getComputedStyle(n).filter)).map(n=>n.className)`);
  assert.deepEqual(blurred, [], '库里没有拿图片模糊当底的元素');
  const before = calls.length;
  await evaluate("document.querySelector('.lm-hero [data-continue-game]').click();1");
  await until("!!document.querySelector('dialog[open]')", '启动前先问怎么玩（原有的启动流程）');
  assert.ok(calls.slice(before).some(([action]) => action !== 'detail_banner'), '「继续游玩」走的是大卡这部的启动流程：' + JSON.stringify(calls.slice(before)));
  await evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());1");
  await evaluate("document.querySelector('.lm-hero .lm-hero-acts .mg-btn:not(.mg-btn-primary)').click();1");
  await until("!!document.querySelector('.lm-detail')", '「详情」打开这部的详情');
});

test('库 v3 主页大卡：没有合格 CG 时是清晰封面加纯色底', { skip: !hasEdge, timeout: 120000 }, async t => {
  const { evaluate, until, calls } = await openLibrary(t, { cg: false });
  await until("document.querySelectorAll('.lm-hero').length===1", '大卡');
  await sleep(800);
  assert.deepEqual(await evaluate("[document.querySelector('.lm-hero').hasAttribute('data-cg'), document.querySelectorAll('.lm-hero .lm-recent-cg img').length]"), [false, 0]);
});

test('库 v3：不分组时没有「没设状态」这一组；多选后右键出菜单；底栏的添加、管理下载、更多都在且能点', { skip: !hasEdge, timeout: 120000 }, async t => {
  const { evaluate, until } = await openLibrary(t);
  assert.equal(await evaluate("document.querySelector('.lm-toolbar [data-pref=grouping]').value"), 'none', '默认不分组');
  assert.deepEqual(await evaluate("[...document.querySelectorAll('.lm-main .lm-section-head span')].map(n=>n.textContent)"), [], '不分组时主区没有组标题，没有「没设状态」');
  /* 底栏三颗 */
  const bar = await evaluate(`[...document.querySelectorAll('.lm-statusbar > button')].map(b=>{const r=b.getBoundingClientRect(),s=getComputedStyle(b);
    return [b.matches('[data-add]')?'add':b.matches('[data-downloads]')?'downloads':b.matches('[data-more]')?'more':'?', b.textContent.trim(), r.width>0&&r.height>0&&s.visibility==='visible'&&s.pointerEvents!=='none'&&!b.disabled];})`);
  assert.deepEqual(bar, [['add', '添加', true], ['downloads', '管理下载', true], ['more', '更多', true]], '三颗都在、看得见、能点');
  await evaluate("document.querySelector('.lm-statusbar [data-add]').click();1");
  await until("document.querySelector('.rs-dialog')?.open&&!document.querySelector('.lm-menu')", '「添加」直接打开窗口');
  await evaluate("document.querySelector('.rs-dialog [data-close]').click();1");
  const closeMenu = async () => { await evaluate("document.querySelector('.lm-menu').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1"); await until("!document.querySelector('.lm-menu')", '按 Esc 关菜单'); };
  await evaluate("document.querySelector('.lm-statusbar [data-more]').click();1");
  await until("!!document.querySelector('.lm-menu')", '「更多」弹出菜单');
  await closeMenu();
  await evaluate("document.querySelector('.lm-statusbar [data-downloads]').click();1");
  await until("!!document.querySelector('dialog.dl-panel[open]')", '「管理下载」打开下载页');
  await evaluate("document.querySelector('dialog.dl-panel')?.close();1");
  /* 多选两部，右键出整批的菜单 */
  const card = id => `document.querySelector('.lm-grid .lm-card[data-member-id="${id}"] .lm-card-hit')`;
  await evaluate(`${card('game-a')}.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));${card('game-b')}.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));1`);
  await until("document.querySelector('.lm-picked-count')?.textContent==='已选 2 项'", '选了两部');
  await evaluate(`(()=>{const r=${card('game-b')}.getBoundingClientRect();${card('game-b')}.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}));return 1})()`);
  await until("!!document.querySelector('.lm-menu')", '右键菜单');
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.querySelector('.lm-menu')?.remove();1");
});

test('库 v3：打开的收藏夹里「只看已安装的」同样生效', { skip: !hasEdge, timeout: 120000 }, async t => {
  const { evaluate, until } = await openLibrary(t, { before: real => real({ action: 'library_collection_create', name: '想玩的', items: ['game:game-b', 'game:game-c'] }) });
  const cards = "[...document.querySelectorAll('.lm-main .lm-card')].map(n=>n.dataset.memberId).sort().join()";
  await until("!!document.querySelector('.lm-side [data-open-folder]')", '左栏有收藏夹');
  await evaluate("document.querySelector('.lm-side [data-open-folder]').click();1");
  await until(`${cards}==='game-b,game-c'`, '右边是收藏夹里的两部');
  await evaluate("document.querySelector('[data-side-installed]').click();1");
  await until("document.querySelector('[data-side-installed]').getAttribute('aria-pressed')==='true'", '开关按下');
  await sleep(500);
  assert.equal(await evaluate(cards), 'game-b', '收藏夹里没装的那部也收起来');
});

test('库 v3 主页大卡：编辑里改了 VNDB 关联，大卡换成新作品的 CG（不沿用旧的缓存）', { skip: !hasEdge, timeout: 120000 }, async t => {
  /* 关联前这部在 VNDB 上没有合格截图；改到 v17 后有 */
  let linked = '';
  const { evaluate, until, real, temp } = await openLibrary(t, { cg: request => request.id === 'game-a' && linked === 'v17' ? { source: 'vndb', mime: 'image/png', data: PNG } : null });
  await until("document.querySelectorAll('.lm-hero').length===1", '大卡');
  await sleep(800);
  assert.equal(await evaluate("document.querySelector('.lm-hero').hasAttribute('data-cg')"), false, '关联前没有 CG');
  await real({ action: 'save_game', id: 'game-a', title: '霧の館', executable: path.join(temp, 'games', 'game-a', 'game.exe'), vndb: 'v17' });
  linked = 'v17';
  /* 和编辑窗保存后一样：重新取库，重画 */
  await evaluate("document.querySelector('#refresh-library').click();1");
  await until("!!document.querySelector('.lm-hero[data-cg] .lm-recent-cg img')", '改了关联后换上新作品的 CG');
});

test('库大卡反复换作品后只保留当前 CG，同一作品重画不再取图', { skip: !hasEdge, timeout: 120000 }, async t => {
  const { edge, evaluate, until, real, temp, calls } = await openLibrary(t);
  await until("!!document.querySelector('.lm-hero[data-cg] img')", '首张横幅');
  await evaluate(`(() => {
    window.pictures = [];
    window.Image = new Proxy(Image, { construct(factory, args) {
      const img = Reflect.construct(factory, args);
      pictures.push(new WeakRef(img));
      if (window.holdNext) {
        window.holdNext = false;
        img.addEventListener('load', event => {
          event.stopImmediatePropagation();
          window.finishOld = () => img.onload();
        }, { once: true });
      }
      return img;
    } });
  })()`);
  const requests = () => calls.filter(([action]) => action === 'detail_banner').length;
  const start = requests();
  const relink = async n => {
    await real({ action: 'save_game', id: 'game-a', title: '霧の館', executable: path.join(temp, 'games', 'game-a', 'game.exe'), vndb: 'v' + n });
    /* 启动时的那次扫描还没完时按钮是灰的，点了不算：等它能点 */
    await until("!document.querySelector('#refresh-library')?.disabled", '刷新按钮能点');
    await evaluate("document.querySelector('#refresh-library').click();1");
  };
  const displayed = n => until(`document.querySelector('.lm-hero[data-cg] [data-cg-work="v${n}"] img')?.naturalWidth === 1`, '新作品横幅 ' + n);
  for (let n = 17; n < 25; n++) { await relink(n); await displayed(n); }
  assert.equal(requests() - start, 8);
  const shown = await evaluate(`(() => {
    const before = document.querySelector('.lm-recent-cg img');
    document.querySelector('[data-side-recent]').click();
    const after = document.querySelector('.lm-recent-cg img');
    return !!after && before !== after && after.src === before.src;
  })()`);
  assert.equal(shown, true, '侧栏重画时同步显示同一张横幅');
  assert.equal(requests() - start, 8);
  await edge.send('HeapProfiler.collectGarbage');
  const retained = await evaluate(`pictures.filter(ref => ref.deref()?.src === 'data:image/png;base64,${PNG}').length`);
  assert.ok(retained <= 1, '仍持有 ' + retained + ' 张横幅');
  await evaluate('window.holdNext = true');
  await relink(25);
  await until('!!window.finishOld', '待解码的旧作品');
  await relink(26);
  await displayed(26);
  assert.equal(await evaluate(`(() => {
    const current = document.querySelector('.lm-recent-cg img');
    finishOld();
    return current === document.querySelector('.lm-recent-cg img');
  })()`), true, '上个作品的图片晚到不能替换新横幅');
});

/* 12-19 店主：点「新建收藏夹」后左栏滚到了选中的那部游戏，还得往上翻回去填名字；「状态」「全部作品」「收藏夹」这些分组标题比下面的「新建收藏夹」还小 */
test('库左栏：新建收藏夹时停在命名的地方，不跳到选中的游戏；分组标题不比项小', { skip: !hasEdge, timeout: 120000 }, async t => {
  const { evaluate, until } = await openLibrary(t, { extra: 40 });
  const heads = await evaluate(`(()=>{const f=n=>getComputedStyle(n),h=f(document.querySelector('.lm-side .lm-group-head span')),i=f(document.querySelector('.lm-side [data-new-folder] .lm-name')),g=f(document.querySelector('.lm-side .lm-items .lm-item'));
    return {head:parseFloat(h.fontSize),row:parseFloat(i.fontSize),item:parseFloat(g.fontSize),bold:Number(h.fontWeight)>Number(i.fontWeight)};})()`);
  assert.ok(heads.head >= heads.row && heads.head >= heads.item, `分组标题 ${heads.head}px 不比「新建收藏夹」${heads.row}px、作品 ${heads.item}px 小`);
  assert.ok(heads.bold, '分组标题比项粗，一眼看得出是上一层');
  /* 选中最下面那部，左栏回到顶上，再点「新建收藏夹」 */
  await evaluate("(()=>{const all=document.querySelectorAll('.lm-side .lm-group:not([data-folder]) .lm-items .lm-item');all[all.length-1].click();return 1})()");
  await until("!!document.querySelector('.lm-side .lm-item.is-current')&&!!document.querySelector('.lm-detail')", '选中最下面那部');
  await evaluate("document.querySelector('.lm-list').scrollTop=0;1");
  await sleep(200);
  await evaluate("document.querySelector('.lm-side [data-new-folder]').click();1");
  await until("!!document.querySelector('.lm-side .lm-folder-form input')", '出现收藏夹命名框');
  await sleep(300);
  const view = await evaluate(`(()=>{const list=document.querySelector('.lm-list'),b=list.getBoundingClientRect(),input=document.querySelector('.lm-side .lm-folder-form input'),r=input.getBoundingClientRect();
    return {top:Math.round(list.scrollTop),inside:r.top>=b.top&&r.bottom<=b.bottom,focused:document.activeElement===input};})()`);
  assert.deepEqual(view, { top: 0, inside: true, focused: true }, '左栏停在顶上，命名框看得见、光标在里面');
});

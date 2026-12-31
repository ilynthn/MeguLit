// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库主题（web/library-themes.js，存在 megulit-library-edition）：「标准」是原来的新版库，「原创」是原来的旧版游戏库。
   - 旧偏好迁移：存过 old 的人打开就是原创主题（不改写存的值），存过 new 或没存过的是标准主题。
   - 默认标准：存过旧版显示方式的人也先看到标准；标准里不出现原创那三种显示方式的 LED 开关。
   - 主题选择窗（第一次进库、库的「更多」、设置里那一格）每个主题一张缩略图，点一张实时预览，「使用这个主题」才保存。
   - 切到原创：照原样，用的是之前存的那种显示方式（megulit-library-view / megulit-library-wall 不动），LED 开关回来；切回标准，它自己的状态（megulit-library-manage）还在。
   - 自己画库的主题（render）拿到和标准主题同一份库数据。
   - 设置搜索找得到这一项，点结果落到这一格。
   浏览器部分让真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，作品是虚构的，书架由测试代答，不联网）；没装 Edge 时跳过。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const { fields } = require('../services/settings-schema.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);

test('设置搜索：搜「库主题」、主题名、旧叫法或拼音都找得到库主题这一项', async () => {
  const { globalSearchEntries, matchesSetting } = await web('settings-search.js');
  const entry = globalSearchEntries({ fields }, {}).find(one => one.key === 'libraryEdition');
  assert.equal(entry?.scope, 'library');
  for (const query of ['库主题', '原创', '旧版游戏库', '新版作品库', 'jiubanyouxiku', 'Library theme', 'Classic library', 'ライブラリのテーマ', '従来のライブラリ']) assert(matchesSetting(entry, query), query);
});

test('库主题：旧的 old 偏好打开原创主题；默认标准且不显示三种显示方式的开关；选择窗带缩略图实时预览，设置里切到原创用回之前的显示方式，切回标准状态还在；自己画库的主题拿到同一份数据', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-edition-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const db = require('../services/store.cjs').openStore(root);
    for (const [id, title] of [['game-a', '霧の館'], ['game-b', '春風のソナタ']]) db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, title, JSON.stringify({ library: { engine: 'KiriKiri' } }));
    db.close();
  }
  const service = startService(root), real = service.call;
  service.call = (request, ms) => request?.action === 'novel_shelf' ? Promise.resolve({ books: [], collections: [], totals: {}, categoryLabels: {} })
    : request?.action === 'remote_game_library' ? Promise.resolve(request.operation === 'search' ? { items: [], errors: [], done: true, cursor: null } : { groups: [], done: true, total: 0, completed: 0 })
    : real(request, ms);
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(`(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());return ${js};})()`).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  /* 一个用过旧版的人：存过「简单网格」和 1.0 的开关；新版也存过自己的列表布局。管理视图启动时读本机设置，所以存好以后重新载入 */
  const manage = JSON.stringify({ layout: 'rows' });
  await edge.evaluate(`localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');localStorage.setItem('megulit-library-wall','off');localStorage.setItem('megulit-library-manage',${JSON.stringify(manage)});location.reload();1`);
  await sleep(500);
  await until('!!window.__megulitTest', '重新载入');
  const go = route => edge.evaluate(`window.__megulitTest.navigate(${JSON.stringify(route)});1`);
  const led = "(()=>{const n=document.querySelector('.library-wall-toggle');return n?getComputedStyle(n).display+':'+n.dataset.view:'none';})()";
  /* 1.4.46 以前选过旧版游戏库的人：存的是 old，打开就是原创主题，用的是之前的简单网格 */
  await go('library');
  await until("document.querySelector('#library-results') && !document.querySelector('#library-results').classList.contains('lib-manage') && document.querySelector('.library-wall-toggle')?.dataset.view === 'list'", '旧的 old 偏好打开原创主题');
  assert.match(await edge.evaluate(led), /^(?!none).+:list$/);
  assert.equal(await edge.evaluate("!!document.querySelector('.lib-theme-chooser')"), false, '原创主题不弹第一次的选择窗');
  assert.equal(await edge.evaluate("localStorage.getItem('megulit-library-edition')"), 'old', '迁移只是认旧值，不改写');
  await edge.evaluate("localStorage.removeItem('megulit-library-edition');1");
  await go('home');
  const pick = async theme => {
    await go('settings');
    await until("!!document.querySelector('.settings-nav [data-section=\"library\"]')", '设置页');
    await edge.evaluate("document.querySelector('.settings-nav [data-section=\"library\"]').click();1");
    await until("!!document.querySelector('.settings-content .sc-tiles [data-library-theme] svg.lib-theme-thumb')", '库主题在「库里显示什么」那组里，带当前主题的缩略图');
    const before = await edge.evaluate("document.querySelector('.settings-content [data-library-theme]').dataset.libraryTheme");
    await edge.evaluate("document.querySelector('.settings-content [data-library-theme]').click();1");
    await until("document.querySelector('.lib-theme-chooser.is-anchored')?.querySelectorAll('svg.lib-theme-thumb').length === 2", '设置里打开同一个带缩略图的选择窗');
    const placed = await edge.evaluate("(()=>{const c=document.querySelector('.lib-theme-chooser').getBoundingClientRect();return c.top>=0&&c.bottom<=innerHeight&&c.left>=0&&c.right<=innerWidth;})()");
    assert.ok(placed, '选择窗整个在窗口里');
    await edge.evaluate(`document.querySelector('.lib-theme-chooser [data-preview-theme="${theme}"]').click();document.querySelector('.lib-theme-chooser [data-theme-apply]').click();1`);
    await until(`!document.querySelector('.lib-theme-chooser') && document.querySelector('.settings-content [data-library-theme]')?.dataset.libraryTheme === '${theme}'`, '保存后那一格换成新主题');
    return before;
  };

  await go('library');
  await until("document.querySelector('#library-results')?.classList.contains('lib-manage')", '默认是新版作品库');
  assert.match(await edge.evaluate(led), /^none/, '新版里没有三种显示方式的开关');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-main').dataset.layout"), 'rows', '新版用自己存的布局');

  const hint = 'document.querySelector(".lib-theme-chooser")';
  // the chooser opens after the library paints; wait for it like every other step here instead of reading it once
  await until(`!!${hint} && ${hint}.textContent.includes('原创') && ${hint}.textContent.includes('标准') && ${hint}.offsetWidth <= 336`, '第一次进标准主题显示主题选择窗');
  assert.deepEqual(await edge.evaluate(`[...${hint}.querySelectorAll('.lib-theme-card')].map(card => [card.dataset.previewTheme, card.querySelector('svg.lib-theme-thumb')?.getBoundingClientRect().width > 100])`),
    [['standard', true], ['original', true]], '每个主题一张带缩略图的卡片');
  const preview = theme => edge.evaluate(`${hint}.querySelector('[data-preview-theme="${theme}"]').click();1`);
  const selected = () => edge.evaluate(`${hint}?.querySelector('[aria-pressed="true"]')?.dataset.previewTheme`);
  const saved = () => edge.evaluate("localStorage.getItem('megulit-library-edition')");
  assert.equal(await selected(), 'standard', '默认选中当前的标准主题');
  const position = () => edge.evaluate(`(() => { const {x,y} = ${hint}.getBoundingClientRect(); return [x,y]; })()`);
  // the chooser stands in the page and comes in with it: its place counts once that entrance is over
  await until(`!document.getAnimations().some(a => a.playState === 'running' && a.effect?.target?.contains(${hint}))`, '页面进场动画结束');
  const original = await position();
  await preview('original');
  assert.deepEqual(await position(), original, '切换预览时按钮位置固定');
  assert.equal(await selected(), 'original');
  assert.match(await edge.evaluate(led), /^(?!none).+:list$/, '旧版实时预览使用之前的网格');
  assert.equal(await saved(), null, '预览不写设置');
  await preview('standard');
  assert.equal(await selected(), 'standard');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-main').dataset.layout"), 'rows', '即时切回原有新版布局');
  await preview('original');
  await edge.evaluate(`${hint}.querySelector('[data-theme-close]').click();1`);
  assert.match(await edge.evaluate(led), /^none/, '关闭时撤销旧版预览');
  assert.equal(await edge.evaluate(`!!${hint}`), false, '可以直接关闭');
  assert.equal(await edge.evaluate("localStorage.getItem('megulit-library-edition')"), null, '关闭不改库主题');
  await go('home');
  await go('library');
  await until("!!document.querySelector('#library-results.lib-manage .lm-main')", '再次进入新版库');
  assert.equal(await edge.evaluate(`!!${hint}`), false, '离开再进不会重复提示');
  const more = async () => {
    await edge.evaluate("document.querySelector('.lm-statusbar [data-more]').click();1");
    const item = await edge.evaluate("Array.from(document.querySelectorAll('.lm-menu-item')).find(b=>b.textContent.includes('库主题'))?.dataset.menu");
    assert.ok(item, '右下角更多提供库主题');
    await edge.evaluate(`document.querySelector('.lm-menu-item[data-menu="${item}"]').click();1`);
    await until(`!!${hint}`, '已关闭的首次选择可从更多重新打开');
  };
  const apply = () => edge.evaluate(`${hint}.querySelector('[data-theme-apply]').click();1`);
  await more();
  assert.equal(await selected(), 'standard');
  await preview('original');
  assert.equal(await saved(), null);
  await apply();
  assert.equal(await saved(), 'original');
  const classicSwitch = "document.querySelector('.field-search #library-edition')";
  assert.ok(await edge.evaluate(classicSwitch+'.offsetWidth>0'), '旧版工具栏也能切回来');
  await edge.evaluate(classicSwitch+'.click();1');
  assert.equal(await selected(), 'original');
  await preview('standard');
  await until("!!document.querySelector('#library-results.lib-manage .lm-main')", '从旧版预览新版');
  assert.equal(await saved(), 'original');
  await edge.evaluate(`${hint}.querySelector('[data-theme-close]').click();1`);
  assert.equal(await saved(), 'original');
  assert.match(await edge.evaluate(led), /^(?!none).+:list$/, '关闭时撤销新版预览');
  await edge.evaluate(classicSwitch+'.click();1');
  await preview('standard');
  await apply();
  assert.equal(await saved(), 'standard');
  assert.equal(await edge.evaluate("document.querySelector('#library-results').inert || document.querySelector('.field-search').inert"), false);
  await more();
  await edge.evaluate(`${hint}.querySelector('[data-theme-close]').click();1`);
  assert.equal(await pick('original'), 'standard', '设置里显示已确认的标准主题');
  assert.deepEqual(await edge.evaluate("['megulit-library-edition','megulit-library-view','megulit-library-wall','megulit-library-manage'].map(k=>localStorage.getItem(k))"),
    ['original', 'list', 'off', manage], '只写 megulit-library-edition，两个主题的旧数据都不动');
  await go('library');
  await until("document.querySelector('#library-results') && !document.querySelector('#library-results').classList.contains('lib-manage')", '原创主题');
  assert.match(await edge.evaluate(led), /^(?!none).+:list$/, '原创用回之前存的简单网格，开关回来');

  assert.equal(await edge.evaluate(`!!${hint}`), false, '原创不显示选择窗');
  assert.equal(await pick('standard'), 'original');
  await go('library');
  await until("document.querySelector('#library-results')?.classList.contains('lib-manage')", '切回标准');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-main').dataset.layout"), 'rows', '标准主题的状态还在');
  assert.equal(await edge.evaluate("localStorage.getItem('megulit-library-view')"), 'list', '原创的显示方式也还在');

  assert.equal(await edge.evaluate(`!!${hint}`), false, '切回标准时记住已关闭');
  await edge.evaluate("localStorage.removeItem('megulit-library-view-intro');location.reload();1");
  await sleep(500);
  await until('!!window.__megulitTest', '新配置就绪');
  await go('library');
  await until(`!!${hint}`, '首次提示入口');
  await preview('original');
  assert.equal(await saved(), 'standard', '已有标准偏好，预览仍不得提前保存');
  await edge.send('Input.dispatchKeyEvent', {type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await edge.send('Input.dispatchKeyEvent', {type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await until(`!${hint} && !!document.querySelector('#library-results.lib-manage')`, 'Esc 恢复标准并关闭选择窗');
  assert.equal(await saved(), 'standard');
  await edge.evaluate("localStorage.removeItem('megulit-library-view-intro');location.reload();1");
  await sleep(500);
  await until('!!window.__megulitTest', '重新进入选择流程');
  await go('library');
  await until(`!!${hint}`, '首次选择');
  await preview('original');
  await edge.evaluate(`${hint}.querySelector('[data-theme-apply]').click();1`);
  assert.equal(await saved(), 'original', '确认后保存选择');
  assert.equal(await edge.evaluate("document.querySelector('#library-results').inert || document.querySelector('.field-search').inert"), false, '确认后游戏和搜索都能操作');
  assert.match(await edge.evaluate(led), /^(?!none).+:list$/, '确认后留在所选的原创主题');
  await go('home');
  await go('library');
  await until("document.querySelector('.library-wall-toggle')?.dataset.view === 'list'", '重进保留已确认的原创主题');
  assert.equal(await pick('standard'), 'original', '设置和首次确认使用同一选项');
  assert.equal(await edge.evaluate(`!!${hint}`), false);
  for (const width of [1440, 1024, 800]) {
    await edge.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    const layout = await edge.evaluate(`(() => {
      const tile = document.querySelector('.lm-view-tile'), label = tile.querySelector('.settings-label');
      const control = tile.querySelector('.lib-theme-current');
      return [label.offsetHeight, label.scrollWidth <= label.clientWidth, control.getBoundingClientRect().right <= tile.getBoundingClientRect().right + 1];
    })()`);
    assert.ok(layout[0] > 0 && layout[0] <= 24 && layout[1] && layout[2], '库主题名称横排完整，当前主题按钮不溢出 ' + width + ' ' + layout);
  }
  await edge.send('Emulation.setDeviceMetricsOverride', { width:1440, height:900, deviceScaleFactor:1, mobile:false });

  /* 仍在设置页，直接搜索，避免再次导航异步替换已经找到的搜索结果。 */
  await until("!!document.querySelector('input.settings-search')", '设置搜索框');
  await edge.evaluate("(()=>{const i=document.querySelector('input.settings-search');i.focus();i.value='库主题';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()");
  await until("[...document.querySelectorAll('.settings-search-results [data-result]')].some(n=>/库主题/.test(n.textContent))", '搜索结果里有库主题');
  await edge.evaluate("[...document.querySelectorAll('.settings-search-results [data-result]')].find(n=>/库主题/.test(n.textContent)).click();1");
  await until("document.querySelector('.settings-content [data-search-key=\"libraryEdition\"]')?.matches('.sc-flash, :focus-within')", '落到库主题这一格');

  /* 第三个主题以后自己画库：注册一个只列名字的主题，选中后它画整个结果区，拿到的是和标准主题同一份数据；换回标准时先清理 */
  await edge.evaluate(`import('./library-themes.js').then(m => { m.registerLibraryTheme({ id: 'probe', names: { zh: '探针' }, thumbnail: '<svg class="lib-theme-thumb" viewBox="0 0 136 80"></svg>', merged: true, view: () => 'probe',
    render(host, library) { host.innerHTML = '<ol class="probe-list">' + library.filtered().map(item => '<li>' + item.title + '</li>').join('') + '</ol>'; return () => { window.__probeStopped = true; }; } });
    return m.saveLibraryTheme('probe'); })`);
  await go('library');
  await until("document.querySelector('#library-results')?.dataset.libraryTheme === 'probe'", '自己画库的主题接管结果区');
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('#library-results .probe-list li')].map(li => li.textContent).sort()"), ['春風のソナタ', '霧の館'], '拿到的作品和标准主题一样');
  assert.equal(await edge.evaluate("document.querySelector('#library-results').classList.contains('lib-manage')"), false);
  await edge.evaluate("import('./library-themes.js').then(m => m.saveLibraryTheme('standard'))");
  await go('home');
  await go('library');
  await until("!!document.querySelector('#library-results.lib-manage .lm-main')", '换回标准主题');
  assert.deepEqual(await edge.evaluate("[!!window.__probeStopped, document.querySelector('#library-results').dataset.libraryTheme ?? null]"), [true, null], '离开时那个主题的清理跑过');
});

/* 评审 #2500：自己画库的主题不能依赖先进过标准主题——第一次进库就要拿到书和收藏夹；离开库这一页时要调用它的清理 */
test('自己画库的主题：没进过标准主题，第一次进库就拿到书和收藏夹；切到别的页面时调用它的清理', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-theme-data-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const db = require('../services/store.cjs').openStore(root);
    db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run('game-a', '霧の館', '{}');
    db.close();
  }
  const service = startService(root), real = service.call;
  const book = { id: 'novel-t1', title: '銀河鉄道の夜', author: '宮沢賢治', format: 'epub', classification: { kind: 'novel' } };
  service.call = (request, ms) => request?.action === 'novel_shelf' ? Promise.resolve({ books: [book], collections: [], totals: {}, categoryLabels: {} })
    : request?.action === 'remote_game_library' ? Promise.resolve(request.operation === 'search' ? { items: [], errors: [], done: true, cursor: null } : { groups: [], done: true, total: 0, completed: 0 })
    : real(request, ms);
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(`(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());return ${js};})()`).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  await edge.evaluate(`import('./library-themes.js').then(m => { window.__seen = []; m.registerLibraryTheme({ id: 'probe', names: { zh: '探针' }, thumbnail: '', merged: true, view: () => 'probe',
    render(host, library) { window.__seen.push([library.filtered().map(item => item.title).sort().join('|'), library.libraryCollections() !== null]); host.textContent = 'probe'; return () => { window.__probeStopped = (window.__probeStopped || 0) + 1; }; } });
    return m.saveLibraryTheme('probe'); })`);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("(window.__seen || []).some(([titles, folders]) => titles === '銀河鉄道の夜|霧の館' && folders)", '第一次进库就拿到书和收藏夹');
  assert.equal(await edge.evaluate('window.__seen.length - (window.__probeStopped || 0)'), 1, '还在库里时留着当前这一次的画面');
  await edge.evaluate("window.__megulitTest.navigate('home');1");
  await until('window.__seen.length === window.__probeStopped', '离开库这一页时调用清理');
});

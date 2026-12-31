// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 统一库阶段 3：收藏夹（手动 + 动态，成员可以是游戏也可以是书）和书的卷册叠成一张卡。
   - 收藏夹存在两张新表里（services/library-collections.cjs），不动旧表：游戏的系列合集（series 表）照旧，书架的分组照旧。
   - 阶段 1 存在本机的动态收藏夹一次搬进表；搬失败时一行不写，页面照旧用本机那份，本机那份始终不删。
   - 书架叠成一摞的书（book-stacks.js，书架页面和作品库共用）在作品库里是一张卡，点开在主区看这一摞。
   浏览器部分让真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，作品和书是虚构的，书架由测试代答，不联网）；没装 Edge 时跳过。 */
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

function tempRoot(t, name) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), name)), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  t.after(() => { try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  return root;
}

test('收藏夹表：建、加（重复不重复加）、移出、改名、删除交回原样；动态的不能手动加；旧表一行不动', t => {
  const root = tempRoot(t, 'megulit-folders-');
  const store = require('../services/store.cjs'), folders = require('../services/library-collections.cjs');
  const db = store.openStore(root);
  try {
    db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run('game-a', '霧の館', '{}');
    const series = require('../services/series.cjs');
    series.handle(db, root, { action: 'series_create', name: '霧シリーズ', gameIds: ['game-a'] });
    const before = db.prepare('SELECT COUNT(*) n FROM series').get().n + ':' + db.prepare('SELECT COUNT(*) n FROM series_memberships').get().n;
    const call = request => folders.handle(db, root, request);
    const { id } = call({ action: 'library_collection_create', name: '  想读的  ', items: ['game:game-a'] });
    assert.deepEqual(call({ action: 'library_collection_add', id, items: ['book:novel-x', 'game:game-a'] }), { id, added: 1 }, '已经在里面的不再加');
    assert.deepEqual(call({ action: 'library_collections' }).collections.map(one => [one.name, one.items, one.dynamic]), [['想读的', ['game:game-a', 'book:novel-x'], false]]);
    assert.throws(() => call({ action: 'library_collection_add', id, items: ['C:/Users/x'] }), /COLLECTION_INVALID/, '成员 id 只认 game: / book: 前缀');
    call({ action: 'library_collection_remove', id, items: ['game:game-a'] });
    call({ action: 'library_collection_rename', id, name: '周末读' });
    assert.deepEqual(call({ action: 'library_collections' }).collections.map(one => [one.name, one.items]), [['周末读', ['book:novel-x']]]);
    const dynamic = call({ action: 'library_collection_create', name: '长篇', rules: { filters: { length: ['long'] }, scope: 'all' } }).id;
    assert.throws(() => call({ action: 'library_collection_add', id: dynamic, items: ['game:game-a'] }), /COLLECTION_DYNAMIC/);
    assert.deepEqual(call({ action: 'library_collection_delete', id }), { deleted: id, collection: { name: '周末读', rules: null, items: ['book:novel-x'] } }, '删除时交回原样，页面可以拿它重建');
    assert.deepEqual(call({ action: 'library_collections' }).collections.map(one => [one.name, one.dynamic, one.rules]), [['长篇', true, { filters: { length: ['long'] }, scope: 'all' }]]);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM library_collection_items WHERE collection_id=?').get(id).n, 0, '成员行跟着删');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM series').get().n + ':' + db.prepare('SELECT COUNT(*) n FROM series_memberships').get().n, before, '游戏的系列合集一行不动');
  } finally { db.close(); }
});

test('一次搬入：同一个 key 只搬一次；整批失败时一行不写、不记搬过，下次再试能搬成', t => {
  const root = tempRoot(t, 'megulit-folders-import-');
  const db = require('../services/store.cjs').openStore(root), folders = require('../services/library-collections.cjs');
  try {
    const call = request => folders.handle(db, root, request);
    const local = [{ name: '长篇', rules: { filters: { length: ['long'] }, scope: 'all' } }, { name: '乙女', rules: { filters: {}, scope: 'otome' } }];
    assert.throws(() => call({ action: 'library_collection_import', key: 'manage-dynamic', collections: [local[0], { name: '' }] }), /COLLECTION_INVALID/);
    assert.deepEqual(call({ action: 'library_collections' }), { collections: [], imports: [] }, '失败的那批一行没写，也没记成搬过');
    assert.equal(call({ action: 'library_collection_import', key: 'manage-dynamic', collections: local }).imported, 2);
    assert.deepEqual(call({ action: 'library_collection_import', key: 'manage-dynamic', collections: local }), { imported: 0, skipped: true }, '再来一次不重复搬');
    const state = call({ action: 'library_collections' });
    assert.deepEqual([state.imports, state.collections.map(one => [one.name, one.dynamic, one.rules.scope])], [['manage-dynamic'], [['长篇', true, 'all'], ['乙女', true, 'otome']]]);
  } finally { db.close(); }
});

test('书的卷册：书架页面和作品库用同一份规则叠书（手动分组优先、拆出来的不进自动分组、不到两本不成摞）', async () => {
  const { bookStacks, parseShelfLayout } = await web('book-stacks.js');
  const shelf = {
    books: [{ id: 'b1', editions: [{ id: 'b1-zh' }] }, { id: 'b2' }, { id: 'b3' }, { id: 'b4' }, { id: 'b5' }],
    collections: [{ id: 'collection-auto', title: 'ブラックジャック', books: ['b1', 'b2', 'b3'] }, { id: 'collection-two', title: '二冊', books: ['b4', 'b5'] }]
  };
  const layout = parseShelfLayout(JSON.stringify({ collections: [{ id: 'mine', title: '手で分けた', books: ['b1-zh', 'b4'] }], standalone: ['b2'] }));
  assert.deepEqual(bookStacks(shelf, layout).map(stack => [stack.id, stack.books]), [['mine', ['b1', 'b4']]],
    '手动分组按版本 id 认书；b2 拆出来了、b1 和 b4 已在手动分组里，两个自动分组都不到两本');
  assert.deepEqual(bookStacks(shelf, parseShelfLayout('')).map(stack => [stack.title, stack.books]), [['ブラックジャック', ['b1', 'b2', 'b3']], ['二冊', ['b4', 'b5']]]);
});

const BOOKS = [
  { id: 'novel-v1', title: 'ブラックジャック 第1巻', author: '佐藤', classification: { kind: 'comic' }, format: 'pdf', lastOpenedAt: NOW - 60, addedAt: NOW - 86400, cover: '', progress: { percent: 0.5 } },
  { id: 'novel-v2', title: 'ブラックジャック 第2巻', author: '佐藤', classification: { kind: 'comic' }, format: 'pdf', lastOpenedAt: null, addedAt: NOW - 86400, cover: '', progress: null },
  { id: 'novel-solo', title: '坊っちゃん', author: '夏目漱石', classification: { kind: 'novel' }, format: 'epub', lastOpenedAt: null, addedAt: NOW - 86400, cover: '', progress: null }
];

async function openLibrary(t, { failImport = false, restore = false, onImport } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-folders-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const db = require('../services/store.cjs').openStore(root);
    for (const [id, title] of [['game-a', '霧の館'], ['game-b', '春風のソナタ']]) db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, title, JSON.stringify({ library: { engine: 'KiriKiri' } }));
    db.close();
  }
  if (restore) fs.writeFileSync(path.join(root, 'data', 'ui-state.json'), JSON.stringify({
    'megulit-library-manage': JSON.stringify({ layout: 'rows', dynamic: [{ id: 'd2', name: '恢复的收藏夹', filters: {}, scope: 'comic' }] })
  }));
  const service = startService(root), real = service.call;
  service.call = (request, ms) => request?.action === 'novel_shelf' ? Promise.resolve({ books: BOOKS, collections: [{ id: 'collection-bj', title: 'ブラックジャック', books: ['novel-v1', 'novel-v2'] }], totals: {}, categoryLabels: {} })
    : request?.action === 'remote_game_library' ? Promise.resolve(request.operation === 'search' ? { items: [], errors: [], done: true, cursor: null } : { groups: [], done: true, total: 0, completed: 0 })
    : failImport && request?.action === 'library_collection_import' ? Promise.reject(Error('DISK_FULL'))
    : onImport && request?.action === 'library_collection_import' ? real(request, ms).then(onImport)
    : real(request, ms);
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  /* 阶段 1 存在本机的一个动态收藏夹（只要乙女）：管理视图启动时读本机设置，所以存好以后重新载入页面 */
  if (!restore) {
    await edge.evaluate(`localStorage.removeItem('megulit-library-view');localStorage.setItem('megulit-library-manage',JSON.stringify({dynamic:[{id:'d1',name:'旧的动态',filters:{},scope:'otome'}]}));1`);
    /* 等新文档自己报告启动完成（和首次打开一样）。原先 location.reload() 后睡 500 ms 再轮询 20 秒：忙的 CI 上新文档 20 秒内还没起来就判失败，
       重载还没开始时又会读到旧页面的 __megulitTest，在旧页面上导航 */
    await openAppPage(edge, 'home');
  }
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
  return { edge, until, real };
}
/* 启动提示和异步重画都可能关闭菜单。读到完整菜单的同一帧就选择新建，仍由页面处理点击。 */
const newFolder = `(()=>{
  document.querySelectorAll('dialog[open]').forEach(d=>d.close());
  if(!document.querySelector('.lm-menu'))document.querySelector('#library-results [data-add]')?.click();
  const items=[...document.querySelectorAll('.lm-menu-item')];
  if(items.map(n=>n.textContent).join('|')!=='添加游戏|导入小说和漫画|找小说和漫画|视频文件|视频链接|外部网站 / NAS / 网盘|新建收藏夹')return false;
  items.at(-1).click();
  return true;
})()`;
const heads = "[...document.querySelectorAll('#library-results .lm-group[data-folder] .lm-group-head span')].map(n=>n.textContent)";
const grid = "[...document.querySelectorAll('#library-results .lm-grid .lm-card')].map(c=>c.dataset.stackId||c.dataset.bookId||c.dataset.memberId)";

test('作品库：首次导入还在路上时保存的动态收藏夹不会在导入完成时消失', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const started = Promise.withResolvers(), gate = Promise.withResolvers();
  const { edge, until, real } = await openLibrary(t, { onImport: async result => {
    started.resolve(); await gate.promise; return result;
  } });
  try {
    await started.promise;
    await until(`${grid}.includes('novel-solo')`, '书架加载完毕');
    await edge.evaluate(`document.querySelectorAll('dialog[open]').forEach(d=>d.close());
      document.querySelector('.lm-scope').click();
      document.querySelector('.lm-menu [data-menu="comic"]').click();
      document.querySelector('.lm-scope').click();
      document.querySelector('.field-search .lf-toggle').click();
      document.querySelector('[data-save-dynamic]').click();
      (()=>{const i=document.querySelector('.lm-ffoot input'); i.value='漫画'; i.form.requestSubmit();})();1`);
  } finally { gate.resolve(); }
  await until("!!document.querySelector('.lm-group[data-group^=\"col:\"]') && !document.querySelector('.lm-ffoot input')", '迁入完成并已保存');
  assert.deepEqual(await edge.evaluate(heads), ['旧的动态', '漫画']);
  const state = await real({ action: 'library_collections' });
  assert.deepEqual(state.collections.map(one => one.rules.filters.kind || []), [[], ['comic']]);
});

test('作品库：「添加」菜单开着时收藏夹表才取到，菜单不关、补上「新建收藏夹」，键盘停在原来那一项', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const started = Promise.withResolvers(), gate = Promise.withResolvers();
  const { edge, until } = await openLibrary(t, { onImport: async result => {
    started.resolve(); await gate.promise; return result;
  } });
  const items = "[...document.querySelectorAll('.lm-menu .lm-menu-item')].map(n=>n.textContent).join('|')";
  try {
    await started.promise;
    await until(`${grid}.includes('novel-solo')`, '书架加载完毕');
    await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.querySelector('#library-results [data-add]').click();1");
    assert.equal(await edge.evaluate(items), '添加游戏|导入小说和漫画|找小说和漫画|视频文件|视频链接|外部网站 / NAS / 网盘', '收藏夹表还没取到：还没有新建收藏夹');
    await edge.evaluate("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));1");
  } finally { gate.resolve(); }
  await until(`!!document.querySelector('#library-results .lm-group[data-group^="col:"]')`, '收藏夹表取到，左栏重画');
  assert.equal(await edge.evaluate(items), '添加游戏|导入小说和漫画|找小说和漫画|视频文件|视频链接|外部网站 / NAS / 网盘|新建收藏夹', '重画以后菜单还开着，菜单项按新数据补上');
  assert.equal(await edge.evaluate('document.activeElement.dataset.menu'), 'book', '键盘停在的那一项不变');
  await edge.evaluate(`document.querySelector('.lm-menu [data-menu="folder"]').click();1`);
  await until("document.activeElement?.matches('#library-results .lm-folder-form input')", '从重新打开的菜单新建收藏夹');
});

test('作品库：空浏览器首次恢复设置后再搬动态收藏夹，保留已选布局和原始数据', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until, real } = await openLibrary(t, { restore: true });
  await until("!!document.querySelector('#library-results [data-open-stack]')", '书架已加载');
  let state;
  for (let i = 0; i < 80; i++) {
    state = await real({ action: 'library_collections' });
    if (state.imports.includes('manage-dynamic')) break;
    await sleep(250);
  }
  assert.deepEqual(state.imports, ['manage-dynamic']);
  assert.deepEqual(state.collections.map(one => [one.name, one.rules.scope]), [['恢复的收藏夹', 'comic']], '不能给空快照打上已搬入标记');
  await until(`${heads}.join()==='恢复的收藏夹' && !!document.querySelector('.lm-group[data-group^="col:"]')`, '恢复的收藏夹来自表');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-main').dataset.layout"), 'rows');
  assert.equal(await edge.evaluate("JSON.parse(localStorage.getItem('megulit-library-manage')).dynamic[0].name"), '恢复的收藏夹');
});

test('作品库：按合集展开卷册，网格和列表都能打开书的详情', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t);
  await until(`${grid}.includes('books:collection-bj') && ${heads}.length===1`, '卷册与收藏夹就绪');
  await edge.evaluate(`import('./library-manage.js').then(m=>{m.registerLibraryDetail({canShow:item=>item.type==='book',
    mount:(box,item,{back})=>{const b=document.createElement('button');b.textContent=item.type+':'+item.id;b.onclick=back;box.append(b);}});return 1;})`);
  await edge.evaluate(`(()=>{const s=document.querySelector('select[data-pref="grouping"]');s.value='series';s.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
  for (const [layout, id] of [['grid', 'novel-v1'], ['rows', 'novel-v2']]) {
    await edge.evaluate(`document.querySelector('button[data-layout="${layout}"]').click();1`);
    const section = '.lm-section[data-section="series:books:collection-bj"]';
    const books = await edge.evaluate(`[...document.querySelectorAll('${section} button')].map(n=>n.dataset.openBook||n.dataset.openGame).sort()`);
    assert.deepEqual(books, ['novel-v1', 'novel-v2'], '每卷交给书的入口，去掉内部前缀');
    await edge.evaluate(`document.querySelector('${section} [data-open-book="${id}"]').click();1`);
    await until(`document.querySelector('.lm-detail button')?.textContent==='book:${id}'`, '打开对应卷的详情');
    await edge.evaluate("document.querySelector('.lm-detail button').click();1");
    await until(`!!document.querySelector('${section}')`, '回到合集');
  }
});

test('作品库：卷册叠成一张卡点开看各卷；旧动态收藏夹搬进表；新建收藏夹、把游戏拖进去、Delete 移出、改名、删除', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t);
  await until(`${grid}.includes('books:collection-bj')`, '两卷叠成一张卡');
  assert.deepEqual((await edge.evaluate(grid)).sort(), ['books:collection-bj', 'game-a', 'game-b', 'novel-solo'].sort(), '两卷不再单独出现');
  assert.equal(await edge.evaluate("document.querySelector('#library-results [data-stack-id=\"books:collection-bj\"] .lm-meta').textContent"), '漫画2 卷');
  await edge.evaluate("document.querySelector('#library-results [data-open-stack=\"books:collection-bj\"]').click();1");
  await until(`${grid}.sort().join()==='novel-v1,novel-v2'`, '点开这一摞，主区是它的各卷');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-toolbar h2').firstChild.textContent"), 'ブラックジャック');
  await edge.evaluate("document.querySelector('#library-results [data-opened-clear]').click();1");
  await until(`${grid}.length===4`, '去掉条件回到全部');

  /* 旧的动态收藏夹搬进了表（本机那份还在），左栏照旧有它 */
  await until(`${heads}.join()==='旧的动态'`, '旧动态收藏夹在左栏');
  assert.equal(await edge.evaluate("JSON.parse(localStorage.getItem('megulit-library-manage')).dynamic.length"), 1, '本机那份不删');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-group[data-folder]').hasAttribute('data-droppable')"), false, '动态的不接受拖入');

  /* 新建收藏夹：「添加」菜单 → 原位起名 */
  await until(newFolder, '添加菜单里有新建收藏夹');
  await until("document.activeElement?.matches('#library-results .lm-folder-form input')", '起名框拿到焦点');
  const draft = await edge.evaluate(`(()=>{
    const i=document.activeElement;i.value='想读的';i.dispatchEvent(new Event('input',{bubbles:true}));i.setSelectionRange(1,2);
    document.querySelector('button[data-layout="grid"]').click();
    const n=document.querySelector('.lm-folder-form input');
    return [n.value,n===document.activeElement,n.selectionStart,n.selectionEnd];
  })()`);
  assert.deepEqual(draft, ['想读的', true, 1, 2], '页面刷新保留输入中的名称、焦点和选区');
  await edge.evaluate("document.activeElement.form.requestSubmit();1");
  await until(`${heads}.join()==='旧的动态,想读的'`, '新收藏夹出现在左栏');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-group[data-droppable] .lm-drop-hint')?.textContent"), '把游戏、小说或漫画拖到这里');

  /* 把一部游戏和一本书拖进去 */
  const drag = from => edge.evaluate(`(()=>{const from=document.querySelector('#library-results ${from}'),to=document.querySelector('#library-results .lm-group[data-droppable]'),dt=new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));to.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt}));
    const lit=to.classList.contains('is-drop');to.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));from.dispatchEvent(new DragEvent('dragend',{bubbles:true}));return lit;})()`);
  const members = "[...document.querySelectorAll('#library-results .lm-group[data-droppable] .lm-item')].map(n=>n.dataset.drag)";
  assert.equal(await drag('.lm-grid .lm-card-hit[data-open-game="game-b"]'), true, '拖到上面时这一组亮起来');
  await until(`${members}.join()==='game:game-b'`, '游戏拖进收藏夹');
  assert.equal(await edge.evaluate("document.querySelector('#toast').textContent"), '已加入「想读的」');
  await drag('.lm-side .lm-item[data-open-book="novel-solo"]');
  await until(`${members}.sort().join()==='book:novel-solo,game:game-b'`, '左栏的书也能拖进去');
  await drag('.lm-grid .lm-card-hit[data-open-game="game-b"]');
  await until("document.querySelector('#toast').textContent==='已经在「想读的」里了'", '再拖一次不重复加');

  /* 在右边看这个收藏夹 */
  await edge.evaluate("document.querySelector('#library-results .lm-group[data-droppable] [data-open-folder]').click();1");
  await until(`${grid}.sort().join()==='game-b,novel-solo'`, '主区只看这个收藏夹');

  /* Delete 把左栏里的一项移出 */
  await edge.evaluate("(()=>{const item=document.querySelector('#library-results .lm-group[data-droppable] .lm-item[data-drag=\"game:game-b\"]');item.focus();item.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true}));return 1;})()");
  await until(`${members}.join()==='book:novel-solo' && ${grid}.join()==='novel-solo'`, 'Delete 移出，主区跟着变');
  assert.equal(await edge.evaluate("document.querySelector('#toast').textContent"), '已移出「想读的」');

  /* 改名、删除（先确认；里面的作品不删） */
  const menu = async pick => {
    await edge.evaluate("document.querySelector('#library-results .lm-group[data-droppable] [data-folder-menu]').click();1");
    await until("document.querySelectorAll('.lm-menu-item').length===3", '收藏夹的操作菜单');
    /* 菜单挂在 ⋯ 按钮下方、右边对齐，不飘到页面顶上盖住搜索栏 */
    const placed = await edge.evaluate("(()=>{const b=document.querySelector('#library-results .lm-group[data-droppable] [data-folder-menu]').getBoundingClientRect(),m=document.querySelector('.lm-menu'),top=parseFloat(m.style.top),right=parseFloat(m.style.left)+m.offsetWidth;return {below:top>=b.bottom,right:Math.abs(right-b.right)<=1};})()");
    assert.deepEqual(placed, { below: true, right: true }, '收藏夹菜单的位置');
    await edge.evaluate(`[...document.querySelectorAll('.lm-menu-item')].find(n=>n.textContent===${JSON.stringify(pick)}).click();1`);
  };
  await menu('重命名');
  await until("document.activeElement?.matches('#library-results .lm-folder-form input')", '改名框');
  await edge.evaluate("(()=>{const i=document.activeElement;i.value='周末读';i.form.requestSubmit();return 1;})()");
  await until(`${heads}.join()==='旧的动态,周末读'`, '改了名');
  await menu('删除收藏夹');
  await until("document.querySelector('#library-results .lm-confirm p')?.textContent==='删除「周末读」？里面的游戏、小说和漫画不会删'", '删除前先问');
  await edge.evaluate("document.querySelector('#library-results [data-folder-delete]').click();1");
  await until(`${heads}.join()==='旧的动态' && ${grid}.length===4`, '删掉了，作品都还在，主区回到全部');
});

test('作品库：旧动态收藏夹搬不进表时照旧显示本机那份，新建收藏夹照常', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t, { failImport: true });
  await until(`${heads}.join()==='旧的动态'`, '搬失败时左栏照旧显示本机的动态收藏夹');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-group[data-folder]').dataset.group"), 'dyn:d1', '用的是本机那份');
  await until(newFolder, '新建收藏夹照常可用');
  await until("document.activeElement?.matches('#library-results .lm-folder-form input')", '起名框');
  await edge.evaluate("(()=>{const i=document.activeElement;i.value='想读的';i.form.requestSubmit();return 1;})()");
  await until(`${heads}.join()==='想读的,旧的动态'`, '新收藏夹在表里，本机的动态收藏夹也还在');
});

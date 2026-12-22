// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 统一库阶段 4：作品库的右键菜单和多选批量操作。
   - 游戏和书均可标记状态、加入收藏夹。有本地文件时能打开所在目录。旧的全局右键菜单不再盖上来。
   - Ctrl/⌘ 点加减一项，Shift 连选，Ctrl+A 选主区全部，Esc 取消；选中时主区底下有操作栏。
   - 一批可以一起加入收藏夹（或新建一个放进去）、一起拖进收藏夹、一起移出打开的收藏夹、一起隐藏（全是游戏时）。
   浏览器部分让真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，作品和书是虚构的，书架由测试代答，不联网）；没装 Edge 时跳过。 */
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
const NOW = new Date(2026, 11, 15, 12).getTime() / 1000;
const BOOKS = [
  { id: 'novel-solo', title: '坊っちゃん', author: '夏目漱石', classification: { kind: 'novel' }, format: 'epub', lastOpenedAt: null, addedAt: NOW - 86400, cover: '', progress: null }
];

async function openLibrary(t, { folders = false, local = false, shelfGate = null } = {}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-batch-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const db = require('../services/store.cjs').openStore(root);
    for (const [id, title] of [['game-a', '霧の館'], ['game-b', '春風のソナタ'], ['game-c', '夏の残響']]) db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, title, JSON.stringify({ library: { engine: 'KiriKiri' } }));
    if (local) {
      const exe = path.join(temp, 'sample.exe'), file = path.join(temp, 'sample.epub');
      fs.writeFileSync(exe, ''); fs.writeFileSync(file, '');
      db.prepare("UPDATE games SET executable=? WHERE id='game-a'").run(exe);
      db.prepare('INSERT INTO novels(id,title,local_path,added_at) VALUES(?,?,?,?)').run(BOOKS[0].id, BOOKS[0].title, file, NOW);
    }
    if (folders) for (const id of ['game-a', 'game-b', 'game-c']) {
      require('../services/library-collections.cjs').handle(db, root, { action: 'library_collection_create', name: id, items: ['game:' + id] });
    }
    /* 书架、收藏夹异步到达，都会重画页面并关闭菜单。动态收藏夹等导入完成才显示，不会混入可手动加入的列表。 */
    require('../services/library-collections.cjs').handle(db, root, { action: 'library_collection_create', name: '漫画', rules: { scope: 'comic', filters: {} } });
    db.close();
  }
  const service = startService(root), real = service.call, hidden = [], actions = { directories: [], fail: false };
  const shelf = () => {
    if (!local) return { books: BOOKS, collections: [], totals: {}, categoryLabels: {} };
    const db = require('../services/store.cjs').openStore(root);
    try { return require('../services/novel/library.cjs').shelf(db, root); } finally { db.close(); }
  };
  service.call = (request, ms) => request?.action === 'novel_shelf' ? Promise.resolve(shelfGate).then(shelf)
    : request?.action === 'library_open_directory' ? (actions.directories.push(request), Promise.reject(Error('LIBRARY_DIRECTORY_OPEN_FAILED')))
    : request?.action === 'library_set_status' && actions.fail ? Promise.reject(Error('DISK_FULL'))
    : request?.action === 'library_scan' ? Promise.resolve({ added: 0 })
    : request?.action === 'remote_game_library' ? Promise.resolve(request.operation === 'search' ? { items: [], errors: [], done: true, cursor: null } : { groups: [], done: true, total: 0, completed: 0 })
    : (request?.action === 'set_game_hidden' && hidden.push(request.id), real(request, ms));
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: "sessionStorage.setItem('megulit.startupNoticeShown','1');localStorage.setItem('megulit-onboarding',JSON.stringify({seen:true}))" });
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-group[data-folder]:not([data-droppable])')", '收藏夹加载并完成导入');
  return { edge, until, hidden, actions };
}

const grid = "[...document.querySelectorAll('#library-results .lm-grid .lm-card')].map(c=>c.dataset.bookId||c.dataset.memberId).sort().join()";
const picked = "[...document.querySelectorAll('#library-results .lm-main .is-picked')].map(n=>n.dataset.drag).sort().join()";
const menuItems = "[...document.querySelectorAll('.lm-menu-item')].map(n=>n.textContent).join('|')";
const card = key => `document.querySelector('#library-results .lm-main [data-drag="${key}"]')`;
/* 启动时的提示框可能晚一点才弹出来（弹出时页面其余部分不可用）：先关掉再动手 */
const calm = "document.querySelectorAll('dialog[open]').forEach(d=>d.close());";

test('作品库：左栏 Shift 连选跳过折叠组，折叠后不可见的条目不参加批量隐藏', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until, hidden } = await openLibrary(t, { folders: true });
  await until(`${grid}==='game-a,game-b,game-c,novel-solo' && document.querySelectorAll('.lm-group[data-droppable]').length===3`, '三个收藏夹');
  /* 主区只看书，让游戏只在左栏的收藏夹里出现。 */
  await edge.evaluate(`(()=>{${calm}document.querySelector('.lm-scope').click();document.querySelector('.lm-menu [data-menu=novel]').click();document.querySelector('.lm-scope').click();return 1;})()`);
  /* 只看小说时主区是小说视图（library-book-view.js），不再是 .lm-grid；看的是主区里能选、能拖的条目（窄窗口藏起来的副本是 inert，不算） */
  await until(`[...document.querySelectorAll('#library-results .lm-main [data-drag]')].filter(n=>!n.closest('[inert]')).map(n=>n.dataset.drag).join()==='book:novel-solo'`, '主区只剩一本书');
  const side = id => `document.querySelector('.lm-group[data-droppable] [data-drag="game:game-${id}"]')`;
  const click = (id, modifier) => edge.evaluate(`${side(id)}.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,${modifier}:true}))`);
  const toggle = () => edge.evaluate(`${side('b')}.closest('.lm-group').querySelector('[data-toggle-group]').click();1`);
  const count = "document.querySelector('.lm-picked-count')?.textContent";
  await toggle();
  await click('a', 'ctrlKey');
  await click('c', 'shiftKey');
  assert.equal(await edge.evaluate(count), '已选 2 项', '连选不能包含折叠组');
  await toggle();
  await click('b', 'ctrlKey');
  assert.equal(await edge.evaluate(count), '已选 3 项');
  await toggle();
  assert.equal(await edge.evaluate(count), '已选 2 项', '折叠后立即更新操作栏');
  await edge.evaluate("document.querySelector('[data-picked-hide]').click();1");
  /* 隐藏是一部一部发给服务的，选择先清空，操作栏消失时请求不一定发完；等「已隐藏」提示（全部发完、库重新取过才出）再看 */
  await until("document.querySelector('#toast.visible')?.textContent.startsWith('已隐藏')", '隐藏完成');
  assert.deepEqual(hidden.sort(), ['game-a', 'game-c'], '没有隐藏折叠组里的游戏');
});

test('作品库：右键菜单分游戏和书；多选后一起加入收藏夹、拖进去、移出、隐藏；旧右键菜单不盖上来', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until, hidden } = await openLibrary(t);
  await until(`${grid}==='game-a,game-b,game-c,novel-solo'`, '主区有三部游戏和一本书');
  const click = (key, mods) => edge.evaluate(`(()=>{${calm}${card(key)}.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,${mods}}));return 1;})()`);
  const rightClick = key => edge.evaluate(`(()=>{${calm}document.querySelector('.lm-menu')?.remove();const n=${card(key)},r=n.getBoundingClientRect();n.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}));return 1;})()`);

  /* 右键一部游戏、一本书 */
  await rightClick('game:game-b');
  await until(`${menuItems}==='继续游玩|查看详情|编辑作品|标记状态…|加入收藏夹…|添加到合集|隐藏|从游戏库移除'`, '没有本地文件的游戏不显示打开目录');
  assert.equal(await edge.evaluate("document.querySelector('.context-menu')"), null, '旧的全局右键菜单没有盖上来');
  await rightClick('book:novel-solo');
  await until(`${menuItems}==='打开|标记状态…|加入收藏夹…'`, '没有本地文件的书不显示打开目录');
  await edge.evaluate("document.querySelector('.lm-menu')?.remove();1");

  /* Ctrl 点两项（一部游戏、一本书），操作栏出来；右键在选中的里面是整批的菜单 */
  await click('game:game-a', 'ctrlKey:true');
  await click('book:novel-solo', 'ctrlKey:true');
  await until(`${picked}==='book:novel-solo,game:game-a'`, 'Ctrl 点选两项');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-picked-count').textContent"), '已选 2 项');
  await rightClick('game:game-a');
  await until(`${menuItems}==='标记状态…|加入收藏夹…|取消选择'`, '一批里有书时只给能对整批做的');
  const choices = await edge.evaluate(`(()=>{
    document.querySelector('.lm-menu [data-menu="folder"]').click();
    const choices=${menuItems};
    document.querySelector('.lm-menu [data-menu=""]').click();
    return choices;
  })()`);
  assert.equal(choices, '新建收藏夹放进去', '还没有手动收藏夹时只能新建');
  await until("document.activeElement?.matches('#library-results .lm-folder-form input')", '起名框');
  await edge.evaluate("(()=>{const i=document.activeElement;i.value='一起读';i.form.requestSubmit();return 1;})()");
  const members = "[...document.querySelectorAll('#library-results .lm-group[data-droppable] .lm-item')].map(n=>n.dataset.drag).sort().join()";
  await until(`${members}==='book:novel-solo,game:game-a'`, '新收藏夹里就是选中的两项');
  await until("document.querySelector('#toast').textContent==='已把 2 项加入「一起读」'", '提示加了几项');
  assert.equal(await edge.evaluate(picked), '', '加完清掉选择');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-picked-bar')"), null, '操作栏收起');

  /* 选两部游戏一起拖进收藏夹（其中一部已在里面） */
  await click('game:game-a', 'ctrlKey:true');
  await click('game:game-c', 'ctrlKey:true');
  await until(`${picked}==='game:game-a,game:game-c'`, '再选两部');
  await edge.evaluate(`(()=>{const from=${card('game:game-c')},to=document.querySelector('#library-results .lm-group[data-droppable]'),dt=new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));to.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt}));
    to.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));from.dispatchEvent(new DragEvent('dragend',{bubbles:true}));return 1;})()`);
  await until(`${members}==='book:novel-solo,game:game-a,game:game-c'`, '整批拖进去，已在里面的不重复');

  /* 打开收藏夹，Ctrl+A 全选，Delete 一起移出 */
  await edge.evaluate("document.querySelector('#library-results .lm-group[data-droppable] [data-open-folder]').click();1");
  await until(`${grid}==='game-a,game-c,novel-solo'`, '主区只看这个收藏夹');
  await edge.evaluate(`(()=>{const n=${card('game:game-a')};n.focus();n.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true,cancelable:true}));return 1;})()`);
  await until(`${picked}==='book:novel-solo,game:game-a,game:game-c'`, 'Ctrl+A 选主区全部');
  assert.equal(await edge.evaluate("document.querySelector('#library-results [data-picked-remove]')?.textContent"), '从「一起读」移出');
  await edge.evaluate(`(()=>{${card('game:game-a')}.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}));return 1;})()`);
  await until(`${members}==='' && ${grid}===''`, 'Delete 把选中的一起移出');
  assert.equal(await edge.evaluate("document.querySelector('#toast').textContent"), '已把 3 项移出「一起读」');
  await edge.evaluate("document.querySelector('#library-results [data-opened-clear]').click();1");
  await until(`${grid}==='game-a,game-b,game-c,novel-solo'`, '回到全部');

  /* Shift 连选，Esc 取消 */
  const order = await edge.evaluate("[...document.querySelectorAll('#library-results .lm-main .lm-grid [data-drag]')].map(n=>n.dataset.drag)");
  await click(order[0], 'ctrlKey:true');
  await click(order[2], 'shiftKey:true');
  await until(`${picked}===${JSON.stringify(order.slice(0, 3).sort().join())}`, 'Shift 从上次点的连到这一项');
  await edge.evaluate(`(()=>{${card(order[0])}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return 1;})()`);
  await until(`${picked}===''`, 'Esc 取消选择');

  /* 全是游戏时能一起隐藏 */
  await click('game:game-a', 'ctrlKey:true');
  await click('game:game-c', 'ctrlKey:true');
  await until("document.querySelector('#library-results [data-picked-hide]')?.textContent==='隐藏'", '全是游戏时操作栏有隐藏');
  await edge.evaluate("document.querySelector('#library-results [data-picked-hide]').click();1");
  await until(`${grid}==='game-b,novel-solo'`, '隐藏的两部不在库里了');
  assert.deepEqual(hidden.sort(), ['game-a', 'game-c']);
});

/* 右键菜单开着时书架才回来：左栏整块重画。菜单要在原来的右键处按新数据重开，键盘停在原来那一项，不在用户眼前消失。
   CI 机器慢时书架常在右键之后才到，旧代码重画就把菜单关了（#2501 的 CI 暴露） */
test('作品库：右键菜单开着时书架才回来，重画后菜单还在原处、键盘停在原来那一项', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const gate = Promise.withResolvers();
  const { edge, until } = await openLibrary(t, { shelfGate: gate.promise });
  const box = "(()=>{const m=document.querySelector('.lm-menu');return m&&[m.style.left,m.style.top].join()})()";
  let place;
  try {
    await until(`${grid}==='game-a,game-b,game-c'`, '书架还没回来，主区只有三部游戏');
    await edge.evaluate(`(()=>{${calm}const n=${card('game:game-b')},r=n.getBoundingClientRect();n.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}));return 1;})()`);
    await until(`${menuItems}==='继续游玩|查看详情|编辑作品|标记状态…|加入收藏夹…|添加到合集|隐藏|从游戏库移除'`, '右键菜单打开');
    await edge.evaluate("document.querySelector('.lm-menu').dataset.before='1';document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));1");
    assert.equal(await edge.evaluate('document.activeElement.dataset.menu'), 'open');
    place = await edge.evaluate(box);
  } finally { gate.resolve(); }
  await until(`${grid}==='game-a,game-b,game-c,novel-solo'`, '书架回来，库重画');
  assert.equal(await edge.evaluate("document.querySelectorAll('.lm-menu').length+':'+!!document.querySelector('.lm-menu[data-before]')"), '1:false', '重画后菜单是按新数据重开的那一个');
  assert.equal(await edge.evaluate(menuItems), '继续游玩|查看详情|编辑作品|标记状态…|加入收藏夹…|添加到合集|隐藏|从游戏库移除', '重画以后菜单还开着');
  assert.equal(await edge.evaluate(box), place, '菜单还在原来的右键处');
  assert.equal(await edge.evaluate('document.activeElement.dataset.menu'), 'open', '键盘停在的那一项不变');
  await edge.evaluate("document.querySelector('.lm-menu [data-menu=\"open\"]').click();1");
  await until("!document.querySelector('.lm-menu') && !!document.querySelector('#library-results .lm-detail')", '重开的菜单照样能用');
});

/* 2026-12-22 右键 →「标记状态…」打开的下一级菜单开着时书架才回来，库整块重画。下一级菜单没接进 menuAgain（它还指着已经换掉的上一级），
   重画把它关了、什么都不重开：状态菜单刚出来就消失（library-manage.test.cjs「左栏状态学 Bangumi」在 CI 上等不到状态菜单的根因）。
   下一级要在原处按新数据重开，勾和键盘停在的那一项不变 */
test('作品库：右键「标记状态」的下一级开着时书架才回来，重画后状态菜单还在原处，勾和键盘焦点不变', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const gate = Promise.withResolvers();
  const { edge, until } = await openLibrary(t, { shelfGate: gate.promise });
  const box = "(()=>{const m=document.querySelector('.lm-menu');return m&&[m.style.left,m.style.top].join()})()";
  const checked = "document.querySelector('.lm-menu [role=menuitemradio][aria-checked=true]')?.dataset.menu || ''";
  const right = `(()=>{${calm}const n=${card('game:game-b')},r=n.getBoundingClientRect();n.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+20,clientY:r.top+20}));return 1;})()`;
  const statusMenu = async what => {
    await edge.evaluate(right);
    await until(`${menuItems}.includes('标记状态…')`, what + '：右键菜单');
    await edge.evaluate("document.querySelector('.lm-menu [data-menu=status]').click();1");
    await until(`${menuItems}==='想玩|在玩|玩过|搁置|抛弃'`, what + '：状态菜单');
  };
  let place;
  try {
    await until(`${grid}==='game-a,game-b,game-c'`, '书架还没回来，主区只有三部游戏');
    await statusMenu('第一次');
    await edge.evaluate("document.querySelector('.lm-menu [data-menu=playing]').click();1");
    await until("document.querySelector('#toast').textContent==='已将 1 项标记为「在玩」'", '先标成在玩');
    await statusMenu('第二次');
    assert.equal(await edge.evaluate(checked), 'playing');
    await edge.evaluate("document.querySelector('.lm-menu').dataset.before='1';for(let i=0;i<2;i++)document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));1");
    assert.equal(await edge.evaluate('document.activeElement.dataset.menu'), 'finished');
    place = await edge.evaluate(box);
  } finally { gate.resolve(); }
  await until(`${grid}==='game-a,game-b,game-c,novel-solo'`, '书架回来，库重画');
  assert.equal(await edge.evaluate("document.querySelectorAll('.lm-menu').length+':'+!!document.querySelector('.lm-menu[data-before]')"), '1:false', '重画后是按新数据重开的那一个菜单');
  assert.equal(await edge.evaluate(menuItems), '想玩|在玩|玩过|搁置|抛弃', '重开的还是状态菜单，五个状态都在');
  assert.equal(await edge.evaluate(checked), 'playing', '当前状态的勾还在');
  assert.equal(await edge.evaluate(box), place, '状态菜单还在原来的右键处');
  assert.equal(await edge.evaluate('document.activeElement.dataset.menu'), 'finished', '键盘停在的那一项不变');
  await edge.evaluate("document.querySelector('.lm-menu [data-menu=finished]').click();1");
  await until("document.querySelector('#toast').textContent==='已将 1 项标记为「玩过」'", '重开的状态菜单照样能用');
});

/* 同一类：多选操作栏的「标记状态…」菜单开着时书架才回来，重画后跟着新按钮、按还选着的那些重开 */
test('作品库：多选操作栏的「标记状态」菜单开着时书架才回来，重画后菜单还开着', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const gate = Promise.withResolvers();
  const { edge, until } = await openLibrary(t, { shelfGate: gate.promise });
  const ctrl = key => `${card(key)}.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));`;
  try {
    await until(`${grid}==='game-a,game-b,game-c'`, '书架还没回来');
    await edge.evaluate(`${calm}${ctrl('game:game-a')}${ctrl('game:game-b')}1`);
    await until(`${picked}==='game:game-a,game:game-b'`, '选中两部');
    await edge.evaluate("document.querySelector('#library-results [data-picked-status]').click();1");
    await until(`${menuItems}==='想玩|在玩|玩过|搁置|抛弃'`, '操作栏的状态菜单');
    await edge.evaluate("document.querySelector('.lm-menu').dataset.before='1';1");
  } finally { gate.resolve(); }
  await until(`${grid}==='game-a,game-b,game-c,novel-solo'`, '书架回来，库重画');
  assert.equal(await edge.evaluate("document.querySelectorAll('.lm-menu').length+':'+!!document.querySelector('.lm-menu[data-before]')"), '1:false', '重画后菜单是跟着新按钮重开的那一个');
  assert.equal(await edge.evaluate(menuItems), '想玩|在玩|玩过|搁置|抛弃', '重画以后状态菜单还开着');
  assert.equal(await edge.evaluate(picked), 'game:game-a,game:game-b', '还选着原来那两部');
});

test('作品库：右键分别标记游戏和书，批量失败不丢选择，重试后重载仍显示共同状态；打开目录只传成员键', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until, actions } = await openLibrary(t, { local: true });
  const game = 'game:game-a', book = 'book:novel-solo';
  const ready = `${grid}==='game-a,game-b,game-c,novel-solo' && !!document.querySelector('.lm-group[data-folder]')`;
  await until(ready, '临时库加载完成');
  assert.deepEqual(await edge.evaluate(`import('./library-manage.js').then(({manageWords})=>['zh','en','ja'].map(locale=>{
    const w=manageWords(locale);return [w.markStatus,w.openDirectory];
  }))`), [['标记状态…', '打开所在目录'], ['Set status…', 'Open containing folder'], ['ステータスを変更…', '保存先のフォルダーを開く']]);
  const right = key => `${card(key)}.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:245}));`;
  const pick = id => `document.querySelector('.lm-menu [data-menu="${id}"]').click();`;
  const ctrl = key => `${card(key)}.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));`;
  const checked = "document.querySelector('.lm-menu [role=menuitemradio][aria-checked=true]')?.dataset.menu || ''";
  const toast = message => until(`document.querySelector('#toast').textContent===${JSON.stringify(message)}`, message);
  for (const [key, labels, status, label] of [[game, '想玩|在玩|玩过|搁置|抛弃', 'playing', '在玩'], [book, '想读|在读|读过|搁置|抛弃', 'finished', '读过']]) {
    const result = await edge.evaluate(`(()=>{${calm}${right(key)}
      const menu=${menuItems};${pick('status')}
      const values=${menuItems},current=${checked};${pick(status)}
      return [menu.includes('打开所在目录'),values,current];
    })()`);
    assert.deepEqual(result, [true, labels, ''], '旧数据不猜状态');
    await toast('已将 1 项标记为「' + label + '」');
    assert.equal(await edge.evaluate(`(()=>{${right(key)}${pick('status')}return ${checked};})()`), status);
    await edge.evaluate(`${right(key)}${pick('directory')}1`);
    await toast('无法打开所在目录，请检查文件是否还在原处');
  }
  assert.deepEqual(actions.directories, [game, book].map(item => ({ action: 'library_open_directory', item })));
  actions.fail = true;
  const mixed = await edge.evaluate(`(()=>{${ctrl(game)}${ctrl(book)}
    document.querySelector('[data-picked-status]').click();
    const values=${menuItems},current=${checked};${pick('unplayed')}
    return [values,current];
  })()`);
  assert.deepEqual(mixed, ['想看|在看|看过|搁置|抛弃', ''], '不同状态没有共同勾选项');
  await toast('没能保存，再试一次');
  assert.equal(await edge.evaluate(picked), [book, game].join(), '失败后仍然选中原来的项目');
  assert.equal(await edge.evaluate(`(()=>{${right(book)}${pick('status')}return ${checked};})()`), '', '失败后没有误勾共同状态');
  actions.fail = false;
  await edge.evaluate(`${pick('unplayed')}1`);
  await toast('已将 2 项标记为「想看」');
  assert.equal(await edge.evaluate(picked), '', '提交成功清除多选');
  await edge.send('Page.reload', { ignoreCache: true });
  await until('!!window.__megulitTest && !document.querySelector(".lm-main")', '重新载入主页');
  await edge.evaluate(`${calm}window.__megulitTest.navigate('library');1`);
  await until(ready, '重新载入作品库');
  assert.equal(await edge.evaluate(`(()=>{${calm}${ctrl(game)}${ctrl(book)}${right(game)}${pick('status')}return ${checked};})()`), 'unplayed');
});

/* 底栏「更多」开着时书架才回来：库整块重画。菜单要按新按钮重开，不能在用户眼前消失（并发跑测试时库主题那条偶发失败的根因） */
test('作品库：底栏「更多」开着时书架才回来，重画后菜单还开着', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const gate = Promise.withResolvers();
  const { edge, until } = await openLibrary(t, { shelfGate: gate.promise });
  let items;
  try {
    await until(`${grid}==='game-a,game-b,game-c'`, '书架还没回来');
    await edge.evaluate("document.querySelector('.lm-statusbar [data-more]').click();1");
    await until(`${menuItems}.includes('库主题')`, '「更多」打开');
    items = await edge.evaluate(menuItems);
    await edge.evaluate("document.querySelector('.lm-menu').dataset.before='1';1");
  } finally { gate.resolve(); }
  await until(`${grid}==='game-a,game-b,game-c,novel-solo'`, '书架回来，库重画');
  assert.equal(await edge.evaluate("document.querySelectorAll('.lm-menu').length+':'+!!document.querySelector('.lm-menu[data-before]')"), '1:false', '重画后菜单是跟着新按钮重开的那一个');
  assert.equal(await edge.evaluate(menuItems), items, '重画以后「更多」还开着，项目不变');
});

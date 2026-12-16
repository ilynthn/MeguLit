// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore, games } = require('../services/store.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const NOW = Math.floor(Date.now() / 1000);
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-entries-')), root = path.join(temp, 'root');
  const db = openStore(root), apps = path.join(temp, 'steamapps'), exe = path.join(apps, 'common', 'Sample', 'main.exe');
  require('../services/library-collections.cjs').ensure(db);
  const stop = [];
  t.after(async () => {
    for (const finish of stop.reverse()) await finish();
    db.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, '');
  fs.writeFileSync(path.join(apps, 'appmanifest_81.acf'), '"appid" "81" "installdir" "Sample"');
  const insert = db.prepare('INSERT INTO games(id,title,executable,source,original,last_launched_at,hidden_at,removed_at) VALUES(?,?,?,?,?,?,?,?)');
  const session = db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters) VALUES(?,?,?,?,?)');
  const add = (id, profile = {}, { file = exe, title = 'Sample', opened = null, sessions = 0, hidden = null, removed = null, original } = {}) => {
    const library = { source: 'folder', key: 'scan-' + id, dir: path.dirname(exe), ...profile };
    insert.run(id, title, file, library.source, original ?? JSON.stringify({ library }), opened, hidden, removed);
    for (let i = 0; i < sessions; i++) session.run(id, NOW - 800 + i, NOW - 780 + i, 20, 5);
  };
  const sample = () => {
    add('first', { source: 'steam', appid: '81' }, { sessions: 11 });
    add('second', { names: ['Blue sky'] }, { sessions: 1, opened: NOW - 20, title: 'Sky' });
    add('third', {}, { opened: NOW - 2 });
  };
  const rows = () => games(db, root, { includeRemoved: true });
  const snapshot = () => ['games', 'reading_sessions', 'library_item_statuses', 'series_memberships', 'library_collection_items'].map(table =>
    db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all());
  return { temp, root, db, exe, add, sample, rows, snapshot, stop };
}

test('同一 Steam 安装和两个扫描入口按 11/1/0 次会话选代表，时间取最近，原记录、设置和统计不变', async t => {
  const { sample, add, db, rows, snapshot } = fixture(t);
  sample();
  add('hidden', { names: ['Private'] }, { sessions: 13, hidden: NOW, opened: NOW });
  add('removed', {}, { sessions: 15, removed: NOW, opened: NOW });
  db.exec("INSERT INTO library_item_statuses VALUES('game:first','playing'),('game:second','finished')");
  const before = snapshot(), raw = rows(), model = { games: raw }, copy = structuredClone(model);
  const byId = new Map(raw.map(game => [game.id, game]));
  assert.deepEqual(['first', 'second', 'third'].map(id => byId.get(id).readingSessionCount), [11, 1, 0]);
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  const view = projectLibraryEntries(model);
  assert.deepEqual(view.model.games.map(game => game.id), ['first']);
  const [entry] = view.model.games;
  assert.deepEqual([entry.lastPlayedAt, entry.readingSeconds, entry.characters, entry.libraryStatus], [NOW - 2, 220, 55, 'playing']);
  assert.deepEqual(view.memberIds('second'), ['first', 'second', 'third']);
  assert.equal(view.canonicalId('third'), 'first');
  assert.equal(view.canonicalId('hidden'), 'hidden');
  assert.ok(entry.aliases.includes('Sky') && entry.aliases.includes('Blue sky') && !entry.aliases.includes('Private'));
  const { libraryFilterOptions } = await import('../web/library-filters.js');
  const options = libraryFilterOptions(view.model.games, {});
  assert.equal(options.total, 1);
  assert.deepEqual(options.facets.find(f => f.key === 'source').options.map(o => [o.key, o.count]).sort(), [['folder', 1], ['steam', 1]]);
  assert.equal(libraryFilterOptions(view.model.games, { source: ['folder', 'steam'] }).total, 1);
  assert.deepEqual(snapshot(), before);
  assert.deepEqual(model, copy);
});

test('热修：旧库三条同程序记录缺少恢复前转区，只显示一次，另一个版本保留版本名', async t => {
  const { db, temp, add, rows, snapshot } = fixture(t);
  const file = path.join(temp, '[031226] Sample', 'sample.exe');
  // 旧库脱敏样本：同一本地程序，恢复日文时未记录 localeBeforeJapanese，失效的原文来源也指回它
  const library = { dir: path.dirname(file), vndbId: 'v900001', release_date: '2003-12-26', localeJapanese: false, missing: false };
  add('rescan', library, { file });
  add('played', { ...library, source: 'steam', appid: '81', localeMode: 'japanese', contentLanguage: 'ja', originalExecutableVerified: true }, { file, sessions: 11 });
  add('original', { ...library, originalFor: 'played', missing: true }, { file, sessions: 1 });
  db.exec("INSERT INTO series(id,name,source,created_at,updated_at) VALUES('s','Sample','automatic',1,1)");
  const assign = db.prepare("INSERT INTO series_memberships(game_id,series_id,edition,custom_order,source) VALUES(?,'s',?,1,'automatic')");
  assign.run('played', 'Steam版 · 2003'); assign.run('rescan', '2003'); assign.run('original', '');
  const before = snapshot();
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  const project = () => projectLibraryEntries({ games: rows(), collections: require('../services/series.cjs').snapshot(db, temp) });
  const view = project();
  assert.deepEqual(view.model.games.map(g => [g.id, g.title]), [['played', 'Sample']]);
  assert.deepEqual(view.memberIds('played').sort(), ['original', 'played', 'rescan']);
  assert.deepEqual(snapshot(), before);
  add('hd', { ...library, edition: 'HD' }, { file: path.join(temp, 'HD', 'sample.exe') });
  assign.run('hd', 'HD');
  assert.deepEqual(project().model.games.map(g => g.title).sort(), ['Sample · HD', 'Sample · Steam版 · 2003']);
});

test('热修：恢复前转区缺失时按 auto 合并，明确的 off 和手选日文各自保留', async t => {
  const { add, rows } = fixture(t);
  const restored = { contentLanguage: 'ja', originalExecutableVerified: true };
  add('auto');
  add('off', { localeMode: 'off' });
  add('steam-api', { ...restored, localeMode: 'off' });
  add('from-off', { ...restored, localeMode: 'japanese', localeBeforeJapanese: 'off' });
  add('from-auto', { ...restored, localeMode: 'japanese', localeBeforeJapanese: '' });
  add('legacy', { ...restored, localeMode: 'japanese' });
  add('manual', { ...restored, localeMode: 'japanese', localeUserSet: true });
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  const view = projectLibraryEntries({ games: rows() });
  assert.deepEqual(view.memberIds('off').sort(), ['from-off', 'off', 'steam-api']);
  assert.deepEqual(view.memberIds('auto').sort(), ['auto', 'from-auto', 'legacy']);
  assert.deepEqual(view.memberIds('manual'), ['manual']);
});

test('同名不同安装、版本、参数顺序、脚本、目标、Steam 启动方式和单项设置仍各自可选，入口键不含路径或参数', async t => {
  const { temp, exe, add, rows } = fixture(t);
  add('base');
  add('other-install', {}, { file: path.join(temp, 'other', 'main.exe') });
  add('edition-a', { edition: 'A' });
  add('edition-b', { edition: 'B' });
  add('version-a', { version: '1.0' });
  add('version-b', { version: '2.0' });
  add('arg1', { args: ['--test', 'private marker'] });
  add('arg2', { args: ['private marker', '--test'] });
  add('arg3', { args: ['--test private marker'] });
  add('launch1', { launchArgs: ['extra', '1'] });
  add('launch2', { launchArgs: ['extra', '2'] });
  add('target', { launchTarget: path.join(temp, 'different.exe') });
  add('import1', { originalFor: 'edition-a' });
  add('import2', { originalFor: 'edition-b' });
  add('via', { launchVia: path.join(temp, 'launcher.exe') });
  add('script1', { launchScript: path.join(temp, 'first.cmd') });
  add('script2', { launchScript: path.join(temp, 'second.cmd') });
  add('steam-other', { source: 'steam', appid: '82' });
  add('locale1', { localeMode: 'japanese', localeUserSet: true });
  add('locale2', { localeMode: 'off', localeUserSet: true });
  add('settings1', { launchSettings: { volume: 3 } });
  add('settings2', { launchSettings: { volume: 6 } });
  const raw = rows(), keys = raw.map(game => game.launchEntryKey);
  assert.equal(new Set(keys).size, raw.length);
  for (const key of keys) {
    assert.match(key, /^[a-f0-9]{64}$/);
    assert.ok(!key.includes(exe) && !key.includes('private marker'));
  }
  assert.ok(!JSON.stringify(raw).includes('private marker'));
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  assert.equal(projectLibraryEntries({ games: raw }).model.games.length, raw.length);
});

test('自动添加的来源标签不拆分同一入口，手填的版本名保留，无法确定目标时各自独立', async t => {
  const { db, rows, add } = fixture(t);
  add('from-steam', { source: 'steam', appid: '81' }, { sessions: 2 });
  add('from-folder');
  add('manual-hd');
  add('manual-standard');
  db.exec("INSERT INTO series(id,name,source,created_at,updated_at) VALUES('s','Edition','automatic',1,1)");
  const assign = db.prepare("INSERT INTO series_memberships(game_id,series_id,edition,custom_order,source) VALUES(?,'s',?,1,?)");
  assign.run('from-steam', 'Steam版', 'automatic');
  assign.run('from-folder', 'Sample', 'automatic');
  assign.run('manual-hd', 'HD', 'manual');
  assign.run('manual-standard', 'Standard', 'manual');
  const raw = rows();
  assert.equal(new Set(raw.map(game => game.launchEntryKey)).size, 3);
  assert.equal(raw.find(game => game.id === 'from-steam').readingSessionCount, 2);
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  const missing = [{ id: 'old' }, { id: 'empty', launchEntryKey: '' }, { id: 'spaces', launchEntryKey: ' ' }];
  const view = projectLibraryEntries({ games: [...raw, ...missing] });
  assert.deepEqual(view.model.games.map(game => game.id).sort(), ['empty', 'from-steam', 'manual-hd', 'manual-standard', 'old', 'spaces']);
});

test('在自动系列中通过编辑器改成 HD 和 Standard 后，两种版本各保留自己的入口', async t => {
  const { db, root, add, rows, snapshot } = fixture(t);
  add('a', { source: 'steam', appid: '81' });
  add('b');
  db.exec("INSERT INTO series(id,name,source,created_at,updated_at) VALUES('series-a','Sample','automatic',1,1)");
  const insert = db.prepare("INSERT INTO series_memberships(game_id,series_id,edition,custom_order,source) VALUES(?,'series-a',?,1,'automatic')");
  insert.run('a', 'Steam版'); insert.run('b', 'Sample');
  const identities = () => new Set(rows().map(game => game.launchEntryKey)).size;
  assert.equal(identities(), 1);
  const edit = (gameId, edition) => require('../services/series.cjs').handle(db, root, {
    action: 'series_member_update', id: 'series-a', gameId, values: { edition }
  });
  edit('a', 'HD'); edit('b', 'Standard');
  assert.deepEqual(db.prepare('SELECT source FROM series_memberships').all().map(m => m.source), ['automatic', 'automatic']);
  const before = snapshot();
  assert.equal(identities(), 2);
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  assert.deepEqual(projectLibraryEntries({ games: rows() }).model.games.map(game => game.id).sort(), ['a', 'b']);
  assert.deepEqual(snapshot(), before);
  edit('a', 'Steam版'); edit('b', 'Sample');
  assert.equal(identities(), 1);
});

test('模拟器同程序的不同游戏文件、标题 ID 和额外参数分开，空身份和损坏的记录不互相吞并', async t => {
  const { add, rows, temp } = fixture(t);
  const file = path.join(temp, 'yuzu.exe'), rom = path.join(temp, 'one.nsp');
  const game = { kind: 'yuzu', key: 'nx:one', titleId: '01', file: rom };
  const addRom = (id, data) => add(id, { emulator: { ...game, ...data } }, { file });
  addRom('a', {}); addRom('b', { file: path.join(temp, 'two.nsp') });
  addRom('c', { titleId: '02', key: 'nx:two' });
  addRom('d', { args: ['-g', rom, '--profile', 'one'] });
  addRom('e', { args: ['-g', rom, '--profile', 'two'] });
  for (const i of [1, 2]) {
    add('empty' + i, {}, { file: '' });
    add('broken' + i, {}, { original: '{' });
    add('unknown' + i, { emulator: { key: 'nx:name' } }, { file });
  }
  const raw = rows();
  assert.equal(raw.filter(row => row.launchEntryKey).length, 5);
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  assert.equal(projectLibraryEntries({ games: raw }).model.games.length, raw.length);
});

test('同会话数按最近打开、稳定 ID 选代表；系列去重，旧库仍能看到各个原 ID，批量读取没有逐项查询', async t => {
  const { db, root, add, rows } = fixture(t);
  const queries = () => {
    const calls = [];
    const proxy = Object.create(db, { prepare: { value: sql => { calls.push(sql); return db.prepare(sql); } } });
    games(proxy, root);
    return calls.length;
  };
  add('z', {}, { opened: NOW - 5 });
  const count = queries();
  add('b', {}, { opened: NOW - 1 }); add('a', {}, { opened: NOW - 1 });
  for (let i = 0; i < 100; i++) add('sample-' + i);
  assert.equal(queries(), count);
  const raw = rows(), model = { games: raw, collections: { series: [{ id: 's', count: 2 }],
    memberships: ['z', 'b'].map(gameId => ({ gameId, seriesId: 's' })) } };
  assert.equal(raw.find(game => game.id === 'a').readingSessionCount, 0);
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  for (const list of [raw, raw.slice().reverse()]) {
    const view = projectLibraryEntries({ ...model, games: list });
    assert.deepEqual(view.model.games.map(game => game.id), ['a']);
    assert.deepEqual(view.model.collections.memberships, [{ gameId: 'a', seriesId: 's' }]);
    assert.equal(view.model.collections.series[0].count, 1);
  }
  assert.equal(model.games.length, 103);
  assert.equal(model.collections.memberships.length, 2);
});

test('新版主区、左栏、最近、筛选和动态收藏夹只显示一次；手动收藏与详情历史保持选中的真实入口，旧版仍有三条',
  { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { db, root, temp, sample, snapshot, stop } = fixture(t);
  sample();
  const create = data => require('../services/library-collections.cjs').handle(db, root, { action: 'library_collection_create', ...data }).id;
  const manual = create({ name: 'Chosen', items: ['game:second'] });
  const all = create({ name: 'All', items: ['game:first', 'game:second', 'game:third'] });
  const dynamic = create({ name: 'Source', rules: { scope: 'all', filters: { source: ['folder'] } } });
  const before = snapshot(), service = startService(root), call = service.call, actions = [];
  stop.push(() => service.stop().catch(() => {}));
  service.call = (r, ms) => r.action === 'library_scan' ? Promise.resolve({ added: 0 })
    : ['library_open_directory', 'library_set_status'].includes(r.action) ? (actions.push(r), Promise.resolve({}))
    : ['game_enrich', 'jp_fetch_absence', 'text_source_activity'].includes(r.action) ? Promise.resolve({})
    : r.action === 'novel_shelf' ? Promise.resolve({ books: [], collections: [], totals: {}, categoryLabels: {} })
    : r.action === 'remote_game_library' ? Promise.resolve(r.operation === 'search' ? { items: [], done: true, errors: [] } : { groups: [], done: true, total: 0, completed: 0 })
    : call(r, ms);
  const server = await startWeb(service);
  stop.push(() => server.close());
  const edge = await startEdge(path.join(temp, 'edge')), { evaluate } = edge;
  stop.push(() => edge.stop());
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: "sessionStorage.setItem('megulit.startupNoticeShown','1');localStorage.setItem('megulit-onboarding',JSON.stringify({seen:true}))" });
  const until = async (js, what) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(js).catch(() => false)) return;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.fail('没有等到' + what);
  };
  const enter = async () => {
    await until('!!window.__megulitTest', '页面加载');
    await evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
  };
  const ids = selector => evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].map(n=>n.dataset.openGame||n.dataset.memberId).sort()`);
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click();1`);
  const folder = id => `.lm-side [data-folder="${id}"]`;
  const main = '.lm-grid [data-open-game]', side = '.lm-group:not([data-folder]) [data-open-game]', recent = '.lm-recent[data-open-game]';
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  await enter();
  await until(`!!document.querySelector('${folder(dynamic)} [data-open-game]')`, '收藏夹读入');
  for (const area of [main, side, recent, folder(all) + ' [data-open-game]', folder(dynamic) + ' [data-open-game]']) {
    assert.deepEqual(await ids(area), ['first'], area);
  }
  await click('.lm-scope');
  for (const key of ['all', 'gal']) {
    assert.equal(await evaluate(`document.querySelector('.lm-menu [data-menu="${key}"] small')?.textContent`), '1', key);
  }
  await click('.lm-scope');
  await click('.field-search .lf-toggle');
  for (const [facet, key] of [['source', 'steam'], ['source', 'folder']]) {
    assert.equal(await evaluate(`document.querySelector('.lm-filters [data-filter-facet="${facet}"][data-filter-key="${key}"]')?.dataset.count`), '1', key + '（2026-12-15 起筛选里不显示计数，数字在 data-count 上）');
  }
  await click('.field-search .lf-toggle');
  await evaluate(`import('./library-manage.js').then(m=>{window.unregisterDetail=m.registerLibraryDetail({canShow:one=>one.type==='game',
    mount:(box,one)=>{box.textContent=one.id;}});return 1})`);
  const detail = id => until(`document.querySelector('.lm-detail')?.textContent==='${id}'`, '详情 ' + id);
  await click(main); await detail('first');
  await click(folder(manual) + ' [data-open-game]'); await detail('second');
  assert.equal(await evaluate(`document.querySelector('${side}')?.getAttribute('aria-current')`), 'true');
  await click('[data-nav-step="-1"]'); await detail('first');
  await click('[data-nav-step="1"]'); await detail('second');
  const back = () => evaluate("document.querySelector('.lm-detail').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape', bubbles:true}))");
  await back();
  await click(folder(manual) + ' [data-open-folder]');
  assert.deepEqual(await ids(main), ['second']);
  const menu = (action, sub) => evaluate(`(() => {
    document.querySelector('${main}').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
    document.querySelector('.lm-menu [data-menu="${action}"]').click();
    if ('${sub || ''}') document.querySelector('.lm-menu [data-menu="${sub}"]').click();
    return 1;
  })()`);
  await menu('directory');
  await menu('status', 'finished');
  await until("document.querySelector('#toast')?.textContent.includes('玩完')", '单项操作完成');
  assert.deepEqual(actions, [{ action: 'library_open_directory', item: 'game:second' },
    { action: 'library_set_status', items: ['game:second'], status: 'finished' }]);
  await click(main); await detail('second');
  await back();
  await evaluate(`(()=>{const input=document.querySelector('#game-search');input.value='Blue sky';input.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  await until(`!document.querySelector('.lm-shelf') && !!document.querySelector('${side}')`, '副本别名搜索');
  assert.deepEqual(await ids(side), ['first']);
  /* 没有右栏组件时进实际的游戏详情页，只检查按钮绑定的 ID，不点击启动。 */
  await evaluate('window.unregisterDetail();1');
  await click(folder(manual) + ' [data-open-game]');
  await until("window.__megulitRoute().route==='game' && !!document.querySelector('[data-play=\"second\"]')", '手选目标的游戏详情');
  assert.deepEqual(snapshot(), before);

  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list')" });
  fs.writeFileSync(path.join(root, 'data', 'ui-state.json'), JSON.stringify({ 'megulit-library-edition': 'old', 'megulit-library-view': 'list' }));
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/?old#%7B%7D`);
  await enter();
  await until("!!document.querySelector('#library-results:not(.lib-manage) .series-game')", '旧库');
  assert.deepEqual(await ids('#library-results .series-game[data-member-id]'), ['first', 'second', 'third']);
  assert.deepEqual(snapshot(), before);
});

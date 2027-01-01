// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「添加资源」窗口（web/resources.js）：真实的服务端 + 无头 Edge，数据在临时目录，地址只连本机和 example.com（不真的联网） */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const { Resources } = require('../services/resources/index.cjs');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const hasEdge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)', 'ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));
const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value, 'base64').toString();

test('添加资源窗口：加、点名字打开、改地址、批量删、导入预览，都在一个窗口里做完', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-resources-ui-')), opened = [], app = [];
  const plain = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<p>hello</p>'); });
  await new Promise(done => plain.listen(0, '127.0.0.1', done));
  const games = new RemoteGames(root, { crypt, openSite: async url => { app.push(url); } });
  const service = new Resources(root, { crypt, games, novel: () => ({ runtime: {} }), openSystem: async url => { opened.push(url); }, video: async () => ({}) });
  const calls = [], removed = []; let down = true;
  let browser;
  const web = await startWeb({ call: request => { calls.push(request.operation); if (request.does === 'remove') removed.push(...request.ids);
    if (request.operation === 'check' && down) { down = false; return Promise.reject(Error('HOSTED_NETWORK')); }
    return service.handle(request); } });
  t.after(async () => { await browser?.stop(); web.close(); plain.closeAllConnections(); plain.close(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/resources.js` });
  for (let i = 0; i < 200 && !await browser.evaluate('location.pathname === "/resources.js" && !!document.body').catch(() => false); i++) await new Promise(r => setTimeout(r, 50));
  const address = `127.0.0.1:${plain.address().port}/books`;
  const out = JSON.parse(await browser.evaluate(`(async () => {
    for (const href of ['/remote-games.css', '/library-manage.css', '/resources.css']) { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = href; await new Promise(done => { css.onload = css.onerror = done; document.head.append(css); }); }
    const { openResources } = await import('/resources.js');
    const api = (action, values) => fetch('/svc', { method: 'POST', body: JSON.stringify({ action, ...values }) }).then(r => r.json()).then(r => { if (!r.ok) throw Error(r.error); return r.data; });
    const until = async (fn, what) => { for (let i = 0; i < 1000; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 20)); } throw Error('UI wait timed out: ' + what + ' ' + document.querySelector('.rs-dialog')?.innerText); };
    const out = {}, went = [], show = () => openResources({ api, locale: 'zh', kinds: ['novel'], onOpen: item => went.push(item.name) });
    let d = show();
    const $ = s => d.querySelector(s), rows = () => [...d.querySelectorAll('.rs-row')], row = name => rows().find(r => r.querySelector('.rs-name')?.textContent === name);
    const chips = () => [...d.querySelectorAll('.rs-form [data-kind][aria-pressed=true]')].map(b => b.dataset.kind);
    const reachable = node => { const r = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); };
    const pick = async (button, id) => { button.click(); await until(() => d.querySelector('.lm-menu [data-menu="' + id + '"]'), 'menu ' + id); const item = d.querySelector('.lm-menu [data-menu="' + id + '"]'), ok = reachable(item); item.click(); return ok; };
    const idle = () => !$('.rs-form').hasAttribute('data-busy');
    out.start = [chips(), document.activeElement.name, !!$('.rs-empty')];

    /* 选错连接方式：说清楚，再给别的路走 */
    out.menuOnTop = await pick($('[data-type]'), 'opds');
    $('[name=address]').value = ${JSON.stringify(address)}; $('.rs-form').requestSubmit();
    await until(() => idle() && $('[data-said] button'), 'suggestions');
    out.suggested = [$('[data-said]').dataset.tone, [...$('[data-said]').querySelectorAll('button')].map(b => b.textContent), rows().length];
    [...$('[data-said]').querySelectorAll('button')].find(b => b.textContent.includes('网页')).click();
    await until(() => rows().length === 1, 'added as a website');
    out.added = [rows()[0].querySelector('.rs-place').textContent, rows()[0].querySelector('.rs-place').title || rows()[0].querySelector('.rs-place').dataset.tooltip, chips(), $('[data-type]').textContent, $('[name=address]').value];

    /* 点名字就开：默认浏览器；改成 MeguLit 里以后在里面开 */
    const first = rows()[0].querySelector('.rs-name').textContent;
    row(first).querySelector('[data-go]').click(); await new Promise(r => setTimeout(r, 400));
    row(first).querySelector('[data-edit-this]').click(); await until(() => $('[data-edit] [data-open=app]'), 'open mode');
    $('[data-edit] [data-open=app]').click(); $('[data-edit]').requestSubmit(); await until(() => !$('[data-edit]'), 'open mode changed');
    row(first).querySelector('.rs-under').click(); await new Promise(r => setTimeout(r, 400));

    /* 改名字、改地址 */
    out.direct = ['[data-edit-this]', '[data-halt]', '[data-remove]'].map(one => reachable(row(first).querySelector(one)));
    out.quiet = [d.querySelectorAll('.switch').length, getComputedStyle(row(first).querySelector('[data-pick]')).opacity];
    row(first).querySelector('[data-pick]').focus(); await until(() => getComputedStyle(row(first).querySelector('[data-pick]')).opacity === '1', 'the focused box shows');
    row(first).querySelector('[data-edit-this]').click();
    await until(() => $('[data-edit] [name=address]'), 'editor');
    out.editing = $('[data-edit] [name=address]').value;
    $('[data-edit] [name=name]').value = '常看的页面'; $('[data-edit] [name=address]').value = 'https://example.com/second'; $('[data-edit]').requestSubmit();
    await until(() => row('常看的页面') && !$('[data-edit]'), 'edited');
    out.edited = row('常看的页面').querySelector('.rs-place').title || row('常看的页面').querySelector('.rs-place').dataset.tooltip;

    /* 导入：先看清楚再写 */
    const file = text => { const t = new DataTransfer(); t.items.add(new File([text], 'a.json')); $('input[type=file]').files = t.files; $('input[type=file]').dispatchEvent(new Event('change')); };
    file(JSON.stringify({ megulitResources: 1, items: [{ name: '家里的书库', address: 'https://example.com/page', type: 'website', kinds: ['novel'] },
      { name: '重复的', address: 'https://www.example.com/second/', type: 'website' }, { address: 'file:///D:/<b>books</b>.html' }] }));
    await until(() => $('[data-write]'), 'preview');
    out.preview = [rows().map(r => [r.dataset.does, r.querySelector('.rs-name').textContent]), !!$('.rs-list b'), $('[data-write]').textContent];
    out.beforeWrite = (await api('resource_library', { operation: 'list' })).items.length;
    $('[data-write]').click(); await until(() => row('家里的书库') && !$('[data-write]'), 'imported');
    out.afterWrite = rows().length;
    file('not json'); await until(() => $('[data-foot]').dataset.tone === 'bad', 'bad file');
    out.badFile = rows().length;

    /* 一行上直接停用、启用 */
    row('家里的书库').querySelector('[data-halt]').click(); await until(() => row('家里的书库').hasAttribute('data-off'), 'one off');
    out.oneOff = rows().filter(r => r.hasAttribute('data-off')).length;
    row('家里的书库').querySelector('[data-on]').click(); await until(() => !row('家里的书库').hasAttribute('data-off'), 'one on');
    /* 多选：停用，再删；删了能撤销，撤销前服务端什么都没动 */
    $('[data-many]').click(); out.choosing = [d.hasAttribute('data-selecting'), $('[data-do=remove]').disabled];
    rows()[0].querySelector('.rs-under').click(); out.pickedByRow = [rows().filter(r => r.hasAttribute('data-picked')).length, d.open];
    $('[data-all]').click(); $('[data-do=disable]').click();
    await until(() => rows().every(r => r.hasAttribute('data-off')), 'all off');
    $('[data-do=remove]').click(); await until(() => $('.rs-empty'), 'taken away'); out.pending = [(await api('resource_library', { operation: 'list' })).items.length, document.querySelectorAll('dialog').length, $('[data-foot]').textContent];
    $('[data-undo]').click(); await until(() => rows().length === 2, 'undone'); out.undone = [(await api('resource_library', { operation: 'list' })).items.length, $('[data-undo]').hidden];
    /* 连不上的标在那一行，重试好了就没了；网页不去碰 */
    await api('resource_library', { operation: 'import', text: JSON.stringify({ megulitResources: 1, items: [{ name: '一个文件', address: ${JSON.stringify('http://' + address + '/a.mp4')}, type: 'link', kinds: ['video'] }] }) });
    d.close(); await until(() => !document.querySelector('.rs-dialog'), 'closed'); d = show(); await until(() => d.querySelector('.rs-bad'), 'offline');
    out.offline = [row('一个文件').querySelector('.rs-bad').textContent, d.querySelectorAll('.rs-bad').length];
    row('一个文件').querySelector('[data-retry]').click(); await until(() => !d.querySelector('.rs-bad') && !row('一个文件').querySelector('.rs-state').textContent, 'back online');
    /* 五十条、名字很长：三个按钮还在同一列，横向不出滚动条 */
    await api('resource_library', { operation: 'import', text: JSON.stringify({ megulitResources: 1, items: Array.from({ length: 47 }, (_, i) => ({ name: i ? '第 ' + i + ' 条' : '长'.repeat(100), address: 'https://s' + i + '.example.com/', type: 'website', kinds: ['game'] })) }) });
    d.close(); d = show(); await until(() => rows().length === 50, 'fifty');
    out.aligned = [new Set(rows().map(r => Math.round(r.querySelector('[data-remove]').getBoundingClientRect().left))).size, new Set(rows().map(r => Math.round(r.querySelector('.rs-from').getBoundingClientRect().left))).size, $('[data-list]').scrollWidth <= $('[data-list]').clientWidth];
    /* 关窗口时，还没真的删的这时候删掉 */
    $('[data-many]').click(); $('[data-all]').click(); $('[data-do=remove]').click(); await until(() => $('.rs-empty'), 'removed');
    out.same = show() === d; d.close(); d = show(); out.again = d.open; d.close(); await until(() => !document.querySelector('.rs-dialog'), 'closed');
    return JSON.stringify(out);
  })()`));
  assert.deepEqual(out.start, [['novel'], 'address', true]);
  assert.equal(out.menuOnTop, true, '窗口里的菜单没有被挡住');
  assert.equal(out.suggested[0], 'bad'); assert.ok(out.suggested[1].length >= 2, '给出别的连接方式'); assert.equal(out.suggested[2], 0, '没连上就不加');
  assert.deepEqual(out.added.splice(0, 2), [address.split('/')[0], 'http://' + address], '列表上写是哪台机器，悬停看得到整条地址');
  assert.deepEqual(out.added[0], [], '加好以后「里面有」恢复成没选'); assert.match(out.added[1], /自动/); assert.equal(out.added[2], '');
  assert.deepEqual(opened, ['http://' + address], '第一次点用默认浏览器开');
  assert.deepEqual(app, ['http://' + address], '改成 MeguLit 里以后，点那一行在里面开');
  assert.equal(out.editing, 'http://' + address); assert.equal(out.edited, 'https://example.com/second');
  assert.deepEqual(out.preview[0].map(([does]) => does), ['add', 'have', 'bad']);
  assert.equal(out.preview[0][2][1], 'file:///D:/<b>books</b>.html', '用不了的照写文件里的原地址'); assert.equal(out.preview[1], false, '地址当文字显示，不当网页');
  assert.equal(out.beforeWrite, 1, '预览时什么都没写'); assert.equal(out.afterWrite, 2); assert.equal(out.badFile, 2);
  assert.deepEqual(out.direct, [true, true, true], '改名、停用、删除在行上直接能点');
  assert.deepEqual(out.quiet, [0, '0'], '平时没有开关，勾选也不露出来');
  assert.equal(out.oneOff, 1); assert.deepEqual(out.choosing, [true, true], '还没选就不能删'); assert.deepEqual(out.pickedByRow, [1, true], '多选时点一行是选，不是打开');
  assert.deepEqual(out.pending, [2, 1, '删掉了 2 条'], '能撤销的时候还没真的删，也不叠第二个窗口'); assert.deepEqual(out.undone, [2, true]);
  assert.deepEqual(out.offline, ['连不上', 1]); assert.deepEqual(out.aligned, [1, 1, true], '列对得齐');
  assert.equal(out.same, true, '已经开着就用那一个');
  assert.equal(out.again, true, '刚关掉马上再开，也是开着的');
  for (let i = 0; i < 100 && removed.length < 50; i++) await new Promise(r => setTimeout(r, 50));
  assert.equal(removed.length, 50, '只有最后那次真的删了'); await service.queue;
  assert.deepEqual((await service.handle({ operation: 'list' })).items, []);
});

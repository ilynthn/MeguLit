// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 清单入口和聚合搜索的网页一律在 MeguLit 自己的窗口里打开（无地址栏的
   app 窗口，标题写站名），从不交给系统浏览器；能按规则读的站（作品来源清单里的规则）像 files-a 一样在游戏库里逐级浏览，下载时由
   MeguLit 接管窗口里的下载、解压入库。
   第一部分用一个假 Chromium（走 CDP 管道）代替真浏览器，断言点按钮后谁被启动了；第二部分用真 Edge（无头）读一个本机的
   kun 系假站点，从列表一路走到下载解压。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { zip } = require('./helpers/engine-fixtures.cjs');
const { fakeEdge } = require('./helpers/fake-edge.cjs');

const edgeBinary = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)', 'ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))]
  .find(p => p && fs.existsSync(p));
const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value, 'base64').toString();
const temp = (t, name) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true, maxRetries:10, retryDelay:200 }));
  return dir;
};

function service(t) {
  const root = temp(t, 'site-browser-');
  const { edge, spawned } = fakeEdge(t, /[\\/](services[\\/](remote-games|browser)|core[\\/]explorer)/);
  const { RemoteGames } = require('../services/remote-games/index.cjs');
  const games = new RemoteGames(root, { crypt });
  t.after(async () => { await games.browser?.close?.(); });
  return { games, edge, spawned };
}

test('清单入口：点规则读不了的站（乙女游戏 board-e 之外的站同理）在 MeguLit 的窗口里打开，不启动系统浏览器', async t => {
  const { games, edge, spawned } = service(t);
  await games.handle({ operation:'sites_consent', accepted:true });
  const result = await games.handle({ operation:'site_open', site:'review-r', host:'review.invalid' });
  assert.deepEqual(result, { opened:true, url:'https://review.invalid/' });
  const system = spawned.filter(p => p.binary !== edge);
  assert.deepEqual(system.map(p => [path.basename(p.binary), ...p.args.filter(a => /^https?:/.test(a))]), [], 'the system browser was started');
  const windows = spawned.filter(p => p.binary === edge && !p.args.includes('--headless=new'));
  assert.equal(windows.length, 1, 'one MeguLit window');
  const [window] = windows;
  assert.ok(window.args.some(arg => arg.startsWith('--app=')), 'an app window: no address bar, no tabs');
  assert.ok(window.args.some(a => a.startsWith('--user-data-dir=') && a.includes(path.join('cache', 'remote-game-sites'))), 'MeguLit’s own profile, not the user’s browser');
  assert.deepEqual(window.navigated, ['https://review.invalid/']);
  assert.deepEqual(window.titles, [JSON.stringify('review.invalid · MeguLit')]);
  assert.equal(window.windowState, 'normal');
  assert.equal(window.downloads?.behavior, 'allowAndName', 'downloads in the window are MeguLit’s');
  assert.equal(path.basename(window.downloads.downloadPath), '.megulit-browser');
});

test('聚合搜索结果的「打开网页」也在同一个 MeguLit 窗口里打开；没同意第三方说明前什么都不开', async t => {
  const { games, edge, spawned } = service(t);
  await assert.rejects(games.handle({ operation:'site_page', url:'https://www.board-c.invalid/galgame/1' }), /HOSTED_CONSENT/);
  assert.equal(spawned.length, 0);
  await games.handle({ operation:'sites_consent', accepted:true });
  await assert.rejects(games.handle({ operation:'site_page', url:'file:///C:/Windows/win.ini' }), /HOSTED_ADDRESS/);
  await games.handle({ operation:'site_page', url:'https://www.catalog-g.invalid/GA1' });
  assert.ok(spawned.every(p => p.binary === edge), 'only MeguLit’s window');
  assert.deepEqual(spawned.flatMap(p => p.navigated), ['https://www.catalog-g.invalid/GA1']);
});

test('聚合搜索结果是能按规则读的站上的作品时，在游戏库里打开那部作品的目录，不开任何窗口', async t => {
  const { games, spawned } = service(t);
  await games.handle({ operation:'sites_consent', accepted:true });
  assert.deepEqual(await games.handle({ operation:'site_page', url:'https://www.board-c.invalid/galgame/2949' }),
    { route:{ address:'https://www.board-c.invalid/', name:'www.board-c.invalid', hosts:['www.board-c.invalid', 'board-c.invalid', 'www.board-c-alt.invalid', 'board-c-alt.invalid'], path:'/2949' } });
  assert.equal((await games.handle({ operation:'site_page', url:'https://board-b.invalid/467c8d09' })).route.path, '/467c8d09');
  assert.equal(spawned.length, 0, 'no browser at all: the library reads the site in the background when it lists the folder');
});

test('能按规则读的站（board-b、board-c、board-e）标成可连接，加成网站文件索引在游戏库里浏览，而不是打开网页', async t => {
  const { games } = service(t);
  const { sites } = await games.handle({ operation:'sites' });
  const connect = sites.filter(s => s.connect).map(s => s.id);
  for (const id of ['files-a', 'board-b', 'board-c', 'board-e']) assert.ok(connect.includes(id), id);
  assert.ok(!connect.includes('review-r'), 'a site without rules stays a button that opens the MeguLit window');
});

/* ---- a kun-style site on this machine, read by real Edge ---- */
function kunSite(t) {
  const archive = zip({ 'Fixture/game.exe':Buffer.alloc(4096, 1), 'Fixture/data.xp3':'fixture' });
  const page = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body>${body}</body>`;
  const works = [['0a1b2c3d', 'ペット探偵Y\u2019s'], ['1b2c3d4e', '海之声']];
  // like board-c, the site lists the most recently touched resource first: every visit shows them the other way round
  const cards = [
    `<div class="card"><div><span>PC游戏</span><span>日文</span><span>日本語</span></div>
      <div><p>[PC-JP]ペット探偵Y's</p><div><span>发布者</span><div class="links" data-pan="/s/Kf3Share" data-code="abcd"></div><button aria-label="下载这一条">↓</button></div></div></div>`,
    `<div class="card"><div><span>简体中文</span></div><div><h3>【汉化】宠物侦探</h3><div class="links" data-pan="s2" data-code="wxyz"></div><button aria-label="下载这一条">↓</button></div></div>`];
  let visits = 0;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (html, type = 'text/html; charset=utf-8') => { res.writeHead(200, { 'Content-Type':type }); res.end(html); };
    if (url.pathname === '/') return send(page('首页', '<a href="/galgame">游戏下载</a>'));
    if (url.pathname === '/galgame') return send(page('列表', works.map(([id, name]) => `<a href="/${id}"><div><h2>${name}</h2><span>PC游戏</span></div></a>`).join('')));
    if (url.pathname === '/search') return send(page('搜索', `<input placeholder="关键词"><button>搜索</button><div id=out></div><script>
      const input = document.querySelector('input'); let words = '';
      input.addEventListener('keydown', e => { if (e.key === 'Enter') words = input.value; });
      document.querySelector('button').onclick = () => { document.getElementById('out').innerHTML = ${JSON.stringify(works)}
        .filter(([, n]) => n.includes(words)).map(([id, n]) => '<a href="/' + id + '"><h2>' + n + '</h2></a>').join(''); };</script>`));
    if (url.pathname === '/0a1b2c3d') return send(page('作品', `<a href="https://vndb.org/v1">VNDB</a>
      <div class="group">${(visits++ % 2 ? [...cards].reverse() : cards).join('')}</div>
      <script>for (const b of document.querySelectorAll('button[aria-label]')) b.onclick = () => {
        const links = b.previousElementSibling, { pan, code } = links.dataset;
        links.innerHTML = '<span>链接 #1 · 4KB</span><button>获取下载链接</button>';
        links.querySelector('button').onclick = () => { links.innerHTML += '<p>提取码 ' + code + ' 解压码 megu</p><a href="/redirect?url=' + encodeURIComponent(location.origin + (pan[0] === '/' ? pan : '/pan/' + pan)) + '">网盘</a>'; };
      };</script>`));
    if (/^\/pan\/s[12]$/.test(url.pathname)) return send(page('网盘', `<a id="dl" href="/files/game.zip">下载</a>`));
    // a Cloudreve v3 share (one board site keeps its files on one): its files and their download links are a public API, behind the share's code
    const share = (code, data) => send(JSON.stringify({ code, data, msg:'' }), 'application/json');
    if (url.pathname === '/s/Kf3Share') return send(page('资源盘', '<div id="app"></div>'));
    if (url.pathname === '/api/v3/share/info/Kf3Share') return url.searchParams.get('password') === 'abcd'
      ? share(0, { key:'Kf3Share', locked:false, is_dir:true, source:{ name:'ペット探偵', size:0 } }) : share(40019, null);
    // listed folder first, the way the drive answers; MeguLit lists by name
    if (url.pathname === '/api/v3/share/list/Kf3Share/') return share(0, { objects:[{ type:'dir', name:'tools', size:0 }, { type:'file', name:'game.zip', size:archive.length }] });
    if (url.pathname === '/api/v3/share/list/Kf3Share/tools/') return share(0, { objects:[{ type:'file', name:'readme.txt', size:5 }] });
    if (url.pathname === '/api/v3/share/download/Kf3Share' && req.method === 'PUT')
      return share(0, url.searchParams.get('path') === '/game.zip' ? '/files/game.zip' : '/files/none');
    if (url.pathname === '/files/game.zip') { res.writeHead(200, { 'Content-Type':'application/zip', 'Content-Disposition':'attachment; filename="game.zip"', 'Content-Length':archive.length }); return res.end(archive); }
    res.writeHead(404); res.end();
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => {
    t.after(() => { server.closeAllConnections(); server.close(); });
    done('http://127.0.0.1:' + server.address().port);
  }));
}

test('按规则读站：作品列表、资源条目（站点写的名字和日文原版/汉化标签）、站内搜索；网盘文件原生列出、不开窗口直接下载，读不了的网盘才在窗口里下载，都由 MeguLit 接管并解压', { skip:!edgeBinary }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-browser-live-')), origin = await kunSite(t);
  const { SiteBrowser } = require('../services/browser/site-browser.cjs');
  const { startBrowser } = require('../services/browser/session.cjs');
  const rules = require('../services/remote-games/site-rules.cjs'), { ORIGINAL_TAG } = require('../services/site-packs.cjs');
  const { Downloads } = require('../services/remote-games/downloads.cjs');
  const destination = path.join(root, 'games');
  // the test never shows a window on the desktop: the "window" runs headless too, the user's click is a page script. A local
  // page has no Cloudflare check, so the sessions skip reading the browser's own User-Agent (one Edge start fewer)
  const windows = [];
  const browser = new SiteBrowser(root, { binary:() => edgeBinary, start:(binary, args, options) => {
    if (options.visible) windows.push('window');
    return startBrowser(binary, args, { ...options, visible:false, agent:'probe' });
  }, folder:() => path.join(destination, '.megulit-browser') });
  // the browsers first: they hold their profiles until they exit
  t.after(async () => { await browser.close(); fs.rmSync(root, { recursive:true, force:true, maxRetries:20, retryDelay:250 }); });
  // the page rules of an installed list's browser-read site (the test list's board-next, filed under its list)
  const site = { id:'fixture', rules:require('../services/source-config.cjs').current.indexes.find(s => s.id === 'board-b').rules, archivePassword:'' };
  const source = rules.open({ site, root:origin, browser });
  const all = async iterable => { const out = []; for await (const row of iterable) out.push(row); return out; };

  assert.deepEqual((await all(source.list('/'))).map(r => [r.path, r.name, r.dir]), [['/0a1b2c3d', 'ペット探偵Y’s', true], ['/1b2c3d4e', '海之声', true]]);
  const resources = await all(source.list('/0a1b2c3d'));
  assert.deepEqual(resources.map(r => [r.name, r.tags, r.dir]),
    [["[PC-JP]ペット探偵Y's", [{ kind:ORIGINAL_TAG }], true], ['【汉化】宠物侦探', [{ kind:'translated' }], true]], 'a resource is a folder: what its drive holds');
  for (const r of resources) assert.match(r.path, /^\/0a1b2c3d\/[0-9a-f]{8}$/, 'a resource is known by what it is, not where it sits');
  const again = await all(source.list('/0a1b2c3d'));
  assert.deepEqual(again.map(r => r.path), resources.map(r => r.path).reverse(), 'the site turned the list round; the keys went with the resources');
  assert.deepEqual((await all(source.search('/', '海'))).map(r => r.path), ['/1b2c3d4e'], 'the site’s own search page');

  fs.mkdirSync(destination, { recursive:true });
  const downloads = new Downloads(root, async () => source, () => {}, { extractOnly:true, follow:(capture, options) => browser.follow(capture, options) });
  downloads.setDestination(destination);
  const finished = async id => {
    for (let i = 0; i < 150 && !['done', 'error', 'unrecognized'].includes(downloads.jobs.find(j => j.id === id)?.status); i++) await new Promise(r => setTimeout(r, 100));
    return downloads.state().jobs.find(j => j.id === id);
  };

  // a drive MeguLit reads (a Cloudreve share): the resource folder lists the drive's files, and a file downloads with no window
  const raw = resources.find(r => r.name.startsWith('[PC-JP]'));
  const held = await all(source.list(raw.path));
  assert.deepEqual(held.map(r => [r.path, r.name, r.size, r.kind]),
    [[raw.path + '/f0', 'game.zip', held[0].size, 'archive'], [raw.path + '/f1', 'tools readme.txt', 5, 'drive']]);
  assert.ok(held[0].size > 0, 'the drive’s own file size');
  const native = await finished(downloads.start('fixture', held[0].path).id);
  assert.equal(native.status, 'done', JSON.stringify(native));
  assert.ok(fs.existsSync(path.join(native.directory, 'Fixture', 'game.exe')), 'downloaded and extracted');
  assert.deepEqual(windows, [], 'no window opened: the share’s file went straight into the download panel');
  fs.rmSync(native.directory, { recursive:true, force:true });

  // a drive MeguLit does not read: the folder holds the share page, which downloads through the window
  const translated = resources.find(r => r.name === '【汉化】宠物侦探');
  assert.deepEqual((await all(source.list(translated.path))).map(r => [r.path, r.name, r.kind]), [[translated.path + '/page', '127.0.0.1', 'page']]);
  // listed in one order, downloaded from a page in the other: still the resource the user picked
  const picked = again[0];
  assert.equal(picked.name, '【汉化】宠物侦探');
  const job = downloads.start('fixture', picked.path + '/page');
  // the user clicks 下载 on the drive page MeguLit opened for this resource
  for (let i = 0; i < 100 && !(await browser.window?.evaluate('location.pathname').catch(() => ''))?.startsWith('/pan/'); i++) await new Promise(r => setTimeout(r, 100));
  assert.equal(await browser.window.evaluate('location.pathname'), '/pan/s2', 'the picked resource’s drive link, opened in the MeguLit window');
  assert.match(await browser.window.evaluate('document.title'), /在 MeguLit 中下载：【汉化】宠物侦探（提取码 wxyz）/);
  for (let i = 0; i < 100 && !(await browser.window.evaluate('!!document.getElementById("dl")').catch(() => false)); i++) await new Promise(r => setTimeout(r, 100));
  // a second title on the same window (the next download, or a check before it) replaces the first; the two never fight
  await browser.window.title('第二个标题');
  await browser.window.navigate(origin + '/pan/s2');
  for (let i = 0; i < 100 && !(await browser.window.evaluate('!!document.getElementById("dl")').catch(() => false)); i++) await new Promise(r => setTimeout(r, 100));
  assert.equal(await browser.window.evaluate('document.title'), '第二个标题');
  assert.equal(await browser.window.evaluate('[...document.querySelectorAll("title")].map(t => t.textContent).join()'), '第二个标题', 'the page still answers');
  await browser.window.evaluate('document.getElementById("dl").click()');
  const done = await finished(job.id);
  assert.equal(done.status, 'done', JSON.stringify(done));
  assert.equal(done.name, 'game.zip');
  assert.ok(fs.existsSync(path.join(done.directory, 'Fixture', 'game.exe')), 'extracted into the download folder');
  assert.deepEqual(fs.readdirSync(path.join(destination, '.megulit-browser')), [], 'the browser’s copy was taken, not left behind');
});

/* CI 2026-12-23：268/268 字节收完、Edge 也报了 completed，任务却一直停在 downloading：接管要等下载窗口的 Edge 进程退出才放行，
   而忙的机器上 Edge 退出可以很久。这里的假会话把退出时机交给测试控制。 */
function slowClosing(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-browser-closing-')), destination = path.join(root, 'games'), folder = path.join(destination, '.megulit-browser');
  fs.mkdirSync(destination, { recursive:true });
  const { SiteBrowser } = require('../services/browser/site-browser.cjs');
  const { Downloads } = require('../services/remote-games/downloads.cjs');
  const archive = zip({ 'Fixture/game.exe':Buffer.alloc(64, 1), 'Fixture/data.xp3':'fixture' }), sessions = [];
  const start = async (binary, args, { visible }) => {
    const handlers = {}, exits = [];
    let exited = false, left;
    const gone = new Promise(resolve => { left = resolve; });
    const emit = (method, params) => { for (const handler of handlers[method] || []) handler(params); };
    const session = { visible, closing:false,
      /* the browser's side of one download, in the order Edge reports it */
      begin(guid) { emit('Browser.downloadWillBegin', { guid, url:'http://127.0.0.1/files/game.zip', suggestedFilename:'game.zip' }); },
      finish(guid) {
        fs.writeFileSync(path.join(folder, guid), archive);
        for (const state of ['inProgress', 'completed']) emit('Browser.downloadProgress', { guid, receivedBytes:archive.length, totalBytes:archive.length, state });
      },
      exit() { if (!exited) { exited = true; for (const handler of exits) handler(); left(); } } };
    sessions.push(session);
    return { exited:() => exited, on:(method, handler) => (handlers[method] ||= []).push(handler), onExit:handler => exits.push(handler),
      title:async () => {}, show:async () => {}, hide:async () => {}, takeDownloads:async () => {}, cancelDownload:async () => {}, cookies:async () => [], restoreCookies:async () => {},
      navigate:async url => { session.at = url; return {}; }, close:() => { session.closing = true; return gone; } };
  };
  const browser = new SiteBrowser(root, { binary:() => 'edge', start, folder:() => folder });
  const source = { browser:true, site:'fixture', fetch:(key, options) => browser[key.startsWith('/direct') ? 'fetchFile' : 'download']('http://127.0.0.1' + key, options) };
  const downloads = new Downloads(root, async () => source, () => {}, { extractOnly:true, follow:(capture, options) => browser.follow(capture, options) });
  downloads.setDestination(destination);
  // a job still saves its list after it says done: its folder goes last
  t.after(async () => { for (const s of sessions) s.exit(); await downloads.stop(); await browser.close(); fs.rmSync(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); });
  const until = async (what, ok) => {
    for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 25));
    assert.ok(ok(), what + '：' + JSON.stringify(downloads.state().jobs));
  };
  return { downloads, sessions, until, job:id => downloads.state().jobs.find(j => j.id === id) };
}

test('文件收完就进入解压和完成，不等下载窗口的浏览器进程退出；下一个下载等它退出后再开新窗口', async t => {
  const { downloads, sessions, until, job } = slowClosing(t);
  const first = downloads.start('fixture', '/one').id;
  await until('第一个窗口打开了页面', () => sessions[0]?.at);
  sessions[0].begin('g1'); sessions[0].finish('g1');
  await until('浏览器还没退出，任务已经完成', () => job(first).status === 'done');
  assert.ok(fs.existsSync(path.join(job(first).directory, 'Fixture', 'game.exe')), '已经解压');
  assert.equal(sessions[0].closing, true, '窗口已经在关');

  const second = downloads.start('fixture', '/two').id;
  await new Promise(r => setTimeout(r, 200));
  assert.equal(sessions.length, 1, '同一个配置目录不能同时开两个浏览器');
  assert.equal(sessions[0].at, 'http://127.0.0.1/one', '也不把页面交给正在关的窗口');
  sessions[0].exit();
  await until('旧窗口退出后开了新窗口', () => sessions[1]?.at === 'http://127.0.0.1/two');
  sessions[1].begin('g2'); sessions[1].finish('g2'); sessions[1].exit();
  await until('第二个也完成', () => job(second).status === 'done');
});

test('下载窗口慢慢退出时，后台会话正在收的文件不受影响', async t => {
  const { downloads, sessions, until, job } = slowClosing(t);
  downloads.start('fixture', '/one');
  await until('窗口打开了页面', () => sessions[0]?.at);
  sessions[0].begin('g1'); sessions[0].finish('g1');
  const direct = downloads.start('fixture', '/direct').id;
  await until('后台会话开始下载', () => sessions[1]?.at);
  assert.equal(sessions[1].visible, false);
  sessions[0].exit(); // before the file begins: the claim stays
  sessions[1].begin('g2'); sessions[1].finish('g2');
  await until('后台下载完成', () => job(direct).status === 'done');
});

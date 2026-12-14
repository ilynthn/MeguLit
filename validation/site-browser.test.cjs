// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 店主：「为啥点了乙女之后跳转到外部浏览器了」。常用下载站和聚合搜索的网页一律在 MeguLit 自己的窗口里打开（无地址栏的
   app 窗口，标题写站名），从不交给系统浏览器；能按规则读的站（site-rules.json）像 shinnku 一样在游戏库里逐级浏览，下载时由
   MeguLit 接管窗口里的下载、解压入库。
   第一部分用一个假 Chromium（走 CDP 管道）代替真浏览器，断言点按钮后谁被启动了；第二部分用真 Edge（无头）读一个本机的
   kun 系假站点，从列表一路走到下载解压。 */
const test = require('node:test'), assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { PassThrough } = require('node:stream');
const { zip } = require('./helpers/engine-fixtures.cjs');

const edgeBinary = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)', 'ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))]
  .find(p => p && fs.existsSync(p));
const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value, 'base64').toString();
const temp = (t, name) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  t.after(() => fs.rmSync(dir, { recursive:true, force:true, maxRetries:10, retryDelay:200 }));
  return dir;
};

/* every process MeguLit starts: the fake Edge answers the debugging pipe, anything else (explorer.exe opening the system
   browser) is only recorded */
function fakeProcesses(edge) {
  const spawned = [];
  function spawn(binary, args = []) {
    const child = new EventEmitter();
    const launch = { binary, args, navigated:[], titles:[], windowState:'' };
    spawned.push(launch);
    child.unref = () => {};
    if (binary !== edge) { setImmediate(() => child.emit('exit', 0)); return child; }
    const input = new PassThrough(), output = new PassThrough();
    child.stdio = [null, null, null, input, output];
    let exited = false;
    const exit = () => { if (!exited) { exited = true; setImmediate(() => child.emit('exit', 0)); } };
    launch.close = exit;
    const page = { title:'' };
    const handlers = {
      'Target.getTargets': () => ({ targetInfos:[{ type:'page', targetId:'page-1' }] }),
      'Target.attachToTarget': () => ({ sessionId:'s' }),
      'Browser.getVersion': () => ({ userAgent:'Mozilla/5.0 Chrome/150.0.0.0' }),
      'Page.navigate': ({ url }) => { launch.navigated.push(url); page.title = new URL(url).hostname; return { frameId:'f' }; },
      'Page.addScriptToEvaluateOnNewDocument': ({ source }) => { launch.titles.push(/__megulitTitle = ("[^"]*")/.exec(source)?.[1]); return { identifier:String(launch.titles.length) }; },
      'Runtime.evaluate': () => ({ result:{ value:page.title } }),
      'Browser.getWindowForTarget': () => ({ windowId:1 }),
      'Browser.setWindowBounds': ({ bounds }) => { launch.windowState = bounds.windowState; return {}; },
      'Browser.setDownloadBehavior': params => { launch.downloads = params; return {}; },
      'Browser.close': () => { exit(); return {}; }
    };
    let packet = '';
    input.setEncoding('utf8');
    input.on('data', text => {
      packet += text;
      for (let index; (index = packet.indexOf('\0')) >= 0;) {
        const message = JSON.parse(packet.slice(0, index));
        packet = packet.slice(index + 1);
        const result = handlers[message.method]?.(message.params || {}) ?? {};
        if (!exited) output.write(JSON.stringify({ id:message.id, result }) + '\0');
      }
    });
    return child;
  }
  return { spawn, spawned };
}

function service(t) {
  const root = temp(t, 'site-browser-');
  const programs = path.join(root, 'Programs'), edge = path.join(programs, 'Microsoft/Edge/Application/msedge.exe');
  fs.mkdirSync(path.dirname(edge), { recursive:true }); fs.writeFileSync(edge, '');
  const previous = process.env.ProgramFiles, previous86 = process.env['ProgramFiles(x86)'], local = process.env.LOCALAPPDATA;
  process.env.ProgramFiles = programs; delete process.env['ProgramFiles(x86)']; delete process.env.LOCALAPPDATA;
  const fake = fakeProcesses(edge);
  t.mock.method(childProcess, 'spawn', fake.spawn);
  // modules that keep a reference to spawn are loaded again, so they start the fake processes
  const fresh = () => { for (const file of Object.keys(require.cache)) if (/[\\/](services[\\/](remote-games|browser)|core[\\/]explorer)/.test(file)) delete require.cache[file]; };
  fresh();
  const { RemoteGames } = require('../services/remote-games/index.cjs');
  const games = new RemoteGames(root, { crypt });
  t.after(async () => {
    for (const launch of fake.spawned) launch.close?.();
    await games.browser?.close?.();
    fresh();
    process.env.ProgramFiles = previous;
    if (previous86 !== undefined) process.env['ProgramFiles(x86)'] = previous86;
    if (local !== undefined) process.env.LOCALAPPDATA = local;
  });
  return { games, edge, spawned:fake.spawned };
}

test('常用下载站：点规则读不了的站（乙女游戏 otoame 之外的站同理）在 MeguLit 的窗口里打开，不启动系统浏览器', async t => {
  const { games, edge, spawned } = service(t);
  await games.handle({ operation:'sites_consent', accepted:true });
  const result = await games.handle({ operation:'site_open', site:'2dfan', host:'2dfan.com' });
  assert.deepEqual(result, { opened:true, url:'https://2dfan.com/' });
  const system = spawned.filter(p => p.binary !== edge);
  assert.deepEqual(system.map(p => [path.basename(p.binary), ...p.args.filter(a => /^https?:/.test(a))]), [], 'the system browser was started');
  const windows = spawned.filter(p => p.binary === edge && !p.args.includes('--headless=new'));
  assert.equal(windows.length, 1, 'one MeguLit window');
  const [window] = windows;
  assert.ok(window.args.some(arg => arg.startsWith('--app=')), 'an app window: no address bar, no tabs');
  assert.ok(window.args.some(a => a.startsWith('--user-data-dir=') && a.includes(path.join('cache', 'remote-game-sites'))), 'MeguLit’s own profile, not the user’s browser');
  assert.deepEqual(window.navigated, ['https://2dfan.com/']);
  assert.deepEqual(window.titles, [JSON.stringify('2dfan.com · MeguLit')]);
  assert.equal(window.windowState, 'normal');
  assert.equal(window.downloads?.behavior, 'allowAndName', 'downloads in the window are MeguLit’s');
  assert.equal(path.basename(window.downloads.downloadPath), '.megulit-browser');
});

test('聚合搜索结果的「打开网页」也在同一个 MeguLit 窗口里打开；没同意第三方说明前什么都不开', async t => {
  const { games, edge, spawned } = service(t);
  await assert.rejects(games.handle({ operation:'site_page', url:'https://www.kungal.com/galgame/1' }), /HOSTED_CONSENT/);
  assert.equal(spawned.length, 0);
  await games.handle({ operation:'sites_consent', accepted:true });
  await assert.rejects(games.handle({ operation:'site_page', url:'file:///C:/Windows/win.ini' }), /HOSTED_ADDRESS/);
  await games.handle({ operation:'site_page', url:'https://www.ymgal.games/GA1' });
  assert.ok(spawned.every(p => p.binary === edge), 'only MeguLit’s window');
  assert.deepEqual(spawned.flatMap(p => p.navigated), ['https://www.ymgal.games/GA1']);
});

test('聚合搜索结果是能按规则读的站上的作品时，在游戏库里打开那部作品的目录，不开任何窗口', async t => {
  const { games, spawned } = service(t);
  await games.handle({ operation:'sites_consent', accepted:true });
  assert.deepEqual(await games.handle({ operation:'site_page', url:'https://www.kungal.com/galgame/2949' }),
    { route:{ address:'https://www.kungal.com/', name:'www.kungal.com', hosts:['www.kungal.com', 'kungal.com', 'www.kungal.org', 'kungal.org'], path:'/2949' } });
  assert.equal((await games.handle({ operation:'site_page', url:'https://touchgal.us/467c8d09' })).route.path, '/467c8d09');
  assert.equal(spawned.length, 0, 'no browser at all: the library reads the site in the background when it lists the folder');
});

test('能按规则读的站（touchgal、kungal、otoame）标成可连接，加成网站文件索引在游戏库里浏览，而不是打开网页', async t => {
  const { games } = service(t);
  const { sites } = await games.handle({ operation:'sites' });
  const connect = sites.filter(s => s.connect).map(s => s.id);
  for (const id of ['shinnku', 'touchgal', 'kungal', 'otoame']) assert.ok(connect.includes(id), id);
  assert.ok(!connect.includes('2dfan'), 'a site without rules stays a button that opens the MeguLit window');
});

/* ---- a kun-style site on this machine, read by real Edge ---- */
function kunSite(t) {
  const archive = zip({ 'Fixture/game.exe':Buffer.alloc(4096, 1), 'Fixture/data.xp3':'fixture' });
  const page = (title, body) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body>${body}</body>`;
  const works = [['0a1b2c3d', 'ペット探偵Y\u2019s'], ['1b2c3d4e', '海之声']];
  // like kungal, the site lists the most recently touched resource first: every visit shows them the other way round
  const cards = [
    `<div class="card"><div><span>PC游戏</span><span>生肉</span><span>日本語</span></div>
      <div><p>[PC-JP]ペット探偵Y's</p><div><span>发布者</span><div class="links" data-pan="/s/Kf3Share" data-code="abcd"></div><button aria-label="下载 Galgame 资源">↓</button></div></div></div>`,
    `<div class="card"><div><span>简体中文</span></div><div><h3>【汉化】宠物侦探</h3><div class="links" data-pan="s2" data-code="wxyz"></div><button aria-label="下载 Galgame 资源">↓</button></div></div>`];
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
    // a Cloudreve v3 share (TouchGal 资源盘 runs one): its files and their download links are a public API, behind the share's code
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

test('按规则读站：作品列表、资源条目（站点写的名字和生肉/汉化标签）、站内搜索；网盘文件原生列出、不开窗口直接下载，读不了的网盘才在窗口里下载，都由 MeguLit 接管并解压', { skip:!edgeBinary }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-browser-live-')), origin = await kunSite(t);
  const { SiteBrowser } = require('../services/remote-games/site-browser.cjs');
  const { startBrowser } = require('../services/browser/session.cjs');
  const rules = require('../services/remote-games/site-rules.cjs');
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
  const site = { id:'fixture', rules:'kun-next', archivePassword:'' };
  const source = rules.open({ site, root:origin, browser });
  const all = async iterable => { const out = []; for await (const row of iterable) out.push(row); return out; };

  assert.deepEqual((await all(source.list('/'))).map(r => [r.path, r.name, r.dir]), [['/0a1b2c3d', 'ペット探偵Y’s', true], ['/1b2c3d4e', '海之声', true]]);
  const resources = await all(source.list('/0a1b2c3d'));
  assert.deepEqual(resources.map(r => [r.name, r.tags, r.dir]),
    [["[PC-JP]ペット探偵Y's", [{ kind:'raw' }], true], ['【汉化】宠物侦探', [{ kind:'translated' }], true]], 'a resource is a folder: what its drive holds');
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

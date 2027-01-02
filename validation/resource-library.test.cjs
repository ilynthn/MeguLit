// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「添加资源」的服务端（services/resources/）：认地址、合成一份列表、去重、升级后的旧连接、导入导出、按名单搜索 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const connections = require('../services/remote-connections.cjs');
const notes = require('../services/resources/notes.cjs');
const address = require('../services/resources/address.cjs');
const { Resources } = require('../services/resources/index.cjs');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const websites = require('../services/novel/source/websites.cjs');

const crypt = (action, value) => action === 'seal' ? Buffer.from(value).toString('base64') : Buffer.from(value, 'base64').toString();
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-resources-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const opened = [], app = [], videos = [], owner = {};
  const games = new RemoteGames(root, { crypt, openSite: async url => { app.push(url); } });
  const make = () => new Resources(root, { crypt, games, novel: () => ({ runtime: owner }), openSystem: async url => { opened.push(url); },
    video: async request => { videos.push(request); return request.operation === 'connect' ? connections.save(root, { protocol: request.protocol, address: request.address, auth: 'key', secret: JSON.stringify({ token: 't', user: 'u', device: 'd' }), name: request.protocol }, crypt, request.replace) : { id: 'video-1', items: [] }; } });
  const ask = (operation, values) => make().handle({ operation, ...values });
  return { root, games, opened, app, videos, ask };
}
async function server(t, handler) {
  const one = http.createServer(handler);
  await new Promise(done => one.listen(0, '127.0.0.1', done));
  t.after(() => { one.closeAllConnections(); one.close(); });
  return `http://127.0.0.1:${one.address().port}`;
}
const rejects = (promise, code) => assert.rejects(promise, error => error.message === code);

test('地址：协议大小写、默认端口、结尾斜杠、www 算同一个；路径、查询、http 和 https、类型、账号不同算不同', () => {
  const key = (at, type = 'website') => address.keyOf('salt', type, address.typed(at));
  const base = key('https://example.com/books');
  for (const same of ['HTTPS://EXAMPLE.com/books', 'https://example.com:443/books/', 'https://www.example.com/books', 'example.com/books', 'https://example.com/books#top']) assert.equal(key(same), base, same);
  for (const other of ['https://example.com/Books', 'https://example.com/books?a=1', 'http://example.com/books', 'https://example.com:8443/books', 'https://books.example.com/books']) assert.notEqual(key(other), base, other);
  assert.notEqual(key('https://example.com/books', 'webdav'), base);
  assert.equal(key('https://example.com/a', 'video-dav'), key('https://example.com/a', 'webdav'));
  assert.equal(address.typed('192.168.1.5:5005/dav'), 'http://192.168.1.5:5005/dav', '家里的机器默认 http');
  for (const bad of ['', 'javascript:alert(1)', 'file:///C:/a', 'ftp://example.com/']) assert.throws(() => address.typed(bad), /RESOURCE_ADDRESS/, bad);
  assert.throws(() => address.typed('https://me:secret@example.com/'), /RESOURCE_ACCOUNT_IN_ADDRESS/);
});

test('识别：媒体服务器、书库、目录网页、普通网页、文件链接各认各的；匿名询问时不带账号', async t => {
  const { ask } = setup(t), sent = [];
  const site = (routes, fallback = [404, 'text/plain', '']) => server(t, (req, res) => {
    sent.push(req.headers.authorization || '');
    const [status, type, body, more] = routes[req.url.split('?')[0]] || fallback;
    res.writeHead(status, { 'content-type': type, ...more }); res.end(body);
  });
  const json = value => [200, 'application/json', JSON.stringify(value)];
  const listing = [200, 'text/html', '<html><head><title>Index of /</title></head><body><h1>Index of /</h1><pre><a href="../">../</a>\n<a href="game.zip">game.zip</a> 01-Jan-2026 10:00 1024\n</pre></body></html>'];
  const jellyfin = await site({ '/System/Info/Public': json({ Id: 'a', Version: '10.9', ProductName: 'Jellyfin Server' }) });
  const emby = await site({ '/emby/System/Info/Public': json({ Id: 'a', Version: '4.8' }) });
  const opds = await site({ '/opds': [200, 'application/atom+xml', '<feed xmlns="http://www.w3.org/2005/Atom"><title>x</title></feed>'] });
  const komga = await site({ '/api/v1/claim': json({ isClaimed: true }) });
  const files = await site({ '/': listing });
  const page = await site({ '/': [200, 'text/html', '<html><body><p>hello</p></body></html>'] });
  const closed = await site({}, [403, 'text/html', 'no']);
  const locked = await site({}, [401, 'text/plain', '', { 'www-authenticate': 'Basic' }]);
  const type = async (at, more) => { const found = await ask('detect', { address: at, username: 'me', secret: 'hidden', ...more }); return found.type; };
  assert.equal(await type(jellyfin), 'jellyfin');
  assert.equal(await type(emby), 'emby');
  assert.equal(await type(opds + '/opds'), 'opds');
  assert.equal(await type(komga), 'komga');
  assert.ok(sent.every(value => !value), '问是什么的时候没有带账号');
  const open = { username: '', secret: '' };
  assert.equal(await type(files, open), 'http-index');
  assert.equal(await type(page, open), 'website');
  assert.equal(await type(closed, open), 'website', '不让程序看的网页照样能加');
  assert.equal((await ask('detect', { address: locked })).login, true);
  assert.deepEqual(await ask('detect', { address: 'https://example.com/%E6%9C%AC.epub' }), { type: 'link', kinds: ['novel'], login: false, name: '本' });
  assert.equal(await type('https://example.com/list.m3u', open), 'video-list');
});

test('用户选的总是算数：网页不联网也能加，类型和内容都能改，改不成时原来那条不动', async t => {
  const { ask, root } = setup(t);
  await rejects(ask('save', { address: 'https://example.com/a', type: 'website' }), 'RESOURCE_KIND');
  const { item, id } = await ask('save', { address: 'https://example.com/a', type: 'website', kinds: ['audiobook', 'game'], name: '我的网页' });
  assert.deepEqual(item, { id, name: '我的网页', type: 'website', kinds: ['game', 'audiobook'], origin: 'manual', disabled: false, login: false, open: 'system', fixed: false, address: 'https://example.com/a' });
  const base = await server(t, (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>x</html>'); });
  await rejects(ask('save', { address: base, type: 'opds', kinds: ['novel'] }), 'RESOURCE_NOT_MATCHED');
  const added = await ask('save', { address: base, type: 'website', kinds: ['game'] });
  await rejects(ask('update', { id: added.id, type: 'opds' }), 'RESOURCE_NOT_MATCHED');
  const kept = (await ask('list')).items.find(one => one.id === added.id);
  assert.equal(kept.type, 'website');
  assert.equal(connections.load(root, added.id, crypt).address, base + '/');
  const changed = await ask('update', { id, name: '换个名字', kinds: ['video'], open: 'app' });
  assert.deepEqual([changed.item.name, changed.item.kinds, changed.item.open], ['换个名字', ['video'], 'app']);
});

test('重复的不再加，停用着的顺手打开；外部写进来的重了，留用户自己那条和它的名字、停用状态', async t => {
  const { ask, root } = setup(t);
  const first = await ask('save', { address: 'https://example.com/a', type: 'website', kinds: ['game'], name: '自己起的名字' });
  await ask('update', { id: first.id, disabled: true });
  const again = await ask('save', { address: 'https://www.example.com/a/', type: 'website', kinds: ['video'] });
  assert.deepEqual([again.already, again.id, again.item.name, again.item.disabled], [true, first.id, '自己起的名字', false]);
  await ask('update', { id: first.id, disabled: true });
  /* 别的程序直接写了现有的配置 */
  const file = path.join(root, 'data', 'config', 'novel-websites.json');
  fs.writeFileSync(file, JSON.stringify([{ id: '00000000000000aa', name: '脚本写的', url: 'https://example.com/a', mode: 'system' }, { id: '00000000000000bb', name: '另一条', url: 'https://example.com/b', mode: 'system' }]));
  const { items } = await ask('list');
  assert.deepEqual(items.map(one => [one.name, one.origin, one.disabled]).sort(), [['另一条', 'config', false], ['自己起的名字', 'manual', true]]);
  /* 用户那条删了，脚本写的才出来 */
  await ask('bulk', { ids: [first.id], does: 'remove' });
  assert.deepEqual((await ask('list')).items.map(one => one.name).sort(), ['另一条', '脚本写的']);
});

test('升级：以前的连接和网站都在，账号不丢，照旧在 MeguLit 里打开；新加的用系统浏览器', async t => {
  const { ask, root, opened, app } = setup(t);
  /* 1.4.49 写下的样子：没有 resources.json */
  const old = connections.save(root, { protocol: 'webdav', address: 'https://example.com/dav', auth: 'basic', username: 'me', secret: 'hidden', name: '家里的 NAS' }, crypt);
  const page = connections.save(root, { protocol: 'website', address: 'https://example.com/page', auth: 'none', name: '老网页' }, crypt);
  const site = websites.save(root, { url: 'https://example.com/novel', name: '小说网站' }).site;
  fs.rmSync(path.join(root, 'data', 'config', 'resources.json'));
  const before = fs.readFileSync(path.join(root, 'data', 'remote-connections', old.id, 'secrets.dpapi'));
  const { items } = await ask('list'), of = id => items.find(one => one.id === id);
  assert.deepEqual(items.map(one => one.origin), ['earlier', 'earlier', 'earlier']);
  assert.deepEqual([of(page.id).open, of(site.id).open, of(old.id).name], ['app', 'app', '家里的 NAS']);
  assert.deepEqual(fs.readFileSync(path.join(root, 'data', 'remote-connections', old.id, 'secrets.dpapi')), before, '原来的加密文件一个字节没动');
  assert.equal(connections.load(root, old.id, crypt).secret, 'hidden');
  assert.ok(websites.resume(root, null).some(one => one.id === site.id), '小说页照旧列着');
  await ask('open', { id: page.id });
  assert.deepEqual([app, opened], [['https://example.com/page'], []]);
  const fresh = await ask('save', { address: 'https://example.com/new', type: 'website', kinds: ['game'] });
  assert.deepEqual(await ask('open', { id: fresh.id }), { opened: 'system' });
  assert.deepEqual(opened, ['https://example.com/new']);
  await ask('update', { id: fresh.id, disabled: true });
  await rejects(ask('open', { id: fresh.id }), 'RESOURCE_OFF');
});

test('记录文件写坏了：旧的留一份，连接照样在', async t => {
  const { ask, root } = setup(t), file = path.join(root, 'data', 'config', 'resources.json');
  await ask('save', { address: 'https://example.com/a', type: 'website', kinds: ['game'], name: '还在' });
  fs.writeFileSync(file, '{"version":1,"items":');
  assert.deepEqual((await ask('list')).items.map(one => one.name), ['还在']);
  const left = fs.readdirSync(path.dirname(file)).filter(name => name.startsWith('resources.json.unread-'));
  assert.equal(left.length, 1);
  assert.equal(fs.readFileSync(path.join(path.dirname(file), left[0]), 'utf8'), '{"version":1,"items":');
});

test('选了哪几类就在哪几边出现；停用以后哪边都没有', async t => {
  const { ask, root, games } = setup(t);
  const dav = connections.save(root, { protocol: 'webdav', address: 'https://example.com/dav', auth: 'none', name: 'NAS' }, crypt);
  const sides = () => [connections.list(root, connections.games), connections.list(root, connections.books), connections.list(root, connections.videos)].map(list => list.map(one => one.protocol).join());
  assert.deepEqual(sides(), ['webdav', '', ''], '没选过时和以前一样');
  await ask('update', { id: dav.id, kinds: ['novel', 'video'] });
  assert.deepEqual(sides(), ['', 'webdav', 'video-dav']);
  await ask('update', { id: dav.id, kinds: ['game', 'comic'] });
  assert.deepEqual(sides(), ['webdav', 'webdav', '']);
  await ask('update', { id: dav.id, disabled: true });
  assert.deepEqual(sides(), ['', '', '']);
  await assert.rejects(games.handle({ operation: 'browse', libraryId: dav.id }), /HOSTED_LIBRARY/);
});

test('导出没有账号密码，也说清哪些没导出；导入先预览，坏的、重复的都不写', async t => {
  const one = setup(t), two = setup(t);
  connections.save(one.root, { protocol: 'webdav', address: 'https://example.com/dav', auth: 'basic', username: 'somebody', secret: 'hidden-word', name: 'NAS' }, crypt);
  connections.save(one.root, { protocol: 'smb', address: '\\\\nas\\games', auth: 'none', name: '共享' }, crypt);
  connections.save(one.root, { protocol: 'opds', address: 'https://example.com/opds?apikey=hidden-key', auth: 'none', name: '带密钥' }, crypt);
  await one.ask('save', { address: 'https://example.com/read', type: 'website', kinds: ['novel'], name: '网页' });
  const { text, count, left } = await one.ask('export');
  assert.deepEqual([count, left], [2, { local: 1, secret: 1, unread: 0 }]);
  assert.doesNotMatch(text, /somebody|hidden/);
  const rows = JSON.parse(text).items;
  rows.push({ name: '地址里有密码', address: 'https://a:b@example.com/' }, { address: 'javascript:alert(1)' }, { address: 'file:///C:/Windows/' }, { address: '\\\\nas\\x' }, { address: 'https://example.com/x', type: 'run-this' }, null,
    { address: 'https://www.example.com/read/' }, { name: '书', address: 'https://example.com/book.epub', command: 'ignored' });
  const file = JSON.stringify({ megulitResources: 1, items: rows });
  const { items } = await two.ask('preview', { text: file });
  assert.deepEqual(items.slice(2, 5).map(row => row.address), ['https://…@example.com/', 'javascript:alert(1)', 'file:///C:/Windows/'], '用不了的写出文件里的原地址，账号遮掉');
  assert.ok(address.parse(JSON.stringify([{ address: 'x'.repeat(5000) + '\u202e' }]))[0].address.length < 130);
  assert.deepEqual(items.map(row => row.does), ['add', 'add', 'bad', 'bad', 'bad', 'bad', 'bad', 'bad', 'have', 'add']);
  assert.deepEqual((await two.ask('list')).items, [], '看预览时什么都没写');
  const done = await two.ask('import', { text: file });
  assert.deepEqual([done.added, done.failed], [3, 0]);
  const nas = done.items.find(row => row.name === 'NAS');
  assert.deepEqual([nas.origin, nas.login, nas.type], ['import', true, 'webdav']);
  assert.deepEqual(connections.list(two.root, connections.games).map(row => row.name), [], '没登录的先不用');
  assert.equal((await two.ask('import', { text: file })).added, 0, '再导一次不会多出来');
  for (const bad of ['', 'nope', '{}', '{"items":[]}', '[1']) await rejects(two.ask('preview', { text: bad }), 'RESOURCE_FILE');
  await rejects(two.ask('preview', { text: JSON.stringify(Array(1001).fill({})) }), 'RESOURCE_FILE_SIZE');
});

test('改地址：按新的连上才换，和别的重了不换，换了服务器不把旧密码发过去；名字、停用状态都留着', async t => {
  const { ask, root } = setup(t), sent = [];
  const dav = () => server(t, (req, res) => {
    sent.push(req.headers.authorization || ''); if (req.url.startsWith('/gone')) { res.writeHead(404); return res.end(); }
    res.writeHead(207, { 'content-type': 'application/xml' }); res.end('<D:multistatus xmlns:D="DAV:"><D:response><D:href>' + req.url + '</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response></D:multistatus>');
  });
  const one = await dav(), two = await dav();
  const { id } = await ask('save', { address: one + '/a', type: 'webdav', kinds: ['game'], name: '我的', username: 'me', secret: 'hidden' });
  const other = await ask('save', { address: 'https://example.com/b', type: 'website', kinds: ['game'] });
  const item = async which => (await ask('list')).items.find(row => row.id === which);
  assert.equal((await item(id)).address, one + '/a');
  assert.equal((await ask('address', { id })).address, one + '/a');
  await assert.rejects(ask('update', { id, address: one + '/gone', name: '不该改' }));
  assert.deepEqual([(await item(id)).address, (await item(id)).name], [one + '/a', '我的'], '连不上就什么都没改');
  await ask('update', { id, address: one + '/c' });
  assert.equal((await item(id)).address, one + '/c');
  assert.equal(connections.load(root, id, crypt).secret, 'hidden', '同一台服务器，不用再登录');
  sent.length = 0;
  await ask('update', { id, address: two + '/c' });
  assert.deepEqual(sent, [], '换了服务器，没有带着旧账号去连');
  assert.deepEqual([(await item(id)).login, (await item(id)).name, connections.load(root, id, crypt).secret || ''], [true, '我的', '']);
  /* 网页：在哪一处存着都能改 */
  await ask('update', { id: other.id, disabled: true, name: '页面' });
  await rejects(ask('update', { id: other.id, address: 'javascript:alert(1)' }), 'RESOURCE_ADDRESS');
  const novel = await ask('save', { address: 'https://example.com/n', type: 'website', kinds: ['novel'], name: '小说' });
  await rejects(ask('update', { id: novel.id, address: 'https://www.example.com/b/' }), 'RESOURCE_HAVE');
  const moved = await ask('update', { id: novel.id, address: 'https://books.example.com/n' });
  assert.deepEqual([moved.item.address, moved.item.name, moved.item.origin], ['https://books.example.com/n', '小说', 'manual']);
  const page = await ask('update', { id: other.id, address: 'https://example.com/b2' });
  assert.deepEqual([page.item.address, page.item.disabled, page.item.name], ['https://example.com/b2', true, '页面']);
  assert.equal((await ask('list')).items.length, 3);
});

test('列表上写着地址，带口令的那一截不露；明文配置里没有地址', async t => {
  const { ask, root } = setup(t);
  connections.save(root, { protocol: 'opds', address: 'https://example.com/opds?apikey=hidden-key', auth: 'none', name: 'a' }, crypt);
  connections.save(root, { protocol: 'webdav', address: 'https://private.example.com/dav/', auth: 'none', name: 'b' }, crypt);
  const places = (await ask('list')).items.map(one => one.address).sort();
  assert.deepEqual(places, ['https://example.com/…', 'https://private.example.com/dav/']);
  assert.deepEqual((await ask('list')).items.map(one => one.address).sort(), places, '重开以后也一样');
  const config = path.join(root, 'data', 'config');
  for (const file of fs.readdirSync(config, { recursive: true }).map(name => path.join(config, name)).filter(file => fs.statSync(file).isFile())) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /private\.example|hidden-key/, file);
});

test('设成默认浏览器打开的网页，小说搜索不去搜它，也不提示在 MeguLit 里登录', async t => {
  const { ask, root } = setup(t);
  const { id } = await ask('save', { address: 'https://example.com/n', type: 'website', kinds: ['novel'] });
  const listed = () => websites.resume(root, null).some(one => one.id === id);
  assert.equal(listed(), false);
  await ask('update', { id, open: 'app' });
  assert.equal(listed(), true);
});

test('导入的要登录：填了账号才连，连不上还是原来那条', async t => {
  const { ask, root } = setup(t);
  const base = await server(t, (req, res) => {
    if (req.headers.authorization !== 'Basic ' + Buffer.from('me:right').toString('base64')) { res.writeHead(401, { 'www-authenticate': 'Basic' }); return res.end(); }
    res.writeHead(207, { 'content-type': 'application/xml' }); res.end('<D:multistatus xmlns:D="DAV:"><D:response><D:href>/</D:href><D:propstat><D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop></D:propstat></D:response></D:multistatus>');
  });
  const { items: [item] } = await ask('import', { text: JSON.stringify([{ name: 'NAS', address: base, type: 'webdav', kinds: ['game'], account: true }]) });
  await rejects(ask('login', { id: item.id, username: 'me', secret: 'wrong' }), 'HOSTED_AUTH');
  assert.equal((await ask('list')).items[0].login, true);
  const done = await ask('login', { id: item.id, username: 'me', secret: 'right' });
  assert.deepEqual([done.item.id, done.item.name, done.item.login, done.item.origin], [item.id, 'NAS', false, 'import']);
  assert.equal(connections.load(root, item.id, crypt).username, 'me');
  assert.equal(connections.list(root, connections.games).length, 1);
});

test('没有搜索接口的文件服务器：列一遍存成名单再搜，第二次不再问服务器；慢的不拖住别的', async t => {
  const { ask, root } = setup(t);
  let asked = 0;
  const tree = { '/': ['games/', 'video/'], '/games/': ['星の物語.zip', 'other.zip', 'readme.txt'], '/video/': ['星の物語/'], '/video/%E6%98%9F%E3%81%AE%E7%89%A9%E8%AA%9E/': ['01.mkv'] };
  const base = await server(t, (req, res) => {
    asked++; const rows = tree[req.url];
    res.writeHead(rows ? 200 : 404, { 'content-type': 'text/html' });
    res.end(rows ? `<html><head><title>Index of ${req.url}</title></head><body><h1>Index of ${req.url}</h1><pre>${rows.map(name => `<a href="${encodeURI(name)}">${name}</a>`).join('\n')}</pre></body></html>` : '');
  });
  const { id } = await ask('save', { address: base, type: 'http-index', kinds: ['game', 'video'], name: '目录' });
  const all = async query => { const out = []; for (let cursor = 0; cursor !== null;) { const page = await ask('search', { id, query, cursor }); out.push(...page.items); cursor = page.next; } return out; };
  const found = await all('星の物語');
  assert.deepEqual(found.map(one => [one.kind, one.path]), [['game', '/games/星の物語.zip'], ['video', '/video/星の物語/01.mkv']]);
  const before = asked;
  assert.equal((await all('other')).length, 1);
  assert.equal(asked, before, '名单在本机');
  assert.deepEqual((await ask('sources')).sources.map(one => one.name), ['目录']);
  await ask('bulk', { ids: [id], does: 'remove' });
  assert.equal(fs.existsSync(path.join(root, 'cache', 'resources', id + '.json')), false, '删了资源，名单也删');
});

test('一个文件链接按名字搜得到；有声书交给系统，打开前地址再核对一次', async t => {
  const { ask, root, opened } = setup(t);
  const { id } = await ask('save', { address: 'https://example.com/a/book.m4b', name: '雪国' });
  assert.deepEqual((await ask('search', { id, query: '雪国' })).items, [{ kind: 'audiobook', name: '雪国', path: '/book.m4b', dir: false }]);
  assert.deepEqual((await ask('search', { id, query: '别的' })).items, []);
  await ask('open', { id, path: '/book.m4b' });
  assert.deepEqual(opened, ['https://example.com/a/book.m4b']);
  const site = websites.save(root, { url: 'https://example.com/n', name: 'n', open: 'system' }).site, file = path.join(root, 'data', 'config', 'novel-websites.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('https://example.com/n', 'file:///C:/Windows/notepad.exe'));
  await rejects(ask('open', { id: site.id }), 'RESOURCE_ADDRESS');
  assert.equal(opened.length, 1);
  assert.equal(notes.view(root).of(site.id).open, 'system');
});

test('放小说漫画的文件服务器在小说那边能翻、能搜、能取', async t => {
  const { root, ask } = setup(t), hosted = require('../services/novel/hosted/index.cjs'), book = Buffer.from('むかしむかし');
  const base = await server(t, (req, res) => {
    const at = decodeURIComponent(req.url);
    if (at === '/a.txt') { res.writeHead(200, { 'content-type': 'text/plain', 'content-length': book.length }); return res.end(req.method === 'HEAD' ? '' : book); }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><head><title>Index of /</title></head><body><h1>Index of /</h1><pre><a href="a.txt">a.txt</a>\n<a href="b.zip">b.zip</a></pre></body></html>');
  });
  const { id } = await ask('save', { address: base, type: 'http-index', kinds: ['novel'], name: '书' });
  const ctx = { root, crypt, runtime: {}, db: null };
  const page = await hosted.dispatch({ operation: 'browse', libraryId: id }, ctx);
  assert.deepEqual(page.items.map(one => one.title), ['a', 'b']);
  assert.deepEqual((await hosted.dispatch({ operation: 'browse', libraryId: id, query: 'A' }, ctx)).items.map(one => one.title), ['a']);
  const files = require('../services/novel/hosted/files.cjs'), net = files.open(root, id, connections.load(root, id, crypt), () => {});
  assert.deepEqual(await files.download(net, { file: { path: '/a.txt' } }, 1000), book);
});

test('连不连得上：开着的没事，关了的、不给看的说得出原因；网页不去碰，停用的不问', async t => {
  const { ask } = setup(t); let hits = 0, status = 200;
  const at = await server(t, (req, res) => { hits++; res.writeHead(status, { 'content-type': 'text/html' }); res.end(`<html><head><title>Index of ${req.url}</title></head><body><h1>Index of ${req.url}</h1><pre><a href="../">../</a>\n<a href="a.zip">a.zip</a></pre></body></html>`); });
  const items = [{ name: '目录', address: at + '/files/', type: 'http-index', kinds: ['game'] }, { name: '网页', address: at + '/page', type: 'website', kinds: ['game'] }, { name: '关了的', address: 'http://127.0.0.1:1/files/', type: 'http-index', kinds: ['game'] }];
  const list = (await ask('import', { text: JSON.stringify({ megulitResources: 1, items }) })).items, id = name => list.find(one => one.name === name).id;
  assert.deepEqual(await ask('check', { id: id('目录') }), { ok: true }); assert.ok(hits > 0);
  hits = 0; assert.deepEqual(await ask('check', { id: id('网页') }), { ok: true }); assert.equal(hits, 0);
  await rejects(ask('check', { id: id('关了的') }), 'HOSTED_NETWORK');
  status = 401; await rejects(ask('check', { id: id('目录') }), 'HOSTED_AUTH');
  await ask('update', { id: id('目录'), disabled: true }); await rejects(ask('check', { id: id('目录') }), 'RESOURCE_OFF');
});

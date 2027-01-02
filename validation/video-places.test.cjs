// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 用户自己加的来源：WebDAV、M3U 列表、视频服务。服务器都是当场起的，只连本机。 */
const { test, after } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { openStore } = require('../services/store.cjs'), core = require('../services/video/core.cjs'), names = require('../services/video/names.cjs'), link = require('../services/video/link.cjs'), m3u = require('../services/video/list.cjs');
const { sample, srt } = require('../tools/video-sample.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-places-')), db = openStore(root), servers = [];
const crypt = (action, text) => action === 'seal' ? 'locked:' + Buffer.from(text).toString('hex') : Buffer.from(text.slice(7), 'hex').toString();
const ask = (action, params = {}) => core.dispatch({ action, ...params }, { db, root, crypt, fetcher: async () => { throw Error('offline'); } });
async function serve(answer) { const server = http.createServer(answer); servers.push(server); await new Promise(done => server.listen(0, '127.0.0.1', done)); return `http://127.0.0.1:${server.address().port}`; }
after(() => { core.stop(root); for (const server of servers) { server.closeAllConnections(); server.close(); } db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });

const LINES = [{ start: 1, end: 3, text: 'おはよう' }, { start: 5, end: 7, text: 'いい天気ですね' }];
const MP4 = sample({ seconds: 12, tracks: [{ language: 'ja', name: '日本語', pitch: 600 }] }).mp4();
function film(req, res, data = MP4) {
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = range ? Number(range[1]) : 0, end = Math.min(data.length - 1, range?.[2] ? Number(range[2]) : Infinity);
  res.writeHead(range ? 206 : 200, { 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}) }); res.end(data.subarray(start, end + 1));
}
const every = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(one => one.isFile()).map(one => fs.readFileSync(path.join(one.parentPath, one.name), 'latin1')).join('\n');

/* 显示出来的某种语言的那条轨 */
const track = (data, tag) => data.lines?.find(one => !one.auto && !one.hidden && one.language.split('-')[0] === tag) || null;

test('一堆文件按片名和季归成几部，各集按集数排', () => {
  const made = names.together(['Show S01E02.mkv', 'Show S01E10.mkv', 'Show S01E01.mkv', 'Show S02E01.mkv', '別の映画 1080p.mkv'].map(name => ({ id: name, name })), 'Anime');
  assert.deepEqual(made.map(one => [names.titled(one, 'zh'), one.files.map(file => file.number)]), [['Show', [1, 2, 10]], ['Show 第 2 季', [1]], ['別の映画', [null]]]);
  assert.deepEqual(names.together([{ id: 'a', name: '02.mkv' }, { id: 'b', name: '01.mkv' }], '長い話 第2期').map(one => [one.title, one.season, one.files.map(file => file.id)]), [['長い話', 2, ['b', 'a']]], '文件只写数字时用文件夹的名字');
});

test('WebDAV：翻文件夹、一季归成一部、同名字幕；转去别的主机不带密码；账号和地址只在加密存储里', async () => {
  const elsewhere = []; const cdn = await serve((req, res) => { elsewhere.push(req.headers.authorization || ''); film(req, res); });
  const TREE = { '/dav/': [['Anime%20A/', 1], ['Re:Zero/', 1], ['.hidden/', 1], ['notes.txt', 0]], '/dav/Anime%20A/': [['Show%20-%2002.mp4', 0], ['Show%20-%2001.mp4', 0], ['Show%20-%2001.ja.srt', 0], ['Movie%202020.mp4', 0], ['subs/', 1]], '/dav/Anime%20A/subs/': [['Show%20-%2001.zh.srt', 0]], '/dav/Re:Zero/': Array.from({ length: 130 }, (_, at) => [`Film ${String.fromCharCode(65 + at % 26)}x${at}y.mp4`.replaceAll(' ', '%20'), 0]) };
  const SECRET = 'p%41:ss/字', good = 'Basic ' + Buffer.from('hanako:' + SECRET).toString('base64'); let propfinds = 0;
  const home = await serve((req, res) => {
    if (req.headers.authorization !== good) { res.writeHead(401); res.end(); return; }
    if (req.method === 'PROPFIND') {
      propfinds++; const list = TREE[req.url]; if (!list) { res.writeHead(404); res.end(); return; }
      const one = (href, dir) => `<D:response><D:href>http://wrong-name${href}</D:href><D:propstat><D:prop><D:resourcetype>${dir ? '<D:collection/>' : ''}</D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
      res.writeHead(207); res.end(`<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${one(req.url, 1)}${list.map(([name, dir]) => one(req.url + name, dir)).join('')}${one('/etc/passwd.mp4', 0)}</D:multistatus>`); return;
    }
    if (/\.srt$/.test(req.url)) { res.writeHead(200); res.end(srt(LINES.map(one => /zh/.test(req.url) ? { ...one, text: '天气真好的一天' } : one))); return; }
    if (/01\.mp4$/.test(req.url)) { res.writeHead(302, { Location: cdn + '/signed?x=1' }); res.end(); return; }
    /* 写全了地址、转回自己：还是同一台，账号照带 */
    if (/02\.mp4$/.test(req.url)) { res.writeHead(302, { Location: `http://${req.headers.host}/dav/real` }); res.end(); return; }
    film(req, res);
  });
  const connect = more => ask('video_servers', { operation: 'connect', protocol: 'video-dav', address: home + '/dav', username: 'hanako', password: SECRET, allowHttp: true, ...more });
  await assert.rejects(connect({ password: 'x' }), /VIDEO_SERVER_AUTH/); await assert.rejects(connect({ address: home + '/none' }), /VIDEO_SERVER_GONE/);
  const { id: connection, name } = await connect(); assert.equal(name, 'WebDAV'); assert.equal((await connect()).id, connection, '再加一次还是那一条');
  const top = await ask('video_browse', { connection }); assert.deepEqual(top.items.map(one => [one.kind, one.title]), [['folder', 'Anime A'], ['folder', 'Re:Zero']]);
  const inside = (await ask('video_browse', { connection, parent: top.items[0].id })).items; assert.deepEqual(inside.map(one => [one.kind, one.title, one.count]), [['folder', 'subs', undefined], ['work', 'Movie 2020', 1], ['work', 'Show', 2]]);
  let page = await ask('video_browse', { connection, parent: top.items[1].id }), count = page.items.length; assert.equal(count, 60); const asked = propfinds;
  while (page.next) { page = await ask('video_browse', { connection, parent: top.items[1].id, cursor: page.next }); count += page.items.length; }
  assert.equal(count, 130); assert.equal(propfinds, asked, '翻下一页不重新列目录');
  assert.equal((await ask('video_browse', { connection, parent: top.items[1].id, query: 'x77y' })).items.length, 1);
  await assert.rejects(ask('video_browse', { connection, parent: '../' }), /VIDEO_SERVER_GONE/); await assert.rejects(ask('video_browse', { connection, parent: '/etc/' }), /VIDEO_(SERVER_GONE|DAV_RESPONSE)/);
  const { id } = await ask('video_add', { connection, id: inside[2].id }), { episodes, work } = await ask('video_detail', { id });
  assert.deepEqual([work.title, episodes.map(one => one.number)], ['Show', [1, 2]]);
  const play = await ask('video_play', { id, episode: episodes[0].id });
  assert.deepEqual([track(play, 'ja').cues.map(one => one.text), track(play, 'zh').cues.length], [LINES.map(one => one.text), 2]);
  assert.equal((await (await fetch(play.source.url)).arrayBuffer()).byteLength, MP4.length); assert.ok(elsewhere.length && elsewhere.every(one => !one), '别的主机拿不到密码');
  const second = await ask('video_play', { id, episode: episodes[1].id }); assert.equal((await (await fetch(second.source.url)).arrayBuffer()).byteLength, MP4.length);
  assert.equal(/hanako|p%41|127\.0\.0\.1/.test(JSON.stringify([play, second, inside, top, work, episodes].map(one => ({ ...one, source: 0 })))), false);
  assert.equal(new RegExp(['hanako', 'p%41', new URL(home).host].join('|')).test(every(root)), false);
  core.stop(root);
});

test('M3U：分组、一页 60 个、归成一部、播放；换了口令还接得上；地址不落明文', async () => {
  let token = 'T1'; const more = Array.from({ length: 100 }, (_, at) => `#EXTINF:-1 group-title="電影",作品${String.fromCharCode(97 + at % 26)}${at}x\nf/${at}.mp4`).join('\n');
  const home = await serve((req, res) => {
    if (req.url === '/list') { res.end(`#EXTM3U\n#EXTINF:-1 tvg-logo="http://logo.invalid/a.png" group-title="ドラマ, その他",Drama S01E02\n/v?token=${token}\n#EXTINF:-1 group-title="ドラマ, その他",Drama S01E01\n/v?token=${token}\n${more}\n#EXTINF:-1,rtmp\nrtmp://x.invalid/a\n`); return; }
    if (req.url === '/stream') { res.end('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\n0.ts\n'); return; }
    if (req.url === '/film') { film(req, res); return; } if (req.url === '/words') { res.end('ただの文章\nもう一行\n'); return; }
    if (req.url === '/page') { res.end('<!doctype html><p>x'); return; }
    if (req.url.startsWith('/v') && req.url !== '/v?token=' + token) { res.writeHead(403); res.end(); return; } film(req, res);
  });
  const connect = address => ask('video_servers', { operation: 'connect', protocol: 'video-list', address });
  await assert.rejects(connect(home + '/stream'), /VIDEO_LIST_STREAM/); for (const other of ['/page', '/film', '/words']) await assert.rejects(connect(home + other), /VIDEO_LIST_FORMAT/, other); await assert.rejects(connect('ftp://x/y'), /VIDEO_LIST_ADDRESS/); await assert.rejects(connect('\\\\nas\\share\\a.m3u'), /VIDEO_LIST_ADDRESS/);
  await assert.rejects(ask('video_open_link', { url: home + '/list' }), /VIDEO_LINK_M3U/, '贴到播放框里的列表认得出来');
  const { id: connection } = await connect(home + '/list'), groups = (await ask('video_browse', { connection })).items;
  assert.deepEqual(groups.map(one => [one.kind, one.title]), [['folder', 'ドラマ, その他'], ['folder', '電影']]);
  const films = await ask('video_browse', { connection, parent: groups[1].id }); assert.deepEqual([films.items.length, films.next], [60, '60']);
  assert.equal((await ask('video_browse', { connection, query: 'drama' })).items[0].count, 2);
  const [drama] = (await ask('video_browse', { connection, parent: groups[0].id })).items, { id } = await ask('video_add', { connection, id: drama.id }), { episodes, work } = await ask('video_detail', { id });
  assert.deepEqual([work.title, episodes.map(one => one.number)], ['Drama', [1, 2]]);
  assert.equal(JSON.stringify([groups, films, drama, episodes]).includes('token'), false);
  const watch = async () => { const play = await ask('video_play', { id, episode: episodes[0].id }); assert.equal(play.source.duration, 12); };
  await watch(); token = 'T2'; await assert.rejects(watch(), /VIDEO_LINK_EXPIRED/); await ask('video_browse', { connection, retry: true }); await watch(); core.stop(root);
  assert.equal(/token=T|\/list/.test(every(root).replace(/locked:[0-9a-f]+/g, '')), false);
});

test('M3U 文件：旁边的视频能播，指到网络共享的不去碰；坏列表几百毫秒内读完', async () => {
  const folder = path.join(root, 'mine'); fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, 'a.mp4'), MP4); fs.writeFileSync(path.join(folder, 'l.m3u'), '#EXTM3U\n#EXTINF:12,私の動画\na.mp4\n#EXTINF:1,外\n\\\\evil\\share\\b.mp4\n#EXTINF:1,字\n../x.exe\n');
  const { id: connection } = await ask('video_servers', { operation: 'connect', protocol: 'video-list', address: path.join(folder, 'l.m3u') }), { items } = await ask('video_browse', { connection });
  const open = async one => { const { id } = await ask('video_add', { connection, id: one.id }); return ask('video_play', { id, episode: (await ask('video_detail', { id })).episodes[0].id }); };
  assert.equal((await open(items[0])).source.duration, 12);
  for (const one of items.slice(1)) await assert.rejects(open(one), /VIDEO_PATH_INVALID/);
  core.stop(root);
  for (const text of ['#EXTINF:-1 ' + 'a'.repeat(8e6), '#EXTINF:-1 group-title="'.repeat(4e5), '\n'.repeat(8e6), '#EXTINF:1,x\nhttp://[\n'.repeat(3e5), '#EXTINF:1,x\n%\n'.repeat(3e5)]) {
    const from = performance.now(); try { m3u.parse(Buffer.from(text)); } catch (error) { assert.match(error.message, /^VIDEO_LIST_/); } assert.ok(performance.now() - from < 4000, text.slice(0, 30));
  }
});

test('外网的列表和 https 服务都不能把请求引进局域网；外网的 http 服务不连', async () => {
  const dns = require('node:dns/promises'), real = dns.lookup;
  try {
    /* 名单在外网，里面写着局域网的地址 */
    dns.lookup = async host => [{ address: host === 'inside.invalid' ? '192.168.7.7' : '203.0.113.5', family: 4 }];
    for (const href of ['http://127.0.0.1:1/x', 'http://192.168.7.7/x', 'http://inside.invalid/x']) await assert.rejects(link.client(href, { base: 'https://outside.invalid/list' }).stream(href), /VIDEO_LINK_REFUSED/);
    await assert.rejects(ask('video_servers', { operation: 'connect', protocol: 'video-service', address: 'http://outside.invalid/' }), /VIDEO_SERVICE_PRIVATE/);
  } finally { dns.lookup = real; }
  /* https 会真的去连（这里没有那台机器），不会因为在外网就拒绝 */
  await assert.rejects(ask('video_servers', { operation: 'connect', protocol: 'video-service', address: 'https://127.0.0.1:1/' }), /VIDEO_SERVICE_OFFLINE/);
});

test('诊断包里没有这些来源的地址、账号和口令', async () => {
  const files = await require('../services/diagnostics.cjs').collectAll(root, db, { version: '0' });
  const text = JSON.stringify(files, (_, value) => value?.type === 'Buffer' ? Buffer.from(value.data).toString('latin1') : value);
  for (const secret of ['hanako', 'token=T', '/dav', 'remote-connections', '127.0.0.1:']) assert.equal(text.includes(secret), false, secret);
});

test('WebDAV 的回答是乱的或故意做得很难读：一两秒内就停，不占住线程', () => {
  const { webdav } = require('../services/remote-games/catalogs.cjs'), N = 8 * 2 ** 20, head = '<D:multistatus xmlns:D="DAV:">';
  const bad = { zeros: '\0'.repeat(N), json: '{"a":1}'.repeat(N / 7), deep: head + '<D:a>'.repeat(N / 5), entities: head + '&amp;'.repeat(N / 5), amps: head + '&'.repeat(N), attributes: head + '<D:a ' + 'b="1" '.repeat(N / 6),
    unique: head + '<D:a' + Array.from({ length: 4e5 }, (_, at) => ` n${at}="u"`).join('') + '>', attribute: head + '<D:a b="' + 'x'.repeat(N), open: head + '<'.repeat(N), cdata: head + '<![CDATA[' + ']'.repeat(N), comment: head + '<!--' + '-'.repeat(N) };
  for (const [name, text] of Object.entries(bad)) { const from = performance.now(); assert.throws(() => webdav(Buffer.from(text), new URL('http://x.invalid/'), '/'), /HOSTED_FORMAT/, name); const took = performance.now() - from; assert.ok(took < 4000, `${name} ${Math.round(took)} 毫秒`); }
});

test('旁边的字幕慢：先开播，到了自己补上；用户这时去选也不重下一遍；取坏了的不反复取', async t => {
  const { pace } = require('../services/video/guard.cjs'); pace.scale = 0.05; t.after(() => { pace.scale = 1; core.stop(root); });
  let wanted = 0, broken = 0;
  const home = await serve((req, res) => {
    if (req.method === 'PROPFIND') { const one = (name, dir) => `<response><href>/${name}</href><propstat><prop><resourcetype>${dir ? '<collection/>' : ''}</resourcetype></prop><status>HTTP/1.1 200 OK</status></propstat></response>`; res.writeHead(207); res.end(`<multistatus xmlns="DAV:">${one('', 1)}${['a.mp4', 'a.ja.srt', 'b.mp4', 'b.ja.srt'].map(name => one(name)).join('')}</multistatus>`); return; }
    if (req.url === '/a.ja.srt') { wanted++; setTimeout(() => res.end(srt(LINES)), 900); return; }
    if (req.url === '/b.ja.srt') { broken++; res.writeHead(500); res.end(); return; }
    film(req, res);
  });
  const { id: connection } = await ask('video_servers', { operation: 'connect', protocol: 'video-dav', address: home });
  const watch = async name => { const { id } = await ask('video_add', { connection, id: name }); return ask('video_play', { id, episode: (await ask('video_detail', { id })).episodes[0].id }); };
  const from = Date.now(), play = await watch('a.mp4'); assert.ok(Date.now() - from < 850, `开播等了 ${Date.now() - from} 毫秒`); assert.equal(track(play, 'ja')?.cues?.length || 0, 0);
  let later; for (let at = 0; at < 40 && !(later && track(later, 'ja')?.cues.length); at++) { await new Promise(done => setTimeout(done, 50)); later = await ask('video_cues', { session: play.session, version: play.version }); }
  assert.deepEqual(track(later, 'ja').cues.map(one => one.text), LINES.map(one => one.text));
  await ask('video_lines', { session: play.session, lines: [{ key: 'x0' }] }); assert.equal(wanted, 1);
  const bad = await watch('b.mp4'); assert.equal(broken, 1); await assert.rejects(ask('video_lines', { session: bad.session, lines: [{ key: 'x0' }] }), /VIDEO_/); assert.equal(broken, 2, '手动选时再试一次');
});

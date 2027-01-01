// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 看视频：网页视频组件、坏来源的上限、片名和资料、归到一起、换地址。服务器和 yt-dlp 都是假的，只连本机。 */
const { test, after } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), zlib = require('node:zlib');
const { openStore } = require('../services/store.cjs');
const { sample, srt } = require('../tools/video-sample.cjs');
const core = require('../services/video/core.cjs'), host = require('../services/video/index.cjs'), component = require('../services/video/component.cjs'), page = require('../services/video/page.cjs');
const { Guard, LANE, signal } = require('../services/video/guard.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-sources-')), db = openStore(root);
const crypt = (action, text) => action === 'seal' ? 'locked:' + Buffer.from(text).toString('hex') : Buffer.from(text.slice(7), 'hex').toString();
let bangumi = async () => { throw Error('offline'); };
const ask = async (action, params = {}) => action === 'video_shelf' ? host.shelf(db, root) : core.dispatch({ action, ...params }, { db, root, crypt, fetcher: (...args) => bangumi(...args) });
const servers = [];
async function serve(answer) { const server = http.createServer(answer); servers.push(server); await new Promise(done => server.listen(0, '127.0.0.1', done)); return `http://127.0.0.1:${server.address().port}`; }
after(async () => { core.stop(root); await host.stop(root); for (const server of servers) { server.closeAllConnections(); server.close(); } db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
const read = async url => Buffer.from(await (await fetch(url)).arrayBuffer());
const pause = ms => new Promise(done => setTimeout(done, ms));

const made = sample({ seconds: 12, tracks: [{ language: 'ja', name: '日本語', pitch: 600 }] }), MP4 = made.mp4();
const LINES = [{ start: 1, end: 3, text: 'おはよう' }, { start: 5, end: 7, text: 'いい天気ですね' }];
const vtt = lines => 'WEBVTT\n\n' + srt(lines).replace(/(\d\d),(\d{3})/g, '$1.$2');
const ROLL = 'WEBVTT\n\n00:01.000 --> 00:03.000\n今日は\n\n00:03.000 --> 00:03.010\n今日は\n\n00:03.010 --> 00:05.000\n今日は\nいい<00:03.500><c>天気</c>\n\n00:05.000 --> 00:07.000\nいい天気\nですね\n';
/* 分段的 mp4：文件头带一张分段表 */
function indexed(name) {
  const box = (type, ...parts) => { const body = Buffer.concat(parts), head = Buffer.alloc(8); head.writeUInt32BE(body.length + 8); head.write(type, 4, 'latin1'); return Buffer.concat([head, body]); };
  const u32 = (...values) => { const out = Buffer.alloc(values.length * 4); values.forEach((value, at) => out.writeUInt32BE(value, at * 4)); return out; };
  const pieces = [0, 1, 2].map(at => box('mdat', Buffer.from(name + at)));
  const rows = pieces.map(one => u32(one.length, 7000, 0x90000000));
  return { init: Buffer.concat([box('ftyp', Buffer.from('iso6')), box('moov', Buffer.from(name))]), pieces, get file() { return Buffer.concat([this.init, box('sidx', u32(0, 1, 1000, 0, 0), Buffer.from([0, 0, 0, 3]), ...rows), ...pieces]); } };
}
const PICTURE = indexed('v'), JA = indexed('ja'), EN = indexed('en');
const web = (extra = () => false) => serve((req, res) => {
  const name = req.url.split('?')[0], files = { '/whole.mp4': MP4, '/v.mp4': PICTURE.file, '/ja.m4a': JA.file, '/en.m4a': EN.file, '/ja.vtt': Buffer.from(vtt(LINES)), '/zh.vtt': Buffer.from(vtt(LINES.map(one => ({ ...one, text: '天气真好的一天' })))), '/auto.vtt': Buffer.from(ROLL) };
  if (extra(req, res)) return;
  if (!files[name]) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>x</title>'); return; }
  const data = files[name], range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = range ? Number(range[1]) : 0, end = Math.min(data.length - 1, range?.[2] ? Number(range[2]) : Infinity);
  res.writeHead(range ? 206 : 200, { 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}) }); res.end(data.subarray(start, end + 1));
});
const real = component.command;
const fake = () => { component.command = () => ({ file: process.execPath, before: [path.join(__dirname, 'helpers', 'fake-ytdlp.cjs')] }); };

/* 显示出来的某种语言的那条轨 */
const track = (data, tag) => data.lines?.find(one => !one.auto && !one.hidden && one.language.split('-')[0] === tag) || null;

test('贴网页：没装组件先说要装，装了就认出视频，日文字幕能点，日志里没有网址', async () => {
  const home = await web();
  component.command = () => null;
  await assert.rejects(ask('video_open_link', { url: home + '/one' }), /^Error: VIDEO_PAGE_COMPONENT(_SYSTEM)?$/);
  fake();
  const { id, episode } = await ask('video_open_link', { url: home + '/one' }), detail = await ask('video_detail', { id });
  assert.deepEqual([detail.work.title, detail.episodes[0].number], ['公開サンプル', 3]);
  const play = await ask('video_play', { id, episode });
  assert.deepEqual(play.qualities, ['720p', '360p']);
  assert.deepEqual(track(play, 'ja').cues.map(one => one.text), LINES.map(one => one.text), '人工字幕优先');
  assert.equal(track(play, 'zh').cues.length, 2);
  assert.deepEqual(play.subtitles.map(one => [one.language, one.automatic]), [['zh', false], ['ja', false], ['ja', true]], '自动生成的标出来，别的语言的自动字幕不列');
  assert.equal(JSON.stringify(play).includes('SECRET'), false);
  assert.equal((await read(play.source.url)).length, MP4.length);
  assert.equal((await ask('video_open_link', { url: home + '/one' })).id, id, '再贴一次还是同一部');
  const heard = await ask('video_open_link', { url: home + '/heard' }), auto = await ask('video_play', heard);
  assert.deepEqual(track(auto, 'ja').cues.map(one => [one.start, one.text]), [[1, '今日は'], [3.01, 'いい天気'], [5, 'ですね']], '滚动的自动字幕不重复');
  assert.equal(auto.subtitles.filter(one => one.automatic).length, 1);
  assert.equal(db.prepare('SELECT ref FROM video_episodes').all().some(one => one.ref.includes('127.0.0.1')), false);
});

test('画面和声音分开的网页视频：写成清单直接放，日语在前，字节一个不差', async () => {
  fake();
  const home = await web(), play = await ask('video_play', await ask('video_open_link', { url: home + '/apart' }));
  assert.equal(play.source.kind, 'hls');
  const master = String(await read(play.source.url)), base = play.source.url.replace(/0$/, '');
  assert.deepEqual([...master.matchAll(/LANGUAGE="(\w+)"/g)].map(one => one[1]), ['ja', 'en']);
  assert.match(master, /RESOLUTION=1920x1080/);
  const media = String(await read(base + '1')), map = /#EXT-X-MAP:URI="([^"]+)",BYTERANGE="(\d+)@0"/.exec(media);
  assert.equal(Number(map[2]), PICTURE.init.length);
  const pieces = [...media.matchAll(/#EXT-X-BYTERANGE:(\d+)@(\d+)\n(\S+)/g)];
  assert.equal(pieces.length, 3);
  for (const [at, [, size, offset, url]] of pieces.entries()) {
    const answer = await fetch(url, { headers: { Range: `bytes=${offset}-${Number(offset) + Number(size) - 1}` } });
    assert.deepEqual(Buffer.from(await answer.arrayBuffer()), PICTURE.pieces[at]);
  }
  assert.equal((media + master).includes(home), false);
});

test('播放列表只取前一页，每一集各自再认', async () => {
  fake();
  const home = await web(), { id } = await ask('video_open_link', { url: home + '/list' }), { episodes } = await ask('video_detail', { id });
  assert.deepEqual([episodes.length, episodes[2].title, episodes[2].number], [30, '第3話', 3]);
  assert.equal(track(await ask('video_play', { id, episode: episodes[4].id }), 'ja').cues.length, 2);
});

test('认不出、要登录、有版权保护、返回内网地址，各说各的，不带网址', async () => {
  fake();
  const home = await web();
  for (const [mode, code] of [['nothing', 'VIDEO_PAGE_UNKNOWN'], ['login', 'VIDEO_PAGE_LOGIN'], ['drm', 'VIDEO_PAGE_DRM']]) await assert.rejects(ask('video_open_link', { url: `${home}/${mode}?t=SECRET` }), new RegExp(`^Error: ${code}$`));
  /* 外网网页给出的内网地址：一个字节也不连 */
  const found = page.understand({ title: 'x', formats: [{ protocol: 'https', url: 'http://192.168.1.1/a.mp4', ext: 'mp4', vcodec: 'avc1', acodec: 'mp4a', height: 1 }] }, 'http://93.184.216.34/');
  const { streams: [one] } = page.play(found, 'http://93.184.216.34/');
  for (const href of ['http://192.168.1.1/a.mp4', 'http://127.0.0.1:1/a.mp4', 'http://[::1]/a', 'http://0.0.0.0/a', 'http://[::ffff:127.0.0.1]/a']) await assert.rejects(one.client.stream(href), /^Error: VIDEO_LINK_REFUSED$/, href);
});

test('卡住、输出没完没了、吃内存的组件到限就整棵结束', { timeout: 60000 }, async () => {
  fake();
  const home = await web(), limits = { ...page.LIMITS };
  try {
    page.LIMITS.time = 2000;
    await assert.rejects(ask('video_open_link', { url: home + '/stuck' }), /VIDEO_PAGE_TIMEOUT/);
    if (process.platform === 'win32' && fs.existsSync(path.join(__dirname, '..', 'native', 'JobRun.exe'))) {
      await pause(500);
      const left = require('node:child_process').execFileSync('powershell', ['-NoProfile', '-Command', "@(Get-CimInstance Win32_Process -Filter \"name='node.exe'\" | Where-Object { $_.CommandLine -match 'FAKE-YTDLP-CHILD' }).Count"], { windowsHide: true, encoding: 'utf8' });
      assert.equal(left.trim(), '0', '它起的子进程也没了');
      page.LIMITS.time = 20000; page.LIMITS.memory = 250;
      await assert.rejects(ask('video_open_link', { url: home + '/greedy' }), /VIDEO_PAGE_UNKNOWN/);
    }
    page.LIMITS.time = 20000; page.LIMITS.limit = 1e6;
    await assert.rejects(ask('video_open_link', { url: home + '/huge' }), /VIDEO_PAGE_SIZE/);
  } finally { Object.assign(page.LIMITS, limits); }
});

test('组件：核对官方哈希才装，能更新能删；对不上的不留文件', { skip: process.platform !== 'win32' }, async () => {
  component.command = real;
  const sums = version => async (url, init) => String(url).includes('/latest/') ? new Response(null, { status: 302, headers: { location: `https://github.com/yt-dlp/yt-dlp/releases/download/${version}/SHA2-256SUMS` } }) : new Response(`${'a'.repeat(64)}  yt-dlp_win.zip\n${'b'.repeat(64)}  yt-dlp.exe\n`);
  /* 一个只有 yt-dlp.exe 的压缩包 */
  const name = Buffer.from('yt-dlp.exe'), body = Buffer.from('program'), local = Buffer.alloc(30), central = Buffer.alloc(46), end = Buffer.alloc(22), crc = zlib.crc32(body);
  local.writeUInt32LE(0x04034b50); local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(body.length, 22); local.writeUInt16LE(name.length, 26);
  central.writeUInt32LE(0x02014b50); central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(body.length, 24); central.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(56, 12); end.writeUInt32LE(30 + name.length + body.length, 16);
  const zip = Buffer.concat([local, name, body, central, name, end]), asked = [];
  const download = async options => { asked.push(options); fs.writeFileSync(options.dest, zip); };
  const go = async (version, get = download) => { component.install(root, { fetcher: sums(version), download: get }); await component.finished(root); return component.status(root); };
  assert.deepEqual([(await go('2027.01.01')).version, asked[0].sha256], ['2027.01.01', 'a'.repeat(64)]);
  assert.ok(asked[0].urls[0].startsWith('https://github.com/yt-dlp/yt-dlp/releases/download/2027.01.01/'));
  assert.equal((await go('2027.01.01')).job.current, true); assert.equal(asked.length, 1, '已经是最新就不再下');
  assert.equal((await go('2027.02.01')).version, '2027.02.01');
  assert.equal((await go('2027.03.01', async () => { throw Error('DOWNLOAD_HASH'); })).version, '2027.02.01', '更新失败，旧的还能用');
  assert.equal(component.remove(root).installed, false);
  assert.equal(fs.existsSync(component.folder(root)), false);
  component.install(root, { fetcher: async () => { throw Error('offline'); }, download }); await component.finished(root);
  assert.equal(asked.at(-1).sha256, component.PINNED.sha256, '问不到官方时只认写死的那一版');
  component.remove(root);
});

test('一个来源最多四个请求，翻页取消，连着出错先停，点一下重试', async () => {
  const guard = new Guard(); let busy = 0, most = 0;
  await Promise.all(Array.from({ length: 30 }, () => guard.run('a', {}, async () => { most = Math.max(most, ++busy); await pause(5); busy--; })));
  assert.equal(most, LANE);
  let stopped = 0;
  const waiting = Array.from({ length: 10 }, () => guard.run('b', { view: 'page' }, () => new Promise((_, no) => signal(60000).addEventListener('abort', () => { stopped++; no(Error('x')); }))));
  await pause(10); guard.cancel('page');
  assert.ok((await Promise.allSettled(waiting)).every(one => one.reason.message === 'VIDEO_CANCELLED'));
  assert.equal(stopped, LANE, '正在跑的立刻断开，排队的没有起');
  const bad = options => guard.run('c', options, async () => { throw Error('VIDEO_SERVER_RESPONSE'); });
  for (let at = 0; at < 3; at++) await assert.rejects(bad(), /RESPONSE/);
  await assert.rejects(bad(), /VIDEO_SOURCE_PAUSED/);
  assert.equal(await guard.run('c', { retry: true }, async () => 1), 1);
  await assert.rejects(guard.run('d', { limit: 50 }, () => new Promise(() => {})), /VIDEO_SOURCE_SLOW/);
});

test('字幕、海报按收到的和解开的大小算上限，跳转绕圈会停', async () => {
  const home = await serve((req, res) => {
    if (req.url === '/loop') { res.writeHead(302, { Location: '/loop' }); res.end(); return; }
    if (req.url === '/bomb') { res.writeHead(200, { 'Content-Encoding': 'gzip' }); res.end(zlib.gzipSync(Buffer.alloc(40e6, 32))); return; }
    if (req.url === '/endless') { res.writeHead(200); const more = () => { if (!res.destroyed) { res.write(Buffer.alloc(1e6, 32)); setImmediate(more); } }; more(); return; }
    res.writeHead(200, { 'Content-Encoding': 'gzip' }); res.end(zlib.gzipSync('ok'));
  });
  const client = require('../services/video/link.cjs').client(home + '/');
  await assert.rejects(client.request(home + '/loop', { max: 1e6 }), /VIDEO_LINK_REFUSED/);
  for (const one of ['/bomb', '/endless']) await assert.rejects(client.request(home + one, { max: 4e6 }), /VIDEO_SUBTITLE_SIZE/, one);
  assert.equal(String((await client.request(home + '/fine', { max: 1e6 })).bytes), 'ok');
  /* 海报缓存有总量上限；尺寸离谱的图不收 */
  const pictures = require('../services/video/pictures.cjs'), jpeg = (width, height) => { const out = Buffer.alloc(30000); Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255]).copy(out); return out; };
  assert.equal(pictures.picture(jpeg(60000, 60000)), null);
  for (let at = 0; at < 60; at++) pictures.writePoster(root, 'p' + at, jpeg(300, 400), 1e6);
  const total = fs.readdirSync(pictures.posters(root)).reduce((sum, name) => sum + fs.statSync(path.join(pictures.posters(root), name)).size, 0);
  assert.ok(total > 0 && total <= 1e6, String(total));
});

test('同一部的几条链接建议归到一起，归了以后进度、词句都跟着，不想归就不再问', async () => {
  const home = await serve((req, res) => { res.writeHead(200, { 'Content-Disposition': 'attachment; filename*=UTF-8\'\'' + encodeURIComponent(decodeURIComponent(req.url.slice(1).split('?')[0])) }); res.end(MP4); });
  const add = name => ask('video_open_link', { url: `${home}/${encodeURIComponent(name)}?k=1` });
  const first = await add('[X] 星空の話 - 01 [1080p].mp4'), third = await add('[X] 星空の話 - 03 [1080p].mp4');
  const hint = (await ask('video_shelf')).suggestion;
  assert.deepEqual([hint.id, hint.into], [third.id, first.id]);
  await ask('video_progress', { ...third, seconds: 300, duration: 1400 });
  require('../services/saved-sentences.cjs').save(db, { ...require('../services/learning-books.cjs').source(db, third.id), text: '星がきれいですね', source: 'manual' });
  await ask('video_join', { id: third.id, into: first.id });
  const second = await add('[X] 星空の話 - 02 [1080p].mp4');
  await ask('video_join', { id: second.id, into: first.id });
  const detail = await ask('video_detail', { id: first.id });
  assert.deepEqual(detail.episodes.map(one => one.number), [1, 2, 3]);
  assert.equal(detail.episodes[2].progress.seconds, 300);
  assert.deepEqual(detail.sentences.map(one => one.text), ['星がきれいですね']);
  assert.equal((await add('[X] 星空の話 - 02 [1080p].mp4')).id, first.id, '归过的再贴还认得');
  const fourth = await add('[X] 星空の話 - 04 [1080p].mp4');
  assert.equal((await ask('video_shelf')).suggestion.id, fourth.id);
  await ask('video_apart', { id: fourth.id });
  assert.equal((await ask('video_shelf')).suggestion, null);
});

test('资料：只把片名发给 Bangumi，对得准才直接用，其余给候选', async () => {
  const folder = path.join(root, 'films', '[Grp] 夏の庭 [BD 1080p]'); fs.mkdirSync(folder, { recursive: true });
  for (const at of ['01', '02']) fs.writeFileSync(path.join(folder, `[Grp] 夏の庭 - ${at} [BD 1080p].mp4`), MP4);
  const { id } = await ask('video_open_local', { path: folder }), sent = [], subject = (number, name, more) => ({ id: number, type: 2, name, name_cn: '夏日庭院', date: '2020-04-01', summary: '简介', images: {}, ...more });
  let list = [subject(1, '夏の庭'), subject(2, '夏の庭 特別編', { name_cn: '特别篇' }), subject(3, '夏の庭', { type: 1 })];
  bangumi = async (url, init) => { sent.push(String(url) + (init?.body || '')); return Response.json({ data: list }); };
  assert.equal((await ask('video_lookup', { id, auto: true })).matched, true);
  const { work } = await ask('video_detail', { id });
  assert.deepEqual([work.title, work.original, work.year, work.summary], ['夏日庭院', '夏の庭', '2020', '简介']);
  assert.ok(sent.length && sent.every(one => !/Grp|1080p|films|01/.test(one.replace(/"[a-z_]+":/g, ''))), sent.join());
  const count = sent.length; await ask('video_lookup', { id, auto: true }); assert.equal(sent.length, count, '只自动查一次');
  const { options } = await ask('video_lookup', { id, query: '夏' });
  assert.deepEqual(options.map(one => one.id), [1, 2]);
  await ask('video_match', { id, subject: 2 });
  assert.equal((await ask('video_detail', { id })).work.title, '特别篇');
  /* 文件挪了地方：重新指一下，进度还在 */
  const episode = (await ask('video_detail', { id })).episodes[1].id, moved = path.join(root, 'moved'); await ask('video_progress', { id, episode, seconds: 60, duration: 1400 });
  fs.renameSync(folder, moved);
  await assert.rejects(ask('video_play', { id, episode }), /VIDEO_FILE_MISSING/);
  await ask('video_open_local', { id, path: moved });
  assert.equal((await ask('video_play', { id, episode })).position, 60);
});

test('服务器：分季、接着看、点开不算进库、重新登录沿用原来的编号', async () => {
  let token = 'T1'; const items = { s: { Id: 's', Type: 'Series', Name: '長い話', ProductionYear: 2020, ImageTags: { Primary: 'x' } }, k2: { Id: 'k2', Type: 'Season', SeriesId: 's', Name: '第 2 季', SeriesName: '長い話' }, e4: { Id: 'e4', Type: 'Episode', SeriesId: 's', SeasonId: 'k2', SeriesName: '長い話', Name: '四', IndexNumber: 4, RunTimeTicks: 14e9, UserData: { PlaybackPositionTicks: 6e9 } } };
  const home = await serve(async (req, res) => {
    const url = new URL(req.url, 'http://x'), json = data => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    for await (const _ of req);
    if (url.pathname === '/Users/AuthenticateByName') return json({ AccessToken: token, User: { Id: 'u' } });
    if (!req.headers.authorization?.includes(`Token="${token}"`)) { res.writeHead(401); res.end(); return; }
    if (url.pathname === '/Users/u/Items/Resume') return json({ Items: [items.e4] });
    if (url.pathname === '/Users/u/Items') return json({ Items: Array.from({ length: 100 }, (_, at) => ({ Id: 'n' + at, Type: 'Series', Name: 'n' + at })), TotalRecordCount: 100000 });
    if (url.pathname.startsWith('/Users/u/Items/')) return json(items[url.pathname.split('/').pop()] || {});
    if (url.pathname === '/Shows/s/Seasons') return json({ Items: [{ Id: 'k1', Name: '第 1 季' }, { Id: 'k2', Name: '第 2 季', ProductionYear: 2022 }] });
    if (url.pathname === '/Shows/s/Episodes') return json({ Items: [items.e4], TotalRecordCount: 1 });
    res.writeHead(404); res.end();
  });
  const login = more => ask('video_servers', { operation: 'connect', protocol: 'jellyfin', address: home, username: 'a', password: 'b', allowHttp: true, ...more });
  const { id: connection } = await login(), from = { source: 'server', connection };
  assert.equal((await ask('video_browse', { ...from, parent: 'x' })).items.length, 60, '一页最多 60 个，服务器多给也不收');
  const whole = (await ask('video_detail', { id: (await ask('video_add', { ...from, id: 's' })).id })).work;
  assert.deepEqual([whole.season, whole.seasons.map(one => one.title)], ['k1', ['第 1 季', '第 2 季']], '先给第一季，别的季在详情页上切换');
  const { items: [resume] } = await ask('video_resume');
  assert.deepEqual([resume.title, resume.episode, resume.seconds, resume.connection], ['長い話', '4. 四', 600, connection]);
  const opened = await ask('video_add', { ...from, id: resume.id }), shelf = async () => (await ask('video_shelf')).works.some(one => one.id === opened.id);
  assert.equal((await ask('video_detail', { id: opened.id })).work.title, '長い話 第 2 季');
  assert.equal(await shelf(), false, '点开看看不算');
  await ask('video_progress', { ...opened, seconds: 3, duration: 1400 }); assert.equal(await shelf(), false);
  await ask('video_progress', { ...opened, seconds: 30, duration: 1400 }); assert.equal(await shelf(), true, '真的看了才算');
  assert.deepEqual((await ask('video_resume')).items, [], '自己看过的不重复列');
  token = 'T2';
  await assert.rejects(ask('video_browse', { ...from, parent: 'x' }), /VIDEO_SERVER_AUTH/);
  assert.equal((await login()).id, connection);
  assert.equal((await ask('video_browse', { ...from, parent: 'x' })).items.length, 60);
});

test('服务在自己的线程里跑，那边停了这边照常，再用会重新起', async () => {
  const ctx = { db, root };
  assert.ok(Array.isArray((await host.dispatch({ action: 'video_servers' }, ctx)).servers));
  await assert.rejects(host.dispatch({ action: 'video_detail', id: 'nope' }, ctx), /^Error: VIDEO_NOT_FOUND$/);
  const folder = path.join(root, 'one.mp4'); fs.writeFileSync(folder, MP4);
  const { id } = await host.dispatch({ action: 'video_open_local', path: folder }, ctx), { episodes } = await host.dispatch({ action: 'video_detail', id }, ctx);
  const play = await host.dispatch({ action: 'video_play', id, episode: episodes[0].id, can: {} }, ctx);
  assert.equal((await read(play.source.url)).length, MP4.length);
  await host.stop(root);
  await assert.rejects(read(play.source.url));
  assert.equal((await host.dispatch({ action: 'video_detail', id }, ctx)).work.title, 'one');
});

test('整集字幕是播放开始以后才取完的：在真的线程里也记在本机，下次打开不再去取', async () => {
  const say = Array.from({ length: 9 }, (_, at) => ({ start: 3 + at * 9, end: 5 + at * 9, text: 'これは台詞です' + at }));
  const MKV = sample({ seconds: 90 }).mkv([{ language: 'ja', lines: say }], { indexed: true });
  let sent = 0;
  const home = await serve((req, res) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = Number(range?.[1] || 0), end = Math.min(MKV.length - 1, range?.[2] ? Number(range[2]) : Infinity);
    sent += end - start + 1; res.writeHead(range ? 206 : 200, { 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${MKV.length}` } : {}) }); res.end(MKV.subarray(start, end + 1));
  });
  /* 线程里没有假的加密可用，链接只留在它的内存里，这次能放就够 */
  const inThread = (action, params) => host.dispatch({ action, ...params }, { db, root });
  const { id, episode } = await inThread('video_open_link', { url: home + '/thread' });
  const watch = async () => {
    sent = 0; let now = await inThread('video_play', { id, episode, can: {} }); const { session } = now;
    for (let turn = 0; turn < 60 && now.filling !== false; turn++) { await pause(100); now = { ...now, ...await inThread('video_cues', { session, version: now.version }) }; }
    await inThread('video_stop', { session });
    assert.deepEqual(track(now, 'ja').cues.map(one => one.text), say.map(one => one.text)); return sent;
  };
  const first = await watch();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM video_subtitles WHERE work_id=? AND role LIKE 'inside:%'").get(id).n, 1, '取全的字幕没有记下来');
  assert.ok(await watch() < first, '第二次打开又去取了一遍');
  await host.stop(root);
});

test('网页视频的直链没写编码也能放，只有画面或只有声音的不当成整片', () => {
  const link = (ext, more) => ({ ext, protocol: 'https', url: 'https://example.org/film.' + ext, height: 360, ...more });
  const found = page.understand({ title: '短片', formats: [link('ogv'), link('mp4'), link('avi', { height: 720 })] }, 'https://example.org/');
  assert.deepEqual(found.streams.map(one => [one.kind, one.href]), [['file', 'https://example.org/film.mp4']]);
  assert.throws(() => page.understand({ title: '没有声音', formats: [link('mp4', { vcodec: 'avc1', acodec: 'none' })] }, 'https://example.org/'), /VIDEO_PAGE_UNKNOWN/);
});

test('贴的链接：索引里写着字幕在哪时，不用放完就有整集的字幕，只取有字的那几块；第二次打开不再取', async () => {
  const say = (text, step) => Array.from({ length: 9 }, (_, at) => ({ start: 3 + at * step, end: 5 + at * step, text: text + at }));
  const MKV = sample({ seconds: 90 }).mkv([{ language: 'ja', lines: say('これは台詞です', 9) }, { language: 'zh', lines: say('这是一句台词', 9) }], { indexed: true });
  let sent = 0, busy = 0;
  const home = await serve((req, res) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = Number(range?.[1] || 0), end = Math.min(MKV.length - 1, range?.[2] ? Number(range[2]) : Infinity);
    if (busy && start > 1000 && end < MKV.length - 1 && ++busy) { res.writeHead(429); res.end(); return; }
    sent += end - start + 1; res.writeHead(range ? 206 : 200, { 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${MKV.length}` } : {}) }); res.end(MKV.subarray(start, end + 1));
  });
  const whole = async (url, wanted) => {
    const { id, episode } = await ask('video_open_link', { url, title: '未命名视频' }), play = await ask('video_play', { id, episode, can: {} });
    let now = play; for (let turn = 0; turn < 60 && now.filling !== false; turn++) { await pause(200); now = { ...now, ...await ask('video_cues', { session: play.session, version: now.version }) }; }
    assert.equal(now.filling, false); assert.equal(track(now, 'ja')?.cues.length || 0, wanted); return { id, now, session: play.session };
  };
  const { now, session, id } = await whole(home + '/a', 9);
  assert.equal(track(now, 'ja').cues[8].text, 'これは台詞です8'); assert.equal(track(now, 'ja').cues[8].start, 75);
  assert.deepEqual(track(now, 'zh').cues.map(one => one.text), say('这是一句台词', 9).map(one => one.text));
  assert.ok(sent < MKV.length * 0.7, `取了 ${sent} / ${MKV.length}`);
  await ask('video_stop', { session });
  assert.equal((await ask('video_detail', { id })).work.title, '未命名视频', '认不出名字时不写日期，也不写文件编号');
  sent = 0; await whole(home + '/a', 9); assert.ok(sent < 1024 * 1024, '第二次打开只读开头和索引：' + sent);
  /* 对方嫌请求多：马上停手，不影响画面 */
  busy = 1; await whole(home + '/b', 0); assert.equal(busy, 2, '被拒绝一次就不再要');
  busy = 0; core.stop(root);
});

test('片名跟库里叫一样的，季和集按界面语言写', async () => {
  const { seasonName, parse } = require('../services/video/names.cjs');
  assert.deepEqual(['zh', 'en', 'ja'].map(locale => seasonName('Season 1', 1, locale)), ['第 1 季', 'Season 1', 'シーズン 1']);
  assert.equal(seasonName('Specials', 0, 'zh'), '特别篇'); assert.equal(seasonName('無限列車編', 2, 'zh'), '無限列車編');
  assert.equal(parse('葬送のフリーレン シーズン 2').season, 2);
  const { episodeName, episodeAbout, workSummary } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'web', 'video-i18n.js')).href);
  const work = { source: 'server', summary: 'An elf travels.', info: { summary: '精灵踏上旅程。', titles: { origin: 'ja', rows: { a: { own: '冒険の終わり', ja: '冒険の終わり', zh: '冒险的结束', about: '故事开始了。' } } } } }, one = { id: 'a', number: 1, title: "1. The Journey's End", about: 'It begins.' };
  assert.deepEqual(['zh', 'ja', 'en'].map(locale => episodeName(one, work, locale)), ['冒険の終わり', '冒険の終わり', '冒険の終わり'], '只放得下一行的地方写原文');
  assert.deepEqual([episodeAbout(one, work, 'zh'), episodeAbout(one, work, 'en'), workSummary(work, 'zh'), workSummary(work, 'ja')], ['故事开始了。', 'It begins.', '精灵踏上旅程。', 'An elf travels.']);
  assert.equal(episodeName({ number: 3, title: '[Group] Some.Show - 03 [1080p]' }, { source: 'link', info: null }, 'zh'), '第 3 集', '文件名不当集名');
  const home = await web(), open = name => ask('video_open_link', { url: `${home}/whole.mp4?n=${name}`, title: '未命名视频' });
  const first = await open('one'); await ask('video_rename', { id: first.id, title: '葬送的芙莉莲' });
  db.prepare("UPDATE video_works SET guess='Frieren Beyond Journeys End' WHERE id=?").run(first.id);
  assert.equal(require('../services/video/store.cjs').called(db, "Frieren: Beyond Journey's End"), '葬送的芙莉莲');
});

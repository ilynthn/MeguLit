// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 看视频的服务侧：链接、媒体服务器、视频服务、播放器网关、字幕、进度。片子都是当场生成的，服务器都是本机临时起的。 */
const { test, after } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { DatabaseSync } = require('node:sqlite'), { openStore } = require('../services/store.cjs');
const { sample, srt } = require('../tools/video-sample.cjs');
const video = require('../services/video/core.cjs'), host = require('../services/video/index.cjs'), store = require('../services/video/store.cjs'), subtitles = require('../services/video/subtitles.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-')), db = openStore(root);
/* 测试里没有系统密钥库：换一个看得出「存的是密文」的 */
const crypt = (action, text) => action === 'seal' ? 'locked:' + Buffer.from(text).toString('hex') : Buffer.from(text.slice(7), 'hex').toString();
const ask = async (action, params = {}) => action === 'video_shelf' ? host.shelf(db, root) : video.dispatch({ action, ...params }, { db, root, crypt, fetcher: (...args) => bangumi(...args) });
let bangumi = async () => { throw Error('offline'); };
const servers = [];
async function serve(answer) { const server = http.createServer(answer); servers.push(server); await new Promise(done => server.listen(0, '127.0.0.1', done)); return `http://127.0.0.1:${server.address().port}`; }
after(() => { video.stop(root); for (const server of servers) { server.closeAllConnections(); server.close(); } db.close(); fs.rmSync(root, { recursive: true, force: true }); });

const LINES = [{ start: 1, end: 3, text: 'おはようございます' }, { start: 5, end: 7, text: '今日はいい天気ですね' }, { start: 9, end: 11, text: 'また明日' }];
const CHINESE = [{ start: 1, end: 3, text: '早上好' }, { start: 5, end: 7, text: '今天天气真好' }, { start: 9, end: 11, text: '明天见' }];
const made = sample({ seconds: 12, tracks: [{ language: 'zh', name: '国语', pitch: 300 }, { language: 'ja', name: '日本語', pitch: 600 }] });
const MKV = made.mkv([{ language: 'zh', lines: CHINESE }, { language: 'ja', name: '日本語', lines: LINES }, { language: 'ja', codec: 'pgs', lines: LINES }]), MP4 = made.mp4();
function ranged(req, res, type, data) {
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = range ? Number(range[1]) : 0, end = Math.min(data.length - 1, range?.[2] ? Number(range[2]) : Infinity);
  res.writeHead(range ? 206 : 200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}) });
  res.end(data.subarray(start, end + 1));
}
const read = async (url, headers) => { const answer = await fetch(url, { headers }); return { status: answer.status, type: answer.headers.get('content-type'), bytes: Buffer.from(await answer.arrayBuffer()) }; };
const every = folder => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter(one => one.isFile()).map(one => path.join(one.parentPath, one.name));

/* 显示出来的某种语言的那条轨 */
const track = (data, tag) => data.lines?.find(one => !one.auto && !one.hidden && one.language.split('-')[0] === tag) || null;

test('字幕：srt / vtt / ass，UTF-8、Shift_JIS、GBK 都认得出来', () => {
  const iconv = (text, table) => Buffer.from(table);
  assert.equal(subtitles.read(srt(LINES)).ja[1].text, '今日はいい天気ですね');
  assert.deepEqual(subtitles.read('WEBVTT\n\n00:01.500 --> 00:03.000 align:start\n<v 花子>こんにちは&amp;</v>\n').ja, [{ start: 1.5, end: 3, text: 'こんにちは&' }]);
  const ass = '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,{\\i1}そう,だね\\N行こう\nDialogue: 0,0:00:01.00,0:00:02.50,Sign,,0,0,0,,{\\p1}m 0 0 l 1 1';
  assert.deepEqual(subtitles.read(ass).ja, [{ start: 1, end: 2.5, text: 'そう,だね\n行こう' }]);
  const head = Buffer.from('1\n00:00:01,000 --> 00:00:02,000\n');
  assert.equal(subtitles.read(Buffer.concat([head, iconv('こんにちは', [0x82, 0xb1, 0x82, 0xf1, 0x82, 0xc9, 0x82, 0xbf, 0x82, 0xcd])])).ja[0].text, 'こんにちは');
  assert.equal(subtitles.read(Buffer.concat([head, iconv('你好，这是', [0xc4, 0xe3, 0xba, 0xc3, 0xa3, 0xac, 0xd5, 0xe2, 0xca, 0xc7])])).zh[0].text, '你好，这是');
  const both = subtitles.read(srt(LINES.map((one, at) => ({ ...one, text: CHINESE[at].text + '\n' + one.text }))));
  assert.deepEqual([both.ja[0].text, both.zh[0].text], ['おはようございます', '早上好']);
  assert.throws(() => subtitles.read('not a subtitle'), /VIDEO_SUBTITLE_EMPTY/);
});

test('坏字幕读不死：全是空行、括号和注音没有收尾的，几百毫秒内有结果', () => {
  const head = '1\n00:00:01,000 --> 00:00:02,000\n', events = '[Events]\nDialogue: 0,0:00:01.00,0:00:02.00,,,0,0,0,,';
  for (const text of ['\n'.repeat(4e6), ' \n'.repeat(2e6), head + '<rt>'.repeat(1e6), head + '<a'.repeat(1e6), events + '{'.repeat(4e6), events + '{\\'.repeat(2e6), '0'.repeat(4e6), '\t'.repeat(4e6), head.repeat(1e5)]) {
    const from = performance.now(); try { subtitles.open(Buffer.from(text)); } catch (error) { assert.match(error.message, /^VIDEO_SUBTITLE_/); }
    assert.ok(performance.now() - from < 3000, JSON.stringify(text.slice(0, 60)) + ' ' + (performance.now() - from));
  }
});

test('粘贴的链接：没有扩展名、带口令、会跳转，照样能放、能拖，默认日语音轨和日文字幕', async () => {
  const seen = [];
  const home = await serve((req, res) => {
    seen.push(req.url);
    if (req.url === '/d/abc?token=SECRET1') { res.writeHead(302, { Location: '/real?sign=SECRET2' }); res.end(); return; }
    if (req.url === '/real?sign=SECRET2') return ranged(req, res, 'application/octet-stream', MKV);
    res.writeHead(404); res.end();
  });
  const { id } = await ask('video_open_link', { url: ` ${home}/d/abc?token=SECRET1 `, title: '贴进来的' });
  const play = await ask('video_play', { id, episode: (await ask('video_detail', { id })).episodes[0].id, can: {} });
  assert.equal(play.title, '贴进来的');
  assert.equal(play.source.duration, 12);
  assert.deepEqual(play.source.audio.map(one => [one.language, one.name, one.plays]), [['chi', '国语', true], ['jpn', '日本語', true]]);
  assert.equal(play.source.chosen, 3, '默认日语');
  assert.deepEqual(play.subtitles.map(one => one.graphic), [false, false, true], '图形字幕照实说');
  assert.equal(JSON.stringify(play).includes('SECRET'), false, '页面拿不到带口令的地址');
  /* 从头放：画面逐字节一样，只有选音轨的那几个字节变了 */
  const whole = await read(play.source.url, { Range: 'bytes=0-' });
  assert.equal(whole.status, 206); assert.equal(whole.bytes.length, MKV.length);
  assert.ok([...whole.bytes].filter((one, at) => one !== MKV[at]).length <= 8);
  /* 字幕是从流过的字节里取出来的 */
  const got = await ask('video_cues', { session: play.session, version: play.version });
  assert.deepEqual(track(got, 'ja').cues.map(one => [one.start, one.text]), LINES.map(one => [one.start, one.text]));
  assert.deepEqual(track(got, 'zh').cues.map(one => one.text), CHINESE.map(one => one.text));
  const hits = seen.length, part = await read(play.source.url, { Range: 'bytes=1000000-1000099' });
  assert.deepEqual(part.bytes, MKV.subarray(1000000, 1000100));
  assert.equal(seen.length, hits + 1, '拖动时直接去跳转后的地址');
  const chinese = await ask('video_switch', { session: play.session, audio: 2 });
  assert.equal(chinese.chosen, 2);
  await ask('video_lines', { session: play.session, lines: got.lines.filter(one => one.language === 'ja').map(({ key }) => ({ key })) });
  assert.equal(track(await ask('video_cues', { session: play.session, version: -1 }), 'zh'), null);
  await ask('video_lines', { session: play.session, lines: got.lines.map(({ key }) => ({ key })) });
  /* 数据库里只有编号，硬盘上只有密文 */
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM video_works').all()).includes('SECRET'), false);
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM video_episodes').all()).includes('127.0.0.1'), false);
  for (const file of every(root)) assert.equal(/SECRET|127\.0\.0\.1/.test(fs.readFileSync(file, 'latin1')), false, path.basename(file));
  await ask('video_rename', { id, title: '我起的名字' });
  assert.equal((await ask('video_open_link', { url: `${home}/d/abc?token=SECRET1` })).id, id);
  assert.equal((await ask('video_detail', { id })).work.title, '我起的名字', '再贴一次不会盖掉改过的名字');
  await ask('video_stop', { session: play.session });
  await assert.rejects(ask('video_cues', { session: play.session, version: 0 }), /VIDEO_SESSION_CLOSED/);
  assert.equal((await read(play.source.url)).status, 404, '关掉以后地址就失效');
});

test('过期的链接说过期，重新贴一条以后进度还在', async () => {
  let expired = false;
  const home = await serve((req, res) => { if (expired && !req.url.includes('new')) { res.writeHead(403); res.end(); return; } ranged(req, res, 'video/mp4', MP4); });
  const { id } = await ask('video_open_link', { url: home + '/a?key=old' }), episode = (await ask('video_detail', { id })).episodes[0].id;
  await ask('video_progress', { id, episode, seconds: 6, duration: 12 });
  expired = true;
  await assert.rejects(ask('video_play', { id, episode }), /^Error: VIDEO_LINK_EXPIRED$/);
  await assert.rejects(ask('video_open_link', { url: home + '/b?key=old' }), /^Error: VIDEO_LINK_EXPIRED$/);
  await ask('video_open_link', { id, episode, url: home + '/a?key=new' });
  const play = await ask('video_play', { id, episode });
  assert.equal(play.position, 6);
  assert.equal(play.source.chosen, 3, 'mp4 也默认日语音轨');
  /* 放到一半过期：播放器问得到原因 */
  expired = true;
  const late = await serve((req, res) => { if (req.headers.range?.startsWith('bytes=5')) { res.writeHead(403); res.end(); } else ranged(req, res, 'video/mp4', MP4); });
  const other = await ask('video_open_link', { url: late + '/x' }), playing = await ask('video_play', { id: other.id, episode: (await ask('video_detail', { id: other.id })).episodes[0].id });
  assert.equal((await read(playing.source.url, { Range: 'bytes=500000-' })).status, 502);
  assert.equal((await ask('video_problem', { ticket: playing.source.ticket })).problem, 'VIDEO_LINK_EXPIRED');
});

test('不是视频的链接当场说清楚；外网链接不能把播放器引到局域网', async () => {
  const home = await serve((req, res) => {
    if (req.url === '/page') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!DOCTYPE html><title>x</title>'); return; }
    if (req.url === '/busy') { res.writeHead(503); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'video/mp4' }); res.end('hello there');
  });
  await assert.rejects(ask('video_open_link', { url: home + '/page' }), /^Error: VIDEO_PAGE_COMPONENT(_SYSTEM)?$/);
  await assert.rejects(ask('video_open_link', { url: home + '/busy' }), /VIDEO_LINK_BUSY/);
  await assert.rejects(ask('video_open_link', { url: home + '/text.mp4' }), /VIDEO_LINK_UNKNOWN/);
  await assert.rejects(ask('video_open_link', { url: 'file:///c:/x.mp4' }), /VIDEO_LINK_ADDRESS/);
  await assert.rejects(ask('video_open_link', { url: 'http://127.0.0.1:1/x' }), /VIDEO_LINK_OFFLINE/);
});

test('m3u8：清单里的每个地址都换成本机的，放得完整', async () => {
  const files = made.hls();
  const home = await serve((req, res) => { const name = req.url.split('?')[0].slice(5); if (!req.url.startsWith('/hls/') || !files[name]) { res.writeHead(404); res.end(); return; } ranged(req, res, name.endsWith('8') ? 'text/plain' : 'application/octet-stream', files[name]); });
  const { id } = await ask('video_open_link', { url: home + '/hls/index.m3u8?t=SECRET' });
  const play = await ask('video_play', { id, episode: (await ask('video_detail', { id })).episodes[0].id });
  assert.equal(play.source.kind, 'hls');
  const list = (await read(play.source.url)).bytes.toString(), inside = list.split('\n').filter(line => line && !line.startsWith('#'));
  assert.equal(inside.length, 6); assert.ok(inside.every(line => line.startsWith(new URL(play.source.url).origin)));
  assert.equal(list.includes('SECRET') || list.includes(home), false);
  assert.deepEqual((await read(inside[0])).bytes, files['0.m4s']);
  assert.deepEqual((await read(/URI="([^"]+)"/.exec(list)[1])).bytes, files['init.mp4']);
});

test('本机的播放口子只认自己给出去的地址', async () => {
  const folder = path.join(root, 'films'); fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, '第2話.mp4'), MP4); fs.writeFileSync(path.join(folder, '第10話.mkv'), MKV);
  fs.writeFileSync(path.join(folder, '第2話.srt'), srt(LINES)); fs.writeFileSync(path.join(folder, '第2話.中文.srt'), srt(CHINESE));
  const { id } = await ask('video_open_local', { path: folder }), detail = await ask('video_detail', { id });
  assert.deepEqual(detail.episodes.map(one => one.title), ['第2話', '第10話']);
  const play = await ask('video_play', { id, episode: detail.episodes[0].id });
  assert.deepEqual([track(play, 'ja').cues.length, track(play, 'zh').cues[0].text], [3, '早上好'], '同名字幕自动带上');
  const url = new URL(play.source.url);
  assert.equal((await read(url.origin + '/' + 'x'.repeat(48) + url.pathname.slice(49))).status, 404);
  const foreign = await new Promise((done, fail) => http.get({ host: '127.0.0.1', port: url.port, path: url.pathname, headers: { Host: 'evil.example' } }, res => { res.resume(); done(res.statusCode); }).on('error', fail));
  assert.equal(foreign, 404);
  /* 用户自己拖进来的字幕：记住，下次打开还在 */
  const own = path.join(root, 'own.srt'); fs.writeFileSync(own, srt([{ start: 0, end: 2, text: 'これは別の字幕です' }]));
  await ask('video_subtitle', { session: play.session, path: own });
  assert.equal(track(await ask('video_play', { id, episode: detail.episodes[0].id }), 'ja').cues[0].text, 'これは別の字幕です');
  await assert.rejects(ask('video_cues', { session: play.session, version: 0 }), /VIDEO_SESSION_CLOSED/, '开下一次播放时上一次整个关掉');
  const again = await ask('video_play', { id, episode: detail.episodes[0].id });
  await assert.rejects(ask('video_subtitle', { session: again.session, path: path.join(folder, '第2話.mp4') }), /VIDEO_SUBTITLE_FORMAT/);
  /* 本地 mkv 的内嵌字幕一打开就读完整条 */
  const second = await ask('video_play', { id, episode: detail.episodes[1].id });
  for (let tries = 0; tries < 50 && track(await ask('video_cues', { session: second.session, version: -1 }), 'ja').cues.length < 3; tries++) await new Promise(done => setTimeout(done, 20));
  assert.equal(track(await ask('video_cues', { session: second.session, version: -1 }), 'ja').cues[2].text, 'また明日');
});

test('字幕也可以贴链接', async () => {
  const home = await serve((req, res) => req.url === '/s?k=1' ? ranged(req, res, 'text/plain', Buffer.from(srt(CHINESE))) : ranged(req, res, 'video/mp4', MP4));
  const { id } = await ask('video_open_link', { url: home + '/v' }), play = await ask('video_play', { id, episode: (await ask('video_detail', { id })).episodes[0].id });
  assert.equal(track(play, 'ja'), null);
  assert.equal(track(await ask('video_subtitle', { session: play.session, url: home + '/s?k=1' }), 'zh').cues[1].text, '今天天气真好');
});

test('进度记到哪一集哪一秒，字幕偏移按作品记，移出库再加回来都还在', async () => {
  const folder = path.join(root, 'films'), { id } = await ask('video_open_local', { path: folder }), [one, two] = (await ask('video_detail', { id })).episodes;
  await ask('video_progress', { id, episode: one.id, seconds: 700, duration: 1400 });
  assert.deepEqual((await ask('video_detail', { id })).resume, { episode: one.id, seconds: 700 });
  assert.equal((await ask('video_progress', { id, episode: one.id, seconds: 1390, duration: 1400 })).finished, true);
  assert.deepEqual((await ask('video_detail', { id })).resume, { episode: two.id, seconds: 0 }, '看完接下一集');
  await ask('video_offset', { id, offsetMs: -1500 });
  await assert.rejects(ask('video_offset', { id, offsetMs: 1e9 }), /VIDEO_OFFSET_INVALID/);
  await ask('video_remove', { id });
  assert.equal((await ask('video_shelf')).works.some(work => work.id === id), false);
  await ask('video_open_local', { path: folder });
  const back = await ask('video_detail', { id });
  assert.equal(back.work.offsetMs, -1500); assert.equal(back.episodes[0].progress.finished, true);
  assert.equal((await ask('video_shelf')).works.find(work => work.id === id).progress, 0.5);
});

test('旧数据库只多几张新表，原来的表一个字不动', () => {
  const old = new DatabaseSync(':memory:');
  old.exec('CREATE TABLE games(id TEXT);INSERT INTO games VALUES(\'g\')');
  const before = old.prepare("SELECT sql FROM sqlite_master WHERE name='games'").get().sql;
  store.ensure(old); store.ensure(old);
  assert.equal(old.prepare("SELECT sql FROM sqlite_master WHERE name='games'").get().sql, before);
  assert.deepEqual(old.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(one => one.name), ['games', 'video_episodes', 'video_progress', 'video_subtitles', 'video_works']);
  old.close();
});

/* 照官方文档写的假服务器：登录、库、分集、播放信息、字幕、进度 */
async function mediaServer(kind, calls) {
  const authorized = req => kind === 'jellyfin' ? /^MediaBrowser .*Token="TOKEN-9"/.test(req.headers.authorization || '') : req.headers['x-emby-token'] === 'TOKEN-9';
  return serve(async (req, res) => {
    const url = new URL(req.url, 'http://x'), json = data => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    let body = ''; for await (const chunk of req) body += chunk;
    calls.push({ at: req.method + ' ' + url.pathname, body, url: req.url });
    const route = url.pathname.replace(/^\/media/, '');
    if (route === '/Users/AuthenticateByName') { const { Username, Pw } = JSON.parse(body); if (Username !== 'hanako' || Pw !== 'PASSWORD-7') { res.writeHead(401); res.end(); return; } return json({ AccessToken: 'TOKEN-9', User: { Id: 'u1', Name: 'hanako' } }); }
    if (!authorized(req)) { res.writeHead(401); res.end(); return; }
    if (route === '/Users/u1/Views') return json({ Items: [{ Id: 'lib', Name: 'アニメ', Type: 'CollectionFolder', CollectionType: 'tvshows' }, { Id: 'm', Name: 'Music', Type: 'CollectionFolder', CollectionType: 'music' }] });
    if (route === '/Users/u1/Items') return json({ Items: [{ Id: 's1', Name: 'サンプル', Type: 'Series', ProductionYear: 2026 }], TotalRecordCount: 1 });
    if (route === '/Users/u1/Items/s1') return json({ Id: 's1', Name: 'サンプル', Type: 'Series', Overview: '说明' });
    if (route === '/Users/u1/Items/e1') return json({ Id: 'e1', UserData: { PlaybackPositionTicks: 50000000 } });
    if (route === '/Shows/s1/Seasons') return json({ Items: [{ Id: 'k1', Name: '第 1 季' }] });
    if (route === '/Shows/s1/Episodes') return json({ Items: [{ Id: 'e1', Name: 'はじまり', IndexNumber: 1, ParentIndexNumber: 1 }], TotalRecordCount: 1 });
    if (route === '/Items/e1/PlaybackInfo') return json({ PlaySessionId: 'ps', MediaSources: [{ Id: 'ms', Container: 'mkv', SupportsDirectPlay: true, MediaStreams: [{ Type: 'Subtitle', Index: 4, Language: 'jpn', DisplayTitle: 'Japanese', IsTextSubtitleStream: true, IsExternal: true }, { Type: 'Subtitle', Index: 5, Language: 'jpn', DisplayTitle: 'PGS', IsTextSubtitleStream: false }] }] });
    if (route === '/Videos/e1/stream') return ranged(req, res, 'video/x-matroska', MKV);
    if (route === '/Videos/e1/ms/Subtitles/4/0/Stream.srt') return ranged(req, res, 'text/plain', Buffer.from(srt([{ start: 1, end: 2, text: 'サーバーの字幕です' }])));
    if (route.startsWith('/Sessions/Playing')) { res.writeHead(204); res.end(); return; }
    res.writeHead(404); res.end();
  });
}
for (const kind of ['jellyfin', 'emby']) test(`媒体服务器（${kind}）：登录、浏览、播放、回报进度，密码不落盘`, async () => {
  const calls = [], home = await mediaServer(kind, calls), address = home.slice(7) + '/media';
  await assert.rejects(ask('video_servers', { operation: 'connect', protocol: kind, address, username: 'hanako', password: 'wrong', allowHttp: true }), /VIDEO_SERVER_AUTH/);
  await ask('video_servers', { operation: 'connect', protocol: kind, address, username: 'hanako', password: 'PASSWORD-7', allowHttp: true });
  const { servers: list } = await ask('video_servers'), connection = list.find(one => one.protocol === kind).id;
  assert.equal(JSON.stringify(list).includes('PASSWORD-7'), false);
  const from = { source: 'server', connection };
  assert.deepEqual((await ask('video_browse', from)).items.map(one => one.title), ['アニメ']);
  assert.deepEqual((await ask('video_browse', { ...from, query: 'サン' })).items.map(one => [one.id, one.kind, one.year]), [['s1', 'work', '2026']]);
  const { id } = await ask('video_add', { ...from, id: 's1' }), detail = await ask('video_detail', { id });
  assert.deepEqual(detail.episodes.map(one => one.title), ['1. はじまり']);
  const play = await ask('video_play', { id, episode: detail.episodes[0].id, can: { hevc: true } });
  assert.equal(play.position, 5, '接着服务器上看到的地方');
  assert.equal(track(play, 'ja').cues[0].text, 'サーバーの字幕です');
  assert.equal((await read(play.source.url, { Range: 'bytes=0-9' })).bytes.length, 10);
  await ask('video_progress', { session: play.session, id, episode: detail.episodes[0].id, seconds: 7, duration: 12 });
  await ask('video_stop', { session: play.session, seconds: 8 });
  for (let tries = 0; tries < 50 && !calls.some(one => one.at.endsWith('/Stopped')); tries++) await new Promise(done => setTimeout(done, 20));
  assert.equal(JSON.parse(calls.find(one => one.at.endsWith('/Playing/Progress')).body).PositionTicks, 70000000);
  assert.equal(JSON.parse(calls.find(one => one.at.endsWith('/Stopped')).body).PositionTicks, 80000000);
  assert.equal(calls.some(one => /TOKEN-9|PASSWORD-7/.test(one.url)), false, '凭证不写进网址');
  const plain = every(root).filter(file => /\.(json|db|log)$/.test(file)).map(file => fs.readFileSync(file, 'latin1')).join('\n');
  assert.equal(/TOKEN-9|hanako|PASSWORD-7/.test(plain), false);
  assert.equal(plain.includes(Buffer.from('PASSWORD-7').toString('hex')), false, '加密存储里也没有密码');
});

test('视频服务：http 只连本机和局域网，返回的东西逐项校验', async () => {
  await assert.rejects(ask('video_browse', { connection: '00000000-0000-4000-8000-000000000000', query: '' }), /VIDEO_SERVER_GONE/);
  await assert.rejects(ask('video_servers', { operation: 'connect', protocol: 'video-service', address: 'http://93.184.216.34/' }), /VIDEO_SERVICE_PRIVATE/);
  const demo = require('../tools/video-source-demo.cjs').create(); servers.push(demo);
  await new Promise(done => demo.listen(0, '127.0.0.1', done));
  const { id: service, name } = await ask('video_servers', { operation: 'connect', protocol: 'video-service', address: `http://127.0.0.1:${demo.address().port}` });
  const found = await ask('video_browse', { connection: service, query: 'サンプル' });
  assert.equal(name, 'MeguLit 示例视频服务'); assert.equal(JSON.stringify(found).includes('127.0.0.1'), false, '页面拿不到服务的地址');
  const { id } = await ask('video_add', { connection: service, id: found.items[0].id }), detail = await ask('video_detail', { id });
  const play = await ask('video_play', { id, episode: detail.episodes[1].id });
  assert.deepEqual(play.qualities, ['MP4', 'HLS']); assert.equal(track(play, 'ja').cues.length, 5); assert.equal(track(play, 'zh').cues.length, 5);
  assert.equal((await ask('video_switch', { session: play.session, stream: 1 })).kind, 'hls');

  let reply = {};
  const bad = await serve((req, res) => { const name = req.url.split('?')[0].slice(1); if (name === 'manifest' && !reply.manifest) reply.manifest = { protocol: 'megulit-video', version: 1 }; const data = reply[name]; if (data === undefined) { res.writeHead(500); res.end(); return; } res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); });
  const connect = () => ask('video_servers', { operation: 'connect', protocol: 'video-service', address: bad });
  reply = { manifest: { protocol: 'other' } }; await assert.rejects(connect(), /VIDEO_SERVICE_PROTOCOL/);
  reply = { manifest: { protocol: 'megulit-video', version: 2 } }; await assert.rejects(connect(), /VIDEO_SERVICE_VERSION/);
  reply = {}; const { id: broken } = await connect();
  const search = async items => { reply.search = items; return ask('video_browse', { connection: broken, retry: true }); };
  await assert.rejects(search('[1'), /VIDEO_SERVICE_RESPONSE/);
  await assert.rejects(search({ items: [{ id: 1, title: 'x' }] }), /VIDEO_SERVICE_RESPONSE/);
  await assert.rejects(search({ items: [{ id: 'a', title: 'x', cover: 'http://127.0.0.1:1/x.jpg' }] }), /VIDEO_SERVICE_ORIGIN/);
  await assert.rejects(search('"' + 'x'.repeat(1100000) + '"'), /VIDEO_SERVICE_SIZE/);
  assert.equal((await search({ items: [{ id: 'a', title: 'x'.repeat(900) + '\n', extra: 1 }], next: null })).items[0].title.length, 300);
  reply.work = { title: 'x', episodes: [{ id: 'e', title: 'x' }] };
  const work = await ask('video_add', { connection: broken, id: 'a' }), episode = (await ask('video_detail', { id: work.id })).episodes[0].id;
  reply.play = { streams: [{ url: 'x.exe', type: 'exe' }] }; await assert.rejects(ask('video_play', { id: work.id, episode }), /VIDEO_SERVICE_RESPONSE/);
  reply.play = { streams: [{ url: 'http://10.0.0.1/x', type: 'mp4' }] }; await assert.rejects(ask('video_play', { id: work.id, episode }), /VIDEO_SERVICE_ORIGIN/);
});

test('诊断包里没有链接口令、服务器地址和用户名', async () => {
  const diagnostics = require('../services/diagnostics.cjs');
  let error = null; try { await ask('video_open_link', { url: 'http://127.0.0.1:1/v?token=SECRET1' }); } catch (caught) { error = caught; }
  assert.equal(/127|SECRET/.test(error.message + error.stack.split('\n')[0]), false, '写进日志的报错只有代码');
  const files = await diagnostics.collectAll(root, db, { version: '0' });
  const text = JSON.stringify(files, (_, value) => value?.type === 'Buffer' ? Buffer.from(value.data).toString('latin1') : value);
  assert.ok(text.length > 200);
  for (const secret of ['SECRET1', 'SECRET2', 'TOKEN-9', 'hanako', 'PASSWORD-7', '/media', 'video-links', '127.0.0.1:']) assert.equal(text.includes(secret), false, secret);
});

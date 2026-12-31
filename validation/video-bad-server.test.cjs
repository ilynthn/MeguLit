// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 用户自己填的地址，对方是坏的（validation/helpers/bad-http-server.cjs）：媒体服务器的登录、列表、详情、封面、字幕、播放，
   视频服务，WebDAV，M3U 列表，粘贴的链接和 m3u8，字幕链接。每一种都要在限定时间里停下、给一句看得懂的话、不卡住线程，内存涨幅写成数字。
   服务器在另一个进程里，量到的内存只有这一侧的。 */
const http = require('node:http'), { fork } = require('node:child_process');

/* 坏的那一头。/jf/<哪里坏>/<怎么坏>/… 是一台登录正常、只有一处坏的媒体服务器；/late/<怎么坏>/… 第一次给好的视频，之后就坏；/bad/<怎么坏> 一开始就坏 */
const WAYS = {
  endless: '/json/endless?every=0', slow: '/slow?bps=4&bytes=1000000', bomb: '/gzip/bomb?mb=4096', list: '/list?per=10000', image: '/image.png?mb=20', playlist: '/playlist.m3u8?lines=100000',
  loop: '/redirect/loop', lan: '/redirect/private?to=loopback', metadata: '/redirect/private?to=decimal', drop: '/drop', short: '/lie?claim=1000&send=500', long: '/lie?claim=100&send=1000',
  ignore: '/range?mode=ignore&size=4194304', shift: '/range?mode=shift&size=4194304', header: '/range?mode=header&size=4194304', overlong: '/range?mode=overlong&size=4194304', refuse: '/range?mode=refuse&size=4194304', garbage: '/range?mode=garbage&size=4194304'
};
if (process.argv[2] === 'serve') {
  const { sample } = require('../tools/video-sample.cjs'), { start } = require('./helpers/bad-http-server.cjs');
  const film = sample({ seconds: 12, tracks: [{ language: 'ja', name: '日本語', pitch: 600 }] }).mkv([{ language: 'ja', name: '日本語', lines: [{ start: 1, end: 3, text: 'はい' }] }], { indexed: true });
  void start().then(bad => {
    const seen = new Map(), send = (res, data) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    const good = (req, res) => {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), from = range ? Number(range[1]) : 0, to = Math.min(film.length - 1, range?.[2] ? Number(range[2]) : Infinity);
      if (from >= film.length) { res.writeHead(416); res.end(); return; }
      res.writeHead(range ? 206 : 200, { 'Content-Length': to - from + 1, ...(range ? { 'Content-Range': `bytes ${from}-${to}/${film.length}` } : {}) }); res.end(film.subarray(from, to + 1));
    };
    const server = http.createServer((req, res) => {
      const [, door, ...rest] = req.url.split('?')[0].split('/'), turn = way => { req.url = WAYS[way]; req.resume(); bad.server.emit('request', req, res); };
      if (door === 'private') { req.url = '/redirect/private?to=' + rest[0]; bad.server.emit('request', req, res); return; }
      if (door === 'bad') return turn(rest[0]);
      if (door === 'late') { const n = (seen.get(req.url) || 0) + 1; seen.set(req.url, n); return n === 1 ? good(req, res) : turn(rest[0]); }
      /* 认格式的时候好好的，播放器来要画面才坏 */
      if (door === 'after') return /^bytes=\d+-$/.test(req.headers.range || '') ? turn(rest[0]) : good(req, res);
      if (door === 'film') return good(req, res);
      /* WebDAV：/dav/<哪里坏>/<怎么坏>/；M3U：/m3u/<怎么坏>，列表是好的，里面的视频和图坏 */
      if (door === 'dav') {
        const [where, way, name = ''] = rest, at = req.method === 'PROPFIND' ? 'list' : /srt$/.test(name) ? 'subtitle' : 'film';
        if (at === where && !(at === 'list' && !seen.has(req.url) && seen.set(req.url, 1))) return turn(way);
        req.resume(); if (at === 'film') return good(req, res);
        const one = (href, dir) => `<D:response><D:href>${href}</D:href><D:propstat><D:prop><D:resourcetype>${dir ? '<D:collection/>' : ''}</D:resourcetype></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
        res.writeHead(207); return res.end(`<D:multistatus xmlns:D="DAV:">${one(req.url, 1)}${one(req.url + 'a.mkv', 0)}${one(req.url + 'a.ja.srt', 0)}</D:multistatus>`);
      }
      if (door === 'm3u') return res.end(`#EXTM3U\n#EXTINF:-1 tvg-logo="/bad/${rest[0]}",映画\n/bad/${rest[0]}\n`);
      /* 说好只剩几百字节，给起来没完 */
      if (door === 'flood') { if (!/^bytes=\d+-$/.test(req.headers.range || '')) return good(req, res); res.writeHead(206, { 'Content-Range': `bytes ${/\d+/.exec(req.headers.range)}-${film.length - 1}/${film.length}` }); const more = () => { while (!res.destroyed && res.write(Buffer.alloc(262144, 7))); }; res.on('drain', more); return more(); }
      if (door !== 'jf') return turn(rest[0]);
      const [where, way, ...tail] = rest, path = tail.join('/'), at = /AuthenticateByName/.test(path) ? 'login' : /Resume$/.test(path) ? 'resume' : /Images/.test(path) ? 'image' : /Stream\.srt$/.test(path) ? 'subtitle' : /PlaybackInfo/.test(path) ? 'play' : /\/stream$/.test(path) ? 'film' : /Items\/./.test(path) ? 'work' : 'list';
      if (at === where) return way === 'huge' ? send(res, { Items: Array.from({ length: 100000 }, (_, id) => ({ Id: 'n' + id, Type: 'Movie', Name: 'n' + id })), TotalRecordCount: 100000 }) : turn(way);
      req.resume();
      if (at === 'login') return send(res, { AccessToken: 'T', User: { Id: 'u' } });
      if (at === 'work') return send(res, { Id: 'm', Type: 'Movie', Name: '映画', ImageTags: { Primary: 'x' } });
      if (at === 'play') return send(res, { PlaySessionId: 'p', MediaSources: [{ Id: 'm', SupportsDirectPlay: true, Container: 'mkv', MediaStreams: [{ Type: 'Subtitle', IsExternal: true, Index: 3, Language: 'jpn', IsTextSubtitleStream: true }] }] });
      if (at === 'film') return good(req, res);
      send(res, { Items: [] });
    });
    server.listen(0, '127.0.0.1', () => process.send(server.address().port));
  });
  process.on('disconnect', () => process.exit(0));
} else {
  const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), { monitorEventLoopDelay } = require('node:perf_hooks');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { pathToFileURL } = require('node:url');
  const { openStore } = require('../services/store.cjs'), { measure, line } = require('./helpers/memory-meter.cjs'), core = require('../services/video/core.cjs'), { pace } = require('../services/video/guard.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-bad-')), db = openStore(root), MB = 2 ** 20;
  const crypt = (action, text) => action === 'seal' ? 'locked:' + Buffer.from(text).toString('hex') : Buffer.from(text.slice(7), 'hex').toString();
  const ask = (action, params = {}) => core.dispatch({ action, ...params }, { db, root, crypt, fetcher: async () => { throw Error('offline'); } });
  let child, home, say;
  before(async () => {
    ({ videoError: say } = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'video-i18n.js'))));
    child = fork(__filename, ['serve'], { windowsHide: true, execArgv: [] });
    home = 'http://127.0.0.1:' + await new Promise(done => child.once('message', done));
  });
  after(() => { core.stop(root); child?.kill(); db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });

  const login = async (where, way) => ({ source: 'server', retry: true, connection: (await ask('video_servers', { operation: 'connect', protocol: 'jellyfin', address: `${home}/jf/${where}/${way}`, username: where + way, password: 'b', allowHttp: true })).id });
  const dav = async (where, way) => ({ retry: true, connection: (await ask('video_servers', { operation: 'connect', protocol: 'video-dav', address: `${home}/dav/${where}/${way}/` })).id });
  const m3u = async way => { const { id: connection } = await ask('video_servers', { operation: 'connect', protocol: 'video-list', address: `${home}/m3u/${way}` }); return { connection, one: (await ask('video_browse', { connection })).items[0] }; };
  const watch = async id => { const { episodes: [one] } = await ask('video_detail', { id }), play = await ask('video_play', { id, episode: one.id }); return { play, episode: one.id }; };
  /* 播放器来拿画面：内容不对的浏览器读一段就认出来了，这里最多读 4 MB */
  const pull = async play => {
    const answer = await fetch(play.source.url, { headers: { Range: 'bytes=0-' } }).catch(() => null); let size = 0;
    try { for await (const chunk of answer.body) { size += chunk.length; if (size > 4 * MB) break; } } catch { /* 断了：原因在下面问 */ }
    const { problem } = await ask('video_problem', { ticket: play.source.ticket });
    if (problem) throw Error(problem); return size;
  };
  /* 每一处入口怎么走一遍 */
  const DOORS = {
    '登录媒体服务器': way => login('login', way),
    '服务器的列表': async way => ask('video_browse', { ...await login('list', way), parent: 'x' }),
    '服务器的接着看': async way => { const { connection } = await login('resume', way); try { return await ask('video_resume'); } finally { await ask('video_servers', { operation: 'remove', id: connection }); } },
    '服务器的作品': async way => ask('video_add', { ...await login('work', way), id: 'm' }),
    '服务器的封面': async way => ask('video_picture', { ...await login('image', way), id: 'm' }),
    '服务器给播放地址': async way => watch((await ask('video_add', { ...await login('play', way), id: 'm' })).id),
    '服务器的画面': async way => pull((await watch((await ask('video_add', { ...await login('film', way), id: 'm' })).id)).play),
    '服务器的字幕': async way => { const { play } = await watch((await ask('video_add', { ...await login('subtitle', way), id: 'm' })).id); await ask('video_subtitle', { session: play.session, role: 'study', subtitle: 'x0' }); },
    '视频服务': way => ask('video_servers', { operation: 'connect', protocol: 'video-service', address: `${home}/service/${way}/` }),
    'WebDAV 的连接': way => ask('video_servers', { operation: 'connect', protocol: 'video-dav', address: `${home}/bad/${way}/` }),
    'WebDAV 的目录': async way => ask('video_browse', { ...await dav('list', way), retry: true }),
    'WebDAV 的画面': async way => { const from = await dav('film', way); return pull((await watch((await ask('video_add', { ...from, id: 'a.mkv' })).id)).play); },
    'WebDAV 的字幕': async way => { const from = await dav('subtitle', way), { play } = await watch((await ask('video_add', { ...from, id: 'a.mkv' })).id); await ask('video_subtitle', { session: play.session, role: 'study', subtitle: 'x0' }); },
    'M3U 列表': way => ask('video_servers', { operation: 'connect', protocol: 'video-list', address: `${home}/bad/${way}` }),
    'M3U 里的画面': async way => { const { connection, one } = await m3u(way); return pull((await watch((await ask('video_add', { connection, id: one.id })).id)).play); },
    'M3U 里的图': async way => { const { connection, one } = await m3u(way); return ask('video_picture', { connection, id: one.id, retry: true }); },
    '粘贴的链接': async way => pull((await watch((await ask('video_open_link', { url: `${home}/bad/${way}` })).id)).play),
    '放到一半变坏的链接': async way => pull((await watch((await ask('video_open_link', { url: `${home}/late/${way}` })).id)).play),
    '播放器来要画面时才坏的链接': async way => pull((await watch((await ask('video_open_link', { url: `${home}/after/${way}` })).id)).play),
    '字幕链接': async way => { const { play } = await watch((await ask('video_open_link', { url: home + '/film' })).id); await ask('video_subtitle', { session: play.session, url: `${home}/bad/${way}` }); }
  };
  /* 说的话要在表里，不能落到「出错了」那一句 */
  const plain = code => { for (const locale of ['zh', 'en', 'ja']) if (say(code, locale) === say('', locale)) return false; return /^VIDEO_[A-Z_]+$/.test(code); };
  async function walk(door, way) {
    const lag = monitorEventLoopDelay({ resolution: 5 }); let said = '';
    lag.enable();
    const memory = await measure(() => DOORS[door](way).catch(error => { said = error.message; }));
    lag.disable();
    return { door, way, said, seconds: memory.ms / 1000, grown: (memory.peak - memory.before) / MB, lag: lag.max / 1e6, memory };
  }
  const row = one => `${one.door} ${one.way}：${one.seconds.toFixed(1)} 秒，线程最长停 ${Math.round(one.lag)} 毫秒，内存峰值涨 ${one.grown.toFixed(1)} MB，${one.said ? say(one.said, 'zh') : '照常'}（${one.said || '-'}）`;
  const check = (one, limit) => {
    assert.ok(!one.said || plain(one.said), row(one)); assert.ok(one.seconds < limit, row(one));
  };

  /* MEGULIT_REAL_WAIT=1 时按真实时限走一遍（约四分钟） */
  const scale = process.env.MEGULIT_REAL_WAIT ? 1 : 0.05;
  test('慢得没有头的：每一处都到时间就停', { timeout: scale === 1 ? 400000 : 60000 }, async t => {
    const all = []; pace.scale = scale; t.after(() => { pace.scale = 1; });
    /* 各处互不相干，一起等；同时只放一集，所以要播放的一条条来 */
    const together = ['登录媒体服务器', '服务器的列表', '服务器的作品', '服务器的封面', '视频服务', 'WebDAV 的连接', 'WebDAV 的目录', 'M3U 列表', 'M3U 里的图'];
    all.push(...await Promise.all(together.map(door => walk(door, 'slow'))));
    for (const door of Object.keys(DOORS).filter(one => !together.includes(one))) all.push(await walk(door, 'slow'));
    for (const one of all) t.diagnostic(row(one));
    for (const one of all) check(one, 35 * scale + 2);
    assert.deepEqual(all.filter(one => !one.said).map(one => one.door).sort(), ['服务器的封面', '服务器的接着看'].sort(), '没有封面、没有接着看不算出错，别的都要说一声');
  });
  test('播放器停着不读不算对方慢，也不往内存里堆；清单和索引说好多大就收多大', { timeout: 60000 }, async t => {
    pace.scale = 0.01; t.after(() => { pace.scale = 1; });
    const { play } = await watch((await ask('video_open_link', { url: home + '/flood' })).id), answer = await fetch(play.source.url, { headers: { Range: 'bytes=0-' } }), reader = answer.body.getReader();
    await reader.read();
    const memory = await measure(() => new Promise(done => setTimeout(done, 1500))), grown = (memory.peak - memory.before) / MB;
    t.diagnostic('停着 1.5 秒（时限 0.3 秒）：' + line(memory));
    assert.equal((await ask('video_problem', { ticket: play.source.ticket })).problem, ''); assert.equal((await reader.read()).done, false);
    assert.ok(grown < 60, grown + ' MB'); await reader.cancel();
  });
  test('外站的链接跳进本机和局域网，一律不跟；自己填的局域网地址照常', async t => {
    const dns = require('node:dns/promises'), { PRIVATE_TARGETS } = require('./helpers/bad-http-server.cjs'), { port } = new URL(home), request = http.request, asked = [];
    /* far.test 查出来是外网地址，真正连的是本机的坏服务器 */
    t.mock.method(dns, 'lookup', async host => { assert.equal(host, 'far.test'); return [{ address: '203.0.113.9', family: 4 }]; });
    t.mock.method(http, 'request', (url, options, done) => { asked.push(url.hostname); return request(url, url.hostname === 'far.test' ? { ...options, lookup: (_, o, back) => o.all ? back(null, [{ address: '127.0.0.1', family: 4 }]) : back(null, '127.0.0.1', 4) } : options, done); });
    for (const to of Object.keys(PRIVATE_TARGETS)) {
      const url = `http://far.test:${port}/private/${to}`;
      await assert.rejects(ask('video_open_link', { url }), /VIDEO_LINK_REFUSED/, to);
    }
    assert.deepEqual([...new Set(asked)], ['far.test'], '内网那一头一次都没连');
    assert.ok((await ask('video_open_link', { url: home + '/film' })).id);
  });
  for (const door of Object.keys(DOORS)) test('坏服务器：' + door, { timeout: 120000 }, async t => {
    const all = [];
    for (const way of [...Object.keys(WAYS).filter(one => one !== 'slow'), ...(['服务器的列表', '服务器的接着看'].includes(door) ? ['huge'] : [])]) { all.push(await walk(door, way)); t.diagnostic(row(all.at(-1))); }
    assert.equal((await fetch(home + '/film')).status, 200, '坏服务器自己得还在');
    for (const one of all) { check(one, 35); assert.ok(one.grown < 200, row(one)); assert.ok(one.lag < 1000, row(one)); }
  });
}

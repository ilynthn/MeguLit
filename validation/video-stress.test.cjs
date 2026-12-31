// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 看影视连着折腾：反复开关、来源一半是坏的、播到一半就走。内存不涨、连接不留、外部程序不留。整个文件不到一分钟，只连本机。 */
const { test, after } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), { spawn, execFileSync } = require('node:child_process');
const { openStore } = require('../services/store.cjs'), { sample } = require('../tools/video-sample.cjs'), core = require('../services/video/core.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-stress-')), db = openStore(root), open = new Set();
const crypt = (action, text) => action === 'seal' ? 'locked:' + Buffer.from(text).toString('hex') : Buffer.from(text.slice(7), 'hex').toString();
const ask = (action, params = {}) => core.dispatch({ action, ...params }, { db, root, crypt, fetcher: async () => { throw Error('offline'); } });
const pause = ms => new Promise(done => setTimeout(done, ms)), MB = 2 ** 20;
let server;
after(async () => { core.stop(root); server?.closeAllConnections(); server?.close(); db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });

test('开关一百次，一半来源是坏的：内存、连接都收得回来', { timeout: 110000 }, async t => {
  const film = sample({ seconds: 12, tracks: [{ language: 'ja', name: '日本語', pitch: 600 }] }).mkv([{ language: 'ja', name: '日本語', lines: [{ start: 1, end: 3, text: 'はい' }] }]);
  server = http.createServer((req, res) => {
    if (req.url.startsWith('/flood')) { res.writeHead(200, { 'Content-Type': 'video/x-matroska' }); const more = () => { while (!res.destroyed && res.write(Buffer.alloc(262144, 7))); }; res.on('drain', more); more(); return; }
    if (req.url.startsWith('/cut')) { res.writeHead(206, { 'Content-Range': `bytes 0-${film.length - 1}/${film.length}`, 'Content-Length': film.length }); res.write(film.subarray(0, 5000)); setTimeout(() => res.destroy(), 20); return; }
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = range ? Number(range[1]) : 0, end = Math.min(film.length - 1, range?.[2] ? Number(range[2]) : Infinity);
    res.writeHead(range ? 206 : 200, { 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${film.length}` } : {}) });
    res.end(film.subarray(start, end + 1));
  });
  server.on('connection', socket => { open.add(socket); socket.once('close', () => open.delete(socket)); });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const home = 'http://127.0.0.1:' + server.address().port;
  let last = null, played = 0, refused = 0;
  const round = async at => {
    const kind = ['/film', '/flood', '/film', '/cut'][at % 4];
    try {
      const { id } = await ask('video_open_link', { url: `${home}${kind}?n=${at % 8}` });
      const play = await ask('video_play', { id, episode: (await ask('video_detail', { id })).episodes[0].id, can: {} });
      /* 读一点就走，播放器换片时就是这样 */
      const cut = new AbortController(), res = await fetch(play.source.url, { signal: cut.signal, headers: { Range: 'bytes=0-' } });
      await res.body?.getReader().read(); cut.abort();
      if (last && at % 3) await ask('video_stop', { session: last });
      last = play.session; played++;
    } catch (error) { assert.match(error.message, /^VIDEO_[A-Z_]+$/, String(error.stack)); refused++; }
  };
  for (let at = 0; at < 20; at++) await round(at);
  global.gc?.(); const before = process.memoryUsage();
  let most = 0;
  for (let at = 20; at < 120; at++) { await round(at); most = Math.max(most, process.memoryUsage().rss); }
  if (last) await ask('video_stop', { session: last });
  for (let at = 0; at < 50 && open.size > 4; at++) await pause(100);
  global.gc?.(); const now = process.memoryUsage(), grown = (now.heapUsed + now.external - before.heapUsed - before.external) / MB;
  t.diagnostic(`放起来 ${played} 次，挡下 ${refused} 次；内存峰值 ${Math.round(most / MB)} MB，前后差 ${grown.toFixed(1)} MB，剩 ${open.size} 条连接`);
  assert.ok(played >= 50 && refused >= 40, `${played}/${refused}`);
  assert.ok(open.size <= 4, '留下的连接：' + open.size);
  assert.ok(grown < 60 && most / MB < 700, `${grown} ${most / MB}`);
});

test('服务突然没了，它起的外部程序也没了', { skip: (process.platform !== 'win32' || !fs.existsSync(path.join(__dirname, '..', 'native', 'JobRun.exe'))) && '要有 JobRun', timeout: 30000 }, async () => {
  const mark = 'MEGULIT-VIDEO-CRASH-' + process.pid, tool = path.join(root, 'tool.cjs');
  fs.writeFileSync(tool, 'setInterval(()=>{},1000)');
  const left = () => Number(execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "name='node.exe'" | Where-Object { $_.CommandLine -match 'tool.cjs ${mark}' }).Count`], { windowsHide: true, encoding: 'utf8' }));
  const service = spawn(process.execPath, ['-e', `require(${JSON.stringify(path.join(__dirname, '..', 'services', 'video', 'contained.cjs'))}).start(process.execPath,[${JSON.stringify(tool)},${JSON.stringify(mark)}],{memory:300,stdio:'ignore'});setInterval(()=>{},1000)`], { windowsHide: true, stdio: 'ignore' });
  try {
    for (let at = 0; at < 20 && !left(); at++) await pause(200);
    assert.ok(left() > 0, '外部程序起来了');
    service.kill('SIGKILL');
    for (let at = 0; at < 10 && left(); at++) await pause(300);
    assert.equal(left(), 0);
  } finally { service.kill('SIGKILL'); }
});

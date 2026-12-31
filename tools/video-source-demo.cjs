// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「本地视频服务」协议（docs/video-source.md）的最小示例：一部两集的示例作品，画面、声音、字幕都是启动时当场生成的（video-sample.cjs），
   不读任何文件，也不连任何地方。照着换掉 WORKS 那一段，就是你自己的服务。
   用法：node tools/video-source-demo.cjs [端口]，然后在 MeguLit 里填它打印出来的地址。只听本机。 */
const http = require('node:http');
const { sample, srt } = require('./video-sample.cjs');

function works() {
  const lines = ['おはようございます。', '今日はいい天気ですね。', '一緒に散歩に行きませんか。', '駅の前で待っています。', 'また明日会いましょう。'];
  const translated = ['早上好。', '今天天气真好。', '要不要一起去散步？', '我在车站前面等你。', '明天再见。'];
  const timed = list => srt(list.map((text, at) => ({ start: 1 + at * 4, end: 4 + at * 4, text })));
  const episode = (id, title, pitch) => { const made = sample({ seconds: 22, tracks: [{ language: 'ja', pitch }] }); return { id, title, mp4: made.mp4(), hls: made.hls(), ja: timed(lines), zh: timed(translated) }; };
  return [{ id: 'sample', title: 'サンプル映像', summary: '启动时生成的示例。', year: '2026', episodes: [episode('1', '第1話', 440), episode('2', '第2話', 550)] }];
}

function create(WORKS = works()) {
  const json = (res, data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  /* 拖动进度靠 Range：只回要的那一段 */
  const send = (req, res, type, data) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''), start = range ? Number(range[1]) : 0, end = Math.min(data.length - 1, range?.[2] ? Number(range[2]) : Infinity);
    if (start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + data.length }); res.end(); return; }
    res.writeHead(range ? 206 : 200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}) });
    res.end(req.method === 'HEAD' ? undefined : data.subarray(start, end + 1));
  };
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost'), query = name => url.searchParams.get(name) || '';
    const find = (work, episode) => WORKS.find(one => one.id === work)?.episodes.find(one => one.id === episode);
    if (url.pathname === '/manifest') return json(res, { protocol: 'megulit-video', version: 1, name: 'MeguLit 示例视频服务' });
    if (url.pathname === '/search') {
      const all = WORKS.filter(one => one.title.includes(query('q'))), from = Number(query('cursor')) || 0, page = all.slice(from, from + 20);
      return json(res, { items: page.map(({ id, title, year }) => ({ id, title, year })), next: from + 20 < all.length ? String(from + 20) : null });
    }
    if (url.pathname === '/work') {
      const work = WORKS.find(one => one.id === query('id'));
      return work ? json(res, { title: work.title, summary: work.summary, year: work.year, episodes: work.episodes.map(({ id, title }) => ({ id, title })) }) : json(res, { error: 'not found' }, 404);
    }
    if (url.pathname === '/play') {
      const at = `media/${encodeURIComponent(query('work'))}/${encodeURIComponent(query('episode'))}/`;
      if (!find(query('work'), query('episode'))) return json(res, { error: 'not found' }, 404);
      return json(res, { streams: [{ url: at + 'video.mp4', type: 'mp4', label: 'MP4' }, { url: at + 'index.m3u8', type: 'hls', label: 'HLS' }],
        subtitles: [{ url: at + 'ja.srt', language: 'ja', label: '日本語' }, { url: at + 'zh.srt', language: 'zh', label: '中文' }] });
    }
    const media = /^\/media\/([^/]+)\/([^/]+)\/([\w.]+)$/.exec(url.pathname), one = media && find(decodeURIComponent(media[1]), decodeURIComponent(media[2]));
    if (one && media[3] === 'video.mp4') return send(req, res, 'video/mp4', one.mp4);
    if (one && ['ja.srt', 'zh.srt'].includes(media[3])) return send(req, res, 'text/plain; charset=utf-8', Buffer.from(one[media[3].slice(0, 2)]));
    if (one && Object.hasOwn(one.hls, media[3])) return send(req, res, media[3].endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp4', one.hls[media[3]]);
    json(res, { error: 'not found' }, 404);
  });
}

if (require.main === module) {
  const server = create();
  server.listen(Number(process.argv[2]) || 8765, '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/`));
}
module.exports = { create };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 播放页的 <video> 从这里取画面：只听 127.0.0.1，地址里带一段每次启动都换的随机口令，只放行刚才点开的那一集。
   本地文件按 Range 读；别的来源的流原样转过来（令牌留在这一侧），HLS 清单里的地址逐条换成本口的编号，
   清单里写到别的来源的地址不放行。做卡用的原声和截图也从这里交进来（太大，走不了服务的单行请求）。 */
const http = require('node:http'), fs = require('node:fs'), crypto = require('node:crypto');
const { pipeline, Transform } = require('node:stream');
const convert = require('./media/convert.cjs'), { plain, wait } = require('./guard.cjs');

const PLAYLIST_BYTES = 4 * 1024 * 1024, CLIP_BYTES = 6 * 1024 * 1024, CLIPS = 8, TICKETS = 12, PARTS = 40000;
/* 登记过的地址一共多少字：直播清单每次刷新都可以换一批很长的新地址，只数条数的话一张票能攒下几百 MB */
const PART_TEXT = 16 * 1024 * 1024;
/* 播放器等着要、对方却半天只挤出这么一点：当断线处理。清单要在这段时间里给完 */
const STALL = 30000, TRICKLE = 16 * 1024;
const token = () => crypto.randomBytes(24).toString('hex');

/* 转手的时候做两件小事：改掉选音轨要改的那几个字节，把经过的字节给字幕那一侧看一眼 */
function passing(ticket, start) {
  if (!ticket.patches?.length && !ticket.tap) return null;
  const tap = ticket.tap?.(start);
  let at = start;
  const end = () => { try { tap?.end(); } catch { /* 同上 */ } };
  return new Transform({ flush(done) { end(); done(); }, destroy(error, done) { end(); done(error); }, transform(chunk, _, done) {
    const hits = (ticket.patches || []).filter(one => one.offset >= at && one.offset < at + chunk.length);
    if (hits.length) { chunk = Buffer.from(chunk); for (const one of hits) chunk[one.offset - at] = one.byte; }
    try { tap?.push(chunk); } catch { /* 字幕读坏了不影响画面 */ }
    at += chunk.length; done(null, chunk);
  } });
}

/* 只在播放器真的在等的时候算：暂停、缓冲够了的时候它不读，不算对方慢 */
function watched(body, res, every, stalled) {
  let got = 0, held = false;
  body.on('data', chunk => { got += chunk.length; });
  const free = () => { got = 0; held = true; };
  res.on('drain', free);
  const timer = setInterval(() => { if (!res.writableNeedDrain && !held && got < TRICKLE) { stop(); stalled(); } got = 0; held = false; }, every);
  const stop = () => { clearInterval(timer); res.off('drain', free); };
  body.once('end', stop); body.once('close', stop); res.once('close', stop);
}

class Gateway {
  constructor() { this.secret = token(); this.tickets = new Map(); this.clips = new Map(); }

  async start() {
    this.starting ??= new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => { this.answer(req, res).catch(() => { if (!res.headersSent) res.writeHead(502); res.end(); }); });
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => { this.server = server; this.host = '127.0.0.1:' + server.address().port; server.unref(); resolve(); });
    });
    this.starting.catch(() => { this.starting = null; });
    await this.starting;
    return this;
  }
  get base() { return `http://${this.host}/${this.secret}`; }
  stop() { for (const id of [...this.tickets.keys()]) this.close(id); this.server?.closeAllConnections?.(); this.server?.close(); this.server = null; this.starting = null; }

  /* stream: { kind: 'file' | 'hls', type, file } 或 { kind, type, client, href }；{ kind: 'convert', program, input, audio, copy } 由 ffmpeg 边转边给。
     patches、tap 见 passing() */
  open(stream, release = null) {
    const id = token().slice(0, 24);
    this.tickets.set(id, { ...stream, id, release, parts: stream.parts ? [...stream.parts] : stream.client ? [{ href: stream.href, playlist: stream.kind === 'hls' }] : [], known: new Map(), problem: '' });
    while (this.tickets.size > TICKETS) this.close(this.tickets.keys().next().value);
    return { ticket: id, url: `${this.base}/${id}/${stream.kind === 'convert' ? 's' : '0'}`, kind: stream.kind, type: stream.type };
  }
  close(id) { const ticket = this.tickets.get(id); if (!ticket) return; this.tickets.delete(id); ticket.child?.kill(); void ticket.release?.(); }
  problem(id) { return this.tickets.get(id)?.problem || ''; }

  async answer(req, res) {
    /* 别的网站把自己的域名指到 127.0.0.1 也进不来 */
    const parts = String(req.url).split('?')[0].split('/').slice(1);
    if (req.headers.host !== this.host || parts[0] !== this.secret) { res.writeHead(404); res.end(); return; }
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Headers': 'range,content-type', 'Access-Control-Allow-Methods': 'GET,HEAD,POST', 'Access-Control-Allow-Private-Network': 'true' }); res.end(); return;
    }
    res.setHeader('Access-Control-Expose-Headers', 'content-length,content-range,accept-ranges');
    if (parts[1] === 'clip' && req.method === 'POST') return this.takeClip(req, res, parts[2]);
    const ticket = this.tickets.get(parts[1]), index = Number(parts[2]);
    if (ticket?.kind === 'convert' && req.method === 'GET' && parts[2] === 's' && /^\d{1,9}$/.test(parts[3] || '')) return this.converted(req, res, ticket, Number(parts[3]) / 1000);
    if (!ticket || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404); res.end(); return; }
    if (ticket.file) return this.file(req, res, ticket);
    const part = ticket.parts[index];
    if (!part) { res.writeHead(404); res.end(); return; }
    return part.make ? this.written(req, res, ticket, part) : this.remote(req, res, ticket, part);
  }

  /* 现写的清单（画面和声音分开的网页视频，media/pieces.cjs）：里面的原地址登记成本口的编号 */
  async written(req, res, ticket, part) {
    try {
      part.text ??= await part.make(href => this.local(ticket, href, false));
      res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': Buffer.byteLength(part.text) });
      res.end(req.method === 'HEAD' ? undefined : part.text);
    } catch (error) { ticket.problem = /^VIDEO_/.test(error?.message) ? error.message : 'VIDEO_STREAM_OFFLINE'; if (!res.headersSent) res.writeHead(502); res.end(); }
  }
  local(ticket, url, playlist) {
    if (!ticket.known.has(url)) {
      ticket.text = (ticket.text || 0) + url.length;
      if (ticket.parts.length >= PARTS || ticket.text > PART_TEXT) throw Error('VIDEO_STREAM_SIZE');
      ticket.known.set(url, ticket.parts.length); ticket.parts.push({ href: url, playlist });
    }
    return `${this.base}/${ticket.id}/${ticket.known.get(url)}`;
  }

  file(req, res, ticket) {
    const info = fs.statSync(ticket.file, { throwIfNoEntry: false });
    if (!info?.isFile()) { ticket.problem = 'VIDEO_FILE_MISSING'; res.writeHead(404); res.end(); return; }
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''), size = info.size;
    let start = 0, end = size - 1;
    if (range && (range[1] || range[2])) {
      if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); } else start = Math.max(0, size - Number(range[2]));
      if (start > end) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); res.end(); return; }
    }
    res.writeHead(range ? 206 : 200, { 'Content-Type': ticket.type, 'Accept-Ranges': 'bytes', 'Content-Length': Math.max(0, end - start + 1), ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) });
    if (req.method === 'HEAD' || !size) { res.end(); return; }
    pipeline([fs.createReadStream(ticket.file, { start, end }), passing(ticket, start), res].filter(Boolean), () => {});
  }

  /* 一次只留一个 ffmpeg：拖动时上一个随连接断开而结束。浏览器缓冲够了就不再读，管道满了 ffmpeg 自己停下来等 */
  converted(req, res, ticket, start) {
    ticket.child?.kill();
    const child = ticket.child = convert.run(ticket.program, { input: ticket.input, audio: ticket.audio, copy: ticket.copy, start });
    let sent = false;
    child.on('error', () => { ticket.problem = 'VIDEO_CONVERT_FAILED'; if (!res.headersSent) res.writeHead(502); res.end(); });
    child.stdout.once('data', () => { sent = true; });
    child.on('close', code => { if (code && !sent && child === ticket.child) ticket.problem ||= 'VIDEO_CONVERT_FAILED'; });
    res.on('close', () => child.kill());
    res.writeHead(200, { 'Content-Type': 'video/mp4' });
    pipeline(child.stdout, res, () => {});
  }

  async remote(req, res, ticket, part) {
    /* 已经断定对方不动了：播放器自己的重试不再各等一遍 */
    if (ticket.stalls >= (ticket.kind === 'file' ? 1 : 3)) { res.writeHead(502); res.end(); return; }
    const abort = new AbortController(), late = part.playlist ? AbortSignal.timeout(wait(STALL)) : null;
    res.on('close', () => abort.abort());
    let answer;
    try {
      const from = ticket.index && req.method === 'GET' && Number(/^bytes=(\d+)-$/.exec(req.headers.range || '')?.[1]), held = from >= ticket.index?.at && await ticket.index.ready;
      if (held && from < held.size) { if (!abort.signal.aborted) { res.writeHead(206, { 'Content-Type': ticket.type, 'Accept-Ranges': 'bytes', 'Content-Length': held.size - from, 'Content-Range': `bytes ${from}-${held.size - 1}/${held.size}` }); res.end(held.data.subarray(from - ticket.index.at)); } return; }
      answer = await ticket.client.stream(part.href, { headers: { Accept: '*/*', ...(!part.playlist && req.headers.range ? { Range: req.headers.range } : {}) }, signal: late ? AbortSignal.any([abort.signal, late]) : abort.signal });
      if (![200, 206, 416].includes(answer.status)) throw Error(ticket.client.refused?.(answer.status) || 'VIDEO_STREAM_REFUSED');
      const type = String(answer.headers.get('content-type') || '').toLowerCase();
      if (!ticket.checked && /^text\/html|^application\/json/.test(type)) throw Error('VIDEO_STREAM_TYPE');
      if (part.playlist) { await this.playlist(req, res, ticket, part, answer); return; }
      /* 暂停时浏览器不再读，连接会一直闲着：这不是断线 */
      answer.body.socket?.setTimeout(0);
      const headers = { 'Content-Type': ticket.kind === 'file' ? ticket.type : /^(video|audio)\//.test(type) ? type : 'application/octet-stream' };
      for (const name of ['content-length', 'content-range', 'accept-ranges']) if (answer.headers.get(name)) headers[name] = answer.headers.get(name);
      res.writeHead(answer.status, headers);
      if (req.method === 'HEAD') { answer.body.destroy(); res.end(); return; }
      ticket.problem = '';
      /* 说好的没给完就断了 */
      answer.body.once('error', () => { if (!abort.signal.aborted) ticket.problem ||= 'VIDEO_STREAM_OFFLINE'; });
      const first = answer.status === 206 ? Number(/^bytes (\d+)-/.exec(answer.headers.get('content-range') || '')?.[1] ?? NaN) : 0;
      watched(answer.body, res, wait(STALL), () => { ticket.stalls = (ticket.stalls || 0) + 1; ticket.problem = 'VIDEO_SOURCE_SLOW'; answer.body.destroy(); res.destroy(); });
      pipeline([answer.body, answer.status !== 416 && Number.isFinite(first) ? passing(ticket, first) : null, res].filter(Boolean), () => {});
    } catch (error) {
      answer?.body.destroy();
      if (abort.signal.aborted) return;
      ticket.problem = late?.aborted ? 'VIDEO_SOURCE_SLOW' : plain(error).message;
      if (!res.headersSent) res.writeHead(502);
      res.end();
    }
  }

  async playlist(req, res, ticket, part, answer) {
    const chunks = []; let size = 0;
    for await (const chunk of answer.body) { size += chunk.length; if (size > PLAYLIST_BYTES) throw Error('VIDEO_STREAM_SIZE'); chunks.push(chunk); }
    const source = Buffer.concat(chunks).toString('utf8').replace(/^\ufeff/, '');
    if (!source.startsWith('#EXTM3U')) throw Error('VIDEO_STREAM_TYPE');
    const { sameOrigin } = require('../remote-connections.cjs'), whole = ticket.client.resolve || ((href, base) => sameOrigin(ticket.client.address, href, base).href);
    const local = (href, playlist) => this.local(ticket, whole(href, answer.url), playlist);
    let variant = false;
    const body = source.split(/\r?\n/).map(line => {
      if (line.startsWith('#')) {
        variant = line.startsWith('#EXT-X-STREAM-INF');
        const nested = /^#EXT-X-(MEDIA|I-FRAME-STREAM-INF|RENDITION-REPORT)/.test(line);
        return line.replace(/\bURI="([^"]+)"/g, (_, href) => `URI="${local(href, nested)}"`);
      }
      if (!line.trim()) return line;
      const out = local(line.trim(), variant); variant = false;
      return out;
    }).join('\n');
    res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': Buffer.byteLength(body) });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  /* 做卡的原声和截图。页面点词时定一个编号来登记，录好了交进来；正文前四个字节是截图长度，后面依次是截图（jpg）和原声（wav），都可以为空 */
  clip(id) {
    if (!/^[a-f0-9-]{36}$/.test(id) || this.clips.has(id)) throw Error('VIDEO_CLIP_INVALID');
    let done; const ready = new Promise(resolve => { done = resolve; });
    this.clips.set(id, { ready, done });
    while (this.clips.size > CLIPS) { const [old, one] = this.clips.entries().next().value; one.done(null); this.clips.delete(old); }
    return { url: `${this.base}/clip/${id}` };
  }
  async takeClip(req, res, id) {
    const clip = this.clips.get(id);
    if (!clip) { res.writeHead(404); res.end(); return; }
    const chunks = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > CLIP_BYTES) { clip.done(null); res.writeHead(413); res.end(); return; } chunks.push(chunk); }
    const body = Buffer.concat(chunks), length = body.length >= 4 ? body.readUInt32LE(0) : 0;
    const image = body.subarray(4, 4 + length), audio = body.subarray(4 + length);
    clip.done({ image: image[0] === 0xff && image[1] === 0xd8 ? image.toString('base64') : '', audio: audio.toString('latin1', 0, 4) === 'RIFF' ? audio.toString('base64') : '' });
    res.writeHead(204); res.end();
  }
  /* 录一句要一句话的时间；等不到就当没有，做卡照旧用合成语音 */
  async captured(id, wait = 20000) {
    const clip = this.clips.get(String(id || ''));
    if (!clip) return null;
    let timer;
    try { return await Promise.race([clip.ready, new Promise(resolve => { timer = setTimeout(resolve, wait, null); })]); } finally { clearTimeout(timer); }
  }
}

module.exports = { Gateway };

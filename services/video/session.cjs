// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 正在放的一集：认出里面有哪些音轨和字幕，挑好默认的，给页面一个能直接放的地址。
   最多三行字幕：study 是学习语言，能点读；assist 是用户的母语；third 是再多一种语言，页面要显示时才用到。学习语言跟着字幕走，用户换过的按作品记着。
   默认放学习语言的音轨；用户载入过的字幕优先，其次外挂的，再是内嵌的。
   内嵌字幕：本地文件一打开就跳着读完整条；链接只在放的时候从流过的字节里取，不另外下载。 */
const subtitles = require('./subtitles.cjs');
const { inspect, fileReader, remoteReader, remoteIndex } = require('./media/inspect.cjs');
const { SubtitleTap, scan, places, gather } = require('./media/matroska.cjs');
const convert = require('./media/convert.cjs');
const { tongue } = require('./languages.cjs');
const pieces = require('./media/pieces.cjs');
const { wait } = require('./guard.cjs');

const ROLES = ['study', 'assist', 'third'];
/* 母语是中文时繁简都算；繁体的排后面 */
/* 给用户看的语言名：中文分得出简繁的写清楚 */
const written = one => one.tongue !== 'zh' ? one.tongue : traditional(one) ? 'zh-Hant' : /\b(chs|sc|hans|simplified)\b|简/i.test((one.label || '') + ' ' + (one.language || '')) ? 'zh-Hans' : 'zh';
const traditional = one => /繁|\b(cht|tc|hant|traditional|zh-?(hant|tw|hk))\b/i.test((one.label || '') + ' ' + (one.language || ''));
const HEVC = /HEVC|^(hvc1|hev1|hevc)/i, AVC = /AVC|^(avc|h264)/i, AV1 = /AV1|^av01/i, OTHERS = /^(V_VP[89]|vp0[89])/;

/* 有分词和词典、能点读的语言（services/study-learning.cjs） */
const SPEAKS = new Set(require('../study-learning.cjs').supported);

class Session {
  constructor({ root, gateway, streams, external, saved, can, report, release, native = 'zh', wanted = '', usual = '', position = 0, keep, gap }) {
    Object.assign(this, { root, gateway, streams, can: can || {}, report, release, native, wanted, usual, study: '', other: '' });
    this.saved = saved; this.external = external.map((one, index) => ({ ...one, id: 'x' + index, tongue: tongue(one) }));
    this.embedded = []; this.lines = new Map(); this.pick = {}; this.version = 0; this.tickets = []; this.abort = new AbortController(); this.keep = keep; this.gap = gap; this.readings = new Map(); this.filled = new Set(); this.position = position;
  }
  async start() {
    const stream = this.streams[0];
    this.facts = { container: stream.kind === 'hls' ? 'hls' : '', audio: [], subtitles: [], duration: 0, patches: () => [] };
    /* mp3、flac 这些没有轨道可选，播放器直接放；m4b 是 mp4，照常读章节 */
    const plain = /^audio\/(?!mp4)/.test(stream.type || '') && stream.file;
    if (!plain && !['hls', 'pieces'].includes(stream.kind)) {
      const reader = this.reader = stream.file ? fileReader(stream.file) : remoteReader(stream.client, stream.href, this.abort.signal);
      this.facts = await inspect((offset, length) => reader.read(offset, length));
      this.seekable = reader.ranged?.() !== false;
      if (this.facts.container === 'hls') { stream.kind = 'hls'; stream.type = this.facts.type; }
    }
    /* 服务器自己能把内嵌字幕整条给出来时用它的（media-server.cjs），不再从画面里取一遍 */
    if (!this.external.some(one => one.embedded)) this.embedded = this.facts.subtitles.map(one => ({ ...one, track: one.id, id: 'e' + one.id, label: one.name || '', tongue: tongue(one) }));
    this.recall();
    if (this.facts.container === 'other' && convert.find(this.root)) await this.identify(stream);
    this.patience = Date.now() + wait(8000);
    await this.settle();
    if (this.late) void this.arrive().catch(() => {});
    /* 章节可能在文件最后：不等它，读到了随字幕一起给页面 */
    this.chapters = [];
    const marks = this.facts.chapters ? this.facts.chapters().then(list => { this.chapters = list; if (list.length) this.version++; }).catch(() => {}) : null;
    if (stream.file && this.embedded.some(one => one.text)) {
      this.reading = scan((offset, length) => this.reader.read(offset, length), this.facts.info, this.reader.size(), cue => this.take(cue), { signal: this.abort.signal }).catch(() => {}).finally(() => { this.version++; this.reader.close(); });
    } else if (stream.file) { await marks; await this.reader?.close(); }
    return this;
  }
  async identify(stream) {
    const input = this.through(stream), found = await convert.describe(convert.find(this.root), input);
    if (!found) throw Error('VIDEO_FORMAT_UNSUPPORTED');
    Object.assign(this.facts, found);
  }
  /* ffmpeg 也从本机这个口子里读，链接不出现在它的命令行里 */
  through(stream) {
    if (stream.file) return stream.file;
    const opened = this.gateway.open({ ...stream, checked: true }); this.tickets.push(opened.ticket);
    return opened.url;
  }

  async source({ stream: index = 0, audio } = {}) {
    const stream = this.streams[index];
    if (!stream) throw Error('VIDEO_STREAM_REFUSED');
    if (stream.kind === 'pieces') return this.opened(this.apart(stream), { audio: [], duration: 0 });
    if (stream.kind === 'hls') return this.opened({ ...stream, checked: true }, { audio: [], duration: 0 });
    const list = this.facts.audio, program = convert.find(this.root);
    const chosen = list.find(one => one.id === audio) || list.find(one => tongue(one) === (this.study || 'ja') && (one.plays || program)) || list.find(one => one.default && one.plays) || list.find(one => one.plays) || list[0];
    const codec = this.facts.video || '', copy = AVC.test(codec) ? 'h264' : HEVC.test(codec) && this.can.hevc ? 'hevc' : '';
    const drawn = !codec || copy || AV1.test(codec) && this.can.av1 || OTHERS.test(codec);
    const heard = !chosen || chosen.plays, facts = { audio: list, chosen: chosen?.id ?? null, duration: this.facts.duration };
    if (this.facts.container === 'other' || !drawn || !heard) {
      if (program) return this.opened({ kind: 'convert', type: 'video/mp4', program, input: this.through(stream), audio: Math.max(0, list.indexOf(chosen)), copy }, facts);
      if (!drawn || this.facts.container === 'other') throw Error(HEVC.test(codec) ? 'VIDEO_HEVC_UNSUPPORTED' : 'VIDEO_FORMAT_UNSUPPORTED');
      facts.silent = true;
    }
    const tap = !stream.file && this.embedded.some(one => one.text) ? aligned => new SubtitleTap(this.facts.info, cue => this.take(cue), { aligned }) : null;
    if (!stream.file && this.facts.info?.indexAt && this.seekable !== false) { this.index ??= remoteIndex(stream.client, stream.href, this.facts.info.indexAt, this.abort.signal); this.origin = stream; if (tap) void this.complete(); }
    return this.opened({ ...stream, type: this.facts.type || stream.type, checked: true, patches: chosen ? this.facts.patches(chosen.id) : [], tap, index: this.index }, facts);
  }
  /* 画面一条、声音每种语言一条，各自的清单等播放器来要的时候才写 */
  apart({ client, video, audio }) {
    const track = one => ({ make: address => pieces.playlist(client, one, address, AbortSignal.any([AbortSignal.timeout(20000), this.abort.signal])) });
    const parts = [{ make: async () => { const [picture, ...sounds] = [video, ...audio].map((one, index) => ({ ...one, url: (index + 1) + '' })); return pieces.master(picture, sounds); } }, track(video), ...audio.map(track)];
    return { kind: 'hls', type: 'application/vnd.apple.mpegurl', client, parts, checked: true };
  }
  opened(stream, facts) {
    const { ticket, url, kind, type } = this.gateway.open(stream);
    this.tickets.push(ticket);
    return { ticket, url, kind, type, seekable: this.seekable !== false, ...facts };
  }

  /* 链接里的内嵌字幕不等放到那里：索引写着每句在哪，把要显示的几条整条取回来。没有这种索引的照旧边放边长 */
  async complete() {
    if (this.filling || !this.index) return;
    this.filling = true;
    try {
      const found = await this.index.ready, { client, href } = this.origin, signal = this.abort.signal;
      const list = found ? this.places ??= places(found.data.subarray(this.facts.info.indexAt - this.index.at), this.facts.info) : [];
      const read = async (offset, length) => {
        const answer = await client.stream(href, { headers: { Accept: '*/*', Range: `bytes=${offset}-${offset + length - 1}` }, signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) }), chunks = []; let size = 0;
        if (answer.status !== 206) { answer.body.destroy(); throw Error([429, 503].includes(answer.status) ? 'VIDEO_LINK_BUSY' : 'VIDEO_STREAM_REFUSED'); }
        /* 读到自然结束，连接留给下一块用；给多了才断开 */
        for await (const chunk of answer.body) { chunks.push(chunk); size += chunk.length; if (size > length) { answer.body.destroy(); break; } }
        return Buffer.concat(chunks);
      };
      while (!signal.aborted) {
        const now = this.tracks(), wanted = new Set(ROLES.map(role => this.embedded.find(one => one.id === now[role]?.id && one.text)?.track).filter(track => track && !this.filled.has(track)));
        if (!wanted.size) break;
        for (const track of wanted) this.filled.add(track);
        const rows = list.filter(one => wanted.has(one.track));
        if (rows.length && await gather(read, rows, this.facts.info, cue => this.take(cue), { signal, from: this.position, gap: this.gap })) for (const track of wanted) this.keep?.('inside:' + track, this.print(track), [...this.lines.get(track) || []]);
      }
    } catch { /* 取不到整条的，照旧边放边取 */ } finally { this.filling = false; this.version++; }
  }
  /* 取全过的内嵌字幕记在本机，下次打开同一个文件不再去取 */
  print(track) { const one = this.embedded.find(item => item.track === track); return [this.facts.duration, one?.language, one?.label].join('|').slice(0, 200); }
  recall() { for (const { track } of this.embedded) { const kept = this.saved['inside:' + track]; if (kept?.name === this.print(track)) { this.lines.set(track, new Map(kept.cues)); this.filled.add(track); this.version++; } } }
  take({ track, start, line }) {
    if (!this.lines.has(track)) this.lines.set(track, new Map());
    const lines = this.lines.get(track), key = start.toFixed(3) + line.slice(24);
    if (!lines.has(key)) { lines.set(key, line); this.version++; }
  }
  /* 内嵌的一条轨目前取到的部分；边放边长 */
  collected(one) {
    const lines = this.lines.get(one.track);
    if (!lines) return null;
    const cached = this.readings.get(one.id);
    if (cached?.count === lines.size) return cached.result;
    let result = null;
    try { result = subtitles.open(one.text === 'ass' ? (one.header || '').replace(/\[Events\][\s\S]*$/i, '') + '\n[Events]\n' + [...lines.values()].join('\n') : [...lines.values()].join('\n\n'), { language: one.tongue }); } catch { /* 还没有能看的字 */ }
    this.readings.set(one.id, { count: lines.size, result });
    return result;
  }
  /* 正在取的不重复取；取坏了的，用户手动再选时重新取 */
  open(one) { return one.opened ??= Promise.resolve().then(() => one.read()).then(bytes => subtitles.open(bytes, { automatic: one.automatic, language: one.tongue })).catch(error => { one.opened = null; one.bad = true; throw error; }); }
  /* 自动挑的时候：坏过的跳过；开播前一共只等几秒，没到的先开播，到了再补上（arrive） */
  async glance(one) {
    if (one.bad) throw Error('VIDEO_SUBTITLE_EMPTY');
    const opened = this.open(one); opened.catch(() => {});
    if (!this.patience) return opened;
    let timer;
    try { return await Promise.race([opened, new Promise((_, reject) => { timer = setTimeout(() => { this.late = true; reject(Error('VIDEO_SOURCE_SLOW')); }, Math.max(0, this.patience - Date.now())); })]); } finally { clearTimeout(timer); }
  }
  async arrive() {
    this.patience = 0;
    const kept = this.saved.study || this.pick.study ? this.study : '';
    await this.settle(kept);
    if (!this.abort.signal.aborted) this.version++;
  }
  /* 学习语言：用户给这部作品选过的 → 上次选的 → 日、英、韩、中 → 有什么用什么。母语不算；只有母语字幕时就没有 */
  async settle(kept = '') {
    for (const one of this.external.filter(item => !item.tongue).slice(0, 5)) try { one.found = Object.keys((await this.glance(one)).tracks); } catch { /* 读不出来的不算；用户手动选它时再说原因 */ }
    const have = new Set([...this.external.flatMap(one => one.found || [one.tongue]), ...this.embedded.filter(one => one.text).map(one => one.tongue), this.saved.study?.language].filter(tag => tag && tag !== this.native));
    this.study = this.pick.study ? this.study : kept || [this.wanted, this.usual, 'ja', 'en', 'ko', 'zh', ...have].find(tag => have.has(tag)) || '';
    this.other = ['en', 'ja', 'ko', 'zh', ...have].find(tag => have.has(tag) && tag !== this.study) || '';
    for (const role of ROLES) if (!this.saved[role] && !this.pick[role]) await this.choose(role);
  }
  tag(role) { return role === 'study' ? this.study : role === 'assist' ? this.native : this.other; }
  async choose(role) {
    const tag = this.tag(role);
    if (!tag) return;
    for (const one of this.external.filter(item => (item.found || [item.tongue]).includes(tag)).sort((a, b) => traditional(a) - traditional(b)).slice(0, 5)) {
      try {
        const { tracks: result, signs } = await this.glance(one);
        if (this.saved[role] || this.pick[role]) return;
        if (result[tag]) this.saved[role] = { name: one.label, language: tag, cues: result[tag], signs, id: one.id };
        /* 标着母语、其实是双语的：另一种就是要学的 */
        const other = role === 'assist' && !this.study && Object.keys(result).find(key => key && key !== tag);
        if (other) { this.study = other; this.saved.study = { name: one.label, language: other, cues: result[other], signs, id: one.id }; }
        if (this.saved[role]) return;
      } catch { /* 这一条读不出来就试下一条 */ }
    }
  }
  /* 换一条轨；上面那条换成另一种语言，学习语言也跟着换 */
  async select(role, id) {
    this.version++;
    const other = this.saved[role]; delete this.saved[role]; this.pick[role] = id;
    if (id === 'off') return;
    const inside = this.embedded.find(one => one.id === id && one.text), one = inside || this.external.find(item => item.id === id);
    if (!one) { this.saved[role] = other; throw Error('VIDEO_SUBTITLE_MISSING'); }
    if (inside) { if (role === 'study' && one.tongue) this.study = one.tongue; void this.complete(); return; }
    try {
      const { tracks: result, signs } = await this.open(one), keys = Object.keys(result), tag = role === 'study' ? (one.tongue && result[one.tongue] ? one.tongue : keys.find(key => key !== this.native) ?? keys[0]) : result[this.tag(role)] ? this.tag(role) : keys[0];
      if (role === 'study') this.study = tag;
      this.saved[role] = { name: one.label, language: tag, cues: result[tag], signs, id: one.id };
    } catch (error) { this.saved[role] = other; throw error; }
  }
  /* 用户自己载入的：母语的放下面，别的放上面 */
  load(name, { tracks: result, signs }) {
    this.version++;
    const out = {}, keys = Object.keys(result);
    for (const key of keys) {
      const role = key === this.native ? 'assist' : 'study';
      if (role === 'study') this.study = key;
      delete this.pick[role]; out[role] = this.saved[role] = { name, language: key, cues: result[key], signs, id: 'file' };
    }
    return out;
  }

  tracks() {
    const out = {}, text = this.embedded.filter(one => one.text);
    /* 没有标记的内嵌轨，取到几句以后按文字认 */
    for (const one of text) if (!one.tongue) { const keys = Object.keys(this.collected(one)?.tracks || {}); if (keys[0]) one.found = keys; }
    if (!this.study) this.study = text.flatMap(one => one.found || (this.collected(one) ? Object.keys(this.collected(one).tracks) : [])).find(tag => tag && tag !== this.native) || '';
    if (!this.other) this.other = ['en', 'ja', 'ko', 'zh'].find(tag => tag !== this.study && tag !== this.native && text.some(one => one.tongue === tag || one.found?.includes(tag))) || '';
    for (const role of ROLES) {
      if (this.pick[role] === 'off') { out[role] = null; continue; }
      if (this.saved[role]) { out[role] = this.saved[role]; continue; }
      const tag = this.tag(role), picked = text.find(one => one.id === this.pick[role]);
      const one = picked || tag && text.filter(item => item.tongue === tag || item.found?.includes(tag)).sort((a, b) => a.forced - b.forced || traditional(a) - traditional(b))[0] || tag && text.find(item => this.collected(item)?.tracks[tag]);
      const { tracks: result = null, signs = [] } = one && this.collected(one) || {}, key = result && (result[tag] ? tag : picked || one.tongue === tag ? Object.keys(result)[0] : '');
      out[role] = one ? { name: one.label || one.language, id: one.id, language: key || one.tongue || tag, cues: result?.[key] || [], signs } : null;
    }
    return out;
  }
  cues(version) { const now = this.version; if (version === now) return { version: now }; const tracks = this.tracks(); return { version: now, tracks, chapters: this.chapters, study: tracks.study?.language || this.study, native: this.native, speaks: SPEAKS.has(tracks.study?.language || this.study), filling: this.filling === true }; }
  subtitles() { return [...this.external, ...this.embedded].map(one => ({ id: one.id, automatic: one.automatic === true, label: one.label || '', language: written(one) || one.found?.[0] || '', graphic: one.graphic === true })); }
  close() { this.abort.abort(); for (const ticket of this.tickets) this.gateway.close(ticket); void this.reader?.close?.(); void this.release?.(); }
}

module.exports = { Session };

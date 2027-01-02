// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 正在放的一集：认出里面有哪些音轨和字幕，挑好默认的，给页面一个能直接放的地址。
   同时显示几行字幕由用户勾，没有上限：specs 是要的那几行（存在作品上，按语言和名字记，换一集照样对得上），rows 是对到这一集以后真有的那几行。
   一行可以是一条轨，也可以是翻成某种语言的自动翻译（auto）。没选过的，默认是要学的语言加母语；没有母语字幕就自动翻译。只读要显示的那几条，别的不取。
   默认放学习语言的音轨；用户载入过的字幕优先，其次外挂的，再是内嵌的。
   内嵌字幕：本地文件一打开就跳着读完整条；链接只在放的时候从流过的字节里取，不另外下载。 */
const crypto = require('node:crypto');
const subtitles = require('./subtitles.cjs');
const { inspect, fileReader, remoteReader, remoteIndex } = require('./media/inspect.cjs');
const { SubtitleTap, scan, places, gather } = require('./media/matroska.cjs');
const convert = require('./media/convert.cjs');
const { tongue } = require('./languages.cjs');
const { language } = require('../../core/study-languages.cjs');
const pieces = require('./media/pieces.cjs');
const { wait } = require('./guard.cjs');

/* 没选过字幕时显示哪几行 */
const USUAL = [{ slot: 'study' }, { slot: 'native' }], MAX_ROWS = 60;
/* 母语是中文时繁简都算；繁体的排后面 */
/* 给用户看的语言名：中文分得出简繁的写清楚 */
const written = one => one.tongue !== 'zh' ? one.tongue : traditional(one) ? 'zh-Hant' : /\b(chs|sc|hans|simplified)\b|简/i.test((one.label || '') + ' ' + (one.language || '')) ? 'zh-Hans' : 'zh';
const traditional = one => /繁|\b(cht|tc|hant|traditional|zh-?(hant|tw|hk))\b/i.test((one.label || '') + ' ' + (one.language || ''));
const HEVC = /HEVC|^(hvc1|hev1|hevc)/i, AVC = /AVC|^(avc|h264)/i, AV1 = /AV1|^av01/i, OTHERS = /^(V_VP[89]|vp0[89])/;

/* 有分词和词典、能点读的语言（services/study-learning.cjs） */
const SPEAKS = new Set(require('../study-learning.cjs').supported);

const baseOf = tag => String(tag || '').split('-')[0];
/* 每一行自己的样子：字号、深浅（百分之几），平时藏不藏 */
const styleOf = one => ({ ...(Number.isFinite(one.size) && { size: one.size }), ...(Number.isFinite(one.fade) && { fade: one.fade }), ...(one.peek === true && { peek: true }) });
const mine = (role, { name, language: tag, cues, signs = [] }) => ({ id: role.replace(/^off:/, ''), role, own: true, off: role.startsWith('off:'), label: name, language: tag, tongue: baseOf(tag), found: [baseOf(tag)], result: { tracks: { [baseOf(tag)]: cues }, signs } });

class Session {
  constructor({ root, gateway, streams, external, saved, specs, can, report, release, native = 'zh', wanted = '', usual = '', position = 0, keep, gap }) {
    Object.assign(this, { root, gateway, streams, can: can || {}, report, release, native, wanted, usual, study: '', other: '', specs: specs?.length ? specs : USUAL, rows: [], page: null });
    this.saved = saved;
    /* 用户自己载入过的：不勾了也留在单子里，off 是不自动用它 */
    this.own = Object.entries(saved).filter(([role]) => !role.startsWith('inside:')).map(([role, one]) => mine(role, one));
    this.external = external.map((one, index) => ({ ...one, id: 'x' + index, tongue: tongue(one) }));
    this.embedded = []; this.lines = new Map(); this.version = 0; this.tickets = []; this.abort = new AbortController(); this.keep = keep; this.gap = gap; this.readings = new Map(); this.filled = new Set(); this.position = position;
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
    const tap = !stream.file && this.embedded.some(one => one.text) ? at => new SubtitleTap(this.facts.info, cue => this.take(cue), { aligned: at === 0, at, spans: stream.spans ??= [] }) : null;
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
        const wanted = new Set(this.rows.filter(one => one.track?.text).map(one => one.track.track).filter(track => !this.filled.has(track)));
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
  /* 正在取的不重复取；取坏了的，用户手动再选时重新取。读出来是两种语言对照的，两种都能单独勾 */
  open(one) { return one.opened ??= Promise.resolve().then(() => one.read()).then(bytes => { const got = subtitles.open(bytes, { automatic: one.automatic, language: one.tongue }); one.result = got; one.found = Object.keys(got.tracks); one.bad = one.slow = false; return got; }).catch(error => { one.opened = null; one.bad = true; throw error; }); }
  /* 自动挑的时候：开播前一共只等几秒，没到的先开播，到了再补上（arrive） */
  async glance(one) {
    const opened = this.open(one); opened.catch(() => {});
    if (!this.patience) return opened;
    let timer;
    try { return await Promise.race([opened, new Promise((_, reject) => { timer = setTimeout(() => { this.late = one.slow = true; reject(Error('VIDEO_SOURCE_SLOW')); }, Math.max(0, this.patience - Date.now())); })]); } finally { clearTimeout(timer); }
  }
  async arrive() {
    this.patience = 0;
    /* 已经放着的是外挂的那条就不换；先拿内嵌的顶着的，到了再看一遍 */
    const now = this.rows.find(one => one.track && one.track.tongue !== this.native);
    if (!now?.track.result) this.study = '';
    for (const one of this.external) one.slow = false;
    await this.settle();
    if (!this.abort.signal.aborted) this.version++;
  }
  /* 认不出语言的外挂字幕打开看一眼；要显示的读进来，读不出来的换下一条 */
  async settle() {
    for (const one of this.external.filter(item => !item.tongue && !item.graphic && !item.bad && !item.result).slice(0, 5)) try { await this.glance(one); } catch { /* 读不出来的不算；用户手动选它时再说原因 */ }
    for (let turn = 0; turn < 12; turn++) {
      this.resolve();
      const missing = this.rows.map(one => one.track).filter(one => one?.read && !one.result && !one.slow);
      if (!missing.length) return;
      for (const one of new Set(missing)) try { await this.glance(one); } catch { /* 标成坏的或者慢的了，下一圈换一条 */ }
    }
  }

  /* 能选的每一条：用户载入的在前，再是外挂的、内嵌的。一条里有两种语言的算两条 */
  pool() {
    const out = [];
    for (const track of [...this.own, ...this.external, ...this.embedded.filter(one => one.text), ...(this.page ? [this.page] : [])]) {
      if (track.graphic) continue;
      const all = track.found?.length ? track.found : [track.tongue || ''];
      for (const tongue of all) out.push({ id: all.length > 1 ? track.id + '#' + tongue : track.id, track, tongue, language: tongue === track.tongue || !tongue ? written(track) : tongue });
    }
    return out;
  }
  /* 把要的那几行对到这一集真有的字幕上。学习语言：用户给这部作品选过的 → 上次选的 → 日、英、韩、中 → 有什么用什么；只有母语字幕时就没有 */
  resolve() {
    const pool = this.pool().filter(one => !one.track.bad), open = pool.filter(one => !one.track.slow), used = new Set(), native = baseOf(this.native);
    const have = new Set(pool.map(one => one.tongue).filter(tag => tag && tag !== native));
    if (!have.has(this.study)) this.study = [this.wanted, this.usual, 'ja', 'en', 'ko', 'zh', ...have].find(tag => have.has(tag)) || '';
    if (!have.has(this.other) || this.other === this.study) this.other = ['en', 'ja', 'ko', 'zh', ...have].find(tag => have.has(tag) && tag !== this.study) || '';
    const tagOf = one => one.language || { study: this.study, native: this.native, other: this.other }[one.slot] || '', found = new Map();
    const take = (spec, one) => { if (one && !found.has(spec)) { found.set(spec, one); used.add(one.id); } };
    const free = (spec, test) => { const tag = tagOf(spec), base = baseOf(tag); return !tag ? undefined : open.filter(one => !used.has(one.id) && baseOf(one.tongue) === base && test(one)).sort((a, b) => (b.language === tag) - (a.language === tag) || !!a.track.forced - !!b.track.forced || traditional(a.track) - traditional(b.track))[0]; };
    const text = this.specs.filter(one => !one.auto), named = (spec, one) => typeof spec.name === 'string' && one.track.label === spec.name && (!spec.language || spec.language === one.language);
    for (const spec of text) if (spec.id) take(spec, open.find(one => one.id === spec.id && !used.has(one.id)));
    for (const spec of text) if (!found.has(spec)) take(spec, free(spec, one => one.track.own && named(spec, one)));
    for (const spec of text) if (!found.has(spec)) take(spec, free(spec, one => one.track.own && !one.track.off));
    for (const spec of text) if (!found.has(spec)) take(spec, free(spec, one => named(spec, one)));
    for (const spec of text) if (!found.has(spec)) for (const outside of [true, false]) take(spec, free(spec, one => !one.track.own && !!one.track.read === outside));
    /* 沿用别的作品那几种语言，这部一种都没有：要学的那一行换成这部有的 */
    const foreign = text.filter(one => one.slot !== 'native' && baseOf(tagOf(one)) !== native);
    let instead = null;
    if (foreign.length && !foreign.some(one => found.has(one)) && this.study) { instead = foreign[0]; take(instead, free({ language: this.study }, () => true)); }
    this.replaced = instead && found.has(instead) ? instead : null;
    const rows = [], keys = new Set(), add = row => { if (!keys.has(row.key)) { keys.add(row.key); rows.push(row); } }, source = tag => pool.some(one => one.tongue && baseOf(one.tongue) !== baseOf(tag));
    for (const spec of this.specs) {
      const one = found.get(spec), style = styleOf(spec);
      if (one) add({ key: one.id, track: one.track, tongue: one.tongue, language: one.language || tagOf(spec), spec, ...style });
      /* 要母语、这一集没有：自动翻译 */
      else if (spec.auto || baseOf(tagOf(spec)) === native) { const tag = tagOf(spec); if (tag && source(tag)) add({ key: 'auto:' + tag, auto: true, language: tag, spec, ...style }); }
    }
    /* 只勾了自动翻译：翻译要照着原文来，原文读进来但不显示 */
    const needs = rows.filter(one => one.auto && !rows.some(other => other.track && baseOf(other.tongue) !== baseOf(one.language)));
    if (needs.length) { const one = free({ language: this.study }, () => true) || open.find(item => !used.has(item.id) && baseOf(item.tongue) !== baseOf(needs[0].language)); if (one) add({ key: one.id, track: one.track, tongue: one.tongue, language: one.language, hidden: true }); }
    this.rows = rows;
    const first = rows.find(one => one.track && one.tongue && baseOf(one.tongue) !== native);
    if (first) this.study = first.tongue;
  }
  /* 用户勾了哪几行、怎么排：[{ key, size, fade, peek }]，从上到下。这一集没有的那几种语言留在原来的位置，换到有的那一集还在 */
  async set(list) {
    const pool = this.pool(), next = [];
    for (const one of (Array.isArray(list) ? list : []).slice(0, MAX_ROWS)) {
      const auto = /^auto:(.{2,63})$/.exec(one?.key || ''), tag = auto && language(auto[1]), found = pool.find(item => item.id === one?.key);
      if (tag) next.push({ auto: true, language: tag, ...styleOf(one) });
      else if (found) next.push({ id: found.id, language: found.language, name: found.track.label || '', ...styleOf(one) });
      else throw Error('VIDEO_SUBTITLE_MISSING');
    }
    /* 刚勾上的先读出来：读不出来就当场说，原来那几行不动 */
    for (const one of next) { const track = one.id && pool.find(item => item.id === one.id).track; if (track?.read && !track.result) { track.slow = false; await this.open(track); } }
    const shown = new Set(this.rows.map(one => one.spec)), same = spec => next.some(one => !one.auto === !spec.auto && baseOf(one.language) === baseOf(spec.language));
    this.specs.forEach((spec, at) => { if (spec.language && !shown.has(spec) && spec !== this.replaced && !same(spec)) next.splice(Math.min(at, next.length), 0, spec); });
    return this.adopt(next);
  }
  async adopt(specs) {
    this.specs = specs; this.version++; await this.settle();
    /* 认过一次语言的补上，存下来的每一行都说得清是哪种语言 */
    this.version++; void this.complete();
    return this.specs.map(({ id, ...one }) => one);
  }
  /* 用户自己载入的文件：同一种语言的那一行换成它；新的语言，母语的放最下面，别的放在要学的那几行后面 */
  async load(name, { tracks: result, signs }) {
    const native = baseOf(this.native), next = this.chosen(), out = [];
    for (const [key, cues] of Object.entries(result)) {
      const role = 'file:' + crypto.createHash('sha256').update(name + '\0' + key).digest('hex').slice(0, 16), one = mine(role, { name, language: key, cues, signs });
      this.own = [one, ...this.own.filter(item => item.role !== role)]; out.push({ role, name, language: key, cues, signs });
      const spec = { id: one.id, language: written(one) || key, name }, at = next.findIndex(item => baseOf(item.language) === baseOf(key));
      if (at >= 0) next[at] = { ...styleOf(next[at]), ...spec };
      else if (baseOf(key) === native) next.push(spec);
      else next.splice(next.findLastIndex(item => !item.auto && baseOf(item.language) !== native) + 1, 0, spec);
    }
    return { files: out, specs: await this.adopt(next) };
  }
  /* 眼下这几行写成「要哪几行」 */
  chosen() { return this.rows.filter(one => !one.hidden).map(one => ({ ...(one.auto ? { auto: true } : { id: one.key, name: one.track.label || '' }), language: one.language, ...styleOf(one) })); }
  /* 播放器从 m3u8 里读出来的字幕：页面说一声是什么语言，当成一条轨来排，字在页面那边 */
  heard(tag) { const found = language(tag); if (!found) return; this.page = { id: 'page', label: '', language: found, tongue: tongue({ language: found }) || baseOf(found), found: null }; this.version++; this.resolve(); }

  cues(version) {
    /* 没有标记的内嵌轨，取到几句以后按文字认 */
    for (const one of this.embedded) if (one.text && !one.found && (!one.tongue || this.lines.get(one.track)?.size > 20)) { const keys = Object.keys(this.collected(one)?.tracks || {}).filter(Boolean); if (keys[one.tongue ? 1 : 0]) { one.found = keys; this.resolve(); void this.complete(); } }
    const now = this.version;
    if (version === now) return { version: now };
    const lines = this.rows.map(row => {
      const { tracks: result = null, signs = [] } = row.track ? row.track.result || row.track.text && this.collected(row.track) || {} : {}, tag = baseOf(row.language);
      const cues = result && (result[row.tongue] || result[Object.keys(result)[0]]);
      return { key: row.key, auto: row.auto === true, hidden: row.hidden === true, page: row.track === this.page && !!this.page, language: row.language, name: row.track?.label || '', speaks: SPEAKS.has(tag) && tag !== baseOf(this.native), cues: cues || [], signs, ...styleOf(row) };
    });
    return { version: now, lines, subtitles: this.subtitles(), chapters: this.chapters, study: this.study, native: this.native, filling: this.filling === true };
  }
  subtitles() {
    return [...this.pool().map(({ id, track, language: tag }) => ({ id, own: track.own === true, automatic: track.automatic === true, label: track.label || '', language: tag, graphic: track.graphic === true })),
      ...[...this.external, ...this.embedded].filter(one => one.graphic || one.id[0] === 'e' && !one.text).map(one => ({ id: one.id, own: false, automatic: false, label: one.label || '', language: written(one) || '', graphic: one.graphic === true }))];
  }
  close() { this.abort.abort(); for (const ticket of this.tickets) this.gateway.close(ticket); void this.reader?.close?.(); void this.release?.(); }
}

module.exports = { Session };

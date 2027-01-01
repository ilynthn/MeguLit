// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* MKV / WebM 的头和内嵌字幕，照 Matroska 规范（RFC 9559）自己读，不解码画面。
   - tracks()：轨道表。选音轨时不转封装：把不要的那几条音轨在文件头里标成字幕类（各改一个字节，长度不变），
     浏览器就只放选中的那条，进度条照样按字节跳。整条标成 Void 不行：后面的数据块找不到主人，浏览器会一段一段跳过去。
   - SubtitleTap：转给浏览器的字节从这里过一遍，顺手把文字字幕取出来，不为字幕另外下载一份。从没看过的中间开始的（拖动以后）先找到下一个 Cluster 再读。
   - scan()：本地文件跳着读完整条字幕轨，画面和声音的数据只跨过去。 */
const zlib = require('node:zlib');

const ID = { ebml: 0x1a45dfa3, segment: 0x18538067, seekHead: 0x114d9b74, info: 0x1549a966, tracks: 0x1654ae6b, cluster: 0x1f43b675, entry: 0xae, crc: 0xbf, blockGroup: 0xa0 };
const TEXT = { 'S_TEXT/ASS': 'ass', 'S_TEXT/SSA': 'ass', S_ASS: 'ass', S_SSA: 'ass', 'S_TEXT/UTF8': 'srt', 'S_TEXT/ASCII': 'srt', 'S_TEXT/WEBVTT': 'srt' };
const GROUP = 512 * 1024, CHAPTERS = 0x1043a770;

/* 变长整数：id 保留长度标记，大小去掉；大小全 1 是「不知道多长」（边录边写的文件） */
function vint(data, at, id = false) {
  const first = data[at];
  if (!first) return null;
  const length = Math.clz32(first) - 23;
  if (length > (id ? 4 : 8) || at + length > data.length) return null;
  let value = id ? first : first & (0xff >> length), ones = (first & (0xff >> length)) === (0xff >> length);
  for (let index = 1; index < length; index++) { value = value * 256 + data[at + index]; ones &&= data[at + index] === 0xff; }
  return { value: !id && ones ? Infinity : value, length };
}
function header(data, at) {
  const id = vint(data, at, true);
  if (!id) return null;
  const size = vint(data, at + id.length);
  return size && { id: id.value, size: size.value, head: id.length + size.length };
}
function* children(data, from = 0, to = data.length) {
  for (let at = from; at < to;) {
    const one = header(data, at);
    if (!one || at + one.head + one.size > to) return;
    yield { ...one, at, body: at + one.head, data: data.subarray(at + one.head, at + one.head + one.size) };
    at += one.head + one.size;
  }
}
const uint = data => { let value = 0; for (const byte of data) value = value * 256 + byte; return value; };
const float = data => data.length === 8 ? data.readDoubleBE(0) : data.length === 4 ? data.readFloatBE(0) : 0;
const string = data => data.toString('utf8').replace(/\0+$/, '').trim();

function entry(data) {
  const track = { number: 0, type: '', codec: '', language: 'eng', name: '', default: true, forced: false, channels: 0, header: '', unpack: null };
  let bcp = '';
  for (const one of children(data)) switch (one.id) {
    case 0xd7: track.number = uint(one.data); break;
    case 0x83: track.type = { 1: 'video', 2: 'audio', 17: 'subtitle' }[uint(one.data)] || ''; break;
    case 0x86: track.codec = string(one.data); break;
    case 0x22b59c: track.language = string(one.data); break;
    case 0x22b59d: bcp = string(one.data); break;
    case 0x536e: track.name = string(one.data).slice(0, 100); break;
    case 0x88: track.default = uint(one.data) === 1; break;
    case 0x55aa: track.forced = uint(one.data) === 1; break;
    case 0x63a2: track.header = one.size < 256 * 1024 ? one.data.toString('utf8') : ''; break;
    case 0xe1: for (const part of children(one.data)) if (part.id === 0x9f) track.channels = uint(part.data); break;
    case 0x6d80: for (const encoding of children(one.data)) for (const part of children(encoding.data)) if (part.id === 0x5034) {
      const values = Object.fromEntries([...children(part.data)].map(item => [item.id, item.data])), algorithm = values[0x4254] ? uint(values[0x4254]) : 0;
      track.unpack = algorithm === 0 ? value => zlib.inflateSync(value, { maxOutputLength: 1 << 20 }) : algorithm === 3 ? value => Buffer.concat([values[0x4255] || Buffer.alloc(0), value]) : () => Buffer.alloc(0);
    } break;
  }
  track.language = (bcp || track.language).toLowerCase();
  track.text = TEXT[track.codec] || '';
  return track;
}

/* read(offset, length) → Buffer（到文件尾可以短）。返回 { webm, title, duration, scale, tracks, tracksAt, first } */
async function probe(read) {
  const start = await read(0, 64 * 1024), top = header(start, 0);
  if (top?.id !== ID.ebml) return null;
  const doctype = [...children(start, top.head, top.head + top.size)].find(one => one.id === 0x4282);
  const segment = header(start, top.head + top.size);
  if (segment?.id !== ID.segment) throw Error('VIDEO_STREAM_TYPE');
  const base = top.head + top.size + segment.head, out = { webm: doctype && string(doctype.data) === 'webm', title: '', duration: 0, scale: 1000000, tracks: [], types: new Map(), base };
  let at = base, raw = 0;
  for (let step = 0; step < 60; step++) {
    const head = at + 16 <= start.length ? start.subarray(at, at + 16) : await read(at, 16), one = head.length > 4 && header(head, 0);
    if (!one || one.id === ID.cluster || !Number.isFinite(one.size)) break;
    if (one.id === CHAPTERS) out.chaptersAt = at;
    /* 目录：章节放在文件哪里（不少片子放在最后面） */
    if (one.id === ID.seekHead && at + one.head + one.size <= start.length) for (const seek of children(start.subarray(at + one.head, at + one.head + one.size))) {
      const parts = Object.fromEntries([...children(seek.data)].map(part => [part.id, uint(part.data)]));
      if (parts[0x53ab] === CHAPTERS) out.chaptersAt = base + parts[0x53ac];
      if (parts[0x53ab] === 0x1c53bb6b) out.indexAt = base + parts[0x53ac];
    }
    if (one.id === ID.info || one.id === ID.tracks) {
      if (one.size > 16 * 1024 * 1024) throw Error('VIDEO_STREAM_SIZE');
      const from = at + one.head, data = from + one.size <= start.length ? start.subarray(from, from + one.size) : await read(from, one.size);
      for (const part of children(data)) {
        if (part.id === 0x2ad7b1) out.scale = uint(part.data);
        if (part.id === 0x4489) raw = float(part.data);
        if (part.id === 0x7ba9) out.title = string(part.data).slice(0, 200);
        if (one.id === ID.tracks && part.id === ID.crc) out.crc = from + part.at;
        if (one.id === ID.tracks && part.id === ID.entry) { const track = entry(part.data); if (track.number && track.type) { out.tracks.push(track); const kind = [...children(part.data)].find(item => item.id === 0x83); out.types.set(track.number, from + part.body + kind.body); } }
      }
    }
    at += one.head + one.size;
    if (out.tracks.length && raw) break;
  }
  if (!out.tracks.length) throw Error('VIDEO_STREAM_TYPE');
  out.duration = raw * out.scale / 1e9;
  return out;
}
/* 章节 [{ start, end, title }]（秒）：片头、片尾写在这里 */
async function chapters(read, info) {
  if (info.chaptersAt == null) return [];
  const one = header(await read(info.chaptersAt, 16), 0);
  if (one?.id !== CHAPTERS || !(one.size < 1024 * 1024)) return [];
  const data = await read(info.chaptersAt + one.head, one.size), out = [], NANO = 1e9;
  for (const edition of children(data)) if (edition.id === 0x45b9) for (const atom of children(edition.data)) if (atom.id === 0xb6) {
    const parts = [...children(atom.data)], of = id => parts.find(part => part.id === id), display = of(0x80), title = display && [...children(display.data)].find(part => part.id === 0x85);
    out.push({ start: of(0x91) ? uint(of(0x91).data) / NANO : 0, end: of(0x92) ? uint(of(0x92).data) / NANO : 0, title: title ? string(title.data).slice(0, 100) : '' });
  }
  out.sort((a, b) => a.start - b.start);
  return out.slice(0, 200).map((item, at) => ({ ...item, end: item.end > item.start ? item.end : out[at + 1]?.start ?? info.duration }));
}
/* 只留 number 这条音轨要改的字节 */
function onlyAudio(info, number) {
  const others = info.tracks.filter(track => track.type === 'audio' && track.number !== number);
  return others.length ? [...others.map(track => ({ offset: info.types.get(track.number), byte: 17 })), ...(info.crc != null ? [{ offset: info.crc, byte: 0xec }] : [])] : [];
}

const stamp = value => { const centi = Math.round(value * 100), s = Math.floor(centi / 100); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(centi % 100).padStart(2, '0')}`; };
/* 一块字幕 → { track, start, end, text }；ASS 只有时间在外面，补成一行 Dialogue 交给 subtitles.cjs 读 */
class Collector {
  constructor(info, onCue) {
    this.scale = info.scale / 1e9; this.onCue = onCue; this.time = 0;
    this.tracks = new Map(info.tracks.filter(track => track.text).map(track => [track.number, track]));
  }
  group(data) {
    let block = null, duration = 0;
    for (const one of children(data)) { if (one.id === 0xa1) block = one.data; if (one.id === 0x9b) duration = uint(one.data); }
    const number = block && vint(block, 0), track = number && this.tracks.get(number.value);
    if (!track || !duration) return;
    let body = block.subarray(number.length + 3);
    try { if (track.unpack) body = track.unpack(body); } catch { return; }
    const start = (this.time + block.readInt16BE(number.length)) * this.scale, end = start + duration * this.scale, text = body.toString('utf8').replace(/\0+$/, '');
    if (track.text === 'ass') {
      const fields = text.split(',');
      this.onCue({ track: track.number, start, end, line: `Dialogue: ${fields[1] || 0},${stamp(start)},${stamp(end)},${fields.slice(2).join(',').replace(/\r?\n/g, '\\N')}` });
    } else this.onCue({ track: track.number, start, end, line: `${stamp(start)} --> ${stamp(end)}\n${text.replace(/\r/g, '').replace(/\n{2,}/g, '\n')}` });
  }
}

class SubtitleTap extends Collector {
  /* aligned：这段字节从元素边界开始（整个文件从头读）。
     at：这段从文件哪里开始。spans：同一个文件看到过哪几段，[{ from, next, time, rest }]，next 是下一个元素的开头，rest 是它已经到了的那一截。
     连接断了、播放器从一个 Cluster 中间接着要时，从上次看到的地方接着认；不然要等到下一个 Cluster，中间那几句就没了。
     同一时刻开始的几句（原文和各种译文）攒齐了一起交：播放器正好在它们中间来问，会先出原文，译文过一会儿才蹦出来 */
  constructor(info, onCue, { aligned = false, at = 0, spans = [] } = {}) {
    super(info, cue => { if (this.held.length && this.held[0].start !== cue.start) this.end(); this.held.push(cue); }); this.give = onCue; this.held = []; this.rest = Buffer.alloc(0); this.skip = 0; this.synced = aligned; this.at = at; this.spans = spans; this.span = null;
    const known = spans.filter(one => one.from <= at && at <= one.next + one.rest.length).sort((a, b) => b.next - a.next)[0];
    if (known) { this.span = known; this.synced = true; this.time = known.time; this.skip = Math.max(0, known.next - at); this.rest = known.rest.subarray(0, Math.max(0, at - known.next)); }
  }
  /* 攒着的交出去：已经读到更晚的画面或声音，或者这段字节到头了 */
  end() { for (const cue of this.held.splice(0)) this.give(cue); }
  passed(time) { if (this.held.length && time * this.scale > this.held[0].start) this.end(); }
  push(chunk) {
    const before = this.at - this.rest.length + this.skip; this.at += chunk.length;
    if (this.skip >= chunk.length) { this.skip -= chunk.length; return; }
    this.read(chunk);
    if (!this.synced) { this.span = null; return; }
    if (!this.span) this.spans.push(this.span = { from: this.from ?? before, next: 0, time: 0, rest: this.rest });
    const next = this.at - this.rest.length + this.skip;
    if (next > this.span.next || next === this.span.next && this.rest.length > this.span.rest.length) Object.assign(this.span, { next, time: this.time, rest: this.rest });
  }
  read(chunk) {
    let data = this.skip ? chunk.subarray(this.skip) : chunk;
    this.skip = 0;
    if (this.rest.length) data = Buffer.concat([this.rest, data]);
    const base = this.at - data.length;
    let at = 0;
    while (at < data.length) {
      if (!this.synced) {
        /* 从中间开始：Cluster 的编号后面跟着大小，第一个孩子是时间戳 */
        const found = data.indexOf(Buffer.from([0x1f, 0x43, 0xb6, 0x75]), at);
        if (found < 0) { at = Math.max(at, data.length - 3); break; }
        at = found;
        if (data.length - at < 32) break;
        const cluster = header(data, at), first = cluster && header(data, at + cluster.head);
        if (!first || ![0xe7, ID.crc].includes(first.id)) { at += 4; continue; }
        this.synced = true; this.span = null; this.from = base + at;
      }
      const one = header(data, at);
      if (!one) { if (data.length - at < 12) break; this.synced = false; at++; continue; }
      const body = at + one.head;
      if (one.id === ID.segment || one.id === ID.cluster) { at = body; continue; }
      const keep = one.id === 0xe7 || one.id === ID.blockGroup && one.size <= GROUP;
      if (keep) {
        if (body + one.size > data.length) break;
        const value = data.subarray(body, body + one.size);
        if (one.id === 0xe7) this.passed(this.time = uint(value)); else this.group(value);
      } else if (!Number.isFinite(one.size)) { this.synced = false; at = body; continue; }
      if (one.id === 0xa3 && this.held.length) { const track = vint(data, body), from = track && body + track.length; if (track && from + 2 <= data.length) this.passed(this.time + data.readInt16BE(from)); }
      if (body + one.size > data.length) { this.skip = body + one.size - data.length; at = data.length; break; }
      at = body + one.size;
    }
    this.rest = Buffer.from(data.subarray(at));
  }
}

/* 本地文件：一次读一小窗，遇到画面和声音直接跨过去 */
async function scan(read, info, size, onCue, { signal, window = 256 * 1024 } = {}) {
  const collector = new Collector(info, onCue);
  let at = info.base, data = Buffer.alloc(0), from = 0;
  const need = async length => { if (at < from || at + length > from + data.length) { from = at; data = await read(at, Math.max(window, length)); } return data.subarray(at - from); };
  while (at < size && !signal?.aborted) {
    const view = await need(16), one = header(view, 0);
    if (!one) return;
    if (one.id === ID.segment || one.id === ID.cluster) { at += one.head; continue; }
    if (!Number.isFinite(one.size)) return;
    if (one.id === 0xe7 || one.id === ID.blockGroup && one.size <= GROUP) {
      const value = (await need(one.head + one.size)).subarray(one.head, one.head + one.size);
      if (one.id === 0xe7) collector.time = uint(value); else collector.group(value);
    }
    at += one.head + one.size;
  }
}

/* 索引（Cues）里写着每一句字幕在文件哪里：→ [{ track, time, at }]，按位置排。at 是数据块最靠前可能的位置
   （Cluster 的头长 5 到 12 个字节，索引里没写是几个）。data 从 Cues 的头开始 */
function places(data, info) {
  const cues = header(data, 0), text = new Set(info.tracks.filter(track => track.text).map(track => track.number)), out = [];
  if (cues?.id !== 0x1c53bb6b) return out;
  for (const point of children(data, cues.head, Math.min(data.length, cues.head + cues.size))) if (point.id === 0xbb) {
    const parts = [...children(point.data)], time = parts.find(part => part.id === 0xb3);
    for (const place of parts) if (time && place.id === 0xb7) {
      const of = Object.fromEntries([...children(place.data)].map(part => [part.id, uint(part.data)]));
      if (text.has(of[0xf7]) && of[0xf0] !== undefined && of[0xf1] !== undefined) out.push({ track: of[0xf7], time: uint(time.data), at: info.base + of[0xf1] + of[0xf0] + 5 });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
/* 远端的整条字幕：照索引只取有字的那几小块，挨得近的一次取。从正在看的地方往后取，再补前面的。
   一次一块、中间隔一会儿：一集有几百块，要得太急对方会连正在放的画面一起拒绝。read(offset, length) → Buffer；
   read 抛 VIDEO_LINK_BUSY（对方嫌多了）就马上停，别的错连着几次也停，剩下的照旧边放边取。全取到了返回 true */
const PIECE = 4096, NEAR = 64 * 1024;
async function gather(read, list, info, onCue, { signal, from = 0, gap = 400 } = {}) {
  const collector = new Collector(info, onCue), groups = [];
  for (const one of list) { const last = groups.at(-1); if (last && one.at - last.to < NEAR && one.at + PIECE - last.at < 256 * 1024) { last.to = one.at + PIECE; last.rows.push(one); } else groups.push({ at: one.at, to: one.at + PIECE, rows: [one] }); }
  const now = from / collector.scale, late = group => group.rows[0].time < now;
  groups.sort((a, b) => late(a) - late(b) || a.rows[0].time - b.rows[0].time);
  const pull = async (data, row, offset, again) => {
    for (let shift = 0; shift < 8; shift++) {
      const one = header(data, offset + shift), inner = one?.id === ID.blockGroup && one.size <= GROUP && header(data, offset + shift + one.head);
      if (!inner || inner.id !== 0xa1) continue;
      const start = offset + shift + one.head + inner.head, number = vint(data, start);
      if (number?.value !== row.track) continue;
      const end = offset + shift + one.head + one.size;
      if (end > data.length) return again && pull(await read(row.at, end - offset), row, 0, false);
      collector.time = row.time - data.readInt16BE(start + number.length);
      collector.group(data.subarray(offset + shift + one.head, end));
      return true;
    }
    return false;
  };
  let failed = 0, missed = 0, lost = 0;
  for (const group of groups) {
    if (signal?.aborted || failed >= 3 || missed >= 8) return false;
    const next = Date.now() + gap;
    try {
      const data = await read(group.at, group.to - group.at); failed = 0;
      for (const row of group.rows) if (await pull(data, row, row.at - group.at, true)) missed = 0; else { missed++; lost++; }
    } catch (error) { if (error?.message === 'VIDEO_LINK_BUSY') return false; failed++; lost++; }
    if (next > Date.now()) await new Promise(done => setTimeout(done, next - Date.now()));
  }
  return !lost;
}

module.exports = { probe, chapters, onlyAudio, SubtitleTap, scan, places, gather };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 当场生成一段能放的示例视频，不需要任何外部程序，也不带任何素材：画面是一色渐变（H.264，关键帧用不压缩的宏块，其余帧全部沿用上一帧），
   声音是几个音高的正弦波（FLAC，不压缩）。给示例服务（video-source-demo.cjs）和测试用。
   sample({ seconds, tracks, lines }) → { mp4(), mkv(), hls() }；tracks 是音轨 [{ language, name, pitch }]，lines 是字幕 [{ start, end, text }] */
const FPS = 10, KEY = 2, RATE = 16000, BLOCK = 4096, WIDTH = 320, HEIGHT = 176;
const concat = Buffer.concat, u8 = (...list) => Buffer.from(list);
const u16 = value => { const out = Buffer.alloc(2); out.writeUInt16BE(value); return out; };
const u32 = value => { const out = Buffer.alloc(4); out.writeUInt32BE(value >>> 0); return out; };

class Bits {
  constructor() { this.bytes = []; this.now = 0; this.count = 0; }
  put(value, size) { for (let at = size - 1; at >= 0; at--) { this.now = this.now << 1 | (value >>> at & 1); if (++this.count === 8) { this.bytes.push(this.now); this.now = this.count = 0; } } return this; }
  ue(value) { const size = 32 - Math.clz32(value + 1); return this.put(0, size - 1).put(value + 1, size); }
  align() { while (this.count) this.put(0, 1); return this; }
  raw(list) { for (const one of list) this.bytes.push(one); return this; }
  end() { return this.put(1, 1).align().bytes; }
}
/* 裸数据里不能出现起始码的样子：连着两个 0 后面补一个 3 */
function nal(type, bytes) {
  const out = [type]; let zeros = 0;
  for (const one of bytes) { if (zeros >= 2 && one <= 3) { out.push(3); zeros = 0; } out.push(one); zeros = one ? 0 : zeros + 1; }
  return Buffer.from(out);
}
const MBS = WIDTH / 16 * HEIGHT / 16;
const SPS = nal(0x67, new Bits().put(66, 8).put(0xc0, 8).put(30, 8).ue(0).ue(0).ue(2).ue(1).put(0, 1).ue(WIDTH / 16 - 1).ue(HEIGHT / 16 - 1).put(1, 1).put(1, 1).put(0, 1).put(0, 1).end());
const PPS = nal(0x68, new Bits().ue(0).ue(0).put(0, 1).put(0, 1).ue(0).ue(0).ue(0).put(0, 1).put(0, 2).ue(0).ue(0).ue(0).put(1, 1).put(0, 1).put(0, 1).end());
const AVCC = concat([u8(1, 66, 0xc0, 30, 0xff, 0xe1), u16(SPS.length), SPS, u8(1), u16(PPS.length), PPS]);
const sized = one => concat([u32(one.length), one]);
function keyFrame(index) {
  const out = new Bits().ue(0).ue(7).ue(0).put(0, 4).ue(index % 2).put(0, 2).ue(0).ue(1);
  for (let mb = 0; mb < MBS; mb++) {
    const x = mb % (WIDTH / 16), y = Math.floor(mb / (WIDTH / 16));
    out.ue(25).align().raw(Buffer.concat([Buffer.alloc(256, 40 + x * 5 + y * 6), Buffer.alloc(64, 90 + index * 23 % 70), Buffer.alloc(64, 100 + index * 41 % 70)]));
  }
  return sized(nal(0x65, out.end()));
}
const sameFrame = number => sized(nal(0x41, new Bits().ue(0).ue(5).ue(0).put(number % 16, 4).put(0, 1).put(0, 1).put(0, 1).ue(0).ue(1).ue(MBS).end()));

const crc = (bytes, poly, width) => { let sum = 0; const top = 1 << width - 1, mask = 2 ** width - 1; for (const one of bytes) { sum ^= one << width - 8; for (let i = 0; i < 8; i++) sum = (sum & top ? sum << 1 ^ poly : sum << 1) & mask; } return sum; };
const utf8 = value => value < 128 ? [value] : value < 2048 ? [0xc0 | value >> 6, 0x80 | value & 63] : [0xe0 | value >> 12, 0x80 | value >> 6 & 63, 0x80 | value & 63];
function flac(frames) {
  const total = frames * BLOCK;
  return concat([u16(BLOCK), u16(BLOCK), Buffer.alloc(6), u8(RATE >> 12, RATE >> 4 & 255, (RATE & 15) << 4 | 0, 15 << 4, ...u32(total)), Buffer.alloc(16)]);
}
function soundFrame(index, pitch) {
  const head = u8(0xff, 0xf8, 0xc5, 0x08, ...utf8(index)), body = Buffer.alloc(BLOCK * 2);
  for (let at = 0; at < BLOCK; at++) { const time = (index * BLOCK + at) / RATE, step = Math.floor(time) % 4; body.writeInt16BE(Math.round(Math.sin(time * pitch * (1 + step / 8) * Math.PI * 2) * 5000 * Math.min(1, (time % 1) * 20, (1 - time % 1) * 20)), at * 2); }
  const frame = concat([head, u8(crc(head, 0x07, 8)), u8(2), body]);
  return concat([frame, u16(crc(frame, 0x8005, 16))]);
}

function streams(seconds, tracks) {
  const video = Array.from({ length: seconds * FPS }, (_, at) => ({ key: at % (KEY * FPS) === 0, time: at / FPS, data: at % (KEY * FPS) ? sameFrame(at % (KEY * FPS)) : keyFrame(at / (KEY * FPS)) }));
  const count = Math.ceil(seconds * RATE / BLOCK);
  return { count, video, audio: tracks.map(track => Array.from({ length: count }, (_, at) => ({ key: true, time: at * BLOCK / RATE, data: soundFrame(at, track.pitch || 440) }))) };
}

/* ---- MP4 ---- */
const box = (name, ...parts) => { const body = concat(parts); return concat([u32(body.length + 8), Buffer.from(name), body]); };
const full = (name, flags, ...parts) => box(name, u32(flags), ...parts);
const MATRIX = concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));
const mdhdLanguage = code => { const [a, b, c] = [...({ ja: 'jpn', zh: 'chi' }[code] || 'und')].map(one => one.charCodeAt(0) - 0x60); return u16(a << 10 | b << 5 | c); };
function trak(id, list, { sound, name = '', language, seconds, frames, tables }) {
  const scale = sound ? RATE : FPS * 100, delta = sound ? BLOCK : 100;
  const entry = sound ? box('fLaC', Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(1), u16(16), u32(0), u32(RATE * 65536), full('dfLa', 0, u8(0x80, 0, 0, 34), flac(frames)))
    : box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(WIDTH), u16(HEIGHT), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff), box('avcC', AVCC));
  const keys = list.map((one, at) => one.key ? at + 1 : 0).filter(Boolean);
  return box('trak', full('tkhd', 3, u32(0), u32(0), u32(id), u32(0), u32(tables ? seconds * 1000 : 0), Buffer.alloc(8), u16(0), u16(sound ? 1 : 0), u16(sound ? 256 : 0), u16(0), MATRIX, u32(sound ? 0 : WIDTH * 65536), u32(sound ? 0 : HEIGHT * 65536)),
    box('mdia', full('mdhd', 0, u32(0), u32(0), u32(scale), u32(tables ? list.length * delta : 0), mdhdLanguage(language), u16(0)), full('hdlr', 0, u32(0), Buffer.from(sound ? 'soun' : 'vide'), Buffer.alloc(12), Buffer.from(name + '\0')),
      box('minf', sound ? full('smhd', 0, u32(0)) : full('vmhd', 1, Buffer.alloc(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box('stbl', full('stsd', 0, u32(1), entry), ...(tables ? [full('stts', 0, u32(1), u32(list.length), u32(delta)), ...(sound ? [] : [full('stss', 0, u32(keys.length), ...keys.map(u32))]),
          full('stsc', 0, u32(1), u32(1), u32(1), u32(1)), full('stsz', 0, u32(0), u32(list.length), ...list.map(one => u32(one.data.length))), full('stco', 0, u32(list.length), ...tables.map(u32))]
          : [full('stts', 0, u32(0)), full('stsc', 0, u32(0)), full('stsz', 0, u32(0), u32(0)), full('stco', 0, u32(0))])))));
}
const mvhd = (seconds, next) => full('mvhd', 0, u32(0), u32(0), u32(1000), u32(seconds * 1000), u32(0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(next));
function mp4(seconds, tracks, made) {
  const all = [made.video, ...made.audio], order = all.flatMap((list, track) => list.map((one, at) => ({ track, at, ...one }))).sort((a, b) => a.time - b.time || a.track - b.track);
  const head = box('ftyp', Buffer.from('isom'), u32(512), Buffer.from('isomavc1'));
  const moov = offsets => box('moov', mvhd(seconds, all.length + 1), ...all.map((list, at) => trak(at + 1, list, { sound: at > 0, ...tracks[at - 1], seconds, frames: made.count, tables: offsets[at] })));
  const offsets = all.map(list => list.map(() => 0));
  let at = head.length + moov(offsets).length + 8;
  for (const one of order) { offsets[one.track][one.at] = at; at += one.data.length; }
  return concat([head, moov(offsets), box('mdat', ...order.map(one => one.data))]);
}
/* HLS：一个开头段，每两秒一段 */
function hls(seconds, tracks, made) {
  const all = [made.video, made.audio[0]].filter(Boolean), files = {};
  files['init.mp4'] = concat([box('ftyp', Buffer.from('iso5'), u32(512), Buffer.from('iso5mp41')), box('moov', mvhd(0, all.length + 1), ...all.map((list, at) => trak(at + 1, list, { sound: at > 0, ...tracks[at - 1], seconds, frames: made.count })), box('mvex', ...all.map((_, at) => full('trex', 0, u32(at + 1), u32(1), u32(0), u32(0), u32(0)))))]);
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-TARGETDURATION:' + KEY, '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-MAP:URI="init.mp4"'];
  for (let from = 0, number = 0; from < seconds; from += KEY, number++) {
    const parts = all.map(list => list.filter(one => one.time >= from && one.time < from + KEY)), data = parts.map(list => concat(list.map(one => one.data)));
    const moof = base => box('moof', full('mfhd', 0, u32(number + 1)), ...parts.map((list, at) => box('traf', full('tfhd', 0x20000, u32(at + 1)), full('tfdt', 0, u32(Math.round(list[0].time * (at ? RATE : FPS * 100)))),
      full('trun', 0x701, u32(list.length), u32(base + 8 + (at ? data[0].length : 0)), ...list.map(one => concat([u32(at ? BLOCK : 100), u32(one.data.length), u32(one.key ? 0x2000000 : 0x1010000)]))))));
    files[`${number}.m4s`] = concat([moof(moof(0).length), box('mdat', ...data)]);
    lines.push(`#EXTINF:${Math.min(KEY, seconds - from).toFixed(3)},`, number + '.m4s');
  }
  files['index.m3u8'] = Buffer.from([...lines, '#EXT-X-ENDLIST', ''].join('\n'));
  return files;
}

/* ---- MKV ---- */
const vint = size => size < 127 ? u8(0x80 | size) : concat([u8(0x01, 0, 0, 0), u32(size)]);
const el = (id, ...parts) => { const body = concat(parts.map(one => Buffer.isBuffer(one) ? one : typeof one === 'number' ? u32(one) : Buffer.from(one))); return concat([Buffer.from(id, 'hex'), vint(body.length), body]); };
const float = value => { const out = Buffer.alloc(8); out.writeDoubleBE(value); return out; };
const assTime = value => `${Math.floor(value / 3600)}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}:${(value % 60).toFixed(2).padStart(5, '0')}`;
const HEAD = el('1a45dfa3', el('4286', 1), el('42f7', 1), el('42f2', 4), el('42f3', 8), el('4282', 'matroska'), el('4287', 4), el('4285', 2));
/* subtitles: [{ language, name, codec: 'ass' | 'srt' | 'pgs', lines }] */
/* indexed：索引放在最后，每句字幕在哪也写进去（多数片子是这样） */
function mkv(seconds, tracks, made, subtitles, { indexed = false } = {}) {
  const kinds = { ass: 'S_TEXT/ASS', srt: 'S_TEXT/UTF8', pgs: 'S_HDMV/PGS' }, named = one => [el('22b59c', { ja: 'jpn', zh: 'chi' }[one.language] || 'und'), ...(one.name ? [el('536e', one.name)] : [])];
  const list = [el('ae', el('d7', 1), el('73c5', 1), el('83', u8(1)), el('86', 'V_MPEG4/ISO/AVC'), el('63a2', AVCC), el('e0', el('b0', WIDTH), el('ba', HEIGHT))),
    ...tracks.map((one, at) => el('ae', el('d7', at + 2), el('73c5', at + 2), el('83', u8(2)), el('88', u8(at ? 0 : 1)), ...named(one), el('86', 'A_FLAC'), el('63a2', Buffer.from('fLaC'), u8(0x80, 0, 0, 34), flac(made.count)), el('e1', el('b5', float(RATE)), el('9f', u8(1)), el('6264', u8(16))))),
    ...subtitles.map((one, at) => el('ae', el('d7', at + 2 + tracks.length), el('73c5', at + 2 + tracks.length), el('83', u8(17)), el('88', u8(0)), ...named(one), el('86', kinds[one.codec || 'ass']),
      ...((one.codec || 'ass') === 'ass' ? [el('63a2', '[Script Info]\nScriptType: v4.00+\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize\nStyle: Default,Arial,20\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n')] : [])))];
  const clusters = [];
  for (let from = 0; from < seconds; from += KEY) {
    const block = (track, one) => el('a3', u8(0x80 | track), u16(Math.round((one.time - from) * 1000)), u8(one.key ? 0x80 : 0), one.data);
    const inside = [made.video, ...made.audio].flatMap((items, at) => items.filter(one => one.time >= from && one.time < from + KEY).map(one => ({ time: one.time, order: at, data: block(at + 1, one) })));
    subtitles.forEach((one, at) => one.lines.forEach((line, index) => { if (line.start < from || line.start >= from + KEY) return;
      const text = (one.codec || 'ass') === 'ass' ? `${index},0,Default,${line.speaker || ''},0,0,0,,${line.text}` : one.codec === 'pgs' ? '\x16' : line.text;
      inside.push({ time: line.start, order: 99, track: at + 2 + tracks.length, data: el('a0', el('a1', u8(0x80 | at + 2 + tracks.length), u16(Math.round((line.start - from) * 1000)), u8(0), Buffer.from(text)), el('9b', Math.round((line.end - line.start) * 1000))) }); }));
    const sorted = inside.sort((a, b) => a.time - b.time || a.order - b.order);
    clusters.push({ from, sorted, data: el('1f43b675', el('e7', from * 1000), ...sorted.map(one => one.data)) });
  }
  const front = concat([el('1549a966', el('2ad7b1', 1000000), el('4489', float(seconds * 1000)), el('4d80', 'MeguLit'), el('5741', 'MeguLit')), el('1654ae6b', ...list)]);
  const cues = base => { let at = base; return el('1c53bb6b', ...clusters.map(one => { const out = el('bb', el('b3', one.from * 1000), el('b7', el('f7', 1), el('f1', at))); at += one.data.length; return out; })); };
  if (indexed) {
    const seek = at => el('114d9b74', el('4dbb', el('53ab', u8(0x1c, 0x53, 0xbb, 0x6b)), el('53ac', at))), start = seek(0).length + front.length, points = [];
    let at = start;
    for (const one of clusters) {
      points.push(el('bb', el('b3', one.from * 1000), el('b7', el('f7', 1), el('f1', at))));
      let inside = el('e7', one.from * 1000).length;
      for (const item of one.sorted) { if (item.track) points.push(el('bb', el('b3', Math.round(item.time * 1000)), el('b7', el('f7', item.track), el('f1', at), el('f0', inside)))); inside += item.data.length; }
      at += one.data.length;
    }
    const body = concat([seek(at), front, ...clusters.map(one => one.data), el('1c53bb6b', ...points)]);
    return concat([HEAD, Buffer.from('18538067', 'hex'), vint(body.length), body]);
  }
  const body = concat([front, cues(front.length + cues(0).length), ...clusters.map(one => one.data)]);
  return concat([HEAD, Buffer.from('18538067', 'hex'), vint(body.length), body]);
}
const srt = lines => lines.map((one, at) => `${at + 1}\n${[one.start, one.end].map(time => '0' + assTime(time).replace('.', ',') + '0').join(' --> ')}\n${one.text}\n`).join('\n');

function sample({ seconds = 20, tracks = [{ language: 'ja', name: '', pitch: 440 }] } = {}) {
  const made = streams(seconds, tracks);
  return { mp4: () => mp4(seconds, tracks, made), hls: () => hls(seconds, tracks, made), mkv: (subtitles = [], options) => mkv(seconds, tracks, made, subtitles, options) };
}

module.exports = { sample, srt };

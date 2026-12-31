// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* MP4 的轨道表。选音轨和 MKV 一样只改几个字节：不要的那条 trak 改名成 free（占位），浏览器就跳过它。 */
const AUDIO = { 'mp4a': 'AAC', 'ac-3': 'AC3', 'ec-3': 'EAC3', 'fLaC': 'FLAC', 'Opus': 'Opus', 'dtsc': 'DTS', 'dtsh': 'DTS', 'dtsl': 'DTS', 'dtse': 'DTS', 'mlpa': 'TrueHD', '.mp3': 'MP3' };
const PATHS = new Set(['trak', 'mdia', 'minf', 'stbl']);

function* boxes(data, from = 0, to = data.length) {
  for (let at = from; at + 8 <= to;) {
    let size = data.readUInt32BE(at), head = 8;
    const type = data.toString('latin1', at + 4, at + 8);
    if (size === 1 && at + 16 <= to) { size = Number(data.readBigUInt64BE(at + 8)); head = 16; }
    if (!size) size = to - at;
    if (size < head) return;
    yield { type, at, body: at + head, end: Math.min(to, at + size), size, head };
    at += size;
  }
}
function find(data, from, to, name) {
  for (const box of boxes(data, from, to)) {
    if (box.type === name) return box;
    if (PATHS.has(box.type)) { const inner = find(data, box.body, box.end, name); if (inner) return inner; }
  }
  return null;
}
const packed = value => String.fromCharCode(...[10, 5, 0].map(shift => (value >> shift & 31) + 0x60));

async function probe(read) {
  let at = 0, moov = null;
  for (let step = 0; step < 200 && !moov; step++) {
    const head = await read(at, 16);
    if (head.length < 8) break;
    let size = head.readUInt32BE(0);
    const type = head.toString('latin1', 4, 8);
    if (size === 1 && head.length === 16) size = Number(head.readBigUInt64BE(8));
    if (!/^[\w .-]{4}$/.test(type) || size && size < 8) break;
    if (type === 'moov') { if (size > 64 * 1024 * 1024) throw Error('VIDEO_STREAM_SIZE'); moov = { at, data: await read(at, size) }; }
    if (!size) break;
    at += size;
  }
  if (!moov) return null;
  const { data } = moov, out = { duration: 0, tracks: [], names: new Map() }, root = [...boxes(data)][0];
  for (const box of boxes(data, root.body, root.end)) {
    if (box.type === 'mvhd') { const long = data[box.body] === 1; out.duration = long ? Number(data.readBigUInt64BE(box.body + 24)) / data.readUInt32BE(box.body + 20) : data.readUInt32BE(box.body + 16) / data.readUInt32BE(box.body + 12); }
    if (box.type !== 'trak') continue;
    const part = name => find(data, box.body, box.end, name), handler = part('hdlr'), description = part('stsd'), media = part('mdhd');
    if (!handler || !description || !media) continue;
    const type = { vide: 'video', soun: 'audio', sbtl: 'subtitle', text: 'subtitle', subt: 'subtitle' }[data.toString('latin1', handler.body + 8, handler.body + 12)];
    if (!type) continue;
    const codec = data.toString('latin1', description.body + 12, description.body + 16), code = data.readUInt16BE(media.body + (data[media.body] === 1 ? 32 : 20));
    const number = out.tracks.length + 1;
    out.tracks.push({ number, type, codec: AUDIO[codec] || codec, language: code >= 0x400 && code !== 0x7fff ? packed(code) : 'und', name: '', default: !out.tracks.some(track => track.type === type), channels: type === 'audio' ? data.readUInt16BE(description.body + 32) : 0, text: '', header: '' });
    out.names.set(number, moov.at + box.at + 4);
  }
  return out;
}
function onlyAudio(info, number) {
  return info.tracks.filter(track => track.type === 'audio' && track.number !== number)
    .flatMap(track => [...Buffer.from('free')].map((byte, index) => ({ offset: info.names.get(track.number) + index, byte })));
}

module.exports = { probe, onlyAudio };

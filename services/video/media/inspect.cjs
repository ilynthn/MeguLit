// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 看文件头认格式，不看扩展名和服务器报的类型：mkv / webm / mp4 / HLS，别的容器（ts、avi、flv）归 other，网页单独说。
   返回 { container, type, duration, audio, subtitles, patches(音轨编号), tap(onCue, aligned), info } */
const fs = require('node:fs');
const { wait } = require('../guard.cjs');
const matroska = require('./matroska.cjs'), mp4 = require('./mp4.cjs');

/* 浏览器放不出声音的编码 */
const SILENT = /^(A_DTS|A_TRUEHD|A_MLP|DTS|TrueHD)/;
const MKV_AUDIO = { A_AAC: 'AAC', A_FLAC: 'FLAC', A_OPUS: 'Opus', A_VORBIS: 'Vorbis', A_AC3: 'AC3', A_EAC3: 'EAC3', A_DTS: 'DTS', A_TRUEHD: 'TrueHD', 'A_MPEG/L3': 'MP3', 'A_PCM/INT/LIT': 'PCM' };

function sniff(head) {
  const text = head.toString('latin1', 0, 1024).replace(/^\xef\xbb\xbf/, '');
  if (text.startsWith('#EXTM3U')) return 'hls';
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return 'mkv';
  if (/^(ftyp|moov|styp|free|skip|wide|mdat)$/.test(text.slice(4, 8))) return 'mp4';
  if (head[0] === 0x47 && (head.length < 189 || head[188] === 0x47)) return 'other';
  if (/^(FLV|RIFF....AVI |OggS|\x30\x26\xb2\x75)/s.test(text) || head.length >= 4 && head.readUInt32BE(0) === 0x1ba) return 'other';
  if (/^\s*(<!doctype|<html|<\?xml|<head|<script|<!--|\{|\[)/i.test(text)) return 'page';
  return '';
}
const describe = track => ({ id: track.number, language: track.language, name: track.name, codec: MKV_AUDIO[track.codec.replace(/^(A_AAC|A_DTS).*/, '$1')] || track.codec.replace(/^A_/, ''), channels: track.channels, default: track.default, plays: !SILENT.test(track.codec) });

async function inspect(read) {
  const container = sniff(await read(0, 4096));
  if (container === 'page') throw Error('VIDEO_LINK_PAGE');
  if (!container) throw Error('VIDEO_FORMAT_UNSUPPORTED');
  const out = { container, type: { hls: 'application/vnd.apple.mpegurl', mp4: 'video/mp4', mkv: 'video/x-matroska', other: 'application/octet-stream' }[container], duration: 0, audio: [], subtitles: [], patches: () => [], info: null };
  if (container !== 'mkv' && container !== 'mp4') return out;
  const kit = container === 'mkv' ? matroska : mp4;
  let info = null;
  /* 头读不全（服务器不让分段取）时照样放，只是没有轨道可选 */
  try { info = await kit.probe(read); } catch (error) { if (/^VIDEO_LINK_/.test(error?.message)) throw error; }
  if (!info) return out;
  if (info.webm) out.type = 'video/webm';
  return Object.assign(out, { info, duration: info.duration, audio: info.tracks.filter(track => track.type === 'audio').map(describe),
    video: info.tracks.find(track => track.type === 'video')?.codec || '',
    subtitles: info.tracks.filter(track => track.type === 'subtitle').map(track => ({ id: track.number, language: track.language, name: track.name, default: track.default, forced: track.forced === true, text: track.text, header: track.text === 'ass' ? track.header : '', graphic: container === 'mkv' && !track.text })),
    patches: number => kit.onlyAudio(info, number), chapters: async () => kit.chapters?.(read, info) ?? [] });
}

function fileReader(file) {
  let handle = null;
  return { size: () => fs.statSync(file).size,
    async read(offset, length) { handle ??= await fs.promises.open(file); const data = Buffer.alloc(length), { bytesRead } = await handle.read(data, 0, length, offset); return data.subarray(0, bytesRead); },
    async close() { await handle?.close(); handle = null; } };
}
/* 远端：头几十 KB 一次取回来，后面的零碎读取都落在这一窗里 */
function remoteReader(client, href, signal) {
  const WINDOW = 256 * 1024, WAIT = 20000;
  let window = null, ranged = true;
  return { async read(offset, length) {
    if (window && offset >= window.at && offset + length <= window.at + window.data.length || window?.last && offset >= window.at) return window.data.subarray(offset - window.at, offset - window.at + length);
    if (!ranged) return Buffer.alloc(0);
    const want = Math.max(WINDOW, length), late = AbortSignal.timeout(wait(WAIT)), answer = await client.stream(href, { headers: { Accept: '*/*', Range: `bytes=${offset}-${offset + want - 1}` }, signal: AbortSignal.any([late, ...(signal ? [signal] : [])]) });
    if (answer.status === 416) return Buffer.alloc(0);
    if (answer.status !== 200 && answer.status !== 206) { answer.body.destroy(); throw Error(client.refused?.(answer.status) || 'VIDEO_STREAM_REFUSED'); }
    ranged = answer.status === 206;
    if (!ranged && offset) { answer.body.destroy(); return Buffer.alloc(0); }
    const chunks = []; let size = 0;
    try { for await (const chunk of answer.body) { chunks.push(chunk); size += chunk.length; if (size >= want) break; } } catch (error) { throw late.aborted ? late.reason : error; }
    answer.body.destroy();
    window = { at: offset, data: Buffer.concat(chunks), last: size < want };
    return window.data.subarray(0, length);
  }, ranged: () => ranged, close() {} };
}

/* 索引（MKV 的 Cues）多半在文件最后面，浏览器第一次拖动时才去读；读到一半又被拖一次，它就再也不认得索引，
   只能从头一路读到那里，画面一直转圈。所以先替它取好放在内存里，要的时候当场给，拖动也少等一趟。
   返回 { at, ready: Promise<{ data, size }|null> }：从 at 到文件末尾那一截；太大（索引在中间）就不管 */
const INDEX_BYTES = 8 * 1024 * 1024;
function remoteIndex(client, href, indexAt, signal) {
  /* 浏览器按 32 KB 对齐去要，往前多取一点 */
  const at = Math.max(0, indexAt - 64 * 1024);
  return { at, ready: (async () => {
    const answer = await client.stream(href, { headers: { Accept: '*/*', Range: `bytes=${at}-` }, signal }), size = Number(/\/(\d+)$/.exec(answer.headers.get('content-range') || '')?.[1]);
    if (answer.status !== 206 || !(size - at <= INDEX_BYTES)) { answer.body.destroy(); return null; }
    const chunks = []; let got = 0;
    /* 说好多大就收多大，给不完的不收 */
    for await (const chunk of answer.body) { chunks.push(chunk); got += chunk.length; if (got > size - at) break; }
    answer.body.destroy();
    const data = Buffer.concat(chunks);
    return data.length === size - at ? { data, size } : null;
  })().catch(() => null) };
}

module.exports = { inspect, sniff, fileReader, remoteReader, remoteIndex };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 画面和声音分开的 fMP4（网页视频常见）：读出文件自己带的分段表（sidx），写成一份 HLS 清单交给播放器，
   原文件按字节段取，不合并、不转码、不落盘。本来就按段分好文件的直接照段写。 */
const HEAD = 1024 * 1024, SHORTEST = 6;

/* 分段表之前是初始化段（ftyp + moov），之后每一条是一小段画面或声音 */
function indexed(data) {
  let start = 0;
  for (let at = 0; at + 12 <= data.length;) {
    const size = data.readUInt32BE(at), type = data.toString('latin1', at + 4, at + 8);
    if (size < 8) break;
    if (type === 'sidx') {
      if (at + size > data.length) break;
      const long = data[at + 8] === 1, scale = data.readUInt32BE(at + 16), first = long ? Number(data.readBigUInt64BE(at + 28)) : data.readUInt32BE(at + 24);
      let row = at + (long ? 36 : 28), offset = at + size + first;
      const count = data.readUInt16BE(row + 2), pieces = [];
      row += 4;
      if (!scale || row + count * 12 > at + size) break;
      for (let step = 0; step < count; step++, row += 12) {
        const kind = data.readUInt32BE(row), bytes = kind & 0x7fffffff, seconds = data.readUInt32BE(row + 4) / scale, last = pieces.at(-1);
        if (kind >>> 31) throw Error('VIDEO_FORMAT_UNSUPPORTED');
        if (last && last.seconds < SHORTEST) { last.bytes += bytes; last.seconds += seconds; } else pieces.push({ offset, bytes, seconds });
        offset += bytes;
      }
      return { init: { offset: 0, bytes: start || at }, pieces };
    }
    at += size;
    if (type === 'moov') start = at;
  }
  throw Error('VIDEO_FORMAT_UNSUPPORTED');
}
const list = (init, rows, longest) => ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-TARGETDURATION:' + Math.max(1, Math.ceil(longest)), '#EXT-X-PLAYLIST-TYPE:VOD', init, ...rows, '#EXT-X-ENDLIST', ''].join('\n');

/* one：{ href } 或 { parts: [{ href, seconds }] }，返回可以直接给播放器的一条轨；address 把原地址换成本机口子上的地址 */
async function playlist(client, one, address, signal) {
  const longest = pieces => pieces.reduce((most, piece) => Math.max(most, piece.seconds), 1);
  if (one.parts) {
    const [init, ...rest] = one.parts;
    return list(`#EXT-X-MAP:URI="${address(init.href)}"`, rest.flatMap(piece => [`#EXTINF:${piece.seconds.toFixed(5)},`, address(piece.href)]), longest(rest));
  }
  const answer = await client.stream(one.href, { headers: { Accept: '*/*', Range: `bytes=0-${HEAD - 1}` }, signal });
  if (answer.status !== 206 && answer.status !== 200) { answer.body.destroy(); throw Error(client.refused(answer.status)); }
  const chunks = []; let size = 0;
  for await (const chunk of answer.body) { chunks.push(chunk); size += chunk.length; if (size >= HEAD) break; }
  answer.body.destroy();
  const { init, pieces } = indexed(Buffer.concat(chunks)), url = address(one.href);
  return list(`#EXT-X-MAP:URI="${url}",BYTERANGE="${init.bytes}@0"`, pieces.flatMap(piece => [`#EXTINF:${piece.seconds.toFixed(5)},`, `#EXT-X-BYTERANGE:${piece.bytes}@${piece.offset}`, url]), longest(pieces));
}
const word = value => String(value || '').replace(/["\r\n]/g, ' ').slice(0, 60);
/* video、audio 里的 url 是各条轨清单的地址 */
function master(video, audio) {
  const codecs = [video.codec, audio[0]?.codec].filter(Boolean).map(word).join(',');
  return ['#EXTM3U', '#EXT-X-VERSION:7', ...audio.map((one, index) => `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="${word(one.name) || index + 1}",${one.language ? `LANGUAGE="${word(one.language)}",` : ''}DEFAULT=${index ? 'NO' : 'YES'},AUTOSELECT=YES,URI="${one.url}"`),
    `#EXT-X-STREAM-INF:BANDWIDTH=${Math.max(1, Math.round(video.bandwidth || 2e6))}${codecs ? `,CODECS="${codecs}"` : ''}${video.width && video.height ? `,RESOLUTION=${video.width}x${video.height}` : ''}${audio.length ? ',AUDIO="a"' : ''}`, video.url, ''].join('\n');
}
module.exports = { indexed, playlist, master };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 备用路：浏览器放不了的（DTS / TrueHD 声音、这台电脑解不了的 HEVC、ts / avi / flv）交给 ffmpeg 边转边播。
   画面能原样就原样，只重新封装；真解不了才转成 H.264。从要看的那一秒开始转，不先转整部，也不先下载。
   ffmpeg 不随 MeguLit 附带：用 runtime/ffmpeg/ 里的，或者系统 PATH 里已有的；都没有就老实说放不了。 */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { start: launch, collect } = require('../contained.cjs');
/* 一个 ffmpeg 最多用 4 个线程、1.5 GB 内存，不跟正在玩的游戏抢 */
const THREADS = '4', MEMORY = 1536;

function find(root) {
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  return [path.join(root, 'runtime', 'ffmpeg', name), ...String(process.env.PATH || '').split(path.delimiter).filter(part => path.isAbsolute(part)).map(part => path.join(part, name))]
    .find(file => { try { return fs.statSync(file).isFile(); } catch { return false; } }) || '';
}
/* 时间戳保留原片的（copyts + frag_discont），网页把这一段接在时间轴原来的位置上 */
function args({ input, start = 0, audio = 0, copy }) {
  return ['-hide_banner', '-loglevel', 'error', '-nostdin', '-threads', THREADS, '-copyts', ...(start > 0 ? ['-ss', start.toFixed(3)] : []), '-i', input, '-map', '0:v:0', '-map', `0:a:${audio}?`, '-sn', '-dn',
    ...(copy ? ['-c:v', 'copy', ...(copy === 'hevc' ? ['-tag:v', 'hvc1'] : [])] : ['-c:v', 'libx264', '-threads', THREADS, '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-vf', "scale=-2:'min(1080,ih)'", '-g', '48']),
    '-c:a', 'aac', '-ac', '2', '-b:a', '192k', '-f', 'mp4', '-movflags', 'delay_moov+default_base_moof+frag_discont', '-frag_duration', '500000', 'pipe:1'];
}
function run(program, options) {
  const child = launch(program, args(options), { memory: MEMORY, stdio: ['ignore', 'pipe', 'ignore'] });
  try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* 已经结束了 */ }
  return child;
}
/* ts / avi 这类没有自己读头，借 ffmpeg 的说明认编码和时长 */
async function describe(program, input) {
  const { complaint: text } = await collect(program, ['-hide_banner', '-nostdin', '-i', input], { memory: MEMORY, limit: 65536, time: 20000 }).catch(() => ({ complaint: '' }));
  const time = /Duration: (\d+):(\d+):([\d.]+)/.exec(text), video = /Stream #\S+.*?: Video: (\w+)(?: \(([^)]*)\))?[^\n]*?(yuv\w+)?/.exec(text);
  if (!video) return null;
  return { duration: time ? time[1] * 3600 + time[2] * 60 + Number(time[3]) : 0, video: video[1] + (/10/.test(video[2] || '') ? '10' : ''),
    audio: [...text.matchAll(/Stream #\d+:\d+(?:\[\w+\])?(?:\((\w+)\))?.*?: Audio: (\w+)/g)].map((one, index) => ({ id: index + 1, language: one[1] || 'und', name: '', codec: one[2].toUpperCase(), channels: 0, default: !index, plays: true })) };
}

module.exports = { find, run, describe, args };

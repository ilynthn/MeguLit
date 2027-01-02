// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 画出来的游戏截图，测首页挑图用：480×270 的渐变底，lines 里每个高度写一行白字（一排细竖笔画，宽占画面约八成）。 */
const zlib = require('node:zlib');
const W = 480, H = 270;
function frame(lines = [], tint = [70, 50, 90]) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, ink = x >= 40 && x < 430 && x % 7 < 1 && lines.some(top => y >= top && y < top + 11), shade = 18 * Math.sin(x * .02 + y * .03);
    for (let k = 0; k < 3; k++) d[i + k] = ink ? 245 : tint[k] + shade;
    d[i + 3] = 255;
  }
  return d;
}
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out; };
function picture(lines, tint) {
  const d = frame(lines, tint), raw = Buffer.alloc((W * 3 + 1) * H), head = Buffer.alloc(13);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) raw[y * (W * 3 + 1) + 1 + x * 3 + k] = d[(y * W + x) * 4 + k];
  head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return 'data:image/png;base64,' + Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
/* 满屏文字、带一行对话框台词、没有字 */
const PAGE = [30, 52, 74, 118], LINE = [215];
module.exports = { W, H, PAGE, LINE, frame, picture };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 合成漫画页：分格、线稿、网点、人物轮廓、对白气泡。同一页可以画成日文版（竖排字）和汉化版
   （横排字、拟声词贴白底译字），再做裁边、缩放、噪点，模拟两个版本的扫描差异。
   测试只用这些合成图，不提交任何真实漫画页。 */
const zlib = require('node:zlib');

function random(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(width, height, fill = 255) {
  return { width, height, data: new Uint8ClampedArray(width * height).fill(fill) };
}

function setPixel(image, x, y, value) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  image.data[y * image.width + x] = value;
}

function fillRect(image, x0, y0, x1, y1, value) {
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(image.height, Math.round(y1)); y++) {
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(image.width, Math.round(x1)); x++) image.data[y * image.width + x] = value;
  }
}

function strokeRect(image, x0, y0, x1, y1, thickness, value) {
  fillRect(image, x0, y0, x1, y0 + thickness, value);
  fillRect(image, x0, y1 - thickness, x1, y1, value);
  fillRect(image, x0, y0, x0 + thickness, y1, value);
  fillRect(image, x1 - thickness, y0, x1, y1, value);
}

function line(image, x0, y0, x1, y1, thickness, value) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
  const r = thickness / 2;
  for (let s = 0; s <= steps; s++) {
    const x = x0 + (x1 - x0) * s / steps, y = y0 + (y1 - y0) * s / steps;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) setPixel(image, x + dx, y + dy, value);
  }
}

function ellipse(image, cx, cy, rx, ry, value, outline = null, thickness = 2) {
  for (let y = Math.floor(cy - ry - thickness); y <= cy + ry + thickness; y++) {
    for (let x = Math.floor(cx - rx - thickness); x <= cx + rx + thickness; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d <= 1) setPixel(image, x, y, value);
      else if (outline != null && d <= 1 + thickness / Math.min(rx, ry)) setPixel(image, x, y, outline);
    }
  }
}

function tone(image, x0, y0, x1, y1, spacing, radius, value) {
  for (let y = y0 + spacing / 2; y < y1; y += spacing) for (let x = x0 + spacing / 2 + ((y / spacing) % 2) * spacing / 2; x < x1; x += spacing) {
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy <= radius * radius) setPixel(image, x + dx, y + dy, value);
    }
  }
}

/* 分格模板：真实漫画同一本里分格方式反复出现，页和页之间的差别主要在格子里画了什么 */
const layouts = [
  [[0, 0, 1, .32], [0, .34, .48, .66], [.52, .34, 1, .66], [0, .68, 1, 1]],
  [[0, 0, .6, .45], [.62, 0, 1, .45], [0, .47, 1, .73], [0, .75, .5, 1], [.52, .75, 1, 1]],
  [[0, 0, 1, .5], [0, .52, .33, 1], [.35, .52, 1, 1]],
  [[0, 0, .48, .3], [.52, 0, 1, .3], [0, .32, .48, .62], [.52, .32, 1, .62], [0, .64, 1, 1]],
  [[0, 0, 1, .25], [0, .27, 1, .5], [0, .52, 1, .75], [0, .77, 1, 1]],
];

/* 一页的画面（不含字）：返回画布和气泡位置 */
function drawArt(seed, width, height, { layout, color = false } = {}) {
  const rand = random(seed);
  const image = canvas(width, height);
  const margin = Math.round(width * .06);
  const area = [margin, margin, width - margin, height - margin];
  const panels = (layouts[layout ?? Math.floor(rand() * layouts.length)]).map(([a, b, c, d]) => [
    area[0] + a * (area[2] - area[0]), area[1] + b * (area[3] - area[1]), area[0] + c * (area[2] - area[0]), area[1] + d * (area[3] - area[1])]);
  const bubbles = [];
  for (const [x0, y0, x1, y1] of panels) {
    const w = x1 - x0, h = y1 - y0;
    if (color) fillRect(image, x0, y0, x1, y1, 150 + Math.floor(rand() * 80));
    if (rand() < .5) tone(image, x0, y0 + h * rand() * .4, x1, y1, 4 + Math.floor(rand() * 3), 1, 120);
    if (rand() < .4) for (let k = 0; k < 14; k++) {
      const yy = y0 + h * rand();
      line(image, x0, yy, x0 + w * (.3 + rand() * .7), yy + h * (rand() - .5) * .2, 1, 60);
    }
    const shapes = 3 + Math.floor(rand() * 5);
    for (let k = 0; k < shapes; k++) {
      const kind = rand();
      const cx = x0 + w * (.15 + rand() * .7), cy = y0 + h * (.15 + rand() * .7);
      if (kind < .3) ellipse(image, cx, cy, w * (.05 + rand() * .15), h * (.05 + rand() * .2), Math.floor(rand() * 200), 0, 2);
      else if (kind < .6) line(image, x0 + w * rand(), y0 + h * rand(), x0 + w * rand(), y0 + h * rand(), 1 + Math.floor(rand() * 4), 0);
      else if (kind < .8) {
        // 人物：头、身体、手臂
        const r = Math.min(w, h) * (.08 + rand() * .1);
        ellipse(image, cx, cy, r, r * 1.1, 240, 0, 2);
        line(image, cx, cy + r, cx + (rand() - .5) * r, cy + r * 3.2, 3, 0);
        line(image, cx, cy + r * 1.6, cx - r * 1.4, cy + r * (1.6 + rand()), 2, 0);
        line(image, cx, cy + r * 1.6, cx + r * 1.4, cy + r * (1.6 + rand()), 2, 0);
        fillRect(image, cx - r * .5, cy - r * .2, cx - r * .2, cy, 0);
        fillRect(image, cx + r * .2, cy - r * .2, cx + r * .5, cy, 0);
      } else fillRect(image, cx - w * .1, cy - h * .05, cx + w * (.05 + rand() * .1), cy + h * (.05 + rand() * .1), 30 + Math.floor(rand() * 60));
    }
    strokeRect(image, x0, y0, x1, y1, 3, 0);
    if (rand() < .75) {
      const rx = w * (.12 + rand() * .1), ry = h * (.16 + rand() * .12);
      const bx = x0 + rx + 4 + (w - 2 * rx - 8) * rand(), by = y0 + ry + 4 + (h - 2 * ry - 8) * rand();
      ellipse(image, bx, by, rx, ry, 255, 0, 2);
      bubbles.push([bx, by, rx, ry]);
    }
  }
  return { image, bubbles, panels, seed };
}

/* 字：日文竖排，汉化横排；字形是随机笔画，两种语言用不同的随机种子 */
function glyph(image, x, y, size, rand) {
  for (let k = 0; k < 3; k++) {
    const ax = x + rand() * size, ay = y + rand() * size, bx = x + rand() * size, by = y + rand() * size;
    line(image, ax, ay, bx, by, 1, 0);
  }
}

function writeText(art, language, seed) {
  const rand = random(seed);
  const image = { ...art.image, data: Uint8ClampedArray.from(art.image.data) };
  const size = Math.max(5, Math.round(art.image.width / 48));
  for (const [cx, cy, rx, ry] of art.bubbles) {
    ellipse(image, cx, cy, rx, ry, 255, 0, 2);
    const w = rx * 1.2, h = ry * 1.3;
    if (language === 'ja') {
      for (let x = cx + w / 2 - size; x > cx - w / 2; x -= size * 1.5) for (let y = cy - h / 2; y < cy + h / 2 - size; y += size * 1.2) glyph(image, x, y, size, rand);
    } else {
      for (let y = cy - h / 2.4; y < cy + h / 2.4 - size; y += size * 1.5) for (let x = cx - w / 2.2; x < cx + w / 2.2 - size; x += size * 1.1) glyph(image, x, y, size, rand);
    }
  }
  // 拟声词：日文版是画在画面上的粗笔画，汉化版在旁边贴一块白底译字（一部分汉化组会这样做）
  const [x0, y0, x1, y1] = art.panels[0];
  const sfx = random(art.seed ^ 0x5f3759df);
  const sx = x0 + (x1 - x0) * (.55 + sfx() * .25), sy = y0 + (y1 - y0) * (.2 + sfx() * .4);
  for (let k = 0; k < 4; k++) line(image, sx + k * size * 1.3, sy, sx + k * size * 1.3 + size, sy + size * 2.5, 3, 0);
  if (language === 'zh') {
    fillRect(image, sx - size, sy + size * 2.8, sx + size * 5, sy + size * 4.6, 255);
    for (let k = 0; k < 4; k++) glyph(image, sx - size * .6 + k * size * 1.4, sy + size * 3, size, rand);
  }
  return image;
}

function resize(image, width, height) {
  const out = canvas(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = (x + .5) * image.width / width - .5, sy = (y + .5) * image.height / height - .5;
    const x0 = Math.max(0, Math.floor(sx)), y0 = Math.max(0, Math.floor(sy));
    const x1 = Math.min(image.width - 1, x0 + 1), y1 = Math.min(image.height - 1, y0 + 1);
    const fx = Math.min(1, Math.max(0, sx - x0)), fy = Math.min(1, Math.max(0, sy - y0));
    const p = (xx, yy) => image.data[yy * image.width + xx];
    out.data[y * width + x] = p(x0, y0) * (1 - fx) * (1 - fy) + p(x1, y0) * fx * (1 - fy) + p(x0, y1) * (1 - fx) * fy + p(x1, y1) * fx * fy;
  }
  return out;
}

function crop(image, left, top, right, bottom) {
  const x0 = Math.round(image.width * left), y0 = Math.round(image.height * top);
  const width = Math.round(image.width * (1 - left - right)), height = Math.round(image.height * (1 - top - bottom));
  const out = canvas(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out.data[y * width + x] = image.data[(y + y0) * image.width + x + x0];
  return out;
}

/* 汉化版扫描：四边各裁掉一些、缩放到另一分辨率、整体变亮/变暗一点、加噪点 */
function rescan(image, seed, { cropMax = .03, scale = 1.2, noise = 6 } = {}) {
  const rand = random(seed);
  const cut = crop(image, rand() * cropMax, rand() * cropMax, rand() * cropMax, rand() * cropMax);
  const out = resize(cut, Math.round(cut.width * scale), Math.round(cut.height * scale));
  const gain = .92 + rand() * .12;
  for (let i = 0; i < out.data.length; i++) out.data[i] = out.data[i] * gain + (rand() - .5) * 2 * noise;
  return out;
}

/* 汉化组加的页：制作人员表、招募页 */
function creditsPage(seed, width, height) {
  const rand = random(seed);
  const image = canvas(width, height);
  ellipse(image, width / 2, height * .2, width * .18, width * .18, 90, 0, 3);
  const size = Math.round(width / 40);
  for (let y = height * .4; y < height * .9; y += size * 2) for (let x = width * .15; x < width * (.5 + rand() * .35); x += size * 1.1) glyph(image, x, y, size, rand);
  return image;
}

function join(left, right) {
  const out = canvas(left.width + right.width, Math.max(left.height, right.height));
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < left.width; x++) out.data[y * out.width + x] = left.data[Math.min(y, left.height - 1) * left.width + x];
    for (let x = 0; x < right.width; x++) out.data[y * out.width + left.width + x] = right.data[Math.min(y, right.height - 1) * right.width + x];
  }
  return out;
}

function split(image) {
  const half = Math.round(image.width / 2);
  return [crop(image, 0, 0, 1 - half / image.width, 0), crop(image, half / image.width, 0, 0, 0)];
}

/* 灰度 PNG（交互测试的假书源用） */
function png(image) {
  const raw = Buffer.alloc((image.width + 1) * image.height);
  for (let y = 0; y < image.height; y++) {
    raw[y * (image.width + 1)] = 0;
    for (let x = 0; x < image.width; x++) raw[y * (image.width + 1) + 1 + x] = image.data[y * image.width + x];
  }
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buffer => { let c = 0xFFFFFFFF; for (const byte of buffer) c = table[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0); header.writeUInt32BE(image.height, 4);
  header[8] = 8; header[9] = 0; header[10] = 0; header[11] = 0; header[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { random, drawArt, writeText, rescan, creditsPage, join, split, resize, crop, png };

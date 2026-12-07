// SPDX-License-Identifier: GPL-3.0-or-later
/* 漫画日文原版和汉化版逐页匹配：纯计算，不碰 DOM，阅读器和测试共用。
   每页先裁掉空白边，缩成 64×64 灰度图作为签名；比较时用 32×32 的亮度和线稿（梯度）两张图，
   接近纯白的格子（对白气泡、留白）降权，单格差异封顶，换了语言的字和拟声词拖不垮整页。
   然后在两本之间做单调对齐（动态规划）：允许插页、缺页、一张跨页对两张单页；相似度不够的页宁可不配。 */

export const MATCH_VERSION = 1;
const BASE = 64;
const GRID = 32;
const CELLS = GRID * GRID;
const CAP = 3;
const BRIGHT = .82;
export const thresholds = Object.freeze({ match: .42, half: .36, floor: .55 });
const PRIOR = .48;
const WIDE = 1.12;

/* 灰度图：{width, height, data}，data 每像素 0–255 */
export function grayFromRGBA(rgba, width, height) {
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4) data[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  return { width, height, data };
}

function integral({ width, height, data }) {
  const table = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[y * width + x];
      table[(y + 1) * (width + 1) + x + 1] = table[y * (width + 1) + x + 1] + row;
    }
  }
  return table;
}

function areaMean(table, width, x0, y0, x1, y1) {
  const stride = width + 1;
  const ax = Math.floor(x0), ay = Math.floor(y0), bx = Math.max(ax + 1, Math.ceil(x1)), by = Math.max(ay + 1, Math.ceil(y1));
  const sum = table[by * stride + bx] - table[ay * stride + bx] - table[by * stride + ax] + table[ay * stride + ax];
  return sum / ((bx - ax) * (by - ay));
}

/* 内容框：去掉四周和底色一样的空白边（白边、黑边、扫描留边），裁边和缩放不同的两版因此能对上 */
function contentBox(gray, table, region) {
  const { width } = gray;
  const [rx0, ry0, rx1, ry1] = region;
  const w = rx1 - rx0, h = ry1 - ry0;
  const border = [];
  for (let x = rx0; x < rx1; x++) border.push(gray.data[ry0 * width + x], gray.data[(ry1 - 1) * width + x]);
  for (let y = ry0; y < ry1; y++) border.push(gray.data[y * width + rx0], gray.data[y * width + rx1 - 1]);
  border.sort((a, b) => a - b);
  const background = border[border.length >> 1];
  const busy = (x0, y0, x1, y1) => {
    let count = 0, total = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      total++;
      if (Math.abs(gray.data[y * width + x] - background) > 48) count++;
    }
    return count / Math.max(1, total) > .02;
  };
  let top = ry0, bottom = ry1, left = rx0, right = rx1;
  while (top < bottom - 1 && !busy(rx0, top, rx1, top + 1)) top++;
  while (bottom - 1 > top && !busy(rx0, bottom - 1, rx1, bottom)) bottom--;
  while (left < right - 1 && !busy(left, top, left + 1, bottom)) left++;
  while (right - 1 > left && !busy(right - 1, top, right, bottom)) right--;
  // 几乎空白的页（或内容太小）就用整页，免得把一块污点放大成整页
  if ((right - left) * (bottom - top) < w * h * .2) return [rx0, ry0, rx1, ry1];
  return [left, top, right, bottom];
}

function sample(gray, table, box) {
  const [x0, y0, x1, y1] = box;
  const lum = new Uint8Array(BASE * BASE);
  const sx = (x1 - x0) / BASE, sy = (y1 - y0) / BASE;
  for (let y = 0; y < BASE; y++) for (let x = 0; x < BASE; x++) {
    lum[y * BASE + x] = Math.round(areaMean(table, gray.width, x0 + x * sx, y0 + y * sy, x0 + (x + 1) * sx, y0 + (y + 1) * sy));
  }
  return lum;
}

function part(gray, table, region) {
  const box = contentBox(gray, table, region);
  const lum = sample(gray, table, box);
  let mean = 0;
  for (const value of lum) mean += value;
  mean /= lum.length;
  let spread = 0;
  for (const value of lum) spread += (value - mean) ** 2;
  const deviation = Math.sqrt(spread / lum.length);
  const { width, height } = gray;
  return { box: [box[0] / width, box[1] / height, box[2] / width, box[3] / height],
    aspect: (box[2] - box[0]) / Math.max(1, box[3] - box[1]), lum, blank: deviation < 7 };
}

/* 一页的签名。宽页（跨页）另外存左右两半，用来和对面拆开的两张单页比 */
export function pageSignature(gray) {
  const table = integral(gray);
  const whole = part(gray, table, [0, 0, gray.width, gray.height]);
  const signature = { ...whole, width: gray.width, height: gray.height };
  if (gray.width / gray.height > WIDE) {
    const middle = Math.round(gray.width / 2);
    signature.halves = [part(gray, table, [0, 0, middle, gray.height]), part(gray, table, [middle, 0, gray.width, gray.height])];
  }
  return signature;
}

function normalize(values) {
  let mean = 0;
  for (const value of values) mean += value;
  mean /= values.length;
  let spread = 0;
  for (const value of values) spread += (value - mean) ** 2;
  const deviation = Math.sqrt(spread / values.length) || 1;
  for (let i = 0; i < values.length; i++) values[i] = (values[i] - mean) / deviation;
  return values;
}

/* 比较用的特征：32×32 亮度、线稿强度、权重（亮格降权） */
function featuresOf(lum) {
  const blur = new Float32Array(BASE * BASE);
  for (let y = 0; y < BASE; y++) for (let x = 0; x < BASE; x++) {
    let sum = 0, count = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy < 0 || xx < 0 || yy >= BASE || xx >= BASE) continue;
      const weight = dx || dy ? 1 : 2;
      sum += lum[yy * BASE + xx] * weight; count += weight;
    }
    blur[y * BASE + x] = sum / count;
  }
  const at = (ax, ay) => blur[Math.min(BASE - 1, Math.max(0, ay)) * BASE + Math.min(BASE - 1, Math.max(0, ax))];
  const brightness = new Float32Array(CELLS), edge = new Float32Array(CELLS), weight = new Float32Array(CELLS);
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    let light = 0, strength = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const px = x * 2 + dx, py = y * 2 + dy;
      light += blur[py * BASE + px];
      const gx = at(px + 1, py - 1) + 2 * at(px + 1, py) + at(px + 1, py + 1) - at(px - 1, py - 1) - 2 * at(px - 1, py) - at(px - 1, py + 1);
      const gy = at(px - 1, py + 1) + 2 * at(px, py + 1) + at(px + 1, py + 1) - at(px - 1, py - 1) - 2 * at(px, py - 1) - at(px + 1, py - 1);
      strength += Math.hypot(gx, gy);
    }
    const cell = y * GRID + x;
    brightness[cell] = light / 4;
    edge[cell] = Math.sqrt(strength / 4);
    weight[cell] = brightness[cell] > 255 * BRIGHT ? .35 : 1;
  }
  let total = 0;
  for (const value of weight) total += value;
  return { brightness: normalize(brightness), edge: normalize(edge), weight, total };
}

function features(part) {
  part.features ??= featuresOf(part.lum);
  return part.features;
}

/* 把 B 的内容框缩放、平移一点再比（两版裁边不同、扫描缩放不同时内容框差几个百分点） */
function shifted(part, scale, dx, dy) {
  const { lum } = part;
  const out = new Uint8Array(BASE * BASE);
  for (let y = 0; y < BASE; y++) for (let x = 0; x < BASE; x++) {
    const u = (((x + .5) / BASE - .5 - dx) / scale + .5) * BASE - .5, v = (((y + .5) / BASE - .5 - dy) / scale + .5) * BASE - .5;
    const x0 = Math.max(0, Math.min(BASE - 1, Math.floor(u))), y0 = Math.max(0, Math.min(BASE - 1, Math.floor(v)));
    const x1 = Math.min(BASE - 1, x0 + 1), y1 = Math.min(BASE - 1, y0 + 1);
    const fx = Math.max(0, Math.min(1, u - x0)), fy = Math.max(0, Math.min(1, v - y0));
    out[y * BASE + x] = lum[y0 * BASE + x0] * (1 - fx) * (1 - fy) + lum[y0 * BASE + x1] * fx * (1 - fy) +
      lum[y1 * BASE + x0] * (1 - fx) * fy + lum[y1 * BASE + x1] * fx * fy;
  }
  return featuresOf(out);
}

/* 位移副本只留最近用过的几页（对齐时按汉化页顺序扫，同一页的副本连着用完），不给每页常驻 26 份 */
const variantCache = new Map();
const VARIANT_PAGES = 8;
function variantsOf(part) {
  let variants = variantCache.get(part);
  if (variants) variantCache.delete(part);
  else variants = searchSteps.map(([scale, dx, dy]) => shifted(part, scale, dx, dy));
  variantCache.set(part, variants);
  if (variantCache.size > VARIANT_PAGES) variantCache.delete(variantCache.keys().next().value);
  return variants;
}

const searchSteps = [];
for (const scale of [.95, 1, 1.05]) for (const dx of [-.03, 0, .03]) for (const dy of [-.03, 0, .03]) {
  if (scale !== 1 || dx || dy) searchSteps.push([scale, dx, dy]);
}

function compare(fa, fb) {
  let sum = 0;
  for (let i = 0; i < CELLS; i++) {
    const db = fa.brightness[i] - fb.brightness[i], de = fa.edge[i] - fb.edge[i];
    sum += Math.min(fa.weight[i], fb.weight[i]) * Math.min(CAP, (db * db + de * de) / 2);
  }
  return 1 - sum / ((fa.total + fb.total) / 2) / 2;
}

/* 两页（或半页）的相似度：1 是同一张图；同一本里不相干的两页大约在 0.4–0.6（分格、留白相像），
   所以对齐时还要减去这一页和其他页的「底数」（见 alignPages） */
export function similarity(a, b, search = false) {
  if (a.blank || b.blank) return 0;
  const ratio = Math.max(a.aspect, b.aspect) / Math.max(.01, Math.min(a.aspect, b.aspect));
  if (ratio > 1.35) return 0;
  const fa = features(a);
  let score = compare(fa, features(b));
  if (search) {
    for (const variant of variantsOf(b)) score = Math.max(score, compare(fa, variant));
  }
  return Math.max(0, score - Math.max(0, ratio - 1.12) * 1.5);
}

/* 内容框映射：把 B 的内容框（归一化到 B 页面）放进 A 的内容框（归一化到 A 页面） */
function place(src, dst, cell = [0, 0, 1, 1]) {
  return { src: [src[0], src[1], src[2] - src[0], src[3] - src[1]],
    dst: [dst[0], dst[1], dst[2] - dst[0], dst[3] - dst[1]], clip: [cell[0], cell[1], cell[2] - cell[0], cell[3] - cell[1]] };
}

// 半页的内容框本来就是相对整页量的，裁剪范围是那一半
const halfCell = side => side === 0 ? [0, 0, .5, 1] : [.5, 0, 1, 1];

/* 两本对齐。返回 A 每一页的对应：null（没有可信的对应页）或 {score, parts:[{page, src, dst, clip}]}，
   page 从 1 起；src/dst/clip 是 [x, y, w, h]，src 归一化到 B 那一页，dst/clip 归一化到 A 这一页。 */
export function alignPages(sigsA, sigsB, { band } = {}) {
  const n = sigsA.length, m = sigsB.length;
  const gap = (1 - thresholds.match) / 2;
  const width = band ?? Math.max(24, Math.ceil(Math.max(n, m) * .3) + Math.abs(n - m));
  const inBand = (i, j) => Math.abs(i * (m / Math.max(1, n)) - j) <= width;
  const raw = new Float32Array(n * m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (inBand(i, j)) raw[i * m + j] = similarity(sigsA[i], sigsB[j]);
  // 底数：这一页和本带里其他页的相似度中位数。同一本漫画的页彼此本来就有几分像（分格、留白），
  // 只有明显高出底数的才算同一页。页太少时向经验值靠拢
  const settle = values => {
    const usable = values.filter(value => value > 0).sort((x, y) => x - y);
    const k = usable.length, middle = k ? usable[k >> 1] : PRIOR;
    return k >= 8 ? middle : (middle * k + PRIOR * (8 - k)) / 8;
  };
  const rowBase = Array.from({ length: n }, (_, i) => settle(Array.from({ length: m }, (_, j) => raw[i * m + j])));
  const colBase = Array.from({ length: m }, (_, j) => settle(Array.from({ length: n }, (_, i) => raw[i * m + j])));
  const lift = (value, base) => value < thresholds.floor ? 0 : (value - base) / Math.max(.05, 1 - base);
  // 拿不准的配对再试几种小幅缩放平移（裁边、扫描缩放不同）
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const value = raw[i * m + j];
    if (!value) continue;
    const lifted = (value - Math.max(rowBase[i], colBase[j])) / Math.max(.05, 1 - Math.max(rowBase[i], colBase[j]));
    if (lifted > .12 && lifted < .6) raw[i * m + j] = similarity(sigsA[i], sigsB[j], true);
  }
  const sim = (i, j) => inBand(i, j) ? lift(raw[i * m + j], Math.max(rowBase[i], colBase[j])) : 0;
  const halfBases = new Map();
  const halfBase = (wide, side, others) => {
    const key = wide.halves[side];
    if (!halfBases.has(key)) halfBases.set(key, settle(others.map(other => similarity(key, other))));
    return halfBases.get(key);
  };
  // 跨页对两张单页：右开本（日漫）前一页在右半，左开本前一页在左半，两种都试
  const spread = (wide, first, second, others) => {
    if (!wide.halves) return null;
    let best = null;
    for (const [left, right] of [[second, first], [first, second]]) {
      const halves = [[0, left], [1, right]].map(([side, page]) =>
        lift(similarity(wide.halves[side], page.sig, true), Math.max(halfBase(wide, side, others), page.base)));
      if (Math.min(...halves) < thresholds.half) continue;
      const score = (halves[0] + halves[1]) / 2;
      if (!best || score > best.score) best = { score, left: left.index, right: right.index };
    }
    return best;
  };
  const cost = new Float64Array((n + 1) * (m + 1)).fill(Infinity);
  const move = new Array((n + 1) * (m + 1));
  const at = (i, j) => i * (m + 1) + j;
  cost[0] = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const here = cost[at(i, j)];
    if (here === Infinity) continue;
    const relax = (ni, nj, value, step) => {
      if (ni > n || nj > m) return;
      const k = at(ni, nj);
      if (here + value < cost[k] - 1e-12) { cost[k] = here + value; move[k] = { from: at(i, j), ...step }; }
    };
    relax(i + 1, j, gap, { kind: 'skip-a' });
    relax(i, j + 1, gap, { kind: 'skip-b' });
    if (i < n && j < m && inBand(i, j)) {
      const s = sim(i, j);
      if (s >= thresholds.match) relax(i + 1, j + 1, 1 - s, { kind: 'match', score: s });
    }
    if (i < n && j + 1 < m && inBand(i, j)) {
      const found = spread(sigsA[i], { sig: sigsB[j], index: j, base: colBase[j] },
        { sig: sigsB[j + 1], index: j + 1, base: colBase[j + 1] }, sigsB);
      if (found) relax(i + 1, j + 2, 1.5 * (1 - found.score), { kind: 'a-spread', ...found });
    }
    if (j < m && i + 1 < n && inBand(i, j)) {
      const found = spread(sigsB[j], { sig: sigsA[i], index: i, base: rowBase[i] },
        { sig: sigsA[i + 1], index: i + 1, base: rowBase[i + 1] }, sigsA);
      if (found) relax(i + 2, j + 1, 1.5 * (1 - found.score), { kind: 'b-spread', ...found });
    }
  }
  const result = new Array(n).fill(null);
  let k = at(n, m);
  while (k > 0) {
    const step = move[k];
    const i = Math.floor(step.from / (m + 1)), j = step.from % (m + 1);
    const A = sigsA, B = sigsB;
    if (step.kind === 'match') {
      result[i] = { score: step.score, parts: [place(B[j].box, A[i].box)] };
    } else if (step.kind === 'a-spread') {
      const wide = A[i];
      result[i] = { score: step.score, parts: [
        place(B[step.left].box, wide.halves[0].box, halfCell(0)),
        place(B[step.right].box, wide.halves[1].box, halfCell(1))
      ].map((entry, side) => ({ page: (side ? step.right : step.left) + 1, ...entry })) };
    } else if (step.kind === 'b-spread') {
      const wide = B[j];
      for (const [index, side] of [[step.left, 0], [step.right, 1]]) {
        result[index] = { score: step.score, parts: [{ page: j + 1, ...place(wide.halves[side].box, A[index].box) }] };
      }
    }
    if (step.kind === 'match') result[i].parts[0].page = j + 1;
    k = step.from;
  }
  variantCache.clear();
  return result;
}

/* 显示用的微调：在配好的一对上搜索小幅缩放和平移，让两版叠放时线稿对齐（裁边不同、扫描缩放不同） */
export function refinePlacement(a, b, entry) {
  // 只微调整页对整页（跨页的半边各自用内容框）
  if (!entry || entry.parts.length !== 1 || entry.parts[0].clip[2] !== 1 ||
    Math.abs(entry.parts[0].src[2] - (b.box[2] - b.box[0])) > 1e-6) return entry;
  const fa = a.lum, fb = b.lum;
  let best = { error: Infinity, scale: 1, dx: 0, dy: 0 };
  for (const scale of [.94, .97, 1, 1.03, 1.06]) for (let dx = -.04; dx <= .0401; dx += .02) for (let dy = -.04; dy <= .0401; dy += .02) {
    let error = 0, count = 0;
    for (let y = 2; y < BASE; y += 3) for (let x = 2; x < BASE; x += 3) {
      // A 内容框里的点 → B 内容框里的点
      const u = ((x + .5) / BASE - .5 - dx) / scale + .5, v = ((y + .5) / BASE - .5 - dy) / scale + .5;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
      const value = fb[Math.floor(v * BASE) * BASE + Math.floor(u * BASE)];
      const here = fa[y * BASE + x];
      if (here > 255 * BRIGHT && value > 255 * BRIGHT) continue;
      error += Math.min(90, Math.abs(here - value));
      count++;
    }
    if (count < 60) continue;
    error /= count;
    if (error < best.error - .01) best = { error, scale, dx, dy };
  }
  if (best.scale === 1 && !best.dx && !best.dy) return entry;
  const [part] = entry.parts;
  const [x, y, w, h] = part.dst;
  const cx = x + w * (.5 + best.dx), cy = y + h * (.5 + best.dy);
  return { ...entry, parts: [{ ...part, dst: [cx - w * best.scale / 2, cy - h * best.scale / 2, w * best.scale, h * best.scale] }] };
}

/* 便于存缓存：签名里只留可序列化的部分 */
export function storableSignature(signature) {
  const strip = ({ box, aspect, lum, blank }) => ({ box, aspect, lum, blank });
  return { ...strip(signature), width: signature.width, height: signature.height,
    ...(signature.halves ? { halves: signature.halves.map(strip) } : {}) };
}

// SPDX-License-Identifier: GPL-3.0-or-later
const MAX_SIDE = 1600;
const MAX_ATLAS_HEIGHT = 2200;
const MAX_ATLAS_BYTES = 360 * 1024; // Base64 plus its JSON envelope must fit the desktop bridge's 512 KiB request.
const MAX_PAGE_BYTES = 1024 * 1024;
const MAX_REGIONS = 28;

function flood(start, width, height, queue, mark) {
  let end = 0;
  function add(index) {
    if (mark(index)) queue[end++] = index;
  }
  add(start);
  for (let head = 0; head < end; head++) {
    const index = queue[head];
    const x = index % width;
    if (x) add(index - 1);
    if (x + 1 < width) add(index + 1);
    if (index >= width) add(index - width);
    if (index + width < width * height) add(index + width);
  }
  return end;
}

function lightRegions({ data, width, height }) {
  const size = width * height;
  const light = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    light[i] = Math.min(r, g, b) >= 228 && Math.max(r, g, b) - Math.min(r, g, b) <= 24;
  }
  const labels = new Int32Array(size);
  const queue = new Int32Array(size);
  const regions = [];
  for (let start = 0; start < size; start++) {
    if (!light[start] || labels[start]) continue;
    const label = start + 1;
    const count = flood(start, width, height, queue, i => {
      if (!light[i] || labels[i]) return false;
      labels[i] = label;
      return true;
    });
    if (count < size * .00065 || count > size * .33) continue;
    let l = width, t = height, r = 0, b = 0;
    for (let i = 0; i < count; i++) {
      const at = queue[i], x = at % width, y = Math.floor(at / width);
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
    }
    const w = r - l + 1, h = b - t + 1;
    if (l < 2 || t < 2 || r >= width - 2 || b >= height - 2 || w < 18 || h < 18 ||
        w > width * .84 || h > height * .76 || count < w * h * .45 || Math.min(w, h) * 6 < Math.max(w, h)) continue;
    regions.push({ x: l, y: t, w, h, label });
  }
  return { labels, regions: regions.sort((a, b) => a.y - b.y || b.x - a.x) };
}

function textInk(region, labels, stride) {
  const { x, y, w, h, label } = region;
  // Only holes in the connected light interior are eligible. The enclosing line and exterior stay outside.
  const exterior = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const mark = i => {
    if (exterior[i] || labels[(y + Math.floor(i / w)) * stride + x + i % w] === label) return false;
    exterior[i] = 1;
    return true;
  };
  for (let i = 0; i < w; i++) {
    flood(i, w, h, queue, mark);
    flood((h - 1) * w + i, w, h, queue, mark);
  }
  for (let j = 1; j < h - 1; j++) {
    flood(j * w, w, h, queue, mark);
    flood(j * w + w - 1, w, h, queue, mark);
  }
  const ink = new Uint8Array(w * h);
  const xs = new Int32Array(w), ys = new Int32Array(h);
  let l = w, t = h, r = 0, b = 0, count = 0;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (!exterior[j * w + i] && labels[(y + j) * stride + x + i] !== label) {
        ink[j * w + i] = 1;
        xs[i]++; ys[j]++; count++;
        l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, j); b = Math.max(b, j);
      }
    }
  }
  if (count < 14 || count > w * h * .26 || r - l < 4 || b - t < 4) return null;
  const box = [l, t, r - l + 1, b - t + 1];
  return { ink, xs, ys, box, fit: box.map((value, index) => value / (index % 2 ? h : w)) };
}

function runs(projection, gap) {
  const result = [];
  for (let i = 0; i < projection.length; i++) {
    if (!projection[i]) continue;
    const last = result.at(-1);
    if (last && i - last[1] <= gap) last[1] = i + 1;
    else result.push([i, i + 1]);
  }
  return result;
}

function sourceTile(canvas, region, text) {
  const { w, h } = region;
  const [x, y, width, height] = text.box;
  const columns = runs(text.xs, 2);
  const rows = runs(text.ys, 2);
  const columnWidth = Math.max(...columns.map(([a, b]) => b - a));
  const vertical = height > width * 1.08 && (columns.length === 1 || height > columnWidth * 2.15) ||
    columns.length >= 2 && columns.length <= 5 && rows.length > columns.length * 1.55 && height > columnWidth * 2.2;
  let strips = [];
  if (vertical) {
    strips = columns.filter(([a, b]) => b - a >= columnWidth * .53).reverse().map(([a, b]) => {
      const projection = new Int32Array(h);
      for (let yy = y; yy < y + height; yy++) {
        for (let xx = a; xx < b; xx++) projection[yy] += text.ink[yy * w + xx];
      }
      const cells = runs(projection, Math.max(1, Math.round((b - a) * .12)));
      return { a, b, cells };
    }).filter(strip => strip.cells.length > 1 && strip.cells.length <= 32);
  }
  if (strips.length) {
    const size = 40;
    const tile = new OffscreenCanvas(Math.max(...strips.map(strip => strip.cells.length)) * size + 16, strips.length * 46 + 16);
    const ctx = tile.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, tile.width, tile.height);
    strips.forEach(({ a, b, cells }, line) => {
      const scale = 33 / Math.max(b - a, ...cells.map(([from, to]) => to - from));
      cells.forEach(([from, to], i) => {
        const dw = (b - a) * scale, dh = (to - from) * scale;
        ctx.drawImage(canvas, region.x + a, region.y + from, b - a, to - from,
          8 + i * size + (size - dw) / 2, 8 + line * 46 + (size - dh) / 2, dw, dh);
      });
    });
    return { tile, vertical: true };
  }
  const glyph = Math.max(8, ...rows.map(([a, b]) => b - a));
  const scale = Math.min(3, Math.max(1, 36 / glyph), 1450 / width, 850 / height);
  const tile = new OffscreenCanvas(Math.ceil(width * scale) + 20, Math.ceil(height * scale) + 20);
  const ctx = tile.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, tile.width, tile.height);
  ctx.drawImage(canvas, region.x + x, region.y + y, width, height, 10, 10, width * scale, height * scale);
  return { tile, vertical };
}

async function buildAtlases(tiles) {
  const packed = [];
  let group = [], height = 0;
  for (const tile of tiles) {
    if (height && height + tile.tile.height + 20 > MAX_ATLAS_HEIGHT) {
      packed.push(group);
      group = []; height = 0;
    }
    group.push({ ...tile, top: height });
    height += tile.tile.height + 20;
  }
  if (group.length) packed.push(group);
  async function encode(entries, scale = 1) {
    const width = Math.max(...entries.map(entry => entry.tile.width));
    const last = entries.at(-1);
    const atlas = new OffscreenCanvas(Math.ceil(width * scale), Math.ceil((last.top + last.tile.height) * scale));
    const ctx = atlas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, atlas.width, atlas.height);
    for (const { tile, top } of entries) ctx.drawImage(tile, 0, top * scale, tile.width * scale, tile.height * scale);
    const pixels = ctx.getImageData(0, 0, atlas.width, atlas.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const value = pixels.data[i + 1] < 187 ? 0 : 255;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
    }
    ctx.putImageData(pixels, 0, 0);
    const blob = await atlas.convertToBlob();
    if (blob.size > MAX_ATLAS_BYTES) return encode(entries, scale * .72);
    return { blob, slots: entries.map(({ id, top, tile }) => ({ id, top: top * scale, bottom: (top + tile.height) * scale })) };
  }
  return Promise.all(packed.map(entries => encode(entries)));
}

self.onmessage = async ({ data: { bitmap, action } }) => {
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (action === 'jpeg') {
      for (let quality = .89; quality >= .39; quality -= .10) {
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
        if (blob.size <= MAX_PAGE_BYTES) { self.postMessage({ blob }); return; }
      }
      throw Error('COMIC_PAGE_TOO_LARGE');
    }
    const { width, height } = canvas;
    const { labels, regions: candidates } = lightRegions(ctx.getImageData(0, 0, width, height));
    const regions = [], tiles = [];
    for (const candidate of candidates) {
      const text = textInk(candidate, labels, width);
      if (!text) continue;
      const { x, y, w, h } = candidate;
      const { tile, vertical } = sourceTile(canvas, candidate, text);
      const id = regions.length;
      tiles.push({ id, tile });
      regions.push({ id, x: x / width, y: y / height, w: w / width, h: h / height, vertical, fit: text.fit });
      if (regions.length === MAX_REGIONS) break;
    }
    self.postMessage({ regions, atlases: await buildAtlases(tiles) });
  } catch {
    self.postMessage({ error: 'COMIC_DETECTION_FAILED' });
  } finally {
    bitmap.close();
  }
};

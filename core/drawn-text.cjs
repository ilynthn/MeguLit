// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* What the game itself has written round its line: the name over it, the menu words and the row of icons under it. Nobody reports these
   for a game nobody calibrated, and a strip guessed in glyphs is wrong both ways: it keeps free room that is empty (two rows of a
   translation went up onto the name) and is too short where the menu stands higher (its second row lay on the menu's words).
   Read off one picture of the game's own window (GalWindowBridge rawFrame; MeguLit's layers are not in it).
   Something written is a run of sharp upright edges about as high as a character and longer than one and a half. A page mark is
   shorter, a frame of the box has no such run, and where the scene is all edges nothing is told. */
const STEP = 24; /* the brightness from one pixel to the next that makes an edge; menus are often printed faintly */

/* image: {width, height, data: BGRA}; from, to: the rows looked at; em: the height of the line's characters in the picture.
   Returns [x, y, w, h] boxes in picture pixels, or null when the band is too busy to tell. */
function runs(image, from, to, em, icons = false) {
  const { width: w, height: h, data } = image, y0 = Math.max(0, Math.floor(from)), y1 = Math.min(h, Math.ceil(to));
  if (!(em >= 6) || y1 - y0 < em * .4) return [];
  /* cells a quarter of a character wide and an eighth high */
  const cw = Math.max(2, Math.round(em / 4)), ch = Math.max(1, Math.round(em / 8)), cols = Math.floor((w - 1) / cw), rows = Math.floor((y1 - y0) / ch);
  const ink = new Uint8Array(cols * rows);
  let busy = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let edges = 0;
    for (let y = y0 + r * ch; y < y0 + (r + 1) * ch; y++) for (let x = c * cw, p = (y * w + x) * 4; x < (c + 1) * cw; x++, p += 4)
      if (Math.abs(data[p] - data[p + 4]) + 2 * Math.abs(data[p + 1] - data[p + 5]) + Math.abs(data[p + 2] - data[p + 6]) >= STEP * 4) edges++;
    if (edges >= Math.max(1, ch * cw * .08)) { ink[r * cols + c] = 1; busy++; }
  }
  if (busy > cols * rows * .45) return null;
  /* cells join across a gap of a character along the row (words, icons side by side) and a sixth of one across it (one glyph) */
  const reachX = 2, reachY = Math.max(1, Math.round(em / 6 / ch)), seen = new Uint8Array(ink.length), out = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;
    let left = cols, right = 0, top = rows, foot = 0, count = 0;
    const stack = [start]; seen[start] = 1;
    while (stack.length) {
      const at = stack.pop(), r = Math.floor(at / cols), c = at % cols;
      count++; left = Math.min(left, c); right = Math.max(right, c); top = Math.min(top, r); foot = Math.max(foot, r);
      for (let i = Math.max(0, r - reachY); i <= Math.min(rows - 1, r + reachY); i++) for (let j = Math.max(0, c - reachX); j <= Math.min(cols - 1, c + reachX); j++) {
        const next = i * cols + j;
        if (ink[next] && !seen[next]) { seen[next] = 1; stack.push(next); }
      }
    }
    const height = (foot - top + 1) * ch;
    if (height >= em * .3 && height <= em * 2.2 && count >= (right - left + 1) * (foot - top + 1) * .2) out.push([left * cw, y0 + top * ch, (right - left + 1) * cw, height]);
  }
  /* words and icons side by side are one row of them; a mark that stands alone (the page mark, a leaf) is none */
  out.sort((a, z) => a[0] - z[0]);
  const rowOfIcons = icons ? iconRow(out, em) : [], joined = [];
  for (const box of out) {
    const near = joined.find(o => box[0] - o[0] - o[2] <= em * 2 && Math.min(o[1] + o[3], box[1] + box[3]) - Math.max(o[1], box[1]) >= Math.min(o[3], box[3]) * .6 && Math.min(o[3], box[3]) >= Math.max(o[3], box[3]) * .5 && Math.max(o[1] + o[3], box[1] + box[3]) - Math.min(o[1], box[1]) <= Math.max(o[3], box[3]) * 1.4);
    if (!near) { joined.push(box.slice()); continue; }
    const right = Math.max(near[0] + near[2], box[0] + box[2]), foot = Math.max(near[1] + near[3], box[1] + box[3]);
    near[1] = Math.min(near[1], box[1]); near[2] = right - near[0]; near[3] = foot - near[1];
  }
  /* a stroke has an edge on either side: a row of writing turns bright and dark about twice a character, the outlines of a scene do not */
  return joined.filter(o => {
    if (o[2] < em * 1.5) return false;
    let turns = 0;
    for (let y = o[1]; y < Math.min(h, o[1] + o[3]); y++) for (let x = o[0], p = (y * w + x) * 4 + 1, way = 0; x < Math.min(w - 1, o[0] + o[2]); x++, p += 4) {
      const step = data[p + 4] - data[p];
      if (Math.abs(step) >= STEP && Math.sign(step) !== way) { way = Math.sign(step); turns++; }
    }
    return turns * em >= o[2] * o[3] * 1.7;
  }).concat(rowOfIcons.map(o => Object.assign(o, { icons: true })));
}

/* Icons stand further apart than words, so a row of them has too few edges for one: five or more marks of about a character, on one height,
   at even steps. -> [their box] or [] */
function iconRow(marks, em) {
  const mid = o => o[1] + o[3] / 2, at = o => o[0] + o[2] / 2, small = marks.filter(o => o[2] >= em * .4 && o[2] <= em * 2 && o[3] <= em * 1.6), found = [];
  for (const first of small) {
    const row = small.filter(o => Math.abs(mid(o) - mid(first)) <= em * .2).sort((a, z) => at(a) - at(z));
    for (let i = 0, from = 0; i < row.length; i++) {
      const step = i > from ? at(row[from + 1]) - at(row[from]) : 0, last = i > from ? at(row[i]) - at(row[i - 1]) : 0;
      if (i > from && (last < step * .7 || last > step * 1.4 || step > em * 4)) from = i - 1;
      if (i - from >= 4) found.push(row.slice(from, i + 1));
    }
  }
  const best = found.sort((a, z) => z.length - a.length)[0];
  if (!best) return [];
  const x = Math.min(...best.map(o => o[0])), y = Math.min(...best.map(o => o[1]));
  return [[x, y, Math.max(...best.map(o => o[0] + o[2])) - x, Math.max(...best.map(o => o[1] + o[3])) - y]];
}

/* How far down the picture stays plain under a line: the first row of pixels from y on, between left and right, that a frame, a button
   or the scene crosses. */
function plainTo(image, y, left, right) {
  const { width: w, height: h, data } = image, x0 = Math.max(0, Math.floor(left)), x1 = Math.min(w - 1, Math.ceil(right));
  for (let r = Math.max(1, Math.ceil(y)); r < h; r++) {
    let edges = 0;
    for (let x = x0, p = (r * w + x) * 4, over = p - w * 4; x < x1; x++, p += 4, over += 4)
      if (Math.abs(data[p + 1] - data[p + 5]) >= STEP || Math.abs(data[p + 1] - data[over + 1]) >= STEP) edges++;
    if (edges > (x1 - x0) * .03) return r;
  }
  return h;
}

/* The lower edge of the box the line stands in: the first height under it where the picture changes along nearly the whole line (a torn or
   rounded edge wanders by a few pixels), from a calm picture over it. 0: none is drawn, or the scene is all edges. */
function frameUnder(image, y, left, right, em) {
  const { width: w, height: h, data } = image, x0 = Math.max(0, Math.floor(left)), x1 = Math.min(w, Math.ceil(right)), reach = Math.max(2, Math.round(em * .3));
  const last = new Int32Array(x1 - x0).fill(-1), seen = []; /* against two rows up: a soft edge is spread over them */
  for (let r = Math.max(2, Math.ceil(y)); r < h; r++) {
    let met = 0;
    for (let x = x0, p = (r * w + x) * 4 + 1; x < x1; x++, p += 4) {
      if (Math.abs(data[p] - data[p - w * 8]) >= STEP) last[x - x0] = r;
      if (last[x - x0] > r - reach && last[x - x0] >= 0) met++;
    }
    seen.push(met);
    if (met < (x1 - x0) * .75) continue;
    if (seen[Math.max(0, seen.length - 1 - 2 * reach)] > (x1 - x0) * .35) return 0;
    const at = [...last].filter(v => v >= 0 && v > r - reach).sort((a, z) => a - z);
    return at[Math.floor(at.length * .1)];
  }
  return 0;
}

/* 2026-12-25 (an AliceSoft game: a box of glass whose border glows): the edge comes on over ten rows, and the scene seen through the box is no calm
   picture. A border runs straight: every column gets lighter, or every one darker, within the same few rows, from a height where they do not, and it is
   not the box's own colour again under it, as under a line ruled on it. */
function softFrame(image, y, left, right, em) {
  const { width: w, height: h, data } = image, x0 = Math.max(0, Math.floor(left)), x1 = Math.min(w, Math.ceil(right)), reach = Math.max(2, Math.round(em * .3)), seen = [];
  const turned = (r, from) => {
    let up = 0, down = 0;
    for (let x = x0, p = (r * w + x) * 4 + 1, over = (from * w + x) * 4 + 1; x < x1; x++, p += 4, over += 4) { const d = data[p] - data[over]; if (d >= STEP) up++; else if (d <= -STEP) down++; }
    return Math.max(up, down) / (x1 - x0);
  };
  for (let r = Math.ceil(y) + reach; r < h; r++) {
    seen.push(turned(r, r - reach));
    if (seen[seen.length - 1] >= .95 && seen.length > 2 * reach && seen[seen.length - 1 - 2 * reach] <= .2 && turned(Math.min(h - 1, r + reach), Math.max(0, r - 2 * reach)) >= .6) return r;
  }
  return 0;
}

/* What stands right of a row in the same box (a clock, a face): where edges fill three characters in a row. 0: nothing does up to the
   picture's edge, or the scene is all edges from the line on. The page mark after the line is narrower. */
function asideOf(image, y, height, from, em) {
  const { width: w, height: h, data } = image, y0 = Math.max(0, Math.floor(y)), y1 = Math.min(h - 1, Math.ceil(y + height)), cw = Math.max(2, Math.round(em / 4));
  const busy = [];
  for (let x0 = Math.ceil(from); x0 + cw < w; x0 += cw) {
    let edges = 0;
    for (let r = y0; r < y1; r++) for (let x = x0, p = (r * w + x) * 4 + 1; x < x0 + cw; x++, p += 4) if (Math.abs(data[p] - data[p + 4]) >= STEP) edges++;
    busy.push(edges >= (y1 - y0) * cw * .08);
  }
  const run = Math.max(3, Math.round(em * 3 / cw));
  for (let i = 0; i + run <= busy.length; i++) if (busy[i] && busy.slice(i, i + run).filter(Boolean).length >= run * .75) return i * cw < em * 3 ? 0 : Math.ceil(from) + i * cw;
  return 0;
}

/* 2026-12-25 (a Majiro game: a ring printed on its box touches the name): the box of a name goes no further up or down than its characters. A row of
   pixels through writing turns bright and dark many times, one through a line of the picture beside it two or three */
function written(image, box) {
  const { width: w, height: h, data } = image, turns = [];
  for (let y = box[1]; y < Math.min(h, box[1] + box[3]); y++) {
    let n = 0;
    for (let x = box[0], p = (y * w + x) * 4 + 1, way = 0; x < Math.min(w - 1, box[0] + box[2]); x++, p += 4) {
      const step = data[p + 4] - data[p];
      if (Math.abs(step) >= STEP && Math.sign(step) !== way) { way = Math.sign(step); n++; }
    }
    turns.push(n);
  }
  const least = Math.max(...turns) * .2, first = turns.findIndex(n => n > least), last = turns.findLastIndex(n => n > least);
  return first < 0 ? box : [box[0], box[1] + first, box[2], last - first + 1];
}

/* 2027-01-02 (うたわれるもの 散りゆく者への子守唄（传颂之物）: the name stands on a dark tag laid over the upper edge of a light box): the characters of the
   name are some pixels above the lower edge of the tag, and the reading of the first word was printed on that edge. A tag is one flat colour far
   from the box's own, no longer than a name, with writing on it, and the box begins again right under it. Its edge is told in slices half a
   character wide: a tag has round ends and a tail. -> [[x, y, w, h]] */
function nameTags(image, top, foot, left, em) {
  const { width: w, height: h, data } = image, y0 = Math.max(0, Math.floor(top - em * 2.4)), y1 = Math.min(h, Math.floor(top + em * .1));
  const x0 = Math.max(0, Math.floor(left - em * 4)), x1 = Math.min(w, Math.ceil(left + em * 14)), light = p => (data[p] + 2 * data[p + 1] + data[p + 2]) / 4;
  if (!(em >= 6) || y1 - y0 < em || x1 - x0 < em * 3) return [];
  const own = [];
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(h, foot); y += 2) for (let x = Math.max(0, Math.floor(left)); x < Math.min(w, left + em * 6); x += 2) own.push((y * w + x) * 4);
  if (!own.length) return [];
  const paper = [0, 1, 2].map(c => own.map(p => data[p + c]).sort((a, z) => a - z)[own.length >> 1]), box = (paper[0] + 2 * paper[1] + paper[2]) / 4, colours = new Map();
  for (let y = y0; y < y1; y++) for (let x = x0, p = (y * w + x) * 4; x < x1; x++, p += 4) if (Math.abs(light(p) - box) >= 60) { const c = data[p] << 16 | data[p + 1] << 8 | data[p + 2]; colours.set(c, (colours.get(c) || 0) + 1); }
  /* the scene over the box may be one flat colour as well (a black picture) */
  for (const [colour, n] of [...colours].sort((a, z) => z[1] - a[1]).slice(0, 4)) { const tag = n >= em * em ? tagOf(image, colour, paper, em, x0, x1, y0, y1, light) : []; if (tag.length) return tag; }
  return [];
}
function tagOf(image, colour, paper, em, x0, x1, y0, y1, light) {
  const { width: w, height: h, data } = image;
  const flat = (x, y) => { const p = (y * w + x) * 4; return Math.max(Math.abs(data[p] - (colour >> 16)), Math.abs(data[p + 1] - (colour >> 8 & 255)), Math.abs(data[p + 2] - (colour & 255))) <= 6; };
  /* the columns the tag runs through, its writing and all */
  const columns = [];
  for (let x = x0; x < x1; x++) { let n = 0, last = -1; for (let y = y0; y < y1; y++) if (flat(x, y)) { n++; last = y; } columns.push(n >= em * .3 ? last : -1); }
  let begin = -1, end = -1;
  for (let i = 0, from = -1, gap = 0; i <= columns.length; i++) {
    if (columns[i] >= 0) { if (from < 0) from = i; gap = 0; continue; }
    if (from >= 0 && (++gap > em * .2 || i === columns.length)) { const to = i - gap + 1; if (to - from > end - begin) { begin = from; end = to; } from = -1; gap = 0; }
  }
  if (end - begin < em * 1.5 || end - begin > em * 12 || begin === 0 && x0 === 0 || end === columns.length) return [];
  let head = y1, writing = 0, all = 0;
  for (let i = begin; i < end; i++) for (let y = y0; y < columns[i]; y++) if (flat(x0 + i, y)) { head = Math.min(head, y); break; }
  for (let i = begin; i < end; i++) for (let y = head; y < columns[i]; y++) { all++; if (Math.abs(light((y * w + x0 + i) * 4) - light(((columns[i]) * w + x0 + i) * 4)) >= 60) writing++; }
  if (writing < all * .06 || writing > all * .6) return [];
  const step = Math.max(2, Math.round(em / 2)), out = [];
  let met = 0, slices = 0;
  for (let i = begin; i < end; i += step) {
    const to = Math.min(end, i + step); let low = -1, back = 0;
    for (let k = i; k < to; k++) {
      let y = columns[k]; if (y < 0) continue;
      /* its rim and its shadow belong to it */
      const until = Math.min(h - 1, y + Math.ceil(em * .4)); let r = y + 1;
      while (r < until && paper.some((v, c) => Math.abs(data[(r * w + x0 + k) * 4 + c] - v) >= 24)) r++;
      if (r < until) { back++; y = r - 1; }
      low = Math.max(low, y);
    }
    slices++; if (back >= (to - i) * .5) met++;
    if (low < 0) continue;
    const prev = out[out.length - 1];
    if (prev && prev[1] + prev[3] === low + 1 && prev[0] + prev[2] === x0 + i) prev[2] += to - i; else out.push([x0 + i, head, to - i, low + 1 - head]);
  }
  return met >= slices * .6 ? out : [];
}

/* 2027-01-02 (たいせつなきみのために、ぼくにできるいちばんのこと（只要你不再悲伤）): a second row of writing, in the picture that was taken under a line of one row, was
   taken for the game's menu. The translation of every line stood under that place, whatever distance was set, and jumped over it where it fitted.
   Inside the box a menu stands at its foot, or goes on row by row down to it; what has room for another row of the line under it is the text or
   the scene of the box. A row of icons is known by itself. */
function menuOf(things, from, frame, em) { /* from: where the look under the line began; what is there already is next to the line, not under it */
  const menu = [], row = em * 1.4;
  for (const o of things.slice().sort((a, z) => z[1] + z[3] - a[1] - a[3])) {
    const end = o[1] + o[3];
    if (o.icons || !frame || o[1] <= from || o[1] >= frame || frame - end < row || menu.some(k => k[0] < o[0] + o[2] && k[0] + k[2] > o[0] && k[1] - end < row)) menu.push(o);
  }
  return things.filter(o => menu.includes(o));
}

/* rows: the boxes of the line's characters, in the picture's pixels. -> {boxes, tags, plain, frame, aside} (a row of icons among the boxes has .icons) or null when nothing can be told */
function around(image, rows) {
  const heights = rows.map(r => r[3]).sort((a, z) => a - z), em = heights[heights.length >> 1];
  const top = Math.min(...rows.map(r => r[1])), foot = Math.max(...rows.map(r => r[1] + r[3]));
  const left = Math.min(...rows.map(r => r[0])), right = Math.max(left + em * 6, ...rows.map(r => r[0] + r[2])), y = foot + em * .1;
  const over = runs(image, top - em * 2.6, top - em * .1, em), frame = frameUnder(image, y, left, right, em) || softFrame(image, y, left, right, em);
  /* a scene under the box may be all edges; the box itself is not */
  const under = runs(image, y, image.height, em, true) || frame && runs(image, y, frame, em, true);
  if (!under) return null;
  const last = rows.filter(r => r[1] + r[3] > foot - em * .5);
  /* 2026-12-25 (an FVP game, its box is glass): what comes in from the edge of the picture and goes on across the lower edge of the box is the
     scene behind it. It took the row under the line, and the translation went up over the box */
  const scene = o => frame && (o[0] <= em / 2 || o[0] + o[2] >= image.width - em / 2) && o[1] < frame - em * .3 && o[1] + o[3] > frame + em * .3;
  /* 2026-12-25 (a KiriKiri game without a box, a stool behind the line): what is there from the very first pixels under the last row, no wider than the row,
     comes down from behind it. The game writes nothing that touches its own characters (the buttons beside them do begin there); one row of the
     translation was shown where two had room */
  const through = o => o[1] <= Math.floor(y) && o[0] >= Math.min(...last.map(r => r[0])) && o[0] + o[2] <= Math.max(...last.map(r => r[0] + r[2]));
  return { boxes: [...(over || []).map(o => written(image, o)), ...menuOf(under.filter(o => !scene(o) && !through(o)), Math.floor(y), frame, em)], tags: nameTags(image, top, foot, left, em), plain: plainTo(image, y, left, right), frame, aside: asideOf(image, foot - em, em, Math.max(...last.map(r => r[0] + r[2])) + em * .5, em) };
}
/* A line in columns: the left edge of its box, 0 where none is told. The page fills leftwards, so left is this line's "under": the
   picture is turned a quarter, its left side down. */
function boxLeft(image, columns) {
  const { width: w, height: h, data } = image, turned = Buffer.alloc(w * h * 4), from = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + w * h * 4)), to = new Uint32Array(turned.buffer, turned.byteOffset, w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) to[(w - 1 - x) * h + y] = from[y * w + x];
  const frame = around({ width: h, height: w, data: turned }, columns.map(r => [r[1], w - r[0] - r[2], r[3], r[2]]))?.frame;
  return frame ? w - frame : 0;
}
module.exports = { around, nameTags, asideOf, boxLeft, runs };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* One line is enough (placement.placeFromOneLine): the game's own draw call said where every character of the line goes, in the
   coordinates of the surface it draws into (native/fontprobe: a bitmap, a Direct2D target, GDI+ world units). Which part of the
   window that surface ends up in nobody says. One settled picture of the line (native/LayoutInk.cs) tells: the row of ink that is as
   wide as the line is the line, and the middle of the one minus the middle of the other is the offset. The middle, because a first 「 or
   a last 。 leaves as much of its cell empty on any screen; what is known of that is taken off first (inkExtent).
   The idea is Fushi's (hajisensai and contributors, GPL-3.0; native/galgame_hook/include/layer_origin_pixels.h); written anew here,
   with what the rows already tell: the text may be light on dark or dark on light (each reading of the row is tried, the known
   characters choose), the surface may be stretched, and the gaps between the characters have to be where the draw calls put them.
   Two places that fit equally well are no answer: the caller goes on learning from more lines (core/layout-learn.cjs), as it does
   for a line without such coordinates.
   Pure: no I/O. Horizontal text only. */
const C = require('./layout-calibrate.cjs');
const { scaleOf } = require('./glyph-place.cjs');
const { BLANK, LOOSE, inkExtent, unmarked, wide } = C.parts;
const flat = s => String(s || '').replace(/\s+/g, '');
const median = list => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
/* HIT: gaps found where the draw calls put them; SURE: how much better the answer has to be than any other place */
const MIN_CHARS = 5, FREE_CHARS = 8, HIT = .8, FILLED = .75, SURE = .08, SCALE = [.4, 4];

/* The line's characters where the game drew them: rows of {i (index without blanks), ch, x, y, a, h, b}. Null: not every character was
   drawn, not on one surface, or on top of each other (a small surface of its own per character or per row, blitted later). */
function pensOf(text, dots) {
  const chars = [...flat(text)], by = new Map(); if (!chars.length || !Array.isArray(dots)) return null;
  for (const d of dots) if (d && d.at && d.i >= 0 && d.i < chars.length && d.ch === chars[d.i] && !by.has(d.i) && (d.k === undefined || d.k === 'd')) by.set(d.i, d);
  if (by.size !== chars.length) return null;
  const space = by.get(0).at.space, rows = [];
  for (let i = 0; i < chars.length; i++) {
    const d = by.get(i), p = {i, ch: chars[i], x: d.at.x, y: d.at.y, a: Math.max(1, d.a), h: d.h, b: d.b}; if (d.at.space !== space || !(p.h >= 6)) return null;
    const row = rows[rows.length - 1], last = row && row[row.length - 1];
    if (last && Math.abs(p.y - last.y) < p.h * .4) { if (p.x - last.x < last.a * .4) return null; row.push(p); }
    /* the next row starts under the last one, and back to the left */
    else if (last && (p.y - last.y < p.h * .7 || p.x >= last.x)) return null;
    else rows.push([p]);
  }
  /* one row a character: vertical text, or the coordinates of something else */
  return rows.length > 1 && rows.length >= chars.length ? null : {space, chars, rows, text: chars.join('')};
}
/* a character drawn twice for this line: the engine draws it anew each time, it is not filling a sheet it copies characters from later
   (a sheet is filled in the order of the text too, and its first row looks like a line) */
const redrawn = pens => new Set(pens.chars).size < pens.chars.length;

/* The middle of a row of capitals and kanji: .37 em over the base line in every Japanese font measured */
const middle = (row, k) => { const full = row.filter(p => wide(p.ch)), em = median((full.length ? full : row).map(p => p.a)); return median(row.map(p => p.y + p.b)) * k - em * k * .37; };

/* the ink the row's characters show, from the first cell on, at scale 1 */
function extent(row) {
  const first = row[0], last = row[row.length - 1], a = inkExtent([first.ch], [first.a], 0, 1, 0), z = inkExtent([last.ch], [last.a], 0, 1, 0);
  return [first.x + a.lead, last.x + z.lead + z.width];
}
function fitAt(rows, ink, k, dx) {
  let gaps = 0, hit = 0, full = 0, has = 0;
  rows.forEach((row, r) => {
    const {cols, from} = ink[r], at = x => { const q = Math.floor(x) - from; return q >= 0 && q < cols.length && cols.charCodeAt(q) === 49; };
    row.forEach((p, i) => {
      const x = p.x * k + dx;
      if (i) { const prev = row[i - 1], end = (prev.x + prev.a) * k + dx, edge = Math.max(x - 1, Math.min(x, (end + x) / 2)); gaps++; if (!at(edge)) hit++; }
      if (LOOSE.has(p.ch) || !wide(p.ch)) return; full++;
      let n = 0, all = 0; for (let q = x + p.a * k * .15; q < x + p.a * k * .85; q++) { all++; if (at(q)) n++; } if (n >= all * .2) has++;
    });
  });
  return {hit: gaps ? hit / gaps : 0, filled: full ? has / full : 1};
}

/* input: {text, dots, rows (the bridge's), client:[w,h], scale: the stretch {kx,ky} known from an earlier line}
   -> {ok:true, place:{space,kx,ky,dx,dy}, redrawn, fit (as core/layout-calibrate.cjs fitLine answers), hit} | {ok:false, reason} */
function solve(input) {
  const pens = pensOf(input.text, input.dots); if (!pens) return {ok: false, reason: 'no coordinates'};
  const rows = pens.rows, n = pens.chars.length, client = input.client; if (n < MIN_CHARS) return {ok: false, reason: 'short'};
  const list = (input.rows || []).filter(r => r && Array.isArray(r.ink) && typeof r.cols === 'string').sort((a, b) => a.ink[1] - b.ink[1]);
  if (list.length < rows.length) return {ok: false, reason: 'rows'};
  /* the stretches tried: none; the window's own, when the surface is shaped like it; the window's own across and down apart, when it is
     not (a back buffer shown stretched out of its shape), and then only where it stands over all of the window; the one known from
     an earlier line; and the one measured off the row. Too short to measure it by, the measured one still says whether the line fits somewhere else as well (probe): never the answer */
  const frame = scaleOf(pens.space, client), even = frame && Math.abs(frame[0] - frame[1]) < .02 * frame[0];
  const known = pens.space === 'c' ? [{kx: 1, ky: 1}] : [{kx: 1, ky: 1}, ...(even ? [{kx: frame[0], ky: frame[0]}] : frame ? [{kx: frame[0], ky: frame[1], frame: true}] : []), ...(input.scale && input.scale.kx > 0 && input.scale.ky > 0 ? [{kx: input.scale.kx, ky: input.scale.ky}] : [])];
  const longest = rows.reduce((a, r) => { const e = extent(r); return e[1] - e[0] > a.w ? {w: e[1] - e[0], r: rows.indexOf(r)} : a; }, {w: 0, r: 0});
  const found = [], colours = Math.max(0, ...list.map(r => (r.cores || []).length)), unit = median(rows.flat().filter(p => wide(p.ch)).map(p => p.a)) || median(rows.flat().map(p => p.a));
  for (let s = 0; s + rows.length <= list.length; s++) for (let v = -2; v < colours; v++) {
    /* the row as it is, by its other colour, by each flat colour in it: light or dark, the characters decide */
    const plain = list.slice(s, s + rows.length).map(r => v === -2 ? r : v === -1 ? typeof r.other === 'string' ? {ink: r.ink, from: r.from, cols: r.other} : null : r.cores[v]);
    if (plain.some(r => !r || !r.cols.includes('1'))) continue;
    const tail = unmarked(plain[plain.length - 1], false);
    for (const last of tail ? [plain[plain.length - 1], tail] : [plain[plain.length - 1]]) {
      const ink = [...plain.slice(0, -1), last], own = ink[longest.r].ink[2] / longest.w;
      for (const scale0 of pens.space !== 'c' ? [...known, {kx: own, ky: own, measured: true, probe: n < FREE_CHARS}] : known) {
        const {kx, ky} = scale0; if (![kx, ky].every(k => k >= SCALE[0] && k <= SCALE[1])) continue;
        const emx = unit * kx, emy = unit * ky;
        /* as wide as the line, every row of it; the middles say how far off, and all rows say the same */
        const off = rows.map((row, r) => { const [a, b] = extent(row), w = ink[r].ink[2]; return Math.abs(w - (b - a) * kx) > Math.max(3, emx * .5) ? null : ink[r].ink[0] + w / 2 - (a + b) / 2 * kx; });
        if (off.some(o => o === null)) continue;
        const down = rows.map((row, r) => ink[r].ink[1] + ink[r].ink[3] / 2 - middle(row, ky));
        /* rows of one line stand one under the other as the draw calls put them: when they do not (a surface stretched down more than across,
           and not the window's own), the stretch down is not the one across, and one row cannot say which it is */
        if (Math.max(...off) - Math.min(...off) > emx * .35 || Math.max(...down) - Math.min(...down) > emy * .1) continue;
        if (rows.some((row, r) => ink[r].ink[3] > emy * 1.35 || row.length > 3 && ink[r].ink[3] < emy * .55)) continue;
        /* of the offsets that put as many gaps right, the middle one; of the stretches (measured off the row, so a hundredth off), the one with the most of them */
        let best = null; const near = median(off), [from, to] = extent(rows[longest.r]), steps = scale0.measured ? 6 : 0;
        for (let step = -steps; step <= steps; step++) {
          const scale = kx * (1 + step * .0025), base = near + (kx - scale) * (from + to) / 2; let top = -1, tied = [];
          for (let d = -emx * .25; d <= emx * .25; d += .5) { const f = fitAt(rows, ink, scale, base + d), score = f.hit + f.filled; if (score > top + 1e-9) { top = score; tied = []; } if (score > top - 1e-9) tied.push({d, f}); }
          const at = tied[tied.length >> 1]; if (!best || top > best.score + 1e-9 || top > best.score - 1e-9 && (tied.length > best.wide || tied.length === best.wide && Math.abs(step) < Math.abs(best.step))) best = {score: top, wide: tied.length, step, ...at.f, kx: scale, ky: scale0.measured ? scale : ky, dx: base + at.d};
        }
        if (best.hit < HIT || best.filled < FILLED) continue;
        const dy = median(down), there = Math.abs(best.dx) <= emx * .3 && Math.abs(dy) <= emy * .4;
        /* the window's own stretch out of its shape is only where the back buffer is all of the window */
        if (scale0.frame && !there) continue;
        found.push({...best, score: best.hit + best.filled + (scale0.measured ? 0 : .03), dy, s, ink, emx, emy, frame: !!scale0.frame, probe: !!scale0.probe, measured: !!scale0.measured, there});
      }
    }
  }
  /* the same rows read at the window's stretch, standing over all of it: that, and not the same ink at another stretch */
  const framed = new Set(found.filter(f => f.frame).map(f => f.s)), seen = found.filter(f => f.frame || !framed.has(f.s)), answers = seen.filter(f => !f.probe);
  if (!answers.length) return {ok: false, reason: 'no row of this width'};
  /* as good a fit at the window's place (0, 0) as anywhere else: the window's place; a surface somewhere else is rarer than one over all of it */
  answers.sort((a, b) => b.score - a.score || b.there - a.there); const best = answers[0], x0 = rows[0][0].x, y0 = rows[0][0].y;
  /* the same characters seen as well somewhere else (a second row as wide with its gaps in the same places; for a short line, at any stretch) */
  if (seen.some(f => (!f.probe || f.s !== best.s) && f.score > best.score - SURE && (Math.abs(f.dy + y0 * f.ky - best.dy - y0 * best.ky) > best.emy * .4 || Math.abs(f.dx + x0 * f.kx - best.dx - x0 * best.kx) > best.emx * .4))) return {ok: false, reason: 'two places'};
  /* one row on a surface with a stretch of its own: the row's width says how far it is stretched across, nothing in it how far down, and a line
     on another row of that surface would land beside its place. Two rows say it (above); until then there is no answer */
  if (best.measured && rows.length === 1 && Math.abs(best.kx - 1) > .02) return {ok: false, reason: 'one row does not say the stretch down'};
  let place = {space: pens.space, kx: best.kx, ky: best.ky, dx: best.dx, dy: best.dy};
  /* a surface of the window itself, or one shaped like it and shown over all of it: exactly there, not measured. Found elsewhere, the window's
     own coordinates are not this line's */
  const there = Math.abs(place.dx) <= best.emx * .3 && Math.abs(place.dy) <= best.emy * .4;
  if (pens.space === 'c' && !there) return {ok: false, reason: 'not in the window\'s place'};
  if (there && frame && Math.abs(frame[0] - best.kx) < .02 * best.kx && Math.abs(frame[1] - best.ky) < .02 * best.ky) place = {space: pens.space, kx: frame[0], ky: frame[1], dx: 0, dy: 0};
  const cells = cellsOf(input.text, pens, place); if (!cells || !inside(cells, client)) return {ok: false, reason: 'outside the window'};
  return {ok: true, place, redrawn: redrawn(pens), hit: best.hit, fit: fitOf(input.text, pens, place, cells, best), pens};
}
const inside = (cells, client) => !client || cells.every(c => c.x > -c.w && c.y > -c.h && c.x < client[0] && c.y < client[1]);

/* One cell per character of text (newlines left out), client px; blanks between the characters around them. Cells are as high as the em, on the
   middle of the row, as those of a learned layout are. */
function cellsOf(text, pens, place) {
  if (!pens || !place || pens.space !== place.space) return null;
  const chars = [...String(text || '').replace(/[\r\n\u001f]/g, '')]; if (flat(chars.join('')) !== pens.text) return null;
  const em = emOf(pens, place), cells = [];
  for (const row of pens.rows) { const cy = middle(row, place.ky) + place.dy; row.forEach(p => { cells[p.i] = {x: p.x * place.kx + place.dx, y: cy - em / 2, w: p.a * place.kx, h: em}; }); }
  const out = []; let i = 0;
  for (let j = 0; j < chars.length; j++) {
    if (!BLANK.test(chars[j])) { out.push(cells[i++]); continue; }
    let e = j; while (e < chars.length && BLANK.test(chars[e])) e++;
    const prev = cells[i - 1], next = cells[i], count = e - j, one = next && prev && Math.abs(next.y - prev.y) < em * .4 ? Math.max(0, next.x - prev.x - prev.w) / count : em;
    for (let q = 0; q < count; q++) out.push({...(prev || next), x: prev ? prev.x + prev.w + one * q : next.x - em * (count - q), w: one});
    j = e - 1;
  }
  return out;
}
const emOf = (pens, place) => { const all = pens.rows.flat(), full = all.filter(p => wide(p.ch)); return median((full.length ? full : all).map(p => p.a)) * place.ky; };
/* the solved line as a fitted one: what it says about the layout is learned from it like from any other */
function fitOf(text, pens, place, cells, best) {
  const chars = [...String(text || '').replace(/[\r\n\u001f]/g, '')], em = emOf(pens, place), steps = pens.rows.flatMap(row => row.slice(1).map((p, i) => (p.x - row[i].x - row[i].a) * place.kx)), spacing = median(steps);
  const index = []; chars.forEach((c, j) => { if (!BLANK.test(c)) index.push(j); });
  const lines = pens.rows.map((row, r) => {
    const start = r ? index[row[0].i] : 0, end = r + 1 < pens.rows.length ? index[pens.rows[r + 1][0].i] : chars.length, cy = cells[index[row[0].i]].y + em / 2;
    return {start, end, origin: cells[start].x, spacing, hit: best.hit, gaps: row.length - 1, across: [cy - em / 2, cy + em / 2]};
  });
  const ink = best.ink[0].colour;
  return {ok: true, cuts: [0, ...lines.map(l => l.end)], lines, cells, em, spacing, vertical: false, hit: best.hit, advances: cells.map(c => Math.max(1, c.w)), ...(Array.isArray(ink) && {ink})};
}
/* the place in a window of another size: the game shows the same surface stretched. The window's own coordinates are its pixels at any size */
const scaledPlace = (p, x, y) => p.space === 'c' ? p : {...p, kx: p.kx * x, ky: p.ky * y, dx: p.dx * x, dy: p.dy * y};
const placeValid = p => !!p && typeof p === 'object' && /^(c|g|[mt]\d{1,5}x\d{1,5})$/.test(p.space || '') && ['kx', 'ky'].every(k => Number.isFinite(p[k]) && p[k] > .05 && p[k] < 20) && ['dx', 'dy'].every(k => Number.isFinite(p[k]) && Math.abs(p[k]) <= 16384);

module.exports = {solve, pensOf, cellsOf, inside, scaledPlace, placeValid, redrawn};

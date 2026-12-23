// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Calibrate, then hide (placement.calibrateThenHide; on only for games without a profile of their own, whose engine has no
   draw observer and whose glyph layer has no screen position). The game shows its first lines itself; the bridge reads one
   settled picture per line (native/GameTextMask.cs Calibrate) and sends the rows of the line's text: each row's box, the
   box of its ink and a profile along the row of the columns that hold ink in the text's fill colour (outline and shadow
   left out). The line's characters and their advances are known (the hook, the glyph layer). Here:
    - calibrate: the characters are cut into the rows and every row's origin and letter spacing are fitted, so each
      character's cell is known to about a pixel. Cell boundaries of the known sequence have to fall into the blank columns
      between the glyphs; the share that does is the fit's confidence. A line that does not fit is no evidence that the
      game draws it and teaches nothing.
    - observe: what the fitted lines say about the game's layout (origin, em, spacing, line pitch, how wide a row may get,
      what the game does with 、。」 at a row's start), kept per exe as placement.calibratedLayout.
    - place: a later line laid out from that layout while the game's own text is hidden. A line whose row breaks are not
      certain from what was observed is not placed (null): the game draws that line itself and it becomes another
      observation. A wrong break is therefore never drawn; it is seen, on a line the game drew, and narrows the layout.
   Measured on engine-reported cells (validation/fixtures/layout-calibrate/samples.json, validation/layout-calibrate.test.cjs).
   Pure: no I/O. Along = x for rows, y for columns of vertical text; across = the other axis. */

const BLANK = /[\s　​﻿]/;
/* where a glyph's ink ends short of its cell, or starts late in it (the classes of punctuation a line starts or ends with) */
const END_SHORT = {'。': .42, '、': .40, '，': .40, '．': .40, '」': .50, '』': .50, '）': .50, '】': .50, '…': .95, '！': .62, '？': .80};
const START_LATE = {'「': .50, '『': .50, '（': .50, '【': .50};
/* characters a fitted boundary is not taken from: their ink is not centred in the cell */
const LOOSE = new Set([...' 　、。，．…‥「」『』（）()―─ー・！？!?,.〜～ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ：；【】']);
/* 行頭禁則: characters a row does not start with */
const NO_START = new Set([...'、。，．」』）】〕〉》！？!?,.…‥ー〜～ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ・：；々']);
const EST_HIT = .9;
const MIN_CHARS = 8, MIN_HIT = .85, ROW_HIT = .7, MIN_GAPS = 6, SPACING = [-2, 6];

const median = list => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
/* full-width in a Japanese font: CJK, the full-width forms, and the punctuation and symbols of U+2010–U+2BFF (… ― ※ → ○ ★ ♪) */
const wide = ch => { const c = ch.codePointAt(0); return c >= 0x2e80 && !(c >= 0xff61 && c <= 0xff9f) || c >= 0x2010 && c <= 0x2bff; };

/* Advances for a line the glyph layer did not measure: a full-width character is one em, the rest half. */
function estimateAdvances(text, em) { return [...text].map(ch => wide(ch) ? em : em / 2); }

/* The ink the characters [i,j) are expected to show along the row, and how far into the first cell it starts. */
function inkExtent(chars, adv, i, j, s) {
  let width = 0; for (let k = i; k < j; k++) width += adv[k]; width += s * (j - i - 1);
  let lead = 0, k = i;
  while (k < j - 1 && BLANK.test(chars[k])) { lead += adv[k] + s; k++; }
  lead += adv[k] * (START_LATE[chars[k]] === undefined ? .04 : START_LATE[chars[k]]);
  const tail = adv[j - 1] * (1 - (END_SHORT[chars[j - 1]] === undefined ? .96 : END_SHORT[chars[j - 1]]));
  return {width: width - lead - tail, lead};
}

/* The sequence cut into rows.length consecutive runs whose expected ink matches each row's. The last row may carry the
   game's click-wait mark after its text (up to 1.6 em more ink). Returns the cut indices [0, …, n]. */
function cutRows(chars, adv, widths, s, em) {
  const n = chars.length, K = widths.length, INF = 1e18;
  const cost = Array.from({length: K + 1}, () => new Float64Array(n + 1).fill(INF)), back = Array.from({length: K + 1}, () => new Int32Array(n + 1));
  cost[0][0] = 0;
  for (let k = 1; k <= K; k++) for (let j = k; j <= n; j++) for (let i = k - 1; i < j; i++) {
    if (cost[k - 1][i] >= INF) continue;
    const d = widths[k - 1] - inkExtent(chars, adv, i, j, s).width;
    const c = cost[k - 1][i] + (k < K ? Math.abs(d) : d < 0 ? -d : Math.max(0, d - 1.6 * em) + Math.min(d, 1.6 * em) * .05);
    if (c < cost[k][j]) { cost[k][j] = c; back[k][j] = i; }
  }
  const cuts = [n]; for (let k = K, j = n; k > 0; k--) { j = back[k][j]; cuts.push(j); }
  return cuts.reverse();
}

/* One row: the origin (where the first cell starts) and the letter spacing, from the blank columns of row.cols. */
function fitRow(row, chars, adv, em) {
  const n = chars.length, cols = row.cols, L = cols.length, o = row.from;
  const cum = [0]; for (const a of adv) cum.push(cum[cum.length - 1] + a);
  if (!cols.includes('1')) return null;
  /* the row's ink starts where its outline does; a thin first glyph (「) may have no pixel of the pure fill colour at all */
  const lo = Number.isFinite(row.start) ? row.start : o + cols.indexOf('1'), lead = inkExtent(chars, adv, 0, n, 0).lead;
  const blank = q => q >= 0 && q < L && cols.charCodeAt(q) === 48;
  const hitsOf = (x0, s) => { let h = 0; for (let i = 1; i < n; i++) if (blank(Math.floor(x0 + cum[i] + (i - .5) * s) - o)) h++; return h - Math.abs(s) * .02; };
  let best = -1e9; const tied = [];
  for (let s = SPACING[0]; s <= SPACING[1] + 1e-9; s += .25) for (let x0 = lo - lead - em * .35; x0 < lo - lead + em * .35; x0 += .25) {
    const h = hitsOf(x0, s);
    if (h > best + 1e-9) { best = h; tied.length = 0; tied.push([x0, s]); } else if (Math.abs(h - best) < 1e-9) tied.push([x0, s]);
  }
  /* of the fits that hit as many gaps, the spacing of the first found and the middle origin */
  let s = tied[0][1], x0 = median(tied.filter(t => t[1] === s).map(t => t[0]));
  const gaps = []; for (let k = 0; k < L;) { if (!blank(k)) { k++; continue; } let e = k; while (e < L && blank(e)) e++; gaps.push([o + k, o + e]); k = e; }
  /* least squares on the centres of the gaps between two full-bodied glyphs: centre = x0 + cum[i] + (i - .5) s */
  const A = [], y = [];
  for (let i = 1; i < n; i++) {
    if (LOOSE.has(chars[i - 1]) || LOOSE.has(chars[i])) continue;
    const b = x0 + cum[i] + (i - .5) * s, g = gaps.find(g => g[0] - 1 <= b && b <= g[1] + 1 && g[1] - g[0] <= em * .5);
    if (g) { A.push(i - .5); y.push((g[0] + g[1]) / 2 - cum[i]); }
  }
  if (y.length >= 6) {
    const m = y.length, sa = A.reduce((p, v) => p + v, 0), sy = y.reduce((p, v) => p + v, 0), saa = A.reduce((p, v) => p + v * v, 0), say = A.reduce((p, v, k) => p + v * y[k], 0), det = m * saa - sa * sa;
    if (Math.abs(det) > 1e-9) { s = (m * say - sa * sy) / det; x0 = (sy - s * sa) / m; }
  } else if (y.length) x0 = median(y.map((v, k) => v - A[k] * s));
  return {origin: x0, spacing: s, hit: n > 1 ? Math.max(0, best) / (n - 1) : 0, gaps: y.length};
}

/* input: {text, advances, rows:[{box:[x,y,w,h], ink:[x,y,w,h], from, cols}], vertical}
     text      the line as the game shows it (blanks included when they have an advance), newlines left out
     advances  one per character of text, picture px
     rows      the rows of the line's text in reading order is not required: they are ordered here
   Returns {ok:true, cuts, lines:[{start,end,origin,spacing,hit,gaps,across:[from,to]}], cells:[{x,y,w,h}], em, spacing}
   or {ok:false, reason}. */
function calibrate(input) {
  const chars = [...String(input && input.text || '')], adv = (input && input.advances || []).map(Number), vertical = !!(input && input.vertical);
  if (!chars.length || adv.length !== chars.length || adv.some(a => !(a > 0))) return {ok: false, reason: 'advances'};
  if (chars.filter(c => !BLANK.test(c)).length < MIN_CHARS) return {ok: false, reason: 'short'};
  const rows = (input.rows || []).filter(r => r && typeof r.cols === 'string' && r.cols.includes('1') && Array.isArray(r.ink) && Array.isArray(r.box)).slice();
  if (!rows.length || rows.length > chars.length) return {ok: false, reason: 'rows'};
  rows.sort(vertical ? (a, b) => (b.box[0] + b.box[2]) - (a.box[0] + a.box[2]) : (a, b) => a.box[1] - b.box[1]);
  const em = median(adv.filter((a, i) => wide(chars[i]))) || median(adv);
  const widths = rows.map(r => vertical ? r.ink[3] : r.ink[2]);
  const fitAll = s => { const cuts = cutRows(chars, adv, widths, s, em); return {cuts, fits: rows.map((r, k) => cuts[k + 1] > cuts[k] ? fitRow(Object.assign({start: vertical ? r.ink[1] : r.ink[0]}, r), chars.slice(cuts[k], cuts[k + 1]), adv.slice(cuts[k], cuts[k + 1]), em) : null)}; };
  let pass = fitAll(0);
  /* the spacing the sure rows show, then the rows cut again with it */
  const sure = pass.fits.filter((f, k) => f && pass.cuts[k + 1] - pass.cuts[k] >= MIN_CHARS && f.hit >= .9).map(f => f.spacing);
  if (sure.length && Math.abs(median(sure)) > .4) pass = fitAll(median(sure));
  const {cuts, fits} = pass;
  if (fits.some(f => !f)) return {ok: false, reason: 'rows'};
  let gaps = 0, hitSum = 0, hitN = 0; const lines = [], cells = [];
  for (let k = 0; k < rows.length; k++) {
    const f = fits[k], i0 = cuts[k], i1 = cuts[k + 1], count = i1 - i0, r = rows[k];
    gaps += f.gaps;
    if (count >= 4 && f.hit < ROW_HIT) return {ok: false, reason: 'gaps', hit: f.hit};
    if (count >= 4) { hitSum += f.hit * (count - 1); hitN += count - 1; }
    if (f.spacing < SPACING[0] - .01 || f.spacing > SPACING[1] + .01) return {ok: false, reason: 'spacing'};
    const want = inkExtent(chars, adv, i0, i1, f.spacing).width, d = widths[k] - want;
    if (d < -em * .8 || d > em * (k === rows.length - 1 ? 2.2 : .8)) return {ok: false, reason: 'width'};
    /* a row too short to fit on its own starts where the rows before it start (rows of one block share their start) */
    let origin = f.origin, spacing = f.spacing;
    if (count < 4 && lines.length) { origin = lines[0].origin; spacing = lines[0].spacing; }
    const across = vertical ? [r.ink[0], r.ink[0] + r.ink[2]] : [r.ink[1], r.ink[1] + r.ink[3]];
    lines.push({start: i0, end: i1, origin, spacing, hit: f.hit, gaps: f.gaps, across});
    for (let j = i0, at = origin; j < i1; j++) {
      const centre = (across[0] + across[1]) / 2;
      cells.push(vertical ? {x: centre - em / 2, y: at, w: em, h: adv[j]} : {x: at, y: centre - em / 2, w: adv[j], h: em});
      at += adv[j] + spacing;
    }
  }
  /* over the whole line most boundaries lie in a gap; one row may fall short (kana that touch), none below ROW_HIT */
  if (gaps < MIN_GAPS || !hitN || hitSum / hitN < MIN_HIT) return {ok: false, reason: 'gaps', hit: hitN ? hitSum / hitN : 0};
  return {ok: true, cuts, lines, cells, em, spacing: median(lines.filter(l => l.end - l.start >= 4).map(l => l.spacing)), vertical};
}

/* The indent of a paragraph. The game writes it as blanks at the start of the text, and the text that comes in has lost them on some
   lines and kept them on others (あやかしびと（妖人） trial, 2026-12-24: 「昨日の…」 is drawn one character right of its second row,
   「　飯塚薫が…」 brings the blank along). A line with its blanks, or one that opens with a bracket, starts at the left edge of the
   box; any other line starts the indent further in. */
function indentOf(layout, text) { const c = [...String(text || '')][0]; return c === undefined || BLANK.test(c) || START_LATE[c] !== undefined ? 0 : layout && layout.indent || 0; }
/* {left, indent}: the left edge of the box a fitted line shows. A later row that starts one or two characters left of the first row
   shows it at once; of one row alone it is told from the lines before */
function edges(layout, result, text) {
  const first = result.lines[0], step = result.em + result.spacing, c = [...String(text || '')][0], known = layout && layout.indent || 0;
  const whole = d => { const n = Math.round(d / step); return (n === 1 || n === 2) && Math.abs(d - n * step) <= 3 ? d : 0; };
  if (c === undefined) return {left: first.origin, indent: known};
  const later = result.lines.slice(1).find(l => l.end - l.start >= 4), bare = !BLANK.test(c) && START_LATE[c] === undefined;
  if (later) { const d = whole(first.origin - later.origin); return d && !BLANK.test(c) ? {left: later.origin, indent: bare ? d : known} : {left: first.origin, indent: known}; }
  if (!layout) return {left: first.origin, indent: 0};
  const off = first.origin - layout.origin[0];
  if (!bare || Math.abs(off) <= 2) return known || !whole(-off) ? {left: first.origin, indent: known} : {left: first.origin, indent: whole(-off)};
  if (known) return {left: first.origin - known, indent: known};
  return whole(off) ? {left: layout.origin[0], indent: whole(off)} : {left: first.origin, indent: 0};
}

/* How far the row's cells reach along it, from the row's origin: the room the characters [start,end) take. */
function reach(adv, start, end, spacing) { let w = 0; for (let k = start; k < end; k++) w += adv[k] + spacing; return w - spacing; }

/* A line whose font size nobody reported: the em is tried around the height of the rows' ink, and the fit whose
   boundaries fall into the most gaps is the line's (of equal fits the one with the least letter spacing: an em one pixel
   short with one pixel of spacing puts the cells at the same places). input: {text, rows, vertical, em?}; advances are
   estimated (a full-width character one em, the rest half), so a proportional font does not fit and is not calibrated.
   Returns calibrate()'s result with the advances used. */
function fitLine(input) {
  const rows = (input.rows || []).filter(r => r && Array.isArray(r.ink)), text = String(input.text || '');
  if (!rows.length) return {ok: false, reason: 'rows'};
  const guess = median(rows.map(r => input.vertical ? r.ink[2] : r.ink[3])) / .92;
  const tries = input.em > 0 ? [input.em] : []; if (!tries.length) for (let em = Math.max(8, Math.round(guess * .9)); em <= Math.round(guess * 1.3); em++) tries.push(em);
  let best = null, fail = null;
  for (const em of tries) {
    const advances = estimateAdvances(text, em), r = calibrate({text, advances, rows, vertical: input.vertical});
    if (!r.ok) { fail = fail || r; continue; }
    let sum = 0, n = 0; for (const l of r.lines) { const c = l.end - l.start; if (c >= 4) { sum += l.hit * (c - 1); n += c - 1; } }
    r.hit = n ? sum / n : 0; r.advances = advances;
    /* estimated advances: a font that is not quite monospace still fits loosely (measured: .87, 3.8 px off) */
    if (!(input.em > 0) && r.hit < EST_HIT) { fail = fail || {ok: false, reason: 'gaps', hit: r.hit}; continue; }
    if (!best || r.hit > best.hit + .02 || Math.abs(r.hit - best.hit) <= .02 && Math.abs(r.spacing) < Math.abs(best.spacing)) best = r;
  }
  return best || fail || {ok: false, reason: 'rows'};
}

/* What one fitted line says about the layout, added to what is known (layout may be null).
   layout: {client:[w,h], vertical, origin:[along, across], em, spacing, linePitch, width:[fits, breaks], startRule, seen, wrapped}
     width[0]   the widest run of cells a row was seen to hold
     width[1]   the narrowest run that was seen not to fit (the row broke before its last character); null until a line wrapped
     startRule  what the game does when a row would start with 、。」: 'hang' (stays on the row above, past its width),
                'pull' (the character before it comes down too), 'none' (it starts the row); null until seen
   context: {text, advances, client, forced:[indices a row starts at because the script says so]} */
function observe(layout, result, context) {
  if (!result || !result.ok) return layout;
  const chars = [...context.text], adv = context.advances.map(Number), forced = new Set(context.forced || []);
  const first = result.lines[0], next = layout ? JSON.parse(JSON.stringify(layout)) : {client: context.client.slice(0, 2), vertical: !!result.vertical, origin: [first.origin, (first.across[0] + first.across[1]) / 2], em: result.em, spacing: result.spacing, linePitch: null, width: [0, null], startRule: null, seen: 0, wrapped: 0};
  next.seen++;
  const edge = edges(layout, result, context.text);
  /* found out only now: the first rows measured before reached that much further, and how wide a row may get is seen again */
  if (layout && edge.indent !== (layout.indent || 0)) next.width[1] = null;
  if (!layout || edge.indent !== (layout.indent || 0)) { next.origin[0] = edge.left; if (edge.indent) next.indent = edge.indent; }
  if (result.lines.length > 1) {
    const pitches = []; for (let k = 1; k < result.lines.length; k++) { const a = result.lines[k - 1].across, b = result.lines[k].across; pitches.push(Math.abs((b[0] + b[1]) / 2 - (a[0] + a[1]) / 2)); }
    next.linePitch = median(pitches);
  }
  result.lines.forEach((line, k) => {
    const lead = k === 0 ? Math.max(0, line.origin - edge.left) : 0, w = lead + reach(adv, line.start, line.end, line.spacing);
    const last = k === result.lines.length - 1, breaksHere = !last && !forced.has(line.end);
    /* a character hung past the row's width says nothing about the width */
    const hung = breaksHere && NO_START.has(chars[line.end - 1]) && line.end - line.start > 1 && !NO_START.has(chars[line.end - 2]);
    const held = hung ? lead + reach(adv, line.start, line.end - 1, line.spacing) : w;
    if (held > next.width[0]) next.width[0] = held;
    if (!breaksHere) return;
    next.wrapped++;
    const over = w + line.spacing + adv[line.end], known = next.width[1];
    /* hung: the row holds, with its 。, what a row was seen not to hold */
    if (hung && next.width[1] !== null && w >= next.width[1] - .5) next.startRule = 'hang';
    if (!hung && !NO_START.has(chars[line.end]) && (known === null || over < known)) next.width[1] = over;
    if (next.startRule === 'hang') return;
    if (NO_START.has(chars[line.end])) next.startRule = 'none';
    else if (line.end + 1 < chars.length && NO_START.has(chars[line.end + 1]) && next.width[0] && w + line.spacing + adv[line.end] <= next.width[0] + .5) next.startRule = 'pull';
  });
  if (next.width[1] !== null && next.width[1] <= next.width[0]) next.width[1] = null; /* contradicting rows: the break is not understood yet */
  return next;
}

/* A line laid out from the layout, the game's own text hidden. Null with a reason when a row break of it is not certain.
   Returns {cells:[{x,y,w,h}], breaks:[row starts]} | {cells:null, reason}. forced: indices a row starts at (the script's own breaks). */
function place(layout, text, advances, forced) {
  if (!layout || !(layout.em > 0) || !Array.isArray(layout.origin)) return {cells: null, reason: 'no layout'};
  const chars = [...String(text || '')], adv = (advances || []).map(Number);
  if (!chars.length || adv.length !== chars.length) return {cells: null, reason: 'advances'};
  const s = layout.spacing || 0, [fits, over] = layout.width || [0, null], must = new Set(forced || []);
  const lead = indentOf(layout, text), breaks = [0]; let start = 0, w = lead;
  for (let i = 0; i < chars.length; i++) {
    const add = (i > start ? s : 0) + adv[i];
    if (must.has(i) && i > start) { breaks.push(i); start = i; w = adv[i]; continue; }
    if (w + add <= fits + .5) { w += add; continue; }           /* seen to fit */
    if (over === null) return {cells: null, reason: 'width unknown'};   /* longer than any row seen, and no row seen to break */
    if (w + add < over - .5) return {cells: null, reason: 'width between'}; /* between the widest that fit and the narrowest that broke */
    /* the character does not fit: it starts a row, unless a row may not start with it */
    if (NO_START.has(chars[i])) {
      if (layout.startRule === 'hang') { w += add; continue; }
      if (layout.startRule === 'pull' && i - 1 > start) { breaks.push(i - 1); start = i - 1; w = adv[i - 1] + s + adv[i]; continue; }
      if (layout.startRule !== 'none') return {cells: null, reason: 'row start'};
    }
    breaks.push(i); start = i; w = adv[i];
  }
  if (breaks.length > 1 && !(layout.linePitch > 0)) return {cells: null, reason: 'line pitch unknown'};
  const cells = [];
  for (let k = 0; k < breaks.length; k++) {
    const end = k + 1 < breaks.length ? breaks[k + 1] : chars.length, across = layout.origin[1] + (layout.vertical ? -1 : 1) * k * (layout.linePitch || 0);
    for (let j = breaks[k], at = layout.origin[0] + (k ? 0 : lead); j < end; j++) {
      cells.push(layout.vertical ? {x: across - layout.em / 2, y: at, w: layout.em, h: adv[j]} : {x: at, y: across - layout.em / 2, w: adv[j], h: layout.em});
      at += adv[j] + s;
    }
  }
  return {cells, breaks};
}

/* The layout for another client size: the game shows the same picture stretched. */
function scaled(layout, client) {
  if (!layout || !client || !(layout.client && layout.client[0] > 0 && layout.client[1] > 0)) return null;
  const kx = client[0] / layout.client[0], ky = client[1] / layout.client[1];
  if (Math.abs(kx - 1) < 1e-6 && Math.abs(ky - 1) < 1e-6) return layout;
  const along = layout.vertical ? ky : kx, across = layout.vertical ? kx : ky;
  return Object.assign({}, layout, {client: client.slice(0, 2), origin: [layout.origin[0] * along, layout.origin[1] * across], em: layout.em * across, spacing: layout.spacing * along, ...(layout.indent ? {indent: layout.indent * along} : {}),
    linePitch: layout.linePitch === null ? null : layout.linePitch * across, width: [layout.width[0] * along, layout.width[1] === null ? null : layout.width[1] * along]});
}

/* Does a fitted line agree with the layout it was hidden by? (a check line the game drew itself) */
function agrees(layout, result, tolerance, text) {
  if (!layout || !result || !result.ok) return false;
  const t = tolerance || 2, first = result.lines[0];
  const edge = edges(layout, result, text), news = edge.indent !== (layout.indent || 0);
  return Math.abs(edge.left - layout.origin[0]) <= (news ? layout.em * 2.3 : t) && Math.abs((first.across[0] + first.across[1]) / 2 - layout.origin[1]) <= t && Math.abs(result.em - layout.em) <= t &&
    drift(layout, result, Math.max(...result.lines.map(l => l.end - l.start))) <= t;
}
/* how far apart the last characters of a row of n are. The em and the letter spacing are only known together, as the step from one
   character to the next (an em one pixel short with one pixel of spacing is the same step) */
function drift(layout, result, n) { return Math.abs(result.em + result.spacing - layout.em - layout.spacing) * Math.max(0, n - 1); }
/* a line that agrees, but is too short to tell: its step would put the end of a full row off its place */
function unsettled(layout, result, tolerance) { return drift(layout, result, Math.floor(layout.width[0] / (layout.em + layout.spacing))) > (tolerance || 2); }

/* Is the game's own text in the cells of a line that was hidden? rows: what the bridge read then (null: no text found). Counts the
   characters whose cell holds ink of a row of text; two are the game's (one may be a wait mark that moved into a cell). A line of one
   character needs one. cells null (a line that could not be laid out): a row of text that starts where the layout starts its rows. */
function stillShown(layout, text, cells, rows, vertical) {
  const list = (rows || []).filter(r => r && Array.isArray(r.ink) && typeof r.cols === 'string'), across = r => vertical ? [r.ink[0], r.ink[0] + r.ink[2]] : [r.ink[1], r.ink[1] + r.ink[3]];
  if (!cells) {
    const em = layout.em, pitch = layout.linePitch > 0 ? layout.linePitch : em * 1.5;
    return list.some(r => {
      const [a, b] = across(r), row = ((a + b) / 2 - layout.origin[1]) * (vertical ? -1 : 1) / pitch, from = vertical ? r.ink[1] : r.ink[0];
      return row > -.4 && row < 8 && Math.abs(row - Math.round(row)) * pitch < em * .5 && from > layout.origin[0] - em && from < layout.origin[0] + em * 2;
    });
  }
  const chars = [...text]; let seen = 0, drawn = 0;
  chars.forEach((ch, i) => {
    if (BLANK.test(ch) || !cells[i]) return; drawn++;
    const c = cells[i], mid = vertical ? c.x + c.w / 2 : c.y + c.h / 2, size = vertical ? c.w : c.h, from = vertical ? c.y : c.x, len = vertical ? c.h : c.w;
    for (const r of list) {
      const [a, b] = across(r); if (mid < a - size * .1 || mid > b + size * .1) continue;
      let n = 0; for (let q = Math.round(from + len * .1); q < from + len * .9; q++) if (r.cols[q - r.from] === '1') n++;
      if (n >= Math.max(2, len * .1)) { seen++; break; }
    }
  });
  return seen >= Math.min(2, drawn);
}

module.exports = {calibrate, stillShown, fitLine, observe, place, scaled, agrees, unsettled, estimateAdvances, MIN_CHARS, MIN_HIT};

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.unityLines (2026-12-23): the hook reads the dialogue component of a Unity game itself (native/megulithook/UnityLines.h),
   whatever framework typed into it, and reports the characters it laid out with their places on screen:

     ToMe_UNITYLINE cells <role> <page> <hidden> <sw> <sh> <em> <rrggbb> <at> <count> x,y,w,h,code[r];...   (tabs between fields)
     ToMe_UNITYLINE gone <role> <page>
     ToMe_UNITYLINE who <code>;<code>;...   who says the page reported next
     ToMe_UNITYLINE known                   Artemis: the layer of the lines is known from an earlier start of the game
     ToMe_UNITYLINE lost                    the dialogue on screen cannot be placed: its text stream is the line (core/engine-lines.cjs)

   code = hex UTF-16 character, a (newline) between two rows; r = a character of a reading the game sets above its words. A long
   text comes in several messages (at = the first cell of this one). This module turns them into ToMe_CHARS records, one line per
   sentence of the page. A component that keeps its text and goes on in a new row (a whole-page text) starts a new sentence there;
   a click wait inside a sentence makes the sentence longer.

   The text layers of an Artemis game are said the same way (draw.artemisLines, native/megulithook/ArtemisLines.h). Their places are
   those of the picture the engine composes, so the size that goes with them is the game's canvas, not the window's. */
const TP = require('./text-paths.cjs');

const ROLES = new Set(['line', 'name']);
const PLATE = 910001; // the game's own name plate among the reader's extra rows
const MAX_CELLS = 4000;
const CLOSED = /[。！？!?」』）)♪】〉》…―—]\s*$/u;
const KANJI = /[㐀-鿿々〆ヶ]/u;

function cellsOf(field) {
  const cells = [];
  for (const part of field.split(';')) {
    if (!part) continue;
    const m = /^(-?\d+),(-?\d+),(\d+),(\d+),([0-9a-f]{1,4})(r?)(?:,([0-9a-f]{6}))?$/.exec(part);
    if (!m) return null;
    cells.push({ rect: m.slice(1, 5).map(Number), ch: String.fromCharCode(parseInt(m[5], 16)), reading: m[6] === 'r', ...(m[7] && { color: '#' + m[7] }) });
  }
  return cells;
}

function parse(raw) {
  const f = String(raw || '').split('\t');
  if (f[0] === 'ToMe_UNITYLINE gone') return f.length === 3 && ROLES.has(f[1]) ? { gone: true, role: f[1], page: Number(f[2]) } : null;
  if (f[0] !== 'ToMe_UNITYLINE cells' || f.length !== 11 || !ROLES.has(f[1]) || !/^[0-9a-f]{6}$/.test(f[7])) return null;
  const [page, hidden, sw, sh, em] = f.slice(2, 7).map(Number), [at, count] = f.slice(8, 10).map(Number);
  const cells = cellsOf(f[10]);
  if (!cells || ![page, sw, sh, em, at, count].every(Number.isSafeInteger) || !(sw > 0 && sh > 0 && at >= 0 && count > 0) ||
    count > MAX_CELLS || at + cells.length > count) return null;
  return { role: f[1], page, hidden: hidden === 1, sw, sh, em, color: f[7], at, count, cells };
}

/* the whole report of a role, once its last message is in */
function assemble(state, m) {
  if (m.at === 0) state.open = { ...m, cells: [] };
  const open = state.open;
  if (!open || open.page !== m.page || open.count !== m.count || open.cells.length !== m.at) { state.open = null; return null; }
  open.cells.push(...m.cells);
  if (open.cells.length < open.count) return null;
  state.open = null;
  return open;
}

/* cells -> what is read (chars with their rows) and the readings above them. A surrogate pair is one character on two cells of one place */
function layout(cells) {
  const chars = [], readings = [];
  let row = 0;
  for (const c of cells) {
    if (c.reading) { readings.push(c); continue; }
    if (c.ch === '\n') { row++; continue; }
    const last = chars.at(-1);
    if (last && /^[\ud800-\udbff]$/.test(last.ch) && /^[\udc00-\udfff]$/.test(c.ch)) { last.ch += c.ch; continue; }
    chars.push({ ch: c.ch, rect: c.rect, row, ...(c.color && { color: c.color }) });
  }
  /* the mark a game blinks behind its text while it waits for a click */
  while (chars.length > 1 && /^[▼▽▾▿▶▷►]$/.test(chars.at(-1).ch)) chars.pop();
  for (const c of chars) if (/^[\ud800-\udfff]$/.test(c.ch)) c.ch = '�';
  return { chars, readings };
}

/* [start, count, reading] over chars: the characters of one reading stand side by side; it belongs to the words under it */
function rubyOf({ chars, readings }) {
  const groups = [];
  for (const c of readings) {
    const g = groups.at(-1), p = g?.at(-1);
    if (p && Math.abs(c.rect[1] - p.rect[1]) <= p.rect[3] / 2 && c.rect[0] >= p.rect[0] &&
      c.rect[0] - (p.rect[0] + p.rect[2]) <= Math.max(p.rect[2], p.rect[3]) * .6) g.push(c);
    else groups.push([c]);
  }
  const spans = [];
  for (const g of groups) {
    const x0 = g[0].rect[0], last = g.at(-1).rect, x1 = last[0] + last[2], middle = g[0].rect[1] + g[0].rect[3] / 2;
    const under = chars.filter(c => c.rect[1] + c.rect[3] / 2 > middle);
    if (!under.length) continue;
    const row = under[0].row;
    let own = [];
    chars.forEach((c, i) => {
      if (c.row === row && Math.min(x1, c.rect[0] + c.rect[2]) - Math.max(x0, c.rect[0]) > Math.min(last[2], c.rect[2]) / 4) own.push(i);
    });
    /* a reading wider than its word reaches over the kana beside it */
    if (own.some(i => KANJI.test(chars[i].ch))) {
      while (!KANJI.test(chars[own[0]].ch)) own.shift();
      while (!KANJI.test(chars[own.at(-1)].ch)) own.pop();
    }
    if (own.length && own.at(-1) - own[0] === own.length - 1) spans.push([own[0], own.length, g.map(c => c.ch).join('')]);
  }
  return spans.sort((a, b) => a[0] - b[0]).filter((s, i, all) => !i || s[0] >= all[i - 1][0] + all[i - 1][1]);
}

const flat = chars => chars.map(c => c.ch).join('');

/* the sentences of a page: [{ line, start, end }] over its characters */
function sentences(state, report, chars) {
  const text = flat(chars), was = state.page;
  const grown = was && text.startsWith(was.text) ? was : null;
  let pieces = [], from = 0;
  if (grown && grown.number === report.page) { pieces = grown.pieces; from = grown.pieces.at(-1)?.end ?? 0; }
  else if (was) {
    /* a page that scrolled keeps the sentences still on it */
    for (let i = 1; i < was.pieces.length && !pieces.length; i++) {
      const cut = was.pieces[i].start, kept = [...was.text].slice(cut).join('');
      if (text.startsWith(kept)) { pieces = was.pieces.slice(i).map(p => ({ ...p, start: p.start - cut, end: p.end - cut })); from = pieces.at(-1).end; }
    }
  }
  if (from < chars.length) {
    const before = chars[from - 1], newRow = before && chars[from].row > before.row && CLOSED.test(flat(chars.slice(0, from)));
    if (from && !newRow) pieces.at(-1).end = chars.length;
    else pieces.push({ line: ++state.lines, start: from, end: chars.length });
  }
  state.page = { number: report.page, text, pieces };
  return pieces;
}

/* the words the game draws in another colour than the line, as ranges of the text (rich-text.cjs richTextColors) */
function colorsOf(own) {
  const spans = [];
  let at = 0;
  own.forEach((c, i) => {
    if (i && c.row > own[i - 1].row) at++;
    const last = spans.at(-1), start = at;
    at += c.ch.length;
    if (!c.color) return;
    if (last?.color === c.color && last.end === start) last.end = at; else spans.push({ start, end: at, color: c.color });
  });
  return spans;
}

function record(report, chars, ruby, piece) {
  const own = chars.slice(piece.start, piece.end);
  const text = own.map((c, i) => (i && c.row > own[i - 1].row ? '\n' : '') + c.ch).join('');
  const spans = ruby.filter(([s, n]) => s >= piece.start && s + n <= piece.end).map(([s, n, r]) => [s - piece.start, n, r]);
  const colors = colorsOf(own);
  return { engine: 'unity', line: piece.line, hidden: report.hidden, ...(colors.length && { colors }), sw: report.sw, sh: report.sh, em: report.em, color: report.color,
    rects: own.map(c => c.rect), text, ...(TP.validRuby(spans, text, own.length) ? { ruby: spans } : {}) };
}
const cleared = (line, more = {}) => ({ engine: 'unity', line, hidden: false, sw: 1, sh: 1, rects: [], text: '', ...more });

/* one message of the hook -> the records it completes */
function feed(state, raw) {
  const m = parse(raw);
  if (!m) return [];
  const own = state[m.role] ??= { lines: 0, sent: new Map() };
  if (m.gone) {
    own.open = null;
    const sent = [...own.sent.keys()];
    own.sent.clear();
    return m.role === 'name' ? sent.map(() => cleared(++own.lines, { role: 'name', id: 'N:0' })) : sent.map(line => cleared(line));
  }
  const report = assemble(own, m);
  if (!report) return [];
  const { chars, readings } = layout(report.cells);
  if (!chars.length) return [];
  if (m.role === 'name') {
    own.sent.set(0, '');
    return [{ ...record(report, chars, [], { line: ++own.lines, start: 0, end: chars.length }), role: 'name', id: 'N:0' }];
  }
  const ruby = rubyOf({ chars, readings });
  const records = sentences(own, report, chars).map(p => record(report, chars, ruby, p));
  /* the reader takes the last one it gets as the line being read, so a sentence that changed brings the ones after it along */
  const first = records.findIndex(r => own.sent.get(r.line) !== JSON.stringify(r));
  if (first < 0) return [];
  for (const r of records) own.sent.set(r.line, JSON.stringify(r));
  return records.slice(first);
}

function receive(hooks, raw) {
  const pid = hooks.gamePid?.();
  if (!(pid > 0)) return;
  if (raw === 'ToMe_UNITYLINE lost') { require('./engine-lines.cjs').lost(hooks, 'line'); return; }
  /* an Artemis game whose text layer is known from its last start (core/engine-learned.cjs): nothing is measured before the hide */
  if (raw === 'ToMe_UNITYLINE known') { if (hooks.profile?.engine === 'artemis') { hooks.layoutNotNeeded('artemis'); hooks.layoutFound('artemis'); } return; }
  const who = /^ToMe_UNITYLINE who\t((?:[0-9a-f]{1,4};){1,32})$/.exec(raw);
  if (who) { hooks.recordSpeaker(String.fromCharCode(...who[1].split(';').slice(0, -1).map(c => parseInt(c, 16)))); return; }
  if (hooks.unityLines?.pid !== pid) hooks.unityLines = { pid };
  const artemis = hooks.profile?.engine === 'artemis', canvas = artemis ? require('./engine-text-rows.cjs').canvasOf(hooks, 'artemis') : null;
  for (const r of feed(hooks.unityLines, raw)) {
    /* the name plate the game goes on drawing itself: only its place counts, a translation above the line keeps off it */
    if (r.role === 'name' && !artemis) {
      const plate = hooks.unityLines.plate;
      if (r.rects.length && !r.hidden) {
        hooks.unityLines.plate = true;
        hooks.glyphExtra({ type: 'hookGlyphExtra', state: 'placed', kind: 'n', id: PLATE, game: true, text: r.text.replace(/\n/g, ''), rects: r.rects, canvas: [r.sw, r.sh] });
        continue;
      }
      if (plate) { hooks.unityLines.plate = false; hooks.glyphExtra({ type: 'hookGlyphExtra', state: 'gone', id: PLATE }); }
    }
    if (artemis) {
      r.engine = 'artemis';
      /* 1x1: places in the picture the engine composes. Any other size is the window's, which the engine had already fitted them to */
      if (r.sw === 1 && r.rects.length) [r.sw, r.sh] = canvas || hooks.layoutClient() || [r.sw, r.sh];
      if (r.role !== 'name' && r.rects.length) { hooks.layoutNotNeeded('artemis'); hooks.layoutFound('artemis'); }
    }
    hooks.unityLines.colors = { text: r.text, spans: r.colors || [] }; // read by engine-lines.cjs with this record
    hooks.charRects(TP.formatChars(r));
  }
}

module.exports = { receive, feed };

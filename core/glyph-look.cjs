// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.lookFromPicture (games nobody calibrated): how the game paints its letters. The engines' own observers say where a hidden character
   stands and at most what colour it has. The outline round it, the shadow under it and how thick its strokes are were on nobody's record,
   so the reader drew a bold white line with a black outline as a thin grey one (2026-12-25, a cloud run: ten games of eight engines).
   They are on the picture whenever the game's own text is, so one line is looked at. The player must not see that (2026-12-25, recordings of 55
   games: the game's line and ours on top of each other, half a line, letters that got bold a second later), so nothing changes while a line
   stands:
     - while nobody knows how the game writes, a line stays the game's from its first character to its last: its text is let through as soon as the
       line comes, and the reader's letters step aside before they were ever painted (aside). Readings, translation and clicks are there as ever,
     - once it stands still its picture is kept (with). The bridge says when the line leaves it (left), and the game's text is left out again,
     - with the next line, hidden from its first frame, comes the picture without text. What differs between the two inside the kept line's
       cells is the game's text (native/GlyphLook.cs). Its numbers become the look the records carry for the reader (core/text-paths.cjs LOOK),
       kept for this exe on this PC, and this line is the first one of the reader's: in the game's own look from its first frame. A pair that says
       nothing (another scene) leaves this line to the game as well, LINES of them at most.
     - A line the game drew before anything was hidden (learning mode switched on over it) is kept the same way and needs no letting through.
   Every sentence keeps the colour its own record names, and the outline colour its engine names for it: only what the engine does not
   say comes from the picture. A game that does not draw its text again when it is let through ends it for the run; an engine file whose
   layer never gives a standing line back says letsThrough:false. A page of several sentences can show the ones already read in a darker colour
   (NeXAS: half as bright): that is looked at on an earlier line of the page, once a game (page.lineColors), and goes to the reader as one share
   for all of them. What the engine reports while the text is let through waits and is taken in order afterwards. */
const Profiles = require('./profiles/index.cjs');
const floatingBox=require('../web/reader/modules/floating-box.js');
const {toClient} = require('./text-paths.cjs');
/* START_MS: how long a line may wait for the comparison before it is left to the game; BACK_MS: a line that left and no other came: the reader's
   letters are not kept away for longer; OLD_MS: a picture from before the first line, taken in case one stood there */
const OLD_MS = 15000, START_MS = 700, BACK_MS = 700, STANDS_MS = 900, REHIDE_MS = 260, TYPES_MS = 1500, ANSWER_MS = 6000, LINES = 6, MORE = 3, LETTERS = 5, ROW = 12;
/* a colour the line's record names and the one on the picture are the same one up to here (rgb, summed): letters are smoothed. A game that
   lays a run of colours or a shade over the named one is farther off, and its lines take what the picture shows */
const SAME = 30, APART = 120;
/* shares of the font size: an outline or a shadow thinner than this is the smoothing of the letters */
const THIN = .012;
const REPORTS = new Set(['hookEngineDraw', 'hookChars', 'hookEngineText', 'hookEngineLine', 'hookPage', 'hookDialog', 'hookPageLine', 'hookGpuBox']);
/* the GPU layer says that it shows the line: that is this look, no news */
const OWN = /^ToMe_CHARS engine=gpu .*?\bhidden=0 /, SHOWN = /^ToMe_DRAWRUN engine=[a-z0-9]+ shown=/;
const rgb = c => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || ''); return m ? m.slice(1).map(v => parseInt(v, 16)) : null; };
const hex = v => v.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const share = n => String(Math.round(Math.max(-1, Math.min(1, n)) * 1000) / 1000);
const keyOf = color => rgb(color) ? hex(rgb(color)) : '-';
/* a look that only names an outline's colour; any other one is the engine's whole word about the line */
const NAMED = /^s:[\d.]+:([0-9a-f]{6})[0-9a-f]{2}$/;
/* beside the looks, by the colour of a line: {dim}, how bright a line already read is, 1 = as it was */
const EARLIER = 'earlier';
const wanted = h => Profiles.get(h.profile, 'draw.lookFromPicture', false) === true;

/* letters that run from one colour to another: Top and Bottom are the mean colours round a fifth and five sixths of the character's height,
   and the same way goes on to its edges */
const RUNS = 60, HIGH = .2, LOW = .83;
function run(top, bottom) {
  if (!Array.isArray(top) || !Array.isArray(bottom) || far(top, bottom) < RUNS) return null;
  const by = top.map((v, i) => (bottom[i] - v) / (LOW - HIGH)); return [hex(top.map((v, i) => v - by[i] * HIGH)), hex(bottom.map((v, i) => v + by[i] * (1 - LOW)))];
}
/* what native/GlyphLook.cs measured -> {fill, edge, line, shadow, stem, run} in shares of the font size, null when it says nothing */
function decide(look, em = look?.em) {
  if (!look || !Array.isArray(look.fill) || !(em > 0)) return null;
  const around = look.edge ? look.around / em : 0, below = look.edge ? look.below / em : 0, line = around >= THIN ? around : 0, over = below - line, shades = run(look.top, look.bottom);
  const edge = look.edge && (line || over >= THIN) ? hex(look.edge) : '';
  return {fill: hex(look.fill), edge, line, shadow: over >= THIN ? over : 0, stem: look.stemX > 0 ? look.stemX / em : 0, ...(look.stemY > 0 ? {level: look.stemY / em} : {}), ...(shades ? {run: shades} : {}), ...(!edge && unseen(look.fill, look.ground) ? {dark: true} : {})};
}
/* light letters on a ground as dark as an outline would be: whether they have one does not show there (2026-12-25, two games that open on black
   and write over the scene later). It is looked at again on a lighter one */
const LIGHT = 380, BLACK = 150;
const total = v => Array.isArray(v) ? v[0] + v[1] + v[2] : NaN;
const unseen = (fill, ground) => total(fill) > LIGHT && total(ground) < BLACK;
/* how high the letters themselves are, as a share of the cells the engine names, with the letters it was measured on: the font size an engine
   names can be another one than its letters have (2026-12-25: letters 22 wide and 30 high, others a tenth smaller than their font). The reader
   sets the same letters of its own font as high; and as wide, because a game can stretch its font (2026-12-25, S42: letters a fifth wider than
   their font has them, ours narrow and thin among them) */
const ODD = .12; /* a word set larger than the rest of its line (2026-12-25, S39: 28 px among 23) says nothing about the others: ours came out a tenth too high */
const SAYS = /[ぁあ-おか-ぢつ-もやゆよ-ろわ-んァア-オカ-ヂツ-モヤユヨ-ロワ-ヴ一-鿿]/, FLAT = /[ぁぃぅぇぉァィゥェォへヘつツニこ一二三]/, HEIGHTS = 4, SAMPLE = 12;
function height(text, inks, cells) {
  const chars = [...String(text)], tall = cells.map(c => c[3]).sort((a, b) => a - b)[cells.length >> 1];
  if (!Array.isArray(inks) || inks.length !== chars.length || cells.length !== chars.length || !(tall > 0)) return null;
  const all = chars.map((ch, i) => ({ch, w: inks[i]?.[0], h: inks[i]?.[1], cell: cells[i][3]})).filter(o => o.h > 0 && Math.abs(o.cell - tall) <= tall * ODD && SAYS.test(o.ch) && !FLAT.test(o.ch));
  const kanji = all.filter(o => /[一-鿿]/.test(o.ch)), use = (kanji.length >= HEIGHTS ? kanji : all).slice(0, SAMPLE);
  const mean = k => use.reduce((n, o) => n + o[k], 0) / use.length / tall;
  return use.length < HEIGHTS ? null : {by: mean('h'), of: use.map(o => o.ch).join(''), ...(mean('w') > 0 ? {wide: mean('w')} : {})};
}
const tallIn = looks => Object.values(looks).find(l => l?.tall)?.tall;
/* the family of the game's letters: level strokes much thinner than the upright ones are a serif face's. '' = not known. A game has one: the line
   that shows it best settles it, so it does not change with the colours of the next lines (2026-12-25, a bold serif face measured .62 to .79 in
   six colours went to a gothic and back; a bold gothic whose first sentence measured .777 was written in a serif face until the font was known) */
/* A bold serif face can come out over that share on its first line (2026-12-25, S60: .732, and the game's line stood in a gothic for the whole
   session). `asked`, the family in the name of the font the game asks for, says which it is as long as the level strokes are thinner than any
   gothic's (.095 and more), so a serif asked for and drawn in the gothic Windows has instead stays a gothic */
const SERIF = .72, NAMED_SERIF = .85, GOTHIC_LEVEL = .09;
function face(h, asked = '') {
  if (!wanted(h)) return ''; const looks = Object.entries(state(h).looks).filter(([k, l]) => k !== EARLIER && !l.few && l.stem > 0 && l.level > 0).map(([, l]) => l), by = l => l.level / l.stem;
  return !looks.length ? '' : looks.some(l => by(l) < SERIF || asked === 'mincho' && by(l) < NAMED_SERIF && l.level < GOTHIC_LEVEL) ? 'mincho' : 'gothic';
}
/* what the two pictures can say wrongly: something else of the scene changed between them, or the letters were still on their way in. Strokes
   no letter has, an outline or a shadow as wide as a stroke, a fill that is nowhere near the colour the engine names, or no outline where
   the game's other colours have one. Such an answer is no look: the line keeps what was known, and a later one is looked at */
const STROKES = [.03, .2], WIDE = .15, NEAR = 200;
function sound(look, color, looks) {
  const told = rgb(color), others = Object.entries(looks || {}).filter(([k]) => k !== EARLIER).map(([, v]) => v);
  if (!(look.stem > STROKES[0] && look.stem <= STROKES[1]) || look.line > WIDE || look.shadow > WIDE) return false;
  return !(told && far(told, rgb(look.fill)) > NEAR) && !(!look.edge && others.some(v => v.edge));
}
/* the look of one record: its own colour, and its own outline colour where the engine names one */
function paint(looks, rec) {
  const keys = Object.keys(looks || {}).filter(k => k !== EARLIER); if (!keys.length) return null;
  const key = keyOf(rec.color), own = looks[key], use = own || looks[keys[0]], told = rgb(rec.color);
  const color = own && (!told || far(told, rgb(own.fill)) > SAME) || !told ? '#' + use.fill : rec.color;
  const named = NAMED.exec(rec.look || ''); if (rec.look && !named) return null;
  const edge = named ? named[1] : use.edge && far(rgb(use.edge), rgb(color)) > APART ? use.edge : '';
  const parts = [];
  if (edge && (use.line || named)) parts.push('o:' + share(use.line || .03) + ':' + edge + 'ff');
  if (edge && use.shadow) parts.push('h:' + share(use.shadow) + ':' + share(use.shadow) + ':0:' + edge + 'ff');
  /* another colour than the one that was looked at, and no outline that shows on it: nothing is known about it */
  if (!parts.length) { if (!own && use.edge) return null; parts.push('none'); }
  if (use.stem) parts.push('w:' + share(use.stem));
  if (own?.run) parts.push('g:' + own.run.join(':'));
  const tall = tallIn(looks); if (tall) parts.push('k:' + share(tall.by) + ':' + tall.of + (tall.wide > 0 ? ':' + share(tall.wide) : ''));
  return {color, look: parts.join(';')};
}
function state(h) {
  if (h.glyphLook && h.glyphLook.run === h.identity) { const s = h.glyphLook; if (!s.stored && h.lookStorage?.run === h.layoutRun?.()) stored(h, s); return s; }
  stop(h); const s = h.glyphLook = {run: h.identity, looks: {}, lines: 0, more: 0, never: false, again: false, stored: false, asked: false, busy: null, queue: [], kept: null, on: '', last: null, timer: null, back: null, shown: null};
  if (h.lookStorage?.run === h.layoutRun?.()) stored(h, s);
  return s;
}
function stored(h, s) { s.stored = true; let kept = null; try { kept = h.lookStorage.load?.(); } catch {} s.looks = {...(kept || {}), ...s.looks}; if (s.asked && !s.busy && !unknown(s)) over(h, s); }
const colours = s => Object.entries(s.looks).filter(([k]) => k !== EARLIER).map(([, l]) => l);
/* nothing is known yet of how this game writes, or only from a line of two or three letters */
const unknown = s => colours(s).every(l => l.few);
/* darker than this nobody could read them: it is the picture behind them that was measured */
const DIMMEST = .3;
/* how bright the lines already read are, as they stand on a page beside the newest one: 0 = not known, or as they were */
function dim(fill, color) {
  const a = rgb(color), sum = v => v[0] + v[1] + v[2]; if (!Array.isArray(fill) || !a || sum(a) < 90) return 0;
  const by = sum(fill) / sum(a); return by > .94 ? 1 : by < DIMMEST ? 0 : Math.round(by * 100) / 100;
}
function earlier(h) { const by = wanted(h) && state(h).looks[EARLIER]?.dim; return by > 0 && by < 1 ? by : 0; }
const readable = (text, letters = LETTERS) => (String(text).match(/[ぁ-ヺ一-鿿]/g) || []).length >= letters;
/* a dialogue record on its way to the reader */
function dress(h, rec) {
  if (!wanted(h) || rec.hidden !== true || !rec.text) return rec;
  const p = paint(state(h).looks, rec); return p ? {...rec, ...p} : rec;
}
const flat = t => String(t || '').replace(/[\s\u3000]+/g, '');
/* a text of the stream and a record of the page are one line: one may be the beginning of the other, or come with the name in front */
const sameLine = (a, b) => { a = flat(a); b = flat(b); return !!a && !!b && (a.includes(b) || b.includes(a)); };
/* the engine's layer gives a line back while it stands (letsThrough in its engine file) */
const lets = (h, s) => !s.never && Profiles.loadEngine(h.profile?.engine)?.letsThrough !== false;
/* the page told once more (the game drew its window anew): lines of it that were there before are no news (2026-12-25, S60) */
const SAID = 8, again = (s, text) => { const b = flat(text); return b.length >= LETTERS && (s.said || []).some(a => a.startsWith(b)); };
/* a line begins, before the reader has any of it. Whose it is, is settled here and stays so until it leaves */
function comes(h, rec) {
  if (!wanted(h) || !h.lookRead) return;
  /* the player went on while the two pictures were compared: the line they were taken for is no longer there to be painted */
  if (!rec.text) { const s = h.glyphLook; if (s?.busy?.phase === 'start' && s.on === rec.engine + '|' + rec.line) s.busy.gone = true; return; }
  if (rec.hidden !== true || !rec.rects?.length || rec.old === true || rec.look && !NAMED.test(rec.look)) return;
  const s = state(h), id = rec.engine + '|' + rec.line;
  /* what the engine said about the line that just left, told again now that the game's text is left out, or taken from the queue: no line begins with
     it (2026-12-25, recordings of S51, S53 and S54: the old line was painted over the one the game had written meanwhile, and stayed there) */
  if (s.left && !s.busy && h.now() - s.left.at < (h.lookBackMs ?? BACK_MS) && (s.left.id === id && sameLine(s.left.text, rec.text) || again(s, rec.text))) return;
  const same = s.on === id || !!s.last && s.on !== '' && (h.lookThrough === true || s.busy?.phase === 'start' ? sameLine(s.last.text, rec.text) : s.ours === true && flat(s.last.text) === flat(rec.text));
  clearTimeout(s.shown);
  if (same) { s.on = id; s.last = rec; if (s.said?.length && flat(rec.text).startsWith(s.said.at(-1))) s.said[s.said.length - 1] = flat(rec.text); if (s.busy?.rec) s.busy.rec = rec; return; }
  /* the game has drawn the next line already: the engine says it once more when it is left out */
  if (h.lookThrough === true && s.busy && s.busy.phase !== 'end') { leave(h, s); return; }
  clearTimeout(s.timer); clearTimeout(s.back); s.on = id; s.last = rec; s.ours = false; s.said = [...(s.said || []), flat(rec.text)].slice(-SAID);
  if (s.busy) { const {phase, kept} = s.busy; drop(h, s); if (phase === 'start' && kept.rec) s.kept = kept; /* skipped: the same picture will do for this one */ }
  if (s.kept && !s.kept.rec && !s.kept.text && h.now() - s.kept.at > OLD_MS) s.kept = null;
  const wants = (s.again || unknown(s) || !!s.kept?.rec) && (s.lines < LINES || !!s.kept) && (!!s.kept || lets(h, s));
  if (!wants) { s.ours = true; aside(h, false); return; }
  if (!h.layoutClient?.() || !free(h)) { waits(h, s, h.layoutClient?.() ? held(h) : 'no window size'); s.ours = true; aside(h, false); return; }
  aside(h, true); if (s.kept) compare(h, s); else open(h, s);
}
/* a line of the game's text stream (HookNative.emitSource), before it is taken for the current one */
function turn(h, text) {
  if (!wanted(h) || !h.lookRead) return; const s = state(h), {busy} = s;
  if (busy) { if (h.lookThrough === true && busy.phase !== 'end' && !sameLine(text, busy.rec.text) && !again(s, text)) leave(h, s); return; }
  /* a line the game draws itself (nothing is hidden yet): its picture is as good as one that was let through */
  clearTimeout(s.shown); if (!unknown(s) || s.last && sameLine(text, s.last.text)) return;
  s.shown = setTimeout(() => { if (h.glyphLook === s && !s.busy && unknown(s) && h.layoutClient?.()) keepLine(h, s, text); }, h.lookStandsMs ?? STANDS_MS); s.shown.unref?.();
}
/* the window is there: what stands on it now may be a line, and the hide is about to take it off */
function ready(h) {
  if (!wanted(h) || !h.lookRead) return; if (h.preferences?.hookHide === false) { forget(h); return; } if (!h.layoutClient?.()) return; const s = state(h);
  if (!s.asked && !s.busy && !s.on && unknown(s)) keepLine(h, s, '');
}
/* the player switched the hiding off: a picture from before, or a question put off to the next line, is not carried over. The page is told again when
   it comes back, and what is told then is the reader's at once (2026-12-25, S60: its first line was given to the game again, and 1.8 s later the
   page still had one row) */
function forget(h) {
  const s = h.glyphLook; if (!s || !(s.busy || s.on || s.again || s.kept?.rec)) return;
  clearTimeout(s.timer); clearTimeout(s.back); drop(h, s); aside(h, false); if (s.again) s.more--;
  Object.assign(s, {kept: null, again: false, on: '', last: null, ours: false, left: null, said: []}); h.lookRead({id: String(s.serial || 0), phase: 'end', cells: '', told: -1});
}
function keepLine(h, s, text) { s.asked = true; s.standing = {id: String(s.serial = (s.serial || 0) + 1), text}; h.lookRead({id: s.standing.id, phase: 'keep', cells: '', told: -1}); }
/* the reader's line stands: does it stand on a lighter ground now than the one nothing could be seen on, and has its page lines that were
   read already? Then one of the next lines is the game's once more, from its beginning */
function seen(h, rec) {
  if (!wanted(h) || !h.lookRead) return;
  const s = state(h); if (s.busy || h.lookIsAside === true || !s.ours) return;
  clearTimeout(s.timer); if (rec.hidden !== true || rec.typing || s.again || s.more >= MORE || !lets(h, s) || unknown(s)) return;
  const dark = s.looks[keyOf(rec.color)]?.dark === true, past = !s.looks[EARLIER] && !!h.earlierRow; if (!dark && !past) return;
  s.timer = setTimeout(() => {
    if (h.glyphLook !== s || s.busy || !s.ours || !h.layoutClient?.() || !free(h)) return;
    if (past && earlierOf(h)) { more(s); return; }
    if (dark) { s.busy = {id: String(s.serial = (s.serial || 0) + 1), rec}; ask(h, s, 'ground', {cells: cellsOf(h, rec).join(';')}); }
  }, h.lookStandsMs ?? STANDS_MS); s.timer.unref?.();
}
function more(s) { s.again = true; s.more++; s.lines = Math.min(s.lines, LINES - 1); }
function earlierOf(h) { const row = h.earlierRow?.(); return row && readable(row.text) && rgb(row.color) ? row : null; }
const free = h => (h.enabled === true || (h.sourceHideSent & 1) === 1) && !h.preflight && !h.calibrating && !h.skipKey && !h.streamProbe && h.preferences?.hookHide !== false && !floatingBox.on(h.preferences) && h.ownTextFn?.() === true;
/* what keeps a line from being looked at, for the log; told once */
const held = h => ['enabled', 'preflight', 'calibrating', 'skipKey', 'streamProbe'].filter(k => (k === 'enabled') !== !!h[k]).join(' ') || 'the player\'s own settings';
function waits(h, s, why) { if (s.why !== why) { s.why = why; h.trace?.('look: waits (' + why + ')'); } }
function ask(h, s, phase, more = {}, ms = ANSWER_MS, late = null) {
  const {busy} = s; clearTimeout(busy.timer); busy.phase = phase; busy.timer = setTimeout(() => { h.trace?.('look: no answer (' + phase + ')'); (late || (() => drop(h, s)))(); }, ms); busy.timer.unref?.();
  h.lookRead({id: busy.id, phase, cells: '', told: -1, ...more});
}
const toldOf = rec => { const c = rgb(rec.color); return c ? parseInt(hex(c), 16) : -1; };
/* the cells of a line on the window. Of one that is still being typed only its first characters are known: the row goes on as it began */
function cellsOf(h, rec) {
  const client = h.layoutClient(), cells = toClient(rec, client[0], client[1]).map(r => r.slice(0, 4)), n = cells.length, [x, y, w, tall] = cells[0];
  const pitch = n > 1 && Math.abs(cells[1][1] - y) < tall / 2 && cells[1][0] > x ? cells[1][0] - x : Math.max(w, tall);
  if (rec.typing) for (let i = n; i < ROW && x + (i + 1) * pitch < client[0]; i++) if (cells.every(c => Math.abs(c[1] - y) < tall / 2)) cells.push([x + i * pitch, y, w, tall]); else break;
  return cells.map(c => c.map(Math.round).join(','));
}
/* the characters those cells hold, '' where it is not known */
function charsOf(rec, text) {
  const own = [...String(rec.text)], line = [...flat(text)]; if (!rec.typing) return own;
  return line.length > own.length && line.join('').startsWith(flat(rec.text)) && line.slice(0, ROW).every(c => /[\u3000-\u30ff\u3400-\u9fff\uff01-\uff60]/.test(c)) ? line : own;
}
/* the picture of the line before beside this one, which nobody has painted yet */
function compare(h, s) {
  const {kept, last} = s, rec = kept.rec || last; s.kept = null; s.busy = {id: String(s.serial = (s.serial || 0) + 1), rec: last, kept};
  const cells = kept.rec ? cellsOf(h, rec) : cellsOf(h, last); s.busy.cells = cells.map(c => c.split(',').map(Number)); s.busy.of = rec;
  ask(h, s, 'start', {cells: cells.join(';'), told: toldOf(rec), ...(kept.past ? {earlier: kept.past.cells} : {})}, h.lookStartMs ?? START_MS, () => settle(h, s));
}
/* the line is the game's: from here until it leaves */
function open(h, s) {
  s.lines++; s.again = false; h.trace?.('look: this line stays the game\'s'); const rec = s.last, busy = s.busy = {id: s.busy?.id && s.busy.phase === 'start' ? s.busy.id : String(s.serial = (s.serial || 0) + 1), rec, timer: s.busy?.timer};
  through(h, s, true); const row = !s.looks[EARLIER] && earlierOf(h); if (row) busy.past = {color: row.color, cells: row.rects.map(r => r.map(Math.round).join(',')).join(';')};
  ask(h, s, 'with', {cells: cellsOf(h, rec).join(';'), told: toldOf(rec)}, ANSWER_MS, () => back(h, s));
}
/* what the comparison left open decides whose this line is */
function settle(h, s) {
  if (s.busy?.gone) { clearTimeout(s.busy.timer); const {kept} = s.busy; s.busy = null; s.on = ''; s.ours = false; aside(h, false); if (!unknown(s)) over(h, s); else if (kept.rec) s.kept = kept; return; }
  /* known already, and only looked at once more: this line was kept waiting for it and is not taken away again; a later one is asked (seen) */
  if (unknown(s) && s.lines < LINES && lets(h, s) && free(h)) { open(h, s); return; }
  clearTimeout(s.busy?.timer); s.busy = null; s.ours = true; if (colours(s).length) h.lookLearned?.(s.last); aside(h, false); over(h, s); seen(h, s.last);
}
/* nothing more is looked at: the bridge lets its pictures go */
function over(h, s) { s.kept = null; h.lookRead?.({id: String(s.serial || 0), phase: 'end', cells: '', told: -1}); }
/* the bridge's answer (gal-native.cjs) */
function answer(h, m) {
  const s = h.glyphLook; if (!s) return;
  if (m.phase === 'keep') { if (m.id !== s.standing?.id) return; if (m.ok && !s.busy && unknown(s) && !s.kept) s.kept = {text: s.standing.text, at: h.now()}; s.standing = null; return; }
  const {busy} = s; if (!busy || m.id !== busy.id) return;
  if (m.phase === 'left') { if (busy.phase === 'with' || busy.phase === 'stands') leave(h, s); return; }
  if (m.phase !== busy.phase) return;
  if (m.phase === 'ground') { if (m.ok && total(m.look?.ground) >= BLACK) more(s); drop(h, s); over(h, s); return; }
  if (m.phase === 'with') {
    if (!m.ok) { h.trace?.('look: nothing (' + (m.reason || 'no picture') + ')'); if (m.reason === 'no text' || m.reason === 'no picture') s.never = true; back(h, s); return; }
    clearTimeout(busy.timer); busy.phase = 'stands'; busy.at = h.now(); return;
  }
  measured(h, s, m); settle(h, s);
}
function measured(h, s, m) {
  const {kept, of, cells} = s.busy, own = !!kept.rec, key = keyOf(of.color);
  if (kept.past && m.earlier) { const by = dim(m.earlier, kept.past.color); h.trace?.('look: the lines already read are ' + (by || '?') + ' as bright'); if (by) keep(h, s, EARLIER, {dim: by}); }
  const scale = cells[0][3] / (of.rects[0][3] || 1), read = m.ok ? decide(m.look, of.em > 0 ? of.em * scale : m.look?.em) : null, look = read && sound(read, of.color, s.looks) ? read : null;
  h.trace?.('look: ' + (read ? (look ? '' : 'not the letters: ') + JSON.stringify(read) + ' for ' + key : 'nothing (' + (m.reason || 'unread') + ')')); if (!look) return;
  /* which letters stand in those cells is known of a line that was let through, and of one that is the reader's now */
  const chars = own || sameLine(kept.text, of.text) ? charsOf(of, kept.text) : [], n = Math.min(chars.length, cells.length), said = chars.slice(0, n).join('');
  /* one height for the whole game, the first one: measured anew with each colour it came out a few per cent apart, and the letters changed size with
     the speaker (2026-12-25, S60: 31 px and 33 px in one scene) */
  /* in a column the letters before and after a letter stand where its height is measured (2026-12-26: 20 px letters came out 25 high) */
  const settled = tallIn(s.looks) || of.vertical !== true && height(said, m.look.inks?.slice(0, n), cells.slice(0, n)); if (settled) look.tall = settled;
  keep(h, s, key, !own || readable(said) ? look : {...look, few: true});
}
function keep(h, s, key, look) { s.looks = {...s.looks, [key]: look}; if (look.few) return; try { h.lookStorage?.save?.(s.looks); } catch {} h.lookKept?.(); }
/* the reader's letters stand aside while the game's own stand there: both at once, one a little bolder than the other or a pixel beside it, is
   a line that swells for a moment (the frames of a cloud run, 2026-12-25). Readings and translation stay */
function aside(h, on) { if ((h.lookIsAside === true) === on) return; h.lookIsAside = on; h.lookAside?.(on); }
/* the game's text is let through, or left out again; the reader's own state does not change */
function through(h, s, on) {
  if ((h.lookThrough === true) === on) return;
  h.lookThrough = on; h.send?.({type: 'lineStays', on}); /* what the engine reads meanwhile is not written back blank */ h.syncSourceHide(); h.syncEngineHide(); h.engineDraw?.hurry?.(); /* the GPU layer goes on following the line and only leaves it in the picture */if (s.busy?.rec?.engine === 'gpu') h.send?.({type: 'gpuRead', on}); try { h.textPath?.hide?.(!on && h.enabled === true)?.catch?.(() => {}); } catch {}
}
/* the game does not draw its line again: it is the reader's after all */
function back(h, s) {
  const {busy} = s; if (!busy || busy.phase === 'end') return;
  clearTimeout(busy.timer); busy.phase = 'end'; s.ours = true; h.lookRead?.({id: busy.id, phase: 'end', cells: '', told: -1});
  through(h, s, false); aside(h, false); busy.timer = setTimeout(() => { if (s.busy === busy) release(h, s); }, h.lookRehideMs ?? REHIDE_MS); busy.timer.unref?.();
}
/* the line the game had leaves the screen: the next one is hidden from its beginning, and nobody has painted it yet */
function leave(h, s) {
  const {busy} = s; clearTimeout(busy.timer); h.trace?.('look: the game\'s line left' + (busy.phase === 'stands' ? '' : ' too soon')); if (busy.phase === 'stands') s.kept = {rec: s.last, text: h.lastSource, past: busy.past}; h.lookRead?.({id: busy.id, phase: 'hold', cells: '', told: -1});
  if (s.on && s.last) s.left = {id: s.on, text: s.last.text, at: h.now()};
  s.on = ''; through(h, s, false); release(h, s);
  clearTimeout(s.back); s.back = setTimeout(() => { if (h.glyphLook === s && !s.busy && !s.on) aside(h, false); }, h.lookBackMs ?? BACK_MS); s.back.unref?.();
}
/* the player's click or key: the line that stands there is over in a moment, and by the time its picture says so the game has typed half of the next one
   (2026-12-25, S24 and S34). While it is still being typed the press only finishes it */
function pressed(h) { const s = h.glyphLook, {busy} = s || {}; if (busy?.phase === 'stands' && !(s.last?.typing && h.now() - busy.at < (h.lookTypesMs ?? TYPES_MS))) leave(h, s); }
/* a question nobody waits for any more */
function drop(h, s) { const {busy} = s; if (!busy) return; clearTimeout(busy.timer); if (h.lookThrough === true) { through(h, s, false); release(h, s); } else if (busy.phase === 'end') release(h, s); else s.busy = null; }
/* what the engine said meanwhile, in its order */
function release(h, s) { clearTimeout(s.busy?.timer); s.busy = null; const queue = s.queue; s.queue = []; for (const message of queue) try { h.replay?.(message); } catch {} }
/* a report of the engine while its text is let through: kept (true). The places of the line that stands there are the reader's as they come: it
   lays its readings on them and takes the clicks, whoever painted the letters */
function hold(h, m) {
  const s = h.glyphLook; if (!s?.busy || h.lookThrough !== true && s.busy.phase !== 'end' || !REPORTS.has(m?.type)) return false;
  if (h.lookThrough === true && SHOWN.test(m.line || '')) { m.line = m.line.replace(' shown=', ' body='); return false; }
  if (!(m.type === 'hookChars' && OWN.test(m.line || ''))) s.queue.push(m); return true;
}
/* the game went, or another one came: nothing is let through any more */
function stop(h) {
  const s = h.glyphLook; if (!s) return; for (const t of [s.timer, s.back, s.shown]) clearTimeout(t);
  aside(h, false); if (s.busy || s.asked || s.kept) h.lookRead?.({id: s.busy?.id || '0', phase: 'end', cells: '', told: -1}); s.kept = null; if (s.busy) { through(h, s, false); release(h, s); }
}
module.exports = {face, height, decide, sound, paint, dim, earlier, dress, comes, turn, ready, seen, pressed, answer, hold, stop, wanted};

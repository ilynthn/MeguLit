// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.lookFromPicture (games nobody calibrated): how the game paints its letters. The engines' own observers say where a hidden character
   stands and at most what colour it has. The outline round it, the shadow under it and how thick its strokes are were on nobody's record,
   so the reader drew a bold white line with a black outline as a thin grey one (2026-12-25, a cloud run: ten games of eight engines).
   They are on the picture whenever the game's own text is, so one line is looked at, once for every colour a line comes in:
     - a line that stands, placed by its engine and left out of the game's picture: one picture of the window is kept (without),
     - the game's text is let through for a moment, and the reader's letters step aside for it (aside); a second picture (with); it is left out again,
     - what differs between the two inside the line's own cells is the game's text (native/GlyphLook.cs). Its numbers become the look the
       records carry for the reader (core/text-paths.cjs LOOK), kept for this exe on this PC.
   Every sentence keeps the colour its own record names, and the outline colour its engine names for it: only what the engine does not
   say comes from the picture. A game that does not draw its text again when it is let through answers nothing, and TRIES such answers
   end it for the run. A page of several sentences can show the ones already read in a darker colour (NeXAS: half as bright): that is looked at
   on an earlier line of the page, once a game (page.lineColors), and goes to the reader as one share for all of them. What the engine reports while the text is let through waits and is taken in order afterwards. */
const Profiles = require('./profiles/index.cjs');
const {toClient} = require('./text-paths.cjs');
/* The first sentence of a game nobody has looked at is looked at as soon as it stands, before the reader's letters are up: they come in the
   right font and as thick as the game's, not thin and then thicker (2026-12-25, S51 and S60). It can still have been fading in, so the usual
   look follows, and the first one is kept for this start alone. A same answer changes nothing */
const FIRST_MS = 200, ALIKE = .012;
const STANDS_MS = 900, REHIDE_MS = 260, OVER_MS = 60, ANSWER_MS = 3000, TRIES = 3, MOST = 6, LETTERS = 5, FEW = 2;
/* a colour the line's record names and the one on the picture are the same one up to here (rgb, summed): letters are smoothed. A game that
   lays a run of colours or a shade over the named one is farther off, and its lines take what the picture shows */
const SAME = 30, APART = 120;
/* shares of the font size: an outline or a shadow thinner than this is the smoothing of the letters */
const THIN = .012;
const REPORTS = new Set(['hookEngineDraw', 'hookChars', 'hookEngineText', 'hookEngineLine', 'hookPage', 'hookDialog', 'hookPageLine', 'hookGpuBox']);
/* the GPU layer says that it shows the line: that is this look, no news */
const OWN = /^ToMe_CHARS engine=gpu .*?\bhidden=0 /;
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
  stop(h); const s = h.glyphLook = {run: h.identity, looks: {}, tries: 0, stored: false, busy: null, queue: [], timer: null, last: null};
  if (h.lookStorage?.run === h.layoutRun?.()) stored(h, s);
  return s;
}
function stored(h, s) { s.stored = true; let kept = null; try { kept = h.lookStorage.load?.(); } catch {} s.looks = {...(kept || {}), ...s.looks}; }
/* darker than this nobody could read them: it is the picture behind them that was measured */
const DIMMEST = .3;
/* how bright the lines already read are, as they stand on a page beside the newest one: 0 = not known, or as they were */
function dim(fill, color) {
  const a = rgb(color), sum = v => v[0] + v[1] + v[2]; if (!Array.isArray(fill) || !a || sum(a) < 90) return 0;
  const by = sum(fill) / sum(a); return by > .94 ? 1 : by < DIMMEST ? 0 : Math.round(by * 100) / 100;
}
function earlier(h) { const by = wanted(h) && state(h).looks[EARLIER]?.dim; return by > 0 && by < 1 ? by : 0; }
const readable = (text, letters = LETTERS) => (String(text).match(/[ぁ-ヺ一-鿿]/g) || []).length >= letters;
/* A game whose engine names no colour can open on lines of a few letters (「ゥ‥‥ア‥‥‥」, 2026-12-25: its first four stood white on a light box
   where the game writes nearly black). Until a longer line is measured such a one will do; it is not kept for the next start */
const rough = (s, rec) => !rgb(rec.color) && !s.looks[keyOf(rec.color)] && readable(rec.text, FEW);
/* a dialogue record on its way to the reader */
function dress(h, rec) {
  if (!wanted(h) || rec.hidden !== true || !rec.text) return rec;
  const p = paint(state(h).looks, rec); return p ? {...rec, ...p} : rec;
}
/* the line on the page was reported (again): it is looked at once it stands */
function seen(h, rec) {
  if (!wanted(h) || !h.lookRead) return;
  const s = state(h); if (s.busy) return;
  clearTimeout(s.timer); s.last = rec.hidden === true && !rec.typing && (!rec.look || NAMED.test(rec.look)) ? rec : null;
  if (!s.last || s.tries >= TRIES) return;
  const look = s.looks[keyOf(rec.color)], known = look && !look.few && !look.dark && !look.early || Object.keys(s.looks).length >= MOST;
  if (known ? s.looks[EARLIER] || !h.earlierRow : !readable(rec.text) && !rough(s, rec)) return;
  const first = !known && !s.early && h.lookFirstMs !== 0 && readable(rec.text) && !Object.keys(s.looks).some(k => k !== EARLIER);
  s.timer = setTimeout(() => { begin(h, s, rec, !!known, first); if (first && !s.busy && s.last === rec) { s.early = true; seen(h, rec); } }, first ? h.lookFirstMs ?? FIRST_MS : h.lookStandsMs ?? STANDS_MS); s.timer.unref?.();
}
const free = h => h.enabled === true && !h.preflight && !h.calibrating && !h.skipKey && !h.streamProbe && h.preferences?.hookHide !== false && h.preferences?.coverFrame !== true && h.ownTextFn?.() === true;
/* what keeps a line from being looked at, for the log; told once */
const held = h => ['enabled', 'preflight', 'calibrating', 'skipKey', 'streamProbe'].filter(k => (k === 'enabled') !== !!h[k]).join(' ') || 'the player\'s own settings';
function waits(h, s, why) { if (s.why !== why) { s.why = why; h.trace?.('look: waits (' + why + ')'); } }
function ask(h, s, phase) {
  const {busy} = s; clearTimeout(busy.timer); busy.phase = phase; busy.timer = setTimeout(() => { h.trace?.('look: no answer (' + phase + ')'); finish(h, s); }, ANSWER_MS); busy.timer.unref?.();
  h.lookRead({id: busy.id, phase, cells: busy.cells, told: busy.told});
}
function begin(h, s, rec, past = false, first = false) {
  const client = h.layoutClient?.(); if (h.glyphLook !== s || s.last !== rec || s.busy) return;
  if (!client || !free(h)) { waits(h, s, client ? held(h) : 'no window size'); return; }
  if (past) {
    const row = h.earlierRow(); if (!row || !readable(row.text) || !rgb(row.color)) return;
    s.busy = {id: String(s.serial = (s.serial || 0) + 1), rec, past: row.color, cells: row.rects.map(r => r.map(Math.round).join(',')).join(';'), told: -1, scale: 1};
    ask(h, s, 'without'); return;
  }
  if (first) s.early = true;
  const cells = toClient(rec, client[0], client[1]).map(r => r.map(Math.round)), told = rgb(rec.color);
  s.busy = {id: String(s.serial = (s.serial || 0) + 1), rec, first, cells: cells.map(r => r.join(',')).join(';'), told: told ? parseInt(hex(told), 16) : -1, scale: cells[0][3] / (rec.rects[0][3] || 1)};
  ask(h, s, 'without');
}
/* the bridge's answer (gal-native.cjs) */
function answer(h, m) {
  const s = h.glyphLook, busy = s?.busy; if (!busy || m.id !== busy.id) return;
  if (m.phase === 'shown') { if (busy.phase === 'with') aside(h, true); return; }
  if (m.phase !== busy.phase) return;
  /* no picture of the window: the game was not asked for anything, so that is not one of its TRIES (2026-12-25, S51: three such ones and a whole
     session was never looked at) */
  if (m.phase === 'without') { if (!m.ok || !free(h)) { h.trace?.('look: not begun (' + (m.ok ? held(h) : m.reason || 'no picture') + ')'); finish(h, s, false, true); return; }
    /* still as dark as where nothing could be seen: the game's text is not let through for that */
    const before = s.looks[keyOf(busy.rec.color)]; /* the first sentence's one is still to be looked at once more, or it is never kept: a game that opens on black was measured again at every start (2026-12-26) */
    if (!busy.past && before?.dark && !before.early && !(total(m.look?.ground) >= BLACK)) { finish(h, s, false, true); return; }
    through(h, s, true); ask(h, s, 'with'); return; }
  if (busy.past) {
    const by = m.ok ? dim(m.look?.fill, busy.past) : 0; h.trace?.('look: the lines already read are ' + (by || '?') + ' as bright');
    if (by) keep(h, s, EARLIER, {dim: by});
    finish(h, s, !!by); return;
  }
  const read = m.ok ? decide(m.look, busy.rec.em > 0 ? busy.rec.em * busy.scale : m.look?.em) : null, look = read && sound(read, busy.rec.color, s.looks) ? read : null;
  h.trace?.('look: ' + (read ? (look ? '' : 'not the letters: ') + JSON.stringify(read) + ' for ' + keyOf(busy.rec.color) : 'nothing (' + (m.reason || 'unread') + ')'));
  /* a letter is measured past the top and bottom of its cell; in a column its neighbours stand there (2026-12-26: 20 px letters came out 25 high, and
     ours stood a fifth too large) */
  const tall = look && busy.rec.vertical !== true && height(busy.rec.text, m.look.inks, busy.cells.split(';').map(c => c.split(',').map(Number)));
  /* one height for the whole game, the first one: measured anew with each colour it came out a few per cent apart, and the letters changed size with
     the speaker (2026-12-25, S60: 31 px and 33 px in one scene) */
  const settled = tallIn(s.looks) || tall; if (look && settled) look.tall = settled;
  const before = s.looks[keyOf(busy.rec.color)];
  if (look) keep(h, s, keyOf(busy.rec.color), before?.early && alike(before, look) ? {...before, early: undefined} : busy.first ? {...look, early: true} : readable(busy.rec.text) ? look : {...look, few: true});
  finish(h, s, !!look);
}
const alike = (a, b) => far(rgb(a.fill), rgb(b.fill)) <= SAME && !a.edge === !b.edge && Math.abs(a.stem - b.stem) < ALIKE && Math.abs(a.line - b.line) < ALIKE && !a.run === !b.run;
function keep(h, s, key, look) { if (look.early === undefined) delete look.early; s.looks = {...s.looks, [key]: look}; if (look.few) return; if (!look.early) try { h.lookStorage?.save?.(s.looks); } catch {} h.lookKept?.(); }
/* the reader's letters stand aside while the game's own stand there: both at once, one a little bolder than the other or a pixel beside it, is
   a line that swells for a moment (the frames of a cloud run, 2026-12-25). Readings and translation stay */
function aside(h, on) { if ((h.lookIsAside === true) === on) return; h.lookIsAside = on; h.lookAside?.(on); }
/* the game's text is let through, or left out again; the reader's own state does not change */
function through(h, s, on) {
  if ((h.lookThrough === true) === on) return;
  h.lookThrough = on; h.syncSourceHide(); h.syncEngineHide(); /* the GPU layer goes on following the line and only leaves it in the picture */if (s.busy?.rec?.engine === 'gpu') h.send?.({type: 'gpuRead', on}); try { h.textPath?.hide?.(!on && h.enabled === true)?.catch?.(() => {}); } catch {}
}
function finish(h, s, found = false, quiet = false) {
  const {busy} = s; if (!busy || busy.phase === 'end') return;
  clearTimeout(busy.timer); if (!found && !quiet && !busy.first) s.tries++;
  busy.phase = 'end'; h.lookRead?.({id: busy.id, phase: 'end', cells: '', told: -1});
  /* the reader's letters become the game's while they are still aside; then they come back as the game's go: the player sees one change, and
     the two do not stand on each other meanwhile */
  const was = h.lookThrough === true, over = found && was && s.last === busy.rec; if (over) h.lookLearned?.(busy.rec); else aside(h, false);
  const done = () => { if (s.busy === busy) release(h, s, found && !over ? busy.rec : null); };
  const hide = () => { if (s.busy !== busy) return; through(h, s, false); aside(h, false); busy.timer = setTimeout(done, h.lookRehideMs ?? REHIDE_MS); busy.timer.unref?.(); };
  if (!was) { done(); return; } if (!over) { hide(); return; }
  busy.timer = setTimeout(hide, h.lookOverMs ?? OVER_MS); busy.timer.unref?.();
}
/* what the engine said meanwhile, in its order */
function release(h, s, rec) {
  const first = s.busy?.first && s.busy.rec; clearTimeout(s.busy?.timer); s.busy = null; const queue = s.queue; s.queue = [];
  for (const message of queue) try { h.replay?.(message); } catch {}
  if (rec && s.last === rec) h.lookLearned?.(rec);
  if (first && s.last === first && !s.busy) seen(h, first);
}
/* a report of the engine while its text is let through: kept (true) */
function hold(h, m) {
  const s = h.glyphLook; if (!s?.busy || h.lookThrough !== true && s.busy.phase !== 'end' || !REPORTS.has(m?.type)) return false;
  if (!(m.type === 'hookChars' && OWN.test(m.line || ''))) s.queue.push(m); return true;
}
/* the next line came, or the game went: nothing is let through any more */
function stop(h) {
  const s = h.glyphLook; if (!s) return; clearTimeout(s.timer); if (!s.busy) return;
  if (s.busy.phase !== 'end') h.lookRead?.({id: s.busy.id, phase: 'end', cells: '', told: -1});
  aside(h, false); through(h, s, false); release(h, s, null);
}
module.exports = {face, height, decide, sound, paint, dim, earlier, dress, seen, answer, hold, stop, wanted};

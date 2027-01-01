// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Calibrate, then hide (placement.calibrateThenHide): the state of one running game. The fitting is core/layout-calibrate.cjs;
   this decides when the game keeps its own text, when it is hidden, and where a hidden line is drawn. Pure: the host
   (core/hook-native.cjs) gives it the lines and the bridge's readings and does what `waits` and the answers say.

     learning     The game draws its text; the hide gives way. Every line is read off the settled picture (read(text) asks the
                  window bridge). A line that fits teaches the layout; a line that does not fit is no evidence and teaches
                  nothing. Ready once NEED fitted lines agree on where the text starts and either a line was seen to wrap or
                  ROWS_ENOUGH lines were seen: before that a long line's row breaks are not known. GIVE_UP readings in a row
                  that do not fit end it for this run (`off`): the game stays as it is.
     ready        The hide is on. A line is laid out from the layout (cells) and drawn there. A line whose row breaks are not
                  certain is not laid out (the reader shows it as it shows a line without a place). One line is let through,
                  read and compared only for a reason: the window's size changed, the game draws with a font this layout was
                  not read in, UNPLACED lines in a row could not be laid out (twice as many before each further check of this
                  kind), or the player asked for 重新校准. A line that disagrees drops the layout and the learning starts
                  again. There is no check on a timer: the game's own text coming up every now and then looks like a fault.
                  A hide that is on may still not reach the game's text (an engine that draws from a sheet of its own, or shows
                  glyphs it kept). So the first PROOF lines after the hide came on are held: the picture is read, and only when
                  no text of the game is in the line's cells the line is drawn. Text there: the hide gives way again, nothing is
                  drawn over it, and after HIDE_FAILS such lines the game keeps its text for this run (`off`).
     Both answers are kept with the layout (2026-12-25: proved, looked): the next start of the game draws its first line at once, and the picture is
     read all the same; text of the game there drops the answer, the reader steps aside, and lines are held again.
     The glyph layer (native/fontprobe) hides by handing the engine blank glyphs. An engine that keeps the bitmaps it rasterised
     would show those blanks in every later line, also in one the game is to draw itself again, and nothing here can make it
     rasterise them anew: the line would have holes until the game is restarted. So blanking is not tried and taken back: while
     the game draws its lines the layer only counts what is rasterised for them (glyphs()), and it blanks only for an engine
     seen to rasterise a character again every time (glyphUse). For any other engine the other layers have to do it.
     What a hide does with the line on screen when it goes off is seen once a run, on the first line it hid: the hide goes off for a
     moment (giving) and the picture is read. The line is there: that is kept with the layout (returns), and the reader steps aside at
     once whenever the hide goes off. It is not: a line written back blank is in the game's hands as blanks, and the game draws again
     with its next line. That says nothing against the hide: until 2026-12-25 it ended it, and was stored (サクラノ詩, BGI: every line of the
     game was lost to the hide for one line that could not come back). The reader keeps that one line, the hide stays in use, and
     nothing is stored; a `returns: false` stored before that day is dropped.
     A game that has its line back at once draws it again every frame, so the line on the screen can also be taken from it (take, 2026-12-31):
     after the look above, once the hide comes on over a line the game drew (the first line of the next start, a line read after the window
     changed size). The picture decides: the game's text is gone and the reader draws the line, or it is still there and stays the game's.
     Until then the reader drew over a line that was back: two copies of it.
     One line is enough where the game's draw calls say how it lays the line out (2026-12-31, placement.placeFromOneLine; core/one-line-place.cjs): the
     first line's picture then tells where the surface it draws into stands (layout.place), kept with the layout. A later line is put
     where its own draw calls put it (pens()), so its row breaks are the game's and not guessed; until they come it is not drawn. A line whose
     draw calls do not come: the place is dropped, and the layout is learned from more lines as before.
     A game that was given up on, with a layout known (`off`): over() says where its own line stands, for lookups on it.
   Nothing here changes the reading mode or the display mode; those are the player's. */
const L = require('./layout-calibrate.cjs'), OneLine = require('./one-line-place.cjs');
const NEED = 2, ROWS_ENOUGH = 6, GIVE_UP = 12, UNPLACED = 3, FONTS = 8, PROOF = 2, HIDE_FAILS = 2, HOLD_READS = 2, FAILED_READS = 4, REPEATS = 10;
const flat = s => String(s || '').replace(/\s+/g, '');
/* the bridge got no picture of the window, or could not read the one it got */
const unseen = m => !Array.isArray(m.rows) && (m.reason === 'no picture' || m.reason === 'read failed');
/* the line as the game lays it out: no carriage returns; a newline is a row the script starts (forced) */
function shape(text) {
  const chars = [], forced = [];
  for (const ch of String(text || '').replace(/\r/g, '')) { if (ch === '\n' || ch === '\u001f') { if (chars.length) forced.push(chars.length); continue; } chars.push(ch); }
  return {text: chars.join(''), forced: forced.filter((v, i, a) => v < chars.length && a.indexOf(v) === i)};
}
/* the script starts each row well before the text box ends: a list (choices in one string), not a sentence broken where its row was full */
const listed = (s, cells, l) => !l.vertical && s.forced.length > 0 && !!cells && s.forced.every(i => cells[i - 1].x + cells[i - 1].w + l.em * 3 <= l.origin[0] + (Number(l.width?.[0]) || 0));
const learned = l => !!l && l.em > 0 && Array.isArray(l.origin) && l.seen >= NEED && (l.wrapped > 0 || l.seen >= ROWS_ENOUGH);
const usable = l => learned(l) || !!l && l.em > 0 && Array.isArray(l.origin) && !!l.place;

class LayoutLearn {
  /* stored: the layout kept for this exe (null when none); save(layout|null); read(text) asks the bridge to read this line;
     trace(text); hint(code) shows the player one notice */
  constructor({stored = null, counts = null, save = () => {}, read = () => {}, trace = () => {}, hint = () => {}, glyphs = true} = {}) {
    this.ownGlyphs = glyphs !== false; this.read = read; this.trace = trace; this.hint = hint;
    this.layout = stored && stored.em > 0 ? stored : null; this.fresh = !this.layout;
    /* a layout from a build before the checks below (core/auto-profile.cjs layoutLoad trusted): the game was hidden from its first line
       with it, and is now: no line held for a proof, no give-back, the glyph layer blanks as it did. Kept with the layout until it is
       dropped and learned again. */
    this.trusted = this.layout?.trusted === true; this.save = l => save(l && this.trusted ? {...l, trusted: true} : l);
    /* one look at one line that said the game's text does not come back (builds before this one) is no answer: it is looked at again */
    if (this.layout?.returns === false) this.layout.returns = null;
    this.state = usable(this.layout) ? 'ready' : 'learning';
    /* a stored layout is used from the first line: it is this exe's (an updated game is another key), and the font it was read in
       is stored with it, so a font changed in the game's settings is noticed */
    this.held = null; this.giving = null; this.asked = false; this.resume = false; this.proof = this.trusted ? PROOF : 0; this.hideFails = 0;
    /* an earlier start of this exe saw that the hide reaches its text; and what the hide does when it goes off was looked at */
    this.sure = this.layout?.proved === true; this.asked = this.layout?.looked === true;
    this.counts = counts || {repeat: 0, kept: 0}; this.blank = this.layout?.redraws === true || this.trusted && this.layout.redraws !== false;
    this.through = false; this.pending = null; this.misses = 0; this.blind = 0; this.told = false; this.streak = 0; this.unread = 0; this.doubt = false; this.unplaced = 0; this.patience = UNPLACED;
    this.fonts = Array.isArray(this.layout?.fonts) ? this.layout.fonts.slice(-FONTS) : []; this.font = '';
    if (this.layout) this.trace('layout: stored for this game, ' + this.describe());
  }
  describe() { const l = this.layout; return l ? 'origin ' + l.origin.map(v => Math.round(v)).join(',') + (l.indent ? ' indent ' + Math.round(l.indent) : '') + ' em ' + l.em + ' spacing ' + (+l.spacing).toFixed(1) + ' pitch ' + (l.linePitch == null ? '-' : Math.round(l.linePitch)) + ' width ' + Math.round(l.width[0]) + '..' + (l.width[1] == null ? '?' : Math.round(l.width[1])) + ' client ' + l.client.join('x') + ' seen ' + l.seen : 'none'; }
  /* true: the game draws the coming line itself (every layer that hides its text gives way) */
  /* the half of the picture the game writes in: where its lines were found to start; before one was, where the last reading had its first row
     ('' without one). Once known, a reading that is no line of the game's (a staff credit over the scene) says nothing about it */
  get half() { const l = this.layout; return l && l.vertical !== true && l.client?.[1] > 0 ? l.origin[1] < l.client[1] / 2 ? 'top' : 'bottom' : this.wrote || ''; }
  wroteIn(m) { const b = Array.isArray(m?.rows) && m.vertical !== true && m.ch > 0 && m.rows[0]?.box; if (b) this.wrote = b[1] + b[3] / 2 < m.ch / 2 ? 'top' : 'bottom'; }
  get waits() { return this.state !== 'ready' || this.through || !!this.giving; }
  /* what the glyph layer does: 'watch' counts, 'blank' blanks, 'keep' leaves the glyphs alone. The check after a change of window size or font is
     watched too where the line's draw calls are known to say where it stands */
  get glyphUse() { return this.state === 'learning' || this.state === 'ready' && this.doubt && this.through && !this.giving && !!this.layout?.place ? 'watch' : this.state === 'ready' && this.blank ? 'blank' : 'keep'; }
  /* a line the game drew: {repeat: its characters earlier lines had, kept: those the engine did not rasterise again} */
  glyphs(m) { if (Number.isInteger(m?.repeat) && Number.isInteger(m?.kept)) { this.counts.repeat += m.repeat; this.counts.kept += m.kept; } }
  /* the engine rasterises a character again every time; null: not seen often enough to tell */
  get redraws() { const c = this.counts; return !this.ownGlyphs ? false : c.kept * 10 > Math.max(c.repeat, REPEATS) ? false : c.repeat < REPEATS ? null : c.kept * 10 <= c.repeat; }
  /* No line was seen without the game's text yet, and either every character that came again was one the engine did not rasterise again (doubtful:
     the glyph layer hides nothing here), or the last picture of this game showed its text with the hide on (unreached; reaches is kept with the
     layout): the line held for the picture is the game's, still on the screen. It says how long to wait for the picture, nothing else. */
  get doubtful() { const c = this.counts; return this.state === 'ready' && this.proof === 0 && c.kept > 0 && c.kept === c.repeat; }
  get unreached() { return this.state === 'ready' && this.proof === 0 && this.layout?.reaches === false; }
  reach(yes) { const l = this.layout; if (!l || (l.reaches === false) === !yes) return; if (yes) delete l.reaches; else l.reaches = false; this.save(l); }
  /* the hide came on (again): whether it reaches the game's text is seen on the next lines */
  hideOn() { if (this.resume) this.resume = false; else if (!this.trusted) this.proof = 0; }
  /* the picture is still needed: the next hidden line is checked */
  get proving() { return this.state === 'ready' && this.proof < PROOF; }
  /* A line arrives. context: {client:[w,h], hidden: the hide was on when the game got this line}.
     Returns {cells:[{x,y,w,h}], text, approx?} for a line to draw in place, {hold: true} for one not to be drawn before rows() says so, else null. */
  line(raw, context = {}) {
    if (this.state === 'off') return null;
    const s = shape(raw), client = context.client; this.held = this.giving = this.await = null;
    if (!s.text.trim()) return null;
    if (!context.hidden) {
      /* the game drew it: read it */
      this.pending = {key: flat(s.text), text: s.text, forced: s.forced, client, bare: context.bare === true}; this.shown = [...(this.shown || []).filter(p => p.key !== this.pending.key), this.pending].slice(-3); this.read(s.text);
      return null;
    }
    this.pending = null;
    if (this.state !== 'ready') return null;
    const layout = L.scaled(this.layout, client);
    if (layout !== this.layout && !this.resizeNoted) { this.resizeNoted = true; this.through = this.doubt = true; this.trace('layout: the window is ' + client.join('x') + ', calibrated at ' + this.layout.client.join('x') + '; scaled, and the next line is checked'); }
    const placed = L.place(layout, s.text, L.estimateAdvances(s.text, layout.em, layout.blank), s.forced);
    /* where the line stands is known from its own draw calls: they are waited for, unless the lines seen say it as surely */
    if (layout.place && !(placed.cells && learned(layout))) {
      const rough = placed.cells || L.place(layout, s.text, L.estimateAdvances(s.text, layout.em, layout.blank), s.forced, true).cells;
      this.await = {key: flat(s.text), text: s.text, layout, rough};
      return this.hold(s, null, layout, rough) || {await: true};
    }
    if (!placed.cells) {
      const check = ++this.unplaced >= this.patience;
      if (check) { this.through = true; this.unplaced = 0; this.patience *= 2; }
      this.trace('layout: line not laid out (' + placed.reason + ') chars=' + s.text.length + (check ? '; the next line is left to the game and read' : ''));
      /* where its rows break is a guess, where it starts is not: it is drawn from there (approx), or a hidden line would be on nobody's screen */
      const rough = L.place(layout, s.text, L.estimateAdvances(s.text, layout.em, layout.blank), s.forced, true).cells;
      return this.hold(s, null, layout, rough) || (rough ? {cells: rough, text: s.text, em: layout.em, approx: true} : null);
    }
    this.unplaced = 0;
    return this.hold(s, placed.cells, layout) || {cells: placed.cells, text: s.text, em: layout.em, ...(listed(s, placed.cells, layout) && {listed: true})};
  }
  /* the line of a game that keeps its text, on its own characters; null when its rows are not certain. through: also one line let through for a
     check while the layout is in use (placement.learnAside) */
  over(raw, client, through = false) {
    if (this.state !== 'off' && !(through && this.state === 'ready' && !this.doubt) || !usable(this.layout)) return null;
    const s = shape(raw), layout = L.scaled(this.layout, client); if (!layout || !s.text.trim()) return null;
    const cells = L.place(layout, s.text, L.estimateAdvances(s.text, layout.em, layout.blank), s.forced).cells;
    return cells ? {cells, text: s.text, em: layout.em} : null;
  }
  /* the draw calls of the hidden line ({text, dots}: what the glyph layer left out, and where). Returns the line to draw, null when there is
     nothing to draw by them (now): it is held for its picture, stands there already, or they do not belong to this layout */
  pens(line, client) {
    if (this.state !== 'ready' || !line || !this.layout?.place) return null;
    const layout = L.scaled(this.layout, client), wait = this.await?.key === flat(line.text) ? this.await : null, held = this.held?.key === flat(line.text) ? this.held : null;
    const text = wait?.text || held?.text; if (!text) return null;
    const cells = OneLine.cellsOf(text, OneLine.pensOf(line.text, line.dots), layout.place);
    if (!cells || !OneLine.inside(cells, client) || !this.starts(layout, cells)) return null;
    this.await = null; if (held) { const was = held.cells; held.cells = cells; if (!this.sure || this.doubt || was || held.again) return null; }
    return {cells, text, em: layout.em};
  }
  /* a line starts where the lines seen start, up to a paragraph's indent: the same kind of surface shown somewhere else (a name, a menu, a second
     box) has a place of its own */
  starts(layout, cells) { const c = cells[0]; return Math.abs(c.x - layout.origin[0]) <= layout.em * 2.5 && Math.abs(c.y + c.h / 2 - layout.origin[1]) <= layout.em * .5; }
  /* the game types the line out: its first characters are there, the rest will be. Until then it stands where it most likely breaks */
  typing(line) { const w = this.await; if (!w?.rough || w.said || !line?.dots?.length || flat(line.text) !== w.key) return null; w.said = true; return {place: {cells: w.rough, text: w.text, em: w.layout.em, approx: true}}; }
  /* they did not come: whatever hides this line, its draw calls are not seen. Learned from more lines, as without them */
  penless() {
    const w = this.await; if (!w) return null; this.await = null;
    this.trace('layout: a hidden line came without its draw calls; the layout is learned from more lines'); delete this.layout.place; this.noPlace = true;
    if (!learned(this.layout)) { this.state = 'learning'; this.held = this.giving = null; }
    this.save(usable(this.layout) ? this.layout : null);
    return {place: w.rough ? {cells: w.rough, text: w.text, em: w.layout.em, approx: true} : null};
  }
  hold({text, forced}, cells, layout, rough = null) {
    if (this.proof >= PROOF) return null;
    this.held = {key: flat(text), text, forced, cells, rough, layout, listed: listed({forced}, cells, layout), reads: 0, failed: 0}; this.read(text);
    return this.sure && !this.doubt ? null : {hold: true};
  }
  /* the reading of a held line: {place} draws it there, {place: null} draws it as a line without a place, {kept: true} is the game's */
  checked(m) {
    const h = this.held, none = !Array.isArray(m.rows);
    /* nothing found yet may be a line the game has not begun to draw; a reading that failed says nothing: read once more */
    if (none && (unseen(m) ? ++h.failed < FAILED_READS : m.reason !== 'moving' && ++h.reads < HOLD_READS)) { this.read(h.text); return null; }
    this.held = null;
    if (none ? m.reason === 'no text' : !L.stillShown(h.layout, h.text, h.cells, m.rows, m.vertical === true)) {
      if (++this.proof === PROOF && this.layout && !this.layout.proved && !this.trusted) { this.layout.proved = true; this.save(this.layout); }
      if (this.proof === PROOF) this.trace('layout: the hide reaches the game\'s text (' + PROOF + ' lines seen without it)');
      this.hideFails = 0; this.reach(true);
      if (typeof this.layout?.returns !== 'boolean' && !this.trusted && !this.asked && !this.doubt) { this.asked = true; this.giving = {...h, reads: 0, failed: 0}; return {hold: true, giveBack: h.text}; }
      return this.placeOf(h);
    }
    this.sure = false; if (this.layout?.proved) { this.layout.proved = false; this.save(this.layout); }
    this.proof = 0; this.reach(false); const off = ++this.hideFails >= HIDE_FAILS;
    this.trace('layout: the game\'s text is still there with the hide on (' + (m.reason || 'rows ' + m.rows.length) + ') chars=' + h.text.length + (off ? '; this game keeps its own text for this run' : '; the next line is left to the game'));
    if (off) { this.state = 'off'; this.hint('layoutKept'); } else this.through = true;
    return {kept: true};
  }
  /* the picture has not answered yet, and nobody's text is on the screen: the line is drawn after all, and the answer still counts when it comes.
     Not while the hide is off for a look (giving): the game may be drawing the line itself then, and the look ends within its few readings */
  overdue() { const h = this.held; return h && !h.again ? this.placeOf(h) : null; }
  placeOf(h) { if (!h.cells && this.await?.key === flat(h.text)) return this.penless(); return {place: h.cells ? {cells: h.cells, text: h.text, em: h.layout.em, ...(h.listed && {listed: true})} : h.rough ? {cells: h.rough, text: h.text, em: h.layout.em, approx: true} : null}; }
  /* The hide is on again (or for the first time) over a line the game draws: {take: text} when the hide is to be told of the line and the picture
     read, null when it stays the game's. Only for a game seen to draw its line anew by itself (returns) */
  take(raw, client) {
    if (this.state !== 'ready' || this.waits || this.layout?.returns !== true) return null;
    const s = shape(raw), layout = L.scaled(this.layout, client); if (!layout || !s.text.trim()) return null;
    const put = guess => L.place(layout, s.text, L.estimateAdvances(s.text, layout.em, layout.blank), s.forced, guess).cells, cells = layout.place && !learned(layout) ? null : put(false);
    this.pending = null; return this.again({key: flat(s.text), text: s.text, forced: s.forced, cells, rough: cells ? null : put(true), layout, listed: listed(s, cells, layout)});
  }
  again(h) { this.held = {...h, again: true, reads: 0, failed: 0, there: 0}; return {take: h.text}; }
  /* the picture of such a line. A reading under way while the hide came on may still show the game's text: it takes two. No text at all says it at
     once: the line stood there a moment ago */
  taken(m) {
    const h = this.held, none = !Array.isArray(m.rows);
    if (none && m.reason !== 'no text' && (unseen(m) || m.reason === 'moving' ? ++h.failed < FAILED_READS : ++h.reads < HOLD_READS)) { this.read(h.text); return null; }
    if (none ? m.reason === 'no text' : !L.stillShown(h.layout, h.text, h.cells, m.rows, m.vertical === true)) { this.held = null; return {...this.placeOf(h), taken: true}; }
    if (!none && ++h.there < HOLD_READS) { this.read(h.text); return null; }
    this.held = null; this.trace('layout: the line on the screen stays the game\'s (' + (m.reason || 'rows ' + m.rows.length) + ')'); return {kept: true};
  }
  /* the reading of a hidden line after the hide went off: is it the game's again? */
  returned(m) {
    const h = this.giving, none = !Array.isArray(m.rows), blind = none && (unseen(m) || m.reason === 'moving');
    const back = !none && (L.stillShown(h.layout, h.text, h.cells, m.rows, m.vertical === true) || L.fitLine({text: h.text, rows: m.rows, vertical: m.vertical === true, forced: h.forced}).ok);
    if (!back && (blind ? ++h.failed < FAILED_READS : ++h.reads < HOLD_READS)) { this.read(h.text); return null; }
    this.giving = null; this.resume = true; this.layout.looked = true; if (!back) this.save(this.layout);
    if (back) { this.layout.returns = true; this.save(this.layout); this.trace('layout: with the hide off the line is the game\'s again at once; the hide stays in use'); }
    else this.trace('layout: with the hide off the line did not come back (' + (m.reason || 'rows ' + m.rows.length + ' at ' + m.rows.slice(0, 4).map(r => (r.box || []).join(',')).join(' ')) + '); the reader keeps it, the hide stays in use');
    return back ? this.again(h) : this.placeOf(h);
  }
  /* The picture leaves out the rows that stood there before the line came. The text and the draw calls may have one of them all the same: the
     name of a speaker who goes on talking */
  oneLine(p, m, client, pens, scale) {
    const solve = rows => OneLine.solve({text: p.text, dots: pens.dots, rows, client, scale}), one = solve(m.rows);
    return one.reason === 'rows' && Array.isArray(m.stood) ? solve([...m.rows, ...m.stood]) : one;
  }
  /* the bridge's reading of a line the game drew: {source, rows|null, reason, cw, ch, vertical}. context: {font, glyphs: the glyph layer counts}.
     Returns {seen: text} when the reading is proof that the game is drawing this line. */
  rows(m, context = {}) {
    this.wroteIn(m);
    if (this.held && m && flat(m.source) === this.held.key) return this.held.again ? this.taken(m) : this.checked(m);
    if (this.giving && m && flat(m.source) === flat(this.giving.text)) return this.returned(m);
    /* a reading that comes when the next line is up already is still one of a line the game drew: it is learned from */
    let p = this.pending; const late = !!m && flat(m.source) !== p?.key;
    if (late) p = this.state === 'learning' && Array.isArray(m.rows) ? (this.shown || []).find(s => s.key === flat(m.source)) : null;
    if (!p || !m || this.state === 'off') return null;
    this.shown = (this.shown || []).filter(s => s !== p);
    /* no picture (another reader of the window held the turn): says nothing about the line, asked for again */
    if (unseen(m)) { p.failed = (p.failed || 0) + 1; if (p.failed < FAILED_READS) this.read(p.text); else { this.pending = null; this.trace('layout: no picture of a line' + (m.message ? ' (' + String(m.message).slice(0, 80) + ')' : '')); this.unpictured(); } return null; }
    this.blind = 0;
    if (!late) this.pending = null;
    const client = m.cw > 0 && m.ch > 0 ? [m.cw, m.ch] : p.client;
    /* the glyph layer's font size is the em when the game draws at that size; a game that scales its picture does not */
    let fit = {ok: false, reason: [m.reason || 'no rows', m.message].filter(Boolean).join(': ')};
    const known = this.layout && L.scaled(this.layout, client);
    /* a layout is known: the line is read at its em and letter spacing first. A row on its own fits a few px more or less a character as
       well as its own step, and would be taken for another layout (LOOPERS, 2026-12-24); it is also the quick way */
    const same = known && Array.isArray(m.rows) ? L.fitLine({text: p.text, rows: m.rows, vertical: m.vertical === true, forced: p.forced, em: known.em, spacing: known.spacing, blank: known.blank}) : null;
    /* the draw calls say how the line is laid out: only where is asked of the picture */
    const one = context.pens && !this.noPlace && !m.vertical && Array.isArray(m.rows) && flat(context.pens.text) === p.key ? this.oneLine(p, m, client, context.pens, known?.place) : null;
    if (one && !one.ok && one.reason !== 'no coordinates') this.trace('layout: one line does not say where its surface stands (' + one.reason + ') chars=' + p.text.length);
    /* its surface stands where it is known to: the layout holds, whatever steps this line has of its own */
    const stands = !!(one?.ok && known?.place && this.atPlace(known.place, one));
    if (stands) fit = one.fit;
    else if (same?.ok && L.agrees(known, same, 0, p.text)) fit = same;
    else if (one?.ok && (!known || L.agrees(known, one.fit, 0, p.text))) fit = one.fit;
    else if (Array.isArray(m.rows)) { fit = context.font > 0 ? L.fitLine({text: p.text, rows: m.rows, vertical: m.vertical === true, forced: p.forced, em: context.font}) : fit; if (!fit.ok) fit = L.fitLine({text: p.text, rows: m.rows, vertical: m.vertical === true, forced: p.forced}); }
    if (!fit.ok) return this.missed(fit.reason, p);
    const checking = this.state === 'ready';
    const agrees = !known || L.agrees(known, fit, 0, p.text);
    if (known && !agrees && !stands) {
      /* a page that puts each line under the last, a second text box, or a layout that changed: none of them is one origin */
      if (checking || ++this.streak >= 2) { this.trace('layout: a line the game drew is not where the layout puts it (origin ' + Math.round(fit.lines[0].origin) + ' em ' + fit.em + '); learning again'); this.forget(); }
      else return {seen: p.text};
      this.layout = L.observe(null, fit, {text: p.text, advances: fit.advances, client, forced: p.forced});
      return {seen: p.text};
    }
    this.streak = 0; this.misses = 0; this.unread = 0;
    if (checking && this.doubt && !stands && L.unsettled(known, fit)) { this.trace('layout: the line agrees but is too short to tell the letter spacing; the next line is checked too'); return {seen: p.text}; }
    this.layout = !agrees ? {...known} : L.observe(known && known !== this.layout ? known : this.layout, fit, {text: p.text, advances: fit.advances, client, forced: p.forced});
    this.resizeNoted = false; this.inkOf(fit); this.placeIs(one);
    /* flush: the text came with a blank before it, the line was handed on without, and it stands right above its second row: this game does
       not draw the blank, and a line that still has it starts there too (hook-native.cjs) */
    if (p.bare && fit.lines.length > 1 && fit.lines[1].end - fit.lines[1].start >= 4 && Math.abs(fit.lines[0].origin - fit.lines[1].origin) <= 3) this.layout.flush = true;
    this.keepFonts();
    this.trace('layout: line fitted hit=' + fit.hit.toFixed(2) + ' rows=' + fit.lines.length + ' chars=' + p.text.length + '; ' + this.describe());
    if (checking) { this.through = this.doubt = false; this.save(this.layout); return {seen: p.text}; }
    if (!usable(this.layout)) return {seen: p.text};
    /* something is rasterised for the lines, but not yet whether it is done again for every line: one more line tells */
    const redraws = this.layout.place ? true : this.redraws; if (redraws === null && this.counts.repeat > 0 && this.layout.seen < ROWS_ENOUGH * 2) return {seen: p.text};
    this.blank = this.layout.redraws = redraws === true;
    this.save(this.layout);
    this.state = 'ready'; this.through = false;
    this.trace('layout: ready after ' + this.layout.seen + ' lines' + (this.layout.place ? ' (its draw calls and one picture: ' + this.layout.place.space + ' at ' + Math.round(this.layout.place.dx) + ',' + Math.round(this.layout.place.dy) + ' x' + this.layout.place.kx.toFixed(3) + ')' : '') + '; the game\'s text is hidden from the next line' + (this.counts.repeat ? '; glyphs rasterised again ' + (this.counts.repeat - this.counts.kept) + ' of ' + this.counts.repeat + (this.blank ? '' : ', none is blanked') : ''));
    return {seen: p.text, ready: true};
  }
  /* Where the surface stands, off this line. Not before a character was drawn a second time, in this line or since an earlier one (the window itself needs none): a sheet of characters the engine copies from
     later is filled in the order of the text as well, and blanking those would lose them. Two lines that put it at two places: it moves,
     and says nothing in this run */
  placeIs(one) {
    const was = this.layout.place; if (!one?.ok) return;
    const chars = one.pens.chars, before = this.drawnBefore ||= new Set(), again = one.redrawn || one.place.space === 'c' || chars.some(c => before.has(c)); for (const c of chars) before.add(c);
    if (!was && !again) return;
    const p = one.place;
    if (was && was.space === p.space) { if (!this.atPlace(was, one)) { delete this.layout.place; this.noPlace = true; this.trace('layout: the surface the game draws into moves; its draw calls are not used'); return; } }
    this.layout.place = p;
  }
  atPlace(was, one) { const c = one.fit.cells[0], old = was.space === one.place.space && OneLine.cellsOf(one.pens.text, one.pens, was); return !!old && Math.hypot(old[0].x - c.x, old[0].y - c.y) <= this.layout.em * .35; }
  /* the learning goes on, a picture may come yet; the player is told once that nothing is shown until then */
  unpictured() { if (this.state === 'learning' && ++this.blind === GIVE_UP && !this.told) { this.told = true; this.hint('layoutOff'); } }
  missed(reason, p) {
    this.trace('layout: line not fitted (' + reason + ') chars=' + p.text.length);
    /* a check: a short line or a moving picture cannot be read. With another font or window size the layout is not known to hold:
       it is never drawn from again until a line was read; after three lines that do not fit it is dropped and learned again (a
       font that never fits ends in `off`). A check for lines that could not be laid out says nothing against the layout */
    if (this.state === 'ready') {
      if (this.doubt && reason === 'short' || ++this.unread < 3) return null;
      this.unread = 0;
      if (this.doubt) { this.trace('layout: three lines in a row could not be read with the new font or window size; learning again'); this.forget(); } else this.through = false;
      return null;
    }
    if (this.state === 'learning' && reason !== 'short' && ++this.misses >= GIVE_UP) { this.state = 'off'; this.trace('layout: ' + GIVE_UP + ' lines in a row did not fit; this game keeps its own text for this run'); if (!this.told) { this.told = true; this.hint('layoutOff'); } return {off: true}; }
    return null;
  }
  forget() { this.sure = false; this.held = this.giving = this.await = null; this.hideFails = 0; this.layout = null; this.trusted = false; this.state = 'learning'; this.through = this.doubt = false; this.unread = 0; this.streak = 0; this.misses = 0; this.unplaced = 0; this.patience = UNPLACED; this.fonts = this.font ? [this.font] : []; this.save(null); }
  /* 重新校准: a layout in use is compared on the next line; a game that was given up on is learned again */
  recheck() { if (this.state === 'ready') this.through = this.doubt = true; else if (this.state === 'off') { this.told = false; this.forget(); } }
  /* the colour the game writes its lines in, off the rows that fitted: a hidden line has no ink of its own to measure. Lines of more than
     one colour (a colour per speaker, read and unread) say none */
  inkOf(fit) {
    const c = fit.ink, was = this.layout.ink; if (!Array.isArray(c) || was === '') return;
    const old = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(was || ''), far = old ? old.slice(1).reduce((d, v, i) => d + Math.abs(parseInt(v, 16) - c[i]), 0) : 0;
    this.layout.ink = far > 90 ? '' : was || '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  }
  /* the fonts the layout was read in, stored with it */
  keepFonts() { if (this.font && !this.fonts.includes(this.font)) this.fonts = [...this.fonts, this.font].slice(-FONTS); if (this.fonts.length) this.layout.fonts = this.fonts.slice(); }
  /* the glyph layer found kept bitmaps after all: nothing is blanked any more, now or on the next start, and the next lines show
     whether another layer hides the text */
  cached() {
    this.proof = 0; if (!this.blank) return false;
    this.blank = false; this.counts.kept = Math.max(this.counts.kept, this.counts.repeat, REPEATS); if (this.layout) { this.layout.redraws = false; this.save(this.layout); }
    this.trace('layout: the engine keeps its glyphs after all; none is blanked any more'); return true;
  }
  /* the font the game draws with (face and size, the glyph layer's report). One this layout was not read in: the next line is let
     through and compared, once per font: a game that draws names in one font and lines in another goes back and forth */
  fontIs(face, size) {
    const font = String(face).slice(0, 64) + '|' + Number(size); if (font === this.font) return false;
    const known = this.fonts.includes(font), first = !this.fonts.length; this.font = font;
    if (this.state !== 'ready' || known) return false;
    this.fonts = [...this.fonts, font].slice(-FONTS); if (first) return false;
    this.through = this.doubt = true; this.trace('layout: the game draws with another font (' + font + '); the next line is checked'); return true;
  }
}
module.exports = {LayoutLearn, shape, usable, NEED, ROWS_ENOUGH, GIVE_UP, UNPLACED, PROOF, HIDE_FAILS};

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* source.drawnPieces (2026-12-22, TRUE REMEMBRANCE: the text stream hands over a whole script row, 「いつも三時。街には…」, while the box
   shows only its first sentence until the next click). The engine reports what its message layer drew up to each click wait, so that is
   the line on screen. A stream row is shown at once, as before, until the game is seen to stop inside one; from then on the rows wait
   for the engine and only the drawn piece is delivered. A row the engine never begins to draw is delivered by itself after a moment. */
const QUIET_MS = 1500;
const flat = v => String(v || '').replace(/[\s　]/gu, '');

class DrawnPieces {
  constructor(hooks, draw) {
    this.h = hooks; this.draw = draw;
    this.reset();
  }
  reset() { clearTimeout(this.timer); this.timer = null; this.held = null; this.row = ''; this.split = false; this.beganAt = this.endedAt = -Infinity; this.said = ''; this.pid = null; }
  /* a live row of the selected stream. true = it waits for the engine */
  stream(text, origin, authority) {
    const h = this.h, pid = h.gamePid?.();
    if (pid !== this.pid) { this.reset(); this.pid = pid; }
    this.row = flat(text);
    if (!this.split) return false;
    clearTimeout(this.timer);
    this.held = { text, origin, authority, at: h.now() };
    this.timer = setTimeout(() => this.release(), QUIET_MS); this.timer.unref?.();
    return true;
  }
  release() {
    const held = this.held; this.held = null;
    /* the engine is drawing a sentence and will answer, or this is a late piece of the one it just finished */
    if (!held || this.beganAt > this.endedAt || this.beganAt >= held.at - 300) return;
    if (held.at - this.endedAt < QUIET_MS && this.said.includes(flat(held.text))) return;
    this.h.trace?.('drawn pieces: nothing drawn for the stream row, delivered as it is');
    this.h.emitSource(held.text, held.origin, '', 0, held.authority);
  }
  begin() { this.beganAt = this.h.now(); }
  /* the engine finished a sentence. true = this module answered for it */
  end(drawn) {
    const h = this.h, own = String(drawn || '').replace(/^\n+|\n+$/g, ''), key = flat(own);
    this.endedAt = h.now(); this.said = key;
    if (!key) return false;
    const last = flat(h.lastSource), heard = h.lastSourceAt >= this.beganAt - 300;
    if (this.row.length > key.length && this.row.startsWith(key)) {
      if (!this.split) { this.split = true; h.trace?.('drawn pieces: the game stops inside a stream row'); }
      this.row = this.row.slice(key.length);
    } else if (this.row === key) this.row = '';
    else if (this.row && key.length > this.row.length && key.includes(this.row)) {
      /* the stream hands over the sentence as it is typed, a few characters at a time */
      if (!this.split) { this.split = true; h.trace?.('drawn pieces: the stream breaks the sentence up'); }
      this.row = '';
    }
    else if (!this.split) return false;
    if (heard && last === key) return true;
    h.emitSource(h.originalTextFor(own), 'live', '', 0, this.draw);
    return true;
  }
}
function of(hooks, draw) {
  if (require('./profiles/index.cjs').get(hooks.profile, 'source.drawnPieces', false) !== true) return null;
  return hooks.drawnPieces ||= new DrawnPieces(hooks, draw);
}
module.exports = { of, DrawnPieces, QUIET_MS };

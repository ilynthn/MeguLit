// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { continues } = require('./sentence-pieces.cjs');
/* source.drawnPieces (2026-12-22, TRUE REMEMBRANCE: the text stream hands over a whole script row, 「いつも三時。街には…」, while the box
   shows only its first sentence until the next click). The engine reports what its message layer drew up to each click wait, so that is
   the line on screen. A stream row is shown at once, as before, until the game is seen to stop inside one; from then on the rows wait
   for the engine and only the drawn piece is delivered. A row the engine never begins to draw is delivered by itself after a moment. */
const Learned = require('./engine-learned.cjs');
const QUIET_MS = 1500;
const flat = v => String(v || '').replace(/[\s　]/gu, '');
/* a game that draws its shadow first hands every character over twice */
const single = v => { const c = [...v]; return c.length % 2 || c.some((x, i) => x !== c[i ^ 1]) ? v : c.filter((_, i) => i % 2).join(''); };
/* a stream that breaks a typed sentence up also loses characters between its pieces (「あー、そこ、先生が…」 came as 「生が…」) */
const within = (part, whole) => { let i = 0; const c = [...part]; for (const x of whole) if (x === c[i]) i++; return i === c.length; };

/* a 「 or 『 of this text is not closed yet */
const open = v => { let depth = 0; for (const c of String(v || '')) { if ('「『'.includes(c)) depth++; else if ('」』'.includes(c)) depth = Math.max(0, depth - 1); } return depth > 0; };
const WHOLE_MAX = 400;
const MARK = /[。、，．！？!?…‥―—～〜「」『』（）]/u;

class DrawnPieces {
  constructor(hooks, draw) {
    this.h = hooks; this.draw = draw;
    this.reset();
  }
  reset() { clearTimeout(this.timer); this.timer = null; this.held = null; this.row = ''; this.split = false; this.beganAt = this.endedAt = -Infinity; this.said = this.page = ''; this.pid = null; }
  /* a live row of the selected stream. true = it waits for the engine. drawing: the engine has reported a drawn line in this run; before
     that only what an earlier start knew makes the first row wait */
  stream(text, origin, authority, drawing = true) {
    const h = this.h, pid = h.gamePid?.();
    if (pid !== this.pid) { this.reset(); this.pid = pid; }
    this.row = flat(text);
    /* seen in an earlier start of this exe: the first row waits too, or the whole row stands there until the next click */
    const known = !!Learned.kept(h, 'pieces');
    if (known) this.split = true;
    /* inside an open quotation the row may be its next piece: the engine says so when it has drawn it, and the reader is not sent the piece alone first */
    if (!(this.split && (drawing || known)) && !(this.page && open(this.page) && continues(text))) return false;
    clearTimeout(this.timer);
    this.held = { text, origin, authority, at: h.now() };
    this.timer = setTimeout(() => this.release(), QUIET_MS); this.timer.unref?.();
    return true;
  }
  /* the last line of a stream picked while the game runs on. true = the engine has said what is on screen since, so it is an old line */
  history() {
    if (this.pid !== this.h.gamePid?.() || !this.said) return false;
    this.h.trace?.('drawn pieces: the last line of the new stream is not shown, the engine drew a later one');
    return true;
  }
  release() {
    const held = this.held; this.held = null;
    /* the engine is drawing a sentence and will answer, or this is a late piece of the one it just finished */
    if (!held || this.beganAt > this.endedAt || this.beganAt >= held.at - 300) return;
    /* the engine says its backlog page is up: the row is that page being laid out */
    if (this.h.engineLog?.open) { this.h.trace?.('drawn pieces: a row of the backlog page is not the line'); return; }
    if (held.at - this.endedAt < QUIET_MS && within(single(flat(held.text)), this.said)) return;
    /* 2026-12-25 (KiriKiri, back to the title and Start again): the row came 0.7 s after its first sentence began to be drawn, the engine
       finished that sentence while the row waited, and 1.5 s later the rest of the row took its place. The row holds what the engine
       has said since: answered, the engine says the rest as it draws it */
    if (this.endedAt >= held.at && this.said && within(this.said, flat(held.text))) return;
    /* the same with the two messages the other way round: a short sentence was drawn before the row reached here */
    if (held.at - this.endedAt < QUIET_MS && this.said && flat(held.text).startsWith(this.said)) return;
    /* 2027-01-01 (cloud runs of a KiriKiri game): the names of a settings page's own layers (スライダー背景スライダータブ…), and after a load that of
       its option button, stood as the line with a translation. The engine has told its sentences in this run, never drew this row, and the row has
       not one mark a sentence has */
    if (this.said && !MARK.test(held.text)) { this.h.trace?.('drawn pieces: not a line, never drawn and without a mark chars=' + held.text.length); return; }
    this.h.trace?.('drawn pieces: nothing drawn for the stream row, delivered as it is');
    this.h.emitSource(held.text, held.origin, '', 0, held.authority);
  }
  found(what) {
    if (this.split) return;
    this.split = true; this.h.trace?.('drawn pieces: ' + what);
    if (!Learned.kept(this.h, 'pieces')) Learned.keep(this.h, 'pieces', 'v=1 split=1');
  }
  begin() { this.beganAt = this.h.now(); }
  /* the engine finished a sentence. same: its layer was not cleared since the one before. true = this module answered for it.
     2026-12-25 (a KiriKiri game, 「ああそうだよ悪いか！！ then, a click later in the same row, 悪いかよ！！！」): a quotation drawn in pieces is one line
     that grows, as it is for every stream (core/sentence-pieces.cjs); as two lines only the second half had its translation, under its own start */
  end(drawn, same = false) {
    const own = String(drawn || '').replace(/^\n+|\n+$/g, ''), grown = same && flat(own) && open(this.page) && continues(own) && this.page.length + own.length <= WHOLE_MAX ? this.page + own : '';
    if (!grown) { const answered = this.piece(own); if (flat(own)) this.page = own; return answered; }
    clearTimeout(this.timer); this.held = null; this.row = '';
    this.endedAt = this.h.now(); this.page = grown; this.said = flat(grown);
    if (flat(this.h.lastSource) !== this.said) { this.h.trace?.('drawn pieces: the quotation goes on chars=' + own.length + '->' + grown.length); const text = this.h.originalTextFor(grown); this.h.pageGrown = flat(text) /* the page so far is the line, not only its new part */; this.h.emitSource(text, 'live', '', 0, this.draw); }
    return true;
  }
  piece(own) {
    const h = this.h, key = flat(own);
    this.endedAt = h.now(); this.said = key;
    if (!key) return false;
    const last = flat(h.lastSource), heard = h.lastSourceAt >= this.beganAt - 300;
    if (this.row.length > key.length && this.row.startsWith(key)) {
      this.found('the game stops inside a stream row');
      this.row = this.row.slice(key.length);
    } else if (this.row === key) this.row = '';
    else if (this.row && key.length > this.row.length && key.includes(this.row)) {
      /* the stream hands over the sentence as it is typed, a few characters at a time */
      this.found('the stream breaks the sentence up');
      this.row = '';
    } else if (key.length > 1 && this.row.length > key.length && this.row.includes(key)) {
      /* the row carries what is no part of the sentence: a ruby reading, the speaker's name */
      this.found('the stream row holds more than the sentence');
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

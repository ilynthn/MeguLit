// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Text architecture, overlay placement (2026-11-14, replaces the capture compositor as the default).
   The sources stop the game drawing the current line (blank glyphs, opacity 0 layers, alpha 0 renderers) and report
   where every character is. This host turns those reports into one `textPlace` message per line for the reader
   overlay (web/reader/modules/text-place.js), which draws MeguLit's Japanese, ruby and translation at exactly those
   boxes and keeps its usual interaction (word card, drag-select, clicks elsewhere go to the game).
   Positions come from the sources only, never from screen pixels:
     - ③ hookCharRects (KiriKiri, Unity, Ren'Py, web): game-screen px + viewport → client px;
     - ① hookGlyphDots records with a cell position (MeguLitFont v4, blank mode): client px of each cell.
   Switched on by 文字显示 = 画进游戏画面 (gal-preferences textRenderer 'compositor'), unless the old capture compositor is
   forced for tests (MEGULIT_CAPTURE_COMPOSITOR=1). */
const fs = require('node:fs'), path = require('node:path');
const { rectsToClient } = require('./compositor-host.cjs');
const { frameScale } = require('./glyph-place.cjs');

/* what the engine told of the line's text box, in client px: the lower edge of what stands over it, its own lower edge, its right edge */
function edges(m, client) {
  const to = (x, y) => rectsToClient({ ...m, rects: [[x, y, 0, 0]] }, client[0], client[1])[0];
  return { ...Object.fromEntries(['over', 'foot'].filter(k => m[k] > 0).map(k => [k, to(0, m[k])[1]])), ...(m.box?.[2] > 0 && { side: to(m.box[0] + m.box[2], 0)[0] }) };
}
/* The GPU layer reads the colour off the last pass the game draws over each letter: that is the letter itself, never the outline under it,
   so a dark one is the text (dark brown letters on light paper stood in the reader's white). Pure black stays what it was: also a field
   nobody set. */
const gpuInk = m => { const c = m.engine === 'gpu' && /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(m.color || ''); if (!c) return ''; const [r, g, b] = c.slice(1).map(v => parseInt(v, 16)), l = r * .2126 + g * .7152 + b * .0722; return l > 0 && l < 48 ? 'none' : ''; };
const UNPLACED_MS = 600;
class OverlayPlacement {
  constructor({ root, send = () => {}, trace = () => {}, replaced = () => false, hidden = () => {}, blanking = () => false, skipping = () => false, kept = () => false, picture = null, dim = () => 0, placed = () => {}, typedWhole = () => null } = {}) {
    this.earlierDim = dim; this.placed = placed; /* a line's own boxes were told */ this.typedWhole = typedWhole; /* characters still being typed -> the script's whole sentence or null (HookNative.typedWhole) */
    this.picture = picture; /* one picture of the game's own window: {width, height, data: BGRA} or null */
    this.goneIds = new Map(); this.hidden = hidden; this.replaced = replaced; this.blanking = blanking; this.skipping = skipping; this.kept = kept; this.keptSent = ''; this.root = root; this.send = send; this.trace = trace; this.client = [0, 0]; this.current = null; this.on = false;
    /* the running game's layered profile (core/profiles), set by gal-native setGameProfile; branches read this.profile.placement.* */
    this.profile = require('./profiles/index.cjs').profileFor({});
  }
  wanted(preferences) {
    if (process.env.MEGULIT_CAPTURE_COMPOSITOR === '1') return false;
    if (this.root) try {
      const file = path.join(this.root, 'data', 'config', 'gal-preferences.json'), t = fs.statSync(file).mtimeMs;
      if (t !== this.settingTime) { this.settingTime = t; this.setting = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')).textRenderer; }
      if (this.setting) return this.setting === 'compositor';
    } catch {}
    /* 2026-11-15 (user, 沙耶の唄: 「位置要和原文一样」): drawing in the game's own place is the default; only an explicit other
       文字显示 choice turns it off */
    return (preferences?.textRenderer || 'compositor') === 'compositor';
  }
  /* 2026-12-26 (智代アフター（智代After）, a stream that cannot be written back and nothing that hides the text: every line stood there twice, MeguLit's on
     top of the game's). As long as nothing at all hides the game's text, every line is the game's, not only the piece the glyph layer
     told of; as soon as something hides it, the reader has its lines back */
  keptEnd() {
    if (!this.keptSent || this.kept() === true) return;
    const text = this.keptSent; this.keptSent = '';
    if (this.on) this.send({ type: 'textPlace', visible: false, text });
  }
  configure(preferences, state) {
    this.keptEnd();
    /* GalWindowBridge reports the client size in its layout message (state.layout); older callers passed it flat */
    const size = state?.layout?.clientWidth ? state.layout : state;
    if (this.scriptLine && (preferences?.hookHide === false || preferences?.hookProfile === 'off' ||
        (size?.clientHeight && Math.abs(size.clientWidth / size.clientHeight - 16 / 9) > .02))) this.endScriptRow();
    const resized = size?.clientWidth && size?.clientHeight && (this.client[0] !== size.clientWidth || this.client[1] !== size.clientHeight);
    if (resized) this.client = [size.clientWidth, size.clientHeight];
    const on = this.wanted(preferences) && state?.bound === true;
    /* 2026-11-19 (user, 千恋＊万花: "有时候原文还是会出来一下，就一下，然后又没了"; log 11:20:44-48Z: the reader left for 3 s, the engine side
       handed the text back to the game after its 1.6 s, the next line was drawn by the game (hidden=0), the reader came back with that
       line at once and the engine hid the game's text 0.56 s later: two Japanese lines on each other in between). While MeguLit is
       hiding the game's text, a line the game draws itself is on screen only until the hide is back; the reader is told so and leaves
       the Japanese to the game for that time. Reading without hiding (the reader as a second text) is not touched. */
    const wasHiding = this.hiding;
    /* hide.engineAlone: the engine side hides whichever stream is read, so a read-only stream does not mean the game keeps its text */
    this.hiding = (preferences?.hookProfile === 'embed' || preferences?.hookProfile === 'euphoria474' ||
      preferences?.hookProfile === 'read' && state?.coverEnabled !== false && this.engineAlone()) && preferences?.hookHide !== false;
    /* 2026-11-21 (owner, STEINS;GATE right after 千恋＊万花 in one MeguLit run: its lines came with no place and were pinned at 千恋＊万花's place and rows):
       the reader is told which game the mode is for; another game starts with no place of its own */
    const game = String(state?.gameProcessId || state?.gameHwnd || '');
    const birth = String(state?.gameStarted || '');
    if (on === this.on && game === this.game && birth === this.birth) {
      // The hide came on (or went off) while the game's own line is still on screen: say it again with the new mode.
      if (on && this.shownLine && this.shownHiding !== this.hiding) this.sourceShown(this.shownLine, true);
      // A cached surface can move between window and fullscreen without another text draw.
      if (resized && this.centeredRows) this.extras(this.centeredRows);
      if (resized && this.hiding && this.ownsEngineRows() && this.rowPage?.length &&
          this.rowPage.every(row => row.canvas)) this.reprojectRows();
      return;
    }
    const sameGame = game === this.game && birth === this.birth;
    if (this.on) {
      this.stop();
      if (on) this.send({ type: 'textPlaceMode', on: false });
    }
    /* another game: the rows in hand are the last game's, and so is a history page still drawn with the placement off */
    if (!sameGame) {
      if (this.buttons) this.gameButtons({ ...this.buttons, rects: [] });
      this.buttons = null;
      this.extraRows = null;
      if (this.readerHistory) { this.readerHistory = false; this.extraKey = ''; this.send({ type: 'textPlaceExtra', items: [] }); }
    }
    this.on = on;
    this.game = game;
    this.birth = birth;
    this.shownLine = '';
    this.shownSent = '';
    this.send(game ? { type: 'textPlaceMode', on, game } : { type: 'textPlaceMode', on });
    if (on && this.buttons) this.gameButtons(this.buttons);
    /* The placement went off while the game's backlog page is open: stop() cleared its rows with the placement's own, and the
       engine sends them again only when the page is redrawn. The rows in hand are still on screen, so they are given again
       (the window still bound: without one there is no page to draw them on). */
    if (!on && state?.bound === true && this.extraRows) this.extras(this.extraRows);
  }
  clear() { if (this.current) { this.current = null; this.send({ type: 'textPlace', clear: true }); } }
  /* 2026-12-18 (魔法少女ノ魔女裁判, hook attached mid-game: the game's line and MeguLit's Japanese of it on top of each other) a live
     line core says the game drew as it is (hook-native sourceShownByGame: the bridge was not replacing when it came) is the game's
     own on screen until the next line, also after the hide came on meanwhile (it takes effect from the next line). The reader keeps
     its Japanese out of the game's line, as for an engine-reported line drawn by the game (hookCharRects hidden=0). Every engine:
     the ones that report their draws send the same note for the same line. */
  sourceShown(text, shown) {
    this.shownLine = shown === true && typeof text === 'string' && text.trim() ? text : '';
    /* the next line came hidden: retire the note, or the reader keeps leaving that line (and any part of it) to the game
       when it comes again hidden (PR #2542 review). Only this note: a line an engine reports drawn by the game keeps its own. */
    if (!this.shownLine) {
      const told = this.shownSent; this.shownSent = '';
      if (this.on && told) this.send({ type: 'textPlace', visible: false, text: told });
      return;
    }
    if (!this.on) return;
    /* the engine's observer gave the game its text back (draw.engineBody): the rows of the page in hand are no longer hidden either, and as
       long as the reader has a page it goes by that, not by the note below (a Chinese-only game: every line stood there twice) */
    if (require('./profiles/index.cjs').get(this.profile, 'draw.engineBody', false) === true) { this.rowPage = []; this.rowsUnpage(); this.clear(); }
    /* the same for the page the GPU layer told (Fate/stay night（命运之夜）, Alt+H and on again): with the hide off all of it is the game's own. Kept, it was a page
       the new line was not on, and the reader drew that line in its own box: the hide came back to it in the first row. The layer tells the page again */
    if (this.gpuPaged) { this.gpuPaged = false; this.rowPage = []; this.rowsUnpage(); this.clear(); }
    this.shownSent = this.shownLine;
    this.shownHiding = this.hiding;
    this.why('source:' + this.shownLine + '|' + this.hiding, 'game draws the current line itself (the hide was not on when it came)');
    this.send({ type: 'textPlace', visible: true, hiding: this.hiding, text: this.shownLine });
  }
  /* 2026-11-19 (千恋＊万花 maximised, krkr drawing its text invisible, the reader still in its style box): why a reported line
     was or was not placed, once per line, so a live log says which step stopped it */
  why(key, text) { if (this.whyKey === key) return; this.whyKey = key; this.trace('placement ' + text); }
  /* the buttons the game shows beside its message (AliceSoft, the sprites its script watches the pointer on): the reader's translation
     keeps off them, so that a press on one is the game's. {sw, sh, rects} in the game's pixels; kept while the placement is off */
  gameButtons(m) {
    this.buttons = m;
    if (this.on) this.send({ type: 'textPlaceButtons', rects: rectsToClient(m, this.client[0], this.client[1]), client: this.client.slice() });
  }
  /* What the game has written round this line (drawn-text.cjs: the name over it, the menu under it), for a game nobody calibrated: the
     reader keeps its translation off it and takes the room that is really free. One picture for each place its lines stand at, taken
     once the line is up; it is looked at again after a minute, for a menu that came later. */
  /* text: a spoken line has its speaker's name over it, one that is told has none. 2026-12-25 (Artemis): the picture taken under the narration
     stood for both, and the readings of the spoken lines were printed on the name */
  lookAround(rects, vertical = false, text = '') {
    if (!this.picture || require('./profiles/index.cjs').get(this.profile, 'placement.translationAboveFirst', false) !== true) return;
    const top = Math.min(...rects.map(r => r[1])), foot = Math.max(...rects.map(r => r[1] + r[3])), key = [Math.round(top), Math.round(foot), ...this.client, ...(vertical ? [Math.round(Math.min(...rects.map(r => r[0])))] : []), ...(/^\s*[「『（(“"]/.test(text) ? ['said'] : [])].join();
    const known = this.seen || (this.seen = new Map()), had = known.get(key);
    if (had && !(had.held && text && (had.held.startsWith(text) || text.startsWith(had.held)))) { had.held = ''; this.tellDrawn(had); }
    else if (!had && !vertical) {
      /* 2026-12-25 (a Unity game, its lines on a torn note): the first line of two rows stood 3 s before its own picture came, its translation half under the
         note. A line that began in the same place told where the box ends, and what is over it. */
      const same = [...known.values()].reverse().find(n => n.message?.frame > foot + 1 && Math.abs(n.top - top) <= 2 && n.message.client.join() === this.client.join());
      /* 2026-12-25 (Artemis, its box has no edge): what is over the line is the same however many rows it has. Told only with the line's own picture, the
         reading under the name changed its size while the sentence stood */
      const said = key.endsWith(',said'), over = [...known].reverse().find(([k, n]) => n.message && Math.abs(n.top - top) <= 2 && n.message.client.join() === this.client.join() && k.endsWith(',said') === said)?.[1];
      const names = (over || same)?.message.rects.filter(r => r[1] + r[3] <= top + 2) || [], tags = over?.message.tags && { tags: over.message.tags };
      if (same) this.tellDrawn({ at: 0, top, message: { ...same.message, tags: undefined, ...tags, rects: names, plain: same.message.frame, aside: 0 } });
      else if (names.length || tags) this.tellDrawn({ at: 0, top, message: { type: 'textPlaceDrawn', rects: null, over: names, ...tags, client: this.client.slice() } });
    }
    /* 2026-12-25 (AdvHD): the line went on into a second row, a place known already, and the picture asked for its first row was taken all the
       same: the second row stood in it as something the game wrote there, and every one-row line had its translation far below for a minute */
    if (this.looking && this.looking !== key) { clearTimeout(this.lookTimer); this.looking = ''; }
    if (had && !vertical && text && this.looking !== key) this.lookTag(had, rects, key, text);
    if (had && Date.now() - had.at < OverlayPlacement.LookAgain && !(had.doubt && text && !had.doubt.text.startsWith(text) && !text.startsWith(had.doubt.text)) || this.looking === key) return;
    clearTimeout(this.lookTimer); this.looking = key;
    let asks = 0;
    const look = async () => {
      let image = null; try { image = await this.picture(); } catch {}
      if (this.looking !== key) return;
      /* 2026-12-25 (a QLIE game's first lines): the picture is refused while the capture is busy; not asked for again, the translation of that line
         went up onto the name for as long as it stood */
      if (this.on && this.client[0] && !(image?.width > 0) && ++asks < 12) { this.lookTimer = setTimeout(look, OverlayPlacement.LookAfter * 3); this.lookTimer.unref?.(); return; }
      this.looking = '';
      if (!this.on || !(image?.width > 0) || !this.client[0]) return;
      const kx = image.width / this.client[0], ky = image.height / this.client[1];
      const drawn = require('./drawn-text.cjs'), own = rects.map(r => [r[0] * kx, r[1] * ky, r[2] * kx, r[3] * ky]);
      const found = vertical ? { boxes: [], plain: 0, frame: 0, left: drawn.boxLeft(image, own) } : drawn.around(image, own);
      /* 2026-12-25 (an AliceSoft game): under a line that fills the box there is no picture left to tell its edge by; a shorter line in the same box told it */
      if (found && !vertical && !found.frame) { const same = [...known].filter(([k, n]) => n.message?.frame > foot - rects[0][3] * .5 && n.message.frame < foot + rects[0][3] * 1.5 && k.includes(this.client.join(','))).map(([, n]) => n.message.frame); if (same.length) found.frame = Math.max(foot + 1, ...same.slice(0, 1)) * ky; }
      if (known.size >= 12) known.delete(known.keys().next().value);
      const note = { at: Date.now(), top, foot, message: found && { type: 'textPlaceDrawn', rects: found.boxes.map(r => [r[0] / kx, r[1] / ky, r[2] / kx, r[3] / ky].map(Math.round)), plain: Math.round(found.plain / ky), frame: Math.round(found.frame / ky), aside: Math.round((found.aside || 0) / kx), ...(vertical && { left: Math.round(found.left / kx) }), ...this.tagsOf(found.tags, kx, ky), client: this.client.slice() } };
      const icons = found ? note.message.rects[found.boxes.findIndex(b => b.icons)] : null;
      if (!vertical && found) this.doubted(note, had, text);
      if (!vertical && found) this.keepIcons(note, icons ? note.message.rects.indexOf(icons) : -1, known);
      if (!vertical) this.sceneryOut(note, known, had);
      known.set(key, note);
      /* the second picture of a place, a minute later, is the next line's: this one stands already, its translation does not move under the player's
         eyes (2026-12-25, an AliceSoft game: 8 px up when the backlog was closed) */
      if (had && this.told === had && text) note.held = text;
      this.why('around:' + key, vertical ? 'around the line: its box begins at ' + note.message.left : found ? 'around the line: ' + found.boxes.length + ' thing(s) written by the game, plain down to ' + note.message.plain + (note.message.frame ? ', the box ends at ' + note.message.frame : '') : 'around the line: too much in the picture to tell');
      if (!note.held) this.tellDrawn(note);
    };
    this.lookTimer = setTimeout(look, OverlayPlacement.LookAfter);
    this.lookTimer.unref?.();
  }
  /* A line whose place comes from the window's own data (CatSystem2, AdvHD: placement.dialogueArea.text), not from an engine that reports its
     characters: the rows it takes there. The data ends the text where its box ends, and the menu's icons lie inside that. */
  lookAtWindow(text) {
    const area = this.profile?.placement?.dialogueArea, own = area?.text;
    if (!this.on || !own || !(own.size > 0) || !(own.w > 0) || !area.client || !this.client[0]) return;
    const k = Math.min(this.client[0] / area.client[0], this.client[1] / area.client[1]), ox = (this.client[0] - area.client[0] * k) / 2, oy = (this.client[1] - area.client[1] * k) / 2;
    const step = own.step > 0 ? own.step : own.size * 1.5, rows = String(text).split('\n').reduce((n, r) => n + Math.max(1, Math.ceil([...r].length * own.size / own.w)), 0);
    this.lookAround(Array.from({ length: rows }, (_, i) => [ox + own.x * k, oy + (own.y + i * step) * k, own.w * k, own.size * k]), false, text);
  }
  /* 2026-12-25 (a QLIE game, its box is glass over a picture of fine lines): a piece of the picture behind the box was taken for something the game wrote under
     the line, and the translation went up over the box. What the game writes in its box (its menu) is there under every line: a thing that one of two pictures of
     the last minute has under the line and in the box, and the other one, whose line leaves that place free as well, has not, is the scene */
  sceneryOut(note, known, had /* the last picture of this place: doubted() went by it */) {
    const under = (a, b) => {
      if (!a.message?.frame || !b.message?.frame || Math.abs(a.message.frame - b.message.frame) > 2 || a.message.client.join() !== b.message.client.join()) return;
      a.message.rects = a.message.rects.filter(r => r[1] < Math.max(a.foot, b.foot) || r[1] >= a.message.frame || b.message.rects.some(o => o[0] < r[0] + r[2] && o[0] + o[2] > r[0] && o[1] < r[1] + r[3] && o[1] + o[3] > r[1]));
    };
    for (const n of known.values()) if (n !== had && note.at - n.at < OverlayPlacement.LookAgain) { under(note, n); under(n, note); }
  }
  /* 2026-12-26 (the same QLIE game and an Artemis one without an edge to its box, a game loaded): the picture of a place, taken again just after the player had
     saved, had a piece of what was going away under the line, and for the next minute every translation went up over the name. A thing that was not there the last time counts when the next line has it too */
  doubted(note, had, text) {
    if (!text || !had?.message || had.message.client.join() !== note.message.client.join()) return;
    const meets = (r, all) => all.some(o => o[0] < r[0] + r[2] && o[0] + o[2] > r[0] && o[1] < r[1] + r[3] && o[1] + o[3] > r[1]);
    const rects = note.message.rects.filter(r => r[1] >= note.foot && r[1] < (note.message.frame || Infinity) && !meets(r, had.message.rects) && !meets(r, had.doubt?.rects || []));
    if (!rects.length) return;
    note.message.rects = note.message.rects.filter(r => !rects.includes(r));
    /* a scene that moves under every line is not asked about for ever */
    const times = (had.doubt?.times || 0) + 1;
    if (times < 4) note.doubt = { rects, text, times };
  }
  /* 2026-12-25 (徒花異譚（徒花异谭）, skipping): the row of icons under the lines goes dim while the game skips, the picture taken then shows no row, and the
     translation lay on the icons. Seen once in this window it is there under every line that stands over it */
  keepIcons(note, at, known) {
    const client = note.message.client.join(), missing = n => n.message?.client.join() === client && this.icons[1] >= n.foot - 2 && !n.message.rects.some(r => r[0] <= this.icons[0] + 2 && r[0] + r[2] >= this.icons[0] + this.icons[2] - 2 && Math.abs(r[1] - this.icons[1]) <= this.icons[3] / 2);
    if (at >= 0) { this.icons = note.message.rects[at]; this.iconsClient = client; }
    if (this.icons && this.iconsClient === client) for (const n of [note, ...known.values()]) if (n.foot && missing(n)) n.message.rects.push(this.icons.slice());
  }
  /* 2027-01-02 (うたわれるもの 散りゆく者への子守唄（传颂之物）): the rows of a told line and of a spoken one stand at the same place and nothing in the text says
     which it is; the picture of the place, taken under the one, stood for the other, and the readings were printed on the name's tag. The tag alone is
     looked for under every line. A skip passes its lines faster than that: none is taken */
  lookTag(note, rects, key, text) {
    const line = key + '|' + text;
    if (this.tagLine === line) return;
    this.tagLine = line; clearTimeout(this.tagTimer);
    this.tagTimer = setTimeout(async () => {
      let image = null; try { image = await this.picture(); } catch {}
      if (this.tagLine !== line || !this.on || !(image?.width > 0) || !this.client[0]) return;
      const kx = image.width / this.client[0], ky = image.height / this.client[1], heights = rects.map(r => r[3]).sort((a, z) => a - z);
      const found = require('./drawn-text.cjs').nameTags(image, Math.min(...rects.map(r => r[1])) * ky, Math.max(...rects.map(r => r[1] + r[3])) * ky, Math.min(...rects.map(r => r[0])) * kx, heights[heights.length >> 1] * ky);
      const tags = this.tagsOf(found, kx, ky);
      if (JSON.stringify(tags.tags) === JSON.stringify(note.message?.tags)) return;
      note.message = { ...(note.message || { type: 'textPlaceDrawn', rects: null, client: this.client.slice() }), tags: undefined, ...tags };
      if (this.told === note) { this.told = null; this.tellDrawn(note); }
    }, OverlayPlacement.LookAfter);
    this.tagTimer.unref?.();
  }
  tagsOf(found, kx, ky) { return found?.length ? { tags: found.map(r => [r[0] / kx, r[1] / ky, r[2] / kx, r[3] / ky].map(Math.round)) } : {}; }
  tellDrawn(note) { if (this.told === note) return; this.told = note; const m = note.message, icons = m?.rects && this.icons && this.iconsClient === m.client.join() && m.rects.find(r => r.join() === this.icons.join()); this.send(icons ? { ...m, icons } : m || { type: 'textPlaceDrawn', rects: null }); }
  forgetDrawn() { clearTimeout(this.lookTimer); clearTimeout(this.tagTimer); this.tagLine = ''; this.looking = ''; this.seen = this.icons = null; if (this.told) { this.told = null; this.send({ type: 'textPlaceDrawn', rects: null }); } }
  hook(m) {
    if (m?.type === 'hookButtons') return this.gameButtons(m);
    if (m && m.type === 'hookCharRects' && !this.on) this.why('off:' + m.line, 'off: line ' + (Number(m.line) || 0) + ' not placed (文字显示 is not 画进游戏画面, or no window bound)');
    if (!this.on || !m) return;
    /* the engine closed its text window with the text: the reader does not keep the old page for a next one (text-place.js turnOver) */
    if (m.type === 'hookWindowShut') { this.why('shut', 'the game closed its text window'); this.send({ type: 'textPlaceOver' }); return; }
    /* engine position hooks (hookTextPos: line box in game-screen px) anchor lines that come without device positions */
    if (m.type === 'hookTextPos') { const k = m.sw > 0 && this.client[0] ? this.client[0] / m.sw : 1, ky = m.sh > 0 && this.client[1] ? this.client[1] / m.sh : k; if ([m.x0, m.y0, m.x1, m.size].every(Number.isFinite) && m.size > 0) this.anchor({ x: m.x0 * k, y: m.y0 * ky, size: m.size * ky, width: Math.max((m.x1 - m.x0) * k, m.size * ky * 16) }); return; }
    if (m.type === 'hookOptionRow') return this.optionRow(m);
    if (m.type === 'hookCharRects') {
      if (m.engine === 'gpu' && m.hidden !== true && this.ownsEngineRows()) return;
      if (m.engine !== 'gpu' && m.engine !== 'layout') this.engineSeen = true; /* an engine reports this game's lines with their places (krkr, renpy, …) */
      const chars = [...String(m.text || '')].map(c => c === '\u001f' ? '\n' : c), flat = [];
      for (const c of chars) if (c !== '\n' && c !== '\r') flat.push(c);
      const rects = rectsToClient(m, this.client[0], this.client[1]);
      const id = String(m.engine || 'path') + ':' + (Number(m.line) || 0);
      const text = flat.join('');
      if (m.typing === true) {
        // Some engines know the whole sentence before its last glyph is
        // printed. An active page owns the reader even between two lines.
        // Let it reveal just the reported cells, without claiming a new source.
        // One that knows only what it has typed so far (draw.engineBody, KiriKiri's #typed, AliceSoft's window) grows its row of the page the same way.
        // AliceSoft's observer says of each character whether it kept it off the screen, on the read route too: no stream is written back there.
        const hiding = this.hiding || m.engine === 'alicesoft';
        if (hiding && m.hidden === true && rects.length && this.profile?.page?.engineRows === true &&
            (rects.length < flat.length || rects.length === flat.length && (this.profile.draw?.engineBody === true || m.engine === 'krkr' || m.engine === 'alicesoft' ||
              /* 2026-12-25 (YU-RIS, cloud run): its page took a sentence only once it was typed out, up to 0.5 s after its first character */ m.engine === 'yuris' && this.profile.page.rowsAsTyped === true))) {
          const cells = OverlayPlacement.sane(rects, this.client), emBox = require('./text-paths.cjs').emBox(m);
          const whole = this.profile.page.rowsAsTyped === true && this.typedWhole(text);
          if (cells && cells.every(Boolean)) this.rows({ id, text, rects: cells, ...(whole && { whole }), canvas: m.reproject && m, ...(emBox ? { emBox } : {}), ...(m.inks && { inks: m.inks }), ...(m.color && { color: m.color, ...(m.look && { look: m.look }) }) });
          return;
        }
        const cells = hiding && m.hidden === true && text && flat.length === rects.length && OverlayPlacement.sane(rects, this.client);
        if (cells && cells.every(Boolean)) this.send({ type: 'textPlace', typing: true, id, text, rects: cells, client: this.client.slice(), ...(m.color && { color: m.color, ...(m.look && { look: m.look }) }) });
        return;
      }
      const blankStream = this.profile.placement?.drawWhileBlanking === true;
      const readerDraw = m.engine === 'krkr' && blankStream;
      const style = { ...(readerDraw && text ? { sourceToken: require('./island-source.js').token(text) } : {}),
        ...(m.color ? { color: m.color } : {}), ...(m.color && (m.look || gpuInk(m)) ? { look: m.look || gpuInk(m) } : {}), ...(typeof m.read === 'boolean' ? { read: m.read } : {}), ...(require('./text-paths.cjs').emBox(m) ? { emBox: require('./text-paths.cjs').emBox(m) } : {}),
        ...(m.inks ? { inks: m.inks } : {}),
        /* the line stands in columns (ToMe_CHARS dir=v): the reader sets it top to bottom on the same boxes */
        ...(m.vertical === true ? { vertical: true } : {}) };
      /* 2026-11-21 (ファタモルガーナの館, owner's recording 02:57Z: the line just read came back in white for 0.7 s after each click): an
         engine that reports its cleared line (KiriKiri MessageLayer.clear, page.reportClear in the game's diff) sends it once more,
         empty and not hidden. The game's page is gone: the reader never draws it again from its boxes. The line stays the placement's
         last line (the next one is typed where it was) */
      if (m.hidden !== true && !flat.length && !rects.length && m.engine !== 'gpu') {
        if (readerDraw && (this.nativeEmbed?.id === id || this.current?.id === id && this.current.fallback)) {
          const cleared = this.nativeEmbed?.id === id ? this.nativeEmbed.text : this.current.text;
          if (this.nativeEmbed?.id === id) this.nativeEmbed = null;
          if (this.current && this.current.id !== id) return;
          this.current = null;
          this.visibleKey = '';
          this.send({ type: 'textPlace', clearedFallback: true, text: cleared });
          return;
        }
        // An engine page already knows the full sentence during typing.
        // Retire it before the empty page, even when no line was committed.
        /* a page of lines the game draws itself (below) has no placed line; it goes with its rows */
        if (this.current?.id !== id && this.rowPage?.some(r => r.id === id && r.nativeCells)) { this.visibleKey = ''; this.rowsCleared(id); return; }
        /* typed and cleared before it ever stood still (Rance 1's start: its speed test stayed on the screen for ten seconds): there is only the row */
        const last = this.ownsEngineRows() && this.rowPage?.at(-1), pageRow = last && (m.retire === true || last.id === id && this.current?.id !== id) ? last : null;
        const retiring = pageRow || this.current;
        if (retiring?.id === id && !retiring.fallback && this.goneId !== id) {
          this.goneId = id; this.clears = this.emptied = true;
          this.goneIds.set(id, { text: String(retiring.text || '').replace(/\s/g, ''), at: Date.now() }); if (this.goneIds.size > 256) this.goneIds.delete(this.goneIds.keys().next().value);
          /* 2026-12-25 (a LightVN game, a save list opened over the line): the picture asked for this line came 3 s after it had gone, and what stood in it was
             taken for things written under the line: the next lines there had their translation up on the name, with a free row under them */
          if (this.looking) { clearTimeout(this.lookTimer); this.looking = ''; }
          this.left = { id, at: [retiring, ...(this.rowPage || [])].map(row => OverlayPlacement.start(row.rects)).filter(Boolean) /* a page of several sentences: any of their places */, client: this.client.join('x') };
          this.why('gone:' + id, 'gone: line ' + (Number(m.line) || 0) + ' cleared by the game');
          // A closed window can keep the exact same reader sentence until
          // it is opened again. Retire its hit targets as well as the boxes.
          this.send({ type: 'textPlace', gone: true, text: retiring.text,
            ...(m.retire === true && !pageRow && { clearedFallback: true }), ...(retiring.currentOnly && { currentOnly: true }) });
          this.rowsCleared(id);
        }
        /* a line the game drew itself is gone from its window: what the reader wrote beside it (readings, the translation) goes with it.
           An empty page of rows from before the hide went off would keep the line model from saying so */
        if (m.gameDrawn === true && this.gameLine?.id === id) {
          const { text: gone } = this.gameLine; this.gameLine = null; this.visibleKey = '';
          this.why('gone:' + id, 'gone: line ' + (Number(m.line) || 0) + ', drawn by the game, cleared by it');
          this.rowsUnpage();
          this.send({ type: 'textPlace', clearedFallback: true, text: gone });
        }
        return;
      }
      // At handoff the first line drawn by the game follows a retired
      // placement. It needs no rectangles. Keep the reader's Japanese out
      // while that exact line is already visible, even after hide went off.
      if (m.restored === true && !m.hidden && text && !rects.length) {
        if (this.current && this.current.id !== this.goneId) return;
        this.send({ type: 'textPlace', visible: true, hiding: true, text });
        return;
      }
      if (rects.length !== flat.length) { this.why('count:' + m.line + ':' + rects.length, 'rejected: line ' + (Number(m.line) || 0) + ' has ' + rects.length + ' boxes for ' + flat.length + ' characters'); return; } // one rect per character is the protocol; anything else is not placeable
      if (readerDraw && this.nativeEmbed && (this.nativeEmbed.id !== id || m.hidden || this.nativeEmbed.text !== text || m.emb === 0)) this.nativeEmbed = null;
      // A late colour sample can follow emb=2 on the same draw. It does not transfer the line back to the reader.
      if (readerDraw && !m.hidden && (m.emb || this.nativeEmbed?.id === id)) {
        const embedded = m.emb || this.nativeEmbed.embedded;
        this.clear();
        this.nativeEmbed = { id, text, embedded };
        const key = id + '|' + text + '|emb' + embedded;
        if (key !== this.visibleKey) this.send({ type: 'textPlace', visible: true, hiding: this.hiding, text, embedded });
        this.visibleKey = key;
        return;
      }
      /* 2026-11-15 (沙耶の唄: MeguLit's Japanese drawn a few px off the game's own, unhidden line): the source says the game
         draws this line itself (not hidden yet, or never). The reader must not put its Japanese over it: it gets a
         `visible` note for this text and shows only the translation until the line is placed. */
      /* 2026-11-16 (1.4.16 live, user: 切一次屏之后文字层就不见了 再点一下才出来): after a focus change the game repaints the line it
         already showed hidden from its cached glyphs, and the repaint reports it as not hidden. That is the same line,
         still hidden on screen: it stays placed. */
      if (m.hidden !== true && m.engine !== 'gpu' && this.current && !this.current.fallback && this.current.id === id && this.current.text === text) {
        if (readerDraw && (m.color || typeof m.read === 'boolean')) this.emitLine({ ...this.current, ...style });
        return;
      } /* GPU hiding is decided per frame: there, not hidden is the game showing it */
      /* incr9 2026-11-21 (owner, 千恋＊万花 lines 100001..: 「お客さん」 drawn by nobody): the bridge blanks this stream's glyphs, so a line the
         engine reports unhidden is not on screen: the reader draws its Japanese where the last line was; a hidden glyph later only places it */
      if (m.hidden !== true && m.engine !== 'gpu' && blankStream && this.blanking()) {
        this.why('sblank:' + id, 'fallback: line ' + (Number(m.line) || 0) + ' reported unhidden while the glyph layer blanks the stream (the reader draws it)');
        // TextRender's boxes are still usable while the glyph layer owns hiding. Keep fallback ownership so
        // these records never create an orphan line or count as engine hide proof.
        const boxes = readerDraw && !this.profile.draw?.embed && OverlayPlacement.sane(rects, this.client);
        return this.emitLine({ id, engine: m.engine || 'engine', text, fallback: true, client: this.client.slice(), ...(boxes ? { rects: boxes } : {}), ...style });
      }
      if (m.engine === 'littlecheese') {
        const cells = OverlayPlacement.sane(rects, this.client);
        const nativeCells = m.hidden ? null : m.nativeCells || flat.map(() => true);
        if (m.hidden || m.nativeCells) {
          this.engineHidden = true;
          this.emitLine({ id, engine: m.engine, text, rects, client: this.client.slice(), ...(nativeCells ? { nativeCells } : {}) });
        }
        this.rows({ id, text, rects: cells, nativeCells, bitmapPage: m.bitmapPage }, true);
        return;
      }
      /* a sentence above the newest one on a page the GPU layer follows (native/gpuhide/GlyphPageAdds.h): it stands on the page and is never the line */
      if (m.page && m.old === true) { const cells = m.hidden === true && OverlayPlacement.sane(rects, this.client); if (cells) this.rows({ id, text, rects: cells, page: m.page, ...(style.color ? { color: style.color, look: style.look } : {}), ...(m.solid > 0 ? { solid: m.solid } : {}), ...(style.emBox ? { emBox: style.emBox } : {}) }); return; }
      if (m.engine === 'gpu' && this.gpuPaged && (!m.page || m.hidden !== true)) { this.gpuPaged = false; this.rowPage = []; this.rowsUnpage(); }
      if (m.hidden !== true) { this.why('shown:' + id, 'not placed: line ' + (Number(m.line) || 0) + ' is drawn by the game itself (hidden=0)'); if (this.current?.id === id) this.clear(); const vis = flat.join(''); this.gameLine = vis ? { id, text: vis } : null; const vkey = vis + (m.emb ? '|emb' + m.emb : ''); if (vis && vkey !== this.visibleKey) { this.visibleKey = vkey; this.gameBoxKey = ''; this.send({ type: 'textPlace', visible: true, text: vis, ...(this.hiding === true ? { hiding: true } : {}), ...(m.emb === 1 || m.emb === 2 ? { embedded: m.emb } : {}) }); }
        /* 隐藏游戏原文 off: both lines may be read, side by side. Where the game's stands is told, so that the reader's never lies on it */
        const own = !this.hiding && OverlayPlacement.sane(rects, this.client);
        const boxKey = own ? JSON.stringify([vis, own, this.client]) : '';
        if (own && boxKey !== this.gameBoxKey) { this.gameBoxKey = boxKey; this.send({ type: 'textPlaceGame', text: vis, rects: own, client: this.client.slice() }); }
        /* 2026-12-24 (装甲悪鬼村正, 隐藏游戏原文 off): a page of columns the game draws itself. The reader's own box lay across the columns with its
           translation; told where they stand, it sets the translation in a column beside them, as beside a bitmap the game keeps (littlecheese) */
        /* the same for one line the game keeps while the rest is hidden (素晴らしき日々 after the skip key): from the reader's own box the translation
           lay across the game's buttons */
        if (m.vertical === true || m.beside === true) this.rows({ id, text, rects: OverlayPlacement.sane(rects, this.client), nativeCells: flat.map(() => true), canvas: m, ...(m.vertical === true && { vertical: true }) }, true);
        return; }
      if (m.engine === 'gpu') { this.gpuHiding = Date.now(); this.gpuSilent = false; }
      else if (m.engine !== 'layout') this.engineHidden = true;
      /* 2026-12-23 source.engineLines: the engine follows its sentences on screen, so one it reports hidden again after it was gone is back
         (the player closed the game menu) and is placed anew, also on exactly the same boxes.
         2026-12-25 every engine (cloud runs of RPG Maker MV, Unity: a page of the game's own over the line, closed, then another one): a line the
         game cleared and reports hidden again with its boxes is on its page again. Kept as gone, it was not placed again after the first page,
         and the next clear (a save page opening) was taken for one already done: MeguLit's line stayed over that page */
      if (id === this.goneId) { this.goneId = ''; this.lastKey = ''; }
      this.goneIds.delete(id);
      this.visibleKey = ''; this.why('placed:' + id + ':' + rects.length, 'placed: line ' + (Number(m.line) || 0) + ', ' + rects.length + ' characters, first box ' + (rects[0] ? [].concat(rects[0]).map(v => Math.round(Number(v) || 0)).join(',') : '-') + ' in client ' + this.client.join('x'));
      this.emitLine({ id, engine: m.engine, text, rects, client: this.client.slice(), ...(m.currentOnly === true && { currentOnly: true }), ...(m.approx === true && { approx: true }), ...(m.listed === true && { listed: true }), ...(edges(m, this.client).over > 0 && { over: edges(m, this.client).over }), ...style });
      if (m.nameRow && Array.isArray(m.nameRow.rects))
        this.rows({ id: id + '.name', text: m.nameRow.text, rects: rectsToClient({ ...m, rects: m.nameRow.rects }, this.client[0], this.client[1]) });
      if (m.page && this.current && !this.current.fallback && this.current.id === id) this.rows({ id, text, rects: this.current.rects, page: m.page, ...(this.lineColors() ? { color: style.color, look: style.look } : {}), ...(style.emBox ? { emBox: style.emBox } : {}) });
      if (m.engine !== 'gpu') this.rows({ id, text, rects: this.current && !this.current.fallback && this.current.id === id ? this.current.rects : null, /* N2System reports a paragraph once, however long it stays: its page follows the window to full screen */canvas: (m.reproject || m.engine === 'n2system') && m, vertical: m.vertical === true, ...(this.lineColors() ? { color: style.color, look: style.look } : {}), ...(style.emBox ? { emBox: style.emBox } : {}), ...(m.inks ? { inks: m.inks } : {}),
        ...edges(m, this.client) });
    }
  }
  /* 2026-11-21 (owner, ファタモルガーナの館 two-row page: the line above went undrawn once the reader moved on, the new one sat on the first
     row): with page.engineRows the engine's lines make a page. A line joins it when the game has not cleared the page since (the
     engine's clear report, page.reportClear) and its top is below every row already on it; otherwise it starts a new page. The page
     goes to the reader as textPlacePage: every line on its own boxes, the earlier ones as old lines (ruby, lookups, the line colour) */
  rows(l, retainedBitmap = false) {
    /* the layer that reports the line also says which page it stands on: its sentences are one page whatever the profile says about rows */
    const told = l && l.page > 0, mode = told || retainedBitmap || require('./profiles/index.cjs').get(this.profile, 'page.engineRows', false); if (told) this.gpuPaged = true;
    if (mode === false || !l || !Array.isArray(l.rects) || !l.rects.length) return;
    const ok = r => Array.isArray(r) && r.length >= 4, rs = l.rects.filter(ok); if (!rs.length) return;
    const top = Math.min(...rs.map(r => r[1])), P = this.rowPage || (this.rowPage = []);
    if (l.vertical !== true && this.client[0] > 0) { const right = Math.max(...rs.map(r => r[0] + r[2])) / this.client[0], E = this.rowEnds || (this.rowEnds = new Map());
      E.delete(l.id); E.set(l.id, right); if (E.size > 60) E.delete(E.keys().next().value); }
    const bitmap = told || retainedBitmap && Number.isSafeInteger(l.bitmapPage), pageOf = told ? 'gpu:' + l.page : l.bitmapPage;
    if (bitmap && this.bitmapPage !== pageOf) { P.length = 0; this.bitmapPage = pageOf; }
    const entry = { id: l.id, text: l.text, rects: l.rects, ...(l.nativeCells ? { nativeCells: l.nativeCells } : {}), ...(l.canvas && { canvas: l.canvas }), ...(l.vertical === true && { vertical: true }), ...(l.emBox > 0 && { emBox: l.emBox }), ...(l.over > 0 && { over: l.over }), ...(l.foot > 0 && { foot: l.foot }), ...(l.side > 0 && { side: l.side }), ...(l.solid > 0 && { solid: l.solid }) };
    const at = P.findIndex(x => x.id === l.id), ink = l.color ? l : P[at];
    if (ink?.color) { entry.color = ink.color; if (ink.look) entry.look = ink.look; } /* said while the row is typed; the whole row is still in it */
    if (l.inks) entry.inks = l.inks;
    if (l.whole) entry.whole = l.whole; /* the sentence the row will be (HookNative.typedWhole): its readings come with its characters */
    if (at >= 0) P[at] = entry;
    else { const bottom = P.length ? Math.max(...P.flatMap(x => x.rects.filter(ok).map(r => r[1] + r[3]))) : -Infinity;
      /* page.rowContinues: a click wait inside a row (KAG [l]) ends one line and the next one goes on in the same row, right of it: its
         first character sits on the page's last row past that row's end, and nothing of it is above that row. */
      const last = P[P.length - 1]?.rects.filter(ok).at(-1), first = rs[0];
      const goesOn = require('./profiles/index.cjs').get(this.profile, 'page.rowContinues', false) === true, follows = !!last && goesOn && Math.abs(first[1] - last[1]) <= last[3] / 4 && first[0] >= last[0] + last[2] / 2 && top >= last[1] - last[3] / 4;
      /* a glyph's box can be higher than the page's row step (an outline, a shadow: 素晴らしき日々 51 px on rows 45 px apart) */
      const below = top >= bottom - 2 || !!last && goesOn && top >= last[1] + last[3] / 2;
      /* a page of columns (vertical lines) grows to the left: the next line starts left of every column already on it */
      const columns = l.vertical === true && P.length > 0 && P.every(x => x.vertical === true);
      const leftOf = columns && Math.max(...rs.map(r => r[0] + r[2])) <= Math.min(...P.flatMap(x => x.rects.filter(ok).map(r => r[0]))) + 2;
      if (P.length && (bitmap || (columns ? leftOf : follows || below))) this.why('rows:' + l.id, 'page: ' + l.id + ' goes on the page under ' + P[P.length - 1].id + ' (no clear since, ' + (columns ? 'starts left of its columns)' : follows ? 'goes on in its last row)' : 'starts below its rows)'));
      else { if (P.length) this.why('rows:' + l.id, 'page: ' + l.id + ' starts a new page (' + (columns ? 'not left of the page' : below ? 'cleared' : 'not below the page') + ')'); P.length = 0; }
      P.push(entry); if (P.length > (goesOn || told ? 48 : 12)) P.shift(); }
    if (mode === true || P.length >= 2) {
      this.rowsPaged = true;
      const armed = !retainedBitmap || P.some(row => !row.nativeCells || row.nativeCells.some(cell => !cell));
      this.page({ awake: true, armed, sw: this.client[0], sh: this.client[1], lines: P }, { engineRows: mode === true, retainedBitmap, ownRows: told });
    } else this.rowsUnpage();
  }
  /* 2026-12-25 (KiriKiri live: 「…上げられた。人々／は砂や…」 went to the translator as two). Which rows of a line the window's width ended: how
     far the other lines reach says where the window ends, and a row that had no room for two more characters was full, however few of its
     characters are this line's. One boolean a break; null: no other line has shown the width yet, or the line is not on the page */
  wraps(text) {
    const flat = s => String(s ?? '').replace(/\s/g, ''), entry = (this.rowPage || []).find(l => flat(l.text) === flat(text));
    if (!entry || entry.vertical === true || !(this.client[0] > 0)) return null;
    const edge = Math.max(0, ...[...this.rowEnds || []].filter(([id]) => id !== entry.id).map(([, right]) => right)) * this.client[0];
    if (!(edge >= this.client[0] * .4)) return null;
    const rows = String(text).split(/\r?\n/).map(r => [...flat(r)].length), out = []; let at = 0;
    if (rows.reduce((a, b) => a + b, 0) !== entry.rects.length) return null;
    for (let i = 0; i < rows.length - 1; i++) { at += rows[i]; const last = entry.rects[at - 1], next = entry.rects[at];
      if (!rows[i] || !rows[i + 1] || !Array.isArray(last) || !Array.isArray(next)) { out.push(false); continue; }
      out.push(last[0] + last[2] + next[2] * 2 >= edge); }
    return out;
  }
  /* page.lineWithoutWait: an option the game draws itself (KAG [link]) under the sentence of a page of engine rows. It is a row of the page
     with nothing for the reader to draw: the translation keeps off it (page.engineRowsFit). An empty record: the layer's options are gone */
  optionRow(m) {
    if (!this.rowsPaged || !this.rowPage?.length) return;
    const id = 'option:' + String(m.id || ''), P = this.rowPage;
    const rects = m.text ? OverlayPlacement.sane(rectsToClient(m, this.client[0], this.client[1]), this.client) : null;
    if (rects) {
      const row = { id, text: String(m.text).replace(/[\r\n\u001f]/g, ''), rects, nativeCells: rects.map(() => true), canvas: m }, at = P.findIndex(l => l.id === id);
      if (at >= 0) P[at] = row; else P.push(row);
    } else this.rowPage = P.filter(l => !String(l.id).startsWith(id));
    this.page({ awake: true, armed: true, sw: this.client[0], sh: this.client[1], lines: this.rowPage }, { engineRows: true });
  }
  // Fit the original canvas again. Scaling already letterboxed client pixels
  // would stretch the page, and emitting another source line would replay it.
  reprojectRows() {
    const [sw, sh] = this.client;
    const rows = this.rowPage.map(row => ({ ...row, ...edges(row.canvas, this.client), rects: OverlayPlacement.sane(rectsToClient(row.canvas, sw, sh), this.client) }));
    if (rows.some(row => !row.rects || !row.rects.every(Boolean))) return;
    this.rowPage = rows;
    const active = rows.find(row => row.id === this.current?.id);
    if (active) {
      this.current = { ...this.current, rects: active.rects, client: this.client.slice() };
      this.lastKey = JSON.stringify(this.current);
    }
    this.page({ awake: true, armed: true, sw, sh, lines: rows }, { engineRows: true });
  }
  /* auto (null): back to the line model once the page holds one line again */
  rowsUnpage() { if (!this.rowsPaged) return; this.rowsPaged = false; this.pageKey = ''; this.send({ type: 'textPlacePage', lines: null }); }
  /* 2026-12-25 (an Artemis sentence the engine side could not read whole): the engine cleared its page and reported no place for the next
     sentence, whose original was blanked all the same. An empty page tells the reader that the game draws the sentence itself: the
     translation stood there alone. A line that is not on the screen and has no place UNPLACED_MS after it came goes by the line model, which
     draws it where the last one stood; a place that comes later still takes it. */
  lineCame(text) {
    if (text && !this.engineSeen) this.lookAtWindow(text);
    clearTimeout(this.unplacedTimer);
    const waits = () => this.on && this.ownsEngineRows() && !this.rowPage?.length;
    if (!text || !waits() || require('./profiles/index.cjs').get(this.profile, 'placement.unplacedKeepsSize', false) !== true) return;
    this.unplacedTimer = setTimeout(() => {
      if (!waits() || !this.replaced(text)) return;
      /* a skip gives the line after the engine has shown it and cleared it again: it had its place, and it is gone (徒花異譚（徒花异谭）: over the movie) */
      const flat = String(text).replace(/\s/g, '');
      if ([...this.goneIds.values()].some(g => g.text && flat.endsWith(g.text) && Date.now() - g.at < UNPLACED_MS + 2000)) return;
      this.why('unplaced:' + text, 'fallback: the original of this line is hidden and the engine gave it no place (the reader draws it where the last line stood)');
      this.rowsUnpage();
    }, UNPLACED_MS);
    this.unplacedTimer.unref?.();
  }
  engineAlone() { return require('./profiles/index.cjs').get(this.profile, 'hide.engineAlone', false) === true; }
  /* what the engine itself says about the line's place (core/immersion.cjs): true = it stands on the page, false = the engine cleared it,
     null = this engine does not say. draw.engineBody: the observer that leaves the line undrawn says when its page is cleared (クダンノフォークロア, cloud run
     2026-12-24: the wait mark is a turning diamond, lost whenever it is seen from its side; the reader went away and nobody drew the line) */
  enginePage() {
    /* the GPU layer hides the sentences of a page and says when their text is gone (its box); until then they stand. The last sentence of a
       page waits with another mark than the ones before it, and the reader left a page the game still showed (2026-12-25) */
    if (this.current?.engine === 'gpu' && this.gpuPaged && this.rowPage?.length) return true;
    /* a web page that owns its line (source.textPath) says when it clears it. A sentence that waits for a click in its middle keeps no mark
       while the game goes on after that click, and the reader left it for a second (2026-12-25, TyranoScript) */
    if (this.clears === true && ['web', 'rpgm'].includes(this.current?.engine) && this.current.id !== this.goneId && require('./profiles/index.cjs').get(this.profile, 'source.textPath', false) === true) return true;
    /* AliceSoft's observer follows every character of the message until its part is gone (ランス03（兰斯03）: a sentence cleared as the player
       began to skip stood on the dungeon map two seconds after the key was let go) */
    if (this.clears === true && this.current?.engine === 'alicesoft') return this.current.id !== this.goneId;
    if (!this.current || this.current.engine === 'gpu' || !this.engineSeen || !this.engineAlone() && !require('./engine-body.cjs').asked(this.profile) ||
      require('./profiles/index.cjs').get(this.profile, 'page.reportClear', false) !== true) return null;
    return this.current.id !== this.goneId;
  }
  /* when the line of an engine that never says that one left was put on its page (ms), 0 for none and for an engine that does say */
  placedAlone() {
    const line = this.current;
    return line && !line.fallback && this.engineSeen === true && this.clears !== true && line.id !== this.goneId && line.id === this.placedId &&
      require('./profiles/index.cjs').get(this.profile, 'page.reportClear', false) !== true ? this.placedAt : 0;
  }
  /* the line is on the game's page now: the engine says so, or it has cleared lines in this game and not this one */
  lineOnPage() {
    return this.enginePage() === true || this.clears === true && !!this.current && !this.current.fallback && this.engineSeen === true && this.current.id !== this.goneId;
  }
  /* the engine itself has put this sentence in its text window and has not cleared it (core/immersion.cjs) */
  placedText(text) {
    const line = this.standingLine(), flat = s => String(s || '').replace(/\s+/g, '');
    return !!line && !!flat(text) && flat(line.text) === flat(text);
  }
  /* the engine laid this sentence out on a new page after `at` (ms). One it only draws again over and over, as KiriKiri does under its title screen, stands on the page it was on */
  putSince(text, at) { return at > 0 && this.pageAt >= at && this.placedText(text); }
  /* the line the engine itself put in its text window last, unless it has said that it cleared it; null: none */
  standingLine() {
    const line = this.current;
    return this.engineSeen === true && line && !line.fallback && line.engine !== 'gpu' && line.id !== this.goneId ? line : null;
  }
  static start(rects) { const r = (rects || []).find(r => r?.[2] > 0 && r[3] > 0); return r ? [r[0], r[1]] : null; }
  /* the game cleared its sentence and put this one where that one began: its message box turned to it. The rows of a backlog stand elsewhere */
  turnedTo(text) {
    const was = this.left, now = this.current;
    if (!was?.at.length || !now || now.fallback || now.id === was.id || now.id === this.goneId || was.client !== this.client.join('x')) return false;
    const at = OverlayPlacement.start(now.rects), flat = s => String(s || '').replace(/\s+/g, '');
    return !!at && was.at.some(p => Math.abs(at[0] - p[0]) <= 2 && Math.abs(at[1] - p[1]) <= 2) && flat(now.text) === flat(text);
  }
  /* a box, in parts of the window, lies on the text of the page or on the two rows under it, where the translation is */
  textUnder(box) {
    const [w, h] = this.client, rects = [...(this.rowPage || []).flatMap(row => row.rects || []), ...(this.current?.rects || [])].filter(r => r?.[2] > 0 && r[3] > 0);
    if (!rects.length || !(w > 0 && h > 0)) return false;
    const [x, y, bw, bh] = [box[0] * w, box[1] * h, box[2] * w, box[3] * h];
    return rects.some(r => r[0] < x + bw && r[0] + r[2] > x && r[1] < y + bh && r[1] + 3 * r[3] > y);
  }
  ownsEngineRows() {
    return this.rowsPaged === true && require('./profiles/index.cjs').get(this.profile, 'page.engineRows', false) === true;
  }
  /* the skip key goes down: the GPU layer lets go at once and the game draws its text itself again, page after page. The page it told before
     is over; it came back over the game's own text when the key was let go (2026-12-25) */
  skipped() { if (!this.gpuPaged || !this.rowPage?.length) return; this.rowPage = []; this.page({ awake: true, armed: true, sw: this.client[0], sh: this.client[1], lines: [] }, { engineRows: true }); }
  rowsCleared(id) { if (!this.rowPage || !this.rowPage.length) return; this.why('rowsgone:' + id, 'page: cleared by the game with ' + id + ', its ' + this.rowPage.length + ' row(s) go'); this.rowPage = [];
    if (require('./profiles/index.cjs').get(this.profile, 'page.engineRows', null) === true) this.page({ awake: true, armed: true, sw: this.client[0], sh: this.client[1], lines: [] }, { engineRows: true }); else this.rowsUnpage(); }
  scriptRow(text, layout, sequence, frame) {
    // The window bridge publishes its first positioned layout when the reader becomes
    // visible. Before that, report the script's reference space; mapper scales it
    // when the real client arrives, including a bind that started in the background.
    const client = this.client[0] && this.client[1] ? this.client : [1280, 720];
    const rects = this.on && layout?.grid(text, client);
    if (!rects) { this.endScriptRow(); return; }
    const key = sequence + '|' + text;
    if (this.scriptLine?.key === key) return;
    const previous = this.scriptLine;
    clearTimeout(previous?.timer);
    const page = layout.page?.(text), start = layout.row?.(text);
    const samePage = page != null && previous?.page === page && start >= previous.start;
    const history = samePage ? previous.records.filter(r => layout.row(r.text) < start) : [];
    const record = {text: text.replace(/[\r\n]/g, ''), ink: rects.map(() => true)};
    const row = this.scriptLine = {key, page, start, records: [...history, record]};
    const publish = () => {
      const previousCells = [];
      for (const r of history) {
        const boxes = layout.grid(r.text, client);
        if (boxes) [...r.text].forEach((ch, i) => { if (!r.ink[i] && ch.trim()) previousCells.push([ch, boxes[i]]); });
      }
      const line = {type:'textPlace', id:'systemnnn-row', text:record.text, rects, nativeCells:record.ink, previousCells, frameLayout:row.frameLayout, client:client.slice()};
      const signature = JSON.stringify(line);
      if (this.current && this.lastKey === signature) return;
      this.current = line; this.lastKey = signature; this.send(line);
    };
    // Keep earlier missing cells on the same NVL page. The next stable native frame
    // may restore those glyphs from cache; each new source checks their ink again.
    if (this.client[0] && this.client[1]) publish();
    let attempts = 0;
    const sample = async () => {
      if (this.scriptLine !== row) return;
      let image;
      try { image = await frame?.(attempts > 0); } catch {}
      if (this.scriptLine !== row || !this.on) return;
      const size = image && [image.width, image.height];
      if (image?.clientOrigin?.length === 2) row.frameLayout = {clientX:image.clientOrigin[0], clientY:image.clientOrigin[1], clientWidth:image.width, clientHeight:image.height};
      let settled = true;
      for (const r of row.records) {
        const boxes = size && layout.grid(r.text, size);
        const ink = boxes && require('./sadistic-blood-layout.cjs').nativeInk(image, size, boxes);
        if (ink && r.sample && ink.every((v, i) => v === r.sample[i])) r.ink = ink;
        else settled = false;
        r.sample = ink;
      }
      if (row.frameLayout || this.client[0] && this.client[1]) publish();
      if (!settled && ++attempts < 4) row.timer = setTimeout(sample, 260);
    };
    if (frame) row.timer = setTimeout(sample, 220);
  }
  endScriptRow() {
    clearTimeout(this.scriptLine?.timer);
    this.scriptLine = null;
    if (this.current?.id === 'systemnnn-row') this.clear();
  }
  /* ① MeguLitFont blank mode (record spec 3): the current line's table (hook-native state.hookGlyphDots) with a cell
     origin per character. Spaces: c = client px, m<W>x<H> / t<W>x<H> = a surface of that size (scaled to the client),
     g / - = no device position (not placeable). A character the engine drew from its glyph cache has no record: it sits
     right after the previous placed one on the same row (advance), as long as a later character of the line was drawn. */
  glyph(table, scriptLayout, waited = false) {
    this.keptEnd();
    if (table && typeof table.text === 'string' && table.text && !this.on) this.why('goff:' + (Number(table.seq) || 0), 'off: glyph line ' + (Number(table.seq) || 0) + ' not placed (文字显示 is not 画进游戏画面, or no window bound)');
    if (!this.on || !table || typeof table.text !== 'string' || !table.text) return;
    if (this.scriptLine && scriptLayout?.isRedraw(table.text)) return;
    const chars = [...table.text], { rects, drawn: recorded, sizes } = this.rectsOf(table, ['d', 'c']);
    const id = 'glyph:' + (Number(table.seq) || 0);
    // A glyph fragment from the same draw can otherwise replace the native page's source.
    if (this.ownsEngineRows() || this.nativeEmbed?.text === table.text) return;
    // the GPU layer tells every sentence of the page with its places; a glyph line without any came first and took the page off the reader's rows for a moment
    if (this.gpuPaged && this.rowPage.length) return;
    // A glyph table can arrive after the GPU has placed the same line, with fragments from the previous box.
    if (this.current?.engine === 'gpu' && this.current.rects && this.current.text === table.text) return;
    /* laid out from the calibrated layout (core/layout-learn.cjs): the glyph layer of such a game has no screen position, its estimate
       or fallback of the same line would take the line off its place */
    if (this.current?.engine === 'layout' && this.current.rects && this.current.text.replace(/\s/g, '') === table.text.replace(/\s/g, '')) return;
    if (this.current?.sourceToken != null && this.current.rects && this.current.text === table.text) return;
    /* 2026-11-16 (死に逝く君、館に芽吹く憎悪, KiriKiri: 「間　側　法律　当　　ば　ほとんど　犯罪行」): an engine with a glyph
       cache rasterises a character once and reuses the bitmap, so a character an earlier line used has no record in
       this one. "Drawn" used to mean "has a record", and every reused character stayed out for good: the reader drew
       only the line's new characters, with holes. The game types in reading order, so a character before a drawn one
       has been drawn; the characters after the last record are let in once the line is complete (no new record for
       DoneAfter ms: a typing engine sends one every few tens of ms). */
    if (recorded.size) this.hideSeen = true;
    /* 2026-11-16 (QQ group, WHITE ALBUM: 「…そうなんだよなあ」 twice, MeguLit's a few px off the game's own): no character of
       any line has come back as hidden by the game, so nothing proves the game's line is gone. A guessed place (anchor
       estimate, locator) would put MeguLit's Japanese next to the game's own: the line goes out as `visible` instead
       (the reader keeps the translation and never draws its Japanese over the game's). Every engine. */
    /* 2026-11-20 (user, CHAOS;CHILD: 「对话框的字咋没了」): the GPU layer hides this game's lines (it placed one as hidden), so a line the
       glyph path never saw hidden is still not the game's own drawing: the reader draws its Japanese where the last line was */
    /* 2027-01-01 (Fate/stay night: the second sentence stood for half a second where the first had been, then went to its own row): a page the GPU
       layer follows (hide.gpuPageAdds) tells the sentence with its place once the game draws it, about 0.1 s after the glyphs. That is waited for; a
       sentence it says nothing of comes where the last one was, as before. One wait for nothing is enough: the sentences after it are not held up
       until the layer tells a place again */
    if (!this.hideSeen && this.gpuHiding && !waited && !this.gpuSilent && this.hiding && require('./profiles/index.cjs').get(this.profile, 'hide.gpuPageAdds', false) === true && Date.now() - this.gpuHiding < 30 * 60 * 1000) {
      if (this.gpuWait?.id === id) return;
      clearTimeout(this.gpuWait?.timer); this.why('gwait:' + id, 'glyph line ' + (Number(table.seq) || 0) + ' waits for its place from the GPU layer');
      const from = Date.now(), wait = this.gpuWait = { id, timer: setTimeout(() => { if (this.gpuWait !== wait || this.gpuHiding >= from) return; this.gpuSilent = true; if (this.on) this.glyph(table, scriptLayout, true); }, UNPLACED_MS) };
      wait.timer.unref?.(); return; }
    if (!this.hideSeen && this.gpuHiding && Date.now() - this.gpuHiding < 30 * 60 * 1000) { this.why('gfall:' + id, 'fallback: glyph line ' + (Number(table.seq) || 0) + ' unplaced while the GPU layer hides the game lines'); return this.emitLine({ id, engine: 'glyph', text: table.text, fallback: true, client: this.client.slice() }); }
    /* 2026-11-21 (owner, STEINS;GATE: 「每次校准才出来一下日文」): the write-back (embed) has replaced and verified the game's original, so a glyph line
       the glyph layer never saw hidden is not the game drawing the original: the reader keeps its Japanese (it was hidden as the game's own line
       on every line and came back only while a calibration switched the mode) */
    /* 2026-11-21 r29 (owner, 千恋＊万花: lines tripled, the place moving, the original flashing): only for a game whose lines no engine reports
       with places (STEINS;GATE/MAGES); a game with an engine path (KiriKiri) keeps the note and its hide timing as before */
    if (!this.hideSeen && !this.engineSeen && this.replaced(table.text)) { this.why('greplaced:' + id, 'not placed: glyph line ' + (Number(table.seq) || 0) + ' unhidden, but the write-back replaced the original (the reader draws it)'); if (this.current?.id === id) this.clear(); return; }
    /* 2026-11-21 (owner incr9, 千恋＊万花: glyph lines 7-25 arrived as "the game draws it itself" between the KiriKiri lines placed hidden at
       374,707): once an engine has placed one of this game's lines hidden, the engine's places are the source and the glyph path is only
       the fallback for games without one. An unhidden glyph line then sends no `visible` note that could keep the reader's Japanese away. */
    if (!this.hideSeen && this.engineHidden) { this.why('gengine:' + id, 'skipped: glyph line ' + (Number(table.seq) || 0) + ' (the engine path places the lines of this game)'); return; }
    /* incr9 2026-11-21 (owner, 千恋＊万花: 「お客さん」「……ぁ？」 every short line 'has no hidden glyph yet', the game drew nothing, the reader
       neither): with the bridge blanking the writable stream the line is hidden; the reader draws it, a late hidden glyph only places it */
    if (!this.hideSeen && require('./profiles/index.cjs').get(this.profile, 'placement.drawWhileBlanking', false) && this.blanking()) { this.why('gblank:' + id, 'fallback: glyph line ' + (Number(table.seq) || 0) + ' has no hidden glyph yet, but the glyph layer blanks the stream (the reader draws it)'); return this.emitLine({ id, engine: 'glyph', text: table.text, fallback: true, client: this.client.slice() }); }
    /* 2026-11-26 (オルフレール, KiriKiri without KAG: row 0.4, the reader drew only the Chinese): the bridge skips the game's DrawText at the
       source (drawSkipped on the selected stream), so the game never draws this line: the reader draws its Japanese. Any engine with a source skip */
    if (!this.hideSeen && this.skipping()) { this.why('gskip:' + id, 'fallback: glyph line ' + (Number(table.seq) || 0) + ' has no hidden glyph, but the bridge skips the game\'s own draw at the source (the reader draws it)'); return this.emitLine({ id, engine: 'glyph', text: table.text, fallback: true, client: this.client.slice() }); }
    if (!this.hideSeen) this.why('gshown:' + id, 'not placed: glyph line ' + (Number(table.seq) || 0) + ' has no hidden glyph yet (the game draws it itself)');
    if (!this.hideSeen) { const vis = chars.filter(c => !/\s/.test(c)).join(''); if (this.current?.id === id) this.clear(); const kept = this.kept() === true; if (vis && (vis !== this.visibleKey || kept && !this.keptSent)) { this.visibleKey = vis; this.keptSent = kept ? vis : ''; this.send({ type: 'textPlace', visible: true, text: vis, ...(this.hiding === true ? { hiding: true } : {}), ...(kept ? { kept: true } : {}) }); } return; }
    const typed = this.typed(table, chars.length, recorded), drawn = new Set(chars.map((c, i) => i).filter(i => i < typed));
    let first = -1, last = -1; for (let i = 0; i < rects.length; i++) if (rects[i]) { if (first < 0) first = i; last = i; }
    if (last >= 0) {
      for (let i = first + 1; i < typed; i++) if (!rects[i] && rects[i - 1]) { const p = rects[i - 1]; rects[i] = [p[0] + p[2], p[1], p[2], p[3]]; }
      for (let i = first - 1; i >= 0; i--) { const n = rects[i + 1]; rects[i] = [n[0] - n[2], n[1], n[2], n[3]]; }
      for (let i = typed; i < rects.length; i++) rects[i] = null;
      return this.emitLine({ id, engine: 'glyph', text: table.text, rects, client: this.client.slice() });
    }
    /* no device position at all (GetGlyphOutline engines: Siglus, AdvHD...): lay the line out from the anchor (the last
       exactly placed line of this game, or an outside locator: anchor()), one advance per character, wrapping at the
       anchor's width; only characters the game has drawn so far (typing). Without an anchor: fallback. */
    /* glyph-dots' locating marks learned this game's text position (core/glyph-locate-host.cjs) */
    if (this.offFrame) { this.why('gsurf:' + id + ':' + this.offFrame, 'glyph line ' + (Number(table.seq) || 0) + ' drawn on a surface that is not the frame (' + this.offFrame + ', client ' + this.client.join('x') + '): its boxes are no screen position, laid out from the anchor'); }
    const located = this.locator?.(table, typed);
    if (Array.isArray(located) && located.length === chars.length && located.some(Boolean)) return this.emitLine({ id, engine: 'glyph', text: table.text, rects: located, client: this.client.slice(), located: true });
    if (this.anchorBox) return this.emitLine({ id, engine: 'glyph', text: table.text, rects: this.estimate(chars, drawn, sizes), client: this.client.slice(), approx: true });
    this.why('gfall:' + id, 'not placed: glyph line ' + (Number(table.seq) || 0) + ' has no device position for its glyphs (' + rects.filter(Boolean).length + '/' + chars.length + ' with a place); the reader keeps its own box');
    this.emitLine({ id, engine: 'glyph', text: table.text, fallback: true, client: this.client.slice() });
  }
  /* how many characters of the line the game has drawn: up to the last one with a record, all of them once no record
     came for DoneAfter ms (the timer lays the line out again then) or the line has no record at all */
  typed(table, n, recorded) {
    const key = (Number(table.seq) || 0) + '|' + table.text, count = recorded.size, last = count ? Math.max(...recorded) + 1 : 0;
    clearTimeout(this.doneTimer); clearTimeout(this.unplacedTimer); clearTimeout(this.gpuWait?.timer); this.gpuWait = null;
    if (this.typing?.key !== key || this.typing.count !== count) this.typing = { key, count, done: false };
    if (!count || this.typing.done || last >= n) return n;
    this.doneTimer = setTimeout(() => { if (this.typing?.key !== key) return; this.typing.done = true; this.glyph(table); }, OverlayPlacement.DoneAfter);
    this.doneTimer.unref?.();
    return last;
  }
  /* one box per character of a glyph table (null = no record / no device position); kinds: record kinds that count */
  rectsOf(table, accept) {
    const chars = [...table.text], rects = new Array(chars.length).fill(null), kinds = new Array(chars.length).fill(''), [cw, ch] = this.client;
    this.offFrame = '';
    const drawn = new Set(), sizes = [];
    for (const d of Array.isArray(table.dots) ? table.dots : []) {
      if (!d || !accept.includes(d.k) || !(d.i >= 0 && d.i < chars.length)) continue;
      if (d.ch && d.ch !== chars[d.i]) continue;
      drawn.add(d.i); if (d.h > 0) sizes.push([d.h, d.a > 0 ? d.a : d.h, d.b > 0 ? d.b : 0]);
      if (!d.at || kinds[d.i] === accept[0]) continue; /* first kind-d record of an index wins (shadow / outline passes, redraws) */
      const sp = String(d.at.space || '');
      /* 2026-11-19 (素晴らしき日々, voiced 「」 lines at the top of the game): a memory surface stands for the screen only when it
         is the frame (the game's back buffer: the client's shape, any scale). Any other surface (a line or name sprite the
         game blits somewhere later) has its own origin: its boxes are no screen position, the line is laid out from the
         anchor of the last exactly placed line like an engine without device positions. */
      const scale = frameScale(sp, this.client);
      if (!scale) { if (cw > 0 && ch > 0 && /^[mt][1-9]\d*x[1-9]\d*$/.test(sp)) this.offFrame = sp; continue; }
      const [kx, ky] = scale;
      const hgt = d.h > 0 ? d.h : 0, adv = d.a > 0 ? d.a : hgt;
      if (!hgt) continue;
      rects[d.i] = [d.at.x * kx, d.at.y * ky, adv * kx, hgt * ky]; kinds[d.i] = d.k;
    }
    return { rects, drawn, sizes };
  }
  /* ① extra lines (glyph-dots records 4, hook-native state.hookGlyphExtras): name plate (kind n) and choices (kind o),
     blanked by the game like the line. Placed only when every character has a box (no guessing: a wrong name or option
     is worse than the game's blank); the reader draws them click-through, so a click on an option reaches the game's
     own (blank) button. */
  extras(all) {
    /* 2026-12-21 retest (沙耶の唄): a backlog page the engine hides (kind b) is drawn by the reader even when this placement is
       off (a paged engine lays its dialogue out in island-page.js); names and choices stay with the placement. */
    this.extraRows = all;
    if (!this.on) {
      all = Object.values(all || {}).filter(t => t?.kind === 'b' && Array.isArray(t.rects));
      if (!all.length && !this.readerHistory) return;
    }
    this.readerHistory = !this.on && all.length > 0;
    this.centeredRows = Object.values(all || {}).some(t => t?.center) ? all : null;
    const items = [];
    for (const t of Object.values(all || {}).sort((p, q) => p.id - q.id)) {
      /* kind b: a row of the game's backlog page the engine left undrawn (placed on the engine's canvas only) */
      if (!t || typeof t.text !== 'string' || !t.text || !(t.kind === 'n' || t.kind === 'o' || t.kind === 'b' && Array.isArray(t.rects))) continue;
      /* a text the engine placed on its own canvas (hook-native glyphExtra 'placed'): the canvas keeps its shape inside the client */
      const { rects } = Array.isArray(t.rects) ? { rects: OverlayPlacement.fromCanvas(t.rects, t.canvas, this.client, t.center) } : this.rectsOf(t, [t.kind]);
      const ok = rects.length > 0 && rects.every(Boolean) && OverlayPlacement.sane(rects, this.client);
      if (ok && ok.every(Boolean)) items.push({ id: t.id, kind: t.kind, text: t.text, rects: ok, ...(t.game === true && { game: true }), ...(t.cropTop ? { cropTop: t.cropTop } : {}), ...(t.accent ? { accent: t.accent } : {}), ...(t.emBox > 0 ? { emBox: t.emBox } : {}), ...(OverlayPlacement.ownRow(t, this.client) || {}) });
    }
    const key = this.centeredRows ? JSON.stringify([this.client, items]) : JSON.stringify(items);
    if (key === this.extraKey) return; this.extraKey = key;
    this.send({ type: 'textPlaceExtra', items, client: this.client.slice() });
    /* the choices' boxes also feed the reader's choice overlay (ruby + translation under each option) in place of the
       OCR locate, which finds nothing once the options are blank */
    const options = items.filter(i => i.kind === 'o');
    this.choicesPlaced = options.length > 0;
    if (options.length || this.choiceSent) {
      this.choiceSent = options.length > 0;
      this.send({ type: 'placeChoiceBoxes', sw: this.client[0], sh: this.client[1], items: options.map(i => { const r = i.rects; return { text: i.text, x0: Math.round(Math.min(...r.map(v => v[0]))), y0: Math.round(Math.min(...r.map(v => v[1]))), x1: Math.round(Math.max(...r.map(v => v[0] + v[2]))), y1: Math.round(Math.max(...r.map(v => v[1] + v[3]))), ...(i.row ? { row: i.row } : {}) }; }) });
    }
  }
  /* an option's own box (web-ui-text entry: box in the page's pixels) in client px, [x0, y0, x1, y1]: the room the reader's ruby and
     translation of that option may take (core choice overlay); null when the engine did not say */
  static ownRow(t, client) {
    const b = t?.box, s = t?.boxSpace;
    if (!Array.isArray(b) || !Array.isArray(s) || !(s[0] > 0 && s[1] > 0) || !client?.[0] || !client?.[1]) return null;
    const kx = client[0] / s[0], ky = client[1] / s[1];
    return { row: [Math.round(b[0] * kx), Math.round(b[1] * ky), Math.round((b[0] + b[2]) * kx), Math.round((b[1] + b[3]) * ky)] };
  }
  /* options found from hidden lines no source carried (hook-native placedHidden): drawn as choices on their boxes, and given to the reader's
     choice overlay (ruby + translation under each) */
  hiddenChoices(items) {
    if (!this.on || !Array.isArray(items) || items.length < 2) return;
    const ok = items.map(i => ({ id: 'hidden:' + i.text, kind: 'o', text: i.text, rects: i.rects })).filter(i => Array.isArray(i.rects) && i.rects.length);
    if (ok.length < 2) return;
    this.centeredRows = null;
    this.extraKey = JSON.stringify(ok); this.send({ type: 'textPlaceExtra', items: ok, client: this.client.slice() }); this.choicesPlaced = true; this.choiceSent = true;
    this.send({ type: 'placeChoiceBoxes', sw: this.client[0], sh: this.client[1], items: ok.map(i => { const r = i.rects; return { text: i.text, x0: Math.round(Math.min(...r.map(v => v[0]))), y0: Math.round(Math.min(...r.map(v => v[1]))), x1: Math.round(Math.max(...r.map(v => v[0] + v[2]))), y1: Math.round(Math.max(...r.map(v => v[1] + v[3]))) }; }) });
    this.why('hchoice:' + ok.length, 'choices from hidden lines no source carried: ' + ok.map(i => i.text).join(' / ').slice(0, 80));
  }
  /* the dialogue area learned from an exactly placed line: left edge, first row top, row pitch, width, size */
  learn(rects) {
    const r = rects.filter(Boolean); if (r.length < 2) return;
    const x = Math.min(...r.map(v => v[0])), y = Math.min(...r.map(v => v[1])), right = Math.max(...r.map(v => v[0] + v[2]));
    const tops = [...new Set(r.map(v => Math.round(v[1])))].sort((p, q) => p - q), h = r[0][3];
    const pitch = tops.length > 1 ? tops[1] - tops[0] : (this.anchorBox?.pitch || h * 1.5);
    const prev = this.anchorBox?.exact ? this.anchorBox : null;
    this.anchorBox = { x, y, pitch, width: Math.max(right - x, prev && Math.abs(prev.x - x) < h ? prev.width : 0), size: h, exact: true };
  }
  /* outside locator (game-style probe dialogue box, OCR of the first character): {x, y, size, width, pitch} in client px.
     An exact line learned later replaces it. */
  anchor(box) {
    if (!box || !(box.size > 0) || !Number.isFinite(box.x) || !Number.isFinite(box.y)) return;
    if (this.anchorBox?.exact) return;
    this.anchorBox = { x: box.x, y: box.y, size: box.size, pitch: box.pitch > 0 ? box.pitch : box.size * 1.5, width: box.width > 0 ? box.width : Math.max(box.size * 20, (this.client[0] || 1280) * .7), exact: false };
  }
  estimate(chars, drawn, sizes) {
    const A = this.anchorBox, med = (k, d) => { const v = sizes.map(s => s[k]).sort((p, q) => p - q); return v.length ? v[v.length >> 1] : d; };
    const h = A.exact ? A.size : med(0, A.size), adv = med(1, h), all = drawn.size === 0, rects = [];
    let x = A.x, y = A.y;
    chars.forEach((c, i) => {
      if (c === '\n') { x = A.x; y += A.pitch; rects.push(null); return; }
      const w = /[\x20-\x7e｡-ﾟ]/.test(c) ? adv / 2 : adv;
      if (x + w > A.x + A.width + 1 && x > A.x) { x = A.x; y += A.pitch; }
      rects.push(all || drawn.has(i) ? [x, y, w, h] : null); x += w;
    });
    return rects;
  }
  /* every position leaves here checked: a box must have a size and touch the game client, and is clamped into it; a line
     with no such box (all 0 / null, the client size unknown) or whose boxes all share one origin (a hook that reports
     0,0 for every character, e.g. a centred line drawn without a text box) is not placeable and goes out as fallback,
     never as boxes at the client's (or the monitor's) top-left corner. */
  /* canvas boxes [x, y, w, h] -> client boxes: the game scales its canvas evenly and centres it (bars on two sides when the
     client has another shape) */
  static fromCanvas(rects, canvas, client, center) {
    const [w, h] = Array.isArray(canvas) ? canvas : [0, 0], [cw, ch] = client || [0, 0];
    if (!(w > 0 && h > 0 && cw > 0 && ch > 0)) return [];
    // A fixed-size surface is copied at 1:1, centered in the display mode.
    // The fullscreen client may extend below the monitor by a menu/frame margin.
    const fixed = Array.isArray(center) && Math.min(cw, center[0]) >= w && Math.min(ch, center[1]) >= h;
    const k = fixed ? 1 : Math.min(cw / w, ch / h);
    const ox = fixed ? Math.floor((Math.min(cw, center[0]) - w) / 2) : (cw - w * k) / 2;
    const oy = fixed ? Math.floor((Math.min(ch, center[1]) - h) / 2) : (ch - h * k) / 2;
    return rects.map(r => Array.isArray(r) && r.length >= 4 && r.every(Number.isFinite) ? [ox + r[0] * k, oy + r[1] * k, r[2] * k, r[3] * k] : null);
  }
  static sane(rects, client) {
    const [cw, ch] = client || [0, 0];
    if (!(cw > 0 && ch > 0) || !Array.isArray(rects)) return null;
    const out = rects.map(r => {
      if (!Array.isArray(r) || r.length < 4 || !r.every(Number.isFinite)) return null;
      let [x, y, w, h] = r;
      if (!(w > 0 && h > 0) || x >= cw || y >= ch || x + w <= 0 || y + h <= 0) return null;
      /* 2026-11-19 (user, 素晴らしき日々 installed 1.4.17: 「一说话字就飞不见了，位置也一直乱跑」; every voiced 「」 line had its first glyph
         exactly on the client's top edge, firstGlyphTop = clientY, also on the test copy): a box more than half above the
         client is not a screen position (an off-screen buffer, a surface drawn at its own origin); clamping it put the line at
         the top of the game and taught the anchor that place. Such a box has no place. */
      if (y < -h / 2) return null;
      w = Math.min(w, cw); h = Math.min(h, ch); x = Math.min(Math.max(x, 0), cw - w); y = Math.min(Math.max(y, 0), ch - h);
      return [x, y, w, h];
    });
    const ok = out.filter(Boolean);
    if (!ok.length) return null;
    /* every box on the client's very top row (y 0): a buffer drawn at its own origin, never a dialogue line on screen */
    if (ok.every(r => r[1] <= 0.5)) return null;
    if (ok.length > 1 && ok.every(r => r[0] === ok[0][0] && r[1] === ok[0][1])) return null;
    return out;
  }
  /* Layer 4 page model (native/gpuhide/GlyphQuads.h, ToMe_PAGE): engines that redraw the whole page keep their own layout;
     the layer leaves the glyphs out and reports every line of the page with the places of its characters, in reading
     order (a line still being typed has fewer places than characters). The reader draws the whole page on them: older
     lines keep their Japanese and ruby, the newest one carries the translation. awake false = no page on screen (text
     window hidden, title): everything is cleared. */
  /* o.replaced: another hide path (write-back of the selected stream, or a proven glyph layer) already takes the game's
     own line away (hook-native originalReplaced). 2026-11-15 (user group, 1.4.10, 時計仕掛けのレイライン / SoftPal: "只有翻译了，
     要替换的原文没了"): layer 4 reported the text window (awake=1) while it was not armed, because the writable stream was
     hidden by write-back; the reader took that page for "the game draws its own line" and dropped its Japanese, so the
     box showed the translation alone. An unarmed page is only the window state: with the line hidden elsewhere it goes
     out as `elsewhere` and the reader places the line as it would without a page. */
  /* page.lineColors: every line of a page keeps the colour its own record named, and the ones already read are as dark as the game has them
     (core/glyph-look.cjs earlier) */
  lineColors() { return require('./profiles/index.cjs').get(this.profile, 'page.lineColors', false) === true; }
  earlierRow() {
    if (!this.on || !this.rowsPaged || !this.lineColors()) return null;
    const row = (this.rowPage || []).slice(0, -1).findLast(l => l.color && Array.isArray(l.rects) && l.rects.length && l.rects.every(r => Array.isArray(r) && r.length >= 4));
    return row ? { text: row.text, rects: row.rects, color: row.color } : null;
  }
  page(m, o = {}) {
    if (!this.on || !m) return;
    if (m.type === 'hookGpuPage' && !m.armed && this.ownsEngineRows()) return;
    /* the engine side hides and reports the lines itself (hide.engineAlone): a GPU page that is not up says nothing about them */
    if (m.type === 'hookGpuPage' && !m.awake && this.engineSeen && this.engineAlone()) return;
    const [cw, ch] = this.client, kx = m.sw > 0 && cw ? cw / m.sw : 1, ky = m.sh > 0 && ch ? ch / m.sh : kx;
    const elsewhere = !m.armed && !!m.awake && o.replaced === true;
    const lines = m.awake && (m.armed || o.retainedBitmap) ? m.lines.map(l => ({ id: l.id, text: l.text, rects: l.rects.slice(0, [...l.text].length).map(r => r ? [Math.round(r[0] * kx), Math.round(r[1] * ky), Math.round(r[2] * kx), Math.round(r[3] * ky)] : null), ...(l.nativeCells ? { nativeCells: l.nativeCells } : {}), ...(l.vertical === true ? { vertical: true } : {}), ...(l.inks ? { inks: l.inks } : {}), ...(l.whole ? { whole: l.whole } : {}), ...(l.solid ? { solid: l.solid } : {}), ...(l.color ? { color: l.color, ...(l.look ? { look: l.look } : {}) } : {}), ...(l.emBox > 0 ? { emBox: l.emBox } : {}), ...(l.over > 0 ? { over: Math.round(l.over * ky) } : {}), ...(l.foot > 0 ? { foot: Math.round(l.foot * ky) } : {}), ...(l.side > 0 ? { side: Math.round(l.side * kx) } : {}) })) : [];
    const out = elsewhere ? { type: 'textPlacePage', awake: true, armed: false, elsewhere: true, lines: [], client: this.client.slice() }
      : { type: 'textPlacePage', awake: m.awake, armed: m.armed, ...(o.engineRows ? { engineRows: true } : {}), ...(o.ownRows ? { ownRows: true } : {}), ...(o.retainedBitmap ? { retainedBitmap: true } : {}), own: m.own, ownRects: m.ownRects, ...(o.engineRows && lines.length > 1 && this.lineColors() && this.earlierDim() > 0 ? { dim: this.earlierDim() } : {}), lines, client: this.client.slice() };
    const key = JSON.stringify(out);
    if (key === this.pageKey) return; this.pageKey = key; this.paged = true;
    for (const l of lines) if (!l.vertical) this.learn(l.rects);
    this.send(out);
  }
  emitLine(line) {
    if (!line.fallback) {
      const rects = OverlayPlacement.sane(line.rects, line.client);
      /* 2026-11-21 (owner: 「原地补画不就能二次认领了吗」): a line the game drew hidden goes to the source side with its boxes; a line no source
         carried becomes a source line (furigana, translation, lookups) or, with others at once, the options of a choice */
      if (rects) try { this.hidden({ text: line.text, rects, client: line.client, gone: () => this.goneIds.has(line.id) /* every one of them: a skip clears thirty before the first is asked for */ }); } catch {}
      if (!rects) this.why('insane:' + line.id + ':' + line.text, 'not placed: ' + line.id + ' has no box on the game client (off the client, or all on its top edge: a buffer drawn at its own origin); the reader keeps its own box and the anchor is not taught');
      if (rects) line = { ...line, rects };
      else {
        const { id, engine, text, client, sourceToken, color, read } = line;
        line = { id, engine, text, client, fallback: true, ...(sourceToken != null ? { sourceToken } : {}), ...(color ? { color } : {}), ...(typeof read === 'boolean' ? { read } : {}) };
      }
      if (rects) this.lookAround(rects.filter(Boolean), line.vertical === true, line.text);
      if (rects && !line.approx && !line.vertical) this.learn(rects); /* the learned dialogue area is one of rows */
    }
    const key = JSON.stringify(line);
    if (this.current && key === this.lastKey) return; this.lastKey = key; this.current = line; this.visibleKey = '';
    /* the first line on a page the engine had emptied, or the first of all: when it came (putSince) */
    if (!line.fallback && (!this.pageAt || this.emptied)) { this.pageAt = Date.now(); this.emptied = false; }
    if (!line.fallback && line.id !== this.placedId) { this.placedId = line.id; this.placedAt = Date.now(); }
    this.send({ type: 'textPlace', ...line });
    if (!line.fallback) this.placed();
  }
  stop() {
    this.endScriptRow();
    this.forgetDrawn();
    this.on = false;
    clearTimeout(this.doneTimer); clearTimeout(this.unplacedTimer); clearTimeout(this.gpuWait?.timer); this.gpuWait = null;
    this.typing = null;
    this.clear();
    if (this.paged) this.send({ type: 'textPlacePage', lines: null });
    if (this.extraKey && this.extraKey !== '[]') this.send({ type: 'textPlaceExtra', items: [] });
    if (this.choiceSent) this.send({ type: 'placeChoiceBoxes', items: [] });
    this.rowPage = [];
    this.bitmapPage = null;
    this.rowsPaged = false;
    this.paged = false;
    this.choiceSent = false;
    this.choicesPlaced = false;
    this.pageKey = '';
    this.centeredRows = null;
    this.extraKey = '';
    this.lastKey = '';
    this.visibleKey = '';
    this.nativeEmbed = null;
    this.goneId = ''; this.goneIds = new Map(); this.clears = this.emptied = false; this.pageAt = 0; this.left = null;
    this.whyKey = '';
    this.anchorBox = null;
    this.gpuHiding = 0; this.gpuSilent = false;
    this.hideSeen = false;
    this.engineSeen = false; this.rowEnds = null;
    this.engineHidden = false;
  }
}

/* a typing engine sends a record every few tens of ms; this long without one, the line is complete */
OverlayPlacement.DoneAfter = 450;
OverlayPlacement.LookAfter = 120; OverlayPlacement.LookAgain = 60000;

/* "ToMe_PAGE sw=1280 sh=960 awake=1 armed=1 gh=41 own=0" then, per line, TAB id TAB n TAB x,y,w,h;... TAB text */
function parsePage(raw) {
  const parts = String(raw || '').split('	'), head = /^ToMe_PAGE sw=(\d+) sh=(\d+) awake=([01]) armed=([01]) gh=(\d+) own=(\d+) ownr=([-\d,;]*)(?: t=(\d+))?$/.exec(parts[0]);
  if (!head || (parts.length - 1) % 4) return null;
  const blank = c => c <= ' ' || c === '　' || c === '​' || c === '﻿', lines = [];
  for (let i = 1; i < parts.length; i += 4) {
    const rects = parts[i + 2] ? parts[i + 2].split(';').slice(0, 2048).map(q => q.split(',').map(Number)) : [];
    if (rects.some(q => q.length !== 4 || q.some(n => !Number.isFinite(n)))) return null;
    lines.push({ id: Number(parts[i]), n: Number(parts[i + 1]), rects, text: [...parts[i + 3]].filter(c => !blank(c)).join('').slice(0, 4000) });
  }
  return { type: 'hookGpuPage', sw: +head[1], sh: +head[2], awake: head[3] === '1', armed: head[4] === '1', glyphHeight: +head[5], own: +head[6], ownRects: head[7], tick: head[8] ? +head[8] : 0, lines };
}

module.exports = { OverlayPlacement, parsePage };

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Artemis (IET ADV library): where the normal message window stands for each line, read from the game's own code.
   2026-12-06 (owner, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）: 「对话框都换位置了还在原地」; 「解码一点问题没有 但是我们没读到位置的代码」).
   The window is not moved by a tag of its own: system/adv_macro_pf.iet's *speaker_change_pf (and *chara_app_pf) call [txtwin_pos x y]
   by where the speaking character stands (LEFT / CENTER / RIGHT and their MD_ / HI_ forms), and system/adv_talk_msg.lua's
   AD_AdvMainWinFrame01 (WIN_NOML) puts the frame at txtwin.{x,y} * scale (+ a fixed y), the text layer at a fixed offset inside it,
   AD_MAIN_WIN_FRAME_W wide. This module reads those numbers; scenes.cjs (parseIet) replays the place bookkeeping per page.
   Anything not found exactly: null, and the reader keeps its own placement. */
const fs = require('node:fs');
const path = require('node:path');

const PLACES = ['LEFT', 'CENTER', 'RIGHT'];
const placeOf = name => { const n = String(name || '').toUpperCase().replace(/^(MD|HI)_/, ''); return PLACES.includes(n) ? n : ''; };

/* the txtwin_pos branch for each place inside one macro body (*label ... [return]) */
function placeTable(macros, label) {
  const start = macros.search(new RegExp('^\\*' + label + '\\s*$', 'm'));
  if (start < 0) return null;
  /* the whole macro, up to the next label (an early [return] guards the novel window) */
  const next = macros.slice(start + 1).search(/^\*\w/m);
  const body = macros.slice(start, next < 0 ? undefined : start + 1 + next);
  const table = {};
  const re = /\[(?:if|elseif)\s+estimate="\$place1?\s*==\s*t\.define\.(\w+)"\]\s*\[txtwin_pos\s+x="(\d+)"\s+y="(\d+)"\]/g;
  for (let m; (m = re.exec(body));) {
    const p = placeOf(m[1]); if (!p) continue;
    const at = {x: Number(m[2]), y: Number(m[3])};
    if (table[p] && (table[p].x !== at.x || table[p].y !== at.y)) return null; /* MD_ / HI_ forms disagree: not one place */
    table[p] = at;
  }
  return PLACES.every(p => table[p]) ? table : null;
}

/* AD_AdvMainWinFrame01: frameX = txtwin.x * a/b, win.y = frameY + c, text = {x, y} inside the frame */
function frame(lua, width) {
  const f = /\bfunction\s+AD_AdvMainWinFrame01\s*\(([\s\S]*?)^end\b/m.exec(lua)?.[1];
  const w = Number(/^\s*AD_MAIN_WIN_FRAME_W\s*=\s*(\d+)/m.exec(lua)?.[1]);
  if (!f || !(w > 0)) return null;
  const sx = /frameX\s*=\s*tonumber\(e:var\("S_Mode\.txtwin\.x"\)\)\s*\*\s*(\d+)\s*\/\s*(\d+)/.exec(f);
  const sy = /frameY\s*=\s*tonumber\(e:var\("S_Mode\.txtwin\.y"\)\)\s*\*\s*(\d+)\s*\/\s*(\d+)/.exec(f);
  const text = /local\s+text\s*=\s*\{\s*x\s*=\s*(\d+)\s*,\s*y\s*=\s*(\d+)\s*,?\s*\}/.exec(f);
  const win = /local\s+win\s*=\s*\{\s*x\s*=\s*frameX\s*,\s*y\s*=\s*frameY\s*\+\s*(\d+)\s*,?\s*\}/.exec(f);
  if (!sx || !sy || !text || !win) return null;
  const scaleX = Number(sx[1]) / Number(sx[2]), scaleY = Number(sy[1]) / Number(sy[2]);
  return {scaleX, scaleY, frameW: w, top: Number(win[1]), textX: Number(text[1]), textY: Number(text[2]), width};
}

/* {client, places: {LEFT|CENTER|RIGHT: {x, y}}, frame}, from the macro and Lua sources (strings) */
function model({macros, talkLua, ini}) {
  const width = Number(/^\s*WIDTH\s*=\s*(\d+)/im.exec(ini || '')?.[1]), height = Number(/^\s*HEIGHT\s*=\s*(\d+)/im.exec(ini || '')?.[1]);
  const speaker = placeTable(macros || '', 'speaker_change_pf'), app = placeTable(macros || '', 'chara_app_pf');
  const f = frame(talkLua || '', width);
  if (!speaker || !f || !(width > 0) || !(height > 0)) return null;
  return {client: [width, height], speaker, app: app || speaker, frame: f};
}

/* the text area of a window standing at txtwin {x, y}, in canvas pixels (#1918 Line.layout) */
function layoutAt(m, at) {
  if (!m || !at) return null;
  const f = m.frame, left = Math.round(at.x * f.scaleX + f.textX), top = Math.round(at.y * f.scaleY + f.top + f.textY);
  const w = f.frameW - 2 * f.textX;
  return w > 0 ? {client: m.client, x: left, y: top, w, h: Math.max(0, m.client[1] - top)} : null;
}

/* the window model of an installed game: its system files from loose files or its PFS archives (later archives win) */
const sources = {'system.ini': 'ini', 'system/adv_macro_pf.iet': 'macros', 'system/adv_talk_msg.lua': 'talkLua'};
function looseSources(dir, files = sources) {
  return Object.keys(files).map(name => path.join(dir, name)).filter(file => fs.existsSync(file));
}
function resources(dir, files = sources) {
  const keys = new Map(Object.entries(files).map(([name,key])=>[name.toLowerCase(),key]));
  const {pfsList, pfsRead, decode} = require('../services/original-engines/scenes.cjs');
  const {archives} = require('./artemis-language.cjs')._internal;
  const got = {};
  try {
    for (const [name, key] of Object.entries(files)) { const f = path.join(dir, name); if (fs.existsSync(f)) got[key] = decode(fs.readFileSync(f)); }
    for (const bundle of archives(dir).flatMap(g => g.files).reverse()) {
      if (Object.keys(got).length === keys.size) break;
      const file = path.join(dir, bundle), index = pfsList(file); if (!index) continue;
      for (const e of index.files) {
        const name = e.name.split('\\').join('/').toLowerCase();
        const key = keys.get(name);
        if (key && !got[key]) got[key] = decode(pfsRead(file, e, index.key));
      }
    }
  } catch { return null; }
  return got;
}
function forGame(dir) {
  const got = resources(dir);
  return got && model(got);
}

module.exports = {model, layoutAt, placeOf, forGame, looseSources, resources, sources, _internal: {placeTable, frame}};

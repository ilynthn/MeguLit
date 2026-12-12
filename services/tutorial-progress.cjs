// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 tutorial progress (web/tutorial-center.js, web/tutorial-tour.js): which topics the user has learned, the step each topic
   was last open at, when each was first learned, which pages already asked 「要不要看 30 秒引导」 and whether those questions are off for good.
   Kept in data/tutorial-progress.json, not in ui-state.json: every page writes its whole localStorage snapshot into ui-state.json,
   so a reader that loaded an older copy would put an older progress back. Every change is one small operation applied here.

   The level system takes the first completion of each topic from here (only events, no experience is counted here):
     require('./tutorial-progress.cjs').events.on('first-done', ({id, at}) => …)
   and the main window raises the same moment as window event 'megulit-tutorial-done' with detail {id, first:true, at}. */
const fs = require('node:fs'), path = require('node:path'), {EventEmitter} = require('node:events');

const events = new EventEmitter();
const FILE = root => path.join(root, 'data', 'tutorial-progress.json');
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const LIMIT = 200;

const plain = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};

function clean(value) {
  const o = plain(value);
  const map = (v, keep) => {
    const out = {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
    for (const [k, x] of Object.entries(v).slice(0, LIMIT)) if (ID.test(k) && keep(x)) out[k] = x;
    return out;
  };
  return {
    v: 1,
    done: map(o.done, x => Number.isFinite(x) && x > 0),
    /* when each topic was first learned; kept when 我学会了 is taken back, so learning it again is not a first time */
    ever: map({...plain(o.done), ...plain(o.ever)}, x => Number.isFinite(x) && x > 0),
    step: map(o.step, x => Number.isInteger(x) && x >= 0 && x < 50),
    asked: map(o.asked, x => x === 1),
    quiet: o.quiet === true,
  };
}

function read(root) {
  try { return clean(JSON.parse(fs.readFileSync(FILE(root), 'utf8').replace(/^﻿/, ''))); } catch { return clean({}); }
}

function write(root, state) {
  const file = FILE(root), tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
}

/* one change: done / undone a topic, the step a topic is at, a page that asked, the questions off or on again */
function apply(state, change, now = Date.now()) {
  const s = clean(state), c = change && typeof change === 'object' ? change : {}, id = String(c.id || '');
  let first = false;
  if (c.op === 'done' && ID.test(id)) { first = !s.ever[id]; if (!s.done[id]) s.done[id] = now; if (first) s.ever[id] = now; }
  else if (c.op === 'undone' && ID.test(id)) delete s.done[id];
  else if (c.op === 'step' && ID.test(id) && Number.isInteger(c.index) && c.index >= 0 && c.index < 50) s.step[id] = c.index;
  else if (c.op === 'asked' && ID.test(id)) s.asked[id] = 1;
  else if (c.op === 'quiet') s.quiet = c.value === true;
  return {state: clean(s), first};
}

function save(root, change) {
  const {state, first} = apply(read(root), change);
  write(root, state);
  if (first) events.emit('first-done', {id: String(change.id), at: state.ever[change.id]});
  return {state, first};
}

module.exports = {read, save, apply, clean, events, FILE};

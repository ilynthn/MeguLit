// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* source.engineLines (2026-12-23, games nobody calibrated: Ren'Py, Unity): the engine reader reports every sentence with the
   place of each of its characters (ToMe_CHARS), so what the engine laid out is the line. The text streams only carry the same
   words earlier, as script templates, one keystroke at a time or mixed with menu labels, and which of them is picked is a guess.
   Until the engine reported its first sentence the streams are read as before. */
const Profiles = require('./profiles/index.cjs');
const OWN = Symbol('a sentence the engine laid out');
const KEPT = 64;

const enabled = hooks => Profiles.get(hooks.profile, 'source.engineLines', false) === true;

function run(hooks) {
  const pid = hooks.gamePid?.();
  return pid > 0 && enabled(hooks) && hooks.engineLineRun?.pid === pid ? hooks.engineLineRun : null;
}

/* A parsed record. The same sentence is reported again when it moves, is hidden or comes back after a menu: it is read once,
   and once more when it grew (a click wait inside the sentence). */
function receive(hooks, record) {
  const pid = hooks.gamePid?.();
  if (!(pid > 0) || !enabled(hooks) || record.engine === 'gpu' || !record.rects?.length || !record.text?.trim()) return;
  if (hooks.engineLineRun?.pid !== pid) hooks.engineLineRun = { pid, said: new Map() };
  const { said } = hooks.engineLineRun, key = record.engine + ':' + record.line;
  if (said.get(key) === record.text) return;
  said.delete(key); said.set(key, record.text);
  if (said.size > KEPT) said.delete(said.keys().next().value);
  hooks.deliverSource(hooks.originalTextFor(record.text), 'live', '', 0, OWN);
}

/* what a text stream says once the engine speaks for itself; picture text (title cards, pictures of text) still comes through */
function shouldBlock(hooks, message, origin) {
  return message !== OWN && (origin || message?.origin) !== 'ocr' && run(hooks) !== null;
}

module.exports = { receive, shouldBlock, enabled };

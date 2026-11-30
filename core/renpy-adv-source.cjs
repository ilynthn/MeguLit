// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const DRAW_WAIT_MS = 750;
const ACCEPTED = Symbol('Ren’Py ADV source accepted');

function reset(hook) {
  clearTimeout(hook.renpyAdv?.timer);
  hook.renpyAdv = null;
}

/* Ren'Py's PyUnicode_Format stream can carry script templates. Its say Text reports the laid-out
   dialogue after interpolation and tag handling, with the same line ID as its ADV begin. */
function begin(hook, message) {
  if (message.engine !== 'renpy' || (!message.nvl && message.phase !== 'begin')) return;
  reset(hook);
  if (!message.nvl) hook.renpyAdv = { line: message.line, serial: hook.serial };
}

const textOf = record => record.text.replace(/\r?\n/g, '');

function accept(adv, message) {
  adv.accepted = true;
  return { ...message, text: adv.text ?? message.text, [ACCEPTED]: adv.serial };
}

function release(hook, adv) {
  clearTimeout(adv.timer);
  adv.timer = null;
  const pending = adv.pending;
  adv.pending = null;
  if (pending) hook.source(accept(adv, pending.message), pending.name);
}

function draw(hook, record) {
  const adv = hook.renpyAdv;
  if (!adv || adv.serial !== hook.serial || adv.line !== record.line || adv.accepted || adv.text || !record.text.trim()) return;
  adv.text = textOf(record);
  release(hook, adv);
}

function source(hook, message, name) {
  // The native-log check can requeue this packet after it has passed the ADV gate.
  if (message[ACCEPTED] !== undefined) return message[ACCEPTED] === hook.serial ? message : null;
  const adv = hook.renpyAdv;
  if (!adv || adv.serial !== hook.serial || hook.engineDialog === false ||
      message.origin === 'history' || message.origin === 'ocr') return message;
  if (adv.accepted) return null;
  if (adv.text) return accept(adv, message);

  adv.pending = { message, name };
  if (!adv.timer) {
    // Custom say screens can fail glyph matching. Keep the first packet's deadline fixed.
    adv.timer = setTimeout(() => {
      if (hook.renpyAdv === adv && adv.serial === hook.serial) release(hook, adv);
    }, DRAW_WAIT_MS);
    adv.timer.unref?.();
  }
  return null;
}

module.exports = { begin, draw, source, textOf, reset };

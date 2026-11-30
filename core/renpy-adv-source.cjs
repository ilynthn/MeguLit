// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

/* Ren'Py's PyUnicode_Format stream can carry script templates. Its say Text reports the laid-out
   dialogue after interpolation and tag handling, with the same line ID as its ADV begin. */
function begin(hook, message) {
  if (message.engine !== 'renpy') return;
  if (message.nvl) hook.renpyAdv = null;
  else if (message.phase === 'begin') hook.renpyAdv = { line: message.line, serial: hook.serial };
}

const textOf = record => record.text.replace(/\r?\n/g, '');

function draw(hook, record) {
  const adv = hook.renpyAdv;
  if (!adv || adv.serial !== hook.serial || adv.line !== record.line || !record.text.trim() || adv.text) return;
  adv.text = textOf(record);
  if (!adv.pending) return;
  const { message, name } = adv.pending;
  adv.pending = null;
  hook.source(message, name);
}

function source(hook, message, name) {
  const adv = hook.renpyAdv;
  if (!adv || adv.serial !== hook.serial || hook.engineDialog === false ||
      message.origin === 'history' || message.origin === 'ocr') return message;
  if (adv.delivered) return null;
  if (!adv.text) {
    adv.pending = { message, name };
    return null;
  }
  adv.delivered = true;
  return { ...message, text: adv.text };
}

module.exports = { begin, draw, source, textOf };

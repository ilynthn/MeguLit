// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 星空鉄道とシロの旅（星空列车与白的旅行）: the reader and its translation showed 「旅の前の日<dash=2>。」.
   Utage's text tags are read here, once, for every Utage path: the scenario books (services/original-engines/utage.cjs,
   utage-rows.cjs) and the live hook text of an Utage game (source.utageMarkup, set by the Utage engine layer).
   <dash=N> is a dash N characters long, drawn as N 「―」. Tags that only steer how the line is shown (emphasis dots, pictures,
   variables, sounds, typing speed and pauses) go and leave their text. Tags Utage shares with Unity rich text (<b>, <color>,
   <size>, <space>, <link>, <ruby> …) stay for core/rich-text.cjs and the ruby readers, which already own them. */
const DASH = /<dash=(\d{1,3})>/gi;
const DISPLAY = /<\/?(?:em|emoji|param|format|tips|sound|speed|interval|strike|group)(?:=[^<>\r\n]*)?>/gi;

function utageMarkup(text) {
  const s = String(text ?? '');
  if (!s.includes('<')) return s;
  return s.replace(DASH, (_, n) => '―'.repeat(Number(n))).replace(DISPLAY, '');
}

module.exports = {utageMarkup};

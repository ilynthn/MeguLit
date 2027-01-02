// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02: a game MeguLit is attached to and reads no line of looked like one whose text only has no known place: the original alone, and
   not a word why. The player's own presses tell them apart: PRESSES of them on the game with no line read, and it is said once in this run of the
   game, with what to do; the log says it too, for the player's report. The reading stays as the player set it. */
const PRESSES = 15, APART_MS = 300;
const TEXT = '还没读到这部游戏的台词。按 Alt+T 打开设置，在「文字来源」里点「重试读内存」；还是没有的话，点主界面顶栏的「遇到问题？点这里反馈」告诉我们';
function pressed(h) {
  const s = h.state || {}, run = h.identity;
  if (!run || s.processAttached !== true || h.preferences?.hookProfile === 'off') return;
  const w = h.firstLineWatch?.run === run ? h.firstLineWatch : h.firstLineWatch = {run, presses: 0, at: -Infinity, done: false};
  if (w.done) return;
  /* a text that is no Japanese, or one the game leaves unread, has a notice of its own */
  if (s.hookSource || s.sourceChinese || s.sourceForeign || h.noJapaneseSource) { w.done = true; return; }
  const now = h.now(); if (now - w.at < APART_MS) return; w.at = now;
  if (++w.presses < PRESSES) return;
  w.done = true; const threads = s.hookThreads || [], picked = threads.find(t => t.selected);
  h.trace('reading: no line read after ' + PRESSES + ' presses on the game; streams=' + threads.length + ' selected=' + (picked ? picked.name + ' ' + (picked.code || '') : 'none') + ' engine=' + (h.profile?.engine || 'unknown'));
  h.notify({hookMessage: TEXT, hookNotice: TEXT, hookNoticeFor: 'noLine', hookNoticeAt: now});
}
module.exports = {pressed, PRESSES, TEXT};

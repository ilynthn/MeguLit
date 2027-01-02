// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02: a game MeguLit is attached to and reads no line of looked like one whose text only has no known place: the original alone, and
   not a word why. Presses alone do not tell it: a title, the settings or an opening film take as many. What does is a text stream of the game that
   goes on with the presses: SENTENCES Japanese sentences in it, none of them a second time (the help line of a settings page comes back with its
   item), and not one reached the reader. Then it is said once in this run of the game, with what to do. Without such a stream nobody can tell a
   dialogue from a menu: after PRESSES presses the log says what there is, for the player's report, and the player is told nothing.
   The reading stays as the player set it. */
const PRESSES = 15, SENTENCES = 8, APART_MS = 300;
const TEXT = '还没读到这部游戏的台词。按 Alt+T 打开设置，在「文字来源」里点「重试读内存」；还是没有的话，点主界面顶栏的「遇到问题？点这里反馈」告诉我们';
const sentence = s => s.length >= 8 && (s.match(/[ぁ-ゖァ-ヺ]/g) || []).length >= 3 && /[。！？…」』]$/.test(s);
/* the streams' newest texts; true: one of them goes on like a story */
function goesOn(w, threads) {
  let on = false;
  for (const t of threads) {
    const text = String(t.sample || '').trim(); let e = w.streams.get(t.id); if (!e) w.streams.set(t.id, e = {last: '', seen: new Set()});
    if (text !== e.last) { e.last = text; if (sentence(text)) { if (e.seen.has(text)) e.seen.clear(); e.seen.add(text); } }
    if (e.seen.size >= SENTENCES) on = true;
  }
  return on;
}
function pressed(h) {
  const s = h.state || {}, run = h.identity;
  if (!run || s.processAttached !== true || h.preferences?.hookProfile === 'off') return;
  const w = h.firstLineWatch?.run === run ? h.firstLineWatch : h.firstLineWatch = {run, presses: 0, at: -Infinity, done: false, logged: false, streams: new Map()};
  if (w.done) return;
  /* a line was read in this run, or the player was told why none is: a text that is no Japanese, or one the game leaves unread, has a notice of its own */
  if (h.heardRun === run || s.hookSource || s.sourceChinese || s.sourceForeign || h.noJapaneseSource === true && h.noJapanesePid === h.pid) { w.done = true; return; }
  /* a film is playing */
  if (h.movies?.active) return;
  const now = h.now(); if (now - w.at < APART_MS) return; w.at = now;
  const threads = s.hookThreads || [], on = goesOn(w, threads); if (++w.presses < PRESSES) return;
  if (!w.logged || on) { const picked = threads.find(t => t.selected); w.logged = true;
    h.trace('reading: no line read after ' + w.presses + ' presses on the game; streams=' + threads.length + ' selected=' + (picked ? picked.name + ' ' + (picked.code || '') : 'none') + ' engine=' + (h.profile?.engine || 'unknown') + (on ? '; one of them goes on like a story' : '')); }
  if (!on) return;
  w.done = true; h.notify({hookMessage: TEXT, hookNotice: TEXT, hookNoticeFor: 'noLine', hookNoticeAt: now});
}
module.exports = {pressed, PRESSES, SENTENCES, TEXT};

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 owner, live on ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-, Artemis IET）: 「对话框都换位置了还在原地」. The game moves its
   message window by the speaking character's place on stage: system/adv_macro_pf.iet's *speaker_change_pf calls [txtwin_pos] per place,
   system/adv_talk_msg.lua's AD_AdvMainWinFrame01 scales that and puts the text layer inside the frame. core/artemis-window.cjs reads those
   numbers from the game's code; scenes.cjs parseIet replays the places and gives each spoken page its window (#1918 Line.layout).
   The fixture has the same structure as the game's files (numbers from the live game, where マルコ's window starts 240 px right of
   ロベルト's); the macro bodies are cut down. */
const test = require('node:test'), assert = require('node:assert/strict');
const W = require('../core/artemis-window.cjs');
const {parseIet} = require('../services/original-engines/scenes.cjs');

const {macros, talkLua, ini} = require('./helpers/artemis-window-fixture.cjs');
const scene = `*start
\t[chara_app_pf ch_name="a" place="LEFT" chrdef="ID_A"]
\t[chara_app_pf ch_name="b" place="RIGHT" chrdef="ID_B"]
\t[maintxt_print2 text="地の文です。"]
\t[batch_pf]
\t[speaker_change_pf name="ビー" chrdef="ID_B"]
\t[maintxt_print2 text="一行目。"]
\t[maintxt_print2 text="二行目。"]
\t[batch_pf]
\t[speaker_change_pf name="エー" chrdef="ID_A"]
\t[maintxt_print2 text="エーの台詞。"]
\t[batch_pf]
\t[ezchara_move_pf ch_name="a" place="CENTER" chrdef="ID_A"]
\t[speaker_change_pf name="エー" chrdef="ID_A"]
\t[maintxt_print2 text="真ん中から。"]
\t[batch_pf]
\t[speaker_change_pf name="シー" chrdef="ID_C"]
\t[maintxt_print2 text="場にいない人。"]
\t[batch_pf]
`;

test('the window model is read from the game\'s own macro and Lua', () => {
  const m = W.model({macros, talkLua, ini});
  assert.deepEqual(m.speaker, {LEFT: {x: 220, y: 352}, CENTER: {x: 120, y: 352}, RIGHT: {x: 40, y: 352}}, 'past the early [return], before the next label');
  assert.deepEqual(W.layoutAt(m, m.speaker.RIGHT), {client: [1280, 720], x: 115, y: 541, w: 815, h: 179});
  assert.deepEqual(W.layoutAt(m, m.speaker.LEFT), {client: [1280, 720], x: 355, y: 541, w: 815, h: 179});
  assert.equal(W.model({macros: macros.replace(/(HI_LEFT"\]\s*\[txtwin_pos x=")220/, '$1221'), talkLua, ini}), null, 'MD_ / HI_ and plain forms of one place disagree: no model');
  assert.equal(W.model({macros, talkLua: talkLua.replace('* 4/3', '* scale'), ini}), null, 'a scale that is not a literal: no model');
});

test('each spoken page gets the window of its speaker\'s place; narration and unknown places get none', () => {
  const m = W.model({macros, talkLua, ini});
  const r = parseIet(scene, m);
  const at = start => r.layouts?.[r.lines.findIndex(l => l.startsWith(start))] ?? null;
  assert.equal(at('地の文'), null, 'narration: another window type');
  assert.equal(at('一行目')?.x, 115, 'ビー stands RIGHT');
  assert.equal(at('エーの台詞')?.x, 355, 'エー stands LEFT: the window moves');
  assert.equal(at('真ん中から')?.x, 222, 'エー moved to CENTER');
  assert.equal(at('場にいない人')?.x, 222, 'a speaker with no place keeps the window where it was');
  const plain = parseIet(scene);
  assert.equal('layouts' in plain, false, 'without a model nothing changes');
  assert.deepEqual(plain.lines, r.lines);
});

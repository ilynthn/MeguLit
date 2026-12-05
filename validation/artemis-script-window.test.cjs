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

const macros = `*chara_app_pf
\t[if estimate="$place == t.define.LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place == t.define.MD_LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place == t.define.CENTER"]
\t\t[txtwin_pos x="120" y="352"]
\t[elseif estimate="$place == t.define.RIGHT"]
\t\t[txtwin_pos x="40" y="352"]
\t[/if]
[return]

*speaker_change_pf
\t[if estimate="$S_Mode.txtwin.type == t.define.WINTYPE_NOVEL"]
\t\t[return]
\t[/if]
\t[if estimate="$place1 == t.define.LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place1 == t.define.HI_LEFT"]
\t\t[txtwin_pos x="220" y="352"]
\t[elseif estimate="$place1 == t.define.CENTER"]
\t\t[txtwin_pos x="120" y="352"]
\t[elseif estimate="$place1 == t.define.RIGHT"]
\t\t[txtwin_pos x="40" y="352"]
\t[/if]
\t[speaker_change name="$name"]
[return]

*status_on
\t[txtwin_pos x="999" y="999"]
[return]
`;
const talkLua = `AD_MAIN_WIN_FRAME_W = 939
AD_MAIN_WIN_FRAME_H = 213
function AD_AdvMainWinFrame01(e, win_type, root_id, alpha, count, text_line, kaisou)
\tlocal frameX = tonumber(e:var("S_Mode.txtwin.x")) * 4/3
\tlocal frameY = tonumber(e:var("S_Mode.txtwin.y")) * 4/3
\tlocal text = {
\t\tx\t= 62,
\t\ty\t= 45,
\t}
\tlocal win = {
\t\tx\t= frameX,
\t\ty\t= frameY + 27,
\t}
end
`;
const ini = '[WINDOWS]\nWIDTH=1280\nHEIGHT=720\n';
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

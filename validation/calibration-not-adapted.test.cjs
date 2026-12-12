// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 online-acquire audit U1 (a player kept pressing retry on a game no reader supports): a calibration timeout on a game
   whose engine is not recognised, or whose hook state is unsupported / unknown, says retrying will not help and offers 申请适配,
   which asks the service (reader message requestAdaptation) to open 反馈 → 游戏适配 in the main window with the game filled in.
   An adapted game keeps the plain timeout text. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ui = fs.readFileSync(path.join(__dirname, '..', 'web', 'reader', 'modules', 'game-style-sync-ui.js'), 'utf8');

test('timeout on an unadapted game: own text in three languages and a 申请适配 button that sends requestAdaptation', () => {
  assert.match(ui, /notAdapted:'这部游戏还没适配，重试也读不到。可以申请适配，通常一周内支持'/);
  assert.match(ui, /notAdapted:'This game is not supported yet, so retrying will not read it\./);
  assert.match(ui, /notAdapted:'このゲームはまだ未対応のため、再試行しても読み取れません。/);
  for (const word of ['申请适配', 'Request support', '対応をリクエスト']) assert.ok(ui.includes(`requestAdaptation:'${word}'`), word);
  const rule = ui.match(/const notAdapted=(.*?);\r?\n/)?.[1];
  assert.ok(rule, 'the not-adapted rule exists');
  const decide = new Function('styleState', 'last', `return ${rule};`);
  assert.equal(decide('timeout', { engineRecognized:false, hookState:'verified' }), true);
  assert.equal(decide('timeout', { engineRecognized:true, hookState:'unsupported' }), true);
  assert.equal(decide('timeout', { engineRecognized:true, hookState:'unknown' }), true);
  assert.equal(decide('timeout', { engineRecognized:true, hookState:'verified' }), false, 'an adapted game keeps retry');
  assert.equal(decide('timeout', {}), false, 'no state from an older service: the old text');
  assert.equal(decide('unmatched', { engineRecognized:false }), false);
  assert.match(ui, /ask\.onclick=\(\)=>send\(\{type:'requestAdaptation'\}\)/);
});

test('the main window opens 反馈 → 游戏适配 with the game filled in, from the reader and from the game page', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8'), feedback = fs.readFileSync(path.join(__dirname, '..', 'web', 'feedback-ui.js'), 'utf8');
  assert.match(app, /invoke\('plugin:event\|listen',\{event:'adaptation-request'/);
  assert.match(app, /addEventListener\('megulit-adaptation-request',event=>\{[^\n]*openGuide\(\{api,locale,esc,toast,version:VERSION,tab:'game',prefill:g\.title\|\|'',onSent:/);
  assert.match(feedback, /if \(prefill\) game\.value = String\(prefill\)\.slice\(0, 256\);/);
});

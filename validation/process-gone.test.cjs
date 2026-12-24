// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A game run as administrator answers process.kill(pid, 0) with EPERM while it runs and still after it has ended: the text path's session
   was never told that the game is over. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {watchGone} = require('../services/process-gone.cjs');
const refuse = code => () => { throw Object.assign(Error(code), {code}); };
const settle = () => new Promise(resolve => setImmediate(resolve));

test('a game run as administrator is there while the process list has it, and over once the list does not', async () => {
  let rows = [{pid: 4}, {pid: 77}], time = 0, asked = 0;
  const gone = watchGone(77, {kill: refuse('EPERM'), list: async () => { asked++; return rows; }, now: () => time});
  assert.equal(gone(), null); await settle(); assert.equal(gone(), null, 'refused, but listed: it runs');
  assert.equal(asked, 1, 'the list is not asked on every look');
  rows = [{pid: 4}]; time = 6000; gone(); await settle(); assert.equal(gone(), 0, 'ended');
});
test('a list that fails or is empty says nothing', async () => {
  for (const list of [async () => { throw Error('PROCESS_QUERY_FAILED'); }, async () => []]) {
    const gone = watchGone(77, {kill: refuse('EPERM'), list}); gone(); await settle(); assert.equal(gone(), null);
  }
});
test('any other game: by its pid alone', () => {
  const list = () => assert.fail('not asked');
  assert.equal(watchGone(77, {kill: () => true, list})(), null);
  assert.equal(watchGone(77, {kill: refuse('ESRCH'), list})(), 0);
});
test('both ways a game starts in the Japanese environment watch its end this way', () => {
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'services', 'bridge.cjs'), 'utf8');
  assert.match(bridge, /const processGone=pid=>require\('\.\/process-gone\.cjs'\)\.watchGone\(pid,\{list:\(\)=>require\('\.\/game-process\.cjs'\)\.processList\(root\)\}\);/);
  assert.match(bridge, /joinEnginePath\(processGone\(state\.pid\)\)/);
  assert.match(bridge, /joinEnginePath\(state\?\.locale==='japanese'\?processGone\(state\.pid\):/);
});

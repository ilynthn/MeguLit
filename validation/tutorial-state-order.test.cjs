// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #2493 「我学会了」 clicked again before the service answered: the late answer to the first click put the topic back to learned on
   screen, so the third click took it back instead of learning it (web/tutorial-state.js). The real page module runs against the real
   progress service with answers held back. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const P = require('../services/tutorial-progress.cjs');
const turn = () => new Promise(r => setImmediate(r));
let copy = 0;

async function page(root) {
  const S = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'tutorial-state.js')).href + '?copy=' + ++copy);
  const held = [];
  /* the service applies a request when it arrives; its answer reaches the page only when released */
  S.bindTutorialState((action, args) => { const answer = action === 'tutorial_save' ? P.save(root, args.change) : P.read(root); return new Promise((ok, bad) => held.push({ok: () => ok(answer), bad: () => bad(Error('offline'))})); });
  return {S, held};
}
async function withRoot(run) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-tutorial-order-'));
  try { await run(root); } finally { fs.rmSync(root, {recursive: true, force: true}); }
}
/* the button of the tutorial center: learned → take it back, not learned → learn it */
const press = S => S.changeTutorial({op: S.isLearned('grammar') ? 'undone' : 'done', id: 'grammar'});

test('我学会了 clicked three times quickly: every click turns the button over, late answers change nothing on screen, learned is what is saved', () => withRoot(async root => {
  const {S, held} = await page(root), seen = [], all = [];
  S.onTutorialState(() => seen.push(S.isLearned('grammar')));
  for (const want of [true, false]) { all.push(press(S)); assert.equal(S.isLearned('grammar'), want); await turn(); }
  held.shift().ok(); await turn();
  assert.equal(S.isLearned('grammar'), false, 'the answer to the first click does not undo the second');
  all.push(press(S)); await turn();
  assert.equal(S.isLearned('grammar'), true, 'the third click learns it again');
  for (let i = 0; i < 6; i++) { held.splice(0).forEach(h => h.ok()); await turn(); }
  const first = (await Promise.all(all)).map(r => r.first);
  assert.deepEqual(first, [true, false, false], 'a first time once');
  assert.equal(S.isLearned('grammar'), true);
  assert.ok(P.read(root).done.grammar > 0, 'and the file agrees with the screen');
  assert.deepEqual(seen.filter((v, i) => v !== seen[i - 1]), [true, false, true], 'the button never flickered back');
}));

test('the progress file read at the start answers after a click: the click stays', () => withRoot(async root => {
  const {S, held} = await page(root);
  const load = S.loadTutorialState(); await turn();
  const saved = press(S);
  held.shift().ok(); await load;
  assert.equal(S.isLearned('grammar'), true, 'the older copy does not take it away');
  await turn(); held.shift().ok(); await saved;
  assert.equal(S.isLearned('grammar'), true);
}));

test('one click at a time works as before, and a save that fails does not hold up the next', () => withRoot(async root => {
  P.save(root, {op: 'done', id: 'kana'});
  const {S, held} = await page(root);
  const load = S.loadTutorialState(); await turn(); held.shift().ok(); await load;
  assert.equal(S.isLearned('kana'), true, 'what was saved is shown');
  const lost = press(S); await turn(); held.shift().bad(); await lost;
  assert.equal(S.isLearned('grammar'), true, 'kept for this session');
  const next = S.changeTutorial({op: 'step', id: 'kana', index: 2}); await turn(); held.shift().ok(); await next;
  assert.equal(S.tutorialState().step.kana, 2);
}));

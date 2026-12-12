'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const rewards = require('../services/learning-rewards.cjs');
const { RULES } = require('../services/xp-rules.cjs');

/* 2026-12-12 grammar answers earn the shared experience (services/xp.cjs). An answer whose collected line fails to save
   earns nothing, and the retry earns it once: the answer, the collected line and the experience commit together. */
test('retrying a failed album write awards the answer once', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const answer = { kind: 'answer', line: { origin: 'history', text: '雨が降る。' }, question: 'q1' };
  db.exec(require('../services/store.cjs').SCHEMA);
  rewards.ensure(db);
  db.exec("CREATE TEMP TRIGGER reject_line BEFORE INSERT ON learning_album BEGIN SELECT RAISE(ABORT, 'album write failed'); END");
  const practice = rewards.add(db, { kind: 'practice' });
  assert.equal(practice.total, RULES.grammar.practice);
  db.exec('BEGIN');
  assert.throws(() => rewards.add(db, answer), /album write failed/);
  assert.equal(rewards.state(db).total, RULES.grammar.practice);
  assert.equal(rewards.album(db).length, 0);
  db.exec('DROP TRIGGER reject_line');
  const retry = rewards.add(db, answer);
  assert.equal(retry.total, RULES.grammar.practice + RULES.grammar.answer + RULES.album.xp);
  assert.equal(retry.gained, RULES.grammar.answer + RULES.album.xp);
  assert.equal(retry.collected, true);
  assert.equal(retry.album, 1);
  db.exec('ROLLBACK');
  assert.equal(rewards.state(db).total, RULES.grammar.practice);
  assert.equal(rewards.album(db).length, 0);
});

test('grammar state carries the shared level and no mana or rank title', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(require('../services/store.cjs').SCHEMA);
  const s = rewards.add(db, { kind: 'answer', question: 'q2' });
  assert.equal(s.level, 1);
  assert.equal(s.section.id, 'grammar');
  assert.equal(s.section.today, RULES.grammar.answer);
  for (const gone of ['mana', 'title', 'rank', 'next']) assert.equal(gone in s, false, gone);
  assert.equal('TITLES' in rewards, false);
});

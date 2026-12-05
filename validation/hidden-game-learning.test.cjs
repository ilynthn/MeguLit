// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('隐藏、共享和独立来源在学习、历史、首页和统计中一致，取消隐藏后恢复原进度', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-visible-'));
  process.env.MEGULIT_ROOT = root;
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { dispatch } = require('../services/bridge.cjs');
  const { openStore } = require('../services/store.cjs');
  const api = (action, params = {}) => dispatch({ action, ...params });
  const now = Math.floor(Date.now() / 1000);
  const db = openStore(root);
  db.exec(`INSERT INTO games(id,title) VALUES('private','Hidden novel'),('public','Visible novel');
    INSERT INTO vocabulary(id,spelling,reading,definitions,status,created_at,original) VALUES
    (1,'夜','','[]',4,${now},'{}'),(2,'海','','[]',2,${now},'{}'),(3,'雲','','[]',1,${now},'{}');
    INSERT INTO examples(word_id,game_id,text,created_at,original) VALUES
    (1,'private','隠れた夜が明ける',${now},'{}'),(2,'public','海を見ている',${now},'{}'),
    (2,'private','隠れた海を眺める',${now},'{}');
    INSERT INTO lookup_events(game_id,surface,occurred_at) VALUES ('private','夜',${now}),('public','海',${now});
    INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters)
    VALUES ('private',${now},${now},40,120),('public',${now},${now},10,30);
    INSERT INTO reading_events(game_id,text,read_at) VALUES ('private','隠れた夜が明ける',${now}),('public','海を見ている',${now})`);
  db.close();
  for (const [gameId, text] of [['private','隠れた夜が明ける'],['public','海を見ている']])
    await api('sentence_save', {gameId, text, source:'manual'});
  await api('set_game_hidden', {id:'private', hidden:true});
  const vocab = await api('vocabulary');
  assert.deepEqual(vocab.map(w => w.spelling).sort(), ['海','雲']);
  assert.equal(vocab.find(w => w.spelling === '海').example_text, '海を見ている');
  const study = await api('study_words');
  assert.equal(study.counts.total, 2);
  const shared = study.words.find(w => w.id === 2);
  assert.deepEqual([shared.met, shared.first.text, shared.latest.game], [1,'海を見ている','Visible novel']);
  assert.deepEqual((await api('unknown_words')).map(w => w.surface), ['海']);
  assert.deepEqual((await api('sentences')).map(s => s.text), ['海を見ている']);
  assert.deepEqual((await api('dialogue')).map(e => e.text), ['海を見ている']);
  assert.deepEqual((await api('history')).map(e => e.title), ['Visible novel']);
  const stats = await api('statistics');
  assert.deepEqual([stats.totals.characters, stats.totals.lookups, stats.examples, stats.newWords], [30,1,1,2]);
  assert.deepEqual(stats.games.map(g => g.title), ['Visible novel']);
  assert.deepEqual(stats.topLookups.map(w => w.surface), ['海']);
  const home = await api('home');
  assert.deepEqual([home.stats.words, home.stats.lookups, home.stats.total.characters], [2,1,30]);
  assert.equal((await api('learning_activity')).at(-1).characters, 30);
  await api('set_game_hidden', {id:'private', hidden:false});
  const restored = await api('study_words');
  assert.equal(restored.counts.total, 3);
  assert.equal(restored.words.find(w => w.id === 1).status, 4);
  assert.equal(restored.words.find(w => w.id === 2).met, 2);
  assert.equal((await api('sentences')).length, 2);
  for (const id of [1,2,3]) await api('delete_word', {id});
  await api('set_game_hidden', {id:'private', hidden:true});
  assert.deepEqual((await api('word_trash')).map(w => w.spelling).sort(), ['海','雲']);
  await api('set_game_hidden', {id:'private', hidden:false});
  assert.deepEqual((await api('word_trash')).map(w => w.spelling).sort(), ['夜','海','雲']);
});

test('已保存的语法奖励和 Anki 当前卡随来源隐藏，不评分、不改牌组', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-review-visibility-'));
  const db = require('../services/store.cjs').openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, {recursive:true, force:true}); });
  db.exec("INSERT INTO games(id,title) VALUES('one','A & B')");
  const rewards = require('../services/learning-rewards.cjs');
  rewards.add(db, {kind:'answer', line:{origin:'history', gameId:'one', title:'A & B', text:'夜が来る'}});
  const { AnkiReviewer } = require('../services/anki-review.cjs');
  const reviewer = new AnkiReviewer({db});
  reviewer.call = async action => {
    assert.equal(action, 'guiCurrentCard');
    return {cardId:1, fields:{Game:{value:'A &amp; B'}}, question:'夜が来る'};
  };
  assert.match((await reviewer.snapshot()).html, /夜が来る/);
  db.exec("UPDATE games SET hidden_at=1");
  assert.deepEqual(rewards.album(db), []);
  assert.deepEqual(await reviewer.snapshot(), {done:false, hiddenSource:true});
  db.exec("UPDATE games SET hidden_at=NULL");
  assert.equal(rewards.album(db)[0].text,'夜が来る');
  assert.match((await reviewer.snapshot()).html, /夜が来る/);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const sentences = require('../services/saved-sentences.cjs');
const insights = require('../services/learning-insights.cjs');

const novel = 'novel-aaaaaaaaaaaaaaaa', pdf = 'novel-bbbbbbbbbbbbbbbb', chinese = 'novel-cccccccccccccccc';
const line = 'ありがとう。図書館へ行きます。';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-learning-book-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  db.prepare("INSERT INTO games(id,title) VALUES('game','测试游戏')").run();
  const add = db.prepare('INSERT INTO novels(id,title,local_path,languages,added_at) VALUES(?,?,?,?,1)');
  add.run(novel, '図書館の本', 'book.epub', 'ja');
  add.run(pdf, '図書館 PDF', 'book.pdf', 'zh');
  add.run(chinese, '中文小说', 'book.txt', 'zh');
  const now = Math.floor(Date.now() / 1000);
  const word = { id: 20, spellings: ['図書館'], readings: ['としょかん'], definitions: ['library'] };
  const runtime = { learning: () => ({ installed: () => true, tokenize: async () => [], request: async () => ({ entries: [word] }) }) };
  return { db, root, word, now, call: (action, request) => dispatch({ action, ...request }, { root, db, runtime }) };
}

test('文库摘录、单词和 PDF 支持按来源分别保存同一句，保留原有游戏来源', async t => {
  const { db, root, word, call } = fixture(t);
  const gameSentence = sentences.save(db, { text: line, gameId: 'game', translation: '游戏里的这句' });
  const bookSentence = await call('novel_excerpt_add', { id: novel, text: line, translation: '小说里的这句' });
  const pdfSentence = await call('novel_excerpt_add', { id: pdf, page: 7, text: line });
  assert.equal(pdfSentence.chapterTitle, 'PDF · 7');
  assert.equal(new Set([gameSentence.id, bookSentence.sentenceId, pdfSentence.sentenceId]).size, 3);
  insights.saveWord(db, word, { text: line, gameId: 'game', start: 6, end: 9 });
  insights.saveWord(db, { ...word, id: 21 }, { text: line, bookId: novel, bookTitle: '図書館の本', start: 6, end: 9 });
  await call('novel_save_word', { id: pdf, sentence: line, word: '図書館', offset: 6 });
  const list = sentences.list(db);
  const from = id => list.find(row => row.id === id);
  assert.deepEqual(from(bookSentence.sentenceId).words.map(row => row.id), [21]);
  assert.deepEqual(from(gameSentence.id).words.map(row => row.id), [20]);
  assert.equal(from(pdfSentence.sentenceId).title, '図書館 PDF');
  const words = require('../services/game-detail.cjs').studyWords(db, root).words;
  const both = words.find(row => row.id === 20);
  assert.equal(both.first.game, '测试游戏');
  assert.equal(both.latest.bookId, pdf);
  assert.equal(both.latest.bookTitle, '図書館 PDF');
  assert.equal(both.latest.translation, '', 'the PDF example does not borrow a translation from an identical game line');
  sentences.remove(db, { id: bookSentence.sentenceId }, { root });
  assert.equal((await call('novel_excerpts', { id: novel })).length, 0);
  assert.equal((await call('novel_excerpts', { id: pdf })).length, 1);
});

test('旧摘录能补上来源且不会覆盖重名的不同作品', async t => {
  const { db } = fixture(t);
  const prior = sentences.save(db, { text: line });
  const add = db.prepare('INSERT INTO novel_excerpts(novel_id,chapter_idx,text,anki_note_id,created_at) VALUES(?,0,?,?,1)');
  for (const id of [novel, pdf]) add.run(id, line, JSON.stringify({ sentenceId: prior.id }));
  db.prepare("DELETE FROM meta WHERE key='novel-sentence-sources-v1'").run();
  sentences.migrate(db);
  sentences.migrate(db);
  assert.deepEqual(sentences.list(db).map(row => row.book_id).sort(), [novel, pdf]);
  assert.equal(db.prepare("SELECT COUNT(DISTINCT json_extract(anki_note_id,'$.sentenceId')) n FROM novel_excerpts").get().n, 2);
});

test('词频、语法、假名和学习统计从阅读历史采集书籍正文', async t => {
  const { db, root, now, call } = fixture(t);
  for (const [i,id,text] of [[1,novel,line],[2,pdf,'図書館では静かに読みます。'],[3,chinese,'这是一行中文。']]) {
    await call('novel_event', { id, seconds: 10, characters: 15, history: {
      sessionId: String(i).repeat(32), sequence: 1, startedAt: now-5, endedAt: now,
      passages: [{ key: '0:0:0', text, translation:'译文' }]
    } });
  }
  await call('novel_event', { id: pdf, seconds: 16, history: {
    sessionId: '4'.repeat(32), sequence: 1, startedAt: now-5, endedAt: now, passages: []
  } });
  const tokenizations=[];
  await insights.refresh(db, async text => {
    tokenizations.push(text);
    const start=[...text].indexOf('図');
    return [{ surface:'図書館', pos:'名詞', start, end:start+3 }];
  });
  assert.equal(tokenizations.length, 2, 'plain Chinese and scanned PDFs supply no Japanese practice');
  const info=insights.report(db,{gameId:pdf});
  assert.equal(info.pending,0);
  assert.equal(info.frequent[0].games[0].title,'図書館 PDF');
  assert.deepEqual(info.games.map(x=>x.id).sort(),[novel,pdf]);
  const example=insights.exampleLine(db,'図書館',pdf);
  assert.equal(example.bookId,pdf);
  assert.equal(example.translation,'译文');
  const grammar=require('../services/grammar.cjs').candidates(db);
  assert(grammar.some(entry=>entry.title==='図書館の本'));
  assert(grammar.some(entry=>entry.title==='図書館 PDF'));
  const kana=require('../services/kana.cjs').gameWords(db,['ありがとう']);
  assert.equal(kana.words['ありがとう'].example.title,'図書館の本');
  /* 同一次查词报了两遍：时间固定在同一刻，不受机器快慢影响（CI 上整个测试跑了 14 秒，两次调用之间隔了 2 秒以上就记成了两次） */
  const clock=t.mock.method(Date,'now',()=>now*1000+500);
  require('../services/unknown-words.cjs').recordLookupInStore(db,root,{bookId:novel,bookTitle:'図書館の本',surface:'図書館'});
  require('../services/unknown-words.cjs').recordLookupInStore(db,root,{bookId:novel,bookTitle:'図書館の本',surface:'図書館'});
  clock.mock.restore();
  const timed=require('../services/statistics.cjs').statistics(db,{range:'day'});
  assert.deepEqual(timed.totals,{seconds:46,characters:45,sentences:3,lookups:1});
  assert.equal(timed.topLookups[0].title,'図書館の本');
  assert.equal(require('../services/learning-activity.cjs').activity(db).at(-1).seconds,46);
});

test('同一本书同一个词的重复查词：间隔不到 2 秒只记一次（跨过整秒也是），超过 2 秒再记', async t => {
  const { db, root } = fixture(t);
  const { recordLookupInStore } = require('../services/unknown-words.cjs');
  const rows = () => db.prepare("SELECT COUNT(*) n FROM lookup_events WHERE surface='図書館'").get().n;
  let clock = 1000999;
  t.mock.method(Date, 'now', () => clock);
  const look = () => recordLookupInStore(db, root, { bookId: novel, bookTitle: '図書館の本', surface: '図書館' });
  look();
  assert.equal(rows(), 1);
  clock = 1002400;
  look();
  assert.equal(rows(), 1, '1.4 秒后同一次查词再报一遍（跨过两个整秒），仍只算一次');
  clock = 1003100;
  look();
  assert.equal(rows(), 2, '过了 2 秒再查是新的一次');
});

test('怎么接从已读长句找出「まじき」的对应接法，并保留书名和译文', async t => {
  const { db, root, call } = fixture(t);
  const { pointsOf } = await import('../web/grammar.js');
  const { rowSpecs, gameLineHTML } = await import('../web/grammar-howto.js');
  const point = pointsOf('N1').find(p => p.id === 'n1-majiki');
  const prefix = 'その話を聞いた人たちは、しばらく何も言えずに顔を見合わせていたが、ようやく一人が立ち上がって、誰もが心の中で思っていたことを口にした、';
  const text = prefix + 'これは教師にあるまじき行為だ。';
  const at = text.indexOf('教師');
  const tokenize = async sentence => {
    assert.equal(sentence,text);
    return [['教師','名詞'],['に','助詞'],['ある','動詞'],['まじき','助動詞'],['行為','名詞']].map(([surface,pos],i,parts)=>{
      const start = at + parts.slice(0,i).reduce((n,[s])=>n+s.length,0);
      return {surface,pos,start,end:start+surface.length};
    });
  };
  const find = () => require('../services/grammar-forms.cjs').formLines(db,{root,point,rows:rowSpecs(point),tokenize});
  assert.deepEqual((await find()).rows,[[],[]]);
  await call('novel_event',{id:novel,seconds:10,history:{sessionId:'7'.repeat(32),sequence:1,
    passages:[{key:'0:0:0',text,translation:'这是有失教师身份的行为。'}]}});
  const [verb,noun] = (await find()).rows;
  assert.equal(verb.length,0);
  assert.equal(noun.length,1);
  assert.equal(noun[0].text,text);
  assert.equal(noun[0].translation,'这是有失教师身份的行为。');
  assert.equal(noun[0].bookId,novel);
  assert.match(gameLineHTML(noun[0],{esc:String}),/来自《図書館の本》/);
  assert.equal(text.slice(noun[0].start,noun[0].end),'にあるまじき');
});

test('文库加卡用原有复习队列，例句与自动收录归入书籍', async t => {
  const { db, root, word } = fixture(t);
  const emitted = [];
  const reader = new (require('../services/reader.cjs').Reader)({ root, emit: (...args) => emitted.push(args) });
  reader.gameId = 'game';
  await reader.mine({ entry:word, args:{text:line,start:6,end:9,bookId:novel,translation:'书中的译文'}, noteId:450 });
  const saved=sentences.list(db)[0];
  assert.deepEqual([saved.game_id,saved.book_id,saved.source,saved.translation],[null,novel,'auto','书中的译文']);
  assert.equal(db.prepare('SELECT note_id FROM anki_links WHERE word_id=?').get(word.id).note_id,450);
  assert(emitted.some(([,event])=>event.type==='sentence-saved'));
});

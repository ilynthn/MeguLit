// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 任意两种语言的版本配成一组、逐句对齐、阅读时切换语言对，以及只有日中配对的旧数据照旧能读
   （services/novel/language-groups.cjs、bilingual.cjs、source/downloads.cjs 的 pairing，web/novel-language-pair.js） */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const library = require('../services/novel/library.cjs');
const downloads = require('../services/novel/source/downloads.cjs');

/* 每种语言两段，句子一一对应 */
const TEXTS = {
  ja: ['ジョバンニは学校の帰りに活版所へ寄りました。', 'カムパネルラはその日も学校へ来ませんでした。'],
  zh: ['乔班尼放学后顺路去了印刷厂。', '那天康帕内拉也没有来上学。'],
  en: ['On the way home from school, Giovanni stopped by the printing shop to work for an hour or so.',
    'That day as well, Campanella did not come to school, and the empty seat beside the window stayed empty until evening.'],
  ko: ['조반니는 학교에서 돌아오는 길에 인쇄소에 들렀습니다.', '캄파넬라는 그날도 학교에 오지 않았습니다.'],
};

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-language-'));
  const ctx = { root, db: openStore(root) };
  t.after(() => {
    downloads.forget(root);
    ctx.db.close();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const call = (action, args) => dispatch({ action, ...args }, ctx);
  async function book(lang) {
    const file = path.join(root, 'in', lang + '.txt');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, TEXTS[lang].join('\n\n'));
    const before = new Set(ctx.db.prepare('SELECT id FROM novels').all().map(row => row.id));
    await call('novel_import', { paths: [file] });
    const row = ctx.db.prepare('SELECT id, languages FROM novels').all().find(entry => !before.has(entry.id));
    assert.ok(row, lang + ' 导入成功');
    assert.equal(row.languages, lang, '没写语言的 TXT 按正文认出 ' + lang);
    return row.id;
  }
  return { root, ctx, call, book, reopen() { ctx.db.close(); ctx.db = openStore(root); } };
}

const editionIds = (f, id) => library.detail(f.ctx.db, f.root, id).editions.map(edition => [edition.language, edition.id]);

test('英文和中文两版连成一组，逐句对上；同一组里换成中英、中日、日英都能读', async t => {
  const f = fixture(t);
  const [ja, zh, en] = [await f.book('ja'), await f.book('zh'), await f.book('en')];
  assert.equal(editionIds(f, en).length, 1, '英文书名和中文不同，不会自动合并');

  await f.call('novel_language_link', { ids: [en, zh] });
  assert.deepEqual(editionIds(f, en).map(([lang]) => lang).sort(), ['en', 'zh']);
  const enZh = await f.call('novel_bilingual', { id: en, index: 0, to: 'zh' });
  assert.equal(enZh.available, true);
  assert.equal(enZh.target, zh);
  assert.deepEqual(Object.values(enZh.sentences), TEXTS.zh, '英文每句下面是对应的中文');

  const zhEn = await f.call('novel_bilingual', { id: zh, index: 0, to: 'en' });
  assert.equal(zhEn.target, en);
  assert.deepEqual(Object.values(zhEn.sentences), TEXTS.en, '反过来中文为正文、英文为对照');

  /* 再补一本日文：并进同一组，三种语言任意两种都能读 */
  await f.call('novel_language_link', { ids: [ja, en] });
  assert.deepEqual(editionIds(f, zh).map(([lang]) => lang).sort(), ['en', 'ja', 'zh']);
  const zhJa = await f.call('novel_bilingual', { id: zh, index: 0, to: 'ja' });
  assert.equal(zhJa.target, ja);
  assert.deepEqual(Object.values(zhJa.sentences), TEXTS.ja);
  const jaEn = await f.call('novel_bilingual', { id: ja, index: 0, to: 'en' });
  assert.equal(jaEn.target, en);
  assert.deepEqual(Object.values(jaEn.sentences), TEXTS.en);
  /* 没指定对照时日文书照旧配中文 */
  assert.equal((await f.call('novel_bilingual', { id: ja, index: 0 })).target, zh);
  f.reopen();
  assert.equal(editionIds(f, en).length, 3, '重启后组还在');

  /* 组里每种语言只能有一本，冲突时什么都不改 */
  const second = path.join(f.root, 'in', 'zh2.txt');
  fs.writeFileSync(second, '康帕内拉那天没来。\n\n乔班尼去了印刷厂。\n\n另一个译本。');
  await f.call('novel_import', { paths: [second] });
  const zh2 = f.ctx.db.prepare("SELECT id FROM novels WHERE id NOT IN (?,?,?)").get(ja, zh, en).id;
  await assert.rejects(f.call('novel_language_link', { ids: [zh2, ja] }), /NOVEL_INVALID_PAIR/);
  assert.equal(editionIds(f, ja).length, 3);
  assert.equal(editionIds(f, zh2).length, 1);
});

test('韩文和日文配对，取消后两本分开', async t => {
  const f = fixture(t);
  const [ja, ko] = [await f.book('ja'), await f.book('ko')];
  await f.call('novel_language_link', { ids: [ko, ja] });
  const koJa = await f.call('novel_bilingual', { id: ko, index: 0, to: 'ja' });
  assert.deepEqual(Object.values(koJa.sentences), TEXTS.ja);
  await f.call('novel_edition_pair', { id: ko, partnerId: null });
  assert.equal(editionIds(f, ja).length, 1);
  assert.equal((await f.call('novel_bilingual', { id: ko, index: 0, to: 'ja' })).available, false);
});

test('旧版只有日中一对的数据：原样能读；加第三种语言后旧行还在，冲突时回滚保留原数据', async t => {
  const f = fixture(t);
  const [ja, zh, en] = [await f.book('ja'), await f.book('zh'), await f.book('en')];
  /* 旧版写下的配对就是 novel_edition_pairs 里的一行 */
  f.ctx.db.prepare('INSERT INTO novel_edition_pairs(novel_id,partner_id) VALUES(?,?)').run(ja, zh);
  f.reopen();
  assert.deepEqual(editionIds(f, ja).map(([lang]) => lang), ['ja', 'zh']);
  const legacy = await f.call('novel_bilingual', { id: ja, index: 0 });
  assert.equal(legacy.target, zh);
  assert.deepEqual(Object.values(legacy.sentences), TEXTS.zh);

  await f.call('novel_language_link', { ids: [en, ja] });
  assert.equal(editionIds(f, zh).length, 3);
  assert.deepEqual(f.ctx.db.prepare('SELECT novel_id, partner_id FROM novel_edition_pairs').all().map(row => ({ ...row })),
    [{ novel_id: ja, partner_id: zh }], '旧版程序照样读得到日中这一对');

  const other = await (async () => {
    const file = path.join(f.root, 'in', 'en2.txt');
    fs.writeFileSync(file, TEXTS.en.slice().reverse().join('\n\n') + '\n\nA different translation of the same chapter, kept for the test.');
    await f.call('novel_import', { paths: [file] });
    return f.ctx.db.prepare('SELECT id FROM novels WHERE id NOT IN (?,?,?)').get(ja, zh, en).id;
  })();
  const before = JSON.stringify([f.ctx.db.prepare('SELECT * FROM novel_edition_pairs ORDER BY rowid').all(), f.ctx.db.prepare('SELECT * FROM novel_language_links ORDER BY rowid').all()]);
  await assert.rejects(f.call('novel_language_link', { ids: [other, zh] }), /NOVEL_INVALID_PAIR/);
  assert.equal(JSON.stringify([f.ctx.db.prepare('SELECT * FROM novel_edition_pairs ORDER BY rowid').all(), f.ctx.db.prepare('SELECT * FROM novel_language_links ORDER BY rowid').all()]), before);
});

test('选了双语的两次下载都结束后自动配成一组，只下完一本时不配', async t => {
  const f = fixture(t);
  const [ja, en] = [await f.book('ja'), await f.book('en')];
  /* 两本书都是以前从青空文庫这类来源下好的：队列里有做完的任务，这次再选它们只记配对 */
  const key = id => createHash('sha1').update('aozora\0' + id).digest('hex').slice(0, 16);
  const done = (id, bookId) => ({ id: key(id), request: { kind: 'aozora', id }, phase: 'done', bookId, title: id, createdAt: 1, finishedAt: 1 });
  fs.writeFileSync(path.join(f.root, 'data', 'novel-download-queue.json'), JSON.stringify({ concurrency: 3, tasks: [done('1', ja), done('2', en)] }));
  const pairing = { group: 'pair-test-1', lang: '' };
  const first = await f.call('novel_downloads', { operation: 'start', task: { kind: 'aozora', id: '1', pairing: { ...pairing, lang: 'ja' } } });
  assert.equal(first.task.pairing.state, 'failed', '同组只有一本时没东西可配');
  assert.equal(editionIds(f, ja).length, 1);
  const second = await f.call('novel_downloads', { operation: 'start', task: { kind: 'aozora', id: '2', pairing: { ...pairing, lang: 'en' } } });
  assert.equal(second.task.pairing.state, 'paired');
  assert.deepEqual(editionIds(f, ja).map(([lang]) => lang).sort(), ['en', 'ja']);
  const jaEn = await f.call('novel_bilingual', { id: ja, index: 0, to: 'en' });
  assert.deepEqual(Object.values(jaEn.sentences), TEXTS.en);
});

test('同组一本先下完、读者清掉已结束的下载记录后，另一本下完照样配成一组', async t => {
  const f = fixture(t);
  const [ja, en] = [await f.book('ja'), await f.book('en')];
  /* 受控下载：日文马上下完，英文等放行 */
  const books = require('../services/novel/source/public-books.cjs');
  const original = books.download;
  t.after(() => { books.download = original; });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  books.download = async id => { if (id === '2') await gate; return { bookId: id === '1' ? ja : en }; };
  const pairing = { group: 'pair-test-2' };
  const tasks = async () => (await f.call('novel_downloads', { operation: 'list' })).tasks;
  await f.call('novel_downloads', { operation: 'start', task: { kind: 'aozora', id: '1', pairing: { ...pairing, lang: 'ja' } } });
  await f.call('novel_downloads', { operation: 'start', task: { kind: 'aozora', id: '2', pairing: { ...pairing, lang: 'en' } } });
  while (!(await tasks()).some(task => task.request.id === '1' && task.phase === 'done')) await new Promise(resolve => setImmediate(resolve));
  await f.call('novel_downloads', { operation: 'clear' });
  assert.deepEqual((await tasks()).map(task => task.request.id), ['2'], '日文那条下载记录已清掉');
  release();
  while (downloads.busy(f.root)) await new Promise(resolve => setImmediate(resolve));
  const [last] = await tasks();
  assert.equal(last.pairing.state, 'paired');
  assert.deepEqual(editionIds(f, ja).map(([lang]) => lang).sort(), ['en', 'ja']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root, 'data', 'novel-download-queue.json'), 'utf8')).groups, {}, '配完不再留组成员');
});

test('阅读器偏好：旧的 bilingual 照旧日中，选过的语言对记住，坏值丢掉', async () => {
  const pair = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'novel-language-pair.js')).href);
  const old = pair.readerPairPrefs({ bilingual: true, size: 20, pairs: 'broken' });
  assert.deepEqual([old.bilingual, old.size, old.pairs, old.counterpartFirst], [true, 20, {}, false]);
  assert.equal(pair.counterpartFor(old, 'ja', ['zh', 'en']), 'zh', '日文书照旧配中文');
  assert.equal(pair.counterpartFor(old, 'en', ['zh', 'ja']), '', '其他语言不自动配，旧书读法不变');
  const chosen = pair.choosePair(old, 'en', 'zh');
  assert.equal(pair.counterpartFor(chosen, 'en', ['zh', 'ja']), 'zh');
  assert.equal(pair.counterpartFor(pair.choosePair(chosen, 'ja', 'ko'), 'ja', ['zh', 'ko']), 'ko');
  assert.equal(pair.counterpartFor(chosen, 'en', ['ja']), '', '选过的语言不在书架上就不配');
  assert.deepEqual(pair.readerPairPrefs({ pairs: { ja: 'ja', en: 'zh', xx: 'zh' } }).pairs, { en: 'zh' });
  assert.deepEqual(pair.pairOptions('zh', ['ja', 'zh', 'en']).map(option => pair.pairName(option.main, option.counterpart, 'zh')),
    ['中日', '中英', '日中', '日英', '英日', '英中']);
  assert.deepEqual(pair.wantedLanguages({ primary: 'zh', second: 'ko', bilingual: true, have: ['ja'] }), ['zh', 'ko']);
  assert.deepEqual(pair.wantedLanguages({ primary: 'zh', second: 'ko', bilingual: false }), ['zh']);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const library = require('../services/novel/library.cjs');

// 公开书目 https://bgm.tv/subject/203023 ，仅使用版本元数据
const ja = 'novel-0000000000000001', zh = 'novel-0000000000000002', other = 'novel-0000000000000003';
const record = { subjectId: 203023, title: '恋する寄生虫', alternate: '恋爱寄生虫', author: '三秋縋', isbn: '9784048924115' };

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-pair-'));
  const ctx = { root, db: openStore(root) };
  t.after(() => { ctx.db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  const add = (id, language, title, author, metadata = {}, format = 'epub') =>
    ctx.db.prepare('INSERT INTO novels(id,title,author,languages,local_path,added_at,original) VALUES(?,?,?,?,?,1,?)')
      .run(id, title, author, language, id + '.' + format, JSON.stringify(metadata));
  return {
    add, japanese: () => add(ja, 'ja', record.title, record.author, { isbn: record.isbn }),
    chinese: (author = '三秋缒') => add(zh, 'zh-CN', record.alternate, author, { isbn: '9787541085239' }),
    lookup: (id, info = record) => library.setOnlineInfo(ctx.db, root, id, info),
    shelf: locale => library.shelf(ctx.db, root, locale).books,
    collections: locale => library.shelf(ctx.db, root, locale).collections,
    detail: id => library.detail(ctx.db, root, id),
    lookupTitles: id => library.editionLookupTitles(ctx.db, root, id),
    reopen() { ctx.db.close(); ctx.db = openStore(root); },
    call: (action, args) => dispatch({ action, ...args }, ctx)
  };
}

test('恋する寄生虫（恋爱寄生虫）有书目对照且作者为不同字形时合为一张书卡', t => {
  const f = fixture(t);
  f.japanese();
  f.chinese();
  assert.equal(f.shelf().length, 2, '只有作者相同不能推出译名');
  f.lookup(ja);
  assert.equal(f.shelf().length, 1);
  assert.deepEqual(f.detail(zh).editions.map(book => book.id), [ja, zh]);
});

test('繁体译名与书目简体译名精确对应，保留文件上的繁体书名', t => {
  const f = fixture(t);
  f.japanese();
  f.add(zh, 'zh-TW', '戀愛寄生蟲', '三秋縋', { isbn: '9789864734719' });
  f.lookup(zh);
  assert.equal(f.shelf('zh').length, 1);
  assert.equal(f.shelf('zh')[0].title, '戀愛寄生蟲');
});

test('已有书目缓存的单本译本重新打开书架和详情即显示原来的中文名', t => {
  const f = fixture(t);
  f.chinese();
  f.lookup(zh);
  f.reopen();
  assert.deepEqual([f.shelf()[0].title, f.detail(zh).book.title], [record.alternate, record.alternate]);
  assert.ok(f.shelf()[0].aliases.includes(record.title));
});

test('配对书卡按界面语言选已有版本，详情按打开的版本显示', async t => {
  const f = fixture(t);
  f.japanese();
  f.chinese(record.author);
  f.lookup(zh);
  const { books } = await f.call('novel_shelf', { locale: 'zh' });
  assert.equal(books.length, 1);
  assert.equal(books[0].title, record.alternate);
  assert.equal(f.shelf('ja')[0].title, record.title);
  assert.equal(f.detail(zh).book.title, record.alternate);
  assert.equal(f.detail(ja).book.title, record.title);
});

test('书目对照不能跨作者、卷号、特装版或同名改编作品配对', t => {
  const f = fixture(t);
  f.japanese();
  f.lookup(ja);
  f.chinese('另一位作者');
  f.add(other, 'zh', record.alternate + ' 第2卷', '三秋缒');
  f.add('special', 'zh', record.alternate + '（特装版）', '三秋縋');
  const manga = 'novel-0000000000000004';
  f.add(manga, 'zh', record.alternate, '三秋縋');
  f.lookup(manga, { ...record, subjectId: 303638, platform: '漫画' });
  assert.deepEqual(f.detail(ja).editions.map(book => book.id), [ja]);
});

test('手动选择优先于自动配对，重启后仍可对照，取消后不再自动合并', async t => {
  const f = fixture(t);
  f.japanese();
  f.chinese(record.author);
  f.lookup(ja);
  f.add(other, 'zh', '戀愛寄生蟲', '', {}, 'txt');
  f.add('pdf', 'zh', record.alternate, '', {}, 'pdf');
  assert.deepEqual(f.detail(ja).editions.map(book => book.id), [ja, zh]);
  assert.ok(f.lookupTitles(ja).includes(record.alternate));
  await f.call('novel_edition_pair', { id: ja, partnerId: other });
  f.reopen();
  assert.deepEqual(f.detail(other).editions.map(book => book.id), [ja, other]);
  assert.deepEqual(f.lookupTitles(ja), [], '手选的译本不参与联网查找');
  assert.equal(f.detail(zh).editions.length, 1);
  assert.equal((await f.call('novel_bilingual', { id: ja, index: 0 })).available, true);
  for (const partnerId of [ja, 'pdf', 'missing', undefined]) {
    await assert.rejects(f.call('novel_edition_pair', { id: ja, partnerId }), /NOVEL_INVALID_PAIR/);
  }
  assert.deepEqual(f.detail(ja).editions.map(book => book.id), [ja, other]);
  await f.call('novel_edition_pair', { id: ja, partnerId: null });
  f.reopen();
  assert.equal(f.shelf().length, 4);
  assert.equal((await f.call('novel_bilingual', { id: ja, index: 0 })).available, false);
  await f.call('novel_edition_pair', { id: zh, partnerId: ja });
  assert.equal(f.detail(ja).editions.length, 2);
  await f.call('novel_remove', { id: zh });
  assert.equal(f.detail(ja).editions.length, 1);
});

test('不能拆走已手动配对的译本，操作冲突时保留两组和进度', async t => {
  const f = fixture(t);
  f.japanese();
  f.chinese();
  f.add('second-ja', 'ja', '三日間の幸福', record.author);
  f.add('second-zh', 'zh', '三日间的幸福', '三秋缒');
  await f.call('novel_progress_save', { id: zh, percent: .42 });
  await f.call('novel_edition_pair', { id: zh, partnerId: ja });
  await f.call('novel_edition_pair', { id: 'second-ja', partnerId: 'second-zh' });
  await assert.rejects(f.call('novel_edition_pair', { id: ja, partnerId: 'second-zh' }), /NOVEL_INVALID_PAIR/);
  assert.deepEqual(f.detail(ja).editions.map(b => b.id), [ja, zh]);
  assert.deepEqual(f.detail('second-ja').editions.map(b => b.id), ['second-ja', 'second-zh']);
  assert.equal(f.detail(zh).progress.percent, .42);
});

test('使用原题名精确配对时检查 EPUB 书系卷次，书卡切换语言不拆散合集', t => {
  const f = fixture(t);
  const series = position => ({ title: '恋する寄生虫', position });
  f.add(ja, 'ja', record.title, record.author, { series: series(1) });
  f.add(zh, 'zh', record.alternate, '三秋缒', { originalTitle: record.title, series: series(1) });
  f.add(other, 'ja', record.title, record.author, { series: series(2) });
  assert.deepEqual(f.detail(zh).editions.map(b => b.id), [ja, zh]);
  assert.deepEqual(f.detail(other).editions.map(b => b.id), [other]);
  assert.deepEqual(f.collections('zh')[0].books, [ja, other]);
  assert.deepEqual(f.collections('zh'), f.collections('ja'));
});

test('从中文详情取消自动配对，重启后仍分开，选书只列可配的另一语言正文', async t => {
  const f = fixture(t);
  f.japanese();
  f.chinese(record.author);
  f.lookup(ja);
  f.add('pdf', 'ja', record.title, '', {}, 'pdf');
  f.add('second', 'zh', '三日间的幸福', '三秋缒');
  await f.call('novel_edition_pair', { id: zh, partnerId: null });
  f.reopen();
  assert.equal(f.shelf().length, 4);
  const { books } = await f.call('novel_edition_candidates', { id: zh });
  assert.deepEqual(books.map(book => book.title), [record.title]);
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { zip } = require('./helpers/engine-fixtures.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const { align } = require('../services/novel/bilingual.cjs');

test('同名 PDF 单独显示，不参与书架版本归并和分卷合集', () => {
  const {groups,collections}=require('../services/novel/editions.cjs');
  const pdf={id:'pdf-ja',title:'夕凪図書館 第1巻',languages:'ja',format:'pdf',author:'春山澪'};
  const books=[pdf,{...pdf,id:'epub-zh',format:'epub',languages:'zh'},
    {...pdf,id:'pdf-zh',languages:'zh'},{...pdf,id:'pdf-volume-2',title:'夕凪図書館 第2巻'}];
  assert.deepEqual(groups(books).map(group=>group.map(book=>book.id)),books.map(book=>[book.id]));
  assert.deepEqual(collections(books,new Map(books.map(book=>[book.id,book]))),[]);
});

const japanese = ['夕凪図書館の扉を開けた。', 'ああ。', '時計塔の鐘が鳴った。', '銀色の羅針盤が回った。'];
const chinese = ['我推开了夕凪图书馆的大门。', '追加的译者话：今天是特别页。', '钟声从时钟塔传来。', '银色的罗盘转动了。'];

function shelfFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-edition-regression-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const insert = db.prepare('INSERT INTO novels (id,title,author,languages,local_path,added_at) VALUES (?,?,?,?,?,?)');
  return {
    db,
    add(id, title, language = 'ja', author = '星野維') {
      insert.run(id, title, author, language, id + '.epub', 1);
    },
    call: (action, args = {}) => dispatch({ action, ...args }, { db, root })
  };
}

test('系列前缀的卷号区分同名书卡，中文版只配同一卷', async t => {
  const { add, call } = shelfFixture(t);
  add('ja-1', '月光系列-第1卷 回声');
  add('ja-2', '月光系列-第2卷 回声');
  add('zh-1', '月光系列：第一冊 回声', 'zh');
  const shelf = await call('novel_shelf');
  assert.equal(shelf.books.length, 2);
  assert.deepEqual((await call('novel_detail', { id: 'zh-1' })).editions.map(book => book.id), ['ja-1', 'zh-1']);
  assert.deepEqual((await call('novel_detail', { id: 'ja-2' })).editions.map(book => book.id), ['ja-2']);
});

test('同作者同卷号的不同系列各有自己的书卡', async t => {
  const { add, call } = shelfFixture(t);
  add('moon', '月光系列-第1卷 回声');
  add('stars', '星空系列-第1卷 回声');
  const { books } = await call('novel_shelf');
  assert.equal(books.length, 2);
  assert.deepEqual(books.map(book => book.id).sort(), ['moon', 'stars']);
});

test('日中同系列的字形归一化后合并，与另一系列分开', async t => {
  const { add, call } = shelfFixture(t);
  add('ja', '図書館シリーズ-第1巻 回声');
  add('zh', '图书馆系列-第1卷 回声', 'zh');
  add('other', '天文馆系列-第1卷 回声', 'zh');
  assert.equal((await call('novel_shelf')).books.length, 2);
  assert.deepEqual((await call('novel_detail', { id: 'other' })).editions.map(book => book.id), ['other']);
  assert.deepEqual((await call('novel_detail', { id: 'zh' })).editions.map(book => book.id), ['ja', 'zh']);
});

test('从章名推断卷名时保留原系列，避免合并同名书卡', async t => {
  const { db, add, call } = shelfFixture(t);
  add('moon', '月光シリーズ01');
  add('stars', '星空シリーズ01');
  const chapter = db.prepare('INSERT INTO novel_chapters (novel_id,idx,title,chars) VALUES (?,?,?,?)');
  for (const id of ['moon', 'stars']) {
    for (const index of [0, 1]) chapter.run(id, index, '回声（上）', 1500);
  }
  assert.equal((await call('novel_shelf')).books.length, 2);
});

test('正式卷名附带另一编号时仍比较外层系列卷号', async t => {
  const { add, call } = shelfFixture(t);
  add('ja-1', '月光系列-第1卷 回声 第2巻');
  add('ja-2', '月光系列-第2卷 回声 第2巻');
  add('zh-1', '月光系列-第1卷 回声 第2巻', 'zh');
  assert.equal((await call('novel_shelf')).books.length, 2);
  assert.deepEqual((await call('novel_detail', { id: 'zh-1' })).editions.map(book => book.id), ['ja-1', 'zh-1']);
});

test('章节推断出相同卷名时仍只配到相同的系列编号', async t => {
  const { db, add, call } = shelfFixture(t);
  add('ja-1', '月光シリーズ01');
  add('ja-2', '月光シリーズ02');
  add('zh-1', '月光系列-第1卷 回声（上）', 'zh');
  const chapter = db.prepare('INSERT INTO novel_chapters (novel_id,idx,title,chars) VALUES (?,?,?,?)');
  for (const id of ['ja-1', 'ja-2']) {
    for (const index of [0, 1]) chapter.run(id, index, '回声（上）', 1500);
  }
  assert.equal((await call('novel_shelf')).books.length, 2);
  assert.deepEqual((await call('novel_detail', { id: 'zh-1' })).editions.map(book => book.id), ['ja-1', 'zh-1']);
  assert.deepEqual((await call('novel_detail', { id: 'ja-2' })).editions.map(book => book.id), ['ja-2']);
});

test('同语言中仅字形相近的作品维持独立书卡', async t => {
  const { add, call } = shelfFixture(t);
  add('ja-original', '語り口');
  add('ja-other', '语り口');
  assert.deepEqual((await call('novel_shelf')).books.map(book => book.id).sort(), ['ja-original', 'ja-other']);
});

test('只有日中版本配对使用共享字形归一化', async t => {
  const { add, call } = shelfFixture(t);
  add('ja', '図書館');
  add('zh', '图书馆', 'zh');
  add('en', '图书馆', 'en');
  assert.deepEqual((await call('novel_detail', { id: 'ja' })).editions.map(book => book.id), ['ja', 'zh']);
  assert.deepEqual((await call('novel_detail', { id: 'en' })).editions.map(book => book.id), ['en']);
});

test('含語与維的合集沿用旧版 ID，已有排序仍能找到合集', async t => {
  const { add, call } = shelfFixture(t);
  add('v1', '月の物語 第1巻');
  add('v2', '月の物語 第2巻');
  const legacyId = 'collection-93bd4db4778c9874';
  const savedOrder = { [legacyId]: ['v2', 'v1'] };
  const { collections } = await call('novel_shelf');
  assert.deepEqual(collections, [{ id: legacyId, title: '月の物語', books: ['v1', 'v2'] }]);
  assert.deepEqual(savedOrder[collections[0].id], ['v2', 'v1']);
});

function fixture(file, title, language, paragraphs, { author = '春山澪', alternate = '' } = {}) {
  fs.writeFileSync(file, zip({
    'META-INF/container.xml': '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
    'book.opf': '<package><metadata><dc:title>' + title + '</dc:title><dc:creator>' + author +
      '</dc:creator><dc:language>' + language + '</dc:language>' +
      (alternate ? '<meta property="dcterms:alternative">' + alternate + '</meta>' : '') +
      '</metadata><manifest><item id="body" href="body.xhtml" media-type="application/xhtml+xml"/></manifest>' +
      '<spine><itemref idref="body"/></spine></package>',
    'body.xhtml': '<html><body>' + paragraphs.map(text => '<p>' + text + '</p>').join('') + '</body></html>'
  }));
}

test('同一卷内的原文和译本共用详情，阅读进度各自保存，增译段落不挤占原文位置', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-edition-fixture-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = (action, args = {}) => dispatch({ action, ...args }, { db, root });
  const records = [
    ['ja', '白い海の記憶 第2巻', japanese, {}],
    ['zh', '白海回忆 第二冊', chinese, { alternate: '白い海の記憶' }],
    ['zh', '白海回忆 第三冊', chinese, { alternate: '白い海の記憶' }],
    ['zh', '白海回忆 第二冊（特装版）', chinese, { alternate: '白い海の記憶' }],
    ['zh', '白海回忆 第2.5巻', chinese, { alternate: '白い海の記憶' }],
    ['zh', '白海回忆 第二冊', chinese, { alternate: '白い海の記憶', author: '別の作者' }],
    ['zh', '白海回忆 第2-3冊 合集', chinese, { alternate: '白い海の記憶' }]
  ];
  const paths = records.map(([language, title, paragraphs, options], index) => {
    const file = path.join(root, index + '.epub');
    fixture(file, title, language, paragraphs, options);
    return file;
  });
  const { imported, failed } = await call('novel_import', { paths });
  assert.deepEqual(failed, []);
  const [original, translated, other] = imported;
  const shelf = await call('novel_shelf');
  assert.equal(shelf.books.length, records.length - 1);
  const merged = shelf.books.find(book => book.id === original.id);
  assert.deepEqual(merged.editions.map(book => book.id), [original.id, translated.id]);
  const chineseView = await call('novel_detail', { id: translated.id });
  assert.deepEqual(chineseView.editions.map(book => book.id), [original.id, translated.id]);
  await call('novel_progress_save', { id: translated.id, page: 7, percent: .27 });
  assert.equal((await call('novel_detail', { id: translated.id })).progress.page, 7);
  assert.equal((await call('novel_detail', { id: original.id })).progress, null);
  const page = await call('novel_bilingual', { id: original.id, index: 0 });
  assert.equal(page.available, true);
  assert.equal(page.sentences['0:0'], chinese[0]);
  assert.equal(page.sentences['1:0'], undefined, 'an unsupported interjection does not acquire a random translation');
  assert.equal(page.sentences['2:0'], chinese[2]);
  assert.equal(page.sentences['3:0'], chinese[3]);
  assert(!Object.values(page.sentences).includes(chinese[1]), 'the translator-only sentence is never displayed');
  assert.equal((await call('novel_bilingual', { id: other.id, index: 0 })).available, false);
  assert.equal(page.perfect, false, '中间漏了一句，自动模式不能直接选汉化');
  assert.deepEqual(page.missing, ['1:0']);
  const update = text => call('novel_bilingual', { id: original.id, index: 0,
    correction: { target: translated.id, key: '1:0', text } });
  await assert.rejects(call('novel_bilingual', { id: original.id, index: 0,
    correction: { target: other.id, key: '1:0', text: '别的版本' } }), /NOVEL_CORRECTION_INVALID/);
  await update('啊啊。');
  const fixed = await call('novel_bilingual', { id: original.id, index: 0 });
  assert.equal(fixed.sentences['1:0'], '啊啊。');
  assert.equal(fixed.perfect, true);
  assert.deepEqual((await update('')).missing, ['1:0']);
});

test('用章节中反复出现的正式卷名识别只有系列编号的 EPUB', t => {
  const { editionGroups } = require('../services/novel/library.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-edition-headings-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const insert = db.prepare('INSERT INTO novels (id,title,author,languages,local_path,added_at) VALUES (?,?,?,?,?,?)');
  insert.run('ja', '[西尾維新] 物語シリーズ01', '西尾維新', 'ja', 'ja.epub', 1);
  insert.run('zh-upper', '物语系列-第1卷 化物语（上）', '西尾维新', 'zh', 'cn.epub', 1);
  insert.run('zh-lower', '物语系列-第2卷 化物语（下）', '西尾维新', 'zh', 'lower.epub', 1);
  const chapter = db.prepare('INSERT INTO novel_chapters (novel_id,idx,title,chars) VALUES (?,?,?,?)');
  chapter.run('ja', 0, '化物語（上）', 2400);
  chapter.run('ja', 1, '第一話', 1900);
  chapter.run('ja', 2, '化物語（上）', 3100);
  const lookup = () => editionGroups(db, root).find(group => group.some(book => book.id === 'ja'));
  assert.deepEqual(lookup().map(book => book.id), ['ja', 'zh-upper']);
  assert.equal(lookup()[0].title, '化物語(上)');
  chapter.run('ja', 3, '化物語（下）', 2500);
  assert.deepEqual(lookup().map(book => book.id), ['ja'], 'conflicting volume headings cannot merge two separate editions');
});

test('本地双语保留缺少共同汉字的对话并跳过汉化组附加内容', () => {
  const original = [{ idx: 0, paragraphs: ['夕凪図書館の扉を開けた。', '「おはよう。」', '「よく眠れた？」', '時計塔の鐘が鳴った。'] }];
  const translated = [{ idx: 0, paragraphs: ['我推开了夕凪图书馆的大门。', '「早啊。」', '译者的话：这一段是后来补的。', '「睡得好吗？」', '钟声从时钟塔传来。'] },
    { idx: 1, title: '汉化组后记', paragraphs: ['感谢阅读。', '接下来公布人员名单。'] }];
  assert.deepEqual(align(original, translated)[0], {
    '0:0': '我推开了夕凪图书馆的大门。',
    '1:0': '「早啊。」',
    '2:0': '「睡得好吗？」',
    '3:0': '钟声从时钟塔传来。'
  });
});

test('引号和括号内部的标点不会把半句译文配到下一段', () => {
  const original = [{ idx: 0, paragraphs: [
    '「いや！　そこまで仲良くないし」',
    '勢いよく言い放った。廊下の奥から足音が近づいた。',
    '手帳（本当に手帳なのか？　妙な模様だ）を閉じた。',
    '玄関の窓から雨粒が見えた。'
  ] }];
  const dialogue = '「什么！？我才不要！我们还没那么熟。」';
  const note = '他合上了手账（真的是手账吗？图案也太奇怪了）。';
  for (const lines of [[dialogue + '他脱口而出。', '走廊深处传来脚步声。'],
    ['「什么！？我才不要！', '我们还没那么熟。」他脱口而出。', '走廊深处传来脚步声。']]) {
    const sentences = align(original, [{ idx: 0, paragraphs: [...lines, note, '玄关的窗外能看见雨滴。'] }])[0];
    assert.equal(sentences['0:0'], dialogue);
    assert.equal(Object.entries(sentences).filter(([key]) => key.startsWith('1:')).map(([,text]) => text).join(''),
      '他脱口而出。走廊深处传来脚步声。');
    assert.equal(sentences['2:0'], note);
  }
});

test('发现结果保持各版本独立，后台注入的别名不把独立短篇、未标卷和前后册串在一起', () => {
  const { attachEditionAliases } = require('../services/novel/editions.cjs');
  const original = { id: 'ja', title: '時計塔 Vol. 2 上巻', language: 'japanese', author: '作家' };
  const correct = { id: 'zh', title: '时钟塔 第二冊 上卷', alternate: '時計塔', language: 'chinese', author: '作家' };
  const other = [
    { ...correct, id: 'lower', title: '时钟塔 第二冊 下卷' },
    { ...correct, id: 'collection', title: '时钟塔 第二冊 上卷（合集）' },
    { ...correct, id: 'numberless', title: '时钟塔 上卷' },
    { ...correct, id: 'bonus', title: '时钟塔 第二冊 上卷 外传' },
    { ...correct, id: 'different', title: '时钟塔 第二冊 上卷', author: '別人' }
  ];
  const books = attachEditionAliases([correct, original, ...other]);
  assert.equal(books.length, other.length + 2);
  assert.deepEqual(books.slice(0, 2).map(book => book.id), ['zh', 'ja']);
  assert.equal(books[0].originalTitle, original.title);
  assert.equal(books[2].originalTitle, undefined);
  assert(books.every(book => !book.editions));
});



test('中文半截书名联查原版，PDF 和 EPUB 下载后仍然分别显示', async t => {
  const https = require('node:https');
  const { EventEmitter } = require('node:events');
  const { Readable } = require('node:stream');
  const { importFiles } = require('../services/novel/library.cjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-edition-catalogue-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = (action, fields = {}) => dispatch({ action, ...fields }, { root, db });
  const author = '春山澪';
  const original = { id: '101', hash:'cafe001', title:'白い海の記憶 第2巻', author, language:'japanese', extension:'epub' };
  const translated = { id: '102', hash:'cafe002', title:'白海回忆 第二冊', originalTitle:'白い海の記憶', author, language:'chinese', extension:'pdf' };
  const wrong = { ...translated, id:'103', hash:'cafe003', title:'白海回忆 第三冊' };
  const origin = 'https://books.example.org';
  t.mock.method(https, 'request', (url, _options, callback) => {
    const request = new EventEmitter();
    request.end = body => {
      assert.equal(new URL(url).pathname, '/eapi/book/search');
      const query = new URLSearchParams(body).get('message');
      const match = query === '白海' ? [translated, wrong] : query.startsWith('白い海の記憶') ? [original] : [];
      const data = { success:true, books:match.map(book => ({ ...book, href:'/book/' + book.id })) };
      const response = Readable.from([Buffer.from(JSON.stringify(data))]);
      response.statusCode = 200;
      response.headers = {};
      callback(response);
    };
    return request;
  });
  await call('novel_source_config', { operation:'save', origin });
  const found = await call('novel_search', { source:'book-site', query:'白海' });
  assert.deepEqual(found.books.map(book => [book.language, book.id, book.hash, book.extension]),
    [['japanese', '101', 'cafe001', 'epub'], ['chinese', '102', 'cafe002', 'pdf'], ['chinese', '103', 'cafe003', 'pdf']]);
  const { attachEditionAliases } = require('../services/novel/editions.cjs');
  const catalogue = attachEditionAliases(found.books);
  assert.deepEqual(catalogue.map(book=>book.id),found.books.map(book=>book.id));
  assert(found.books.every(book => !book.editions));
  const jaFile = path.join(root, 'original.epub');
  const zhFile = path.join(root, 'translation.pdf');
  fixture(jaFile, original.title, 'ja', japanese);
  fs.writeFileSync(zhFile, '%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
  const downloadDirectory = require('../services/novel/source/storage.cjs').directoryForDownload(root);
  const jaResult = await importFiles(root, db, [jaFile], { downloadDirectory, catalogue:[catalogue[0]], boundCatalogue:true });
  const zhResult = await importFiles(root, db, [zhFile], { downloadDirectory, catalogue:[catalogue[1]], boundCatalogue:true });
  const shelf = await call('novel_shelf');
  assert.equal(shelf.books.length,2);
  assert(shelf.books.every(book=>!book.editions));
  assert.deepEqual(shelf.books.map(book=>[book.id,book.format]).sort((a,b)=>a[1].localeCompare(b[1])),[
    [jaResult.imported[0].id, 'epub'], [zhResult.imported[0].id, 'pdf']
  ]);
  assert.equal((await call('novel_bilingual', { id:jaResult.imported[0].id, index:0 })).available,false);
});

test('带后缀的旧式中文 EPUB 可与原版一起导入，同系列分卷组成合集', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-legacy-epub-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = (action, fields = {}) => dispatch({ action, ...fields }, { root, db });
  const original = path.join(root, 'original.epub');
  const translation = path.join(root, 'old-chinese.epub');
  const second = path.join(root, 'next.epub');
  fixture(original, '山の物語 第1巻（電子版）', 'ja', japanese);
  fixture(second, '山の物語 第2巻', 'ja', japanese);
  const archive = zip({
    'META-INF/Container.xml':'<c:container><c:rootfiles><c:rootfile full-path="Content/Missing.opf"/><c:rootfile full-path="Content/Book%20Data.opf"/></c:rootfiles></c:container>',
    'Content/Book Data.opf':'<opf:package><opf:metadata><dct:title>群山物語 第一冊（精校版）</dct:title><dct:creator>春山澪</dct:creator><dct:language>zh</dct:language><opf:meta property="dcterms:alternative">山の物語</opf:meta></opf:metadata><opf:manifest><opf:item id="fallback" fallback="c" href="Legacy.xml" media-type="application/legacy"/><opf:item id="c" href="Text/篇%20一.xhtml" media-type="application/xhtml+xml"/><opf:item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/></opf:manifest><opf:spine><opf:itemref idref="fallback"/></opf:spine></opf:package>',
    'Content/Text/篇 一.xhtml':Buffer.concat([Buffer.from('<?xml version="1.0" encoding="gb18030"?><h:html><h:body><h:p>'), Buffer.from('bcf2cce5d6d0cec4', 'hex'), Buffer.from('</h:p></h:body></h:html>')]),
    'Content/cover.png':'optional-corrupted-cover'
  });
  const marker = archive.lastIndexOf('Content/cover.png') - 46;
  assert.equal(archive.readUInt32LE(marker),0x02014b50);
  archive[marker + 16] ^= 1;
  fs.writeFileSync(translation, archive);
  const result = await call('novel_import', { paths:[original, translation, second] });
  assert.deepEqual(result.failed, []);
  assert.equal(result.imported.length, 3);
  const [ja, zh, v2] = result.imported;
  assert.equal((await call('novel_chapter',{id:zh.id,index:0})).paragraphs[0],'简体中文');
  const shelf = await call('novel_shelf');
  assert.equal(shelf.books.length,2);
  assert.equal(shelf.books.find(book=>book.id===ja.id).title,'山の物語 第1巻（電子版）');
  assert.deepEqual(shelf.collections.map(group=>[group.title, group.books]), [['山の物語',[ja.id,v2.id]]]);
  const detail = await call('novel_detail',{id:zh.id});
  assert.equal(detail.book.title,'群山物語 第一冊（精校版）');
  assert.equal(detail.book.languages,'zh');
});

test('书名缺少全称时可从题名别称或原版 ISBN 找到另一语言版', async () => {
  const { expand } = require('../services/novel/search-titles.cjs');
  const alternate = { title:'夏へのトンネル、さよならの出口', alternate:'通往夏天的隧道，再见的出口', author:'八目迷' };
  assert.equal((await expand('通往夏天', { bangumi: async()=>[alternate] }))[0],alternate.title);
  assert.equal((await expand('夏へのトンネル', { books:[alternate] }))[0],alternate.alternate);
  assert.deepEqual(await expand('夏へのトンネル', { books:[{title:alternate.title}] }),[alternate.title]);
  assert.equal((await expand('夏天的隧道', { books:[{title:alternate.alternate, isbn:'9789572653968,9784094518023,9572653962,4094518029'}] }))[0],
    '9784094518023');
});

test('中文独有的段落不影响整章完整性，也不进入译文', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-edition-extra-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const paths = ['ja', 'zh'].map(language => {
    const file = path.join(root, language + '.epub');
    fixture(file, '夕凪図書館', language, language === 'ja' ? [japanese[0], japanese[3]]
      : [chinese[0], '今天是特别页。', chinese[3]]);
    return file;
  });
  const { imported } = await dispatch({ action: 'novel_import', paths }, { root, db });
  const page = await dispatch({ action: 'novel_bilingual', id: imported[0].id, index: 0 }, { root, db });
  assert.deepEqual(page.sentences, { '0:0': chinese[0], '1:0': chinese[3] });
  assert.equal(page.perfect, true);
});

test('同作者、同类型的明确分卷 PDF 按卷次收纳，保留每卷独立条目，不混排小说漫画', () => {
  const {collections,groups}=require('../services/novel/editions.cjs');
  const rows=['comic','novel'].flatMap(kind=>[3,1,2].map(n=>({id:kind+n,title:'遠い星 第'+n+'巻',format:'pdf',author:'星野',classification:{kind}})));
  const stacks=collections(rows,new Map(rows.map(row=>[row.id,row])));
  assert.deepEqual(stacks.map(s=>s.books),[['comic1','comic2','comic3'],['novel1','novel2','novel3']]);
  assert.equal(groups(rows).length,6);
  const ambiguous=[...rows.slice(0,3),{...rows[0],id:'copy'}];
  assert.deepEqual(collections(ambiguous,new Map()),[]);
});

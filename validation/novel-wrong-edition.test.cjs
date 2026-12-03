// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架自动取封面和书目（店主，青空文库演示书）：
   - 小说文件配到了 Bangumi 的漫画改编版，封面是漫画版的（こころ、吾輩は猫である、銀河鉄道の夜）；
   - 去掉漫画版后《吾輩は猫である》又配到同名的另一位作者的小说；
   - Open Library 给的封面是一页白纸的扫描件（走れメロス）；
   - 漫画 PDF 文件里没写作者，书架显示「作者未知」，书名被书目的「(02)」写法顶替。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const online = require('../services/novel/online.cjs');
const editions = require('../services/novel/editions.cjs');

/* Bangumi 条目的原始样子 */
const subject = (id, name, platform, author) => ({ id, type: 1, name, name_cn: '', platform, date: '2010-01-01',
  images: { common: 'https://lain.bgm.tv/pic/cover/c/00/00/' + id + '_x.jpg' }, infobox: [{ key: '作者', value: author }] });
const source = subjects => ({
  cached: (_key, _ttl, load) => load(),
  request: async url => {
    const id = /\/subjects\/(\d+)/.exec(String(url))?.[1];
    return id ? subjects.find(item => item.id === Number(id)) : { data: subjects };
  }
});
const accept = (book, textual) => ({ accept: record => !online.wrongEdition(book, textual, record) });

test('有正文的小说文件不配漫画改编版：有小说条目就配小说，只有漫画版就不配', async () => {
  const book = { title: 'こころ', author: '夏目漱石' };
  const manga = subject(11, 'こころ', '漫画', '夏目漱石'), novel = subject(12, 'こころ', '小说', '夏目漱石');
  assert.equal((await online.matchCatalog(source([manga, novel]), 'bangumi', book, [], accept(book, true))).subjectId, 12);
  assert.equal(await online.matchCatalog(source([manga]), 'bangumi', book, [], accept(book, true)), null);
  /* 漫画文件（没有正文）照常配漫画条目 */
  assert.equal((await online.matchCatalog(source([manga]), 'bangumi', book, [], accept(book, false))).subjectId, 11);
  /* 没有这条规则时配到的就是排在前面的漫画版 */
  assert.equal((await online.matchCatalog(source([manga, novel]), 'bangumi', book)).subjectId, 11);
});

test('同名不同作者的条目不配：吾輩は猫である（夏目漱石）不是别人写的同名小说', async () => {
  const book = { title: '吾輩は猫である', author: '夏目漱石' };
  const parody = subject(21, '吾輩は猫である', '小说', 'ちょきんぎょ。');
  assert.equal(online.wrongEdition(book, true, online.normalizeSubject(parody)), true);
  assert.equal(await online.matchCatalog(source([parody]), 'bangumi', book, [], accept(book, true)), null);
  /* 写法不同的同一个人、罗马字译名、条目没写作者：都不算对不上 */
  assert.equal(online.wrongEdition({ title: 'こころ', author: '夏目 漱石' }, true, { platform: '小说', author: '夏目漱石' }), false);
  assert.equal(online.wrongEdition({ title: 'こころ', author: '夏目漱石' }, true, { platform: '小说', author: 'Natsume Sōseki' }), false);
  assert.equal(online.wrongEdition({ title: 'こころ', author: '夏目漱石' }, true, { platform: '小说', author: '' }), false);
  assert.equal(online.wrongEdition({ title: 'こころ', author: '夏目漱石 著 / 林少华 译' }, true, { platform: '小说', author: '夏目漱石' }), false);
});

/* 一张 JPEG：只有文件头和尺寸是真的，后面补到 size 字节 */
function jpeg(width, height, size) {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  return Buffer.concat([head, Buffer.alloc(size - head.length, 0x11)]);
}

test('一页白纸的扫描件不是封面：180×222 只有 1621 字节的图不用，正常的小封面照用', () => {
  assert.equal(online.blankCover(jpeg(180, 222, 1621)), true, '走れメロス 在 Open Library 上的那张');
  assert.equal(online.blankCover(jpeg(144, 204, 9874)), false, '同样小但有内容的封面');
  assert.equal(online.blankCover(jpeg(1082, 1395, 96267)), false);
  assert.equal(online.blankCover(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(900)])), false, '只认 JPEG');
});

test('书名：书目和自己的书名只是卷号写法不同，用自己的；译本照旧显示原名', () => {
  assert.equal(editions.canonicalTitle({ title: 'ブラックジャックによろしく 第2巻', originalTitle: 'ブラックジャックによろしく (02)' }), 'ブラックジャックによろしく 第2巻');
  assert.equal(editions.canonicalTitle({ title: 'ブラックジャックによろしく 第2巻', originalTitle: '' }), 'ブラックジャックによろしく 第2巻');
  assert.equal(editions.canonicalTitle({ title: '我是猫', originalTitle: '吾輩は猫である' }), '吾輩は猫である');
});

test('漫画 PDF 文件里没写作者：书架和详情页显示核对过的书目上的作者，不是「作者未知」', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-author-'));
  const { openStore } = require('../services/store.cjs'), library = require('../services/novel/library.cjs');
  const id = 'novel-8feb712761610d91', other = 'novel-0000000000000001';
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const add = db.prepare("INSERT INTO novels(id,title,author,languages,local_path,added_at,original) VALUES(?,?,?,?,?,1,'{}')");
  add.run(id, 'ブラックジャックによろしく 第2巻', '', 'ja', 'document.pdf');
  add.run(other, '別の漫画 第2巻', '', 'ja', 'document.pdf');
  for (const [book, record] of [[id, { subjectId: 82220, title: 'ブラックジャックによろしく (02)', author: '佐藤 秀峰', platform: '漫画' }],
    /* 书目是另一卷：没核对上，作者不采信 */
    [other, { subjectId: 5, title: '別の漫画 (07)', author: '別人', platform: '漫画' }]]) {
    fs.mkdirSync(path.join(root, 'data', 'novel-cache', book), { recursive: true });
    fs.writeFileSync(path.join(root, 'data', 'novel-cache', book, 'online-info.json'), JSON.stringify(record));
  }
  const shelf = library.shelf(db, root);
  const books = new Map((shelf.books || shelf).map(book => [book.id, book]));
  assert.deepEqual([books.get(id).title, books.get(id).author], ['ブラックジャックによろしく 第2巻', '佐藤 秀峰']);
  assert.deepEqual([books.get(other).title, books.get(other).author], ['別の漫画 第2巻', '']);
  const detail = library.detail(db, root, id).book;
  assert.deepEqual([detail.title, detail.author], ['ブラックジャックによろしく 第2巻', '佐藤 秀峰']);
});

/* ---- 审查意见（#1776） ---- */

test('搜索摘要不带平台：排第一的完整条目是漫画改编版时，接着试剩下的候选，不整本放弃', async () => {
  const book = { title: 'こころ', author: '夏目漱石' };
  const manga = subject(31, 'こころ', '漫画', '夏目漱石'), novel = subject(32, 'こころ', '小说', '夏目漱石');
  /* 搜索接口返回的是摘要：没有 platform 和作者；完整条目才有 */
  const summary = ({ id, type, name, name_cn, date, images }) => ({ id, type, name, name_cn, date, images });
  const partial = {
    cached: (_key, _ttl, load) => load(),
    request: async url => {
      const id = /\/subjects\/(\d+)/.exec(String(url))?.[1];
      return id ? [manga, novel].find(item => item.id === Number(id)) : { data: [summary(manga), summary(novel)] };
    }
  };
  assert.equal((await online.matchCatalog(partial, 'bangumi', book, [], accept(book, true)))?.subjectId, 32);
  /* 候选全都不对：没有可配的 */
  const onlyWrong = { ...partial, request: async url => /\/subjects\//.test(String(url)) ? manga : { data: [summary(manga)] } };
  assert.equal(await online.matchCatalog(onlyWrong, 'bangumi', book, [], accept(book, true)), null);
});

test('作者名字形不同不算另一个人：中文版写简体、书目写日文或繁体', () => {
  const novel = author => ({ platform: '小说', author });
  assert.equal(online.wrongEdition({ title: '白夜行', author: '东野圭吾' }, true, novel('東野圭吾')), false);
  assert.equal(online.wrongEdition({ title: '白夜行', author: '東野圭吾' }, true, novel('东野圭吾')), false);
  assert.equal(online.wrongEdition({ title: '挪威的森林', author: '村上春树' }, true, novel('村上春樹')), false);
  /* 对照表里没收的字（澤）：名字大半重合，仍然是同一个人 */
  assert.equal(online.wrongEdition({ title: 'x', author: '宫泽贤治' }, true, novel('宮澤賢治')), false);
  /* 真正的另一个人照样拒掉 */
  assert.equal(online.wrongEdition({ title: '吾輩は猫である', author: '夏目漱石' }, true, novel('ちょきんぎょ。')), true);
  assert.equal(online.wrongEdition({ title: 'x', author: '太宰治' }, true, novel('芥川龍之介')), true);
});

test('早就补全完的旧书也排进重新校正：补全状态里没有当前校正版本号的书要再过一遍', t => {
  const done = { status: 'matched', at: Date.now() };
  /* 各来源都查完、封面也有了：以前到这里就不再处理 */
  const finished = { sources: { bangumi: done, anilist: done, ndc: done }, cover: { status: 'matched', file: 'online-cover-000000000000.jpg', at: Date.now() }, pending: false };
  assert.equal(online.lookupDue(finished), true, '旧状态没有版本号');
  assert.equal(online.lookupDue({ ...finished, editionCheck: online.editionCheck }), false, '校正过的不再排队');
  assert.equal(online.lookupDue(null), false, '没有状态的新书走原来的首次补全');
  /* schedule 和 classify 都按它放行（原来两处都会在这之前跳过） */
  const source = fs.readFileSync(path.join(__dirname, '..', 'services', 'novel', 'online.cjs'), 'utf8');
  assert.match(source, /if \(last && !uncorrected\(last\) && !fetchMissingCover &&/);
  assert.match(source, /return uncorrected\(state\) \|\| classificationSources\.some/);
  assert.match(source, /const snapshot = \(\) => \(\{ sources: states, cover, editionCheck,/, '补全跑过以后把版本号写进状态');
});

test('手动重试 Bangumi：以图为主的 EPUB 漫画按漫画配，不被当成有正文的小说拒掉', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-retry-'));
  const { openStore } = require('../services/store.cjs');
  const id = 'novel-00000000000000c1';
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  db.prepare("INSERT INTO novels(id,title,author,languages,local_path,word_count,added_at,original) VALUES(?,?,?,?,?,?,1,'{}')")
    .run(id, 'よつばと!', 'あずまきよひこ', 'ja', 'comic.epub', 0);
  /* 八张图、没有字：classification.fileKind 认它是漫画 */
  const assets = path.join(root, 'data', 'novel-assets', id);
  fs.mkdirSync(assets, { recursive: true });
  for (let i = 0; i < 8; i++) fs.writeFileSync(path.join(assets, `img-${i}.png`), '');
  const classification = require('../services/novel/classification.cjs');
  assert.equal(classification.fileKind(root, db.prepare('SELECT * FROM novels WHERE id=?').get(id)), 'comic');
  const manga = subject(41, 'よつばと!', '漫画', 'あずまきよひこ');
  const runtime = { root, reviews: () => ({
    fetcher: async () => { throw Error('no network in tests'); },
    cached: (_key, _ttl, load) => load(),
    request: async url => /\/subjects\//.test(String(url)) ? manga : { data: [manga] }
  }) };
  assert.deepEqual(await online.retryBangumi(db, root, runtime, id), { matched: true });
  assert.equal(require('../services/novel/library.cjs').readOnlineInfo(root, id).subjectId, 41);
});

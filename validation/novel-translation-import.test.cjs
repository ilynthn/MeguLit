// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 店主：「要能够识别各种汉化过的格式啊，可以让用户自己导入，然后我们来做完美匹配」。
   网文对照可以导入用户自己手头的汉化（services/novel/translation-import.cjs 读文件，services/novel/webnovel/ 按话配、逐句对齐）。
   样本是 helpers/translation-samples.cjs 里自己编的三话小故事，按各种格式现做；原文站点换成替身，不连网，临时目录结束时删除。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const sample = require('./helpers/translation-samples.cjs');
const { readTranslation } = require('../services/novel/translation-import.cjs');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const webnovel = require('../services/novel/webnovel/index.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');

const tempRoot = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-translation-import-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const put = (dir, name, data) => {
  const file = path.join(dir, ...name.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
};
const told = book => book.chapters.map(chapter => [chapter.title, chapter.blocks.map(block => block.text)]);
const WHOLE = sample.CHAPTERS.map(chapter => [chapter.title, chapter.lines]);

/* ---------------- 读文件 ---------------- */

test('各种格式的整本汉化读出来是同样的三话：TXT 的各种编码、Markdown、网页另存、MHTML、DOCX、EPUB', async t => {
  const dir = tempRoot(t);
  const text = sample.wholeText();
  const formats = {
    'UTF-8 带 BOM.txt': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]),
    'UTF-8 不带 BOM.txt': Buffer.from(text),
    'GBK.txt': sample.gbk(text),
    'UTF-16LE 带 BOM.txt': sample.utf16le(text),
    'UTF-16LE 不带 BOM.txt': sample.utf16le(text, false),
    'UTF-16BE 带 BOM.txt': sample.utf16be(text),
    'UTF-16BE 不带 BOM.txt': sample.utf16be(text, false),
    '整本.md': sample.markdown(),
    '网页另存.html': sample.html(),
    '网页另存 GBK.htm': sample.gbk(sample.html(sample.CHAPTERS, 'gb2312')),
    '单个文件.mhtml': sample.mhtml(),
    '标题样式.docx': sample.docx(),
    '没有标题样式.docx': sample.docx(sample.CHAPTERS, false),
    '整本.epub': sample.epub(),
  };
  for (const [name, data] of Object.entries(formats)) {
    const book = await readTranslation([put(dir, name, data)]);
    assert.deepEqual(told(book), WHOLE, name + '：三话的话名和每一段');
    assert.deepEqual(book.skipped, [], name);
    assert.equal(book.files.length, 1, name);
  }
  assert.equal((await readTranslation([path.join(dir, 'GBK.txt')])).title, sample.BOOK, 'TXT 开头单独一行的《书名》是书名');
  assert.equal((await readTranslation([path.join(dir, '整本.epub')])).title, '整本', '没写书名的用文件名');
});

test('下载站留在文件里的东西不算正文：出处声明、网址、录入署名、站点导航、翻页条', async t => {
  const dir = tempRoot(t);
  const book = await readTranslation([put(dir, 'book.txt', sample.gbk(sample.wholeText()))]);
  const all = book.chapters.flatMap(chapter => chapter.blocks.map(block => block.text)).join('\n');
  assert.doesNotMatch(all, /24小时|www\.|录入|作者：/);
  const page = sample.html().replace('<div class="footer">', '<p>上一章 | 目录 | 下一章</p><p>加入书签 推荐本书</p><div class="footer">');
  const saved = await readTranslation([put(dir, 'page.html', page)]);
  assert.deepEqual(told(saved), WHOLE, '网页里的导航、脚本、样式、页脚都不在正文里');
  /* 内容已经是 UTF-8、<meta> 里还写着 GBK 的网页（另存、转存过的）照 UTF-8 读 */
  assert.deepEqual(told(await readTranslation([put(dir, 'resaved.html', sample.html(sample.CHAPTERS, 'gbk'))])), WHOLE);
  /* 正文里长长的一段碰巧带着「更多精彩」的不是出处声明 */
  const long = '他说更多精彩的故事还在后面，' + '于是大家又坐了下来，听他把那个关于旧书店的故事从头讲了一遍。'.repeat(3);
  const kept = await readTranslation([put(dir, 'long.txt', ['第一话 测试', '', long, '更多精彩请访问本站', ''].join('\n'))]);
  assert.deepEqual(told(kept), [['第一话 测试', [long]]]);
});

test('页面上藏起来的字不算正文：站点混在正文里的隐藏重复段落按存下来的样式规则去掉，只在特定条件下才藏的不动', async t => {
  const dir = tempRoot(t);
  const [first] = sample.CHAPTERS;
  /* 仿哔哩轻小说的章节页：每段带一个随机名字的属性，其中几段是别处段落的重复，靠脚本加的样式规则藏起来（规则不在网页源码里） */
  const decoys = new Map([[1, first.lines[4]], [3, first.lines[0]], [6, first.lines[2]]]);
  const paragraphs = [];
  first.lines.forEach((line, index) => {
    if (decoys.has(index)) paragraphs.push(`<p data-k9${index}00="">${decoys.get(index)}</p>`);
    paragraphs.push(`<p data-k1${index}00="">${line}</p>`);
  });
  paragraphs.push('<p data-k9600="">' + decoys.get(6) + '</p>');
  const page = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>x</title><style>.note{color:gray}</style></head><body><h1>${first.title}（2/3）</h1>
    <div id="TextContent" class="TextContent">${paragraphs.join('\n')}<p class="mobile-only">手机上才不显示的一段。</p><p class="folded">展开以后才显示的一段。</p>
    <p style="display: none">行内样式藏起来的一段。</p><p>正文外的<span style="font-size:0">看不见的字</span>一句。</p></div><p>上一页 点赞 目录 +书签 下一页</p></body></html>`;
  const hide = [1, 3, 6].map(index => `#TextContent p[data-k9${index}00] { position: absolute; transform: scale(0); }`).join('\n\n') +
    '\n@media (max-width: 600px) { #TextContent p.mobile-only { display: none; } }\n.collapsed p.folded { display: none; }\n#TextContent p[data-k1000]:hover { opacity: 0; }';
  const shown = [...first.lines, '手机上才不显示的一段。', '展开以后才显示的一段。', '正文外的一句。'];
  const saved = await readTranslation([put(dir, '单个文件.mhtml', sample.mhtml(null, { page, css: ['p { margin: 0px; }', hide] }))]);
  assert.deepEqual(told(saved), [[first.title, shown]], '浏览器另存的单个文件：藏起来的重复段落、行内隐藏的字、翻页条都不在；话名后面的页码去掉');
  /* 样式写在网页自己的 <style> 里的也认 */
  const inline = await readTranslation([put(dir, '网页.html', page.replace('<style>.note{color:gray}</style>', '<style>' + hide + '</style>'))]);
  assert.deepEqual(told(inline), [[first.title, shown]]);
  /* 没有样式可看（只存了网页源码）：不猜哪一段是藏起来的，重复的段落留着，交给逐句对齐去认 */
  const bare = await readTranslation([put(dir, '只有源码.html', page)]);
  assert.equal(bare.chapters[0].blocks.length, shown.length + decoys.size, '三段重复的都还在');
});

test('站点把一话分成几页、一页存一个文件的，按页码接回一话', async t => {
  const dir = tempRoot(t);
  const [first, second] = sample.CHAPTERS;
  const page = (title, lines) => `<html><head><meta charset="utf-8"></head><body><h1>${title}</h1><div id="TextContent">${lines.map(line => `<p>${line}</p>`).join('')}</div></body></html>`;
  put(dir, '存下来的网页/100.html', page(first.title + '（1/3）', first.lines.slice(0, 2)));
  put(dir, '存下来的网页/100_2.html', page(first.title + '（2/3）', first.lines.slice(2, 4)));
  put(dir, '存下来的网页/100_3.html', page(first.title + '（3/3）', first.lines.slice(4)));
  put(dir, '存下来的网页/101.html', page(second.title, second.lines));
  const book = await readTranslation([path.join(dir, '存下来的网页')]);
  assert.deepEqual(told(book), [[first.title, first.lines], [second.title, second.lines]]);
});

test('卷名记在后面各话上；第一个章名之前的长前言留着', async t => {
  const dir = tempRoot(t);
  const [first, second, third] = sample.CHAPTERS;
  const body = chapter => [chapter.title, ...chapter.lines.map(line => '　　' + line), ''];
  const book = await readTranslation([put(dir, 'volumes.txt', ['第一卷 雨', '', ...body(first), ...body(second), '第二卷 晴', '', ...body(third)].join('\n'))]);
  assert.deepEqual(book.chapters.map(chapter => [chapter.volume, chapter.title]),
    [['第一卷 雨', first.title], ['第一卷 雨', second.title], ['第二卷 晴', third.title]]);
  const preface = '这是一段写在第一话之前的前言。'.repeat(40);
  /* 卷名跟着存进本机那份，目录里按卷分组 */
  const root = tempRoot(t);
  await webnovel.importTranslation(root, { id: NCODE, paths: [path.join(dir, 'volumes.txt')] });
  assert.deepEqual((await webnovel.work(root, { id: NCODE }, site([]))).zh.chapters.map(chapter => chapter.volume), ['第一卷 雨', '第一卷 雨', '第二卷 晴']);
  const withPreface = await readTranslation([put(dir, 'preface.txt', [preface, '', ...body(first)].join('\n'))]);
  assert.deepEqual(withPreface.chapters.map(chapter => chapter.title), ['', first.title]);
});

test('一话一个文件：文件夹、文件名是 GBK 的压缩包、几种格式混着的压缩包，按文件名里的数字排', async t => {
  const dir = tempRoot(t);
  const numbers = [1, 2, 10];
  sample.CHAPTERS.forEach((chapter, index) => put(dir, `汉化/第${numbers[index]}话.txt`, sample.gbk(sample.chapterText(chapter))));
  put(dir, '汉化/封面.jpg', 'x');
  const folder = await readTranslation([path.join(dir, '汉化')]);
  assert.deepEqual(told(folder), sample.CHAPTERS.map((chapter, index) => [`第${numbers[index]}话`, chapter.lines]), '文件里没有章名的，话名取文件名；第 2 话排在第 10 话前面');
  assert.equal(folder.title, '汉化', '书名取文件夹名');
  put(dir, '汉化 v1.2/第1话.txt', sample.gbk(sample.chapterText(sample.CHAPTERS[0])));
  assert.equal((await readTranslation([path.join(dir, '汉化 v1.2')])).title, '汉化 v1.2', '文件夹名里的点不是扩展名');
  assert.deepEqual(folder.skipped, [], '文件夹里别的文件（图片）不算读不了的');

  const names = sample.CHAPTERS.map((chapter, index) => `某汉化组/第${numbers[index]}话 ${chapter.title.split(' ')[1]}.txt`);
  const packed = await readTranslation([put(dir, '打包.zip', sample.gbkZip(Object.fromEntries(names.map((name, index) => [name, sample.gbk(sample.chapterText(sample.CHAPTERS[index]))]))))]);
  assert.deepEqual(told(packed), sample.CHAPTERS.map((chapter, index) => [names[index].split('/')[1].replace('.txt', ''), chapter.lines]), '压缩包里没标 UTF-8 的中文文件名按 GBK 认');
  assert.equal(packed.title, '打包');

  const mixed = await readTranslation([put(dir, '混合.zip', sample.zip({
    '01.docx': sample.docx([sample.CHAPTERS[0]]), '02.epub': sample.epub([sample.CHAPTERS[1]]), '03.md': sample.markdown([sample.CHAPTERS[2]]), 'cover.png': 'x' }))]);
  assert.deepEqual(told(mixed), WHOLE, '压缩包里的 DOCX、EPUB、Markdown 各是一话，话名取文件里的章名');
  assert.deepEqual(mixed.files.map(file => file.format), ['docx', 'epub', 'md']);
});

test('EPUB 里一章被切成几个文件的接回一章', async t => {
  const dir = tempRoot(t);
  const [first, second] = sample.CHAPTERS;
  const page = (title, lines) => `<html><body>${title ? `<h2>${title}</h2>` : ''}${lines.map(line => `<p>${line}</p>`).join('')}</body></html>`;
  const files = { 'a.xhtml': page(first.title, first.lines.slice(0, 3)), 'b.xhtml': page('', first.lines.slice(3)), 'c.xhtml': page(second.title, second.lines) };
  const book = await readTranslation([put(dir, 'split.epub', sample.zip({
    'META-INF/container.xml': '<container><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>',
    'book.opf': `<package><metadata><dc:title>x</dc:title></metadata><manifest>${Object.keys(files).map((name, index) => `<item id="i${index}" href="${name}" media-type="application/xhtml+xml"/>`).join('')}</manifest>
      <spine>${Object.keys(files).map((_, index) => `<itemref idref="i${index}"/>`).join('')}</spine></package>`,
    ...files,
  }))]);
  assert.deepEqual(told(book), [[first.title, first.lines], [second.title, second.lines]]);
});

test('读不了的文件说清楚是哪个、为什么', async t => {
  const dir = tempRoot(t);
  const book = await readTranslation([put(dir, '扫描版.pdf', 'x'), put(dir, '空的.txt', ''), path.join(dir, '不存在.txt'), put(dir, '坏的.docx', 'not a zip'), put(dir, '坏的.epub', 'not a zip')]);
  assert.deepEqual(book.chapters, []);
  assert.deepEqual(Object.fromEntries(book.skipped.map(item => [item.name, item.reason])),
    { '扫描版.pdf': 'format', '空的.txt': 'empty', '不存在.txt': 'missing', '坏的.docx': 'damaged', '坏的.epub': 'damaged' });
});

/* ---------------- 导入之后：按话配、逐句对齐、判定 ---------------- */

const NCODE = 'n0000aa';
const ORIGIN = `https://ncode.syosetu.com/${NCODE}/`;
const tocPage = chapters => `<html><body><h1 class="p-novel__title">雨の日の古本屋</h1><div class="p-novel__author">作者：試験</div>
  <div class="p-eplist">${chapters.map((chapter, index) => `<div class="p-eplist__sublist"><a href="/${NCODE}/${index + 1}/" class="p-eplist__subtitle">${chapter.title}</a></div>`).join('')}</div></body></html>`;
const chapterPage = chapter => `<html><body><h1 class="p-novel__title">${chapter.title}</h1><div class="p-novel__body">
  <div class="js-novel-text p-novel__text">${chapter.lines.map(line => `<p>${line}</p>`).join('')}</div></div></body></html>`;
/* 原文站点的替身：只有这一部作品；别的地址（哔哩轻小说）一律 404。log 记下问过哪些地址 */
function site(log, chapters = sample.ORIGINAL) {
  const transport = async url => {
    log.push(url);
    if (url === ORIGIN) return { status: 200, body: tocPage(chapters) };
    const chapter = url.startsWith(ORIGIN) ? chapters[Number(url.slice(ORIGIN.length, -1)) - 1] : null;
    return chapter ? { status: 200, body: chapterPage(chapter) } : { status: 404, body: 'not found' };
  };
  return { fetcher: createFetcher({ transport, sleep: async () => {} }), proxy: '' };
}
/* 阅读页问一话时带的参数（web/novel-web.js openChapter） */
function ask(work, index) {
  const match = work.chapters[index];
  const zhChapter = match && match.zh !== null ? work.zh.chapters[match.zh] : null;
  return { id: NCODE, chapter: work.ja.chapters[index].id, zh: work.zh.id, candidates: match?.candidates, zhChapter: zhChapter?.id };
}
const pairs = result => result.align.rows.filter(row => row.t === 'p' && row.zh?.length).map(row => [row.ja.text, row.zh.join('')]);

test('导入整本 GBK 的 TXT：存在本机，按话配上，每一话逐句对上，判定 perfect；之后不再去找别的汉化', async t => {
  const root = tempRoot(t);
  const log = [];
  const options = site(log);
  const file = put(root, '下载/雨天的旧书店.txt', sample.gbk(sample.wholeText()));
  const imported = await webnovel.importTranslation(root, { id: NCODE, paths: [file] });
  assert.deepEqual(imported, { imported: true, title: sample.BOOK, chapters: 3, files: [{ name: '雨天的旧书店.txt', format: 'txt', chapters: 3 }], skipped: [] });
  assert.deepEqual(fs.readdirSync(path.join(root, 'data', 'novel-translations')), [NCODE + '.json'], '汉化存在本机的数据目录里');

  log.length = 0;
  const work = await webnovel.work(root, { id: NCODE }, options);
  assert.equal(work.zh.source, 'import');
  assert.equal(work.zh.title, sample.BOOK);
  assert.deepEqual(work.zh.chapters.map(chapter => chapter.title), sample.CHAPTERS.map(chapter => chapter.title));
  assert.deepEqual(work.chapters.map(match => [match.zh, match.sure]), [[0, true], [1, true], [2, true]], '三话按话名配上');
  assert.equal(work.perfect, null, '还没读过任何一话，没有判定');
  assert.deepEqual(work.zh.chapters[0], { id: '1', title: sample.CHAPTERS[0].title, volume: '' });

  for (let index = 0; index < 3; index++) {
    const result = await webnovel.chapter(root, ask(work, index), options);
    assert.equal(result.zh.route, 'import');
    assert.equal(result.align.perfect, true, `第 ${index + 1} 话逐句对上`);
    assert.deepEqual(result.align.coverage, { ja: 1, zh: 1 });
    assert.equal(result.align.rows.filter(row => row.state === 'missing').length, 0);
  }
  const second = await webnovel.chapter(root, ask(work, 1), options);
  assert.deepEqual(pairs(second).slice(0, 3), [
    ['雨は夕方になっても止まなかった。', '雨到了傍晚也没有停。'],
    ['「この傘を使いなさい。', '「这把伞你拿去用吧。'],
    ['返すのは明日でいい」', '明天再还就行。」'],
  ]);
  const judged = await webnovel.work(root, { id: NCODE }, options);
  assert.equal(judged.perfect, true);
  assert.deepEqual(judged.judged, { 1: true, 2: true, 3: true });
  assert.deepEqual([...new Set(log.map(url => new URL(url).host))], ['ncode.syosetu.com'], '导入了汉化就只取原文，汉化不出本机');
});

test('话名帮不上忙时凭正文找：文件名没有话名、顺序还是乱的，每一话仍然配到自己的汉化', async t => {
  const root = tempRoot(t);
  const options = site([]);
  /* 文件名按字母排出来是 第三话、第一话、第二话 */
  const order = [2, 0, 1];
  order.forEach((chapter, index) => put(root, `散件/${'abc'[index]}.txt`, sample.utf16le(sample.chapterText(sample.CHAPTERS[chapter]))));
  await webnovel.importTranslation(root, { id: NCODE, paths: [path.join(root, '散件')] });
  const work = await webnovel.work(root, { id: NCODE }, options);
  assert.deepEqual(work.zh.chapters.map(chapter => chapter.title), ['a', 'b', 'c']);
  assert.ok(work.chapters.every(match => !match.sure), '话名对不上，没有一话敢说配对了');
  for (let index = 0; index < 3; index++) {
    const result = await webnovel.chapter(root, ask(work, index), options);
    assert.equal(result.zhIndex, order.indexOf(index), `第 ${index + 1} 话的汉化在第 ${order.indexOf(index) + 1} 个文件里`);
    assert.equal(result.align.perfect, true);
  }
  /* 话名配错了的也一样：问第二话时带的是第一话的汉化，服务看正文对不上，换成对的那一话 */
  const corrected = await webnovel.check(root, { id: NCODE, chapter: '2', zh: 'import', zhChapter: String(order.indexOf(0) + 1) }, options);
  assert.deepEqual(corrected, { perfect: true, reason: '', coverage: { ja: 1, zh: 1 }, zhIndex: order.indexOf(1) });
});

test('用户手动配的话照用，哪怕正文对不上；对不上的话判定为不完美并说出配上了多少', async t => {
  const root = tempRoot(t);
  const options = site([]);
  await webnovel.importTranslation(root, { id: NCODE, paths: [put(root, 'book.md', sample.markdown())] });
  /* 手动把第一话配到第二话的汉化上 */
  webnovel.pair(root, { id: NCODE, chapter: '1', zhChapter: '2' });
  const work = await webnovel.work(root, { id: NCODE }, options);
  assert.deepEqual(work.chapters[0], { zh: 1, score: 1, sure: true, manual: true });
  const wrong = await webnovel.chapter(root, ask(work, 0), options);
  assert.equal(wrong.zh.title, sample.CHAPTERS[1].title, '手动配的不替用户改');
  assert.equal(wrong.align.perfect, false);
  assert.equal(wrong.align.reason, 'edition');
  const judged = await webnovel.work(root, { id: NCODE }, options);
  assert.equal(judged.perfect, false);
  assert.deepEqual(judged.judged, { 1: false });
  assert.deepEqual(judged.coverage[1], [wrong.align.coverage.ja, wrong.align.coverage.zh], '界面拿这个解释差在哪');
  /* 「这一话没有汉化」 */
  webnovel.pair(root, { id: NCODE, chapter: '1', zhChapter: null });
  const none = await webnovel.chapter(root, { id: NCODE, chapter: '1', zh: 'import' }, options);
  assert.equal(none.zh, null);
  assert.deepEqual(await webnovel.check(root, { id: NCODE, chapter: '1', zh: 'import' }, options), { perfect: null, reason: 'none', coverage: { ja: 0, zh: 0 }, zhIndex: null });
});

test('汉化比原文多出几话、少几话都行：没有汉化的话就是没有，不硬配', async t => {
  const root = tempRoot(t);
  /* 原文四话（第四话是另一个故事），汉化只有前两话 */
  const extra = { title: '第四話　図書館の夜', lines: ['図書館は夜になると静かだった。', '司書の健太は机の上の地図を広げた。', '「北の塔まで歩いて四日かかる」', '彼は鉛筆で赤い線を引いた。',
    '窓の外では雪が降り始めていた。', '健太は地図をたたんで、ランプの火を消した。'] };
  const options = site([], [...sample.ORIGINAL, extra]);
  await webnovel.importTranslation(root, { id: NCODE, paths: [put(root, 'two.txt', sample.wholeText(sample.CHAPTERS.slice(0, 2)))] });
  const work = await webnovel.work(root, { id: NCODE }, options);
  assert.equal(work.ja.chapters.length, 4);
  assert.equal(work.zh.chapters.length, 2);
  assert.equal((await webnovel.chapter(root, ask(work, 0), options)).align.perfect, true);
  const absent = await webnovel.chapter(root, { id: NCODE, chapter: '4', zh: 'import' }, options);
  assert.equal(absent.zh, null, '第四话在汉化里没有');
  assert.equal(absent.align.perfect, false);
  assert.equal(absent.align.reason, 'none');
  assert.deepEqual((await webnovel.work(root, { id: NCODE }, options)).judged, { 1: true }, '没有汉化的话不算进判定');
});

test('重新导入换掉原来的汉化和判定；移除以后回到原来的找法；读不出正文的不动原来的', async t => {
  const root = tempRoot(t);
  const options = site([]);
  const db = openStore(root);
  const call = request => dispatch(request, { root, db, web: options });
  try {
    const first = await call({ action: 'novel_web_import', id: NCODE, paths: [put(root, 'book.txt', sample.wholeText())] });
    assert.equal(first.imported, true);
    const work = await webnovel.work(root, { id: NCODE }, options);
    await webnovel.chapter(root, ask(work, 0), options);
    assert.deepEqual((await webnovel.work(root, { id: NCODE }, options)).judged, { 1: true });

    const empty = await call({ action: 'novel_web_import', id: NCODE, paths: [put(root, 'empty.txt', '')] });
    assert.equal(empty.imported, false);
    assert.deepEqual(empty.skipped, [{ name: 'empty.txt', reason: 'empty' }]);
    assert.equal((await webnovel.work(root, { id: NCODE }, options)).zh.title, sample.BOOK, '没读出正文，原来导入的还在');

    const again = await call({ action: 'novel_web_import', id: NCODE, paths: [put(root, '新版.epub', sample.epub())] });
    assert.equal(again.imported, true);
    const replaced = await webnovel.work(root, { id: NCODE }, options);
    assert.equal(replaced.zh.title, '新版');
    assert.deepEqual(replaced.judged, {}, '换了汉化，原来的判定作废');

    assert.deepEqual(await call({ action: 'novel_web_import_remove', id: NCODE }), { removed: true });
    assert.equal(fs.existsSync(path.join(root, 'data', 'novel-translations', NCODE + '.json')), false);
    assert.equal(fs.existsSync(path.join(root, '新版.epub')), true, '只删 MeguLit 自己存的那份，用户的文件不动');
    assert.notEqual((await webnovel.work(root, { id: NCODE }, options)).zh?.source, 'import');
    await assert.rejects(call({ action: 'novel_web_import', id: '不是作品号', paths: ['x'] }), /WEBNOVEL_BAD_ID/);
  } finally { db.close(); }
});

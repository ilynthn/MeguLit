// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/source-fixture.cjs');
/* 网文插图（店主 2026-12-06：「明明哔哩轻小说是全插图的 直接给我用起来啊」）：
   - 哔哩轻小说正文里的插图不一定包在 <p> 里（裸 <img>、懒加载 data-src、协议相对地址、里层 div），按原顺序取出，图后面的字不丢；
   - 汉化里的插图按原位置插回对照行；这一卷开头「插图」章的彩页放在卷首第一话最前面，别的话不放；
   - 成为小说家吧的挿絵（みてみん，协议相对地址）照常取出；
   - novel_web_image：只取两个书源和图床的图，带书源页面作 Referer，落盘缓存，同一张图第二次不再下载；不是图片的响应不收。
   书源页面是按 2026-12 实际结构写的最小样例，不连网。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFetcher } = require('../services/novel/webnovel/fetch.cjs');
const linovelib = require('../services/novel/webnovel/linovelib.cjs');
const syosetu = require('../services/novel/webnovel/syosetu.cjs');
const { alignChapter } = require('../services/novel/webnovel/align.cjs');
const webnovel = require('../services/novel/webnovel/index.cjs');

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const page = (content, next = '/novel/73/10686.html') => `<html><body><div id="mlfy_main_text"><h1>插图</h1><div id="TextContent" class="TextContent">${content}
  <center id="show-more-images" style="cursor: pointer;"><ruby>※黑白插图已内嵌正文※<rt>+点击可查看完整插图！</rt></ruby></center></div></div>
  <div class="mlfy_page"><a href="/novel/73/catalog">目录</a><a href="${next}">下一页</a></div></body></html>`;

test('哔哩轻小说正文里的插图：裸 img、懒加载、协议相对、里层 div 都按原顺序取出，图后面的字不丢', () => {
  const { blocks } = linovelib.parsePage(page(`<p>　　第一段。</p>
    <img src="/images/loading.svg" data-src="https://img3.readpai.invalid/0/73/122736/1.jpg" class="imagecontent">
    <div id="hidden-images" style="display:none"><img src="//img3.readpai.invalid/0/73/122736/2.jpg"></div>
    <p>第二段<img src="https://img3.readpai.invalid/0/73/122736/3.webp">第三段</p>`), '73', '122736');
  assert.deepEqual(blocks, [
    { t: 'p', text: '　　第一段。' },
    { t: 'img', src: 'https://img3.readpai.invalid/0/73/122736/1.jpg' },
    { t: 'img', src: 'https://img3.readpai.invalid/0/73/122736/2.jpg' },
    { t: 'p', text: '第二段' },
    { t: 'img', src: 'https://img3.readpai.invalid/0/73/122736/3.webp' },
    { t: 'p', text: '第三段' },
  ]);
  assert.equal(linovelib.imageSource('<img src="/images/book-cover-no.svg">'), '', '占位图不算插图');
});

test('成为小说家吧的挿絵（みてみん）照常取出', () => {
  const body = `<h1 class="p-novel__title">第一話</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text">
    <p id="L1">本文。</p><p id="L2"><a href="//12345.mitemin.net/i99999/" target="_blank"><img src="//12345.mitemin.net/userpageimage/viewimagebig/icode/i99999/" alt="挿絵(By みてみん)" border="0"></a></p><p id="L3">続き。</p></div></div>`;
  const { blocks } = syosetu.parseChapter(body);
  assert.deepEqual(blocks.map(block => block.t), ['p', 'img', 'p']);
  assert.equal(blocks[1].src, 'https://12345.mitemin.net/userpageimage/viewimagebig/icode/i99999/');
});

test('汉化里的插图插回原位置：跟在它前面那段汉化所在的行后面', () => {
  const ja = [{ t: 'p', text: '朝の光が窓から差し込んだ。' }, { t: 'p', text: '彼女は小さな声で言った。' }, { t: 'p', text: '扉を開けた。' }];
  const zh = [{ t: 'img', src: 'https://img3.readpai.invalid/a.jpg' }, { t: 'p', text: '清晨的阳光从窗户照进来。' }, { t: 'p', text: '她小声说道。' },
    { t: 'img', src: 'https://img3.readpai.invalid/b.jpg' }, { t: 'img', src: 'https://img3.readpai.invalid/c.jpg' }, { t: 'p', text: '推开了门。' }];
  const { rows } = alignChapter(ja, zh);
  const shape = rows.map(row => row.t === 'img' ? row.src.slice(-5) : row.zh?.[0] || row.ja?.text);
  assert.deepEqual(shape, ['a.jpg', '清晨的阳光从窗户照进来。', '她小声说道。', 'b.jpg', 'c.jpg', '推开了门。']);
  assert.ok(rows.filter(row => row.t === 'img').every(row => row.side === 'zh'));
});

function fixture(t, pages, root = '') {
  if (!root) {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-web-img-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  }
  const seen = [];
  const transport = async (url, options) => {
    seen.push({ url, referer: options.headers?.Referer, encoding: options.encoding || 'utf8' });
    const hit = pages[url];
    if (!hit) return { status: 404, body: 'not found' };
    if (Buffer.isBuffer(hit)) return { status: 200, body: hit.toString(options.encoding || 'utf8') };
    return { status: 200, body: hit };
  };
  const fetcher = createFetcher({ root, transport, sleep: async () => {} });
  return { root, seen, options: { fetcher, proxy: '' } };
}

test('「插图」章的彩页只放在这一卷第一话的最前面', async t => {
  const catalog = `<div class="volume"><h2>第一卷</h2><ul><li class="col-4"><a href="/novel/73/122736.html">插图</a></li>
    <li class="col-4"><a href="/novel/73/10686.html">序章</a></li><li class="col-4"><a href="/novel/73/10687.html">第一话</a></li></ul></div>`;
  const book = '<meta property="og:novel:book_name" content="小书痴的下克上"><meta property="og:novel:author" content="香月美夜">';
  const { root, options } = fixture(t, {
    'https://ncode.syosetu.com/n4830bu/1/': `<h1 class="p-novel__title">プロローグ</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text"><p>図書館で古い本を読んだ。</p></div></div>`,
    'https://ncode.syosetu.com/n4830bu/2/': `<h1 class="p-novel__title">一</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text"><p>本文二。</p></div></div>`,
    'https://www.linovelib.invalid/novel/73.html': book,
    'https://www.linovelib.invalid/novel/73/catalog': catalog,
    'https://www.linovelib.invalid/novel/73/122736.html': page('<img src="https://img3.readpai.invalid/0/73/122736/1.jpg"><img src="https://img3.readpai.invalid/0/73/122736/2.jpg">', '/novel/73/10686.html'),
    'https://www.linovelib.invalid/novel/73/10686.html': page('<p>在图书馆读了旧书。</p>', '/novel/73/10687.html'),
    'https://www.linovelib.invalid/novel/73/10687.html': page('<p>正文二。</p>', '/novel/73/10688.html'),
  });
  const first = await webnovel.chapter(root, { id: 'n4830bu', chapter: '1', zh: '73', zhChapter: '10686' }, options);
  assert.deepEqual(first.align.rows.slice(0, 2).map(row => [row.t, row.src, row.plate]), [
    ['img', 'https://img3.readpai.invalid/0/73/122736/1.jpg', true], ['img', 'https://img3.readpai.invalid/0/73/122736/2.jpg', true]], '卷首第一话前面是彩页');
  assert.equal(first.align.rows[2].zh?.[0], '在图书馆读了旧书。', '彩页后面接正文');
  const second = await webnovel.chapter(root, { id: 'n4830bu', chapter: '2', zh: '73', zhChapter: '10687' }, options);
  assert.equal(second.align.rows.filter(row => row.t === 'img').length, 0, '同一卷后面的话不再放彩页');
  assert.deepEqual(second.volumePictures, first.align.rows.filter(row => row.plate).map(row => row.src), '本话原文无图时，插图页签仍有本卷彩页');
});

test('标题不同的候选章凭正文配对，保留插图位置，文库删去的一句留给补译', async t => {
  const ja = '<div class="js-novel-text p-novel__text"><p>山頂の天文台に着いた。銀河を撮影した。</p><p>赤道儀を調整した。</p></div>';
  const catalog = '<div class="volume"><h2>第一卷</h2><li class="col-4"><a href="/novel/73/101.html">图书馆</a></li><li class="col-4"><a href="/novel/73/102.html">星空</a></li></div>';
  const src = 'https://img3.readpai.invalid/sky.jpg';
  const { root, options } = fixture(t, {
    'https://ncode.syosetu.com/n4830bu/1/': ja,
    'https://www.linovelib.invalid/novel/73.html': '<meta property="og:novel:book_name" content="星">',
    'https://www.linovelib.invalid/novel/73/catalog': catalog,
    'https://www.linovelib.invalid/novel/73/101.html': page('<p>翻开旧书。</p><p>红色的油墨。</p>'),
    'https://www.linovelib.invalid/novel/73/102.html': page('<p>抵达山顶的天文台。</p><img src="' + src + '"><p>调整赤道仪。</p>'),
  });
  const { matchChapters } = require('../services/novel/webnovel/match.cjs');
  const [match] = matchChapters([{ title: '第一話「観測」' }], [{ title: '第一话「图书馆」' }, { title: '星空' }]);
  assert.deepEqual(match.candidates, [0, 1], '相同的话数不能独自确定章节');
  const result = await webnovel.chapter(root, { id: 'n4830bu', chapter: '1', zh: '73', candidates: match.candidates }, options);
  assert.equal(result.zh?.id, '102');
  const rows = result.align.rows;
  assert.deepEqual(rows.filter(row => row.ja).map(row => [row.ja.text, row.zh]), [
    ['山頂の天文台に着いた。', ['抵达山顶的天文台。']], ['銀河を撮影した。', []], ['赤道儀を調整した。', ['调整赤道仪。']],
  ]);
  const image = rows.findIndex(row => row.src === src);
  assert.ok(image > 0 && image < rows.findIndex(row => row.ja?.text.startsWith('赤道儀')));
  const wrong = await webnovel.chapter(root, { id: 'n4830bu', chapter: '1', zh: '73', candidates: [0] }, options);
  assert.equal(wrong.zh, null);
});

test('novel_web_image：带书源页面作 Referer，落盘缓存，第二次不再下载；别的站和不是图片的响应都不收', async t => {
  const url = 'https://img3.readpai.invalid/0/73/122736/1.jpg';
  const mitemin = 'https://12345.mitemin.net/userpageimage/viewimagebig/icode/i99999/';
  const html = 'https://img3.readpai.invalid/0/73/122736/oops.jpg';
  const { root, seen, options } = fixture(t, { [url]: PNG, [mitemin]: PNG, [html]: '<html>验证</html>' });
  const first = await webnovel.image(root, { url }, options);
  assert.equal(first.mime, 'image/png');
  assert.deepEqual(Buffer.from(first.data, 'base64'), PNG, '图片原样回来（二进制没被当文字读坏）');
  assert.equal(first.cached, false);
  assert.deepEqual(seen.map(entry => [entry.referer, entry.encoding]), [['https://www.linovelib.invalid/', 'base64']], '哔哩的图带哔哩的 Referer');

  /* 换一个抓取器（像重新打开 MeguLit）：读的是磁盘缓存 */
  const again = fixture(t, {}, root);
  const cached = await webnovel.image(root, { url }, again.options);
  assert.equal(cached.cached, true);
  assert.deepEqual(Buffer.from(cached.data, 'base64'), PNG);
  assert.equal(again.seen.length, 0, '缓存命中不再请求');

  await webnovel.image(root, { url: mitemin }, options);
  assert.equal(seen.at(-1).referer, 'https://ncode.syosetu.com/', 'みてみん的图带小说家吧的 Referer');

  assert.equal((await webnovel.image(root, { url: html }, options)).error, 'WEBNOVEL_RESPONSE', '不是图片的响应不收');
  await assert.rejects(webnovel.image(root, { url: 'https://example.com/a.jpg' }, options), /URL_NOT_ALLOWED/);
  await assert.rejects(webnovel.image(root, { url: 'http://img3.readpai.invalid/a.jpg' }, options), /URL_NOT_ALLOWED/);
});

test('同一句汉化出现两次时，插图跟着它真正前面那一段（按段落序号，不按文字）', () => {
  const ja = [{ t: 'p', text: 'うん。' }, { t: 'p', text: '図書館に行こう。' }, { t: 'p', text: 'うん。' }, { t: 'p', text: '扉を開けた。' }];
  const zh = [{ t: 'p', text: '嗯。' }, { t: 'p', text: '去图书馆吧。' }, { t: 'p', text: '嗯。' }, { t: 'img', src: 'https://img3.readpai.invalid/x.jpg' }, { t: 'p', text: '推开了门。' }];
  const { rows } = alignChapter(ja, zh);
  const at = rows.findIndex(row => row.t === 'img');
  assert.equal(rows[at - 1].ja?.text, 'うん。', '图前面是第二个「嗯。」那一行');
  assert.equal(rows.slice(0, at).filter(row => row.zh?.includes('嗯。')).length, 2, '两个「嗯。」都在图前面');
  assert.equal(rows[at + 1].zh?.[0], '推开了门。');
});

test('段内独立标点不占译文行，随后插图仍紧跟最后一句汉化', () => {
  const src = 'https://img3.readpai.invalid/galaxy.jpg';
  const p = text => ({ t: 'p', text });
  for (const separator of ['……。', '']) {
    const ja = [p('山頂に着いた。' + separator + '銀河を見た。'), p('天文台に戻った。')];
    const zh = [p('到了山顶。' + separator + '看到了银河。'), { t: 'img', src }, p('回到天文台。')];
    const { rows } = alignChapter(ja, zh);
    /* 只有标点的一截跟着前一句，不单独占一行 */
    assert.deepEqual(rows.flatMap(row => row.t === 'img' ? [row.src] : row.zh), [
      '到了山顶。' + separator, '看到了银河。', src, '回到天文台。',
    ]);
  }
});

test('HTTP 只拿到前几段 / 插图块没给：标出要用隐藏 WebView 取整章；取回的各页存进按章缓存，再读就是完整的', async t => {
  const truncated = `<html><body><div id="mlfy_main_text"><h1>序章</h1><div id="TextContent" class="TextContent"><p>第一段。</p><p>第二段……（內容加載失敗！請刷新或更換瀏覽器）</p></div></div>
    <div class="mlfy_page"><a href="/novel/73/10687.html">下一页</a></div></body></html>`;
  const catalog = `<div class="volume"><h2>第一卷</h2><ul><li class="col-4"><a href="/novel/73/122736.html">插图</a></li><li class="col-4"><a href="/novel/73/10686.html">序章</a></li></ul></div>`;
  const { root, options } = fixture(t, {
    'https://ncode.syosetu.com/n4830bu/1/': `<h1 class="p-novel__title">プロローグ</h1><div class="p-novel__body"><div class="js-novel-text p-novel__text"><p>一。</p><p>二。</p><p>三。</p></div></div>`,
    'https://www.linovelib.invalid/novel/73.html': '<meta property="og:novel:book_name" content="小书痴的下克上">',
    'https://www.linovelib.invalid/novel/73/catalog': catalog,
    'https://www.linovelib.invalid/novel/73/122736.html': page('<p>插图页说明</p>', '/novel/73/10686.html'),
    'https://www.linovelib.invalid/novel/73/10686.html': truncated,
  });
  const request = { id: 'n4830bu', chapter: '1', zh: '73', zhChapter: '10686' };
  const first = await webnovel.chapter(root, request, options);
  assert.equal(first.zh.complete, false);
  assert.deepEqual(first.browser.map(job => [job.chapter, job.url]), [
    ['10686', 'https://www.linovelib.invalid/novel/73/10686.html'], ['122736', 'https://www.linovelib.invalid/novel/73/122736.html']],
  '正文被截断的这一话、插图块没给的「插图」章都要用隐藏 WebView 取');

  /* 隐藏 WebView 取回的整页（浏览器里的结构：正文完整，插图块在） */
  const full = (n, more) => `<div id="mlfy_main_text" data-shown="1"><h1>序章</h1><div id="TextContent" class="TextContent"><p>第一段。</p><p>第二段。</p>${more}</div></div><div class="mlfy_page"><a href="/novel/73/10686_${n + 1}.html">下一页</a></div>`;
  const saved = webnovel.savePages(root, { zh: '73', chapter: '10686', pages: [full(1, '<p>第三段。</p>'), full(2, '<p>第四段。</p>')] });
  assert.deepEqual([saved.saved, saved.complete, saved.paragraphs], [true, true, 6]);
  webnovel.savePages(root, { zh: '73', chapter: '122736', pages: [`<div id="mlfy_main_text" data-shown="1"><h1>插图</h1><div id="TextContent" class="TextContent"><p>插图页说明</p>
    <img src="https://img3.readpai.invalid/0/73/122736/263442.jpg"><div id="hidden-images"><img data-src="https://img3.readpai.invalid/0/73/122736/263443.jpg"></div></div></div>`] });

  const again = await webnovel.chapter(root, request, options);
  assert.equal(again.zh.complete, true, '缓存里的整章是完整的');
  assert.equal(again.browser, undefined, '有了整章缓存不再要 WebView');
  assert.equal(again.align.stats.truncated, 0, '不再有「哔哩未提供这一段」');
  assert.deepEqual(again.align.rows.filter(row => row.t === 'img').map(row => row.src.slice(-10)), ['263442.jpg', '263443.jpg'], '卷首彩页是 WebView 取回的插图');
  assert.throws(() => webnovel.savePages(root, { zh: '73', chapter: '10686', pages: ['<html>no content</html>'] }), /WEBNOVEL_RESPONSE/, '不是章节页的 HTML 不收');
  assert.throws(() => webnovel.savePages(root, { zh: '73', chapter: '../x', pages: [full(1, '')] }), /WEBNOVEL_BAD_ID/);
});

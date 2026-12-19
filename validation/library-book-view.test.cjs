// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库里只筛小说 / 只筛漫画时的视图（web/library-book-view.js）和库里小说、漫画详情页的头部（web/library-book-head.js），
   以及「读到处摘一段」的只读接口（novel_progress_excerpt）和浅色主题下详情页主按钮的对比度。
   无头 Edge 跑真实的服务和 web/（临时数据目录，书名、正文、PDF、封面都是测试里现做的，不联网）；没装 Edge 时跳过。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);
const NOW = Math.floor(Date.now() / 1000);

/* 一张纯色 PNG（宽 × 高），当封面用 */
function png(width, height, [r, g, b]) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = bytes => { let c = 0xffffffff; for (const byte of bytes) c = table[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
}

/* 每页一张满版的灰度杂点小图（书架按「图多字少」认成漫画；太平的图会被当成空白封面），一页一个样 */
function pdf(pages) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages} >>`];
  for (let i = 0; i < pages; i++) {
    const page = 3 + i * 3, stream = 'q 200 0 0 280 0 0 cm /Im1 Do Q', gray = Array.from({ length: 48 * 48 }, (_, n) => String.fromCharCode((n * 73 + i * 41 + ((n * n) >> 3)) & 255)).join('');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 280] /Resources << /XObject << /Im1 ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /XObject /Subtype /Image /Width 48 /Height 48 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${gray.length} >>\nstream\n${gray}\nendstream`);
  }
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((object, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = out.length;
  return out + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(at => String(at).padStart(10, '0') + ' 00000 n \n').join('')
    + `trailer\n<< /Root 1 0 R /Size ${objects.length + 1} >>\nstartxref\n${xref}\n%%EOF\n`;
}

const ID = { letter: 'novel-a000000000000001', wind: 'novel-a000000000000002', blank: 'novel-a000000000000003', small: 'novel-a000000000000004',
  vol1: 'novel-c000000000000001', vol2: 'novel-c000000000000002', lone: 'novel-c000000000000003' };
/* 读到第二章第二段中间：前一段 7 个字（「冬の朝だった。」），offset 落在第二段里 */
const PARAGRAPHS = ['冬の朝だった。', '手紙（てがみ）を開くと、懐かしい字が並んでいた。', '', '窓の外では雪が降り続いている。', '誰かが階段を上ってくる音がした。'];
const RUBY = [[], [[0, 2, 'てがみ', 7]], [], [], []];

function seed(db, root) {
  const insert = db.prepare('INSERT INTO novels(id,title,author,cover,languages,local_path,added_at,last_opened_at,original) VALUES(?,?,?,?,?,?,?,?,?)');
  const asset = (id, name, bytes) => { const dir = path.join(root, 'data', 'novel-assets', id); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), bytes); return name; };
  const progress = db.prepare('INSERT INTO novel_progress(novel_id,chapter_idx,char_offset,page,percent,updated_at) VALUES(?,?,?,?,?,?)');
  const chapter = db.prepare('INSERT INTO novel_chapters(novel_id,idx,title,chars) VALUES(?,?,?,?)');
  insert.run(ID.letter, '夜明けの手紙', '試験 作者', asset(ID.letter, 'cover.png', png(300, 420, [90, 60, 70])), 'ja', path.join(root, 'letter.txt'), 1, NOW - 100, '{}');
  insert.run(ID.wind, '風の便り', '別の 作者', '', 'ja', path.join(root, 'wind.txt'), 2, NOW - 200, '{}');
  insert.run(ID.blank, '白紙の地図', '', '', 'ja', path.join(root, 'blank.txt'), 3, null, '{}');
  insert.run(ID.small, '小さな表紙', '試験 作者', asset(ID.small, 'cover.png', png(40, 56, [40, 80, 120])), 'ja', path.join(root, 'small.txt'), 4, null, '{}');
  for (let idx = 0; idx < 14; idx++) chapter.run(ID.letter, idx, `第${idx + 1}章`, 1200 + idx);
  /* 书架导入时会记下章数；进度存盘按它限定章号（novel_progress_save） */
  db.prepare('UPDATE novels SET chapter_count=? WHERE id=?').run(14, ID.letter);
  for (let idx = 0; idx < 12; idx++) chapter.run(ID.wind, idx, idx === 11 ? '第十二話「港の灯り」' : `第${idx + 1}話`, 900);
  progress.run(ID.letter, 1, 10, 0, 0.12, NOW - 100);
  progress.run(ID.wind, 11, 0, 0, 0.9, NOW - 200);
  const cache = path.join(root, 'data', 'novel-cache', ID.letter);
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(path.join(cache, '1.json'), JSON.stringify({ version: 1, title: '第2章', paragraphs: PARAGRAPHS, ruby: RUBY, images: [] }));

  const comic = JSON.stringify({ bookKind: 'comic' });
  const book = (id, title, pages, opened, withCover = true) => {
    const file = path.join(root, id + '.pdf');
    fs.writeFileSync(file, pdf(pages), 'latin1');
    insert.run(id, title, '漫画 作者', withCover ? asset(id, 'cover.png', png(120, 168, [150, 110, 60])) : '', 'ja', file, 10, opened, comic);
  };
  book(ID.vol1, '星のしずく 第1巻', 6, NOW - 400);
  book(ID.vol2, '星のしずく 第2巻', 8, NOW - 50);
  /* 没有封面：详情页第一次打开时由 PDF 第一页生成 */
  book(ID.lone, '灯台守の夜', 4, null, false);
  progress.run(ID.vol1, 0, 0, 5, 1, NOW - 400);
  progress.run(ID.vol2, 0, 0, 2, 0.3, NOW - 50);
}

test('读到处摘一段：从进度所在的段落开始，带注音；没缓存正文只给章名；只读，不动最近打开时间', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-book-excerpt-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  const store = require('../services/store.cjs'), library = require('../services/novel/library.cjs');
  const db = store.openStore(root);
  try {
    seed(db, root);
    const before = db.prepare('SELECT last_opened_at FROM novels WHERE id=?').get(ID.letter).last_opened_at;
    const excerpt = library.progressExcerpt(db, root, ID.letter);
    assert.equal(excerpt.chapterIdx, 1);
    assert.equal(excerpt.chapterTitle, '第2章');
    assert.equal(excerpt.paragraphs[0].text, PARAGRAPHS[1], '从读到的那一段开始，不是章首');
    assert.deepEqual(excerpt.paragraphs[0].ruby, RUBY[1], '注音区间跟着段落');
    assert.ok(excerpt.paragraphs.every(one => one.text.trim()), '空段落跳过');
    assert.equal(db.prepare('SELECT last_opened_at FROM novels WHERE id=?').get(ID.letter).last_opened_at, before);
    const title = library.progressExcerpt(db, root, ID.wind);
    assert.deepEqual([title.chapterIdx, title.chapterTitle, title.paragraphs], [11, '第十二話「港の灯り」', []]);
    assert.throws(() => library.progressExcerpt(db, root, 'novel-ffffffffffffffff'), /NOVEL_NOT_FOUND/);
    const shelf = library.shelf(db, root, 'zh').books;
    const vol2 = shelf.find(one => one.id === ID.vol2), lone = shelf.find(one => one.id === ID.lone);
    assert.equal(vol2.progress.page, 2, '书架带上读到的页号');
    assert.deepEqual(vol2.volume, { key: '星のしずく', name: '星のしずく', number: 2 });
    assert.equal(lone.progress, null);
  } finally {
    db.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('漫画按系列分：卷号凑成系列、按卷号排，最近读的卷是当前卷；旧书架数据没有页号时 page 是 null', async () => {
  const { comicSeries } = await web('library-book-view.js');
  const { bookItem } = await web('library-items.js');
  const comic = (id, title, opened, volume, extra = {}) => bookItem({ id, title, classification: { kind: 'comic' }, format: 'pdf', lastOpenedAt: opened,
    progress: opened ? { percent: 0.5, page: 3, ...extra } : null, ...(volume ? { volume: { key: 'k', name: 'シリーズ', number: volume } } : {}) });
  const books = [comic('b3', 'シリーズ 3', 30, 3), comic('b1', 'シリーズ 1', 10, 1), comic('b2', 'シリーズ 2', 50, 2), comic('x', '単発', 0, null)];
  const { series, singles } = comicSeries(books, []);
  assert.equal(series.length, 1);
  assert.deepEqual(series[0].books.map(one => one.bookId), ['b1', 'b2', 'b3']);
  assert.equal(series[0].current.bookId, 'b2');
  assert.deepEqual(singles.map(one => one.bookId), ['x']);
  const old = bookItem({ id: 'o', title: 'o', classification: { kind: 'comic' }, format: 'pdf', progress: { percent: 0.4, chapterIdx: 0 } });
  assert.equal(old.page, null, '旧数据缺 page');
  const stacked = comicSeries([...books], [{ id: 's', title: '手動の束', books: ['b3', 'x'] }]);
  assert.deepEqual(stacked.series.map(one => [one.title, one.books.map(book => book.bookId)]), [['シリーズ', ['b1', 'b2']], ['手動の束', ['b3', 'x']]],
    '书架的摞先认领，剩下的再按卷号凑；系列按最近读过的排');
  /* 用户从摞里拆出来单放的（书架布局 standalone，可能记的是版本 id）：不再按卷号凑回系列 */
  const split = comicSeries(books, [], new Set(['b1', 'ed-b2']).add('b3'));
  assert.deepEqual(split.series, [], '拆出来的三卷不再成系列');
  const edition = comicSeries(books.map(one => one.bookId === 'b2' ? { ...one, editions: [{ id: 'ed-b2' }] } : one), [], new Set(['ed-b2']));
  assert.deepEqual([edition.series[0].books.map(one => one.bookId), edition.singles.map(one => one.bookId).sort()], [['b1', 'b3'], ['b2', 'x']], '按版本 id 记的也认');
});

async function openApp(t, prefs) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-book-view-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  { const db = require('../services/store.cjs').openStore(root); seed(db, root); db.close(); }
  const service = startService(root), real = service.call;
  service.call = (request, ms) => {
    if (request.action === 'learning_level') return Promise.resolve({ level: 'N3' });
    if (request.action === 'learning_goal') return Promise.resolve({ goal: { goals: ['fun'] } });
    return real(request, ms);
  };
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('megulit-first-run-folders', '1');
    if (!sessionStorage.getItem('lbv-seeded')) { sessionStorage.setItem('lbv-seeded', '1'); localStorage.setItem('megulit-library-manage', ${JSON.stringify(JSON.stringify(prefs))}); } } catch {}` });
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what, tries = 120) => {
    for (let i = 0; i < tries; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    /* 等不到时带上右栏现在的样子，方便看是哪一步没画出来 */
    const state = await edge.evaluate(`(document.querySelector('.lm-main')?.innerHTML || '').replace(/<svg[^]*?svg>/g, '').replace(/base64,[^"]+/g, '').slice(-1500)`).catch(error => String(error));
    const covers = await edge.evaluate(`JSON.stringify({ face: document.querySelector('.nv-detail-cover .tv-face')?.innerHTML.slice(0, 200), head: document.querySelector('.lbh-cover')?.outerHTML.slice(0, 300) })`).catch(String);
    assert.fail('没有等到：' + what + '\n' + covers + '\n' + state);
  };
  await until('!!window.__megulitTest', '页面就绪');
  return { edge, until, service, reload: async next => {
    await edge.evaluate(`localStorage.setItem('megulit-library-manage', ${JSON.stringify(JSON.stringify(next))}); location.reload()`).catch(() => {});
    await sleep(500);
    await until('!!window.__megulitTest', '重新就绪');
  } };
}

test('库里只看小说、只看漫画、小说漫画详情页头部；浅色主按钮读得清', { skip: !hasEdge, timeout: 180000 }, async t => {
  const { edge, until, service, reload } = await openApp(t, { scope: 'novel', layout: 'grid' });
  const json = js => edge.evaluate(`JSON.stringify((() => { ${js} })())`).then(JSON.parse);
  await edge.evaluate("window.__megulitTest.navigate('library')");

  /* 小说：读过的两本摊开（最近的在前），纸上是读到的那一段（带注音）或这一话的标题页；其余的在下面一排 */
  await until('document.querySelectorAll(".lbv-novels .lbv-open").length === 2', '翻开的书');
  await until(`!!document.querySelector('[data-lbv-excerpt="${ID.letter}"] ruby') && !!document.querySelector('[data-lbv-excerpt="${ID.wind}"] .lbv-chapter')`, '纸上的字');
  await until(`document.querySelector('.lbv-shelf [data-open-book="${ID.small}"] img')?.naturalHeight > 0`, '低清封面加载');
  const novels = await json(`
    const q = s => document.querySelector(s);
    const paper = q('[data-lbv-excerpt="${ID.letter}"]'), page = q('[data-lbv-excerpt="${ID.wind}"]');
    const small = q('.lbv-shelf [data-open-book="${ID.small}"] .lbv-cv');
    return { stage: [...document.querySelectorAll('.lbv-open')].map(one => one.dataset.openBook),
      first: (() => { const p = paper.querySelector('.lbv-text').cloneNode(true); p.querySelectorAll('rt').forEach(rt => rt.remove()); return p.textContent; })(), rt: paper.querySelector('rt').textContent, rb: paper.querySelector('ruby').firstChild.textContent,
      chapter: [page.querySelector('.lbv-chapter small')?.textContent, page.querySelector('.lbv-chapter').lastChild.textContent],
      shelf: [...document.querySelectorAll('.lbv-shelf [data-open-book]:not([hidden])')].map(one => one.dataset.openBook),
      spill: [...document.querySelectorAll('.lbv-shelf [data-lbv-spill]')].map(one => [one.dataset.lbvSpill, one.hidden]),
      blank: q('.lbv-shelf [data-open-book="${ID.blank}"] .lbv-none b')?.textContent,
      smallHeight: small && small.getBoundingClientRect().height, smallNatural: small?.querySelector('img')?.naturalHeight,
      recent: !!q('.lm-shelf'), sort: !!q('.lm-toolbar select[data-pref="sort"]'), comics: !!q('[data-open-book^="novel-c"]'),
      serif: getComputedStyle(q('.lbv-cap b')).fontFamily, paperFont: getComputedStyle(paper.querySelector('.lbv-text')).fontFamily };`);
  assert.deepEqual(novels.stage, [ID.letter, ID.wind], '最近读的在前');
  assert.equal(novels.first, '手紙を開くと、懐かしい字が並んでいた。', '从读到的那段开始，括号里的读音不重复');
  /* 取摘录还在路上时库重画了（库 v3 启动时会连着重画几次，CI 机器慢时常赶上）：新挂上的纸要等同一个请求、画出字，
     不能因为「刚取过」就跳过，让字画到已经换掉的旧纸上（#2511 CI 暴露） */
  const race = JSON.parse(await edge.evaluate(`(async () => {
    const view = (await import('/library-book-view.js')).novelView, esc = s => String(s);
    const book = { id: 'race', bookId: 'race-book', title: '競走', author: '', kind: 'novel', opened: true, progress: .5, lastPlayedAt: 1, chapterIdx: 0, charOffset: 0, progressAt: 1, cover: '' };
    let calls = 0, release;
    const reply = new Promise(resolve => { release = resolve; }), api = () => { calls++; return reply; };
    const host = () => { const node = document.createElement('div'); node.innerHTML = view.html([book], { esc, locale: 'zh' }); document.body.append(node); return node; };
    const before = host(), stopBefore = view.mount(before, { api, esc });
    stopBefore(); before.remove();
    const after = host(), stopAfter = view.mount(after, { api, esc });
    release({ chapterIdx: 0, chapterTitle: '第一話', paragraphs: [{ text: '朝の競走が始まった。', ruby: [] }] });
    await new Promise(resolve => setTimeout(resolve, 50));
    const text = after.querySelector('[data-lbv-excerpt]').textContent;
    stopAfter(); after.remove();
    return JSON.stringify({ calls, text });
  })()`));
  assert.deepEqual(race, { calls: 1, text: '朝の競走が始まった。' }, '取摘录途中重画，新的纸等同一个请求画出字，不重复取');
  assert.deepEqual([novels.rb, novels.rt], ['手紙', 'てがみ']);
  assert.deepEqual(novels.chapter, ['第十二話', '港の灯り'], '没有正文时是这一话的标题页');
  assert.deepEqual(novels.shelf.sort(), [ID.blank, ID.small].sort());
  assert.deepEqual(novels.spill, [[ID.wind, true]], '宽窗口里摊开的书都放得下，下面一排里的备份收着');
  assert.equal(novels.blank, '白紙の地図', '没封面是一张写着书名的素纸');
  assert.equal(novels.smallNatural, 56);
  assert.ok(novels.smallHeight <= 56.5, `低清封面不放大超过原图：${novels.smallHeight}`);
  assert.deepEqual([novels.recent, novels.sort, novels.comics], [false, false, false], '这个视图不画最近货架和排序，也不混进漫画');
  assert.doesNotMatch(novels.serif, /Mincho|Song|(?<!sans-)serif/i, '界面文字不用衬线');
  assert.match(novels.paperFont, /Mincho/, '纸上的正文用明朝');

  /* 窄窗口：第二本摊开的书放不下，挪到下面一排最前面，不另起一行 */
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
  await until(`!document.querySelector('.lbv-open[data-open-book="${ID.wind}"]').checkVisibility() && document.querySelector('[data-lbv-spill="${ID.wind}"]').checkVisibility()`, '放不下的挪到下面一排');
  await edge.send('Emulation.clearDeviceMetricsOverride');
  await until(`document.querySelector('.lbv-open[data-open-book="${ID.wind}"]').checkVisibility()`, '宽了再摊开');

  /* 和库原来的卡一样能多选：带 data-drag，Ctrl 点是选中不是打开 */
  const manage = await json(`
    const open = document.querySelector('.lbv-open[data-open-book="${ID.letter}"]'), item = document.querySelector('.lbv-shelf [data-open-book="${ID.blank}"]');
    item.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    return { open: [open.dataset.drag, open.draggable], item: [item.dataset.drag, item.draggable], picked: item.classList.contains('is-picked'),
      bar: !!document.querySelector('.lm-picked-bar'), detail: !!document.querySelector('.lm-detail'), hiddenCopy: !!document.querySelector('[data-lbv-spill][hidden]:not([inert])') };`);
  assert.deepEqual(manage, { open: ['book:' + ID.letter, true], item: ['book:' + ID.blank, true], picked: true, bar: true, detail: false, hiddenCopy: false });
  await edge.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");

  /* 读到别处以后回到库：纸上换成新位置的那一段（这里是第 1 话的标题页） */
  await service.call({ action: 'novel_progress_save', id: ID.wind, chapterIdx: 0, charOffset: 0, percent: 0.1 });
  await edge.evaluate("window.__megulitTest.navigate('home')");
  await sleep(600);
  await edge.evaluate("window.__megulitTest.navigate('library')");
  await until(`document.querySelector('[data-lbv-excerpt="${ID.wind}"] .lbv-chapter')?.textContent === '第1話'`, '纸上换成新读到的位置');

  /* 小说详情：清晰封面、读到哪、章节（读到的那章标出来） */
  await edge.evaluate(`document.querySelector('.lbv-open[data-open-book="${ID.letter}"]').click()`);
  await until('!!document.querySelector(".lm-detail .dh-bookhead .lbh-cover img") && !!document.querySelector(".lbh-chapters .lbh-ch.is-at")', '小说详情头部');
  const novelHead = await json(`
    const head = document.querySelector('.lm-detail .dh-bookhead');
    const rows = [...document.querySelectorAll('.lbh-chapters .lbh-ch')];
    return { primary: !!head.querySelector('.dh-bar .dh-primary-group .dh-primary'), landscapeImg: !!head.querySelector('.dh-landscape img'),
      progress: head.querySelector('.lbh-progress').textContent, rows: rows.length, at: rows.find(one => one.classList.contains('is-at'))?.textContent,
      read: rows.filter(one => one.classList.contains('is-read')).map(one => one.dataset.lbhChapter),
      cover: head.querySelector('.lbh-cover img').getBoundingClientRect().height, strip: !!head.querySelector('.lbh-strip') };`);
  assert.ok(novelHead.primary, '主按钮还是游戏详情那个 .dh-primary-group');
  assert.equal(novelHead.landscapeImg, false, '不把封面放大当背景');
  assert.match(novelHead.progress, /第2章/);
  assert.equal(novelHead.rows, 8, '章节只列前后八行');
  assert.match(novelHead.at, /第2章.*读到这里/);
  assert.deepEqual(novelHead.read, ['0']);
  assert.ok(novelHead.cover > 300 && novelHead.cover <= 320.5, `封面按原图高度、最多 320：${novelHead.cover}`);
  assert.equal(novelHead.strip, false);

  /* 12-19 店主：主按钮旁的章节下拉多余（下面就是章节表）；「全部章节」在表里原地展开、有过渡，再点收起，不弹小菜单 */
  const menuFree = await json(`const head = document.querySelector('.lm-detail .dh-bookhead');
    return { caret: !!head.querySelector('.dh-bar :is(.dh-caret, [data-dh-menu="launch"])'), jump: document.querySelectorAll('.lm-detail [data-nv-jump]').length,
      height: Math.round(head.querySelector('.dh-bar .dh-primary-group').getBoundingClientRect().height), secondary: Math.round(head.querySelector('.dh-bar .dh-secondary')?.getBoundingClientRect().height || 36) };`);
  assert.deepEqual([menuFree.caret, menuFree.jump], [false, 0], '主按钮没有章节下拉');
  assert.ok(menuFree.height >= menuFree.secondary + 12, `主按钮比次按钮大一档（${menuFree.height} / ${menuFree.secondary}）`);
  const toggleAll = () => json(`window.__lbhAnim = []; const raw = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) { if (this.matches?.('.lbh-chapters ol')) window.__lbhAnim.push(frames.map(frame => frame.height)); return raw.call(this, frames, options); };
    document.querySelector('[data-lbh-all]').click(); Element.prototype.animate = raw;
    const button = document.querySelector('[data-lbh-all]');
    return { rows: document.querySelectorAll('.lbh-chapters .lbh-ch').length, expanded: button.getAttribute('aria-expanded'), label: button.textContent,
      popup: !!document.querySelector('.lm-detail .dh-menu[open]'), anim: window.__lbhAnim };`);
  const opened = await toggleAll();
  assert.deepEqual([opened.rows, opened.expanded, opened.label, opened.popup], [14, 'true', '收起', false], '全部章节在表里展开');
  assert.ok(opened.anim.length === 1 && parseFloat(opened.anim[0][0]) < parseFloat(opened.anim[0][1]), `展开有高度过渡：${JSON.stringify(opened.anim)}`);
  await until("document.querySelector('.lbh-chapters ol').getAnimations().length === 0", '展开的过渡放完');
  const closed = await toggleAll();
  assert.deepEqual([closed.rows, closed.expanded, closed.label], [8, 'false', '全部章节'], '再点收起');
  assert.ok(closed.anim.length === 1 && parseFloat(closed.anim[0][0]) > parseFloat(closed.anim[0][1]), `收起有高度过渡：${JSON.stringify(closed.anim)}`);

  /* 从章节开始读，读完退出：回到的还是这一页，头部的封面、读到哪、章节都还在 */
  await edge.evaluate(`document.querySelector('.lbh-chapters [data-lbh-chapter="1"]').click()`);
  await until('!!document.querySelector(".nr-host .nr-paragraph, .nr-host [data-off]")', '阅读器');
  await sleep(500);
  await edge.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
  await until('!document.querySelector(".nr-host") && !!document.querySelector(".lm-detail .dh-bookhead")', '退出阅读器');
  await sleep(800);
  const back = await json(`const head = document.querySelector('.lm-detail .dh-bookhead');
    return { cover: !!head.querySelector('.lbh-cover img'), progress: !!head.querySelector('.lbh-progress'), chapters: document.querySelectorAll('.lbh-chapters .lbh-ch').length };`);
  assert.deepEqual(back, { cover: true, progress: true, chapters: 8 }, '读完回来头部还在');

  /* 12-19 店主：书看到一半点进库，再按顶栏的返回，要回到这本书读到的那一页，不是详情页 */
  await edge.evaluate(`document.querySelector('.lbh-chapters [data-lbh-chapter="1"]').click()`);
  await until('!!document.querySelector(".nr-host .nr-paragraph, .nr-host [data-off]")', '阅读器');
  await sleep(500);
  await edge.evaluate("window.__megulitTest.navigate('library')");
  await until('!document.querySelector(".nr-host")', '点进库，阅读器收起');
  /* 读到哪由书架的进度记着（这里的临时书只有第 2 章有正文，进度直接记在第 2 章那一段） */
  await service.call({ action: 'novel_progress_save', id: ID.letter, chapterIdx: 1, charOffset: 10, percent: 0.12 });
  await sleep(500);
  await edge.evaluate("document.querySelector('[data-nav-step=\"-1\"]').click()");
  await until(`document.querySelector('.lm-detail')?.dataset.id === '${ID.letter}' && [...document.querySelectorAll('.nr-host :is(.nr-paragraph, [data-off])')].some(node => node.textContent.includes('懐かしい字'))`, '返回到这本书读到的地方');
  await sleep(500);
  await edge.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))");
  await until('!document.querySelector(".nr-host") && !!document.querySelector(".lm-detail .dh-bookhead")', '再退出阅读器');

  /* 浅色：主按钮白字，最浅处（渐变下端叠在浅底上）对比度够 4.5:1 */
  const contrast = await json(`
    document.documentElement.dataset.theme = 'light';
    const group = document.querySelector('.lm-detail .dh-primary-group'), button = group.querySelector('.dh-primary');
    const parse = text => { const m = /rgba?\\(([^)]+)\\)|color\\(srgb ([^)]+)\\)/g; const out = []; let x;
      while ((x = m.exec(text))) { if (x[1]) { const v = x[1].split(/[ ,/]+/).filter(Boolean).map(Number); out.push([v[0] / 255, v[1] / 255, v[2] / 255, v[3] ?? 1]); }
        else { const v = x[2].split(/[ /]+/).filter(Boolean).map(Number); out.push([v[0], v[1], v[2], v[3] ?? 1]); } } return out; };
    const stops = parse(getComputedStyle(group).backgroundImage), text = parse(getComputedStyle(button).color)[0];
    const lin = c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, lum = ([r, g, b]) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
    const over = ([r, g, b, a]) => [r * a + (1 - a), g * a + (1 - a), b * a + (1 - a)];
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
    const result = Math.min(...stops.map(stop => ratio(over(stop), text)));
    document.documentElement.dataset.theme = '';
    return { result, stops: stops.length };`);
  assert.ok(contrast.stops >= 2, '主按钮还是渐变');
  assert.ok(contrast.result >= 4.5, `浅色主按钮字和底的对比度 ${contrast.result.toFixed(2)}`);

  /* 漫画：一个系列一大格，卷按卷号，最近读的那卷描金；读到的跨页做横幅；单本在下面 */
  await reload({ scope: 'comic', layout: 'grid' });
  await edge.evaluate("window.__megulitTest.navigate('library')");
  await until('!!document.querySelector(".lbv-comics .lbv-series")', '系列大格');
  await until('!!document.querySelector(".lbv-banner.is-ready .lbv-spread img")', '横幅跨页', 160);
  const comics = await json(`
    const series = document.querySelector('.lbv-series');
    return { title: series.querySelector('h2').textContent, volumes: [...series.querySelectorAll('.lbv-volumes [data-open-book]')].map(one => one.dataset.openBook),
      current: series.querySelector('.lbv-item.is-current')?.dataset.openBook, banner: series.querySelector('.lbv-banner')?.dataset.page,
      pages: series.querySelectorAll('.lbv-banner img').length, at: series.querySelector('.lbv-series-head .is-on')?.textContent,
      singles: [...document.querySelectorAll('.lbv-shelf [data-open-book]')].map(one => one.dataset.openBook), banners: document.querySelectorAll('.lbv-banner').length,
      filter: getComputedStyle(series.querySelector('.lbv-banner img')).filter };`);
  assert.equal(comics.title, '星のしずく');
  assert.deepEqual(comics.volumes, [ID.vol1, ID.vol2]);
  assert.equal(comics.current, ID.vol2);
  assert.equal(comics.banner, '2');
  assert.equal(comics.pages, 2, '读到的页和对页');
  assert.match(comics.at, /第 2 卷读到第 3 页/);
  assert.deepEqual(comics.singles, [ID.lone]);
  assert.equal(comics.banners, 1, '没读过的单本没有横幅');
  assert.doesNotMatch(comics.filter, /blur/, '横幅不模糊');

  /* 漫画详情：页带（读到的那页描金）、这个系列 */
  await edge.evaluate(`document.querySelector('.lbv-item[data-open-book="${ID.vol2}"]').click()`);
  await until('!!document.querySelector(".lm-detail .dh-bookhead .lbh-strip .lbh-pg.is-at img")', '页带', 160);
  await until('!!document.querySelector(".lm-detail .dh-landscape.is-ready .lbh-spread img")', '头部跨页', 160);
  const comicHead = await json(`
    const head = document.querySelector('.lm-detail .dh-bookhead');
    return { pages: [...head.querySelectorAll('.lbh-pg')].map(one => one.dataset.lbhPage), at: head.querySelector('.lbh-pg.is-at em').textContent,
      read: [...head.querySelectorAll('.lbh-pg.is-read')].map(one => one.dataset.lbhPage), total: head.querySelector('.lbh-progress small')?.textContent,
      series: [...document.querySelectorAll('.lbh-series .lbh-vol')].map(one => [one.dataset.lbhBook, one.classList.contains('is-at')]) };`);
  assert.deepEqual(comicHead.pages, ['0', '1', '2', '3', '4', '5', '6', '7'], '页带不超出总页数');
  assert.equal(comicHead.at, '第 3 页');
  assert.deepEqual(comicHead.read, ['0', '1']);
  assert.equal(comicHead.total, '共 8 页');
  assert.deepEqual(comicHead.series, [[ID.vol1, false], [ID.vol2, true]]);

  /* 没读过（没有页号）的漫画：没有页带和跨页，也不出错 */
  await edge.evaluate(`document.querySelector('.lbh-series .lbh-vol[data-lbh-book="${ID.vol1}"]').click()`);
  await until(`document.querySelector('.lm-detail .nv-book-detail')?.dataset.nvDetailId === '${ID.vol1}' && !!document.querySelector('.lbh-strip')`, '换到第 1 卷');
  await edge.evaluate("window.__megulitTest.navigate('library')");
  await until('!!document.querySelector(".lbv-shelf [data-open-book]")', '回到漫画视图');
  await edge.evaluate(`document.querySelector('.lbv-shelf [data-open-book="${ID.lone}"]').click()`);
  await until(`document.querySelector('.lm-detail .nv-book-detail')?.dataset.nvDetailId === '${ID.lone}'`, '单本详情');
  /* 没有封面的 PDF：第一次打开时生成的封面要出现在看得见的头部 */
  await until(`!!document.querySelector('.lm-detail .dh-bookhead .lbh-cover img')`, '生成的封面到头部', 160);
  const lone = await json(`const head = document.querySelector('.lm-detail .dh-bookhead');
    return { head: !!head, cover: !!head?.querySelector('.lbh-cover img'), strip: !!head?.querySelector('.lbh-strip'), spread: !!head?.querySelector('.lbh-spread'),
      progress: head?.querySelector('.lbh-progress')?.textContent, series: !!document.querySelector('.lbh-series') };`);
  assert.deepEqual(lone, { head: true, cover: true, strip: false, spread: false, progress: '还没开始读', series: false });
});

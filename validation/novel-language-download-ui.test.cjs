// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 按语言下载和阅读时切换语言对（web/novel-language-download.js、novel-search.js、novel-reader.js），
   在无头 Edge 里用真实模块和一个假的 api 跑：
   1. 书架搜索里点「按语言下载」：先选语言，再选要不要双语，要就再选一种；然后每种语言列出全部下载源，
      默认一个都不选，书源没写语言的也列出来并写明；第一次用公开书源先给说明，同意后才按语言查对应的站点；
      下载的两个任务带同一个配对组，配好后能直接开始读
   2. 阅读器：同组有中日英三版时，菜单里列出全部语言对；选中日、中英时对照换成对应语言，
      换「对照在前」后对照排到原文前面，选日中时换成日文那一版打开
   MEGULIT_PLAYWRIGHT 指向 playwright-core；本机没有时跳过（CI 上必跑，见 helpers/playwright.cjs）。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP language download UI (no playwright-core)'); process.exit(0); }

const web = path.join(__dirname, '..', 'web');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const harness = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><link rel="stylesheet" href="/novel.css">
<style>body{margin:0}#reader-host{height:100vh}body [hidden]{display:none!important}</style></head><body><main><section id="host"></section></main><div id="reader-host"></div>
<script type="module">
import { createUnifiedSearch } from './novel-search.js';
import { createDownloadStore } from './novel-downloads.js';
import { openReader } from './novel-reader.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
window.calls = [];
window.handlers = {};
window.addEventListener('unhandledrejection', event => window.calls.push(['rejection', String(event.reason?.message || event.reason)]));
const api = (action, request = {}) => {
  window.calls.push([action, JSON.parse(JSON.stringify(request))]);
  const handler = window.handlers[action];
  return handler ? Promise.resolve().then(() => handler(request)) : Promise.resolve({});
};
window.mountSearch = () => {
  const downloads = createDownloadStore(api);
  window.search = createUnifiedSearch(document.getElementById('host'), { api, esc, locale: 'zh', downloads, onOpenBook: (...args) => window.calls.push(['open', ...args]),
    openSettings() {}, toast: text => window.calls.push(['toast', text]) });
};
window.mountReader = async id => {
  await window.reader?.exit(false);
  const w = new Proxy({}, { get: (_x, key) => key === 'chapters' ? n => n : String(key) });
  window.reader = await openReader(document.getElementById("reader-host"), { api, esc, w, id, locale: 'zh', windowAction: async () => {}, toast: text => window.calls.push(['toast', text]),
    switchEdition: (edition, at) => window.calls.push(['switch', edition, at]), onExit: () => document.getElementById("reader-host").replaceChildren() });
};
window.ready = true;
</script></body></html>`;
const preloaded = new Map();
(function load(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) load(file);
    else if (types[path.extname(entry.name)]) preloaded.set(file, fs.readFileSync(file));
  }
})(web);
const server = http.createServer((request, response) => {
  const url = decodeURIComponent(request.url.split('?')[0]);
  if (url === '/') { response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return response.end(harness); }
  const file = path.join(web, url);
  if (!file.startsWith(web) || !preloaded.has(file)) { response.writeHead(404); return response.end(); }
  response.writeHead(200, { 'content-type': types[path.extname(file)] });
  response.end(preloaded.get(file));
});

/* 公有领域的宮沢賢治『銀河鉄道の夜』，书目只用书名作者 */
const TITLE = '銀河鉄道の夜';
const item = (source, id, title, language, format, extra = {}) => ({ source, group: 'online', id, title, author: '宮沢賢治', format, kind: 'novel', access: 'direct', readable: true,
  relevance: 400, workKey: 'ginga', workTitle: TITLE, volumeKey: '', language, task: { kind: source === 'aozora' ? 'aozora' : 'book-site', id, title }, ...extra });
/* 成为小说家吧：统一搜索里是按需阅读的网文（配不了对），公开书源那边是全文 TXT */
const SYOSETU_WEB = item('syosetu', 'n1234', TITLE + '（連載）', 'ja', 'web');
const SYOSETU_TXT = { title: TITLE + '（連載）', author: '宮沢賢治', source: '小説家になろう', language: 'ja', sourceId: 'syosetu', format: 'txt',
  task: { kind: 'preset', id: 'ticket-syosetu' } };
const RESULTS = {
  local: { items: [] },
  aozora: { items: [item('aozora', '456', TITLE, 'ja', 'txt', { name: '青空文庫', orthography: '新字新仮名' })] },
  syosetu: { items: [SYOSETU_WEB] },
  'book-site': { items: [
    item('book-site', 'z1', '银河铁道之夜', 'zh', 'epub', { name: 'books.example.org', variant: 'zh-Hans' }),
    item('book-site', 't1', '銀河鐵道之夜', 'zh', 'epub', { name: 'books.example.org', variant: 'zh-Hant', translator: '林嘉', publisher: '台灣出版社' }),
    item('book-site', 'e1', 'Night on the Galactic Railroad', 'en', 'epub', { name: 'books.example.org' }),
    item('book-site', 'u1', '銀河鉄道の夜（校訂版）', '', 'epub', { name: 'books.example.org' }),
  ] },
};
const PUBLIC_SITES = [{ key: 'gutenberg-ja', name: 'Project Gutenberg', language: 'ja', kind: 'novel' },
  { key: 'aozora-ja', name: '青空文庫', language: 'ja', kind: 'novel' }, { key: 'syosetu-ja', name: '小説家になろう', language: 'ja', kind: 'novel' },
  { key: 'standardebooks-en', name: 'Standard Ebooks', language: 'en', kind: 'novel' }, { key: 'mangadex-ja', name: 'MangaDex', language: 'ja', kind: 'comic' }];
const GUTENBERG = { title: TITLE, author: '宮沢賢治', source: 'Project Gutenberg', language: 'ja', sourceId: 'gutenberg', format: 'epub',
  task: { kind: 'preset', id: 'ticket-ginga' } };
const SOURCES = [{ id: 'syosetu', group: 'online' }, { id: 'local', group: 'local' }, { id: 'aozora', group: 'online', name: '青空文庫' }, { id: 'book-site', group: 'custom', name: 'books.example.org' }];

let browser, page;
test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({ channel: 'msedge', headless: true });
});
test.after(async () => { await browser?.close(); server.close(); });
test.beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' });
  const problems = [];
  page.on('pageerror', error => problems.push('page error: ' + error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(await page.evaluate(() => window.ready), true, 'the harness did not start: ' + problems.join('; '));
  page.problems = problems;
});
test.afterEach(async () => { await page?.close(); });

test('按语言下载：选语言、选双语、每种语言列出全部下载源，下完配成一组能开始读', async () => {
  await page.evaluate(({ results, sources, sites, gutenberg, syosetu }) => {
    window.tasks = [];
    let accepted = false;
    Object.assign(window.handlers, {
      novel_presets: request => request.operation === 'status' ? { accepted, sites }
        : request.operation === 'accept' ? { accepted: accepted = true }
        : { items: request.site === 'gutenberg-ja' ? [gutenberg] : request.site === 'syosetu-ja' ? [syosetu] : [] },
      novel_search_sources: () => ({ sources }),
      novel_search_all: request => results[request.source] || { items: [] },
      novel_downloads: request => {
        if (request.operation === 'start') {
          const task = { id: 't' + window.tasks.length, request: request.task, phase: 'downloading', received: 10, total: 100, title: request.task.title,
            pairing: request.task.pairing ? { ...request.task.pairing, state: 'waiting' } : undefined };
          window.tasks = [...window.tasks, task];
          return { tasks: window.tasks, concurrency: 3, active: window.tasks.length, task };
        }
        return { tasks: window.tasks, concurrency: 3, active: 0 };
      },
    });
    window.mountSearch();
    window.search.run('银河铁道之夜');
  }, { results: RESULTS, sources: SOURCES, sites: PUBLIC_SITES, gutenberg: GUTENBERG, syosetu: SYOSETU_TXT });
  await page.waitForSelector('[data-nv-us-lang]');
  await page.click('[data-nv-us-lang]');

  /* 第一步：语言 */
  await page.waitForSelector('dialog[data-nv-language-download="language"]');
  const languages = await page.$$eval('[name=nv-ld-primary]', inputs => inputs.map(input => input.closest('label').textContent.trim()));
  assert.deepEqual(languages, ['日文', '简体中文', '繁体中文', '英文', '韩文'], '简体、繁体是两种语言');
  assert.equal(await page.$eval('[data-import-action="next"]', button => button.disabled), true, '没选语言不能往下走');
  await page.click('label:has([name=nv-ld-primary][value=ja])');
  assert.equal(await page.$eval('[name=nv-ld-mode]:checked', input => input.value), 'single', '默认只要这一种');
  assert.equal(await page.$eval('[data-nv-ld-second]', node => node.hidden), true);
  await page.click('label:has([name=nv-ld-mode][value=pair])');
  assert.deepEqual(await page.$$eval('[name=nv-ld-second]', inputs => inputs.map(input => input.value)), ['zh-Hans', 'zh-Hant', 'en', 'ko'], '第二种语言不重复正文语言');
  assert.equal(await page.$eval('[data-import-action="next"]', button => button.disabled), true, '要双语就得再选一种');
  await page.click('label:has([name=nv-ld-second][value=zh-Hant])');
  await page.click('[data-import-action="next"]');

  /* 公开书源：同意前不向那些站点发书名，只列这次要的语言和种类用得上的站 */
  await page.waitForSelector('dialog[data-nv-language-download="public"]');
  assert.deepEqual(await page.$$eval('.nv-ld-sites span', nodes => nodes.map(node => node.textContent)), ['Project Gutenberg', '小説家になろう'],
    '统一搜索已有的青空文庫不重复列');
  const browsed = async () => (await page.evaluate(() => window.calls)).filter(([action, request]) => action === 'novel_presets' && request.operation === 'browse')
    .map(([, request]) => request.site);
  assert.deepEqual(await browsed(), []);
  await page.click('[data-import-action="accept"]');

  /* 第二步：每种语言列出全部下载源，读者自己挑 */
  await page.waitForSelector('dialog[data-nv-language-download="sources"] [data-nv-ld-lang="zh-Hant"]');
  const lists = await page.$$eval('[data-nv-ld-lang]', sets => sets.map(set => [set.querySelector('legend').textContent,
    [...set.querySelectorAll('.nv-import-option')].map(option => [option.querySelector('.nv-ld-option-work').innerText.replace(/\s+/g, ' '),
      [...option.querySelector('.nv-ld-option-from').children].map(node => node.textContent)])]));
  assert.deepEqual(lists, [
    ['日文', [['銀河鉄道の夜 宮沢賢治', ['青空文庫', 'TXT', '新字新仮名']], ['銀河鉄道の夜 宮沢賢治', ['Project Gutenberg', 'EPUB']],
      ['銀河鉄道の夜（連載） 宮沢賢治', ['小説家になろう', 'TXT']],
      ['銀河鉄道の夜（校訂版） 宮沢賢治', ['books.example.org', 'EPUB', '语言未标明']]]],
    ['繁体中文', [['銀河鐵道之夜 宮沢賢治', ['books.example.org', 'EPUB', '林嘉 译', '台灣出版社']], ['銀河鉄道の夜（校訂版） 宮沢賢治', ['books.example.org', 'EPUB', '语言未标明']]]],
  ], '英文版和简体版不在这次要的语言里；没写语言的两边都列；同名的靠来源、格式、表记、译者分开');
  assert.deepEqual([...new Set(await browsed())].sort(), ['gutenberg-ja', 'syosetu-ja'],
    '公开书源只查日文、中文的小说站；成为小说家吧的全文 TXT 照样查，按需阅读的网文版配不了对不列');
  assert.equal(await page.$$eval('dialog input[type=radio]:checked', inputs => inputs.length), 0, '不替读者选');
  assert.equal(await page.$eval('[data-import-action="download"]', button => button.disabled), true);
  await page.click('[data-nv-ld-lang="ja"] .nv-import-option:first-child');
  await page.click('[data-nv-ld-lang="zh-Hant"] .nv-import-option:first-child');
  await page.click('[data-import-action="download"]');

  /* 第三步：两种语言一起下，带同一个配对组 */
  await page.waitForSelector('dialog[data-nv-language-download="progress"] [data-nv-ld-row="1"]', { timeout: 4000 });
  const starts = (await page.evaluate(() => window.calls)).filter(([action, request]) => action === 'novel_downloads' && request.operation === 'start').map(([, request]) => request.task);
  assert.deepEqual(starts.map(task => [task.kind, task.id, task.pairing.lang]), [['aozora', '456', 'ja'], ['book-site', 't1', 'zh-Hant']]);
  assert.equal(starts[0].pairing.group, starts[1].pairing.group);
  assert.match(starts[0].pairing.group, /^[a-z0-9-]{6,40}$/);
  assert.match(await page.$eval('[data-nv-ld-pair]', node => node.textContent), /日繁双语/);
  assert.equal(await page.$eval('[data-import-action="read"]', button => button.disabled), true);
  await page.evaluate(() => {
    window.tasks = window.tasks.map((task, index) => ({ ...task, phase: 'done', bookId: index ? 'novel-zh' : 'novel-ja', pairing: { ...task.pairing, state: 'paired' } }));
  });
  await page.waitForFunction(() => !document.querySelector('[data-import-action="read"]').disabled, null, { timeout: 5000 }).catch(async error => {
    throw Error(error.message + ' :: ' + await page.$eval('dialog', node => node.textContent.replace(/\s+/g, ' ')) + ' :: ' + page.problems.join(';'));
  });
  assert.equal(await page.$eval('[data-nv-ld-pair]', node => node.textContent), '已配成日繁双语，可以开始读了。');
  await page.click('[data-import-action="read"]');
  await page.waitForFunction(() => window.calls.some(([action]) => action === 'open'));
  const opened = (await page.evaluate(() => window.calls)).find(([action]) => action === 'open');
  assert.deepEqual([opened[1], opened[3]], ['novel-ja', true], '从正文语言那一版按双语打开');
  const prefs = JSON.parse(await page.evaluate(() => localStorage.getItem('megulit-novel-reader')));
  assert.deepEqual([prefs.bilingual, prefs.pairs], [true, { ja: 'zh-Hant' }], '这次选的日繁交给阅读器，打开就是对照');
  assert.deepEqual(page.problems, []);
});

test('阅读器：同组三种语言列出全部语言对，切换对照语言和前后，换正文语言时换版本', async () => {
  const paragraphs = ['乔班尼放学后顺路去了印刷厂。', '那天康帕内拉也没有来上学。'];
  const counterparts = {
    ja: { '0:0': 'ジョバンニは学校の帰りに活版所へ寄りました。', '1:0': 'カムパネルラはその日も学校へ来ませんでした。' },
    en: { '0:0': 'Giovanni stopped by the printing shop.', '1:0': 'Campanella did not come to school that day.' },
  };
  await page.evaluate(({ paragraphs, counterparts }) => {
    /* 旧偏好：只开过双语 */
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ bilingual: true, spread: 'single', turn: 'slide' }));
    const editions = [{ id: 'novel-zh', language: 'zh', languages: 'zh', format: 'epub' }, { id: 'novel-ja', language: 'ja', languages: 'ja', format: 'epub' },
      { id: 'novel-en', language: 'en', languages: 'en', format: 'txt' }];
    Object.assign(window.handlers, {
      novel_detail: () => ({ book: { languages: 'zh', chapterCount: 1, title: '银河铁道之夜' }, editions }),
      novel_bookmarks: () => [],
      novel_chapter: request => ({ idx: request.index, title: '', paragraphs }),
      /* 日文版是合集，这一篇在第 3 章，原文第一段对到那一章第 15 字 */
      novel_bilingual: request => ({ available: true, target: 'novel-' + request.to.slice(0, 2), sentences: counterparts[request.to] || {}, joined: {}, missing: [], corrected: [], perfect: true,
        place: request.to === 'ja' ? { chapter: 2, offsets: { 0: 15, 1: 40 } } : undefined }),
    });
  }, { paragraphs, counterparts });
  await page.evaluate(() => window.mountReader('novel-zh'));
  await page.waitForSelector('.novel-reader p[data-i="1"]');
  assert.equal(await page.evaluate(() => window.calls.some(([action]) => action === 'novel_bilingual')), false, '中文书没选过对照语言时照旧不配');

  await page.click('[data-reader-action="menu"]');
  const options = await page.$$eval('[data-nr-pair]', buttons => buttons.map(button => [button.textContent, button.getAttribute('aria-pressed')]));
  assert.deepEqual(options.map(([name]) => name), ['简日', '简英', '日简', '日英', '英日', '英简']);
  assert.ok(options.every(([, pressed]) => pressed === 'false'));

  const translationText = () => page.$$eval('.nr-paragraph-translation:not([hidden])', nodes => nodes.map(node => [node.lang, node.textContent]));
  await page.click('[data-nr-pair="zh-Hans:ja"]');
  await page.waitForFunction(() => document.querySelectorAll('.nr-paragraph-translation:not([hidden])').length === 2);
  assert.deepEqual(await translationText(), Object.values(counterparts.ja).map(text => ['ja', text]), '简日：中文下面是日文');
  assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('megulit-novel-reader'))).pairs, { 'zh-Hans': 'ja' }, '记住这本书正文语言配的对照');
  assert.equal(await page.$eval('.novel-reader p[data-i="0"]', node => node.nextElementSibling?.dataset.nrTranslation), '0', '默认对照在原文后面');

  await page.click('[data-reader-action="menu"]');
  assert.equal(await page.$eval('[data-nr-pair="zh-Hans:ja"]', button => button.getAttribute('aria-pressed')), 'true');
  await page.click('[data-nr-pair-order]');
  await page.waitForFunction(() => document.querySelector('.novel-reader p[data-i="0"]')?.previousElementSibling?.dataset.nrTranslation === '0');
  await page.waitForFunction(() => document.querySelectorAll('.nr-paragraph-translation:not([hidden])').length === 2);

  /* 换前后不收起菜单，接着选简英 */
  await page.click('[data-nr-pair="zh-Hans:en"]');
  await page.waitForFunction(() => document.querySelector('.nr-paragraph-translation:not([hidden])')?.lang === 'en');
  assert.deepEqual(await translationText(), Object.values(counterparts.en).map(text => ['en', text]), '简英：对照换成英文');
  assert.deepEqual((await page.evaluate(() => window.calls)).filter(([action]) => action === 'novel_bilingual').map(([, request]) => request.to).filter((to, i, all) => all.indexOf(to) === i), ['ja', 'en']);

  await page.click('[data-reader-action="menu"]');
  await page.click('[data-nr-pair="ja:zh-Hans"]');
  await page.waitForFunction(() => window.calls.some(([action]) => action === 'switch'));
  assert.deepEqual((await page.evaluate(() => window.calls)).find(([action]) => action === 'switch'), ['switch', 'novel-ja', { chapterIdx: 2, charOffset: 15 }],
    '日简：换成日文那一版，按对齐结果停在对应的那一章那一段');
  assert.deepEqual(page.problems, []);
});

test('阅读器：缺译只在句尾留淡色记号；整章大段缺译时只在章首给一行', async () => {
  const paragraphs = ['乔班尼放学后顺路去了印刷厂。', '那天康帕内拉也没有来上学。', '天色暗了。', '河边很冷。', '灯亮了。', '他跑了起来。', '钟响了。', '大家都走了。'];
  let missing = ['1:0'];
  await page.evaluate(paragraphs => {
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ bilingual: true, spread: 'single', turn: 'slide', pairs: { zh: 'ja' } }));
    Object.assign(window.handlers, {
      novel_detail: () => ({ book: { languages: 'zh', chapterCount: 1, title: '银河铁道之夜' }, editions: [{ id: 'novel-zh', language: 'zh', format: 'epub' }, { id: 'novel-ja', language: 'ja', format: 'epub' }] }),
      novel_bookmarks: () => [],
      novel_chapter: request => ({ idx: request.index, title: '', paragraphs }),
    });
  }, paragraphs);
  const mount = async gaps => {
    missing = gaps;
    await page.evaluate(gaps => {
      const sentences = { '0:0': 'ジョバンニは学校の帰りに活版所へ寄りました。' };
      if (!gaps.includes('2:0')) sentences['2:0'] = '暗くなりました。';
      window.handlers.novel_bilingual = () => ({ available: true, target: 'novel-ja', sentences, joined: {}, missing: gaps, corrected: [], perfect: !gaps.length });
    }, gaps);
    await page.evaluate(() => window.mountReader('novel-zh'));
    await page.waitForSelector('[data-nr-translation="0"]:not([hidden])');
  };
  await mount(['1:0']);
  await page.waitForSelector('[data-nr-translation="1"] .nr-gap');
  assert.deepEqual(await page.$$eval('.nr-gap', nodes => nodes.map(node => [node.closest('[data-nr-translation]').dataset.nrTranslation, node.getAttribute('aria-label'), getComputedStyle(node.querySelector('span')).display])),
    [['1', '补译', 'none']], '一句缺译：那一句末尾一个记号，「补译」平时不显示');
  assert.equal(await page.$$eval('.nr-gap-note', nodes => nodes.length), 0);
  await page.hover('.nr-gap');
  assert.equal(await page.$eval('.nr-gap span', node => node.offsetWidth > 0 && node.textContent), '补译', '指上去才出「补译」');

  await mount(['1:0', '2:0', '3:0', '4:0', '5:0', '6:0', '7:0']);
  await page.waitForSelector('.nr-gap-note');
  assert.deepEqual(await page.$$eval('.nr-gap-note', nodes => nodes.map(node => [node.closest('[data-nr-translation]').dataset.nrTranslation, node.textContent])),
    [['0', '这一章大部分句子在对照版里找不到对应，没有逐句标出。']], '整章大段缺译：章首一行');
  assert.equal(await page.$$eval('.nr-gap', nodes => nodes.length), 0, '不再逐句标');
  assert.equal(missing.length, 7);
  assert.deepEqual(page.problems, []);
});

test('阅读器：滚动模式开「对照在前」，按段号找译文；滚到中间换语言不出错，停在对应的那一段', async () => {
  const paragraphs = Array.from({ length: 40 }, (_, i) => `第${i + 1}段。乔班尼沿着河岸慢慢走着，看见银河在头顶上静静地流过去，一直流到天边。`);
  const sentences = Object.fromEntries(paragraphs.map((_, i) => [i + ':0', `第${i + 1}段の対訳です。`]));
  await page.evaluate(({ paragraphs, sentences }) => {
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ bilingual: true, dir: 's', turn: 'scroll', counterpartFirst: true, pairs: { zh: 'ja' } }));
    Object.assign(window.handlers, {
      novel_detail: () => ({ book: { languages: 'zh', chapterCount: 1, title: '银河铁道之夜' }, editions: [{ id: 'novel-zh', language: 'zh', format: 'epub' }, { id: 'novel-ja', language: 'ja', format: 'epub' }] }),
      novel_bookmarks: () => [],
      novel_chapter: request => ({ idx: request.index, title: '', paragraphs }),
      novel_bilingual: () => ({ available: true, target: 'novel-ja', sentences, joined: {}, missing: [], corrected: [], perfect: true,
        place: { chapter: 0, offsets: Object.fromEntries(paragraphs.map((_, i) => [i, i * 100])) } }),
    });
  }, { paragraphs, sentences });
  await page.evaluate(() => window.mountReader('novel-zh'));
  await page.waitForFunction(() => document.querySelector('[data-nr-translation="0"]')?.textContent === '第1段の対訳です。', null, { timeout: 8000 });
  assert.equal(await page.$eval('.novel-reader p[data-i="0"]', node => node.previousElementSibling?.dataset.nrTranslation), '0', '对照在原文前面');
  /* 往下滚一点再换成日中：找当前看到的段落时按段号取译文，末段不在视口里也不出错，停在对应的那一段 */
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 600);
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 400)));
  const current = await page.evaluate(() => {
    return Number([...document.querySelectorAll('.novel-reader p[data-i]')].find(node => node.getBoundingClientRect().bottom > 64)?.dataset.i);
  });
  assert.ok(current > 0, '已经滚过开头');
  await page.click('[data-reader-action="menu"]');
  await page.click('[data-nr-pair="ja:zh-Hans"]');
  await page.waitForFunction(() => window.calls.some(([action]) => action === 'switch'), null, { timeout: 5000 });
  const [, edition, at] = (await page.evaluate(() => window.calls)).find(([action]) => action === 'switch');
  assert.equal(edition, 'novel-ja');
  assert.ok(at.charOffset >= (current - 1) * 100 && at.charOffset <= (current + 1) * 100, JSON.stringify([current, at]));
  assert.deepEqual((await page.evaluate(() => window.calls)).filter(([action]) => action === 'rejection'), []);
  assert.deepEqual(page.problems, []);
});

test('阅读器：对照在前的长章节滚动后，正文没有逐词 span，悬停下划线对准指着的词', async () => {
  const paragraphs = Array.from({ length: 60 }, (_, i) => `ジョバンニは川岸をゆっくり歩きながら、頭の上を静かに流れていく銀河を見ていました。第${i + 1}段。`);
  const sentences = Object.fromEntries(paragraphs.map((_, i) => [i + ':0', `第${i + 1}段：乔班尼沿着河岸慢慢走着，看着银河在头顶上静静地流过。`]));
  await page.evaluate(({ paragraphs, sentences }) => {
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ bilingual: true, dir: 's', turn: 'scroll', counterpartFirst: true }));
    Object.assign(window.handlers, {
      novel_detail: () => ({ book: { languages: 'ja', chapterCount: 1, title: '銀河鉄道の夜' }, editions: [{ id: 'novel-ja', language: 'ja', format: 'epub' }, { id: 'novel-zh', language: 'zh', format: 'epub' }] }),
      novel_bookmarks: () => [],
      novel_chapter: request => ({ idx: request.index, title: '', paragraphs }),
      novel_bilingual: () => ({ available: true, target: 'novel-zh', sentences, joined: {}, missing: [], corrected: [], perfect: true }),
    });
  }, { paragraphs, sentences });
  await page.evaluate(() => window.mountReader('novel-ja'));
  await page.waitForFunction(() => document.querySelector('[data-nr-translation="0"]')?.textContent.startsWith('第1段'), null, { timeout: 8000 });
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 2400);
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 400)));
  /* 词的矩形用 Intl.Segmenter 加 Range 量，和 #2507 的阅读器测试同一个办法 */
  const target = await page.evaluate(() => {
    const para = [...document.querySelectorAll('.novel-reader p[data-i]')].find(node => node.getBoundingClientRect().top > 120);
    const node = para.firstChild, range = document.createRange();
    const words = [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(node.data)].filter(word => word.isWordLike);
    const word = words[2];
    range.setStart(node, word.index);
    range.setEnd(node, word.index + word.segment.length);
    const box = range.getBoundingClientRect();
    return { i: Number(para.dataset.i), translationFirst: para.previousElementSibling?.dataset.nrTranslation === para.dataset.i,
      spans: document.querySelectorAll('.novel-reader .nr-body .nr-word, .novel-reader p[data-i] span').length,
      x: box.x + box.width / 2, y: box.y + box.height / 2, left: box.left, width: box.width, bottom: box.bottom };
  });
  assert.ok(target.i > 3, '已经滚进章节中间');
  assert.ok(target.translationFirst, '对照在原文前面');
  assert.equal(target.spans, 0, '正文和对照里都没有逐词 span');
  await page.mouse.move(target.x, target.y);
  await page.waitForFunction(() => document.querySelector('.nr-hover-layer .nr-word-hover')?.getBoundingClientRect().width > 0, null, { timeout: 5000 });
  const line = await page.$eval('.nr-hover-layer .nr-word-hover', node => { const box = node.getBoundingClientRect(); return { left: box.left, width: box.width, bottom: box.bottom }; });
  assert.ok(Math.abs(line.left - target.left) < 1.5 && Math.abs(line.width - target.width) < 1.5, JSON.stringify([line, target]));
  assert.ok(Math.abs(line.bottom - target.bottom) < 8, '下划线贴着这个词的底边：' + JSON.stringify([line, target]));
  assert.deepEqual(page.problems, []);
});

test('阅读器：换字形只把中文换成繁体或简体（词组级），不换版本；简繁对照时不给换', async () => {
  const hans = ['他后来回到门口，头发很长。', '皇后也来了，大家去面馆吃面。'];
  const japanese = ['彼は後で戸口に戻った。', '皇后も来た。'];
  await page.evaluate(({ hans, japanese }) => {
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ spread: 'single', turn: 'slide' }));
    window.books = {
      'novel-hans': { book: { languages: 'zh-Hans', variant: 'zh-Hans', chapterCount: 1, title: '银河铁道之夜' }, editions: [{ id: 'novel-hans', language: 'zh', variant: 'zh-Hans', format: 'epub' }], paragraphs: hans },
      'novel-ja': { book: { languages: 'ja', variant: 'ja', chapterCount: 1, title: '銀河鉄道の夜' }, paragraphs: japanese,
        editions: [{ id: 'novel-ja', language: 'ja', variant: 'ja', format: 'epub' }, { id: 'novel-hans', language: 'zh', variant: 'zh-Hans', format: 'epub' }] },
      'novel-pair': { book: { languages: 'zh-Hans', variant: 'zh-Hans', chapterCount: 1, title: '银河铁道之夜' }, paragraphs: hans,
        editions: [{ id: 'novel-pair', language: 'zh', variant: 'zh-Hans', format: 'epub' }, { id: 'novel-hant', language: 'zh', variant: 'zh-Hant', format: 'epub' }] },
    };
    let current = '';
    Object.assign(window.handlers, {
      novel_detail: request => { current = request.id; const { book, editions } = window.books[request.id]; return { book, editions }; },
      novel_bookmarks: () => [],
      novel_chapter: request => ({ idx: request.index, title: '', paragraphs: window.books[current].paragraphs }),
      novel_bilingual: () => ({ available: true, target: 'novel-x', sentences: { '0:0': '他后来回到门口。', '1:0': '皇后也来了。' }, joined: {}, missing: [], corrected: [], perfect: true }),
    });
  }, { hans, japanese });
  const body = () => page.$$eval('.novel-reader p[data-i]', nodes => nodes.map(node => node.textContent));

  /* 只有一个简体版：字形按钮照样有，和语言对分开 */
  await page.evaluate(() => window.mountReader('novel-hans'));
  await page.waitForSelector('.novel-reader p[data-i="1"]');
  await page.click('[data-reader-action="menu"]');
  assert.equal(await page.$eval('[data-nr-pairs]', node => node.hidden), true, '只有一种语言，没有语言对');
  assert.deepEqual(await page.$$eval('[data-nr-script]', buttons => buttons.map(button => [button.textContent, button.getAttribute('aria-pressed')])),
    [['简体字形', 'true'], ['繁体字形', 'false']]);
  await page.click('[data-nr-script="Hant"]');
  await page.waitForFunction(() => document.querySelector('.novel-reader p[data-i="0"]')?.textContent.startsWith('他後來'), null, { timeout: 8000 });
  assert.deepEqual(await body(), ['他後來回到門口，頭髮很長。', '皇后也來了，大家去麵館吃麵。'], '后来→後來、头发→頭髮，皇后的后不变');
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('megulit-novel-reader'))).script, 'Hant');
  assert.equal((await page.evaluate(() => window.calls)).some(([action]) => action === 'switch'), false, '换字形不换版本');

  /* 日文正文、简体对照：只换对照，日文不动 */
  await page.evaluate(() => {
    const prefs = JSON.parse(localStorage.getItem('megulit-novel-reader'));
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ ...prefs, bilingual: true }));
  });
  await page.evaluate(() => window.mountReader('novel-ja'));
  await page.waitForFunction(() => document.querySelector('[data-nr-translation="0"]')?.textContent === '他後來回到門口。', null, { timeout: 8000 });
  assert.deepEqual(await body(), japanese);
  assert.equal(await page.$eval('[data-nr-translation="0"]', node => node.lang), 'zh-Hant');
  await page.click('[data-reader-action="menu"]');
  await page.click('[data-nr-script="Hans"]');
  await page.waitForFunction(() => document.querySelector('[data-nr-translation="0"]')?.textContent === '他后来回到门口。', null, { timeout: 8000 });

  /* 简繁对照：两边各是各的字形，不给换 */
  await page.evaluate(() => window.mountReader('novel-pair'));
  await page.waitForSelector('.novel-reader p[data-i="1"]');
  await page.click('[data-reader-action="menu"]');
  assert.deepEqual(await page.$$eval('[data-nr-pair]', buttons => buttons.map(button => button.textContent)), ['简繁', '繁简']);
  await page.click('[data-nr-pair="zh-Hans:zh-Hant"]');
  await page.waitForFunction(() => document.querySelector('[data-nr-translation="0"]:not([hidden])'), null, { timeout: 8000 });
  await page.click('[data-reader-action="menu"]');
  assert.equal(await page.$eval('[data-nr-script-box]', node => node.hidden), true);
  assert.deepEqual((await page.evaluate(() => window.calls)).filter(([action]) => action === 'rejection'), []);
  assert.deepEqual(page.problems, []);
});

/* 换字形的三处配套：开关双语、保存校订、书内搜索（#2517 评审） */
async function scriptBooks(page, prefs) {
  await page.evaluate(prefs => {
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ spread: 'single', turn: 'slide', ...prefs }));
    const hans = ['他后来回到门口，头发很长。', '皇后也来了。'];
    window.books = {
      'novel-hans': { book: { languages: 'zh-Hans', variant: 'zh-Hans', chapterCount: 1, title: '银河铁道之夜' }, paragraphs: hans,
        editions: [{ id: 'novel-hans', language: 'zh', variant: 'zh-Hans', format: 'epub' }, { id: 'novel-hant', language: 'zh', variant: 'zh-Hant', format: 'epub' }],
        sentences: { '0:0': '他後來回到門口，頭髮很長。', '1:0': '皇后也來了。' } },
      'novel-ja': { book: { languages: 'ja', variant: 'ja', chapterCount: 1, title: '銀河鉄道の夜' }, paragraphs: ['彼は後で戸口に戻った。', '皇后も来た。'],
        editions: [{ id: 'novel-ja', language: 'ja', variant: 'ja', format: 'epub' }, { id: 'novel-hans', language: 'zh', variant: 'zh-Hans', format: 'epub' }],
        sentences: { '0:0': '他后来回到门口。', '1:0': '皇后也来了。' } },
    };
    let current = '';
    Object.assign(window.handlers, {
      novel_detail: request => { current = request.id; const { book, editions } = window.books[request.id]; return { book, editions }; },
      novel_bookmarks: () => [],
      novel_chapter: request => ({ idx: request.index, title: '第一章', paragraphs: window.books[current].paragraphs }),
      novel_bilingual: request => ({ available: true, target: 'novel-x', sentences: request.correction ? { ...window.books[current].sentences, [request.correction.key]: request.correction.text } : window.books[current].sentences,
        joined: {}, missing: [], corrected: request.correction ? [request.correction.key] : [], perfect: true }),
      novel_find: request => ({ rows: request.query === '后来' ? [{ chapterIdx: 0, chapterTitle: '第一章', paragraph: 0, start: 1, end: 3, before: '他', match: '后来', after: '回到门口' }] : [], more: false }),
    });
  }, prefs);
}

test('阅读器：简繁配对时先换成繁体字形再开双语，正文回到简体，对照保持繁体', async () => {
  await scriptBooks(page, { bilingual: false, script: 'Hant', pairs: { 'zh-Hans': 'zh-Hant' } });
  await page.evaluate(() => window.mountReader('novel-hans'));
  await page.waitForFunction(() => document.querySelector('.novel-reader p[data-i="0"]')?.textContent.startsWith('他後來'), null, { timeout: 8000 });
  await page.click('[data-reader-action="menu"]');
  await page.click('[data-reader-action="language"]');
  await page.waitForFunction(() => document.querySelector('[data-nr-translation="0"]:not([hidden])')?.textContent === '他後來回到門口，頭髮很長。', null, { timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('.novel-reader p[data-i="0"]')?.textContent === '他后来回到门口，头发很长。', null, { timeout: 8000 })
    .catch(async error => { throw Error(error.message + ' :: ' + await page.$eval('.novel-reader p[data-i="0"]', node => node.textContent)); });
  assert.deepEqual(page.problems, []);
});

test('阅读器：对照用繁体字形显示时校订译文，存回简体版的仍是简体', async () => {
  await scriptBooks(page, { bilingual: true, script: 'Hant' });
  await page.evaluate(() => window.mountReader('novel-ja'));
  await page.waitForFunction(() => document.querySelector('[data-nr-translation="0"] .nr-translation-text')?.textContent === '他後來回到門口。', null, { timeout: 8000 });
  const save = async edit => {
    await page.click('[data-nr-translation="0"] button');
    await page.waitForSelector('dialog.nr-edit-translation textarea');
    if (edit) await page.fill('dialog.nr-edit-translation textarea', edit);
    await page.click('dialog.nr-edit-translation [type=submit]');
    await page.waitForFunction(() => !document.querySelector('dialog.nr-edit-translation'));
    return (await page.evaluate(() => window.calls)).filter(([action, request]) => action === 'novel_bilingual' && request.correction).at(-1)[1].correction.text;
  };
  assert.equal(await save(''), '他后来回到门口。', '没改就原样存简体');
  assert.equal(await save('他後來回家了。'), '他后来回家了。', '改过的换回简体再存');
  assert.deepEqual(page.problems, []);
});

test('阅读器：繁体字形显示时书内搜索，输入繁体、简体都能搜到，结果按繁体显示', async () => {
  await scriptBooks(page, { script: 'Hant' });
  await page.evaluate(() => window.mountReader('novel-hans'));
  await page.waitForFunction(() => document.querySelector('.novel-reader p[data-i="0"]')?.textContent.startsWith('他後來'), null, { timeout: 8000 });
  await page.click('[data-reader-action="menu"]');
  await page.click('[data-reader-action="search"]');
  for (const query of ['後來', '后来']) {
    await page.fill('.nr-book-search [name=query]', query);
    await page.press('.nr-book-search [name=query]', 'Enter');
    await page.waitForSelector('[data-search-hit="0"]', { timeout: 5000 });
    assert.equal(await page.$eval('[data-search-hit="0"] span', node => node.textContent), '他後來回到門口', query);
    await page.fill('.nr-book-search [name=query]', '');
  }
  assert.deepEqual(page.problems, []);
});

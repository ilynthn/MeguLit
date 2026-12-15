// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 书架搜索、导入和失败提示的界面（web/novel-search.js、novel-acquire.js、novel-failure.js、novel-discover.js），
   在无头 Edge 里用真实模块和一个假的 api 跑：
   1. 搜索结果分得清能不能读：可直接读 / 需要网络环境 / 只有书目各有标记，只有书目的作品折叠在最后，
      能读的作品里只有书目的卷也折起来
   2. 失败原因码显示对应的说明和下一步按钮；unknown 写明去 QQ 群发日志，「提取日志」直接打开提取流程
   3. 误导入：点分卷书目（第 3 卷）时只找到整部网文，默认不选整部网文；确认后加入的是第 3 卷本身，
      不是那部几百话的网文。发现页的书页走同一个判断
   MEGULIT_PLAYWRIGHT 指向 playwright-core；本机没有时跳过（CI 上必跑，见 helpers/playwright.cjs）。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP bookshelf acquire UI (no playwright-core)'); process.exit(0); }

const web = path.join(__dirname, '..', 'web');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const harness = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body><main><section id="host"></section><div id="detail"></div></main>
<script type="module">
import { createUnifiedSearch } from './novel-search.js';
import { createDownloadStore } from './novel-downloads.js';
import { failureCopy, FAILURE_REASONS } from './novel-failure.js';
import { discoverMessages, paintDiscoveryDetail } from './novel-discover.js';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
window.calls = [];
window.handlers = {};
const api = (action, request = {}) => {
  window.calls.push([action, JSON.parse(JSON.stringify(request))]);
  const handler = window.handlers[action];
  return handler ? Promise.resolve().then(() => handler(request)) : Promise.resolve({});
};
window.mountSearch = (locale = 'zh') => {
  const downloads = createDownloadStore(api);
  window.search = createUnifiedSearch(document.getElementById('host'), { api, esc, locale, downloads, onOpenBook: id => window.calls.push(['open', id]),
    openSettings: section => window.calls.push(['settings', section]), toast: text => window.calls.push(['toast', text]) });
};
window.mountDetail = (book, locale = 'zh') => {
  const controller = new AbortController();
  paintDiscoveryDetail(document.getElementById('detail'), { selection: { catalog: true, provider: 'bangumi', book }, api, esc, locale, w: discoverMessages(locale),
    signal: controller.signal, backButton: label => '<button type="button" data-nv-back>' + esc(label) + '</button>',
    onBack() {}, onLocal() {}, onImported() {}, onRead: id => window.calls.push(['read', id]) });
};
window.failureCopy = failureCopy;
window.FAILURE_REASONS = FAILURE_REASONS;
window.ready = true;
</script></body></html>`;
/* CI 2026-12-14 (#2321, shard 5): one test's page never set window.ready. page.goto had come back, so the harness module had run
   or failed (a request that never answers makes goto itself time out); with one of its modules answered 404 it fails exactly so.
   The server read each file from disk per request and answered any read error, a busy runner's passing EBUSY too, with a 404.
   The scripts and styles are read once here, before any page asks for them; a file that cannot be read fails the whole file. */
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
  if (!file.startsWith(web)) { response.writeHead(403); return response.end(); }
  if (preloaded.has(file)) { response.writeHead(200, { 'content-type': types[path.extname(file)] }); return response.end(preloaded.get(file)); }
  fs.readFile(file, (error, data) => {
    if (error) { response.writeHead(404); return response.end(); }
    response.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    response.end(data);
  });
});

const TITLE = '転生したらスライムだった件';
const catalogVolume = n => ({ source: 'bangumi', group: 'online', id: 'b' + n, title: `${TITLE} ${n}`, author: '伏瀬', format: 'catalog', kind: 'novel', access: 'catalog', readable: false,
  relevance: 320, workKey: 'tensura', workTitle: TITLE, volumeKey: 'v' + n, volume: n, volumes: '', language: 'ja',
  task: { kind: 'catalog', bookKind: 'novel', provider: 'bangumi', id: 'b' + n, title: `${TITLE} ${n}`, author: '伏瀬' } });
const RESULTS = {
  local: { items: [] },
  syosetu: { alias: TITLE, items: [{ source: 'syosetu', group: 'online', id: 'n6316bn', title: TITLE, author: '伏瀬', format: 'web', kind: 'novel', access: 'direct', readable: true,
    relevance: 420, episodes: 304, workKey: 'tensura', workTitle: TITLE, volumeKey: '', language: 'ja', task: { kind: 'syosetu', id: 'n6316bn' } }] },
  bangumi: { alias: TITLE, items: [catalogVolume(1), catalogVolume(2), catalogVolume(3),
    { source: 'bangumi', group: 'online', id: 'c1', title: '異聞 ～魔国暮らしのトリニティ～ 1', author: '戸野タエ', format: 'catalog', kind: 'comic', access: 'catalog', readable: false,
      relevance: 200, workKey: 'trinity', workTitle: '異聞 ～魔国暮らしのトリニティ～', volumeKey: 'v1', task: { kind: 'catalog', provider: 'bangumi', id: 'c1', title: 'x' } }] },
  'jump-plus': { items: [{ source: 'jump-plus', name: '少年ジャンプ＋', group: 'online', id: '3270', title: `${TITLE} 第120話`, author: '川上泰樹', format: 'web', kind: 'comic',
    access: 'external', readable: true, relevance: 380, workKey: 'tensura-comic', workTitle: TITLE, volumeKey: '', url: 'https://shonenjumpplus.com/episode/3270' }] },
  aozora: { items: [], error: 'WEBNOVEL_UNREACHABLE', reason: 'needs_proxy' },
  'hosted:nas': { items: [], error: 'HOSTED_FULL', reason: 'disk_full' },
  'website:odd': { items: [], error: 'NOVEL_SEARCH_FAILED', reason: 'unknown' },
};
const SOURCES = ['local', 'syosetu', 'bangumi', 'jump-plus', 'aozora', 'hosted:nas', 'website:odd'].map(id => ({ id, group: id === 'local' ? 'local' : 'online', name: { aozora: '青空文庫', 'jump-plus': '少年ジャンプ＋', 'hosted:nas': '家里的 NAS', 'website:odd': '某网站' }[id] }));

let browser, page;
async function fresh() {
  page = await browser.newPage({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' });
  /* the harness module runs before the load event page.goto waits for: not ready then means it failed, and this says why */
  const problems = [];
  page.on('pageerror', error => problems.push('page error: ' + error.message));
  page.on('response', reply => { if (reply.status() >= 400 && !reply.url().endsWith('/favicon.ico')) problems.push(reply.status() + ' ' + reply.url()); });
  page.on('requestfailed', request => problems.push('failed ' + request.url() + ' ' + request.failure()?.errorText));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(await page.evaluate(() => window.ready), true, 'the harness did not start: ' + (problems.join('; ') || 'no error reported'));
  await page.evaluate(({ results, sources }) => {
    let tasks = [];
    Object.assign(window.handlers, {
      novel_search_sources: () => ({ sources }),
      novel_search_all: request => results[request.source] || { items: [] },
      novel_downloads: request => {
        if (request.operation === 'start') {
          const task = { id: 't' + tasks.length, request: request.task, phase: 'queued', title: request.task.display?.title || request.task.title };
          tasks = [task, ...tasks];
          return { tasks, concurrency: 3, active: 1, task };
        }
        return { tasks, concurrency: 3, active: 0 };
      },
      novel_wish_add: () => ({ bookId: 'wish-1' }),
    });
  }, { results: RESULTS, sources: SOURCES });
}
const searchFor = async query => {
  await page.evaluate(() => window.mountSearch());
  await page.evaluate(text => window.search.run(text), query);
  await page.waitForFunction(() => !document.querySelector('.nv-us-spin') && document.querySelectorAll('[data-nv-us-version]').length >= 6);
};

test.before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({ channel: 'msedge', headless: true });
});
test.after(async () => { await browser?.close(); server.close(); });
test.beforeEach(fresh);
test.afterEach(async () => { await page?.close(); });

test('拷贝漫画发现页的轮播宣传语不是书名，普通书卡不逐本请求详情', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'copy-catalog-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const site = { id: 'mangacopy', api: 'https://catalog.invalid/' };
  const visited = [];
  const pages = {
    '/comics': `<div class="carousel-item loadingSwiperIcon active">
      <a href="/comic/boat"><img class="swiper" alt=""></a>
      <div class="carousel-caption"><a href="/comic/boat"><p>兩人踏上冒險旅程</p></a></div>
    </div>
    <ul class="recommendRightContentList"><a href="/comic/moon"><li class="recommendRightContentItem">
      <div class="recommendRightContentItemImage"><img alt="月光"></div>
      <p class="recommendRightContentItemText twoLines">月光</p></li></a></ul>
    <div class="col-auto exemptComic_Item">
      <div class="exemptComic_Item-img loadingIcon hoverImage"><a href="/comic/snow"><img alt=""></a></div>
      <div class="exemptComicItem-txt"><a href="/comic/snow"><p class="twoLines" title="雪夜">雪夜</p></a></div>
    </div>`,
    '/comic/boat': `<h6 title="星之舟">星之舟</h6>
      <a href="/comic/boat/chapter/00000000-0000-0000-0000-000000000001" title="第01話"><li>第01話</li></a>`,
  };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!(url.pathname in pages)) return route.abort();
    visited.push(url.pathname);
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pages[url.pathname] });
  });
  const ctx = { root, web: { browserBinary: () => 'fixture', startBrowser: async () => ({
    navigate: async url => { await page.goto(url); }, evaluate: script => page.evaluate(script),
    takeDownloads: async () => {}, on() {}, onExit() {}, exited: () => false, close: async () => {},
  }) } };
  const manga = require('../services/novel/source/preset-manga.cjs');
  const { items } = await manga.browse(site, ctx, '', 0);
  assert.deepEqual(items.map(i => [i.series, i.title]), [['boat', '星之舟'], ['moon', '月光'], ['snow', '雪夜']]);
  assert.deepEqual(visited, ['/comics', '/comic/boat']);
  const chapters = await manga.browse(site, ctx, '', 0, { series: items[0].series });
  assert.equal(chapters.items[0].title, items[0].title + ' 第1話');
});

test('详情按钮点击前不查询，确认后才下载，配对和无结果都不打开阅读器或调用翻译', async () => {
  await page.evaluate(async () => {
    const { presetShelf } = await import('./novel-presets.js');
    let accepted = false;
    const items = [{ title: '雪夜', language: 'zh', source: 'Wikisource', task: { kind: 'preset', id: 'result' } }];
    window.presets = presetShelf({ locale: 'zh', esc: String, active: () => true, toast: () => {},
      api: async (action, request) => {
        if (action !== 'novel_presets') window.calls.push(action);
        window.calls.push(request.operation);
        if (request.operation === 'accept') accepted = true;
        if (['status', 'accept'].includes(request.operation)) return { accepted,
          sites: [{ key: 'a', name: 'Wikisource', language: 'zh', kind: 'novel' }],
          book: { title: '雪夜', language: 'ja', kind: 'novel' } };
        return request.id === 'no-match' ? { reason: 'missing', items: [] } : { items };
      },
      downloads: { start: async task => { window.calls.push(task.id); return { phase: 'done', readPair: 'ja' }; } },
      read: (id, source) => window.calls.push('read-' + id + '-' + source),
    });
    window.presets.bindFind(document.body, 'ja');
    window.presets.bindFind(document.body, 'no-match');
  });
  const buttons = page.getByRole('button', { name: '查找对应版本' });
  assert.deepEqual(await page.evaluate(() => window.calls), []);
  await buttons.first().click();
  const dialog = page.locator('dialog');
  await dialog.getByText('同意并继续').waitFor();
  assert.match(await dialog.innerText(), /与 MeguLit 无关.*版权归原作者.*自行承担.*第三方站点.*书名、作者/);
  assert.deepEqual(await page.evaluate(() => window.calls), ['status']);
  await dialog.getByText('同意并继续').click();
  await dialog.getByText('下载并配对', { exact: false }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls), ['status', 'accept', 'find']);
  await dialog.getByText('雪夜', { exact: true }).last().click();
  await dialog.waitFor({ state: 'hidden' });
  await buttons.last().click();
  await page.waitForFunction(() => window.calls.length >= 6);
  await dialog.waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.calls), ['status', 'accept', 'find', 'result', 'status', 'find']);
  await page.evaluate(() => { void window.presets.browse(); });
  await dialog.getByText('下载并导入', { exact: false }).waitFor();
  await dialog.getByText('取消').click();
});

test('search results mark what can be read and fold catalog-only entries', async () => {
  await searchFor('关于我转生变成史莱姆这档事');
  const cards = await page.$$eval('[data-nv-us-version]', nodes => nodes.map(node => ({ access: node.dataset.access, badge: node.querySelector('[data-nv-us-access]').textContent,
    folded: Boolean(node.closest('details')), foldKind: node.closest('details')?.dataset.nvUsFold || '', source: node.querySelector('.nv-us-source').textContent })));
  const web = cards.find(card => card.source.startsWith('成为小说家吧'));
  assert.deepEqual([web.access, web.badge, web.folded], ['direct', '可直接读', false], 'the web serial is marked readable and shown up front');
  const jump = cards.find(card => card.source.startsWith('少年ジャンプ＋'));
  assert.deepEqual([jump.access, jump.badge, jump.folded], ['external', '需要网络环境', false], 'the free chapter on the site is marked as needing network access');
  const volumes = cards.filter(card => card.source.startsWith('图书目录'));
  assert.ok(volumes.length >= 4 && volumes.every(card => card.access === 'catalog' && card.badge === '只有书目'), 'every catalog entry says it only has catalog data');
  assert.ok(volumes.filter(card => card.foldKind.startsWith('more:')).length === 3, 'the catalog volumes of a readable work are folded under it');
  assert.ok(volumes.some(card => card.foldKind === 'catalog'), 'a work with only catalog entries sits in the last, folded group');
  const order = await page.$$eval('.nv-us-groups > *', nodes => nodes.map(node => node.matches('details') ? 'fold' : 'work'));
  assert.equal(order.at(-1), 'fold', 'catalog-only works come after every readable work');
  assert.equal(await page.$eval('[data-nv-us-fold="catalog"]', node => node.open), false, 'the catalog-only group starts closed while readable works exist');
  const alias = await page.$eval('[data-kind="alias"]', node => node.textContent);
  assert.match(alias, /关于我转生变成史莱姆这档事/);
  assert.match(alias, new RegExp(TITLE), 'the original title found for the Chinese name is shown');
  /* 漫画标签：只剩漫画 */
  await page.evaluate(() => [...window.search.filterBar.segment.querySelectorAll('button')][2].click());
  const comics = await page.$$eval('[data-nv-us-version]', nodes => nodes.map(node => node.dataset.access));
  assert.deepEqual(comics.sort(), ['catalog', 'external'], 'the comics tab keeps only the comics');
});

test('each failure reason shows its own explanation and next steps', async () => {
  const copies = await page.evaluate(() => Object.fromEntries(['zh', 'en', 'ja'].map(locale =>
    [locale, window.FAILURE_REASONS.map(reason => window.failureCopy(reason, locale))])));
  for (const [locale, list] of Object.entries(copies)) {
    assert.equal(new Set(list.map(copy => copy.title)).size, 9, `${locale}: nine reasons, nine different titles`);
    assert.ok(list.every(copy => copy.text && copy.actions.length), `${locale}: every reason explains itself and offers a next step`);
  }
  /* 各格式的上限不同（文本 64 MiB、压缩包 256 MiB、页数上限），说明里不写具体数字 */
  for (const [locale, list] of Object.entries(copies)) assert.doesNotMatch(list.find(copy => copy.reason === 'too_large').text, /\d/, `${locale}: too_large has no numbers`);
  const unknown = copies.zh.find(copy => copy.reason === 'unknown');
  assert.match(unknown.text, /「反馈」里点「提取日志」/);
  assert.match(unknown.text, /QQ 群 1131267542/);
  assert.match(unknown.text, /@lazydoll/);
  assert.match(unknown.text, /书架导入失败/);
  assert.deepEqual(unknown.actions.map(action => action.id), ['logs', 'retry']);
  assert.deepEqual(copies.zh.find(copy => copy.reason === 'needs_proxy').actions.map(action => action.id), ['network', 'switch']);
  assert.deepEqual(copies.zh.find(copy => copy.reason === 'disk_full').actions.map(action => action.id), ['space', 'retry']);

  await searchFor('关于我转生变成史莱姆这档事');
  const panels = await page.$$eval('[data-nv-us-fails] [data-nv-fail]', nodes => nodes.map(node => ({ reason: node.dataset.nvFail, text: node.textContent.replace(/\s+/g, ' '),
    actions: [...node.querySelectorAll('[data-nv-fail-action]')].map(button => button.dataset.nvFailAction) })));
  const byReason = Object.fromEntries(panels.map(panel => [panel.reason, panel]));
  assert.match(byReason.needs_proxy.text, /青空文庫：需要网络环境/);
  assert.deepEqual(byReason.needs_proxy.actions, ['network'], 'a search failure offers no "other source" button');
  assert.match(byReason.disk_full.text, /磁盘空间不够/);
  assert.deepEqual(byReason.disk_full.actions, ['space', 'retry']);
  assert.match(byReason.unknown.text, /1131267542/);

  await page.click('[data-nv-fail="needs_proxy"] [data-nv-fail-action="network"]');
  assert.deepEqual(await page.evaluate(() => window.calls.filter(([action]) => action === 'settings')), [['settings', 'novel-sources']], 'check network opens the source settings');
  await page.click('[data-nv-fail="unknown"] [data-nv-fail-action="logs"]');
  await page.waitForSelector('dialog.feedback-export-ask[open]');
  assert.equal(await page.$eval('dialog.feedback-export-ask [data-problem]', input => input.value), '书架导入失败', 'Export logs opens the export flow with the problem filled in');
});

test('a catalog volume never silently becomes the whole web serial', async () => {
  await page.evaluate(() => {
    window.handlers.novel_text_find = () => ({ items: [{ source: 'syosetu', id: 'n6316bn', title: '転生したらスライムだった件', episodes: 304, requiresConfirmation: true, score: 9 }],
      failures: [{ source: 'hosted', library: '家里的 NAS', reason: 'network' }] });
  });
  await searchFor('転生したらスライムだった件');
  await page.evaluate(() => { for (const node of document.querySelectorAll('details')) node.open = true; });
  await page.click('[data-nv-us-volume="v3"] .nv-us-pick');
  await page.waitForSelector('dialog[data-nv-acquire="catalog"] [name=nv-acq-source]');
  const dialog = await page.$eval('dialog[data-nv-acquire="catalog"]', node => ({ kicker: node.querySelector('[data-import-kicker]').textContent,
    checked: node.querySelector('[name=nv-acq-source]:checked').value, warning: node.querySelector('.nv-acq-warn')?.textContent || '',
    confirm: node.querySelector('[data-import-action="confirm"]').textContent }));
  assert.match(dialog.kicker, /第 3 卷/, 'the dialog says which volume is being imported');
  assert.equal(dialog.checked, 'wish', 'the whole web serial is not picked for the reader');
  assert.match(dialog.warning, /不是「第 3 卷」/, 'the whole web serial says it is not this volume');
  assert.match(dialog.confirm, /待读书/);
  await page.click('dialog[data-nv-acquire="catalog"] [data-import-action="confirm"]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-nv-acquire]'));
  const calls = await page.evaluate(() => window.calls);
  const wish = calls.find(([action]) => action === 'novel_wish_add');
  assert.ok(wish, 'the chosen volume is added to the shelf');
  assert.equal(wish[1].id, 'b3');
  assert.equal(wish[1].title, '転生したらスライムだった件 3', 'what goes on the shelf is volume 3 itself');
  assert.ok(!calls.some(([action, request]) => action === 'novel_downloads' && request.operation === 'start'), 'the web serial is not queued');
  assert.ok(!calls.some(([action]) => action === 'novel_web_shelf'), 'the web serial is not added');
  await page.waitForFunction(() => document.querySelector('[data-nv-us-volume="v3"] [data-nv-us-version]').dataset.phase === 'ready');

  /* 同一卷的书库文件：默认选它，确认后按第 3 卷的书目任务入队 */
  await page.evaluate(() => {
    window.handlers.novel_text_find = () => ({ items: [{ source: 'hosted', libraryId: 'nas', library: '家里的 NAS', ref: 'r3', title: '転生したらスライムだった件 3', score: 9 },
      { source: 'syosetu', id: 'n6316bn', title: '転生したらスライムだった件', episodes: 304, requiresConfirmation: true, score: 8 }], failures: [] });
  });
  await page.click('[data-nv-us-volume="v2"] .nv-us-pick');
  await page.waitForSelector('dialog[data-nv-acquire="catalog"] [name=nv-acq-source]');
  assert.equal(await page.$eval('[name=nv-acq-source]:checked', input => input.value), '0', 'the same volume in the library is the default');
  await page.click('dialog[data-nv-acquire="catalog"] [data-import-action="confirm"]');
  await page.waitForFunction(() => !document.querySelector('dialog[data-nv-acquire]'));
  const start = (await page.evaluate(() => window.calls)).find(([action, request]) => action === 'novel_downloads' && request.operation === 'start');
  assert.deepEqual([start[1].task.kind, start[1].task.id, start[1].task.title], ['catalog', 'b2', '転生したらスライムだった件 2'], 'the queued task is volume 2, not the web serial');
});

test('the discover book page does not preselect the whole web serial for a volume', async () => {
  await page.evaluate(() => {
    window.handlers.novel_text_find = () => ({ items: [{ source: 'syosetu', id: 'n6316bn', title: '転生したらスライムだった件', episodes: 304, requiresConfirmation: true, score: 9 }], failures: [] });
    window.handlers.novel_web_shelf = () => ({ bookId: 'web-1' });
    window.mountDetail({ id: 'b3', title: '転生したらスライムだった件 3', author: '伏瀬', kind: 'novel', japanese: true });
  });
  await page.click('[data-source-download]');
  await page.waitForSelector('dialog [name=nv-import-source]');
  assert.equal(await page.$eval('dialog [name=nv-import-source]:checked', input => input.value), 'wish', 'the want-to-read option is the default');
  assert.match(await page.$eval('dialog .nv-acq-warn', node => node.textContent), /不是/);
  await page.click('dialog [data-import-action="confirm"]');
  await page.waitForFunction(() => window.calls.some(([action]) => action === 'novel_wish_add' || action === 'novel_web_shelf'));
  const calls = await page.evaluate(() => window.calls);
  assert.ok(!calls.some(([action]) => action === 'novel_web_shelf'), 'confirming without changing the choice does not import the web serial');
  assert.equal(calls.find(([action]) => action === 'novel_wish_add')[1].title, '転生したらスライムだった件 3');
  assert.equal(calls.find(([action]) => action === 'novel_text_find')[1].bookKind, 'novel', 'the book kind goes with the text search');
});

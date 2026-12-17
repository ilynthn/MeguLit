// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startWeb } = require('./library-views-perf.cjs');

test('主窗口样式下长章悬停后滚动，清除词线并更新注音，期间没有长任务', async t => {
  let chromium;
  try { ({ chromium } = require('./helpers/playwright.cjs')); }
  catch (error) { return t.skip(error.message); }
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] });
  t.after(() => browser.close());
  const server = await startWeb();
  t.after(() => server.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // 保留主窗口的全部样式，尤其是会因正文节点增删而失效的祖先选择器。
  const index = fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8');
  const styles = index.match(/<link [^>]*rel="stylesheet"[^>]*>/g).join('');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <html class="nv-reading-root" data-library-merged><meta charset="utf-8">${styles}
    <link rel="stylesheet" href="daily.css"><link data-novel-style rel="stylesheet" href="novel.css">
    <body class="nv-reading-body"><div id="app"><div class="app-frame"><div class="titlebar">
    <div class="top-tabs-main"><button data-route="novel" hidden></button></div></div></div></div>
    <div class="nr-host"></div>` }));
  await page.goto(url);
  const point = await page.evaluate(async () => {
    const { openReader } = await import('/novel-reader.js');
    localStorage.setItem('megulit-novel-reader', JSON.stringify({ dir: 's' }));
    const paragraphs = Array.from({ length: 1500 }, (_, i) => '図書館の窓から遠くの山が見えた。' + i);
    const annotations = { paragraphs: paragraphs.map(() => [[0, 3, 'としょかん']]) };
    const api = async action => {
      if (action === 'novel_detail') return { book: { languages: 'ja', chapterCount: 1 } };
      if (action === 'novel_chapter') return { idx: 0, paragraphs, annotations };
      if (action === 'novel_bookmarks') return [];
      return {};
    };
    await openReader(document.querySelector('.nr-host'), {
      id: 'scroll', api, esc: String, w: { chapters: String }, toast: error => { throw Error(error); }
    });
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('.nr-body p[data-i="4"]').firstChild);
    const rect = range.getClientRects()[0];
    window.tasks = [];
    window.observer = new PerformanceObserver(list => tasks.push(...list.getEntries()));
    observer.observe({ type: 'longtask' });
    window.begin = performance.now();
    return { x: rect.left + 8, y: rect.top + rect.height / 2 };
  });
  await page.mouse.move(point.x, point.y);
  await page.waitForSelector('.nr-word-hover');
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => document.querySelector('.nr-stage').scrollTop === 1600);
  const result = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const entries = tasks.concat(observer.takeRecords());
    observer.disconnect();
    return {
      hovered: !!document.querySelector('.nr-word-hover'),
      reading: document.querySelector('.nr-auto-ruby span')?.textContent,
      longTasks: entries.filter(e => e.startTime >= begin).map(e => e.duration)
    };
  });
  assert.equal(result.hovered, false);
  assert.equal(result.reading, 'としょかん');
  assert.deepEqual(result.longTasks, [], '悬停和连续滚动期间不应出现 50 ms 以上的主线程任务');
});

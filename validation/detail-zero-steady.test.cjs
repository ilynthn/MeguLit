// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (主界面复测): the 零延迟翻译 state in a library game page flashed between 「—」 and 「已开启」. The page is drawn again
   whenever the library changes (enrichment, scans), and each redraw started from 「—」 until text_source_activity answered about a
   second later. A redraw now shows the state the work last answered and refreshes it behind. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { launch } = require('../services/cardinal/cdp.cjs');

test('a redrawn library game page keeps showing 零延迟翻译 已开启 instead of 「—」', { timeout: 120000 }, async () => {
  const web = path.resolve(__dirname, '../web'), origin = 'http://megulit-detail-zero.test';
  const css = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m => `<link rel="stylesheet" href="${m[1]}">`).join('');
  const browser = await launch({ viewport: { width: 1280, height: 900 } }), { page } = browser;
  try {
    page.route(url => {
      if (!url.startsWith(origin + '/')) return 'abort';
      const file = new URL(url).pathname.slice(1);
      if (!file) return { body: '<html data-theme="dark">' + css + '<div class="lm-detail"><main class="main"></main></div>', headers: { 'content-type': 'text/html; charset=utf-8' } };
      const ext = path.extname(file), type = ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : '';
      if (!type) return 'abort';
      try { return { body: fs.readFileSync(path.join(web, file)), headers: { 'content-type': type + '; charset=utf-8' } }; } catch { return { status: 404 }; }
    });
    await page.goto(origin + '/');
    await page.evaluate(async () => {
      const { renderGamePage } = await import('/game-detail.js');
      const empty = () => {};
      window.answers = [];
      window.mount = async () => {
        window.dispose?.();
        const api = async action => {
          if (action === 'game_detail') return { game: { id: 'A', title: 'Sample', engine: 'KiriKiri', available: true, readingSeconds: 0, learnedWords: 0, characters: 0 }, info: {}, counts: { sessions: 0 }, sessions: [], reception: { reviews: [] }, synopsis: { text: '' } };
          if (action === 'text_source_activity') return new Promise(resolve => window.answers.push(() => resolve({ active: true, source: 'script' })));
          if (action === 'game_enrich') return new Promise(() => {});
          return { first_player: { state: 'off' }, game_reviews_summary: { platforms: [] }, cn_version_guide: { chinese: false, switch: [], restore: [], online: { state: 'off' } }, jp_fetch_absence: { absent: false } }[action] ?? null;
        };
        window.dispose = await renderGamePage({ main: document.querySelector('main'), locale: 'zh', id: 'A', api, esc: String, icon: () => '', cover: () => '', number: String, datetime: String, relativeTime: () => '',
          isCurrent: () => true, learningMode: true, onJapaneseRestore: empty, onRemove: empty, onEdit: empty, onLaunch: empty, toast: empty });
      };
      window.zero = () => document.querySelector('[data-zero-label]')?.textContent ?? null;
    });
    const until = async (js, what) => { for (let i = 0; i < 100; i++) { const v = await page.evaluate(js); if (v) return v; await page.evaluate(() => new Promise(r => setTimeout(r, 50))); } throw Error('timed out: ' + what); };

    await page.evaluate(() => window.mount());
    await until('window.zero() !== null && window.answers.length', 'the first page asked for the state');
    assert.equal(await page.evaluate('window.zero()'), '—', 'nothing known yet on the first visit');
    await page.evaluate(() => { while (window.answers.length) window.answers.shift()(); });
    await until('window.zero() === "已开启"', 'the first answer shown');

    /* the library changed: the page is drawn again, and its new question is still on its way */
    await page.evaluate(() => window.mount());
    await until('window.zero() !== null && window.answers.length', 'the redrawn page asked again');
    assert.equal(await page.evaluate('window.zero()'), '已开启', 'the redraw shows the state it already knew, not 「—」');
  } finally {
    await browser.close();
  }
});

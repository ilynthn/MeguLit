// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 (owner: 「恢复日文」这类关键功能不要全藏在设置里，要在详情页上主动引导): the game page says in its head what this copy
   is and offers the one button that acts on it. A Chinese build is told so, with 换成日文 opening the page's own 换成日文
   entry; 不再提示 puts it away for good for this work. 2026-12-17 (owner: 「日文原版，可以直接开始 开着零延迟翻译……」这种说明性提示删掉，
   只留必要的操作入口): the line is one plain sentence and the button, with no explanation and no card around it, and a Japanese
   original, which needs nothing, is told nothing (its 零延迟翻译 button is in the launch row). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { launch } = require('../services/cardinal/cdp.cjs');

test('the next step: what states the guide takes', async () => {
  const { guideState } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'web', 'detail-guide.js')).href);
  assert.equal(guideState(null, null), '', 'nothing said before the checks answer');
  assert.equal(guideState({ chinese: true }, true), 'chinese');
  assert.equal(guideState({ chinese: false }, true), 'original', 'a release surely without Japanese script');
  assert.equal(guideState({ chinese: false, japaneseData: { status: 'missing' } }, null), 'missing');
  assert.equal(guideState({ chinese: false }, false), 'japanese');
});

test('game page: a Chinese build is guided to 换成日文, and 不再提示 keeps it away', { timeout: 120000 }, async () => {
  const web = path.resolve(__dirname, '../web'), origin = 'http://megulit-detail-guide.test';
  const css = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m => `<link rel="stylesheet" href="${m[1]}">`).join('');
  const browser = await launch({ viewport: { width: 1280, height: 900 } }), { page } = browser;
  try {
    page.route(url => {
      if (!url.startsWith(origin + '/')) return 'abort';
      const file = new URL(url).pathname.slice(1);
      if (!file) return { body: '<html data-theme="dark">' + css + '<main class="main" data-kids="dtv-bg"></main>', headers: { 'content-type': 'text/html; charset=utf-8' } };
      const ext = path.extname(file), type = ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : '';
      if (!type) return 'abort';
      try { return { body: fs.readFileSync(path.join(web, file)), headers: { 'content-type': type + '; charset=utf-8' } }; } catch { return { status: 404 }; }
    });
    await page.goto(origin + '/');
    await page.evaluate(async () => {
      const { renderGamePage } = await import('/game-detail.js');
      const empty = () => {};
      window.restores = 0;
      window.mount = async (id, chinese) => {
        window.dispose?.();
        const api = async action => {
          if (action === 'game_detail') return { game: { id, title: 'Sample', engine: 'KiriKiri', available: true, readingSeconds: 0, learnedWords: 0, characters: 0 }, info: {}, counts: { sessions: 0 }, sessions: [], reception: { reviews: [] }, synopsis: { text: '', source: '' } };
          if (action === 'cn_version_guide') return { chinese, switch: [], restore: [], online: { state: 'off' } };
          if (action === 'jp_fetch_absence') return { absent: false };
          if (action === 'game_enrich') return new Promise(() => {});
          return { first_player: { state: 'off' }, game_reviews_summary: { platforms: [] } }[action] ?? null;
        };
        window.dispose = await renderGamePage({ main: document.querySelector('main'), locale: 'zh', id, api, esc: String, icon: () => '', cover: () => '', number: String, datetime: String, relativeTime: () => '',
          isCurrent: () => true, learningMode: true, onJapaneseRestore: () => { window.restores++; }, onRemove: empty, onEdit: empty, onLaunch: empty, toast: empty });
      };
      window.guide = () => { const g = document.querySelector('.dh [data-dh-guide]'); return g && !g.hidden ? { state: g.dataset.state, text: g.textContent, lines: g.querySelectorAll('p').length, inHead: !!g.closest('.dh-notes'), card: getComputedStyle(g).backdropFilter !== 'none' || getComputedStyle(g).borderTopStyle !== 'none' } : null; };
    });
    const until = async (js, what) => { for (let i = 0; i < 100; i++) { const v = await page.evaluate(js); if (v) return v; await page.evaluate(() => new Promise(r => setTimeout(r, 50))); } throw Error('timed out: ' + what); };

    await page.evaluate(() => window.mount('cn', true));
    const shown = await until('guide()', 'the guide on a Chinese build');
    assert.equal(shown.state, 'chinese');
    assert.match(shown.text, /这是汉化版/, 'it says what this copy is');
    assert.match(shown.text, /换成日文/, 'and offers the way back to Japanese');
    assert.doesNotMatch(shown.text, /阅读层|译文仍会/, 'no explanation of how the reading layer works');
    assert.equal(shown.lines, 1, 'one line of words');
    assert.equal(shown.inHead, true, 'in the head, not a banner under the tabs');
    assert.equal(shown.card, false, 'a plain line, no card or glass around it');
    await page.evaluate(() => document.querySelector('[data-guide-go]').click());
    assert.equal(await page.evaluate('restores'), 1, 'its button opens the 换成日文 entry');

    await page.evaluate(() => document.querySelector('[data-guide-close]').click());
    assert.equal(await page.evaluate('guide()'), null, '不再提示 puts it away');
    await page.evaluate(() => window.mount('cn', true));
    await until('document.querySelector(".dh") && document.querySelector(".cn-guide:not([hidden])")', 'the checks answered again');
    assert.equal(await page.evaluate('guide()'), null, 'and it stays away on the next visit');

    await page.evaluate(() => window.mount('jp', false));
    await until('document.querySelector(".dh") && document.querySelector(".cn-guide")', 'the checks answered on a Japanese original');
    await page.evaluate(() => new Promise(r => setTimeout(r, 300)));
    assert.equal(await page.evaluate('guide()'), null, 'a Japanese original needs nothing, so nothing is said');
  } finally {
    await browser.close();
  }
});

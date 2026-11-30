// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startEdge, startWeb } = require('./library-views-perf.cjs');

async function waitForBoot(edge, navigation, previousDocument = null) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const state = await edge.evaluate(`(() => {
      if (performance.timeOrigin === ${previousDocument} || performance.getEntriesByType('navigation')[0]?.type !== ${JSON.stringify(navigation)}) return null;
      if (document.querySelector('#startup-retry')) return document.querySelector('#app').textContent;
      if (window.__MEGULIT_READY__ && document.querySelector('#main')?.childElementCount) return 'home';
      return null;
    })()`).catch(() => null);
    if (state) return state;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return 'timed out';
}

test('首页重载后仍能显示，日报图片缓存留在浏览器，界面设置照常保存', { timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-home-reload-'));
  let web, edge;
  try {
    try { edge = await startEdge(path.join(temp, 'edge')); }
    catch (error) { if (error.message === 'EDGE_NOT_FOUND') return t.skip('Edge unavailable'); throw error; }

    let saved = {};
    let oversized = false;
    web = await startWeb({
      async call(request) {
        switch (request.action) {
          case 'ui_state': return saved;
          case 'preserve_ui':
            // The Node service allows normal requests up to 512 KiB, including the envelope.
            if (JSON.stringify({ id: 1, request }).length > 512 * 1024) {
              oversized = true;
              throw new Error('REQUEST_TOO_LARGE');
            }
            saved = request.values;
            return { keys: Object.keys(saved).length };
          case 'home': return { games: [], stats: { readingSeconds: 0, words: 0, lookups: 0 }, preferences: { language: 'zh', accent: '#ad1539' } };
          default: return null;
        }
      },
    });
    await edge.send('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/` });
    assert.equal(await waitForBoot(edge, 'navigate'), 'home', '首页首次正常显示');

    const cacheLength = await edge.evaluate(`(async () => {
      const { rememberDaily } = await import('/home-depth.js');
      rememberDaily({ news: { items: [{ title: '日报缓存', image: 'data:image/webp;base64,' + 'A'.repeat(1500000) }] }, words: { words: [] } });
      localStorage.setItem('megulit-ui-language', 'zh');
      return localStorage.getItem('megulit-home-daily-v1').length;
    })()`);
    assert.ok(cacheLength > 512 * 1024);

    for (const migrated of [false, true]) {
      if (migrated) saved['megulit-storage-v2'] = '1';
      const previousDocument = await edge.evaluate('performance.timeOrigin');
      await edge.send('Page.reload');
      assert.equal(await waitForBoot(edge, 'reload', previousDocument), 'home', `重载后应显示首页，${oversized ? 'preserve_ui 收到 REQUEST_TOO_LARGE' : '未超出请求上限'}`);
      assert.equal(saved['megulit-ui-language'], 'zh');
      if (migrated) assert.equal(saved['tome-ui-language'], 'zh'); // @legacy-tomoyo
      assert.equal(await edge.evaluate("localStorage.getItem('megulit-home-daily-v1').length"), cacheLength);
    }
  } finally {
    await edge?.stop();
    web?.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});

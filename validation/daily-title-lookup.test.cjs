// SPDX-License-Identifier: GPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const daily = require('../services/daily.cjs');
const { startEdge } = require('./library-views-perf.cjs');

const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p => p && fs.existsSync(p));
const title = '新作が登場';
const paragraph = '作品を紹介する。';
const link = 'https://www.4gamer.net/games/1/';
const web = path.join(__dirname, '../web');
const assets = new Set(['/daily-view.js', '/daily.css', '/grimoire.css', '/reader/modules/furigana.js']);

test('daily list opens the article and the reader looks up title words with the title as the example', { skip: !hasEdge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-daily-title-'));
  const server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      return res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/grimoire.css"><link rel="stylesheet" href="/daily.css"><main></main>');
    }
    if (!assets.has(req.url)) {
      res.writeHead(404);
      return res.end();
    }
    res.setHeader('content-type', req.url.endsWith('.css') ? 'text/css' : 'text/javascript');
    res.end(fs.readFileSync(path.join(web, req.url.slice(1))));
  });
  let browser;
  t.after(async () => {
    server.close();
    try {
      await browser?.stop();
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const options = {
    env: { MEGULIT_RELAY_BASE: 'https://relay.test' },
    doh: async () => ({ ok: false }),
    fetch: async url => {
      if (url.endsWith('/api/news')) return { ok: true, json: async () => ({ items: [{ title, link, source: '4Gamer.net' }] }) };
      if (url.endsWith('/api/hotwords/daily')) return { ok: true, json: async () => ({ words: [] }) };
      if (url === link) return { ok: true, url, text: async () => `<title>配信サイトの見出し</title><article><p>${paragraph}</p></article>` };
      return { ok: false };
    },
  };
  const learning = {
    installed: () => true,
    tokenize: async text => (text.match(/新作|作品|紹介|./gu) || []).map(surface => surface === '新作'
      ? { surface, reading: 'しんさく', readingSource: 'dictionary' } : { surface }),
    readings: { resolve: words => words },
  };
  const dailyView = await daily.view(root, null, options);
  const article = await daily.article(root, link, { ...options, runtime: { learning: () => learning } });
  const plainArticle = await daily.article(root, link, options);
  assert.equal(article.paragraphs?.[0]?.text, paragraph);

  browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  const result = await browser.evaluate(`(async () => {
    const { mountDaily } = await import('/daily-view.js');
    const title = ${JSON.stringify(title)};
    const calls = [], cards = [], added = new Set();
    let article = ${JSON.stringify(article)};
    const api = async (name, payload) => {
      if (name === 'daily_view') return ${JSON.stringify(dailyView)};
      if (name === 'daily_article') return article;
      if (name === 'dictionary') {
        calls.push(payload.query);
        return [{ spelling: payload.query, definition: '词典释义' }];
      }
      if (name === 'daily_anki') {
        if (payload.check) return { added: added.has(payload.term) };
        cards.push(payload.sentence);
        added.add(payload.term);
      }
    };
    const main = document.querySelector('main');
    await mountDaily(main, { api, locale: 'zh', esc: String });
    const listTitle = main.querySelector('.dl-lead h2');
    const open = async () => {
      listTitle.click();
      await new Promise(resolve => setTimeout(resolve, 0));
      return document.querySelector('.rd:last-of-type');
    };
    const clickWord = async node => {
      node.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      await Promise.resolve();
    };
    const waitForAnkiButton = async (reader, selector) => {
      const deadline = performance.now() + 3000;
      do {
        const button = reader.querySelector(selector);
        if (button) return button;
        await new Promise(resolve => setTimeout(resolve, 0));
      } while (performance.now() < deadline);
      throw new Error('Anki button did not reach the expected state: ' + selector);
    };
    const reader = await open();
    const heading = reader.querySelector('h1');
    await clickWord(heading.querySelector('.rd-t') || heading);
    const titleCalls = calls.splice(0);
    const titleEntry = reader.querySelector('.rd-pop ol p')?.textContent ?? null;
    (await waitForAnkiButton(reader, '[data-rd-anki]:enabled')).click();
    const titleExample = cards.shift() ?? null;
    window.captureDailyTitle = async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      reader.querySelectorAll('.rd-t.on').forEach(node => node.classList.remove('on'));
      await clickWord(heading.querySelector('.rd-t') || heading);
      await new Promise(resolve => setTimeout(resolve, 350));
    };

    const body = reader.querySelector('.rd-ja');
    await clickWord(body.querySelector('.rd-t'));
    (await waitForAnkiButton(reader, '[data-rd-anki]:enabled')).click();
    const range = document.createRange();
    range.setStartBefore(body.firstChild);
    range.setEndAfter(body.children[1]);
    const selection = getSelection();
    selection.addRange(range);
    await clickWord(body.children[1]);
    selection.removeAllRanges();
    const bodyCalls = calls.splice(0);
    const bodyExample = cards.shift();

    await clickWord(heading.querySelector('.rd-t'));
    const existing = await waitForAnkiButton(reader, '[data-rd-anki]:disabled[aria-label]');
    existing.click();
    const duplicateExample = cards.shift() ?? null;
    calls.length = 0;

    article = ${JSON.stringify(plainArticle)};
    const plain = await open();
    const plainHeading = plain.querySelector('h1');
    await clickWord(plainHeading);
    const plainTitle = plainHeading.textContent, plainCalls = calls.splice(0);
    const typography = node => {
      const style = getComputedStyle(node);
      const { height, width } = node.getBoundingClientRect();
      return [style.fontFamily, style.fontSize, style.fontWeight, style.color, style.lineHeight, style.margin, width, height];
    };
    const headingStyle = typography(heading), plainStyle = typography(plainHeading);
    plain.remove();
    return { listTitle: listTitle.textContent, heading: heading.textContent, titleCalls, titleEntry, titleExample,
      bodyCalls, bodyExample, duplicateExample, plainTitle, plainCalls, headingStyle, plainStyle };
  })()`);
  if (process.env.MEGULIT_DAILY_TITLE_SCREENSHOT) {
    await browser.evaluate('window.captureDailyTitle()');
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MEGULIT_DAILY_TITLE_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  assert.equal(result.listTitle, title);
  assert.equal(result.heading, title);
  assert.deepEqual(result.bodyCalls, ['作品', '作品を']);
  assert.equal(result.bodyExample, paragraph);
  assert.equal(result.duplicateExample, null, 'an existing title card must not be saved again');
  assert.equal(result.plainTitle, title);
  assert.deepEqual(result.plainCalls, []);
  assert.deepEqual(result.headingStyle, result.plainStyle);
  assert.deepEqual(result.titleCalls, ['新作'], 'clicking the title should make exactly one lookup');
  assert.equal(result.titleEntry, '词典释义');
  assert.equal(result.titleExample, title);
});

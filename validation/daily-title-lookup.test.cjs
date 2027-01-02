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
const assets = new Set(['/lookup-host.js', '/daily-view.js', '/community-front.js', '/charts-view.js', '/mini-facts.js', '/talk-words.js', '/talk-fold.js', '/daily.css', '/grimoire.css', '/reader/modules/furigana.js']);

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
  /* 并发跑时偶发过页面打不开（之后在 chrome-error 页里 import 失败），原因还没抓到：打不开就直接报浏览器给的网络错误 */
  const { errorText } = await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  assert.ok(!errorText, '测试页没有打开：' + errorText);
  const result = await browser.evaluate(`(async () => {
    const { mountFront, frontSkeleton } = await import('/community-front.js');
    /* 点读框是游戏阅读层那一张（web/lookup-host.js）；这里用假的宿主接住日报交过去的请求 */
    const { useLookupHost } = await import('/lookup-host.js');
    const title = ${JSON.stringify(title)};
    const requests = [];
    let context = {}, open = false;
    useLookupHost({ setContext: value => { context = value; }, setArea() {}, capsule() {}, solid: () => false, menuOpen: () => false, closeMenu() {},
      word: async request => { open = true; const found = { start: request.position, end: request.position + 2 };
        requests.push({ kind: 'word', text: request.text, position: request.position, context, marks: request.rects(found.start, found.end).length }); return found; },
      range: request => { open = true; requests.push({ kind: 'range', text: request.text, picked: [...request.text].slice(request.start, request.end).join(''), context }); },
      close: () => { open = false; }, isOpen: () => open, onClosed() {} });
    let article = ${JSON.stringify(article)};
    const api = async name => {
      if (name === 'daily_view') return ${JSON.stringify(dailyView)};
      if (name === 'daily_article') return article;
      return null;
    };
    const main = document.querySelector('main');
    main.innerHTML = '<div class="leaderboard-page"><div class="lb-subrow"></div><div class="lb-body">' + frontSkeleton() + '</div></div>';
    await mountFront(main.firstElementChild, { api, locale: 'zh', esc: String });
    const listTitle = main.querySelector('.cf-lead h2');
    const openArticle = async () => {
      listTitle.click();
      await new Promise(resolve => setTimeout(resolve, 0));
      return document.querySelector('.rd:last-of-type');
    };
    /* 点这个节点里的第一个字（注音不算） */
    const clickWord = async node => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, { acceptNode: text => text.parentElement.closest('rt,rp') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      const text = walker.nextNode(), range = document.createRange();
      range.setStart(text, 0); range.setEnd(text, 1);
      const rect = range.getBoundingClientRect(), at = { bubbles: true, cancelable: true, button: 0, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
      const before = requests.length;
      text.parentElement.dispatchEvent(new PointerEvent('pointerdown', at));
      text.parentElement.dispatchEvent(new MouseEvent('click', at));
      /* the request goes out a few microtasks later; on a busy machine give it time */
      for (let i = 0; i < 100 && requests.length === before; i++) await new Promise(resolve => setTimeout(resolve, 20));
    };
    const reader = await openArticle();
    const heading = reader.querySelector('h1');
    await clickWord(heading.querySelector('.rd-t') || heading);
    const titleRequests = requests.splice(0);
    window.captureDailyTitle = async () => {
      await clickWord(heading.querySelector('.rd-t') || heading);
      await new Promise(resolve => setTimeout(resolve, 350));
    };

    const body = reader.querySelector('.rd-ja');
    await clickWord(body.querySelector('.rd-t'));
    const range = document.createRange();
    range.setStartBefore(body.firstChild);
    range.setEndAfter(body.children[1]);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    for (let i = 0; i < 100 && requests.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 20));
    selection.removeAllRanges();
    const bodyRequests = requests.splice(0);

    article = ${JSON.stringify(plainArticle)};
    const plain = await openArticle();
    const plainHeading = plain.querySelector('h1');
    await clickWord(plainHeading);
    const plainTitle = plainHeading.textContent, plainRequests = requests.splice(0);
    const typography = node => {
      const style = getComputedStyle(node);
      const { height, width } = node.getBoundingClientRect();
      /* layout sizes to a hundredth of a pixel: the two measurements differ in the last float digit on a busy machine */
      return [style.fontFamily, style.fontSize, style.fontWeight, style.color, style.lineHeight, style.margin, Math.round(width * 100) / 100, Math.round(height * 100) / 100];
    };
    const headingStyle = typography(heading), plainStyle = typography(plainHeading);
    plain.remove();
    return { listTitle: listTitle.textContent, heading: heading.textContent, titleRequests, bodyRequests, plainTitle, plainRequests, headingStyle, plainStyle,
      popups: document.querySelectorAll('.rd-pop').length };
  })()`);
  if (process.env.MEGULIT_DAILY_TITLE_SCREENSHOT) {
    await browser.evaluate('window.captureDailyTitle()');
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MEGULIT_DAILY_TITLE_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  assert.equal(result.listTitle, title);
  assert.equal(result.heading, title);
  assert.equal(result.plainTitle, title);
  assert.deepEqual(result.headingStyle, result.plainStyle);
  assert.equal(result.titleRequests.length, 1, 'clicking the title should make exactly one lookup');
  assert.deepEqual({ kind: result.titleRequests[0].kind, text: result.titleRequests[0].text, position: result.titleRequests[0].position },
    { kind: 'word', text: title, position: 0 }, '标题里的词能点读，整句是标题');
  assert.ok(result.titleRequests[0].marks > 0, '查到的词在标题上有位置');
  assert.deepEqual(result.titleRequests[0].context, { link, title, source: { kind: 'news' }, sentence: title }, '出处是这篇文章');
  assert.deepEqual(result.bodyRequests.map(request => [request.kind, request.text]), [['word', paragraph], ['range', paragraph]]);
  assert.equal(result.bodyRequests[1].picked, '作品を', '拖选的那一段连同整句交给点读框');
  assert.deepEqual(result.plainRequests.map(request => [request.kind, request.text]), [['word', title]], '没有分词结果的标题也能点');
  assert.equal(result.popups, 0, '日报不再自己画点读卡片');
});

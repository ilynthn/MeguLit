// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-05: the welcome notice on megulit.com said 「提交游戏名」 and carried a game-name form, the 「怎样才算适配成功」
   box, the release list and a feedback form, and took several screens on a phone: 「换成开发中 欢迎加群跟进后续更新 有任何问题请
   通过qq反馈 … 不要让在网站问游戏了 然后做短一点 移动端太长了」. The notice now says MeguLit is in development and sends updates
   and problems to the QQ group; the site has no form left. This test serves site/public to a headless Edge
   (services/cardinal/cdp.cjs, its own temporary profile, every other origin blocked) and checks what a visitor sees. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { launch } = require('../services/cardinal/cdp.cjs');
const root = path.join(__dirname, '..', 'site', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    // videos are not needed here and only slow the page down
    if (!file.startsWith(root) || !fs.existsSync(file) || path.extname(file) === '.mp4') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

async function visit(page, origin, { width, height, mobile, lang }) {
  await page.c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.goto(`${origin}/?nointro`);
  await page.waitForFunction(() => document.querySelector('.notice')?.open, undefined, { timeout: 20000 });
  await page.evaluate(l => document.querySelector(`.lang [data-lang="${l}"]`).click(), lang);
  await page.waitForFunction(() => !document.querySelector('.nt-news').hidden, undefined, { timeout: 5000 });
  // the dialog's entrance animation (lb-in) is over
  await page.waitForFunction(() => document.querySelector('.notice').getAnimations().every(a => a.playState !== 'running'), undefined, { timeout: 5000 });
}

test('the welcome notice: in development, follow and report through the QQ group, how to tell it works, two updates, no form, one phone screen', { timeout: 120000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: 1366, height: 768 } }), page = browser.page;
  try {
    page.route(url => url.startsWith(origin) || url.startsWith('data:') ? null : 'abort');

    for (const lang of ['zh', 'ja', 'en']) {
      await visit(page, origin, { width: 390, height: 844, mobile: true, lang });
      const seen = await page.evaluate(() => {
        const box = document.querySelector('.notice'), welcome = box.querySelector('.nt-welcome'), r = box.getBoundingClientRect();
        return {
          fields: box.querySelectorAll('input, textarea, select, form:not([method="dialog"])').length,
          title: welcome.querySelector('.nt-title').textContent, lede: welcome.querySelector('.nt-lede').textContent,
          buttons: [...welcome.querySelectorAll('.nt-actions > *')].map(b => b.textContent.trim()),
          buttonsShown: [...welcome.querySelectorAll('.nt-actions > *')].every(b => { const q = b.getBoundingClientRect(); return q.height > 0 && q.top >= 0 && q.bottom <= innerHeight; }),
          ok: welcome.querySelector('.nt-ok')?.textContent || '', okKeys: welcome.querySelectorAll('.nt-ok kbd').length,
          updates: [...welcome.querySelectorAll('.nt-updates li span')].map(x => ({ text: x.textContent, lines: Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight)) })),
          all: welcome.querySelector('.nt-news a')?.getAttribute('href'),
          top: r.top, bottom: r.bottom, viewport: innerHeight, scrolls: box.scrollHeight > box.clientHeight,
        };
      });
      assert.equal(seen.fields, 0, `${lang}: the notice has no input, text area or form`);
      assert.match(seen.title, { zh: /还在开发中/, ja: /開発中/, en: /in development/ }[lang], `${lang}: title`);
      assert.match(seen.lede, /QQ/, `${lang}: the lede points to the QQ group`);
      assert.equal(seen.buttons.length, 3, `${lang}: three buttons ${JSON.stringify(seen.buttons)}`);
      assert.match(seen.ok, { zh: /适配成功/, ja: /目安/, en: /tell it works/ }[lang], `${lang}: how to tell a game works`);
      assert.equal(seen.okKeys, 0, `${lang}: one sentence, no shortcut steps`);
      assert.equal(seen.updates.length, 2, `${lang}: the two newest updates ${JSON.stringify(seen.updates)}`);
      assert.match(seen.updates[0].text, { zh: /1\.4\.37：设置整体重新设计/, ja: /1\.4\.37：設定を全面的に再設計/, en: /1\.4\.37: settings redesigned/ }[lang], `${lang}: newest first, in this language`);
      assert.ok(seen.updates.every(u => u.lines >= 1 && u.lines <= 2), `${lang}: each update takes one or two lines ${JSON.stringify(seen.updates.map(u => u.lines))}`);
      assert.equal(seen.all, '/changelog.html', `${lang}: the rest is on the changelog page`);
      assert.ok(seen.buttonsShown, `${lang}: all three buttons are on screen`);
      assert.ok(seen.top >= 0 && seen.bottom <= seen.viewport, `${lang}: the notice fits a 390×844 phone (${Math.round(seen.top)}–${Math.round(seen.bottom)} of ${seen.viewport})`);
      assert.equal(seen.scrolls, false, `${lang}: nothing scrolls inside the notice`);
    }

    // On a computer, 「加入 QQ 群」 hands over to the page's QQ card (QR code, number, join link).
    await visit(page, origin, { width: 1366, height: 768, mobile: false, lang: 'zh' });
    await page.evaluate(() => document.querySelector('.nt-welcome .js-qq-open').click());
    const after = await page.evaluate(() => ({ notice: document.querySelector('.notice').open, qq: document.querySelector('.qq-dialog').open }));
    assert.deepEqual(after, { notice: false, qq: true }, 'the QQ button closes the notice and opens the QQ card');

    // The site keeps no way to post a game name or feedback: the header and footer feedback links open the QQ card too.
    const links = await page.evaluate(() => ({
      forms: document.querySelectorAll('.js-open-feedback, .nt-feedback').length,
      feedback: [...document.querySelectorAll('[data-i="nav.feedback"], [data-i="foot.issues"]')].map(a => a.classList.contains('js-qq-open')),
    }));
    assert.deepEqual(links, { forms: 0, feedback: [true, true] });
    assert.doesNotMatch(fs.readFileSync(path.join(root, 'assets', 'js', 'notice.js'), 'utf8'), /api\/feedback|POST/, 'the notice posts nothing');
  } finally {
    await browser.close();
  }
});

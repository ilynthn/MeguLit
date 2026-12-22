// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 a round of small faults on megulit.com, each checked the way a visitor sees it: site/public served with the site's
   own Content-Security-Policy (from _headers) to a headless Edge, every other origin blocked.
   - the 「登录」 button in the top bar ignored ?lang= (?lang=zh showed Sign in, ?lang=en showed ログイン);
   - the Japanese home page showed the Anki example card's back in Chinese;
   - the changelog showed the 「only tested on the developer's machine」 line twice per release and a lone 「中文」 heading on two;
   - on a phone the 404 and changelog titles and buttons touched the left edge; the 404 page was Chinese only and its inline
     script was refused by the CSP, so the saved theme never applied;
   - in English the welcome notice's buttons broke their labels over two lines;
   - the song's lyric lines showed through the see-through download cards and buttons;
   - the Japanese /me/ page kept a Chinese tab title, Chinese top-bar links and an English footer;
   - (2026-12-22) /me/ named its language switch 「language」 and its theme button 「Theme」 in every language, and at 1280px the
     floating kana showed through the see-through download cards on the home page. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP site language and layout (no playwright-core)'); process.exit(0); }

const root = path.join(__dirname, '..', 'site', 'public');
const csp = /Content-Security-Policy: (.*)/.exec(fs.readFileSync(path.join(root, '_headers'), 'utf8'))[1].trim();
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const CAVEAT_ZH = '本版本仅在开发者本地运行测试过，实际使用中如果还有问题，欢迎在「关于 → 一键上传问题反馈」告诉我们，会持续跟进修复';
/* two releases as the mirror lists them: one whose notes end with the line the site adds itself, one that opens with a heading
   naming its language (as 1.4.9 and 1.4.10 do), and one whose notes have neither */
const releases = [
  { label: '9.9.2', tag: 'v9.9.2', published: '2026-12-20T00:00:00Z', size: 1048576, page: 'https://github.com/ilynthn/MeguLit/releases/tag/v9.9.2', notes: { zh: `## 修复\n- 修好了一件事\n\n${CAVEAT_ZH} (´･ω･\`)`, en: "## Fixes\n- Fixed a thing\n\nTested only on the developer's machine so far; if anything still goes wrong, tell us via About → Report a problem and we will keep fixing it" } },
  { label: '9.9.1', tag: 'v9.9.1', published: '2026-12-10T00:00:00Z', size: 1048576, page: 'https://github.com/ilynthn/MeguLit/releases/tag/v9.9.1', notes: { zh: '## 中文\n\n### 新功能\n- 新的一件事\n\n仅在开发者本地测试过，可能还有没发现的问题，会持续跟进修复', en: '## English\n\n### New\n- A new thing' } },
  { label: '9.9.0', tag: 'v9.9.0', published: '2026-12-01T00:00:00Z', size: 1048576, page: 'https://github.com/ilynthn/MeguLit/releases/tag/v9.9.0', notes: { zh: '### 修复\n- 第三件事', en: '### Fixes\n- A third thing' } },
];
/* a page of our own on the same origin for the lyric layer: tall enough to scroll past the hero, and a stand-in for the
   download section that is on screen once scrolled */
const LYRICS = '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;height:6000px">'
  + '<canvas id="near" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><canvas id="far" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>'
  + '<section id="dl" style="position:absolute;left:0;right:0;top:2000px;height:1200px"></section><section id="later" style="position:absolute;left:0;right:0;top:5000px;height:600px"></section></body></html>';

function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/data/releases.json') { res.writeHead(200, { 'content-type': types['.json'] }); res.end(JSON.stringify(releases)); return; }
    if (url.pathname === '/__lyrics.html') { res.writeHead(200, { 'content-type': types['.html'] }); res.end(LYRICS); return; }
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(root) || !fs.existsSync(file) || path.extname(file) === '.mp4') {
      res.writeHead(404, { 'content-type': types['.html'], 'content-security-policy': csp });
      fs.createReadStream(path.join(root, '404.html')).pipe(res);
      return;
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'content-security-policy': csp });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

/* polls with page.evaluate: waitForFunction evaluates a string, which the site's CSP (no unsafe-eval) refuses */
async function until(page, fn, arg, what, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await page.evaluate(fn, arg).catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out waiting for ' + what);
    await new Promise(r => setTimeout(r, 100));
  }
}

test('megulit.com: language, phone layout, 404 page, changelog notes and the lyric layer', { timeout: 240000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  /* off screen: on this kind of machine a new headless Edge can still paint a window onto the real desktop */
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--window-position=-32000,-32000'] });
  t.after(() => browser.close());
  const context = async ({ width = 1366, height = 800, mobile = false, locale = 'en-US', saved = {}, motion = 'reduce' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1, locale, reducedMotion: motion });
    await ctx.route(u => !u.href.startsWith(origin), r => r.abort());
    await ctx.addInitScript(values => { for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v); }, saved);
    t.after(() => ctx.close().catch(() => {}));
    return ctx.newPage();
  };

  await t.test('the top-bar account button follows ?lang= like the rest of the page', async () => {
    for (const [query, locale, saved, want] of [['zh', 'en-US', {}, '登录'], ['en', 'ja-JP', { 'megulit-lang': 'ja' }, 'Sign in'], ['ja', 'en-US', { 'megulit-lang': 'en' }, 'ログイン']]) {
      const page = await context({ locale, saved });
      await page.goto(`${origin}/changelog.html?lang=${query}&nointro`);
      const chip = await until(page, () => document.querySelector('.me-chip')?.textContent, null, 'the account button');
      const nav = await page.evaluate(() => document.querySelector('[data-i="nav.changelog"]').textContent);
      assert.equal(chip, want, `?lang=${query} (browser ${locale}, saved ${saved['megulit-lang'] || 'nothing'}): the button says ${chip}, the menu ${nav}`);
    }
    /* no ?lang=: the saved choice, as before */
    const page = await context({ locale: 'zh-CN', saved: { 'megulit-lang': 'en' } });
    await page.goto(`${origin}/changelog.html?nointro`);
    assert.equal(await until(page, () => document.querySelector('.me-chip')?.textContent, null, 'the account button'), 'Sign in');
  });

  await t.test('the Japanese Anki example card shows its back in Japanese', async () => {
    const zh = await context({ locale: 'zh-CN' });
    await zh.goto(`${origin}/?lang=zh&nointro`);
    const chinese = await zh.evaluate(() => [...document.querySelectorAll('[data-i^="dk.c"][data-i$=".tr"]')].map(e => e.textContent));
    const page = await context({ locale: 'ja-JP' });
    await page.goto(`${origin}/?lang=ja&nointro`);
    await until(page, () => document.documentElement.lang === 'ja', null, 'the Japanese page');
    const backs = await page.evaluate(() => [...document.querySelectorAll('[data-i^="dk.c"][data-i$=".tr"]')].map(e => e.textContent));
    assert.equal(backs.length, 6, 'six cards');
    backs.forEach((text, i) => {
      assert.notEqual(text, chinese[i], `card ${i + 1}: still the Chinese line 「${text}」`);
      assert.match(text, /[぀-ヿ]/, `card ${i + 1}: Japanese, with kana: 「${text}」`);
    });
  });

  await t.test('the changelog shows the caveat once per release and no heading that only names the language', async () => {
    for (const lang of ['zh', 'en', 'ja']) {
      const page = await context();
      await page.goto(`${origin}/changelog.html?lang=${lang}&nointro`);
      await until(page, () => document.querySelectorAll('.js-releases .rel .rel-body').length === 3, null, 'three releases');
      const seen = await page.evaluate(() => [...document.querySelectorAll('.js-releases .rel')].map(li => ({
        label: li.querySelector('h2').firstChild.textContent,
        caveats: (li.querySelector('.rel-body').textContent.match(/仅在开发者本地|tested only on the developer|only been tested on the developer|開発者の手元/gi) || []).length,
        headings: [...li.querySelectorAll('.rel-body h1, .rel-body h2, .rel-body h3')].map(h => h.textContent.trim()),
        items: [...li.querySelectorAll('.rel-body li')].map(x => x.textContent),
      })));
      for (const r of seen) {
        assert.equal(r.caveats, 1, `${lang} ${r.label}: the caveat ${r.caveats} times`);
        assert.ok(!r.headings.some(h => /^(中文|English)$/.test(h)), `${lang} ${r.label}: headings ${JSON.stringify(r.headings)}`);
        assert.equal(r.items.length, 1, `${lang} ${r.label}: the release's own lines stay`);
      }
    }
  });

  await t.test('phone: the 404 and changelog headings and buttons keep the page margin; the 404 page speaks three languages and takes the saved theme', async () => {
    const texts = { zh: ['这一页不在魔导书里', '回到首页', '找不到页面'], en: ['This page is not in the grimoire', 'Back to home', 'Page not found'], ja: ['このページは魔導書に載っていません', 'トップへ戻る', 'ページが見つかりません'] };
    for (const lang of ['zh', 'en', 'ja']) {
      const page = await context({ width: 390, height: 844, mobile: true, saved: { 'megulit-theme': 'dark' } });
      const blocked = [];
      page.on('console', m => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()); });
      await page.goto(`${origin}/no-such-page?lang=${lang}`);
      if (lang !== 'zh') await until(page, l => document.documentElement.lang === l, lang, `the ${lang} 404 page`);
      const seen = await page.evaluate(() => ({
        theme: document.documentElement.dataset.theme, title: document.title,
        h1: document.querySelector('h1').textContent, home: document.querySelector('.btn-primary').textContent,
        lede: document.querySelector('.lede').textContent,
        lefts: [...document.querySelectorAll('h1, .lede, .cta .btn')].map(e => Math.round(e.getBoundingClientRect().left)),
        rights: [...document.querySelectorAll('h1, .lede, .cta .btn')].map(e => Math.round(innerWidth - e.getBoundingClientRect().right)),
      }));
      assert.equal(seen.theme, 'dark', `${lang}: the saved theme applies on the 404 page`);
      assert.deepEqual(blocked, [], `${lang}: the CSP refused nothing on the 404 page`);
      assert.equal(seen.h1, texts[lang][0], `${lang}: title`);
      assert.equal(seen.home, texts[lang][1], `${lang}: button`);
      assert.equal(seen.title, `${texts[lang][2]} · MeguLit`, `${lang}: tab title`);
      if (lang !== 'zh') assert.doesNotMatch(seen.lede, /[一-鿿].*[，。]|页面|地址/, `${lang}: the lede is not Chinese: ${seen.lede}`);
      assert.ok(seen.lefts.every(x => x >= 16), `${lang}: 404 left margins ${seen.lefts}`);
      assert.ok(seen.rights.every(x => x >= 16), `${lang}: 404 right margins ${seen.rights}`);
    }
    const page = await context({ width: 390, height: 844, mobile: true });
    await page.goto(`${origin}/changelog.html?lang=zh&nointro`);
    const lefts = await page.evaluate(() => [...document.querySelectorAll('.page-head h1, .page-head .lede, .page-head .cta .btn')].map(e => Math.round(e.getBoundingClientRect().left)));
    assert.ok(lefts.length >= 3 && lefts.every(x => x >= 16), `changelog left margins ${lefts}`);
  });

  await t.test('the English welcome notice never breaks a button label over two lines', async () => {
    for (const width of [390, 480, 500, 520, 560, 600, 768, 1024, 1366]) {
      const page = await context({ width, height: 900, mobile: width < 500, saved: {} });
      await page.goto(`${origin}/?lang=en&nointro`);
      await until(page, () => document.querySelector('.notice')?.open && !document.querySelector('.nt-news').hidden, null, 'the notice');
      await until(page, () => document.querySelector('.notice').getAnimations().every(a => a.playState !== 'running'), null, 'the notice settles');
      const broken = await page.evaluate(() => [...document.querySelectorAll('.nt-welcome .nt-actions > *')].map(b => {
        const r = document.createRange(); r.selectNodeContents(b);
        return [b.textContent.trim(), new Set([...r.getClientRects()].map(x => Math.round(x.top))).size];
      }).filter(([, lines]) => lines > 1));
      assert.deepEqual(broken, [], `${width}px: labels on more than one line`);
      await page.close();
    }
  });

  await t.test('the Japanese /me/ page: tab title, top-bar links and dictionary credit in Japanese', async () => {
    const page = await context({ locale: 'zh-CN' });
    await page.goto(`${origin}/me/?lang=ja`);
    await until(page, () => document.querySelector('#acct')?.textContent, null, 'the sign-in page');
    const seen = await page.evaluate(() => ({ title: document.title, nav: [...document.querySelectorAll('.nav a')].map(a => a.textContent), foot: document.querySelector('.me-foot').textContent }));
    assert.equal(seen.title, 'マイページ · MeguLit');
    assert.deepEqual(seen.nav, ['使い方', 'ダウンロード', 'よくある質問', '更新履歴']);
    assert.match(seen.foot, /^辞書データ：JMdict/);
    const labels = () => page.evaluate(() => ['.nav', '.lang', '#theme'].map(q => document.querySelector(q).getAttribute('aria-label')));
    assert.deepEqual(await labels(), ['メインナビゲーション', '言語', 'ライト / ダーク切り替え'], 'the top bar is named in Japanese for a screen reader too');
    /* switching the language there repaints the same frame */
    await page.evaluate(() => document.querySelector('[data-lang="en"]').click());
    const en = await page.evaluate(() => ({ title: document.title, nav: document.querySelector('.nav a').textContent, foot: document.querySelector('.me-foot').textContent }));
    assert.deepEqual([en.title, en.nav], ['My MeguLit · MeguLit', 'Features']);
    assert.match(en.foot, /^Dictionary data: JMdict/);
    assert.deepEqual(await labels(), ['Main navigation', 'Language', 'Switch light / dark'], 'and in English after switching');
  });

  await t.test('the floating kana of every layer keep out of the download section at 1280px, and show again above it', async () => {
    const page = await context({ width: 1280, height: 800, motion: 'no-preference', saved: { 'megulit-theme': 'light' } });
    await page.goto(`${origin}/?lang=zh&nointro`);
    await until(page, () => document.querySelectorAll('.kana-float').length === 3, null, 'the three kana layers');
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.kana-float')].map(e => e.hidden ? 0 : +getComputedStyle(e).opacity));
    await page.evaluate(() => document.querySelector('#download').scrollIntoView({ block: 'start' }));
    const quiet = await until(page, () => { const o = [...document.querySelectorAll('.kana-float')].map(e => e.hidden ? 0 : +getComputedStyle(e).opacity); return o.every(v => v < .05) && o; }, null, 'the layers fading out over the download cards').catch(() => null);
    assert.ok(quiet, `over the download cards every layer fades out (opacity ${JSON.stringify(await shown())})`);
    await page.evaluate(() => scrollTo(0, 0));
    await until(page, () => scrollY === 0, null, 'back at the top');
    await new Promise(r => setTimeout(r, 300));
    const top = await shown();
    assert.ok(top[0] > .5 && top[2] > .5, `at the top the bottom and near layers show again (opacity ${JSON.stringify(top)})`);
  });

  await t.test('lyric lines keep out of the download section while it is on screen, and show elsewhere', async () => {
    const page = await context({ motion: 'no-preference' });
    await page.goto(`${origin}/__lyrics.html`);
    const ink = await page.evaluate(async () => {
      const { kana } = await import('/assets/js/spell.js');
      const song = () => Object.assign(new EventTarget(), { paused: true, currentTime: 0 });
      const layer = (id, quiet) => { const audio = song(), l = kana(document.getElementById(id), { audio, deep: true, quiet }); audio.paused = false; audio.dispatchEvent(new Event('play')); return l; };
      scrollTo(0, 2100);
      await new Promise(r => setTimeout(r, 300));
      /* the same line on two layers: one keeps out of the section on screen (#dl), the other out of one far below (#later).
         The layers also carry their floating kana, so what counts is the ink the line adds. */
      const near = layer('near', document.getElementById('dl')), far = layer('far', document.getElementById('later'));
      const count = id => { const c = document.getElementById(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++; return n; };
      await new Promise(r => setTimeout(r, 1200));
      const before = { near: count('near'), far: count('far') };
      near.say('雪が降る夜に君の声を聴いた', 7); far.say('雪が降る夜に君の声を聴いた', 7);
      await new Promise(r => setTimeout(r, 1500));
      return { onDownload: count('near') - before.near, elsewhere: count('far') - before.far };
    });
    assert.ok(ink.elsewhere > 1500, `the line is drawn where nothing asks it to keep out (${ink.elsewhere} more pixels)`);
    assert.ok(ink.onDownload < ink.elsewhere * .15, `the line stays off the screen while the download section fills it (${ink.onDownload} more pixels there, ${ink.elsewhere} elsewhere)`);
    /* the home page hands its download section to the bottom layer, the one that shows the lyrics under the page */
    const app = fs.readFileSync(path.join(root, 'assets', 'js', 'app.js'), 'utf8');
    assert.match(app, /kana\(\$\('\.kana-deep'\), \{[^}]*quiet: \$\('#download'\)/);
    assert.match(app, /kana\(\$\('\.kana-sky'\), \{[^}]*quiet: \$\('#download'\)/);
    assert.match(app, /kana\(\$\('\.kana-top'\), \{[^}]*quiet: \$\('#download'\)/);
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-17: the download section shows one card per build (Windows 11 / 10, macOS on Apple silicon, macOS on
   Intel) with its file, size, SHA-256 and what it needs. The visitor's own build is chosen when the page opens (on a Mac,
   the chip the browser reports; Apple silicon with a "which chip" hint when it does not say); every card stays choosable
   by click and arrow keys, and the install steps under the cards follow the chosen one. Without macOS builds in
   latest.json the Mac cards say so and point to GitHub, while Windows still downloads. The hero's download button scrolls
   down to the section (no jump animation under reduced motion) and its size line shows the visitor's own build. This test
   serves site/public to a headless Edge (services/cardinal/cdp.cjs, its own temporary profile), answers
   https://dl.megulit.com/latest.json with fake data and blocks every other origin. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http'), { pathToFileURL } = require('node:url');
const { launch } = require('../services/cardinal/cdp.cjs');
const root = path.join(__dirname, '..', 'site', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const SHA = c => c.repeat(64);
const BASE = {
  schema: 1, label: '9.8.7', version: '9.8.7', tag: 'v9.8.7', published: '2026-12-16T00:00:00Z', notes: { zh: '- 测试', en: '- test' },
  github: 'https://github.com/ilynthn/MeguLit/releases/download/v9.8.7/MeguLit-v9.8.7-win-x64.zip',
  setup: { name: 'MeguLit-v9.8.7-win-x64-setup.exe', size: 111985664, sha256: SHA('1'), key: `files/${SHA('1')}/MeguLit-v9.8.7-win-x64-setup.exe`, url: 'https://dl.megulit.com/latest-setup', github: 'https://github.com/ilynthn/MeguLit/releases/download/v9.8.7/MeguLit-v9.8.7-win-x64-setup.exe' },
};
const MACOS = {
  arm64: { name: 'MeguLit-macOS-ARM64.zip', size: 52428800, sha256: SHA('2'), url: `https://dl.megulit.com/files/${SHA('2')}/MeguLit-macOS-ARM64.zip` },
  intel: { name: 'MeguLit-macOS-Intel.zip', size: 55574528, sha256: SHA('3'), url: `https://dl.megulit.com/files/${SHA('3')}/MeguLit-macOS-Intel.zip` },
  install: { url: `https://dl.megulit.com/files/${SHA('4')}/MeguLit-macOS-Install.md` },
};
const WIN_URL = `https://dl.megulit.com/${BASE.setup.key}`;
const UA_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const UA_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const BTN = '#download .js-download';

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(root) || !fs.existsSync(file) || path.extname(file) === '.mp4') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

async function visit(page, origin, { latest, mac, arch = 'arm', width = 1366, height = 768, mobile = false, lang = 'zh', reduce = true }) {
  page.route(url => {
    if (url === 'https://dl.megulit.com/latest.json') return { status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify(latest) };
    return url.startsWith(origin) || url.startsWith('data:') ? null : 'abort';
  });
  await page.c.send('Emulation.setUserAgentOverride', mac
    ? { userAgent: UA_MAC, platform: 'MacIntel', userAgentMetadata: { platform: 'macOS', platformVersion: '14.5.0', architecture: arch, model: '', mobile: false, brands: [{ brand: 'Microsoft Edge', version: '131' }] } }
    : { userAgent: UA_WIN, platform: 'Win32', userAgentMetadata: { platform: 'Windows', platformVersion: '15.0.0', architecture: 'x86', model: '', mobile: false, brands: [{ brand: 'Microsoft Edge', version: '131' }] } });
  await page.c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
  await page.goto(`${origin}/?nointro&lang=${lang}`);
  await page.waitForFunction(() => document.querySelector('.notice')?.open, undefined, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('.notice').close());
  await page.waitForFunction(v => document.querySelector('.js-version')?.textContent === v, 'v' + latest.label, { timeout: 10000 });
}

async function mouseClick(page, x, y) {
  for (const type of ['mousePressed', 'mouseReleased']) await page.c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
const KEYS = { Escape: 27, Enter: 13, ArrowDown: 40, ArrowUp: 38 };
async function press(page, k) {
  for (const type of ['rawKeyDown', 'keyUp']) await page.c.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: KEYS[k] });
}
async function clickOn(page, sel) {
  const box = await page.evaluate(s => {
    const b = document.querySelector(s);
    b.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  await mouseClick(page, box.x, box.y);
}

// what the download section shows: per card, whether it is chosen / the visitor's own / unavailable, its link and text
function read(page) {
  return page.evaluate(() => {
    const sec = document.getElementById('download');
    const card = p => {
      const c = sec.querySelector(`.pc[data-plat="${p}"]`), r = c.getBoundingClientRect();
      return {
        on: c.getAttribute('aria-checked') === 'true', own: c.hasAttribute('data-own'), missing: c.classList.contains('missing'), tab: c.tabIndex,
        href: c.querySelector('.js-pc-get').getAttribute('href'), label: c.querySelector('.js-pc-label').textContent,
        file: c.querySelector('.js-pc-file').textContent, size: c.querySelector('.js-pc-size').textContent, sha: c.querySelector('.js-pc-sha').textContent,
        sys: c.querySelector('.pc-sys').textContent, left: r.left, right: r.right,
      };
    };
    const shown = s => { const el = sec.querySelector(s); return el.hidden ? null : el; };
    const a = document.activeElement;
    return {
      win: card('win'), arm: card('arm64'), intel: card('intel'), chosen: sec.querySelectorAll('.pc[aria-checked="true"]').length,
      install: sec.querySelector('.js-dl3-install-t').textContent, steps: sec.querySelectorAll('.js-dl3-steps li').length,
      more: shown('.js-dl3-more')?.getAttribute('href') || null, hint: shown('.js-dl3-hint')?.textContent || null,
      alt: [...sec.querySelectorAll('.js-dl3-alt a')].map(x => x.getAttribute('href')), ver: sec.querySelector('.js-dl3-ver').textContent,
      heroSize: document.querySelector('.hero .js-size')?.textContent ?? null, focus: a.closest?.('.pc')?.dataset.plat || a.tagName,
      vw: document.documentElement.clientWidth,
    };
  });
}

test('download cards: helpers read macOS builds, the system and the chip', async () => {
  const m = await import(pathToFileURL(path.join(root, 'assets', 'js', 'core.mjs')).href);
  assert.deepEqual(m.macDownloads({ ...BASE, macos: MACOS }), { arm64: { ...MACOS.arm64 }, intel: { ...MACOS.intel }, install: MACOS.install.url });
  assert.deepEqual(m.macDownloads(BASE), { arm64: null, intel: null, install: null }, 'no macos field: nothing, no error');
  assert.deepEqual(m.macDownloads({ macos: { arm64: { url: 'http://x/a.zip' }, intel: null, install: 'x' } }), { arm64: null, intel: null, install: null }, 'only https links');
  assert.equal(m.detectOs({ userAgentData: { platform: 'macOS' } }), 'mac');
  assert.equal(m.detectOs({ platform: 'MacIntel', userAgent: UA_MAC, maxTouchPoints: 0 }), 'mac');
  assert.equal(m.detectOs({ platform: 'MacIntel', userAgent: UA_MAC, maxTouchPoints: 5 }), 'other', 'iPad');
  assert.equal(m.detectOs({ platform: 'Win32', userAgent: UA_WIN }), 'windows');
  assert.equal(m.macArch({ architecture: 'arm' }), 'arm64');
  assert.equal(m.macArch({ architecture: 'x86' }), 'intel');
  assert.equal(m.macArch({ renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)' }), 'arm64');
  assert.equal(m.macArch({ renderer: 'Intel(R) Iris(TM) Plus Graphics 655' }), 'intel');
  assert.equal(m.macArch({ renderer: 'Apple GPU' }), null, 'Safari hides the chip');
});

test('megulit.com downloads: the visitor\'s own build is chosen, every card stays choosable, no Mac package falls back to GitHub', { timeout: 180000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: 1366, height: 768 } }), page = browser.page;
  const errors = [];
  // blocked media and audio requests reject with a bare Event elsewhere on the page; anything thrown is kept
  page.on('pageerror', e => { if (e.message !== 'Event') errors.push(e.message); });
  const sectionTop = () => page.evaluate(() => Math.round(document.getElementById('download').getBoundingClientRect().top));
  try {
    // the hero button takes the visitor down to the download section (smoothly)
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, reduce: false });
    assert.equal(await page.evaluate(() => document.querySelector('.hero .dl-box').getAttribute('href')), '#download');
    await page.evaluate(() => scrollTo(0, 0));
    const at = await page.evaluate(() => { const r = document.querySelector('.hero .dl-box').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await mouseClick(page, at.x, at.y);
    await page.waitForFunction(() => Math.abs(document.getElementById('download').getBoundingClientRect().top) < 120, undefined, { timeout: 8000 });
    // how fast a headless browser runs the smooth scroll varies, so check the page asks for one rather than counting frames
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'smooth', 'the jump to #download is a smooth scroll');
    // reduced motion: straight there
    await visit(page, origin, { latest: { ...BASE, macos: MACOS } });
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior), 'auto', 'reduced motion: no smooth scroll');
    await page.evaluate(() => scrollTo(0, 0));
    await page.evaluate(() => document.querySelector('.hero .dl-box').click());
    await page.evaluate(() => new Promise(r => requestAnimationFrame(r)));
    assert.ok(Math.abs(await sectionTop()) < 120, 'reduced motion: the page jumps to the download section at once');

    // 1. macOS builds present, visitor on Windows: the Windows card is chosen and is theirs
    let s = await read(page);
    assert.deepEqual([s.win.on, s.win.own, s.arm.on, s.intel.on, s.chosen], [true, true, false, false, 1], 'Windows chosen by default, one card chosen');
    assert.deepEqual([s.win.tab, s.arm.tab, s.intel.tab], [0, -1, -1], 'one tab stop, on the chosen card');
    assert.equal(s.win.href, WIN_URL, 'Windows: the mirror installer');
    assert.deepEqual([s.win.file, s.win.size, s.win.sha], [BASE.setup.name, '106.8 MB', SHA('1')]);
    assert.deepEqual([s.arm.href, s.arm.size, s.arm.missing], [MACOS.arm64.url, '50.0 MB', false]);
    assert.deepEqual([s.intel.href, s.intel.size, s.intel.missing], [MACOS.intel.url, '53.0 MB', false]);
    assert.equal(s.heroSize, '106.8 MB', 'the hero shows the Windows size');
    assert.match(s.ver, /^v9\.8\.7/);
    assert.deepEqual([s.install, s.steps, s.more, s.hint], ['在 Windows 上安装', 3, null, null], 'Windows install steps under the cards');
    assert.equal(s.alt[0], 'https://gh-proxy.com/' + BASE.setup.github, 'the other places to get Windows, GitHub proxy first');
    // a click on a Mac card chooses it; the steps follow
    await clickOn(page, '#download .pc[data-plat="intel"] .pc-sys');
    s = await read(page);
    assert.deepEqual([s.win.on, s.intel.on, s.win.own, s.chosen], [false, true, true, 1], 'clicking Intel chooses it; Windows stays the visitor\'s own');
    assert.deepEqual([s.install, s.more], ['在 Mac 上安装', MACOS.install.url], 'Mac install steps with the full guide');
    assert.equal(s.alt[0], `https://github.com/ilynthn/MeguLit/releases/download/${BASE.tag}/${MACOS.intel.name}`);
    // keyboard: arrows move the choice and the focus, round the ends
    await page.evaluate(() => document.querySelector('#download .pc[data-plat="intel"]').focus());
    await press(page, 'ArrowDown');
    s = await read(page);
    assert.deepEqual([s.win.on, s.focus, s.win.tab], [true, 'win', 0], 'past the last card back to Windows');
    await press(page, 'ArrowDown');
    s = await read(page);
    assert.deepEqual([s.arm.on, s.focus], [true, 'arm64']);
    await press(page, 'ArrowUp');
    assert.equal((await read(page)).focus, 'win');
    // other languages
    await page.evaluate(() => document.querySelector('.lang [data-lang="ja"]').click());
    s = await read(page);
    assert.deepEqual([s.arm.sys, s.win.label, s.install], ['Apple シリコン', 'ダウンロード', 'Windows へのインストール']);
    await page.evaluate(() => document.querySelector('.lang [data-lang="en"]').click());
    s = await read(page);
    assert.deepEqual([s.arm.sys, s.win.label, s.install], ['Apple silicon', 'Download', 'Installing on Windows']);
    assert.match(s.ver, /^v9\.8\.7, released /);
    await page.evaluate(() => document.querySelector('.lang [data-lang="zh"]').click());

    // 2. no macos field: the Mac cards say the package is still syncing and point to GitHub, Windows still downloads
    await visit(page, origin, { latest: BASE });
    s = await read(page);
    assert.deepEqual([s.win.on, s.win.missing, s.win.href], [true, false, WIN_URL], 'Windows chosen and downloads');
    assert.deepEqual([s.arm.missing, s.intel.missing], [true, true]);
    assert.deepEqual([s.arm.href, s.intel.href], ['https://github.com/ilynthn/MeguLit/releases/latest', 'https://github.com/ilynthn/MeguLit/releases/latest']);
    assert.match(s.arm.label, /还在同步/);
    assert.deepEqual([s.arm.file, s.arm.size], ['—', '—']);

    // 3. an Apple-silicon Mac: Apple silicon chosen and its size in the hero, Intel and Windows still choosable
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: 'arm' });
    await page.waitForFunction(() => document.documentElement.dataset.os === 'mac', undefined, { timeout: 3000 });
    s = await read(page);
    assert.deepEqual([s.win.on, s.arm.on, s.arm.own, s.intel.on, s.hint], [false, true, true, false, null], 'chip known: Apple silicon, no hint');
    assert.equal(s.heroSize, '50.0 MB');
    assert.equal(s.install, '在 Mac 上安装');
    // an Intel Mac
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: 'x86' });
    await page.waitForFunction(() => document.querySelector('#download .pc[data-plat="intel"]').getAttribute('aria-checked') === 'true', undefined, { timeout: 3000 });
    s = await read(page);
    assert.deepEqual([s.arm.on, s.intel.on, s.intel.own, s.heroSize], [false, true, true, '53.0 MB']);
    // a Mac whose chip the browser does not tell: Apple silicon, with where to look
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: '' });
    await page.evaluate(() => new Promise(r => setTimeout(r, 300)));
    s = await read(page);
    assert.deepEqual([s.win.on, s.arm.on], [false, true]);
    assert.match(s.hint || '', /关于本机/);
    // a Mac with no macOS build yet: its card says so and points to GitHub, the Windows card still downloads
    await visit(page, origin, { latest: BASE, mac: true });
    s = await read(page);
    assert.deepEqual([s.arm.on, s.arm.missing, s.intel.missing, s.win.href], [true, true, true, WIN_URL]);
    assert.equal(s.heroSize, '—', 'no Mac package: the hero shows no size rather than the Windows one');

    // 4. a phone: every card inside the screen
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, width: 390, height: 844, mobile: true });
    s = await read(page);
    for (const c of [s.win, s.arm, s.intel]) assert.ok(c.left >= 0 && c.right <= s.vw, `inside a 390px screen (${Math.round(c.left)}–${Math.round(c.right)} of ${s.vw})`);

    assert.deepEqual(errors, [], 'no page errors');
  } finally {
    await browser.close();
  }
});

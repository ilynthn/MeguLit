// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-16: the hero's download button scrolls down to the download section (no jump animation when the visitor
   prefers reduced motion). There the download button opens the builds right underneath itself: Windows 11 / 10, macOS on
   Apple silicon, macOS on Intel, each with one line and its size. The visitor's own system gets one light "recommended"
   note (on a Mac, the chip the browser reports), every build stays choosable; without macOS builds in latest.json the
   macOS rows show as unavailable; keyboard, Esc and a click outside work; it fits a phone. This test serves site/public to
   a headless Edge (services/cardinal/cdp.cjs, its own temporary profile), answers https://dl.megulit.com/latest.json
   with fake data and blocks every other origin. */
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

// opens the list under the section's button with a real mouse click and reports what is shown
async function openList(page) {
  await clickOn(page, BTN);
  await page.waitForFunction(s => document.querySelector(s).getAttribute('aria-expanded') === 'true', BTN, { timeout: 3000 });
  return read(page);
}
function read(page) {
  return page.evaluate(s => {
    const b = document.querySelector(s), p = document.getElementById(b.getAttribute('aria-controls'));
    const r = b.getBoundingClientRect(), q = p.getBoundingClientRect();
    const row = id => {
      const el = p.querySelector(`.po[data-build="${id}"]`);
      return { href: el.getAttribute('href'), off: el.getAttribute('aria-disabled') === 'true', rec: el.hasAttribute('data-rec'), name: el.querySelector('.po-name').textContent, text: el.textContent };
    };
    const a = document.activeElement;
    return {
      expanded: b.getAttribute('aria-expanded'), inert: p.inert, height: Math.round(q.height),
      under: q.top >= r.bottom - 1 && q.top - r.bottom <= 8, sameWidth: Math.abs(q.width - r.width) < 1, left: q.left, right: q.right, vw: document.documentElement.clientWidth,
      win: row('win'), arm: row('arm64'), intel: row('intel'), recs: p.querySelectorAll('[data-rec]').length, recWords: p.querySelectorAll('.po-rec').length,
      help: p.querySelector('.plat-foot a')?.getAttribute('href') || null, foot: p.querySelector('.plat-foot')?.textContent || '',
      nested: p.querySelectorAll('.po .po').length, plats: document.querySelectorAll('.plat').length,
      focus: a === b ? 'button' : a.closest('.plat') ? a.dataset.build : a.tagName,
    };
  }, BTN);
}

test('download picker: helpers read macOS builds, the system and the chip', async () => {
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

test('megulit.com downloads: the hero button scrolls to the download section, which lists Windows and both macOS builds', { timeout: 180000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: 1366, height: 768 } }), page = browser.page;
  const errors = [];
  // blocked media and audio requests reject with a bare Event elsewhere on the page; anything thrown is kept
  page.on('pageerror', e => { if (e.message !== 'Event') errors.push(e.message); });
  const sectionTop = () => page.evaluate(() => Math.round(document.getElementById('download').getBoundingClientRect().top));
  try {
    // the hero button: no list of its own, it takes the visitor down to the download section (smoothly)
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, reduce: false });
    const hero = await page.evaluate(() => { const a = document.querySelector('.hero .dl-box'); return { href: a.getAttribute('href'), controls: a.getAttribute('aria-controls'), plats: document.querySelectorAll('.plat').length }; });
    assert.deepEqual(hero, { href: '#download', controls: null, plats: 1 }, 'the hero button is a link to #download; the only list is the download section\'s');
    await page.evaluate(() => scrollTo(0, 0));
    await page.evaluate(() => { const r = document.querySelector('.hero .dl-box').getBoundingClientRect(); window.__heroAt = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const at = await page.evaluate(() => window.__heroAt);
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

    // 1. macOS builds present, visitor on Windows
    let s = await openList(page);
    assert.equal(s.inert, false);
    assert.ok(s.under && s.sameWidth, 'the list opens right under the button, as wide as the button');
    assert.equal(s.win.name, 'Windows 11 / 10');
    assert.equal(s.win.href, WIN_URL, 'Windows: the mirror installer');
    assert.match(s.win.text, /x64 安装程序.*推荐.*106\.8 MB/, 'one line and the size; recommended for a Windows visitor');
    assert.deepEqual([s.recs, s.recWords], [1, 1], 'one light recommended note, no more');
    assert.equal(s.arm.name, 'macOS · Apple 芯片');
    assert.equal(s.arm.href, MACOS.arm64.url);
    assert.match(s.arm.text, /M1 及更新的 Mac.*50\.0 MB/);
    assert.equal(s.intel.name, 'macOS · Intel');
    assert.equal(s.intel.href, MACOS.intel.url);
    assert.match(s.intel.text, /53\.0 MB/);
    assert.equal(s.help, MACOS.install.url, 'the macOS install steps sit in the list');
    assert.equal(s.nested, 0, 'Apple silicon and Intel are rows of their own, not boxes in a box');
    assert.equal(s.focus, 'win', 'focus starts on the recommended build');
    // keyboard: arrows move, Esc closes and gives focus back, Enter opens again
    await press(page, 'ArrowDown');
    assert.equal((await read(page)).focus, 'arm64');
    await press(page, 'Escape');
    s = await read(page);
    assert.deepEqual([s.expanded, s.inert, s.focus], ['false', true, 'button'], 'Esc closes and focus returns to the button');
    await press(page, 'Enter');
    s = await read(page);
    assert.deepEqual([s.expanded, s.inert], ['true', false], 'Enter on the button opens it');
    // a click anywhere else closes it
    await mouseClick(page, 5, 5);
    assert.equal((await read(page)).expanded, 'false', 'a click outside closes it');
    // other languages
    await page.evaluate(() => document.querySelector('.lang [data-lang="ja"]').click());
    s = await openList(page);
    assert.equal(s.arm.name, 'macOS · Apple シリコン');
    assert.equal(s.win.name, 'Windows 11 / 10');
    await press(page, 'Escape');
    await page.evaluate(() => document.querySelector('.lang [data-lang="en"]').click());
    s = await openList(page);
    assert.equal(s.arm.name, 'macOS · Apple silicon');
    assert.match(s.win.text, /x64 installer.*Recommended/);
    await press(page, 'Escape');
    await page.evaluate(() => document.querySelector('.lang [data-lang="zh"]').click());

    // 2. no macos field: the macOS rows are unavailable, no error, Windows still downloads
    await visit(page, origin, { latest: BASE });
    s = await openList(page);
    assert.equal(s.win.href, WIN_URL);
    assert.deepEqual([s.arm.off, s.arm.href, s.intel.off, s.intel.href], [true, null, true, null], 'both macOS rows unavailable, no links');
    assert.match(s.arm.text, /这一版暂未提供/);
    assert.equal(s.help, null);

    // 3. an Apple-silicon Mac: Apple silicon recommended and focused, Intel still choosable, Windows not recommended
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: 'arm' });
    await page.waitForFunction(() => document.documentElement.dataset.os === 'mac', undefined, { timeout: 3000 });
    await openList(page);
    await page.waitForFunction(() => document.querySelector('.po[data-build="arm64"][data-rec]'), undefined, { timeout: 3000 });
    s = await read(page);
    assert.deepEqual([s.win.rec, s.arm.rec, s.intel.rec, s.focus], [false, true, false, 'arm64']);
    assert.match(s.arm.text, /推荐/);
    assert.equal(s.intel.href, MACOS.intel.url, 'Intel stays choosable');
    assert.doesNotMatch(s.foot, /关于本机/, 'chip known: no "which chip" hint');
    await press(page, 'Escape');
    // an Intel Mac
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: 'x86' });
    await openList(page);
    await page.waitForFunction(() => document.querySelector('.po[data-build="intel"][data-rec]'), undefined, { timeout: 3000 });
    s = await read(page);
    assert.deepEqual([s.arm.rec, s.intel.rec, s.focus], [false, true, 'intel']);
    await press(page, 'Escape');
    // a Mac whose chip the browser does not tell: macOS still highlighted (Apple silicon), with where to look
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: '' });
    await page.evaluate(() => new Promise(r => setTimeout(r, 300)));
    s = await openList(page);
    assert.deepEqual([s.win.rec, s.arm.rec], [false, true]);
    assert.match(s.foot, /关于本机/);
    await press(page, 'Escape');
    // a Mac with no macOS build yet: nothing recommended, the macOS rows unavailable
    await visit(page, origin, { latest: BASE, mac: true });
    s = await openList(page);
    assert.deepEqual([s.recs, s.arm.href, s.intel.off], [0, null, true]);
    await press(page, 'Escape');

    // 4. a phone: the list stays inside the screen, under the button
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, width: 390, height: 844, mobile: true });
    s = await openList(page);
    assert.ok(s.left >= 8 && s.right <= s.vw - 8, `inside a 390px screen (${Math.round(s.left)}–${Math.round(s.right)} of ${s.vw})`);
    assert.ok(s.under && s.sameWidth);

    assert.deepEqual(errors, [], 'no page errors');
  } finally {
    await browser.close();
  }
});

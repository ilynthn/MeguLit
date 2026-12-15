// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-16: the download buttons on megulit.com open a panel right under themselves where the visitor picks
   Windows 11 or macOS, and for macOS Apple silicon (ARM64) or Intel. The Mac's own system and chip are recognised and
   recommended, both chips stay choosable; without macOS builds in latest.json the macOS choice shows as unavailable;
   keyboard, Esc and a click outside work; it fits a phone. This test serves site/public to a headless Edge
   (services/cardinal/cdp.cjs, its own temporary profile), answers https://dl.megulit.com/latest.json with fake data and
   blocks every other origin. */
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

async function visit(page, origin, { latest, mac, arch = 'arm', width = 1366, height = 768, mobile = false, lang = 'zh' }) {
  page.route(url => {
    if (url === 'https://dl.megulit.com/latest.json') return { status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify(latest) };
    return url.startsWith(origin) || url.startsWith('data:') ? null : 'abort';
  });
  await page.c.send('Emulation.setUserAgentOverride', mac
    ? { userAgent: UA_MAC, platform: 'MacIntel', userAgentMetadata: { platform: 'macOS', platformVersion: '14.5.0', architecture: arch, model: '', mobile: false, brands: [{ brand: 'Microsoft Edge', version: '131' }] } }
    : { userAgent: UA_WIN, platform: 'Win32', userAgentMetadata: { platform: 'Windows', platformVersion: '15.0.0', architecture: 'x86', model: '', mobile: false, brands: [{ brand: 'Microsoft Edge', version: '131' }] } });
  await page.c.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await page.c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.goto(`${origin}/?nointro&lang=${lang}`);
  await page.waitForFunction(() => document.querySelector('.notice')?.open, undefined, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('.notice').close());
  await page.waitForFunction(v => document.querySelector('.js-version')?.textContent === v, 'v' + latest.label, { timeout: 10000 });
}

async function mouseClick(page, x, y) {
  for (const type of ['mousePressed', 'mouseReleased']) await page.c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
}
async function key(page, k, code = k, vk) {
  for (const type of ['rawKeyDown', 'keyUp']) await page.c.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk });
}
const KEYS = { Escape: 27, Enter: 13, ArrowDown: 40, Tab: 9 };
const press = (page, k) => key(page, k, k, KEYS[k]);

// opens the picker under one of the two buttons with a real mouse click and reports what is shown
async function openAt(page, sel) {
  const box = await page.evaluate(s => {
    const b = document.querySelector(s);
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, sel);
  await mouseClick(page, box.x, box.y);
  await page.waitForFunction(s => document.querySelector(s).getAttribute('aria-expanded') === 'true', sel, { timeout: 3000 });
  return read(page, sel);
}
function read(page, sel) {
  return page.evaluate(s => {
    const b = document.querySelector(s), p = document.getElementById(b.getAttribute('aria-controls'));
    const r = b.getBoundingClientRect(), q = p.getBoundingClientRect();
    const cell = a => { const c = p.querySelector(`.pm-cell[data-arch="${a}"]`); return { href: c.getAttribute('href'), disabled: c.getAttribute('aria-disabled') === 'true', rec: c.classList.contains('is-rec'), text: c.textContent }; };
    return {
      expanded: b.getAttribute('aria-expanded'), hidden: p.hidden, skin: p.className,
      below: q.top >= r.bottom - 1 && q.top - r.bottom <= 16, left: q.left, right: q.right, vw: document.documentElement.clientWidth,
      win: { href: p.querySelector('.plat-win').getAttribute('href'), text: p.querySelector('.plat-win').textContent, yours: p.querySelector('.plat-win').classList.contains('is-yours') },
      mac: { text: p.querySelector('.plat-mac').textContent, yours: p.querySelector('.plat-mac').classList.contains('is-yours'), off: p.querySelector('.plat-mac').classList.contains('is-off') },
      arm: cell('arm64'), intel: cell('intel'),
      help: p.querySelector('.pm-help')?.getAttribute('href') || null, hint: Boolean(p.querySelector('.pm-hint')),
      focus: document.activeElement === b ? 'button' : document.activeElement.closest('.plat') ? (document.activeElement.dataset.arch || document.activeElement.dataset.os || document.activeElement.className) : document.activeElement.tagName,
      animations: p.getAnimations().length,
    };
  }, sel);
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

test('download picker on megulit.com: with macOS builds, without them, and on a Mac', { timeout: 180000 }, async t => {
  const server = await serve(), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(() => server.close());
  const browser = await launch({ viewport: { width: 1366, height: 768 } }), page = browser.page;
  const errors = [];
  // blocked media and audio requests reject with a bare Event elsewhere on the page; anything thrown is kept
  page.on('pageerror', e => { if (e.message !== 'Event') errors.push(e.message); });
  try {
    // 1. macOS builds present, visitor on Windows
    await visit(page, origin, { latest: { ...BASE, macos: MACOS } });
    let s = await openAt(page, '.hero .js-download');
    assert.equal(s.hidden, false);
    assert.match(s.skin, /plat--slab/, 'hero: the black slab skin');
    assert.ok(s.below, 'the panel opens right under the button');
    assert.equal(s.win.href, WIN_URL, 'Windows: the mirror installer');
    assert.match(s.win.text, /Windows 11/);
    assert.match(s.win.text, /106\.8 MB/);
    assert.equal(s.win.yours, true, 'Windows visitor: Windows is marked as theirs');
    assert.equal(s.mac.yours, false);
    assert.equal(s.arm.href, MACOS.arm64.url);
    assert.equal(s.intel.href, MACOS.intel.url);
    assert.match(s.arm.text, /Apple 芯片.*ARM64.*50\.0 MB/);
    assert.match(s.intel.text, /Intel.*53\.0 MB/);
    assert.equal(s.help, MACOS.install.url, 'the install steps link sits in the macOS choice');
    assert.equal(s.focus, 'windows', 'focus starts on the visitor\'s own system');
    assert.equal(s.animations, 0, 'reduced motion: no opening animation');
    // keyboard: arrows move, Esc closes and gives focus back
    await press(page, 'ArrowDown');
    assert.equal((await read(page, '.hero .js-download')).focus, 'arm64');
    await press(page, 'Escape');
    s = await read(page, '.hero .js-download');
    assert.deepEqual([s.expanded, s.hidden, s.focus], ['false', true, 'button'], 'Esc closes and focus returns to the button');
    await press(page, 'Enter');
    s = await read(page, '.hero .js-download');
    assert.deepEqual([s.expanded, s.hidden], ['true', false], 'Enter on the button opens it');
    // a click anywhere else closes it
    await mouseClick(page, 5, 5);
    assert.equal((await read(page, '.hero .js-download')).hidden, true, 'a click outside closes it');
    // the download section's button: the card skin, same choices
    s = await openAt(page, '#download .js-download');
    assert.match(s.skin, /plat--card/);
    assert.ok(s.below);
    assert.equal(s.arm.href, MACOS.arm64.url);
    // other languages
    await press(page, 'Escape');
    await page.evaluate(() => document.querySelector('.lang [data-lang="ja"]').click());
    s = await openAt(page, '#download .js-download');
    assert.match(s.arm.text, /Apple シリコン/);
    assert.match(s.win.text, /Windows 10 でも/);
    await press(page, 'Escape');
    await page.evaluate(() => document.querySelector('.lang [data-lang="en"]').click());
    s = await openAt(page, '#download .js-download');
    assert.match(s.arm.text, /Apple silicon/);
    assert.match(s.help ? 'ok' : '', /ok/);
    await press(page, 'Escape');
    await page.evaluate(() => document.querySelector('.lang [data-lang="zh"]').click());

    // 2. no macos field: macOS shows as unavailable, no error, Windows still downloads
    await visit(page, origin, { latest: BASE });
    s = await openAt(page, '.hero .js-download');
    assert.equal(s.win.href, WIN_URL);
    assert.equal(s.mac.off, true);
    assert.match(s.mac.text, /暂时还没有 macOS/);
    assert.deepEqual([s.arm.disabled, s.arm.href, s.intel.disabled, s.intel.href], [true, null, true, null], 'both chips unavailable, no links');
    assert.equal(s.help, null);

    // 3. on an Apple-silicon Mac: macOS is marked, Apple silicon recommended and focused, Intel still choosable
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: 'arm' });
    await page.waitForFunction(() => document.documentElement.dataset.os === 'mac', undefined, { timeout: 3000 });
    s = await openAt(page, '.hero .js-download');
    await page.waitForFunction(() => document.querySelector('.plat:not([hidden]) .pm-cell.is-rec'), undefined, { timeout: 3000 });
    s = await read(page, '.hero .js-download');
    assert.equal(s.mac.yours, true, 'Mac visitor: macOS is highlighted');
    assert.equal(s.win.yours, false);
    assert.deepEqual([s.arm.rec, s.intel.rec], [true, false]);
    assert.match(s.arm.text, /推荐/);
    assert.equal(s.intel.href, MACOS.intel.url, 'Intel stays choosable');
    assert.equal(s.hint, false, 'chip known: no "not sure?" hint');
    await press(page, 'Escape');
    // an Intel Mac
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, mac: true, arch: 'x86' });
    await openAt(page, '#download .js-download');
    await page.waitForFunction(() => document.querySelector('.plat:not([hidden]) .pm-cell.is-rec'), undefined, { timeout: 3000 });
    s = await read(page, '#download .js-download');
    assert.deepEqual([s.arm.rec, s.intel.rec, s.focus], [false, true, 'intel']);
    await press(page, 'Escape');
    // a Mac with no macOS build yet: macOS still marked as theirs, shown unavailable
    await visit(page, origin, { latest: BASE, mac: true });
    s = await openAt(page, '.hero .js-download');
    assert.deepEqual([s.mac.yours, s.mac.off, s.arm.href], [true, true, null]);
    await press(page, 'Escape');

    // 4. a phone: the panel stays inside the screen
    await visit(page, origin, { latest: { ...BASE, macos: MACOS }, width: 390, height: 844, mobile: true });
    s = await openAt(page, '.hero .js-download');
    assert.ok(s.left >= 8 && s.right <= s.vw - 8, `inside a 390px screen (${Math.round(s.left)}–${Math.round(s.right)} of ${s.vw})`);
    assert.ok(s.below);

    assert.deepEqual(errors, [], 'no page errors');
  } finally {
    await browser.close();
  }
});

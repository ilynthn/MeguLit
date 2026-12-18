// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The shared head of a work's page (web/detail-head.js, 2026-12-14): the Steam banner it shows (services/detail-banner.cjs),
   the 收藏 it keeps (services/library-marks.cjs), and in a real browser the compact bar, the 收藏 star and the menus. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { launch } = require('../services/cardinal/cdp.cjs');
const web = path.join(__dirname, '../web');

/* a temporary library root and its database; the database is closed before the folder goes */
function library(t) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'detail-head-'));
  const db = require('../services/store.cjs').openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  return { root, db };
}
const write = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, data); };

test('banner: the Steam hero already on this PC, in either cache layout, read only', async t => {
  const { root, db } = library(t), { banner } = require('../services/detail-banner.cjs');
  const steam = path.join(root, 'Steam'), picture = Buffer.from('not really a jpeg, only bytes to hand back');
  /* a game under Steam's own folder: its appid comes from the app manifest; the 2024 layout librarycache\<appid>\library_hero.jpg */
  write(path.join(steam, 'steamapps', 'appmanifest_123.acf'), '"AppState"\n{\n\t"appid"\t\t"123"\n\t"installdir"\t\t"Sample Game"\n}\n');
  const exe = path.join(steam, 'steamapps', 'common', 'Sample Game', 'game.exe');
  write(exe, 'MZ');
  write(path.join(steam, 'appcache', 'librarycache', '123', 'library_hero.jpg'), picture);
  /* a game elsewhere whose Steam appid the library recorded: found through the client's folder, in the older flat layout */
  write(path.join(steam, 'appcache', 'librarycache', '456_library_hero.png'), picture);
  const insert = db.prepare('INSERT INTO games(id,title,executable,original) VALUES (?,?,?,?)');
  insert.run('steam-game', 'Steam game', exe, '{}');
  insert.run('recorded', 'Recorded game', path.join(root, 'elsewhere', 'game.exe'), JSON.stringify({ library: { appid: '456' } }));
  insert.run('plain', 'No Steam', path.join(root, 'plain', 'game.exe'), '{}');
  const findSteam = async () => steam;
  const before = fs.readdirSync(path.join(steam, 'appcache', 'librarycache'), { recursive: true }).sort();

  const first = await banner(db, root, { id: 'steam-game' }, { findSteam: async () => '' });
  assert.deepEqual(first, { source: 'steam', mime: 'image/jpeg', data: picture.toString('base64') }, 'the hero beside the game\'s own Steam library');
  const second = await banner(db, root, { id: 'recorded' }, { findSteam });
  assert.deepEqual(second, { source: 'steam', mime: 'image/png', data: picture.toString('base64') }, 'the recorded appid, through the client\'s folder');
  assert.equal(await banner(db, root, { id: 'plain' }, { findSteam }), null, 'no Steam app: no banner, the page keeps the blurred cover');
  await assert.rejects(banner(db, root, { id: 'missing' }, { findSteam }), /GAME_NOT_FOUND/);
  assert.deepEqual(fs.readdirSync(path.join(steam, 'appcache', 'librarycache'), { recursive: true }).sort(), before, 'nothing written into Steam\'s cache');
});

test('banner: an empty hero file is not shown', async t => {
  const { root } = library(t), { steamHero } = require('../services/detail-banner.cjs');
  write(path.join(root, 'Steam', 'appcache', 'librarycache', '789', 'library_hero.jpg'), '');
  assert.equal(await steamHero(path.join(root, 'x.exe'), { appid: '789', findSteam: async () => path.join(root, 'Steam') }), null);
});

test('收藏: kept per work ({kind, id}) in this PC\'s library, a bad work is refused', t => {
  const { db } = library(t), marks = require('../services/library-marks.cjs');
  assert.deepEqual(marks.favorite(db, { kind: 'game', id: 'g1' }), { favorite: false, at: 0 });
  const on = marks.setFavorite(db, { kind: 'game', id: 'g1', on: true });
  assert.equal(on.favorite, true);
  assert.ok(on.at > 0);
  assert.equal(marks.favorite(db, { kind: 'book', id: 'g1' }).favorite, false, 'a book with the same id is another work');
  assert.equal(marks.setFavorite(db, { kind: 'game', id: 'g1', on: true }).at, on.at, 'favoring again keeps the first time');
  assert.equal(marks.setFavorite(db, { kind: 'game', id: 'g1', on: false }).favorite, false);
  assert.throws(() => marks.favorite(db, { kind: 'album', id: 'x' }), /INVALID_WORK/);
  assert.throws(() => marks.setFavorite(db, { kind: 'game', id: '', on: true }), /INVALID_WORK/);
});

/* the page: a scrolling pane like the library's right pane, the real stylesheet and module */
const PAGE = `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="https://detail.invalid/detail-head.css">
<style>body{margin:0}#pane{height:700px;overflow:auto;padding:0 40px;box-sizing:border-box}.filler{height:3000px}</style></head>
<body><div id="pane"></div></body></html>`;

async function openDetailPage(page) {
  page.route(url => {
    const u = new URL(url);
    if (u.origin !== 'https://detail.invalid') return 'abort';
    const file = path.resolve(web, '.' + decodeURIComponent(u.pathname));
    if (!file.startsWith(web + path.sep) || !fs.existsSync(file)) return 'abort';
    return { body: fs.readFileSync(file), headers: { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/javascript', 'access-control-allow-origin': '*' } };
  });
  await page.goto('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE));
}

test('游戏和书籍详情退出后立即释放封面监听器，重新打开仍能倾斜', async t => {
  const browser = await launch({ viewport: { width: 1280, height: 800 } }), page = browser.page;
  t.after(() => browser.close());
  await openDetailPage(page);
  const listeners = async () => (await page.c.send('Runtime.evaluate', {
    expression: 'getEventListeners(window).pointermove?.length ?? 0', includeCommandLineAPI: true, returnByValue: true
  })).result.value;
  const before = await listeners();
  const tilted = await page.evaluate(async () => {
    const { detailHeadHTML, bindDetailHead } = await import('https://detail.invalid/detail-head.js');
    const { cardify } = await import('https://detail.invalid/holo-card.js');
    const pane = document.querySelector('#pane'), results = [];
    for (const [i, kind] of ['game', 'book', 'game', 'book', 'game', 'book'].entries()) {
      const cover = '<div class="tv-card tv-holo" style="width:120px;height:160px"><div class="tv-face"></div></div>';
      pane.innerHTML = detailHeadHTML({ kind, cover, locale: 'zh', esc: String, title: 'Sample', primary: { label: '打开' }, favorite: false });
      const card = pane.querySelector('.tv-holo');
      cardify(card);
      const dispose = bindDetailHead(pane.querySelector('.dh'), { kind, locale: 'zh' });
      // Leave four cards untouched. A hovered card has a pending frame that can notice removal on its own.
      if (i >= 4) {
        const rect = card.getBoundingClientRect();
        card.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left+10, clientY: rect.top+10 }));
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        results.push(card.classList.contains('touch'));
      }
      dispose();
      pane.replaceChildren();
    }
    return results;
  });
  assert.deepEqual(tilted, [true, true], 'both reopened covers respond to the pointer');
  assert.equal(await listeners(), before, 'old covers must not wait for another scroll or resize');
});

test('head: the compact bar follows the action bar, 收藏 is kept or put back, one menu at a time', { timeout: 120000 }, async () => {
  const browser = await launch({ viewport: { width: 1280, height: 800 } }), page = browser.page;
  try {
    await openDetailPage(page);
    await page.evaluate(`(async () => {
      const m = await import('https://detail.invalid/detail-head.js');
      const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
      const slots = { esc, locale: 'zh', title: 'Sample work', primary: { label: '开始阅读', at: '第 3 话', attrs: { 'data-read': true } },
        launchMenu: '<button type="button" data-jump>第 1 话</button>', settings: '<button type="button" data-remove data-dh-keep>移出</button>' };
      window.calls = { api: [], toast: [], read: 0 };
      window.saved = new Set();
      window.failWrites = false;
      window.api = async (action, request) => {
        window.calls.api.push([action, request]);
        const key = request.kind + ':' + request.id;
        if (action === 'library_favorite') return { favorite: window.saved.has(key) };
        if (window.failWrites) throw Error('DISK_FULL');
        request.on ? window.saved.add(key) : window.saved.delete(key);
        return { favorite: window.saved.has(key) };
      };
      window.mount = () => {
        window.dispose?.();
        const pane = document.querySelector('#pane');
        pane.innerHTML = m.detailStickyHTML(slots) + m.detailHeadHTML({ ...slots, kind: 'book', cover: '<div style="aspect-ratio:5/7;background:#555"></div>' }) + '<div class="filler"></div>';
        pane.scrollTop = 0;
        pane.querySelector('.dh-bar [data-read]').onclick = () => window.calls.read++;
        window.dispose = m.bindDetailHead(pane.querySelector('.dh'), { api: window.api, kind: 'book', id: 'b1', locale: 'zh',
          toast: text => window.calls.toast.push(text), sticky: pane.querySelector('[data-dh-sticky]') });
      };
      window.frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      window.mount();
      return true;
    })()`);
    const sticky = () => page.evaluate(`(async () => { await frames(); const s = document.querySelector('[data-dh-sticky]');
      return { shown: s.classList.contains('is-shown'), inert: s.inert, hidden: s.getAttribute('aria-hidden') }; })()`);
    assert.deepEqual(await sticky(), { shown: false, inert: true, hidden: 'true' }, 'at the top the compact bar is away and cannot be reached');
    await page.evaluate('document.querySelector("#pane").scrollTop = 1200');
    assert.deepEqual(await sticky(), { shown: true, inert: false, hidden: 'false' }, 'once the action bar scrolled away the compact bar is there');
    await page.evaluate('new Promise(resolve => setTimeout(resolve, 400))');
    const placed = await page.evaluate(`(() => { const s = document.querySelector('[data-dh-sticky]').getBoundingClientRect(), p = document.querySelector('#pane').getBoundingClientRect();
      return [Math.round(s.top - p.top), Math.round(s.left), Math.round(p.right - s.right - (document.querySelector('#pane').offsetWidth - document.querySelector('#pane').clientWidth))]; })()`);
    assert.deepEqual(placed, [0, 0, 0], 'the compact bar sits at the top of the pane, edge to edge past its padding');
    await page.evaluate('document.querySelector(".dh-sticky [data-dh-proxy=primary]").click()');
    assert.equal(await page.evaluate('calls.read'), 1, 'the compact primary is the page\'s own primary');
    await page.evaluate(`(() => { const real = document.querySelector('.dh-bar .dh-primary'); real.querySelector('.dh-label').textContent = '启动中…'; real.setAttribute('aria-busy', 'true'); real.disabled = true; })()`);
    assert.deepEqual(await page.evaluate(`(async () => { await frames(); const copy = document.querySelector('.dh-sticky .dh-primary');
      return [copy.querySelector('.dh-label').textContent, copy.getAttribute('aria-busy'), copy.disabled]; })()`), ['启动中…', 'true', true], 'the compact primary follows the real one');
    await page.evaluate('document.querySelector("#pane").scrollTop = 0');
    assert.equal((await sticky()).shown, false, 'back at the top it goes away again');

    /* 收藏 */
    await page.evaluate('document.querySelector(".dh-bar [data-dh-favorite]").click()');
    await page.evaluate('frames()');
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('[data-dh-favorite]')].map(star => [star.getAttribute('aria-pressed'), star.getAttribute('aria-label')])`),
      [['true', '取消收藏'], ['true', '取消收藏']], 'both stars show the work is a favorite');
    assert.deepEqual(await page.evaluate('[...saved]'), ['book:b1'], 'saved for this work');
    await page.evaluate('mount()');
    await page.evaluate('frames()');
    assert.equal(await page.evaluate('document.querySelector(".dh-bar [data-dh-favorite]").getAttribute("aria-pressed")'), 'true', 'reopened, the star is lit');
    await page.evaluate('failWrites = true; document.querySelector(".dh-bar [data-dh-favorite]").click()');
    await page.evaluate('frames()');
    assert.equal(await page.evaluate('document.querySelector(".dh-bar [data-dh-favorite]").getAttribute("aria-pressed")'), 'true', 'a failed write puts the star back');
    assert.deepEqual(await page.evaluate('calls.toast'), ['收藏没能保存，再试一次'], 'and says so');
    assert.deepEqual(await page.evaluate('[...saved]'), ['book:b1']);

    /* menus */
    const menus = () => page.evaluate(`[...document.querySelectorAll('[data-dh-menu]')].map(menu => menu.dataset.dhMenu + ':' + menu.open)`);
    await page.evaluate('document.querySelector("[data-dh-menu=launch] > summary").click()');
    await page.evaluate('frames()');
    assert.deepEqual(await menus(), ['launch:true', 'settings:false']);
    const under = await page.evaluate(`(() => { const pop = document.querySelector('[data-dh-menu=launch] .dh-pop').getBoundingClientRect(), group = document.querySelector('.dh-bar .dh-primary-group').getBoundingClientRect();
      return pop.top >= group.bottom && pop.top - group.bottom <= 12 && Math.abs(pop.left - group.left) <= 12; })()`);
    assert.equal(under, true, 'the menu opens right under the primary capsule');
    await page.evaluate('document.querySelector("[data-dh-menu=settings] > summary").click()');
    await page.evaluate('frames()');
    assert.deepEqual(await menus(), ['launch:false', 'settings:true'], 'one menu at a time');
    await page.evaluate('document.querySelector("[data-remove]").click()');
    assert.deepEqual(await menus(), ['launch:false', 'settings:true'], 'a button that asks to be confirmed keeps its menu open');
    await page.evaluate('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))');
    assert.deepEqual(await menus(), ['launch:false', 'settings:false'], 'Escape closes it');
    await page.evaluate('document.querySelector("[data-dh-menu=launch] > summary").click()');
    await page.evaluate('frames()');
    await page.evaluate('document.querySelector("[data-jump]").click()');
    assert.deepEqual(await menus(), ['launch:false', 'settings:false'], 'picking an item closes the menu');

    /* let go: the page no longer answers scrolling */
    await page.evaluate('dispose(); document.querySelector("#pane").scrollTop = 1200');
    assert.equal((await sticky()).shown, false, 'after dispose the compact bar stays as it was');
  } finally {
    await browser.close();
  }
});

/* 2026-12-16 (owner on 1.4.44: 「这个返回也太丑了 顶部这么大空」「顶部莫名其妙塞这么大个模糊」「详情界面应该和主页一样是动态光晕的啊顶部」):
   no blurred banner and no room above the cover; the way back is on the title's first line; the top is the home page's own
   glow (grimoire.js, the layer under the top bar) in the cover's colours, moving only by transform and opacity, let go with the page. */
const GLOW_PAGE = `<!doctype html><html data-theme="dark" data-glow="on"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://detail.invalid/grimoire.css"><link rel="stylesheet" href="https://detail.invalid/detail-head.css">
<style>:root{--titlebar-height:48px}body{margin:0}.titlebar{position:fixed;left:0;right:0;top:0;height:48px}#pane{position:fixed;top:48px;left:0;right:0;bottom:0;overflow:auto;padding:0 40px;box-sizing:border-box}.filler{height:2000px}</style></head>
<body><header class="titlebar"><div class="grimoire-glow" aria-hidden="true"></div></header><div id="pane"></div></body></html>`;

test('head: no back button and no blurred layer, the title right under the top, the home glow behind it', { timeout: 120000 }, async () => {
  const browser = await launch({ viewport: { width: 1440, height: 900 } }), page = browser.page;
  try {
    page.route(url => {
      const u = new URL(url);
      if (u.protocol === 'data:') return undefined;
      if (u.origin !== 'https://detail.invalid') return 'abort';
      const file = path.resolve(web, '.' + decodeURIComponent(u.pathname));
      if (!file.startsWith(web + path.sep) || !fs.existsSync(file)) return 'abort';
      return { body: fs.readFileSync(file), headers: { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/javascript', 'access-control-allow-origin': '*' } };
    });
    await page.goto('data:text/html;charset=utf-8,' + encodeURIComponent(GLOW_PAGE));
    const cover = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="80"><rect width="60" height="80" fill="#3b6fd0"/><rect width="30" height="80" fill="#e0a040"/></svg>');
    await page.evaluate(`(async () => {
      const m = await import('https://detail.invalid/detail-head.js');
      const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
      const pane = document.querySelector('#pane');
      /* the pages used to pass a way back; the title bar's ‹ › go back now, so the head draws none even when asked */
      pane.innerHTML = m.detailHeadHTML({ esc, locale: 'zh', kind: 'game', back: { label: '返回', attrs: { 'data-back': true } },
        cover: '<div style="aspect-ratio:3/4;background:#555"></div>', eyebrow: '<span class="detail-engine">KiriKiri</span>', title: 'Sample work',
        primary: { label: '启动游戏', attrs: { 'data-play': true } }, secondary: [{ label: '零延迟翻译' }], tags: '<span class="dh-tag">恋爱</span>',
        stats: { html: [['累计阅读', '29 分'], ['已读字数', '1,885'], ['关联单词', '0'], ['阅读记录', '7']].map(([n, v]) => '<div><dt>' + n + '</dt><dd>' + v + '</dd></div>').join('') } }) + '<div class="filler"></div>';
      window.dispose = m.bindDetailHead(pane.querySelector('.dh'), { api: async () => ({ favorite: false }), kind: 'game', id: 'g1', locale: 'zh', glow: ${JSON.stringify(cover)} });
      return true;
    })()`);
    const head = await page.evaluate(`(() => {
      const pane = document.querySelector('#pane').getBoundingClientRect(), box = s => document.querySelector(s)?.getBoundingClientRect();
      const wide = e => e.getBoundingClientRect().width > 200;
      /* any picture or veil over the top: a blurred element, a backdrop blur, or a background image as wide as a banner */
      const layers = [document.querySelector('.dh'), ...document.querySelectorAll('.dh *')].filter(wide).filter(e => { const cs = getComputedStyle(e);
        return /blur/.test(cs.filter) || cs.backdropFilter !== 'none' || cs.backgroundImage !== 'none'; }).map(e => e.className);
      const backs = [...document.querySelectorAll('.dh button, .dh a')].filter(b => b.matches('.dh-back, [data-back]') || /^\s*(返回|戻る|Back)/.test(b.textContent)).length;
      return { banner: !!document.querySelector('.dh-banner'), layers, backs, eyebrowFirst: document.querySelector('.dh-title').firstElementChild?.className,
        coverGap: Math.round(box('.dh-cover').top - pane.top), titleTop: Math.round(box('.dh-eyebrow').top - pane.top),
        stats: { inBar: !!document.querySelector('.dh-bar .dh-stats'), left: Math.round(box('.dh-stats').left), barRight: Math.round(Math.max(...[...document.querySelectorAll('.dh-bar > *, .dh-actions > *')].map(e => e.getBoundingClientRect().right))),
          titleRight: Math.round(box('.dh-title').right), tagsBottom: Math.round(box('.dh-tags').bottom), barTop: Math.round(box('.dh-bar').top), items: [...document.querySelectorAll('.dh-stats > div')].map(d => { const r = d.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }) } };
    })()`);
    assert.equal(head.banner, false, 'no banner over the page');
    assert.deepEqual(head.layers, [], 'no blurred cover, veil or backdrop blur over the top');
    assert.equal(head.backs, 0, 'no back button on the page: the title bar has ‹ ›');
    assert.equal(head.eyebrowFirst, 'dh-eyebrow', 'the maker and the engine open the title block');
    assert.ok(head.coverGap <= 32, `the cover starts right under the top bar (${head.coverGap}px)`);
    assert.ok(head.titleTop <= 32, `the title block starts at the top, no row of its own above it (${head.titleTop}px)`);
    /* the numbers stand at the right of the head, one under another (2026-12-16, owner: 「和以前的版本一样去右边竖着放最好看」) */
    /* the work's tags right under the title, the launch row under them (2026-12-16, owner: 标签行和启动行对调) */
    assert.ok(head.stats.tagsBottom <= head.stats.barTop, `the tags row is above the launch row (${head.stats.tagsBottom} / ${head.stats.barTop})`);
    assert.equal(head.stats.inBar, false, 'the numbers are not in the launch row');
    assert.ok(head.stats.left >= head.stats.barRight && head.stats.left >= head.stats.titleRight, `they stand right of the launch row and the title (${JSON.stringify(head.stats)})`);
    assert.equal(new Set(head.stats.items.map(([x]) => x)).size, 1, 'in one column');
    assert.ok(head.stats.items.every(([, y], i, all) => !i || y > all[i - 1][1]), 'one under another: ' + JSON.stringify(head.stats.items));

    const glow = () => page.evaluate(`(async () => { const layer = document.querySelector('.grimoire-glow');
      const styles = () => [...layer.querySelectorAll('.ember')].map(e => Object.fromEntries([...e.style].map(k => [k, e.style.getPropertyValue(k)])));
      const before = styles(); await new Promise(r => setTimeout(r, 300)); const after = styles();
      const props = [...new Set(after.flatMap((s, i) => Object.keys(s).filter(k => s[k] !== before[i]?.[k])))].sort();
      return { ready: layer.classList.contains('ready'), embers: after.length, props, set: [...new Set(after.flatMap(Object.keys))].sort() }; })()`);
    let lit = null;
    for (let i = 0; i < 40 && !lit?.ready; i++) { lit = await glow(); if (!lit.ready) await page.evaluate('new Promise(r => setTimeout(r, 100))'); }
    assert.equal(lit.ready, true, 'the home glow is lit behind the top');
    lit = await glow();
    assert.equal(lit.embers, 6, 'with the home page\'s own embers');
    // the colour, width and place are set once; over time only transform and opacity change (the layer may be paused out of view here)
    assert.ok(lit.props.every(p => p === 'transform' || p === 'opacity'), 'it moves only by transform and opacity: ' + lit.props.join(','));
    assert.ok(lit.set.every(p => ['--c', '--w', '--ember-h', 'left', 'transform', 'opacity'].includes(p)), 'no layout property on the embers: ' + lit.set.join(','));
    await page.evaluate('dispose()');
    let out = null;
    for (let i = 0; i < 20 && out?.ready !== false; i++) { out = await glow(); if (out.ready) await page.evaluate('new Promise(r => setTimeout(r, 50))'); }
    assert.equal(out.ready, false, 'leaving the page lets the glow go');
  } finally {
    await browser.close();
  }
});

/* 2026-12-16 (無職転生　- 異世界行ったら本気だす -: the title broke in the middle with a wide gap, its end on a line of its own):
   a subtitle between dashes or after a colon is set as its own smaller line; a title without one, or whose first part is too
   short to stand alone (Re：ゼロから…), is left whole */
test('a long title is set as the title and its subtitle, never broken mid-name', async () => {
  const { splitTitle, detailHeadHTML } = await import(require('node:url').pathToFileURL(path.join(web, 'detail-head.js')).href);
  assert.deepEqual(splitTitle('無職転生　- 異世界行ったら本気だす -'), ['無職転生', '異世界行ったら本気だす']);
  assert.deepEqual(splitTitle('ATRI -My Dear Moments-'), ['ATRI', 'My Dear Moments']);
  assert.deepEqual(splitTitle('Summer Pockets: Reflection Blue'), ['Summer Pockets', 'Reflection Blue']);
  for (const whole of ['9-nine-ゆきいろゆきはなゆきのあと', 'WHITE ALBUM2', 'Fate/stay night', 'Re：ゼロから始める異世界生活'])
    assert.deepEqual(splitTitle(whole), [whole, ''], whole + ' stays whole');
  const html = detailHeadHTML({ esc: String, locale: 'zh', kind: 'book', cover: '', title: '無職転生　- 異世界行ったら本気だす -', primary: { label: '继续阅读' } });
  assert.match(html, /<h1 class="dh-name" aria-label="無職転生　- 異世界行ったら本気だす -">無職転生<span class="dh-name-sub">異世界行ったら本気だす<\/span><\/h1>/,
    'the subtitle is its own line, and the heading still reads the whole title');
});

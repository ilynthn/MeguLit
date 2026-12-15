// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 owner, on the live #2307 session of WHITE ALBUM2（白色相簿2）: 「又到上面去了」 (the three-row line 「空港に着いたときから、…」 put its
   whole translation above its Japanese), then 「我不是都说了嘛 而且现在也可以啊 就是过长了可以只展示一行或者两行下半渐隐提示用滚轮上下看的啊」,
   「全部游戏都应该这样啊」, 「那就也放上去吧」, and on the live picture: 「我觉得要不加个很极简的不占任何资源的动态小箭头提示吧 然后到底了就隐藏
   还有就显示 比如说 v 这种」. Every game, the reader's own box: a translation that does not fit stays right under its Japanese and shows the
   rows the room there holds, the room ending above the game's own buttons (placement.translationButtonRows of the Japanese size over
   the client's bottom); the rest is read with the wheel, which never reaches the game; while there is more below, a small v shows at the
   view's bottom right and it goes when scrolled to the end; a translation that fits has none. Only where not even one row fits under the
   Japanese there does the translation go above it. Never out of the game window, never on the buttons. Its size is the user's; only
   with 译文超出窗口边缘自动缩小 on may it be smaller (the kernel's 60 %). Whole reader page in headless Edge, a real (CDP) wheel: a
   game-independent two-row line at the kernel's profile (自适应 on and off), then WHITE ALBUM2's resolved profile at the live session's
   geometry, at the live settings (the reader's defaults) and at the owner's own style. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const Profiles = require('../core/profiles/index.cjs');

const EXE = 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b';
const game = {engine: 'leaf', exe: 'C:\\g\\WA2.exe', title: 'WHITE ALBUM2', exeSha256: EXE};
const short = ['とうとう、降ってきた。', '终于，下起来了。'];
const long = ['空港に着いたときから、\nいつ泣き出すかもしれなかった空は、\nちょっとだけ意地を張り、その涙を冷たい風で凍らせた。',
  '从抵达机场的那一刻起，\n那片不知何时就会哭出来的天空，\n稍稍逞了下强，用冰冷的风把眼泪冻住了。'];
const generic = [['期日まで、まだ間がありますが……。', '虽然距离定好的日子还有时间……'],
  ['期日まで、まだ間がありますが……。\nローマのクエストゥーラに出す定期報告書を仕上げます。',
    '虽然距离定好的日子还有时间……\n但我还是想把递交给罗马警察局（Questura）\n的定期报告书写完。照例需要身为直属上司的您签字，\n请稍后过目。']];
// the live session's settings: the reader's defaults for a game without a saved style
const defaults = {japaneseSize: 34, translationSize: 30, sizeSource: 'user', lineHeight: null, gap: -2, autoScale: true, x: 22.03125, y: 72.96, width: 60, height: 24,
  typewriter: false, furigana: true, rubyScale: .55, rubyOffsetY: 3, translationBlur: false};
// the owner's own WHITE ALBUM2 style
const owner = {japaneseSize: 28, translationSize: 21, sizeSource: 'user', lineHeight: -1.25, lineHeightMode: 'offset', translationLineHeight: -.5, japaneseSpacingPx: -2, gap: -14,
  translationWidth: 75, autoScale: true, x: 22, y: 74.4, width: 78, height: 27, typewriter: false, furigana: true, rubyScale: .442, rubyOffsetY: 9, translationBlur: false};
/* the live session: a windowed 1280×720 game at 303,174 on a 1920×1080 desktop, the reader's default box (x 22 %, y 73 %, 60 % wide) */
const wa2Layout = {readerX: 585, readerY: 699, readerWidth: 768, readerHeight: 173, clientX: 303, clientY: 174, clientWidth: 1280, clientHeight: 720, workBottom: 1032};
/* any game: a 1280×720 client filling a 1280×720 screen, the box at y 70 % */
const anyLayout = {readerX: 256, readerY: 504, readerWidth: 768, readerHeight: 173, clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720};
const kernel = Profiles.profileFor({engine: 'kirikiri', exe: 'C:\\g\\a.exe', title: 'x'});

for (const [name, profile, layout, lines, style, autoShrink] of [
  ['any game', kernel, anyLayout, generic, defaults, true], ['any game', kernel, anyLayout, generic, defaults, false],
  ['WHITE ALBUM2, defaults', Profiles.profileFor(game), wa2Layout, [short, long], defaults, true], ['WHITE ALBUM2, defaults', Profiles.profileFor(game), wa2Layout, [short, long], defaults, false],
  ['WHITE ALBUM2, owner', Profiles.profileFor(game), wa2Layout, [short, long], owner, true]]) test('a translation that does not fit scrolls under its Japanese with a v while there is more, above it only without one row there, never out of the game or on its buttons (' + name + ', 自适应 ' + (autoShrink ? 'on' : 'off') + ')', {skip: !findBrowser()}, async t => {
  const CLIENT_BOTTOM = layout.clientY + layout.clientHeight, BUTTONS = CLIENT_BOTTOM - style.japaneseSize * 1.5;
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1920, height: 1080}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => {
      const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences: {language: 'zh', themeMode: 'dark'}, games: []};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines: [], native: {}};
      return {replies: []};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  await page.evaluate(([profile, layout, prefs]) => {
    const b = window.__megulitChinese, data = JSON.parse(profile);
    window.MeguLitProfile = {data, get: (key, fallback) => { let v = data; for (const k of key.split('.')) { if (v == null || typeof v !== 'object') return fallback; v = v[k]; } return v ?? fallback; }};
    window.__megulitMode.set('translation');
    b.galLayout(layout);
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences(prefs, {persist: false});
    window.__asked = [];
    const send = window.__megulitTranslateRequest;
    window.__megulitTranslateRequest = raw => { try { const m = JSON.parse(raw); if (m.type === 'galWheelDecision') window.__asked.push(m); } catch {} return send?.(raw); };
  }, [JSON.stringify(profile), layout, {...style, translationAutoShrink: autoShrink}]);
  const hint = () => page.evaluate(() => {
    const cn = document.querySelector('.megulit-hook-reader .megulit-cn-output'), after = getComputedStyle(cn, '::after');
    return {shown: after.content !== 'none' && after.display !== 'none', width: parseFloat(after.width), events: after.pointerEvents, animation: after.animationName};
  });
  let scrolled = 0;
  for (const [i, [jp, zh]] of lines.entries()) {
    await page.evaluate(([s, i]) => window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: 10 + i, hookSourceOrigin: 'live', hookSource: s}), [jp, i]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
    const m = await page.evaluate(async () => {
      for (let k = 0; k < 4; k++) await new Promise(r => requestAnimationFrame(r));
      const w = document.querySelector('.megulit-hook-reader'), jp = w.querySelector('.sentence-text'), cn = w.querySelector('.megulit-cn-output'), box = cn.getBoundingClientRect();
      return {jpTop: jp.getBoundingClientRect().top, jpBottom: jp.getBoundingClientRect().bottom, top: box.top, bottom: box.bottom, height: box.height, size: parseFloat(getComputedStyle(cn).fontSize),
        row: parseFloat(getComputedStyle(cn).lineHeight), scrolls: cn.scrollHeight > cn.clientHeight + 1, more: cn.hasAttribute('data-more')};
    });
    t.diagnostic(JSON.stringify({i, ...m}));
    const at = JSON.stringify({i, m});
    assert.ok(m.top >= layout.clientY && m.bottom <= CLIENT_BOTTOM + .5, 'inside the game window ' + at);
    if (autoShrink) assert.ok(m.size >= style.translationSize * .6 - .1, 'never smaller than the kernel\'s 60 % ' + at);
    else assert.ok(Math.abs(m.size - style.translationSize) < .1, '自适应 off: the user\'s size ' + at);
    const under = m.top >= m.jpBottom - 1;
    if (i === 0) {
      assert.ok(under, 'a short line: under its Japanese ' + at);
      assert.equal(m.more, false, 'a short line is shown whole ' + at);
      assert.equal((await hint()).shown, false, 'a translation that fits has no v');
      continue;
    }
    /* the generic two-row line has room under its Japanese above the buttons for some rows: it scrolls there */
    if (name === 'any game') assert.ok(under && m.more, 'the generic long line scrolls under its Japanese ' + at);
    if (!under) { assert.ok(m.bottom <= m.jpTop + 1, 'above its Japanese only where not one row fits under it ' + at); continue; }
    assert.ok(m.bottom <= BUTTONS + .5, 'never on the game\'s buttons ' + at);
    if (!m.more) { assert.equal((await hint()).shown, false, 'whole: no v ' + at); continue; }
    assert.ok(m.height >= m.row - 1, 'at least one whole row shows ' + at);
    const before = await hint();
    assert.ok(before.shown && before.width > 0 && before.events === 'none' && before.animation === 'megulit-more-hint', 'a v while there is more ' + JSON.stringify(before));
    /* the wheel over it is MeguLit's (interaction.js asks the page; panel = not the game's), and a real wheel scrolls it to the end */
    const x = 600, y = Math.round(m.top + Math.min(m.height, m.row) / 2);
    await page.evaluate(([x, y]) => window.__megulitResolveWheel('w' + Date.now(), x, y), [x, y]);
    assert.equal(await page.evaluate(() => window.__asked.at(-1)?.panel), true, 'the wheel is not the game\'s');
    for (let k = 0; k < 8; k++) await page.c.send('Input.dispatchMouseEvent', {type: 'mouseWheel', x, y, deltaX: 0, deltaY: 120});
    await page.waitForFunction(() => { const cn = document.querySelector('.megulit-hook-reader .megulit-cn-output'); return cn.scrollTop > 0 && !cn.hasAttribute('data-more'); });
    assert.equal((await hint()).shown, false, 'at the end the v is gone');
    await page.evaluate(() => { const cn = document.querySelector('.megulit-hook-reader .megulit-cn-output'); cn.scrollTop = 0; cn.dispatchEvent(new Event('scroll')); });
    await page.waitForFunction(() => document.querySelector('.megulit-hook-reader .megulit-cn-output').hasAttribute('data-more'));
    assert.equal((await hint()).shown, true, 'scrolled back up: the v is back');
    scrolled++;
  }
  if (name === 'any game') assert.equal(scrolled, 1);
});

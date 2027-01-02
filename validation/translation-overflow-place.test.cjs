// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Full reader in headless Edge with a real CDP wheel. Exercise the kernel, the
   recorded WHITE ALBUM2（白色相簿2）layout, OCR and the game's placement messages. */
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
  ['ローマのクエストゥーラへの報告です。',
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
const uncalibrated = Profiles.profileFor({engine: 'kirikiri', exe: 'C:\\g\\a.exe', title: 'x'});
/* the kernel's order of places, which calibrated games keep; the other one: validation/translation-above-first.test.cjs */
const kernel = {...uncalibrated, placement: {...uncalibrated.placement, translationAboveFirst: false}};

async function reader(t, profile, layout, prefs, dpr = 1) {
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1920, height: 1080}});
  t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => {
    window.errors = [];
    addEventListener('error', e => window.errors.push(String(e.error)));
    window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => {
      const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences: {language: 'zh', themeMode: 'dark'}, games: []};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines: [], native: {}};
      return {replies: []};
    }};
  });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  if (dpr !== 1) await page.c.send('Emulation.setDeviceMetricsOverride', {width: 1920, height: 1080, deviceScaleFactor: dpr, mobile: false});
  await page.evaluate(([data, layout, prefs]) => {
    const b = window.__megulitChinese;
    window.MeguLitProfile = {data, get: (key, fallback) => key.split('.').reduce((v, k) => v?.[k], data) ?? fallback};
    window.__megulitMode.set('translation');
    b.galLayout(layout);
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences(prefs, {persist: false});
    const send = window.__megulitTranslateRequest;
    window.__megulitTranslateRequest = raw => {
      const m = JSON.parse(raw);
      if (m.type === 'galWheelDecision') window.decision = m;
      return send?.(raw);
    };
  }, [profile, layout, prefs]);
  let sequence = 10;
  async function show([jp, zh], origin = 'live') {
    await page.evaluate(([hookSource, hookSequence, hookSourceOrigin]) =>
      window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence, hookSourceOrigin, hookSource}), [jp, ++sequence, origin]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
  }
  return {page, show};
}

const output = '.megulit-hook-reader .megulit-cn-output', row = '.megulit-hook-reader .megulit-cn-row';
async function view(page, selector = output) {
  return page.evaluate(async selector => {
    await document.fonts.ready;
    for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r));
    const n = document.querySelector(selector), win = n.closest('.sentence-window');
    const source = win.querySelector('.sentence-text'), jp = source.getBoundingClientRect();
    const cn = win.querySelector('.megulit-cn-output'), box = n.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(cn);
    const ink = range.getBoundingClientRect();
    const s = getComputedStyle(n), after = getComputedStyle(n, '::after'), text = getComputedStyle(cn);
    const tokens = [...win.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token')].map(t => t.getBoundingClientRect());
    const x = Math.floor((box.left + box.right) / 2), y = Math.floor((box.top + box.bottom) / 2);
    window.__megulitResolveWheel('test', x, y);
    return {x, y, jpTop: jp.top, jpBottom: jp.bottom, lines: new Set(tokens.map(r => Math.round(r.top))).size,
      inkSize: parseFloat(getComputedStyle(source).fontSize), tokensLeft: Math.min(...tokens.map(r => r.left)), tokensTop: Math.min(...tokens.map(r => r.top)), tokensBottom: Math.max(...tokens.map(r => r.bottom)),
      top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height,
      jpPitch: parseFloat(getComputedStyle(source).lineHeight), inkTop: ink.top, inkBottom: ink.bottom,
      size: parseFloat(text.fontSize), pitch: parseFloat(text.lineHeight), padding: parseFloat(text.paddingTop) + parseFloat(text.paddingBottom),
      scroll: n.scrollTop, max: n.scrollHeight - n.clientHeight, more: n.hasAttribute('data-more'), overflow: s.overflowY,
      arrow: after.content !== 'none' && after.display !== 'none', events: after.pointerEvents, animation: after.animationName,
      width: parseFloat(after.width), gutter: parseFloat(s.paddingRight), mask: s.maskImage, scrollbar: s.scrollbarWidth,
      wheel: window.decision?.panel, log: !!document.querySelector('.megulit-backlog[data-open]'), errors: window.errors};
  }, selector);
}

const wheel = (page, {x, y}, deltaY) => page.c.send('Input.dispatchMouseEvent', {type: 'mouseWheel', x, y, deltaX: 0, deltaY});
const motion = (page, value) => page.c.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value}]});
function hint(m, visible) {
  const at = JSON.stringify(m);
  assert.equal(m.more, visible, at);
  assert.equal(m.arrow, visible, at);
  // A top fade at the end must not count as a bottom fade.
  assert.equal(/rgba\(0, 0, 0, 0\) calc\(100% - [\d.]+px\)\), linear-gradient/.test(m.mask), visible, at);
  if (visible) {
    // The fade is a narrow band at the foot of the last visible row.
    const [deep, blank] = [...m.mask.matchAll(/calc\(100% - ([\d.]+)px\)/g)].map(x => Number(x[1])).sort((a, b) => b - a);
    assert.ok(deep - blank > 0 && deep - blank <= m.size * .35, 'about a quarter of the characters ' + at);
    assert.equal(m.events, 'none', at);
    assert.ok(m.width > 0 && m.gutter > m.width, at);
    assert.equal(m.scrollbar, 'none', at);
    assert.equal(m.wheel, true, at);
  }
}
async function scrollBothWays(page, selector, first, openLog = false) {
  hint(first, true);
  assert.equal(first.animation, 'megulit-more-hint');
  await motion(page, 'reduce');
  const still = await view(page, selector);
  hint(still, true);
  assert.equal(still.animation, 'none');
  await motion(page, 'no-preference');
  const notice = selector === '.megulit-hook-reader.megulit-ocr-notice';
  const step = notice ? first.jpPitch : first.pitch;
  if (first.max > step + 1) {
    await wheel(page, first, 120);
    await page.waitForFunction(s => document.querySelector(s).scrollTop > 0, selector);
    const middle = await view(page, selector);
    await page.evaluate(() => window.__megulitChinese.gameFit.schedule());
    const stable = await view(page, selector);
    assert.ok(Math.abs(stable.scroll - middle.scroll) <= 1 && !stable.log, JSON.stringify(stable));
    assert.ok(Math.abs(middle.scroll - step) <= 1, JSON.stringify(middle));
    hint(middle, true);
  }
  await wheel(page, first, 10000);
  await page.waitForFunction(s => {
    const n = document.querySelector(s);
    return n.scrollTop > 0 && !n.hasAttribute('data-more');
  }, selector);
  const end = await view(page, selector);
  hint(end, false);
  assert.ok(end.scroll >= end.max - 2 && end.wheel && !end.log, JSON.stringify(end));
  if (notice) {
    assert.ok(end.inkTop >= end.top - .5 && end.inkBottom <= end.bottom + 1, 'the final translation remains visible at the end ' + JSON.stringify(end));
  }
  await wheel(page, end, -10000);
  await page.waitForFunction(s => document.querySelector(s).scrollTop === 0, selector);
  const back = await view(page, selector);
  hint(back, true);
  assert.equal(back.log, false, 'returning to the first row does not open the log');
  assert.deepEqual(back.errors, []);
  if (openLog) {
    await wheel(page, back, -120);
    await page.waitForFunction(() => document.querySelector('.megulit-backlog[data-open]'));
  }
}

const four = ['春が来た。\n花が咲いた。\n空が晴れた。\n風が吹いた。', '春天来了。花开了。天晴了。风吹过。'];
for (const autoShrink of [true, false]) test('whole rows below, four Japanese rows above, real wheel both ways, 自适应 ' + autoShrink,
  {skip: !findBrowser()}, async t => {
    const {page, show} = await reader(t, kernel, anyLayout, {...defaults, translationAutoShrink: autoShrink,translationAutoPlace:true});
    await show(generic[0]);
    const fit = await view(page);
    hint(fit, false);
    assert.ok(fit.top >= fit.jpBottom - .5 && fit.max <= 1 && fit.size === 30, JSON.stringify(fit));
    await show(four);
    const above = await view(page);
    assert.ok(above.lines >= 4 && above.top >= 0 && above.bottom <= above.jpTop, JSON.stringify(above));
    await show(generic[1]);
    const m = await view(page);
    t.diagnostic(JSON.stringify(m));
    assert.deepEqual(m.errors, [], 'overflow at the minimum size must complete without an exception');
    assert.equal(m.size, autoShrink ? 18 : 30);
    const bottom = anyLayout.clientHeight - 1.5 * defaults.japaneseSize;
    assert.ok(m.top >= m.jpBottom - .5 && m.bottom <= bottom + .1, JSON.stringify(m));
    const rows = Math.floor((bottom - m.top - m.padding) / m.pitch);
    assert.ok(rows >= 1 && Math.abs(m.height - m.padding - rows * m.pitch) < .1, JSON.stringify(m));
    await scrollBothWays(page, output, m, true);
  });

for (const [style, autoShrink] of [[defaults, true], [defaults, false], [owner, true]]) {
  test('WHITE ALBUM2 ' + (style === defaults ? 'default' : 'custom') + ' size, 自适应 ' + autoShrink, {skip: !findBrowser()}, async t => {
    const {page, show} = await reader(t, Profiles.profileFor(game), wa2Layout, {...style, translationAutoShrink: autoShrink,translationAutoPlace:true});
    for (const sample of [short, long]) {
      await show(sample);
      const m = await view(page), at = JSON.stringify(m);
      t.diagnostic(at);
      assert.deepEqual(m.errors, []);
      assert.ok(m.top >= wa2Layout.clientY && m.bottom <= wa2Layout.clientY + wa2Layout.clientHeight - 1.5 * style.japaneseSize + .1, at);
      assert.ok(m.size >= style.translationSize * (autoShrink ? .6 : 1) - .1 && m.size <= style.translationSize + .1, at);
      if (sample === long && style === defaults) assert.ok(m.bottom <= m.jpTop, at);
      else assert.ok(m.top >= m.jpBottom - .5, at);
      hint(m, false);
    }
  });
}

/* A machine without Japanese text recognition: nothing measures the row the game drew, so the lines come from where this
   game's own text sits. On its 1280×720 client the name is at y 506–544, the small buttons begin at y 683. */
for (const [speaker, translationAutoShrink] of [['', false], ['冬馬かずさ', false], ['冬馬かずさ', true]]) test('WHITE ALBUM2（白色相簿2）没有文字识别时，三行日文在游戏自己的行上，译文不压名字和按钮' + (speaker ? '，有名字' : '') + (translationAutoShrink ? '，自适应' : ''),
  {skip: !findBrowser()}, async t => {
    const {page, show} = await reader(t, Profiles.profileFor(game), wa2Layout, {...defaults, sizeSource: '', translationAutoShrink, translationAutoPlace: true});
    await page.evaluate(hookSpeaker => {
      window.__megulitChinese.galStatus({hookSpeaker});
      window.__megulitChinese.textPlaceMode({on: true});
    }, speaker);
    const client = wa2Layout.clientY, buttons = client + 683, beside = wa2Layout.clientX + 808, name = {top: client + 506, bottom: client + 544};
    for (const sample of [['「お、いいところに！\nあのさ、昨日の英語史のノート、\nもちろん取ってるよな？」', generic[1][1]], short, [long[0].split('\n').slice(1).join('\n'), long[1]], long, [long[0], generic[1][1]]]) {
      await show(sample);
      const m = await view(page), at = JSON.stringify(m);
      t.diagnostic(at);
      assert.deepEqual(m.errors, []);
      /* the characters themselves, without the leading around them */
      const lead = (m.tokensBottom - m.tokensTop - (m.lines - 1) * m.jpPitch - m.inkSize) / 2, leading = (m.pitch - m.size) / 2;
      assert.equal(m.inkSize, 28, at);
      assert.ok(m.tokensTop + lead >= name.bottom && m.tokensBottom - lead <= buttons, 'the Japanese stays between the name and the buttons ' + at);
      assert.ok(Math.abs(m.tokensLeft - wa2Layout.clientX - 280) <= 3, 'the Japanese starts where the game starts its rows ' + at);
      assert.ok(m.top >= client && m.bottom - leading <= client + 720 && (m.bottom - leading <= buttons || m.right <= beside), 'the translation stays off the buttons ' + at);
      assert.ok(m.bottom <= name.top || m.top >= name.bottom, 'the translation stays off the name ' + at);
      assert.ok(m.bottom <= m.tokensTop + lead || m.top + leading >= m.tokensBottom - lead, 'the translation stays off the Japanese ' + at);
      const rows = (m.height - m.padding) / m.pitch;
      assert.ok(rows > .9 && Math.abs(rows - Math.round(rows)) < .05, 'whole rows ' + at);
    }
  });

test('CLANNAD（克兰娜德）旧行距下方剩 31.875 px 时仍能放一行，按钮和窗口不能借用', {skip: !findBrowser()}, async t => {
  const layout = {readerX: 588, readerY: 827, readerWidth: 768, readerHeight: 211,
    clientX: 320, clientY: 71, clientWidth: 1280, clientHeight: 960, surfaceWidth: 1920, surfaceHeight: 1079};
  // The Steam edition has no bottom toolbar. Exercise the general placement rule with and without a reserved strip.
  const profile = Profiles.profileFor({engine: 'siglus', official: {placement: {translationButtonRows: 0}}});
  const {page, show} = await reader(t, profile, layout, {...defaults, x: 20.9, y: 78.8, height: 22, japaneseSize: 35,
    lineHeight: -.45, lineHeightMode: 'offset', japaneseSpacingPx: 0, paddingX: 0, paddingY: 0, translationWidth: 75,
    japaneseFont: 'originalGothic', chineseFont: 'yahei', translationAutoShrink: true,translationAutoPlace:true});
  await page.evaluate(() => {
    window.__megulitChinese.localTokenize = async text => Object.entries({'時':'トキ', '岡崎':'オカザキ', '僕':'ボク', '背中':'セナカ', '任':'マカ'})
      .map(([surface, reading]) => ({surface, reading, start: text.indexOf(surface), end: text.indexOf(surface) + surface.length, source: 'SudachiDict Full'}));
  });
  const jp = '「そん時は、岡崎、僕の背中はおまえに任せるぜっ」', zh = '“那好，冈崎，我就把背交给你了！”';
  await show([jp, zh]);
  await page.waitForFunction(() => document.querySelector('.megulit-hook-reader [data-megulit-reading]'));
  // Measure after the reader's entrance transform, not a fractional position mid-animation.
  await page.evaluate(() => Promise.allSettled(document.querySelector('.megulit-hook-reader').getAnimations({subtree: true})
    .filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished)));
  const bottom = layout.clientY + layout.clientHeight;
  const below = await view(page);
  t.diagnostic(JSON.stringify(below));
  assert.equal(below.lines, 2);
  assert.equal(below.jpPitch, 73.5);
  assert.ok(Math.abs(below.top - 999.125) < .1 && below.top >= below.jpBottom - .5, 'keep the natural start below both Japanese rows');
  assert.ok(below.bottom <= bottom && below.inkBottom <= bottom && below.height >= below.pitch - .1 && below.max <= 1);
  hint(below, false);
  const reserve = async rows => {
    await page.evaluate(rows => {
      window.MeguLitProfile.data.placement.translationButtonRows = rows;
      window.__megulitChinese.gameFit.check();
    }, rows);
    return view(page);
  };
  const blocked = await reserve(.1);
  assert.ok(blocked.bottom <= blocked.jpTop && blocked.size === 30, 'a real 3.5 px reservation leaves less than a line');
  const returned = await reserve(0);
  assert.ok(Math.abs(returned.jpTop - below.jpTop) < .1, 'the Japanese anchor must stay put');
  assert.ok(Math.abs(returned.top - below.top) < .1 && returned.bottom <= bottom);
  const autoShrink = value => page.evaluate(value =>
    window.__megulitChinese.applyGalPreferences({translationAutoShrink: value,translationAutoPlace:true}, {persist: false}), value);
  await autoShrink(false);
  const fixed = await view(page);
  assert.ok(fixed.size === 30 && fixed.bottom <= fixed.jpTop, 'the full-sized row does not fit below');
  await autoShrink(true);
  await show([jp.replace('そん時', 'その時'), zh.repeat(6)]);
  const long = await view(page);
  assert.ok(Math.abs(long.top - below.top) < .1 && long.bottom <= bottom && Math.abs(long.height - long.pitch) < .1);
  await scrollBothWays(page, output, long);
});

test('ファタモルガーナの館（海市蜃楼之馆）第 40 句的译文留在两行日文下方', {skip: !findBrowser()}, async t => {
  // Same build, saved style and client as the Cardinal dialogue replay. Show the entire second row before measuring.
  const exeSha256 = '17b5941ae0fe1e46894c34e7f1c5bae9a2ef7cdc85fb490c52e305e2c84bde42';
  const profile = Profiles.profileFor({exe: 'fata_jp.exe', exeSha256});
  const prefs = require('./fixtures/games/fata-morgana/owner-20261121/data/config/game-style-profiles.json').entries[exeSha256].prefs;
  const layout = {clientX: 462, clientY: 264, clientWidth: 804, clientHeight: 604, readerX: 535, readerY: 782,
    readerWidth: 731, readerHeight: 163, workBottom: 1040, surfaceWidth: 1920, surfaceHeight: 1079};
  const {page, show} = await reader(t, profile, layout, {...prefs, translationAutoShrink: true, translationAutoPlace: true, typewriter: false});
  await page.evaluate(() => {
    const b = window.__megulitChinese;
    b.localTokenize = async () => [];
    b.textPlaceMode({on: true, game: window.MeguLitProfile.data.gameKey});
  });
  const jp = '声の主は「あなた」の傍らにそっとしゃがみ、翠色の瞳で見上げていたのだから。';
  await show([jp, '中文：' + jp]);
  await page.waitForFunction(() => document.querySelector('.megulit-hook-reader.megulit-dialogue-band'));
  await page.evaluate(() => Promise.allSettled(document.querySelector('.megulit-hook-reader').getAnimations({subtree: true})
    .filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished)));
  const m = await view(page);
  t.diagnostic(JSON.stringify(m));
  const bottom = layout.clientY + layout.clientHeight;
  assert.equal(m.lines, 2);
  assert.ok(m.top >= m.jpBottom && m.inkTop >= m.jpBottom, 'the complete Japanese line must stay above its translation');
  assert.ok(m.height >= m.pitch - .1 && m.max <= 1 && m.bottom <= bottom && m.inkBottom <= bottom);
  await page.evaluate(() => window.__megulitChinese.applyGalPreferences({translationAutoShrink: false,translationAutoPlace:true}, {persist: false}));
  const fixed = await view(page);
  assert.ok(Math.abs(fixed.jpBottom - m.jpBottom) < .1, 'translation changes must not move the Japanese');
  assert.ok(fixed.size > m.size && fixed.top >= fixed.jpBottom && fixed.bottom <= bottom);
  assert.ok(Math.abs(fixed.height - fixed.pitch) < .1, 'one full-size row still fits inside the client');
  hint(fixed, true);
});

test('a multi-paragraph OCR notice scrolls as one surface, with the same fade and wheel ownership', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, kernel, {...anyLayout, clientHeight: 320, readerY: 180}, {...defaults, translationAutoShrink: false,translationAutoPlace:true});
  const selector = '.megulit-hook-reader.megulit-ocr-notice';
  await show([Array.from({length: 12}, (_, i) => '画面の第' + (i + 1) + '行を読みます。').join('\n'), '请阅读画面上的文字。'], 'ocr');
  const m = await view(page, selector);
  t.diagnostic(JSON.stringify(m));
  assert.ok(m.top >= 0 && m.bottom <= 320 - 1.5 * defaults.japaneseSize + .1 && m.size === 30, JSON.stringify(m));
  await scrollBothWays(page, selector, m);
  await show(short);
  assert.equal(await page.evaluate(() => !!document.querySelector('.megulit-ocr-notice,.sentence-window[data-scroll]')), false);
  hint(await view(page), false);
});

test('non-hook output and translated text wider than the available client stay readable', {skip: !findBrowser()}, async t => {
  const layout = {...anyLayout, clientX: 200, clientY: 100, readerX: 1050, readerY: 600};
  const {page, show} = await reader(t, kernel, layout, {...defaults, translationAutoShrink: false,translationAutoPlace:true});
  await show(generic[1]);
  const check = m => {
    const at = JSON.stringify(m);
    assert.deepEqual(m.errors, []);
    assert.ok(m.left >= layout.clientX - .1 && m.right <= layout.clientX + layout.clientWidth + .1, at);
    assert.ok(m.top >= m.jpBottom - .5 && m.bottom <= 769 + .1 && m.size === 30, at);
    assert.ok(m.height >= m.pitch - .1 && Math.abs(m.height - Math.round(m.height / m.pitch) * m.pitch) < .1, at);
    hint(m, true);
  };
  check(await view(page));
  await page.evaluate(() => {
    const w = document.querySelector('.megulit-hook-reader');
    w.classList.remove('megulit-hook-reader');
    document.body.classList.remove('megulit-hook-reader-active');
    w.setAttribute('data-non-hook', '');
    window.__megulitChinese.gameFit.schedule();
  });
  const selector = '[data-non-hook] .megulit-cn-output';
  const right = await view(page, selector);
  check(right);
  await scrollBothWays(page, selector, right);
  await page.evaluate(layout => window.__megulitChinese.galLayout(layout), {...layout, readerX: 90, readerY: 710});
  const above = await view(page, selector);
  assert.ok(above.left >= layout.clientX && above.top >= layout.clientY && above.bottom <= above.jpTop && above.size === 30, JSON.stringify(above));
});

// The same reader page receives real placement messages. Each pass replaces the
// previous cap and translation offset, including when only the game geometry moves.
test('a late glyph placement ignores the previous above-line offset at 200% DPI', {skip: !findBrowser()}, async t => {
  const layout = {...anyLayout, clientX: 110, clientY: 80, readerX: 276, workBottom: 1040};
  const prefs = {...defaults, translationSize: 24, japaneseSize: 32, autoScale: false, translationAutoShrink: false,translationAutoPlace:true, gap: 0};
  const dpr = 2;
  const {page, show} = await reader(t, kernel, layout, prefs, dpr);
  const jp = '今日は晴れました。', y = 390;
  await show([jp, Array.from({length: 34}, (_, i) => '这是第' + (i + 1) + '行译文').join('\n')]);
  const first = await view(page);
  // The same sentence receives real glyph coordinates after the translation was placed.
  await page.evaluate(([text, y]) => {
    const b = window.__megulitChinese;
    b.textPlaceMode({on: true});
    b.textPlaceAnchor(false);
    b.textPlace({text, engine: 'engine', client: [1280, 720], rects: [...text].map((_, i) => [160 + i * 32, y, 32, 32])});
  }, [jp, y]);
  const placed = await view(page, row);
  const limit = (layout.clientY + layout.clientHeight - 1.5 * 32) / dpr;
  assert.ok(placed.top >= (layout.clientY + y + 32) / dpr && placed.bottom <= limit + .1, JSON.stringify(placed));
  assert.ok(first.bottom <= first.jpTop && first.max > 0, JSON.stringify(first));
  assert.equal(placed.size, 24);
  assert.ok(Math.abs(placed.height - 4 * placed.pitch) < .1, JSON.stringify(placed));
  await scrollBothWays(page, row, placed);
});

test('client placement across pinned, GPU, page and individual glyph paths', {skip: !findBrowser()}, async t => {
  const layout = {...anyLayout, clientX: 110, clientY: 80, readerX: 276, workBottom: 1040};
  const prefs = {...defaults, translationSize: 24, japaneseSize: 32, autoScale: false, translationAutoShrink: false,translationAutoPlace:true, gap: 0};
  const {page, show} = await reader(t, kernel, layout, prefs);
  const bottom = layout.clientY + layout.clientHeight - 1.5 * 32;
  const zh = Array.from({length: 28}, (_, n) => '这是第' + (n + 1) + '行译文').join('\n');
  for (const kind of ['anchor', 'gpu', 'glyph', 'NVL', 'native', 'bitmap', 'native bitmap']) {
    await t.test(kind, async () => {
      const jp = '今日は晴れました。';
      await page.evaluate(() => {
        const b = window.__megulitChinese;
        b.textPlaceMode({on: false});
        b.textPlacePage({lines: null});
      });
      await show([jp, zh]);
      const place = async y => {
        await page.evaluate(([kind, text, y]) => {
          const b = window.__megulitChinese;
          const rects = [...text].map((_, i) => [160 + i * 32, y, 32, 32]);
          b.textPlaceMode({on: true});
          b.textPlaceAnchor(kind !== 'glyph');
          const client = [1280, 720];
          if (['anchor', 'gpu', 'glyph'].includes(kind)) {
            b.textPlace({text, engine: kind === 'gpu' ? 'gpu' : 'engine', client, rects});
          } else {
            const lines = [{id: 1, text, rects}], retainedBitmap = kind.includes('bitmap');
            if (retainedBitmap) lines.push({id: 2, text: '隣', rects: [[160, y + 40, 32, 32]], nativeCells: [true]});
            b.textPlacePage({awake: true, armed: !kind.startsWith('native'), engineRows: true, retainedBitmap, client, lines});
          }
        }, [kind, jp, y]);
        return view(page, row);
      };
      const under = await place(435);
      t.diagnostic(JSON.stringify({kind, under}));
      assert.deepEqual(under.errors, []);
      assert.equal(under.size, 24);
      assert.ok(under.top >= layout.clientY + 435 + (kind.includes('bitmap') ? 72 : 32) - 2, JSON.stringify(under));
      assert.ok(under.left >= layout.clientX && under.right <= layout.clientX + layout.clientWidth + .1);
      const rows = Math.floor((bottom - under.top - under.padding) / under.pitch);
      assert.ok(rows >= 1 && Math.abs(under.height - rows * under.pitch - under.padding) < .5, JSON.stringify(under));
      assert.equal(under.overflow, 'auto');
      await scrollBothWays(page, row, under);
      /* at the foot of the game: with its line, under it or right of it, never above (2026-12-23) */
      const above = await place(664);
      t.diagnostic(JSON.stringify({kind, above}));
      /* rows the graphics layer measured stay on the game's own (2027-01-01) */
      const pinned = kind === 'anchor', jpRight = layout.clientX + 160 + 32 * [...jp].length;
      assert.ok(above.top >= (pinned ? above.jpBottom : layout.clientY + 664) - 8 && above.bottom <= layout.clientY + layout.clientHeight + .1 && above.height >= above.pitch - .1, JSON.stringify(above));
      assert.ok(pinned || above.left >= jpRight, JSON.stringify(above));
      assert.equal(above.size, 24);
      assert.ok(above.max > 0 && Math.abs((above.height - above.padding) / above.pitch - Math.round((above.height - above.padding) / above.pitch)) < .02, JSON.stringify(above));
      hint(above, true);
      const restored = await place(435);
      assert.ok(Math.abs(restored.top - under.top) < 1, JSON.stringify(restored));
      hint(restored, true);
    });
  }
});

/* 2026-12-27 (maintainer): with neither 自动缩小 nor 自动挪开 switched on, which is how MeguLit comes, the translation stands under the
   Japanese at the user's size; one that does not fit shows a single row with the arrow, and the wheel brings the rest. */
test('as it comes: under the Japanese, the user\'s size, one row of a translation that does not fit', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, kernel, anyLayout, {...defaults});
  for (const line of [generic[1], [long[0], generic[1][1]]]) {
    await show(line);
    const m = await view(page), at = JSON.stringify(m);
    assert.deepEqual(m.errors, []);
    assert.equal(m.size, 30, at);
    assert.ok(m.top + (m.pitch - m.size) / 2 >= m.jpBottom - (m.jpPitch - m.inkSize) / 2 /* characters under characters */, 'under the Japanese ' + at);
    assert.ok(m.height < m.pitch * 1.9, 'one row ' + at);
    hint(m, true);
  }
  await show(short);
  const m = await view(page), at = JSON.stringify(m);
  assert.ok(m.top + (m.pitch - m.size) / 2 >= m.jpBottom - (m.jpPitch - m.inkSize) / 2 /* characters under characters */ && m.size === 30, at);
  hint(m, false);
});

/* 2027-01-01 (サクラノ詩（樱之诗）): three rows that end at the edge of the window. The switch is off, so the translation never goes over them */
test('as it comes: a line down to the edge of the window keeps its translation under it, never above', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, kernel, anyLayout, {...defaults});
  for (const readerY of [520, 530, 540, 548]) {
    await page.evaluate(layout => window.__megulitChinese.galLayout(layout), {...anyLayout, readerY});
    await show([long[0] + String.fromCharCode(0x3042 + readerY % 40), generic[1][1]]);
    const m = await view(page), at = readerY + ' ' + JSON.stringify(m), middle = (m.top + m.bottom) / 2;
    assert.ok(m.lines >= 3 && m.size === 30, at);
    assert.ok(middle > m.tokensBottom - m.inkSize, 'not over the line ' + at);
    assert.ok(middle + m.size / 2 <= Math.max(721, m.tokensBottom + 1), 'inside the window ' + at);
    assert.ok(m.height < m.pitch * 1.9, 'one row ' + at);
  }
});

/* 2027-01-01 うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）: three rows 40 px apart were laid out 50 px apart and moved up for it, over the name. */
const rowsOf = (page, selector = '.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token') => page.evaluate(selector => {
  const rows = [];
  for (const n of document.querySelectorAll(selector)) { const r = n.getBoundingClientRect(); if (!r.width) continue; const y = (r.top + r.bottom) / 2, row = rows.find(o => Math.abs(o.y - y) < 12);
    if (row) row.right = Math.max(row.right, r.right); else rows.push({ y, left: r.left, right: r.right }); }
  return rows.sort((a, z) => a.y - z.y);
}, selector);
const three = ['でも、気がついてよかった。', 'もう三日間も目を覚まさなくて、', '本当に危なかったんですよ。'], placedAt = (x, y, step, cell, down) => three.flatMap((row, r) => [...row].map((_, i) => [x + i * step, y + r * down, cell, cell]));
test('three rows told by the graphics layer stand as far apart as the game has them, not moved for the translation', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, uncalibrated, anyLayout, {...stays, sizeSource: 'game', lineHeight: null});
  await show([three.join('\n'), generic[1][1]]);
  const place = (text, rects) => page.evaluate(([text, rects]) => { const b = window.__megulitChinese; b.textPlaceMode({on: true}); b.textPlaceAnchor(true); b.textPlace({text, engine: 'gpu', client: [1280, 720], rects}); }, [text, rects]);
  await place(three.join(''), placedAt(340, 550, 30, 32, 40));
  let m = await view(page, row), jp = await rowsOf(page), at = JSON.stringify({m, jp});
  assert.equal(jp.length, 3, at); for (const [i, r] of jp.entries()) assert.ok(Math.abs(r.y - (566 + i * 40)) <= 3, 'row ' + (i + 1) + ' where the game has it ' + at);
  assert.ok((m.top + m.bottom) / 2 - m.size / 2 >= jp[2].y + 11, 'the translation under the last row ' + at); assert.ok(m.height < m.pitch * 1.9, at);
  await show(['そうか。', '这样啊。']); await place('そうか。', placedAt(340, 550, 30, 32, 40).slice(0, 4));
  m = await view(page, row); /* the last sentence's row break goes with the next placing */
  jp = await rowsOf(page); assert.ok(jp.length === 1 && Math.abs(jp[0].y - 566) <= 3, 'the next one on the same first row ' + JSON.stringify(jp));
});

/* 2027-01-02: the text of the next sentence comes before its place, up to 0.15 s, and stood there broken where the last one's rows ended */
test('a short sentence after one of three rows is never shown on two, its place still on the way', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, uncalibrated, anyLayout, {...stays, sizeSource: 'game', lineHeight: null});
  await show([three.join('\n'), generic[1][1]]);
  await page.evaluate(([text, rects]) => { const b = window.__megulitChinese; b.textPlaceMode({on: true}); b.textPlaceAnchor(true); b.textPlace({text, engine: 'gpu', client: [1280, 720], rects}); }, [three.join(''), placedAt(340, 550, 30, 32, 40)]);
  await view(page, row); assert.equal((await rowsOf(page)).length, 3);
  /* every painted frame from the moment the text is there: looked at after the frame's own callbacks */
  const frames = await page.evaluate(text => new Promise(done => {
    const seen = [], end = performance.now() + 400, look = new MessageChannel();
    look.port1.onmessage = () => {
      const tokens = [...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')];
      if (tokens.map(t => t.textContent).join('') === text) seen.push(new Set(tokens.map(t => Math.round(t.getBoundingClientRect().top / 12))).size);
      if (performance.now() < end) requestAnimationFrame(() => look.port2.postMessage(0)); else done(seen);
    };
    window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: 99, hookSourceOrigin: 'live', hookSource: text});
    requestAnimationFrame(() => look.port2.postMessage(0));
  }), 'そうか。');
  assert.ok(frames.length > 3, 'the sentence was on the screen ' + frames); assert.ok(frames.every(rows => rows === 1), 'rows in each frame: ' + frames);
});

/* 2027-01-01 (maintainer): under the Japanese as it comes, over it for who asks for it: Alt+T 译文位置. The reader's own box */
const stays = {...defaults, translationAutoShrink: false, translationAutoPlace: false};
test('译文位置 日文上面: over the first row at the user\'s size, by the gap set; 日文下面 as before', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, kernel, anyLayout, stays);
  const set = prefs => page.evaluate(prefs => window.__megulitChinese.applyGalPreferences(prefs, {persist: false}), prefs);
  const lead = m => (m.pitch - m.size) / 2;
  await show(generic[0]);
  /* the line comes in with a short movement: measured at its end, a hundredth of a pixel away is another place */
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
  const under = await view(page);
  await set({translationPlace: 'above'});
  const over = await view(page), at = JSON.stringify(over);
  t.diagnostic(at);
  assert.deepEqual(over.errors, []);
  assert.ok(over.size === 30 && over.jpTop === under.jpTop && !over.more, at);
  assert.ok(over.bottom - lead(over) <= over.tokensTop + 1 && over.bottom >= over.jpTop - 30 && over.inkTop >= 0, 'right over the line ' + at);
  await set({gap: 18});
  const wide = await view(page);
  assert.ok(Math.abs(over.bottom - wide.bottom - 20) < .2, 'the gap moves it up ' + JSON.stringify([over.bottom, wide.bottom]));
  await set({gap: defaults.gap, translationInline: true});
  const inline = await view(page);
  assert.ok(inline.bottom - lead(inline) <= inline.tokensTop + 1, 'over the line also with 中文紧随日文 on ' + JSON.stringify(inline));
  await set({translationInline: false, translationPlace: 'below'});
  const back = await view(page);
  assert.deepEqual([back.top, back.bottom, back.left, back.size], [under.top, under.bottom, under.left, under.size]);
  /* a translation alone has no Japanese to stand over */
  await set({translationPlace: 'above', display: 'chinese'});
  const alone = await view(page);
  await set({translationPlace: 'below'});
  assert.equal(alone.top, (await view(page)).top);
});

for (const moves of [false, true]) test('译文位置 日文上面, more than fits over the line: ' + (moves ? 'whole rows' : 'one row') + ' right over it, the wheel brings the rest', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, kernel, {...anyLayout, readerY: 200}, {...stays, translationAutoPlace: moves, translationPlace: 'above'});
  await show([generic[1][0], generic[1][1].repeat(3)]);
  const m = await view(page), at = JSON.stringify(m), rows = (m.height - m.padding) / m.pitch;
  t.diagnostic(at);
  assert.ok(m.size === 30 && m.top + (m.pitch - m.size) / 2 >= 0 && m.bottom - (m.pitch - m.size) / 2 <= m.tokensTop + 1, at);
  assert.ok(Math.abs(rows - Math.round(rows)) < .05 && (moves ? rows > 1.5 : rows < 1.5), at);
  await scrollBothWays(page, output, m);
});

test('译文位置 日文上面, 自动缩小 on: smaller before it scrolls; no row over the line: under it', {skip: !findBrowser()}, async t => {
  const {page, show} = await reader(t, kernel, {...anyLayout, readerY: 110}, {...stays, translationAutoShrink: true, translationPlace: 'above'});
  await show(generic[1]);
  const small = await view(page), at = JSON.stringify(small);
  t.diagnostic(at);
  assert.ok(small.size < 30 && small.size >= 18 && small.max <= 1 && small.inkTop >= -1 && small.bottom <= small.tokensTop + 10, at);
  await page.evaluate(layout => window.__megulitChinese.galLayout(layout), {...anyLayout, readerY: 0});
  await show(generic[0]);
  const under = await view(page);
  assert.ok(under.top >= under.jpBottom - 3 && under.size === 30, JSON.stringify(under));
});

/* Fate/stay night, 2027-01-01: the first sentence of a page moved 4 px when the second one came */
test('a sentence the graphics layer placed stands where it stood when the next one comes on its page', {skip: !findBrowser()}, async t => {
  const full = {readerX: 384, readerY: 756, readerWidth: 1152, readerHeight: 260, clientX: 0, clientY: 0, clientWidth: 1920, clientHeight: 1080, workBottom: 1080};
  const {page, show} = await reader(t, uncalibrated, full, {...stays, sizeSource: 'game', lineHeight: null}), sent = [];
  const placement = new (require('../core/overlay-placement.cjs').OverlayPlacement)({send: m => sent.push(m)}); placement.on = placement.hiding = true; placement.client = [1920, 1080]; placement.profile = uncalibrated;
  const say = async (line, y, text, extra = '') => { sent.length = 0; placement.hook(require('../core/text-paths.cjs').parseChars('ToMe_CHARS engine=gpu line=' + line + ' hidden=1 sw=1920 sh=1080 vx=0 vy=0 vw=1920 vh=1080 n=' + text.length + ' rects=' + [...text].map((c, i) => [400 + Math.round(i * 43.1), y, 43, 43].join()).join(';') + ' em=43.2' + extra + ' text=' + text));
    await page.evaluate(all => { const b = window.__megulitChinese; for (const m of all) ({textPlace: b.textPlace, textPlacePage: b.textPlacePage})[m.type]?.(m); }, sent); };
  const first = 'それは、稲妻のような切っ先だった。', second = '心臓を串刺しにせんと繰り出される槍の穂先。';
  await page.evaluate(() => { const b = window.__megulitChinese; b.textPlaceMode({on: true}); b.textPlaceAnchor(true); });
  await show([first, '那是闪电般的剑锋。']); await say(1, 173, first); await view(page); const alone = await rowsOf(page);
  await show([second, '枪尖要刺穿心脏。']); await say(1, 173, first, ' page=2 old=1'); await say(2, 237, second, ' page=2'); await view(page);
  const above = await rowsOf(page, '.megulit-old-line .char-token'); await page.evaluate(() => new Promise(r => setTimeout(r, 150))); /* the new row waits for its readings, 0.1 s at the most; the one above it does not go */
  const now = await rowsOf(page), at = JSON.stringify({alone, above, now});
  assert.equal(alone.length, 1, at); assert.equal(above.length, 1, at); assert.ok(Math.abs(above[0].y - alone[0].y) <= 1 && Math.abs(above[0].left - alone[0].left) <= 1, 'it does not move ' + at);
  assert.ok(Math.abs(now.at(-1).y - above[0].y - 64) <= 1, 'the next one as far below as the game has it ' + at);
});

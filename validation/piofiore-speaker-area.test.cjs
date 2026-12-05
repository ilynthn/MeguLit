// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-05, ピオフィオーレの晩鐘 -Ricordo-（晚钟物语 -Ricordo-, Artemis IET）: 「字幕有遮挡，位置会乱飘」. The game's dialogue box is
   at the bottom of a 1280×720 canvas (text rows from y 549, 38 px apart; the name plate at 60..370 × 445..505). A three-row line
   leaves no room under its Japanese, so its translation goes above the Japanese (game-fit.js) and landed on the name plate and the
   box's top edge. The version diff now names the plate (placement.speakerArea, measured on the game at 1280×720): a translation
   that has to go above stays clear of it. 2026-12-06 (owner, live): Artemis no longer moves it above at all (placement.translationAbove). Replayed with the game's resolved profile through the whole reader page; one- and
   two-row lines keep their translation under the Japanese. */
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test = require('node:test'), assert = require('node:assert/strict');
const {launch, findBrowser} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const Profiles = require('../core/profiles/index.cjs');

const EXE = '7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51';
// Lines and lengths from the user's reader-host.log (12-05).
const lines = [
  ['違います。俺はロベルトです。', '不是。我叫罗伯特。'],
  ['期日まで、まだ間がありますが……。\nローマのクエストゥーラに出す定期報告書を、\n仕上げてしまおうかと。', '虽然距离定好的日子还有时间……但我还是想把递交给罗马警察局（Questura）的定期报告书先完成。'],
  ['ああ、ロッビィ。おまえは経歴からして、\nぴっかぴかのエリートじゃねえか。', '啊啊，罗比。从你的履历来看，你可是闪闪发光的精英啊。'],
  ['だが……。', '但是……'],
];
const PLATE = {left: 60, top: 445, right: 370, bottom: 505};

test('the profile of this build names the game\'s name plate', () => {
  const p = Profiles.profileFor({engine: 'artemis', exe: 'C:\\games\\Ricordo.exe', title: 'ピオフィオーレの晩鐘 -Ricordo-', exeSha256: EXE});
  assert.deepEqual(JSON.parse(JSON.stringify(p.placement.speakerArea)), {x: 60, y: 445, w: 310, h: 60, client: [1280, 720]});
});

// Literal numeric declarations from the Windows stage, the dialogue constant, and the
// main dialogue font tag in the game's PFS. No artwork or scenario is needed.
function profileEvent(t, withMetrics, edits = {}) {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const {HookNative} = require('../core/hook-native.cjs');
  const {pf8} = require('../core/artemis-language.cjs')._internal;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-iet-style-'));
  t.after(() => fs.rmSync(folder, {recursive:true, force:true}));
  if (withMetrics) {
    const files = {
      'system.ini': '[WINDOWS]\nWIDTH = 1280\nHEIGHT = 720\n[IOS]\nWIDTH = 640',
      'system/setting.lua': 'ADV_TALK_MSG_FONT_SIZE = 34',
      'system/adv_talk_msg.lua': 'function AD_AdvMainWinFontInit(e, param)\n e:tag{ "fontinit" }\n e:tag{ "font", size = ADV_TALK_MSG_FONT_SIZE, spacetop = 0, spacebottom = 4 }\nend'
    };
    const pack = files => pf8(Object.entries(files).map(([name, value]) => ({name:name.replaceAll('/', '\\'), data:Buffer.from(value)})));
    fs.writeFileSync(path.join(folder, 'root.pfs'), pack(files));
    if (edits.patch) fs.writeFileSync(path.join(folder, 'root.pfs.001'), pack(edits.patch));
    if (edits.loose) {
      fs.mkdirSync(path.join(folder, 'system'));
      fs.writeFileSync(path.join(folder, 'system', 'setting.lua'), edits.loose);
    }
  }
  const input = edits.otherEngine ? {engine:'kirikiri', folder} : {engine:'artemis', folder, exe:path.join(folder,'Ricordo.exe'), exeSha256:EXE};
  let event;
  const hook = new HookNative({native:folder, hook:folder, logs:folder}, m => { if (m.gameProfile) event = m; });
  t.after(() => clearInterval(hook.timer));
  hook.setProfile(Profiles.profileFor(input), input);
  return event;
}

test('the active Artemis dialogue style follows archive overlays and loose files', t => {
  const patch = {'system/setting.lua':'ADV_TALK_MSG_FONT_SIZE = 28'};
  assert.deepEqual(profileEvent(t, true, {patch}).hookDialogueMetrics, {width:1280, size:28, step:32});
  assert.deepEqual(profileEvent(t, true, {patch, loose:'ADV_TALK_MSG_FONT_SIZE = 24'}).hookDialogueMetrics, {width:1280, size:24, step:28});
  assert.equal(profileEvent(t, true, {patch, loose:'ADV_TALK_MSG_FONT_SIZE = option.size'}).hookDialogueMetrics, null);
  assert.equal(profileEvent(t, true, {otherEngine:true}).hookDialogueMetrics, null);
});

async function translationBounds(paddingY) {
  const b = window.__megulitChinese;
  b.applyGalPreferences({paddingY}, {persist:false});
  await document.fonts.ready;
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const w = document.querySelector('.megulit-hook-reader'), cn = w.querySelector('.megulit-cn-output');
  const bounds = node => {const r = document.createRange(); r.selectNodeContents(node); return r.getBoundingClientRect();};
  const ink = bounds(cn), jp = w.querySelector('.sentence-text').getBoundingClientRect();
  const reference = document.createElement('span');
  reference.style.cssText = 'position:fixed;visibility:hidden;letter-spacing:normal';
  document.body.append(reference);
  const aspects = [cn.firstElementChild, cn.querySelector('.megulit-latin')].map(glyph => {
    const style = getComputedStyle(glyph);
    reference.style.font = [style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    reference.textContent = glyph.textContent;
    const normal = bounds(reference), actual = bounds(glyph);
    return (actual.width/actual.height)/(normal.width/normal.height);
  });
  reference.remove();
  const style = getComputedStyle(cn.firstElementChild);
  return {jpBottom:jp.bottom, top:ink.top, bottom:ink.bottom, limit:Math.min(innerHeight,cn.getBoundingClientRect().bottom),
    bottomInset:innerHeight-ink.bottom, jpInset:jp.left-w.getBoundingClientRect().left,
    aspects, size:parseFloat(style.fontSize),
    stroke:parseFloat(style.webkitTextStrokeWidth), spacing:parseFloat(style.letterSpacing)||0,
    outputs:[...document.querySelectorAll('.megulit-cn-output')].filter(n => n.checkVisibility() && n.getClientRects().length).map(n => n.innerText)};
}

for (const withMetrics of [false, true]) test(withMetrics
  ? 'Artemis body type uses the game font size and baseline pitch, with the three-row translation below'
  : 'a three-row line keeps its translation under the Japanese, off the name plate', {skip: !findBrowser()}, async t => {
  const event = profileEvent(t, withMetrics);
  const web = await startWeb({call() {}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport: {width: 1280, height: 720}});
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
  await page.evaluate(({event, textDefaults}) => {
    const b = window.__megulitChinese, data = event.gameProfile;
    window.MeguLitProfile = {data, get: (key, fallback) => { let v = data; for (const k of key.split('.')) { if (v == null || typeof v !== 'object') return fallback; v = v[k]; } return v ?? fallback; }};
    window.__megulitMode.set('translation');
    // The text box measured on the game (x 20 %, y 76 %, 60 % wide), the game filling a 1280×720 client.
    b.galStatus(event);
    b.galLayout({readerX: 256, readerY: 547, readerWidth: 768, readerHeight: 171, clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720});
    b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences({...textDefaults, japaneseSize: 34, translationSize: 30, autoScale: false, x: 20, y: 76, width: 60, typewriter: false, furigana: true}, {persist: false});
  }, {event, textDefaults:require('../core/text-defaults.cjs').BUILTIN});
  for (const [i, [jp, zh]] of lines.entries()) {
    await page.evaluate(([s, i]) => window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: 10 + i, hookSourceOrigin: 'live', hookSource: s}), [jp, i]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
    const m = await page.evaluate(async () => {
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const w = document.querySelector('.megulit-hook-reader'), j = w.querySelector('.sentence-text').getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(w.querySelector('.megulit-cn-output')); const c = range.getBoundingClientRect();
      const first = w.querySelector('.char-token');
      const rowTops = [...new Set([...w.querySelectorAll('.char-token')].filter(n => n.textContent.trim()).map(n => n.getBoundingClientRect().top))];
      return {font:parseFloat(getComputedStyle(first).fontSize), rowTops, jpTop: j.top, jpBottom: j.bottom, cn: {left: c.left, top: c.top, right: c.right, bottom: c.bottom}};
    });
    t.diagnostic(JSON.stringify({i, ...m}));
    const rows = jp.split('\n').length;
    if (rows === 3 && withMetrics) {
      assert.ok(m.cn.top >= m.jpBottom - 1, 'all three rows leave their translation below ' + JSON.stringify(m));
      assert.equal(m.rowTops.length, 3);
      assert.equal(m.font, 34);
      for (let row=1; row<3; row++) assert.ok(Math.abs(m.rowTops[row] - m.rowTops[row-1] - 38) < .5);
      // A translation backfill can arrive twice for the same Japanese source.
      await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source:'machine', target:'zh'}), [jp, zh]);
      for (const paddingY of [10, 0]) {
        const visible = await page.evaluate(translationBounds, paddingY);
        assert.deepEqual(visible.outputs, [zh]);
        assert.ok(visible.aspects.every(a => Math.abs(a-1)<.01) && visible.spacing===0, JSON.stringify(visible));
        assert.ok(Math.abs(visible.stroke-2*visible.size/30)<.02, 'outline follows the fitted glyph ' + JSON.stringify(visible));
        assert.ok(visible.jpInset>0 && visible.bottomInset>=visible.jpInset-1, 'same safe inset as the Japanese ' + JSON.stringify(visible));
        assert.ok(visible.top >= visible.jpBottom - 1 && visible.bottom <= visible.limit + 1, JSON.stringify(visible));
      }
      await page.evaluate(() => window.__megulitChinese.applyGalPreferences({paddingY:10}, {persist:false}));
      continue;
    }
    if (rows < 3) { assert.ok(m.cn.top >= m.jpBottom - 1, 'under its Japanese ' + JSON.stringify({i, m})); continue; }
    /* 2026-12-06 owner, live (「译文怎么飞上面去了」): Artemis never moves the translation above its Japanese (engine diff
       placement.translationAbove false, validation/artemis-translation-below.test.cjs); a three-row line keeps it below too */
    assert.ok(m.cn.top >= m.jpBottom - 1, 'a three-row line\'s translation stays under its Japanese ' + JSON.stringify({i, m}));
    const overlaps = m.cn.left < PLATE.right && m.cn.right > PLATE.left && m.cn.top < PLATE.bottom && m.cn.bottom > PLATE.top;
    assert.equal(overlaps, false, 'off the name plate ' + JSON.stringify({i, m}));
    assert.ok(m.cn.top >= 0, 'inside the client ' + JSON.stringify({i, m}));
  }
  if (withMetrics) {
    const metrics = await page.evaluate(async () => {
      const b = window.__megulitChinese, src = document.querySelector('.megulit-hook-reader .sentence-text');
      const measure = async prefs => {
        b.applyGalPreferences(prefs, {persist:false});
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        return [parseFloat(getComputedStyle(src).fontSize), parseFloat(getComputedStyle(src).lineHeight)];
      };
      const manual = await measure({japaneseSize:42, sizeSource:'user'});
      const disabled = await measure({japaneseSize:27, sizeSource:'', autoGameStyle:false});
      const followed = await measure({autoGameStyle:true});
      const customPitch = await measure({lineHeight:.15, lineHeightMode:'offset'});
      b.galStatus({hookDialogueMetrics:null});
      const switched = await measure({lineHeight:null});
      return {manual, disabled, followed, customPitch, switched};
    });
    assert.equal(metrics.manual[0], 42);
    assert.equal(metrics.disabled[0], 27);
    assert.deepEqual(metrics.followed, [34, 38]);
    assert.ok(metrics.customPitch[1] > 38);
    assert.equal(metrics.switched[0], 27);
  }
});

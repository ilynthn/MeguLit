// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 WHITE ALBUM2 (owner, recording: 「假名注音是闪现出来的 不是跟着打字机效果一起加载出来的…直接闪现出来看着很不舒服 不流畅」).
   Sampled every frame: a reading never shows before its kanji, and it fades in (over the Alt+T 注音渐入 time, 160 ms when enabled in this test)
   instead of appearing within a frame or two; with the typewriter off the line and its readings fade in together. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
let chromium;
try { ({chromium} = require('./helpers/playwright.cjs')); } catch {}

const owner = {typewriterSpeed:47, furigana:true, japaneseSize:28, translationSize:21, rubyScale:0.442, rubyOffsetY:9, rubyRowOffsets:'2',
  lineHeight:-1.25, lineHeightMode:'offset', japaneseSpacingPx:-2, gap:-14, x:22, y:74.4, width:78, height:27, display:'bilingual', style:'classic'};
const line = '噂では芸能界入りを狙ってるらしく、\nそのため今年のコンテストに賭ける意気込みは';
const ruby = [['噂', 'うわさ'], ['芸能界', 'げいのうかい'], ['入', 'い'], ['狙', 'ねら'], ['今年', 'ことし'], ['賭', 'か'], ['意気込', 'いきご']];

async function readerPage(browser) {
  const page = await browser.newPage({viewport:{width:1280, height:720}});
  await page.route('http://reader.test/**', route => {
    const asset = path.join(__dirname, '../web', new URL(route.request().url()).pathname);
    return fs.existsSync(asset) ? route.fulfill({path:asset}) : route.fulfill({status:404});
  });
  await page.addInitScript(() => {
    let handler;
    window.__TAURI_INTERNALS__ = {
      transformCallback(fn) { handler = fn; return 1; },
      async invoke(cmd, args) {
        if (args?.event === 'reader-event') { const listener = handler; window.readerEvent = m => listener({payload:m}); }
        switch (args?.request?.action) {
          case 'home': return {preferences:{language:'zh', themeMode:'dark'}, games:[]};
          case 'reader_bootstrap': return {engines:[], native:{}};
          case 'reader_message': return {replies:[]};
          default: return {};
        }
      }
    };
  });
  await openAppPage(page, 'reader', 'http://reader.test/reader/index.html');
  return page;
}

async function sample(browser, prefs) {
  const page = await readerPage(browser);
  const frames = await page.evaluate(async ({prefs, line, ruby}) => {
    const b = window.__megulitChinese, send = window.readerEvent;
    // Sudachi stand-in: the words above with their readings, every other character on its own.
    const kata = s => s.replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
    b.localTokenize = async text => {
      const out = [];
      for (let i = 0; i < text.length;) {
        const hit = ruby.find(([word]) => text.startsWith(word, i));
        if (hit) { out.push({surface:hit[0], reading:kata(hit[1]), pos:'名詞', source:'SudachiDict Full'}); i += hit[0].length; continue; }
        const c = text[i++];
        out.push(c === '\n' ? {surface:c, reading:'', pos:'空白'} : {surface:c, reading:/[\u3041-\u30ff]/.test(c) ? kata(c) : '', pos:'助詞', source:'SudachiDict Full'});
      }
      return out;
    };
    window.__megulitMode.set('translation');
    send({bound:true});
    b.galLayout({clientX:0, clientY:0, clientWidth:1280, clientHeight:720, readerX:282, readerY:536, readerWidth:998, readerHeight:194});
    b.galStatus?.({bound:true, interfaceMode:'translation', dialogVisible:true, hookActive:true});
    b.applyGalPreferences(prefs, {persist:false});
    send({hookActive:true, hookSource:'「離せよ！」', hookSequence:1, hookSourceOrigin:'live'});
    await new Promise(resolve => setTimeout(resolve, 600));
    send({hookActive:true, hookSource:line, hookSequence:2, hookSourceOrigin:'live'});
    const start = performance.now(), frames = [];
    while (performance.now() - start < 1500) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const sentence = document.querySelector('.megulit-hook-reader .sentence-text');
      frames.push({t:performance.now() - start, bases:[...sentence.querySelectorAll('.megulit-ruby-base')].map(base => {
        const chars = [...base.querySelectorAll('.char-token')];
        return {word:chars.map(c => c.textContent).join(''), reading:base.dataset.megulitReading || '',
          ruby:Number(getComputedStyle(base, '::before').opacity), first:Number(getComputedStyle(chars[0]).opacity),
          last:Number(getComputedStyle(chars.at(-1)).opacity), state:sentence.dataset.sequence + ' ' + chars[0].className};
      }), chars:[...sentence.querySelectorAll('.char-token')].filter(c => c.textContent.trim()).map(c => Number(getComputedStyle(c).opacity))});
    }
    return frames;
  }, {prefs, line, ruby});
  await page.close();
  return frames;
}

// For each reading: when it first shows, when it is fully shown, and what its kanji were doing then.
// hiddenAt: the last frame without it. The fade began between that frame and firstAt, and on a busy PC those can be far apart.
function rubies(frames) {
  const out = new Map();
  for (const f of frames) for (const b of f.bases) {
    const r = out.get(b.word) || {word:b.word, reading:b.reading, early:[], hiddenAt:0, firstAt:null, fullAt:null, lastAt:null, ramp:0};
    if (b.ruby > 0 && b.first === 0) r.early.push(`${Math.round(f.t)}ms ruby ${b.ruby.toFixed(2)} (${b.state})`);
    if (b.ruby === 0 && r.firstAt === null) r.hiddenAt = f.t;
    if (b.ruby > 0 && r.firstAt === null) r.firstAt = f.t;
    if (b.ruby >= .99 && r.fullAt === null) r.fullAt = f.t;
    if (b.last > 0 && r.lastAt === null) r.lastAt = f.t;
    if (b.ruby > .02 && b.ruby < .98) r.ramp++;
    out.set(b.word, r);
  }
  return [...out.values()];
}

test('furigana fade is opt-in for new and existing settings', () => {
  for (const style of [require('../core/game-style.js'), require('../web/reader/modules/game-style.js')]) {
    assert.equal(style.defaults.rubyFade, 0);
    assert.equal(style.clean({...owner}).rubyFade, 0);
    assert.equal(style.clean({...owner, rubyFade:160}).rubyFade, 160);
  }
});

test('Alt+T text settings can turn the fade on and back off', {skip:!chromium, timeout:45000}, async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const page = await readerPage(browser);
    await page.evaluate(() => {
      const b = window.__megulitChinese;
      window.__megulitMode.set('translation');
      b.galStatus({bound:true, interfaceMode:'translation'});
      b.galLayout({clientX:0, clientY:0, clientWidth:1280, clientHeight:720, readerX:282, readerY:536, readerWidth:998, readerHeight:184});
      b.toggleGalMenu();
    });
    const dialog = page.locator('.megulit-cn-dialog[open]');
    await dialog.locator('.megulit-menu-tabs [data-menu-key="text"]').click({timeout:7000});
    const range = dialog.locator('[data-menu-category="text"] input[type="range"][name="galRubyFade"]');
    await range.waitFor({state:'visible', timeout:5000});
    const speed = dialog.locator('[data-menu-category="text"] input[type="range"][name="galTypewriterSpeed"]');
    const [speedBox, fadeBox] = await Promise.all([speed.boundingBox(), range.boundingBox()]);
    assert.ok(speedBox && fadeBox && fadeBox.y >= speedBox.y + speedBox.height, 'the reading fade follows the typewriter speed');
    assert.equal(await range.inputValue(), '0');
    for (const ms of [160, 0]) {
      await range.evaluate((input, value) => {
        input.value = value;
        input.dispatchEvent(new Event('input', {bubbles:true}));
        input.dispatchEvent(new Event('change', {bubbles:true}));
      }, ms);
      await page.waitForFunction(value => window.__megulitChinese.galPreferences().rubyFade === value &&
        getComputedStyle(document.documentElement).getPropertyValue('--megulit-ruby-fade') === value + 'ms', ms, {timeout:4000});
    }
  } finally { await browser.close(); }
});

test('furigana is immediate by default, with or without the typewriter', {skip:!chromium, timeout:90000}, async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    for (const typewriter of [true, false]) {
      const frames = await sample(browser, {...owner, typewriter});
      const readings = rubies(frames);
      assert.deepEqual(readings.map(r => r.reading), ruby.map(([, reading]) => reading));
      for (const r of readings) {
        assert.notEqual(r.fullAt, null, r.word);
        assert.deepEqual(r.early, [], `${r.word}: default reading shown before its kanji`);
        assert.equal(r.ramp, 0, r.word);
        assert.equal(r.firstAt, r.fullAt, r.word);
      }
      if (!typewriter) assert.ok(frames.find(f => f.chars.some(o => o > 0))?.chars.every(o => o === 1));
    }
  } finally { await browser.close(); }
});

test('furigana fades in with its kanji, typewriter on and off', {skip:!chromium, timeout:120000}, async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const typed = rubies(await sample(browser, {...owner, typewriter:true, rubyFade:160}));
    assert.deepEqual(typed.map(r => r.reading), ruby.map(([, reading]) => reading), 'every reading is drawn');
    for (const r of typed) {
      assert.deepEqual(r.early, [], `${r.word}: reading shown before its kanji`);
      assert.ok(r.fullAt - r.hiddenAt >= 120, `${r.word}: the reading fades in (${Math.round(r.fullAt - r.hiddenAt)} ms from hidden to full)`);
      assert.ok(r.ramp >= 4, `${r.word}: the reading passes through in-between opacities (${r.ramp} frames)`);
      assert.ok(r.fullAt >= r.lastAt, `${r.word}: the reading is not complete before its last kanji is typed`);
    }

    const whole = await sample(browser, {...owner, typewriter:false, rubyFade:160});
    const firstShown = whole.find(f => f.chars.some(o => o > 0));
    assert.ok(firstShown && firstShown.chars.every(o => o < .9), 'with the typewriter off the line does not pop in at full opacity');
    for (const r of rubies(whole)) {
      assert.deepEqual(r.early, [], `${r.word}: reading shown before its kanji (typewriter off)`);
      assert.ok(r.fullAt - r.hiddenAt >= 120, `${r.word}: the reading fades in with the line (${Math.round(r.fullAt - r.hiddenAt)} ms)`);
      assert.ok(r.ramp >= 2, `${r.word}: the reading passes through in-between opacities (${r.ramp} frames)`);
    }
    for (const f of whole) for (const b of f.bases)
      assert.ok(Math.abs(b.ruby - b.first) <= .25, `${b.word} at ${Math.round(f.t)} ms: reading ${b.ruby} and kanji ${b.first} fade together`);

    // 0 turns the fade off: the reading is there as soon as its kanji is.
    const off = rubies(await sample(browser, {...owner, typewriter:true, rubyFade:0}));
    for (const r of off) {
      assert.deepEqual(r.early, [], `${r.word}: reading shown before its kanji after switching the fade off`);
      assert.equal(r.fullAt, r.firstAt, `${r.word}: rubyFade 0 shows the reading at once`);
    }
  } finally { await browser.close(); }
});

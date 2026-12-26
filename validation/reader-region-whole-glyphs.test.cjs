// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 WHITE ALBUM2 (owner: 「现在有的时候文字出来的时候会有一两秒或者更久只显示一半」, screenshot: the top half of 「じゃないって」 in
   「お前だけじゃないって。」 missing). The overlay window paints only inside its Windows region, which the bridge applies some time after
   the page sends it; WebView2 does not repaint a glyph it drew while clipped when the region later grows. The page model below stands
   in for the screen: a glyph's copy on screen is updated only when the glyph is damaged (its opacity changes, or the whole viewport
   is repainted), and then shows the part of it the live region holds. Every shown glyph must be whole on every frame. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
let chromium;
try { ({chromium} = require('./helpers/playwright.cjs')); } catch {}

// The owner's WHITE ALBUM2 reader settings (1280x720 game client).
const owner = {typewriterSpeed:47, furigana:true, japaneseSize:28, translationSize:21, rubyScale:0.442, rubyOffsetX:0, rubyOffsetY:9,
  rubyRowOffsets:'2', lineHeight:-1.25, lineHeightMode:'offset', translationLineHeight:-0.5, japaneseSpacingPx:-2, gap:-14,
  translationWidth:75, shadow:'outline', autoScale:true, translationAutoShrink:true,translationAutoPlace:true, translationBlur:true, x:22, y:74.4, width:78,
  height:27, display:'bilingual', style:'classic', japaneseOutline:true, rubyOutline:true, rubyOutlineWidth:0.45};
const previous = '「離せよ！\nてか、なんで俺だけ残んなきゃなんないの？」';
const line = '「お前だけじゃないって。\nほら、ここにはまだ三人も」';

async function run(page, typewriter) {
  return page.evaluate(async ({owner, typewriter, previous, line}) => {
    const b = window.__megulitChinese, send = window.readerEvent, LATE = 240;
    // Sudachi stand-in: these words with their readings, every other character on its own.
    const words = [['離', 'はな'], ['俺', 'おれ'], ['残', 'のこ'], ['前', 'まえ'], ['三人', 'さんにん']];
    const kata = s => s.replace(/[\u3041-\u3096]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
    b.localTokenize = async text => {
      const out = [];
      for (let i = 0; i < text.length;) {
        const hit = words.find(([word]) => text.startsWith(word, i));
        if (hit) { out.push({surface:hit[0], reading:kata(hit[1]), pos:'名詞', source:'SudachiDict Full'}); i += hit[0].length; continue; }
        const c = text[i++];
        out.push(c === '\n' ? {surface:c, reading:'', pos:'空白'} : {surface:c, reading:/[\u3041-\u30ff]/.test(c) ? kata(c) : '', pos:'助詞', source:'SudachiDict Full'});
      }
      return out;
    };
    // The bridge: a region becomes the window's LATE ms after the page sent it, then it is acknowledged.
    const native = {regions:[]};
    const forward = window.__megulitTranslateRequest;
    window.__megulitTranslateRequest = payload => {
      try {
        const m = JSON.parse(payload);
        if (m.type === 'galHitRegions') setTimeout(() => {
          native.regions = m.regions.filter(r => !r.pass || r.empty); // an empty room is part of the window's shape too (GalWindowBridge.cs)
          if (m.seq) send({type:'regionShown', seq:m.seq});
        }, LATE);
      } catch {}
      return forward(payload);
    };
    window.__megulitMode.set('translation');
    send({bound:true, regionAck:true});
    b.galLayout({clientX:0, clientY:0, clientWidth:1280, clientHeight:720, readerX:282, readerY:536, readerWidth:998, readerHeight:194});
    b.galStatus?.({bound:true, interfaceMode:'translation', dialogVisible:true, hookActive:true});
    b.applyGalPreferences({...owner, typewriter}, {persist:false});
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const source = (text, sequence) => send({hookActive:true, hookSource:text, hookSequence:sequence, hookSourceOrigin:'live'});
    source(previous, 1);
    await new Promise(resolve => setTimeout(resolve, 900));
    const scale = devicePixelRatio || 1;
    const covered = rect => {
      let inside = 0, all = 0;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const x = (rect.left + (i + .5) * rect.width / 5) * scale, y = (rect.top + (j + .5) * rect.height / 5) * scale;
        all++; if (native.regions.some(r => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)) inside++;
      }
      return inside / all;
    };
    const screen = new Map(), half = new Map();
    let last = new Map();
    source(line, 2);
    const readings = () => [...document.querySelectorAll('.megulit-hook-reader .megulit-ruby-base')].map(n => n.dataset.megulitReading);
    const start = performance.now();
    while (performance.now() - start < 1400) {
      await frame();
      const t = Math.round(performance.now() - start), repainted = !!document.querySelector('[data-megulit-repaint]');
      const opacity = new Map();
      for (const token of document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')) {
        if (!token.textContent.trim()) continue;
        const o = Number(getComputedStyle(token).opacity);
        opacity.set(token, o);
        if (repainted || !last.has(token) || last.get(token) !== o) screen.set(token, o > 0 ? covered(token.getBoundingClientRect()) : 0);
        const shown = screen.get(token);
        if (shown > 0 && shown < 1 && !half.has(token)) half.set(token, `${token.textContent} ${Math.round(shown * 100)}% at ${t}ms`);
      }
      last = opacity;
    }
    const tokens = [...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].filter(token => token.textContent.trim());
    return {text:tokens.map(token => token.textContent).join(''), readings:readings(), half:[...half.values()],
      whole:tokens.every(token => screen.get(token) === 1 && Number(getComputedStyle(token).opacity) === 1)};
  }, {owner, typewriter, previous, line});
}

// Move a pending line while the native reply is in flight. An old reply must
// not authorize the new position. A bridge without regionAck never holds text.
async function moveWhileWaiting(page) {
  return page.evaluate(async () => {
    const reports = [], send = window.readerEvent, type = window.MeguLitTypewriter;
    const frames = async () => { for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r)); };
    const sentence = document.createElement('div');
    sentence.className = 'sentence-text';
    sentence.style.cssText = 'position:fixed;left:160px;top:105px;font-size:30px';
    sentence.innerHTML = '<span class="char-token">字</span><br><span class="char-token">形</span>';
    document.body.append(sentence);
    const nodes = [...sentence.querySelectorAll('.char-token')];
    const hidden = () => nodes.every(n => getComputedStyle(n).opacity === '0');
    const visible = () => nodes.every(n => getComputedStyle(n).opacity === '1');
    window.__megulitTranslateRequest = payload => {
      const m = JSON.parse(payload);
      if (m.type === 'galHitRegions' && m.seq) reports.push(m.seq);
    };
    type.reveal(sentence, nodes, {instant:true});
    await frames();
    const first = reports.at(-1), start = hidden();
    sentence.style.left = '610px';
    window.__megulitHitRegionsRefresh(true);
    await frames();
    const last = reports.at(-1);
    send({type:'regionShown', seq:first});
    await frames();
    const stale = hidden();
    send({type:'regionShown', seq:last});
    await frames();
    const ready = visible();
    send({regionAck:false});
    sentence.style.left = '315px';
    type.reveal(sentence, nodes, {instant:true});
    return {start, moved:last>first, stale, ready, legacy:visible()};
  });
}

test('a new line that reaches past the previous window region never shows half glyphs', {skip:!chromium, timeout:90000}, async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const results = {};
    let moved;
    for (const typewriter of [true, false]) {
      const page = await browser.newPage({viewport:{width:1280, height:720}, deviceScaleFactor:typewriter ? 1 : 1.25});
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
      results[typewriter ? 'typewriter on' : 'typewriter off'] = await run(page, typewriter);
      if (!typewriter) moved = await moveWhileWaiting(page);
      await page.close();
    }
    const text = line.replace(/\n/g, '');
    assert.deepEqual(Object.fromEntries(Object.entries(results).map(([k, r]) => [k, r.half])), {'typewriter on':[], 'typewriter off':[]},
      'glyphs shown cut by the window region');
    for (const [label, r] of Object.entries(results)) {
      assert.equal(r.text, text, label);
      assert.deepEqual(r.readings, ['まえ', 'さんにん'], `${label}: the line carries its readings`);
      assert.ok(r.whole, `${label}: the whole line ends up on screen`);
    }
    assert.deepEqual(moved, {start:true, moved:true, stale:true, ready:true, legacy:true});
  } finally { await browser.close(); }
});

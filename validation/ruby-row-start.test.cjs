// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A row of the dialogue band that starts with a kanji keeps that kanji's reading in full (嗤 or 穏 at a row start lost
   theirs: the band's left edge is the first glyph's left edge, and a reading wider than its kanji always crossed it). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {findBrowser, launch} = require('../services/cardinal/cdp.cjs');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

const web = path.join(__dirname, '..', 'web');

async function openReader(t) {
  const browser = await launch({viewport:{width:1920,height:1080}});
  t.after(() => browser.close());
  const {page} = browser;
  const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.woff2':'font/woff2','.json':'application/json'};
  page.route(url => {
    const u = new URL(url);
    const file = path.join(web, decodeURIComponent(u.pathname));
    if (u.host !== 'tauri.localhost' || !file.startsWith(web + path.sep)) return 'abort';
    const exists = fs.existsSync(file) && fs.statSync(file).isFile();
    return {status:exists || path.basename(file) === 'local-font.js' ? 200 : 404,
      body:exists ? fs.readFileSync(file) : '', headers:{'content-type':types[path.extname(file)] || 'application/octet-stream'}};
  });
  await page.addInitScript(() => {
    const callbacks = [];
    window.__TAURI_INTERNALS__ = {
      transformCallback:fn => callbacks.push(fn) - 1,
      invoke:async (cmd, args) => {
        if (cmd === 'plugin:event|listen' && args.event === 'reader-event')
          window.sendReader = payload => callbacks[args.handler]({payload});
        if (args?.request?.action === 'home') return {games:[], preferences:{}};
        if (args?.request?.action === 'reader_bootstrap') return {engines:[], native:{}};
        return {replies:[]};
      }
    };
  });
  await openAppPage(page, 'reader', 'http://tauri.localhost/reader/index.html');
  return page;
}

// オルフレール (Orfre), lines from the cold test record (validation/fixtures/cardinal/orfre-screen-20261126.json).
const lines = [
  {jp:'嗤いながら去っていく盗賊のひとりの胸元で…何かがぎらりと輝いた。', dict:{嗤:'わら',去:'さ',盗賊:'とうぞく',胸元:'むなもと',何:'なに',輝:'かがや'}},
  {jp:'穏やかで平和だった村のそこかしこに転がる骸と、燃え盛る炎。', dict:{穏:'おだ',平和:'へいわ',村:'むら',転:'ころ',骸:'むくろ',燃:'も',盛:'さか',炎:'ほのお'}}
];

async function show(page, sequence, {jp, dict}) {
  const area = {client:[1280,720],x:140,y:560,w:1000,h:140};
  const profile = profileFor({exe:'fixture.exe',officialGame:{placement:{dialogueArea:area}}});
  await page.evaluate(({profile,jp,dict,sequence}) => {
    const b = window.__megulitChinese;
    b.localTokenize = async () => [];
    window.__megulitMode.set('translation');
    window.sendReader({gameProfile:profile});
    b.galLayout({clientX:0,clientY:0,clientWidth:1920,clientHeight:1080,readerX:324,readerY:798,readerWidth:1152,readerHeight:225,surfaceWidth:1920,surfaceHeight:1080});
    b.galStatus({bound:true,interfaceMode:'translation',hookActive:true,dialogVisible:true});
    b.applyGalPreferences({typewriter:false,display:'bilingual',translationInline:false,furigana:true,autoScale:true,
      japaneseSize:30,translationSize:24,width:60,lineHeight:null,sizeSource:''},{persist:false});
    window.sendReader({type:'textPlaceMode',on:true,game:profile.gameKey});
    window.sendReader({hookSource:jp,hookRubyDict:dict,hookSequence:sequence,hookSourceOrigin:'live',hookActive:true});
  },{profile,jp,dict,sequence});
  await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
  await page.evaluate(() => window.__megulitChinese.prepareRuby(document.querySelector('.megulit-hook-reader .sentence-text')));
  return page.evaluate(async () => {
    await document.fonts.ready;
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    const win = document.querySelector('.megulit-hook-reader'), band = win.getBoundingClientRect();
    const bases = [...win.querySelectorAll('.sentence-text .megulit-ruby-base')];
    return {band:win.classList.contains('megulit-dialogue-band'), left:band.left, bases:bases.map(node => {
      const glyph = node.firstElementChild.getBoundingClientRect(), reading = node.getAttribute('data-megulit-reading');
      let ink = null;
      if (reading) {
        // The reading's painted box (::before), clipped by every ancestor that clips.
        const style = getComputedStyle(node, '::before'), r = node.getBoundingClientRect(), m = new DOMMatrixReadOnly(style.transform);
        const left = r.left + parseFloat(style.left) + m.e, top = r.top + parseFloat(style.top) + m.f;
        ink = {left, right:left + parseFloat(style.width), top, bottom:top + parseFloat(style.height)};
        for (let el = node.parentElement; el; el = el.parentElement) {
          const s = getComputedStyle(el), c = el.getBoundingClientRect();
          if (s.overflowX !== 'visible' || s.clipPath !== 'none') { ink.left = Math.max(ink.left, c.left); ink.right = Math.min(ink.right, c.right); }
        }
        ink.width = parseFloat(style.width);
      }
      return {word:node.textContent, reading, glyph:{left:glyph.left, top:glyph.top}, ink};
    })};
  });
}

test('a row that starts with a kanji keeps its whole reading', {skip:!findBrowser()}, async t => {
  const page = await openReader(t);
  let sequence = 0;
  for (const line of lines) {
    const r = await show(page, ++sequence, line);
    t.diagnostic(JSON.stringify(r));
    assert.ok(r.band, 'drawn in the game\'s dialogue area');
    const rows = new Map();
    for (const base of r.bases) { const top = Math.round(base.glyph.top); if (!rows.has(top)) rows.set(top, base); }
    const starts = [...rows.values()].filter(base => Math.abs(base.glyph.left - r.left) < 2);
    assert.ok(starts.length, 'a row starts with a kanji '+JSON.stringify(r.bases.map(b => [b.word, b.glyph])));
    for (const base of starts) {
      assert.equal(base.reading, line.dict[base.word], base.word+': its reading is drawn');
      assert.ok(base.ink.right - base.ink.left >= base.ink.width - .5 && base.ink.left >= 0, base.word+': the whole reading is on screen '+JSON.stringify(base.ink));
    }
    for (const base of r.bases) assert.equal(base.reading, line.dict[base.word], base.word+': every reading of the line stays');
  }
});

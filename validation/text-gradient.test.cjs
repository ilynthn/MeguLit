// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { findBrowser, launch } = require('../services/cardinal/cdp.cjs');
const { startWeb } = require('./library-views-perf.cjs');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');

const settings = {
  textColor:'#ffffff', readTextColor:'#fffaf2', colorSource:'user', typewriter:false,
  textGradient:true, textGradientTop:'#fffaf2', textGradientBottom:'#83bdff', textGradientStart:63,
  readTextGradient:true, readTextGradientTop:'#b0e2ff', readTextGradientBottom:'#407bce', readTextGradientStart:36,
  japaneseOutlineColor:'#211728', rubyOutlineColor:'#211728', chineseOutlineColor:'#211728'
};

async function capture(page, name, selector) {
  const dir = process.env.MEGULIT_GRADIENT_SHOTS;
  if (!dir) return;
  const clip = await page.evaluate(async selector => {
    const target = document.querySelector(selector);
    await Promise.all(target.getAnimations({subtree:true}).filter(a => a instanceof CSSTransition).map(a => a.finished));
    const {x,y,width,height} = target.getBoundingClientRect();
    return {x,y,width,height,scale:1};
  }, selector);
  const {data} = await page.c.send('Page.captureScreenshot', {format:'png',clip});
  fs.mkdirSync(dir, {recursive:true});
  fs.writeFileSync(path.join(dir, name+'.png'), Buffer.from(data,'base64'));
}

function sample(reader) {
  const root = document.querySelector(reader ? '.megulit-hook-reader .sentence-text' : '.sp-ja');
  const base = root.querySelector(reader ? '[data-megulit-reading]' : 'ruby');
  const ruby = reader ? getComputedStyle(base,'::before') : getComputedStyle(base.querySelector('rt'));
  const glyph = node => {
    const s = getComputedStyle(node);
    return {fill:s.webkitTextFillColor, image:s.backgroundImage, clip:s.backgroundClip, filter:s.filter};
  };
  return {ruby:ruby.webkitTextFillColor, lineFilter:getComputedStyle(root).filter,
    plain:glyph(root.querySelector(reader ? '.char-token' : 'span.sp-c')),
    kanji:glyph(base.querySelector('span') || base)};
}

function checkGradient(result, read) {
  assert.equal(result.lineFilter, 'none', 'the Japanese outline must not cover ruby');
  for (const glyph of [result.plain, result.kanji]) {
    assert.equal(glyph.clip, 'text');
    assert.notEqual(glyph.filter, 'none');
    assert.equal(glyph.fill, 'rgba(0, 0, 0, 0)');
    assert.match(glyph.image, read ? /linear-gradient\(rgb\(176, 226, 255\) 36%, rgb\(64, 123, 206\)/ :
      /linear-gradient\(rgb\(255, 250, 242\) 63%, rgb\(131, 189, 255\)/);
  }
}

test('Japanese text gradients and furigana in Settings and the reader', {skip:!findBrowser()}, async t => {
  const web = await startWeb(), url = 'http://127.0.0.1:'+web.address().port;
  t.after(() => web.close());
  const browser = await launch({viewport:{width:1040,height:1240}});
  t.after(() => browser.close());
  const {page} = browser;
  const sheets = fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8').match(/<link rel="stylesheet"[^>]*>/g);
  page.route(request => request === url+'/' ? {headers:{'Content-Type':'text/html; charset=utf-8'},body:
    `<!doctype html><html data-theme="dark"><head>${sheets.join('')}<script src="reader/modules/game-style.js"></script></head>
    <body><form id="advanced-settings-form"><div class="settings-section-title"></div>
    <input type="checkbox" name="textGradient"><input type="checkbox" name="readTextGradient"></form></body></html>`} :
    request.startsWith(url+'/') ? null : 'abort');
  await page.goto(url+'/');
  await page.evaluate(async values => {
    const {mountSettingsPreview} = await import('/settings-preview.js');
    mountSettingsPreview({content:document, section:'text', values, locale:'zh'});
  }, settings);
  const preview = async button => {
    await page.evaluate(async selector => {
      if (selector) document.querySelector(selector).click();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await document.fonts.ready;
    },button);
    return page.evaluate(sample,false);
  };
  const off = await preview();
  const unread = await preview('[name=textGradient]');
  await capture(page,'unread','.sp-preview');
  await preview('[name=readTextGradient]');
  const read = await preview('button[data-read="1"]');
  await capture(page,'read','.sp-preview');
  await preview('button[data-read="0"]');
  const restored = await preview('[name=textGradient]');
  await t.test('gradients off keep solid glyphs and ruby', () => {
    assert.deepEqual(restored,off);
    assert.equal(off.ruby,'rgb(255, 255, 255)');
    for (const glyph of [off.plain,off.kanji]) {
      assert.equal(glyph.fill,off.ruby);
      assert.equal(glyph.image,'none');
    }
  });
  await t.test('ruby keeps the solid colour for each state', () => {
    assert.equal(unread.ruby,'rgb(255, 255, 255)');
    assert.equal(read.ruby,'rgb(255, 250, 242)');
  });
  await t.test('unread glyphs start at 63%', () => checkGradient(unread,false));
  await t.test('read glyphs start at 36%', () => checkGradient(read,true));

  await page.addInitScript(() => {
    window.__TAURI_INTERNALS__ = {transformCallback:()=>1,invoke:async (cmd,args) => {
      if (cmd !== 'service') return null;
      if (args.request.action === 'home') return {preferences:{language:'zh',themeMode:'dark'},games:[]};
      if (args.request.action === 'reader_bootstrap') return {engines:[],native:{}};
      return {replies:[]};
    }};
  });
  await openAppPage(page,'reader',url+'/reader/index.html');
  await page.evaluate(async values => {
    const b = window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({clientX:0,clientY:0,clientWidth:1040,clientHeight:1240,readerX:40,readerY:620,readerWidth:960,readerHeight:200});
    b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
    b.applyGalPreferences({...values,autoScale:false,display:'japanese'},{persist:false});
    b.localTokenize = async () => [];
    b.galStatus({hookActive:true,hookSequence:1,hookSourceOrigin:'live',hookSourceRead:false,
      hookSource:'「星の光を頼りに旅を続けよう」',hookRubyDict:{星:'ほし',光:'ひかり',頼:'たよ',旅:'たび',続:'つづ'}});
    const sentence = document.querySelector('.megulit-hook-reader .sentence-text');
    await document.fonts.ready;
    await b.prepareRuby(sentence);
  },settings);
  await page.waitForFunction(() => document.querySelector('.megulit-hook-reader [data-megulit-reading]'));
  const live = await page.evaluate(sample,true);
  await page.evaluate(() => window.__megulitChinese.galStatus({hookSourceRead:true}));
  const seen = await page.evaluate(sample,true);
  await capture(page,'reader','.megulit-hook-reader');
  await t.test('reader switches colours on the same annotated line', () => {
    checkGradient(live,false);
    checkGradient(seen,true);
    assert.equal(live.ruby,'rgb(255, 255, 255)');
    assert.equal(seen.ruby,'rgb(255, 250, 242)');
  });
});

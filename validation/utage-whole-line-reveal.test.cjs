// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {profileFor} = require('../core/profiles/index.cjs');
const {findBrowser, launch} = require('../services/cardinal/cdp.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');

test('a complete Utage text box is painted whole on its first frame', {skip:!findBrowser()}, async t => {
  const web = await startWeb({call(){}});
  t.after(() => new Promise(resolve => web.close(resolve)));
  const browser = await launch({viewport:{width:1280, height:720}});
  t.after(() => browser.close());
  const {page} = browser;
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
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  await page.evaluate(() => {
    const b = window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galLayout({readerX:160,readerY:460,readerWidth:960,readerHeight:200,clientX:0,clientY:0,clientWidth:1280,clientHeight:720});
    b.galStatus({bound:true, interfaceMode:'translation', dialogVisible:true, hookActive:true});
    b.applyGalPreferences({typewriter:true,typewriterSpeed:35,furigana:false}, {persist:false});
  });
  const ordinary = profileFor({engine:'unity'});
  const train = profileFor({engine:'unity',exeSha256:'515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9'});
  const sample = (profile, source, sequence) => page.evaluate(async ({profile,source,sequence}) => {
    window.sendReader({gameProfile:profile});
    window.sendReader({hookSource:source, hookSequence:sequence, hookSourceOrigin:'live', hookActive:true});
    const sentence = document.querySelector('.megulit-hook-reader .sentence-text');
    const painted = () => [...sentence.querySelectorAll('.char-token')]
      .filter(token => Number(getComputedStyle(token).opacity) > 0 && getComputedStyle(token).visibility === 'visible')
      .map(token => token.textContent).join('');
    await new Promise(requestAnimationFrame);
    const first = painted();
    await new Promise(resolve => setTimeout(resolve, 200));
    return {first, later:painted()};
  }, {profile,source,sequence});

  const regular = '灯りの向こうに駅が見えた。';
  const typing = await sample(ordinary, regular, 49);
  assert.ok(typing.first.length < regular.length && typing.later.length > typing.first.length, 'another Unity game still types at the selected speed');
  const line = '窓の外を見ると、\n旅の仲間もまぶしい星に目を向けた。';
  const shown = await sample(train, line, 50);
  if (process.env.MEGULIT_REVEAL_SHOT) {
    const {data} = await page.c.send('Page.captureScreenshot', {format:'png',clip:{x:80,y:435,width:1120,height:245,scale:1}});
    require('node:fs').writeFileSync(process.env.MEGULIT_REVEAL_SHOT, Buffer.from(data,'base64'));
  }
  assert.deepEqual(shown, {first:line,later:line}, 'the two authored rows arrive in the same paint');
  const short = '星だ。';
  assert.equal((await sample(train, short, 51)).first, short);
});

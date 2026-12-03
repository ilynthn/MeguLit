// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {findBrowser, launch} = require('../services/cardinal/cdp.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {replay} = require('./helpers/hook-replay.cjs');
const {startWeb} = require('./library-views-perf.cjs');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');

test('Utage paints a revisited page in its read colour, and the next new page in its unread colour',
  {skip:!findBrowser()}, async t => {
    const train = profileFor({engine:'utage',exeSha256:'515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9'});
    const line = '駅に着いた。', next = '列車の扉が開いた。';
    const code = 'EXHMXF2@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY';
    const source = (t, text, meta) => ({t, m:{type:'hookSource', text:text+'\n', sourceName:'Text', sourceCode:code, ...meta}});
    // Both message windows in the Simplified Chinese release use Utage's Change mode and this read ink.
    const {events} = replay([
      source(1000,line,{hookSourceRead:false}), source(4400,next,{}),
      source(7900,line,{hookSourceRead:true,hookReadColor:'#94c6ec'}), source(11500,next,{}), source(15000,line,{hookSourceRead:false})
    ], {profile:train, model:[{records:[{index:0,kind:'narration',text:line},{index:1,kind:'narration',text:next}]}]});
    const lines = events.filter(m => typeof m.hookSource === 'string' && m.hookSource);
    assert.deepEqual(lines.map(m => m.hookSource), [line,next,line,next,line]);

    const web = await startWeb({call(){}});
    t.after(() => new Promise(resolve => web.close(resolve)));
    const browser = await launch({viewport:{width:1280,height:720}});
    t.after(() => browser.close());
    const {page} = browser;
    await page.addInitScript(() => {
      window.__TAURI_INTERNALS__ = {
        transformCallback:() => 1,
        invoke:async (command,args) => {
          if (args?.request?.action==='home') return {games:[],preferences:{}};
          if (args?.request?.action==='reader_bootstrap') return {engines:[],native:{}};
          return {replies:[]};
        }
      };
    });
    await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
    await page.evaluate(() => {
      const b=window.__megulitChinese;
      window.__megulitMode.set('translation');
      b.galLayout({readerX:160,readerY:455,readerWidth:960,readerHeight:200,clientX:0,clientY:0,clientWidth:1280,clientHeight:720});
      b.galStatus({bound:true,hookActive:true,dialogVisible:true});
      document.body.classList.add('megulit-gal-bound');
      b.applyGalPreferences({typewriter:false,autoGameStyle:true,textColor:'#ffffff',readTextColor:'',textGradient:false,readTextGradient:false},{persist:false});
    });
    const glyph = m => page.evaluate(async msg => {
      window.__megulitChinese.galStatus(msg);
      await new Promise(requestAnimationFrame);
      const node=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token');
      return {text:node.textContent, fill:getComputedStyle(node).webkitTextFillColor};
    },m);
    const fresh = await glyph(lines[0]);
    await glyph(lines[1]);
    const seen = await glyph(lines[2]);
    if (process.env.MEGULIT_READ_SHOT) {
      const {data} = await page.c.send('Page.captureScreenshot',{format:'png',clip:{x:80,y:425,width:1120,height:245,scale:1}});
      require('node:fs').writeFileSync(process.env.MEGULIT_READ_SHOT,Buffer.from(data,'base64'));
    }
    assert.equal(fresh.text,seen.text);
    assert.notEqual(seen.fill,fresh.fill,'the same Japanese glyph changes colour on a previously read game page');
    assert.equal(seen.fill,'rgb(148, 198, 236)');
    assert.equal((await glyph(lines[3])).fill,fresh.fill);
    assert.equal((await glyph(lines[4])).fill,fresh.fill);

    // The existing saved read colour takes precedence over the window's palette.
    await page.evaluate(() => window.__megulitChinese.applyGalPreferences({readTextColor:'#87cefa'},{persist:false}));
    const speaker = {hookSpeaker:'白',hookUseSpeakerColors:true,hookSourceColors:[{start:0,end:line.length,color:'#df88ff'}]};
    assert.equal((await glyph({...lines[0],...speaker,hookSequence:10})).fill,'rgb(223, 136, 255)');
    assert.equal((await glyph({...lines[2],...speaker,hookSequence:11})).fill,'rgb(135, 206, 250)');
    assert.equal((await glyph({...lines[3],hookSequence:12})).fill,fresh.fill,'a missing engine verdict cannot inherit the saved read ink');
  });

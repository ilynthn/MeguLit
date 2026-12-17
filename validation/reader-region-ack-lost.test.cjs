// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 (performance session, real interaction.js + typewriter.js in headless Edge): the reader shows a glyph only once the
   window region that holds it is on the window (the bridge's regionShown reply for the report's seq). One lost reply, or one report
   that never reached the bridge, held the line for good: the waiting region was never armed again, the next report of the same
   geometry was deduplicated and never sent, and nothing on the way said the message was lost. 90 frames, a visibilitychange and a
   resize to the same size later the line was still at opacity 0; the user saw the reader stop showing text until a restart.
   The page below runs the real reader with a bridge stand-in that answers every numbered report once it is applied, except while
   it is told to lose them (the answers of one moment, or the reports themselves). The text still waits for a real reply (no time-out shows it): what is checked is that the next report or
   re-apply asks again and the reply comes. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
let chromium;
try { ({chromium} = require('./helpers/playwright.cjs')); } catch {}

async function scenarios(page) {
  return page.evaluate(async () => {
    const send = window.readerEvent, type = window.MeguLitTypewriter, bridge = window.__bridge;
    const frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
    window.__megulitMode.set('translation');
    send({bound:true, regionAck:true});
    window.__megulitChinese.galLayout({clientX:0, clientY:0, clientWidth:1280, clientHeight:720, readerX:200, readerY:500, readerWidth:880, readerHeight:200});
    window.__megulitChinese.galStatus?.({bound:true, interfaceMode:'translation', dialogVisible:true});
    await frames(10);
    const out = {};
    let top = 80;
    async function run(name, lose, again) {
      const sentence = document.createElement('div');
      sentence.className = 'sentence-text';
      sentence.style.cssText = `position:fixed;left:160px;top:${top}px;font-size:30px`;
      top += 120;
      sentence.innerHTML = '<span class="char-token">字</span><span class="char-token">形</span>';
      document.body.append(sentence);
      let nodes = [...sentence.querySelectorAll('.char-token')];
      const shown = () => nodes.every(n => getComputedStyle(n).opacity === '1');
      Object.assign(bridge, lose);
      type.reveal(sentence, nodes, {instant:true});
      await frames(30);
      const held = !shown();
      // the moment is over: from now on the bridge answers every report it gets
      bridge.drop = 0; bridge.fail = 0;
      const swap = await again(sentence);
      if (swap) nodes = swap;
      await frames(30);
      out[name] = {held, shown:shown()};
      sentence.remove();
      await frames(5);
    }
    // the replies of that moment are lost, then the page is resized to the same size (WebView2 resizes the surface on a DPI or monitor change)
    await run('lost reply, same-size resize', {drop:Infinity}, async () => { dispatchEvent(new Event('resize')); });
    // the replies lost, then the reader becomes visible again (minimised and restored, another desktop)
    await run('lost reply, visibilitychange', {drop:Infinity}, async () => { document.dispatchEvent(new Event('visibilitychange')); });
    // the replies lost, then the next line comes in the same place with the same size
    await run('lost reply, next line same geometry', {drop:Infinity}, async sentence => {
      sentence.innerHTML = '<span class="char-token">文</span><span class="char-token">章</span>';
      const nodes = [...sentence.querySelectorAll('.char-token')];
      type.reveal(sentence, nodes, {instant:true});
      return nodes;
    });
    // the reports of that moment never reached the bridge (the service call failed), and nothing else happens on the page
    await run('report not delivered', {fail:Infinity}, async () => {});
    // #2549 review: nothing is lost, but the bridge answers 15 frames late (a region it applies on its next tick) while something
    // else on the page changes every frame. Every change reports again; the reply to an earlier report still covers the line.
    {
      const busy = document.createElement('div'), sentence = document.createElement('div');
      busy.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px';
      sentence.className = 'sentence-text';
      sentence.style.cssText = `position:fixed;left:160px;top:${top}px;font-size:30px`;
      sentence.innerHTML = '<span class="char-token">字</span><span class="char-token">形</span>';
      document.body.append(busy, sentence);
      const nodes = [...sentence.querySelectorAll('.char-token')];
      bridge.lag = 15;
      type.reveal(sentence, nodes, {instant:true});
      for (let i = 0; i < 90; i++) { busy.style.opacity = String(i % 2 ? .5 : .6); await frames(1); }
      out.busy = nodes.every(n => getComputedStyle(n).opacity === '1');
      bridge.lag = 0; busy.remove(); sentence.remove();
    }
    return out;
  });
}

test('a lost region confirmation never keeps the reader from showing text', {skip:!chromium, timeout:90000}, async () => {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1280, height:720}});
    await page.route('http://reader.test/**', route => {
      const asset = path.join(__dirname, '../web', new URL(route.request().url()).pathname);
      return fs.existsSync(asset) ? route.fulfill({path:asset}) : route.fulfill({status:404});
    });
    await page.addInitScript(() => {
      let handler;
      // The bridge stand-in: a numbered report is applied and answered (regionShown) a moment later. While drop is set its answers
      // are lost on the way; while fail is set the service call of a numbered report fails (services/reader.cjs never sees it).
      // While lag is set it answers that many frames late.
      const bridge = window.__bridge = {drop:0, fail:0, lag:0};
      window.__TAURI_INTERNALS__ = {
        transformCallback(fn) { handler = fn; return 1; },
        async invoke(cmd, args) {
          if (args?.event === 'reader-event') { const listener = handler; window.readerEvent = m => listener({payload:m}); }
          const request = args?.request || {};
          switch (request.action) {
            case 'home': return {preferences:{language:'zh', themeMode:'dark'}, games:[]};
            case 'reader_bootstrap': return {engines:[], native:{}};
            case 'reader_message': {
              const m = request.message;
              if (m?.type === 'galHitRegions') {
                if (m.seq && bridge.fail > 0) { bridge.fail--; throw new Error('SERVICE_DISCONNECTED'); }
                if (m.seq) { if (bridge.drop > 0) bridge.drop--; else if (bridge.lag) { let n = bridge.lag; const step = () => --n > 0 ? requestAnimationFrame(step) : window.readerEvent({type:'regionShown', seq:m.seq}); requestAnimationFrame(step); } else setTimeout(() => window.readerEvent({type:'regionShown', seq:m.seq}), 20); }
              }
              return {replies:[]};
            }
            default: return {};
          }
        }
      };
    });
    await openAppPage(page, 'reader', 'http://reader.test/reader/index.html');
    const {busy, ...result} = await scenarios(page);
    await page.close();
    for (const [name, r] of Object.entries(result)) assert.equal(r.held, true, `${name}: the line waits while its region is unconfirmed: ${JSON.stringify(r)}`);
    assert.deepEqual(Object.fromEntries(Object.entries(result).map(([name, r]) => [name, r.shown])), {
      'lost reply, same-size resize':true,
      'lost reply, visibilitychange':true,
      'lost reply, next line same geometry':true,
      'report not delivered':true,
    }, 'the line shows once its region is asked for again and confirmed');
    assert.equal(busy, true, 'late replies while the page keeps changing: the line shows once the reply to a report covering it comes');
  } finally { await browser.close(); }
});

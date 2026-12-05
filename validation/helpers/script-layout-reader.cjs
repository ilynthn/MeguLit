// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {launch} = require('../../services/cardinal/cdp.cjs');
const {startWeb} = require('../library-views-perf.cjs');
const {openAppPage} = require('./edge-page-ready.cjs');

// Replay the same host status that the game sends. Return the visible Japanese box in CSS pixels.
module.exports = async function boxes(events, screenshot, translations) {
  const web = await startWeb({call() {}});
  let browser;
  try {
    browser = await launch({viewport:{width:1280,height:720}});
    const {page} = browser;
    await page.addInitScript(() => {
      window.__TAURI_INTERNALS__ = {transformCallback:()=>1,invoke:async (_,args) => {
        if (args?.request?.action === 'reader_bootstrap') return {engines:[],native:{}};
        return {preferences:{language:'zh'},games:[],replies:[]};
      }};
    });
    await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
    await page.evaluate(() => {
      const b = window.__megulitChinese;
      window.__megulitMode.set('translation');
      b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:100,readerY:510,readerWidth:860,readerHeight:160,workBottom:720});
      b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
      b.applyGalPreferences({furigana:false,typewriter:false,autoScale:false},{persist:false});
      b.textPlaceMode({on:true});
    });
    const boxes = [];
    for (const event of events) {
      await page.evaluate(m=>window.__megulitChinese.galStatus(m),event);
      await page.waitForFunction(text=>document.querySelector('.megulit-hook-reader .sentence-text')?.textContent.includes(window.__megulitChinese.splitDialogue(text).text),event.hookSource);
      const translated = translations?.[boxes.length];
      if (translated) {
        await page.evaluate(([ja,zh]) => window.__megulitChinese.deliverBackfill(ja,zh,'better',{source:'patch',target:'zh'}),[event.hookSource,translated]);
        await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh,translated);
      }
      boxes.push(await page.evaluate(async translated => {
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const win = document.querySelector('.megulit-hook-reader');
        await Promise.all(win.getAnimations().map(a=>a.finished.catch(()=>{})));
        const rect = win.getBoundingClientRect();
        const css = getComputedStyle(win.querySelector('.sentence-text'));
        if (translated) {
          function ink(selector) {
            const range = document.createRange();
            range.selectNodeContents(win.querySelector(selector));
            const {left,right,top,bottom} = range.getBoundingClientRect();
            return {left,right,top,bottom};
          }
          return {x:Math.round(rect.left),ja:ink('.sentence-text'),zh:ink('.megulit-cn-output')};
        }
        return {x:Math.round(rect.left),y:Math.round(rect.top),w:Math.round(rect.width),size:parseFloat(css.fontSize),step:parseFloat(css.lineHeight),align:css.textAlign};
      }, translated));
      if (screenshot && boxes.length===2) {
        const {data}=await page.c.send('Page.captureScreenshot',{format:'png'});
        require('node:fs').writeFileSync(screenshot,Buffer.from(data,'base64'));
      }
    }
    return boxes;
  } finally {
    await browser?.close();
    await new Promise(r=>web.close(r));
  }
};

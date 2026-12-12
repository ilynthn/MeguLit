// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {launch} = require('../../services/cardinal/cdp.cjs');
const {startWeb} = require('../library-views-perf.cjs');
const {openAppPage} = require('./edge-page-ready.cjs');

// Replay the same host status that the game sends. Return the visible Japanese box in CSS pixels.
// With translations (one per event, the patch's line), the page's host answers the way services/reader.cjs does for a
// Chinese-patched game: the line is offered when it arrives (hookPatchTranslation -> deliverBackfill), the page's own
// request for the line on screen is answered from that cache (deliver), and so is its guard (translateGuard). An offer
// that reaches the page before its translation row belongs to the new line is cleared when that row starts; the answer
// to the page's request is what fills it, in the app as here.
module.exports = async function boxes(events, screenshot, translations) {
  const web = await startWeb({call() {}});
  let browser;
  try {
    browser = await launch({viewport:{width:1280,height:720}});
    const {page} = browser;
    await page.addInitScript(() => {
      window.__TAURI_INTERNALS__ = {transformCallback:fn=>(window.__callbacks??=[]).push(fn),invoke:async (_,args) => {
        if(args?.event==='reader-event')window.__readerEvent=window.__callbacks[args.handler-1];
        if (args?.request?.action === 'reader_bootstrap') return {engines:[],native:{}};
        const message = args?.request?.action === 'reader_message' ? args.request.message : null;
        const patch = message && typeof message.text === 'string' ? window.__patchLines?.[message.text] : '';
        const replies = !patch ? [] : Number.isSafeInteger(message.id) ? [{method:'deliver',args:[message.id,patch,false,'',{target:'zh',source:'patch'}]}] :
          message.type === 'translateGuard' ? [{method:'deliverBackfill',args:[message.text,patch,'guard',{target:'zh',source:'patch'}]}] : [];
        return {preferences:{language:'zh'},games:[],replies};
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
    if (translations) await page.evaluate(lines=>{window.__patchLines=lines;},Object.fromEntries(events.map((event,i)=>[event.hookSource,translations[i]])));
    for (const event of events) {
      await page.evaluate(m=>{
        if(m.gameProfile)window.__readerEvent({payload:{gameProfile:m.gameProfile}});
        window.__megulitChinese.galStatus(m);
      },event);
      await page.waitForFunction(text=>document.querySelector('.megulit-hook-reader .sentence-text')?.textContent.includes(window.__megulitChinese.splitDialogue(text).text),event.hookSource);
      const translated = translations?.[boxes.length];
      if (translated) {
        await page.evaluate(([ja,zh]) => window.__megulitChinese.deliverBackfill(ja,zh,'patch',{target:'zh'}),[event.hookSource,translated]);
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

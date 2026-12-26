// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');
const web = path.resolve(__dirname, '../../web');

/* Run the shipped reader, including its IPC adapter and event dispatcher.
   The native bridge is the only substitute. All other network calls are blocked. */
async function openReader(t, respond, locale = 'zh') {
  let chromium;
  try { ({chromium} = require('./playwright.cjs')); } catch { t.skip('playwright-core unavailable'); return; }
  const browser = await chromium.launch({channel:'msedge',headless:true});
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:1088,height:640},deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  await page.route('**/*', route=>{
    const url = new URL(route.request().url());
    const file = path.resolve(web,'.'+decodeURIComponent(url.pathname));
    if (url.origin!=='https://study.test' || !file.startsWith(web+path.sep) || !fs.statSync(file,{throwIfNoEntry:false})?.isFile())
      return route.fulfill({status:404,body:''});
    return route.fulfill({path:file});
  });
  const calls = [];
  await page.exposeFunction('studyCall', async request=>{
    const r = request.message;
    if (request.action==='home') return {preferences:{language:locale,themeMode:'dark'},games:[]};
    if (request.action==='reader_bootstrap') return {engines:[],native:{}};
    if (request.action==='reader_health' && request.error) errors.push(request.error);
    if (request.action==='reader_message') {
      calls.push(r);
      if (respond) return respond(r);
      return {replies:[]};
    }
    return {};
  });
  await page.addInitScript(()=>{
    const callbacks = [];
    window.__TAURI_INTERNALS__ = {
      transformCallback:fn=>callbacks.push(fn)-1,
      invoke:async (cmd,args)=>{
        if (cmd==='plugin:event|listen' && args.event==='reader-event') window.playLine=payload=>callbacks[args.handler]({payload});
        if (cmd==='service') return window.studyCall(args.request);
        return null;
      }
    };
  });
  await page.goto('https://study.test/reader/index.html');
  try { await page.waitForFunction(()=>window.__MEGULIT_READER_READY__,null,{timeout:15000}); }
  catch (error) { throw Error(errors.join('\n') || await page.locator('#reader-status').textContent() || error.message); }
  await page.evaluate(()=>{
    const b = window.__megulitChinese;
    window.__megulitMode.set('translation');
    b.galStatus({bound:true,interfaceMode:'translation'});
    b.galLayout({clientX:0,clientY:0,clientWidth:1088,clientHeight:640,
      readerX:84,readerY:412,readerWidth:920,readerHeight:180,surfaceWidth:1088,surfaceHeight:640});
    b.restoreGalSettings({display:'bilingual',translationBlur:false,furigana:false,
      japaneseSize:30,translationSize:22,translationAutoShrink:false,translationAutoPlace:true,lineHeight:8});
    document.documentElement.style.setProperty('background','#292631','important');
  });
  const send = data=>page.evaluate(value=>window.playLine(value),data);
  return {page,send,calls,errors};
}
module.exports = {openReader};

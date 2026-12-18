// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');

test('反复进出五十音页会释放旧的影子树，保留当前页面和新样式的焦点规则',async t=>{
  const browser=await launch();
  t.after(()=>browser.close());
  const page=browser.page,origin='https://focus.invalid';
  const files=new Map([
    ['/',{body:Buffer.from('<!doctype html><script src="/focus-mode.js"></script><body></body>'),type:'text/html'}],
    ['/focus-mode.js',{body:fs.readFileSync(path.join(__dirname,'../web/focus-mode.js')),type:'text/javascript'}],
    ['/focus-ring.css',{body:fs.readFileSync(path.join(__dirname,'../web/focus-ring.css')),type:'text/css'}]
  ]);
  page.route(url=>{
    const u=new URL(url),file=u.origin===origin&&files.get(u.pathname);
    return file?{body:file.body,headers:{'content-type':file.type}}:'abort';
  });
  await page.goto(origin+'/');
  await page.evaluate(async()=>{
    window.pastKana=[];
    for(let i=0;i<=12;i++){
      const host=document.createElement('div');
      const shadow=host.attachShadow({mode:'open'});
      // mountKana replaces the initial ring link when it fills a new host.
      shadow.innerHTML='<style>button:focus-visible{color:red}</style><button>あ</button>';
      document.body.replaceChildren(host);
      await new Promise(requestAnimationFrame);
      if(i<12)window.pastKana.push(new WeakRef(shadow));
    }
  });
  await page.c.send('HeapProfiler.collectGarbage');
  assert.equal(await page.evaluate(()=>window.pastKana.filter(ref=>ref.deref()).length),0);
  const result=await page.evaluate(async()=>{
    const root=document.body.firstElementChild.shadowRoot;
    const gated=sheet=>sheet.cssRules[0].selectorText.includes('data-input-mode');
    const style=root.querySelector('style');
    const initial=gated(style.sheet);
    style.textContent='button:focus-visible{color:blue}';
    await new Promise(requestAnimationFrame);
    const changed=gated(style.sheet);
    const extra=new CSSStyleSheet();
    extra.replaceSync('button:focus-visible{color:green}');
    root.adoptedStyleSheets=[extra];
    window.__megulitFocusMode.rewriteAll();
    return {initial,changed,adopted:gated(extra),rings:root.querySelectorAll('link[data-focus-ring]').length};
  });
  assert.deepEqual(result,{initial:true,changed:true,adopted:true,rings:1});
});

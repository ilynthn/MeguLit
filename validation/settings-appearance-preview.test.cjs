// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 界面与常规's preview (2026-12-19, owner: it was still a hand-drawn home — 游戏库 in its top bar, 晚上好 and 开始阅读 on a
   made-up panel — 「要真实数据预览」). In headless Edge on the real web/ UI with a temporary data directory: the box holds the real
   home page (the same iframe as 设置 → 主页背景), drawn by home-discover.js under this window's top bar, nothing hand-drawn; changing
   明暗模式, 强调色 and 界面字体 reaches the page in the box at once, and 界面尺寸 lays it out as the window would be at that size. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

test('界面与常规: the preview is the real home page and follows the form',{skip:!hasEdge,timeout:180000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-appearance-preview-'));
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('megulit-settings-section','general')`});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 const ev=expr=>browser.evaluate(expr);
 await ev(`(async()=>{const deadline=Date.now()+45000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  await __megulitTest.navigate('settings');
  (await __wait(()=>document.querySelector('.settings-nav [data-section="general"]'),'界面与常规')).click();
  await __wait(()=>document.querySelector('[data-ap-preview]'),'the appearance preview');
  window.__frame=()=>document.querySelector('[data-ap-preview] iframe')?.contentDocument;
  await __wait(()=>document.querySelector('[data-ap-preview]').dataset.ready&&__frame()?.querySelector('.hd'),'the home in the preview');return 1;})()`);
 const seen=await ev(`(()=>{const d=__frame(),box=document.querySelector('[data-ap-preview]');
  return {home:!!d.querySelector('#main.main.home-page>.hd'),tab:d.querySelector('.titlebar .top-tab[aria-current="page"]')?.dataset.route,
   tabs:JSON.stringify([...d.querySelectorAll('.titlebar .top-tab')].map(b=>b.textContent))===JSON.stringify([...document.querySelectorAll('.titlebar .top-tab')].map(b=>b.textContent)),
   search:d.querySelector('[data-hd-search]')?.placeholder||'',drawn:/游戏库|晚上好|开始阅读/.test(box.textContent+[...box.querySelectorAll('*')].map(e=>e.className).join(' '))||!!box.querySelector('.ap-panel,.ap-bar,.ap-title'),
   inert:box.querySelector('iframe').inert};})()`);
 assert.deepEqual(seen,{home:true,tab:'home',tabs:true,search:'搜游戏',drawn:false,inert:true},'the box shows the real home page under this window\'s top bar, nothing hand-drawn');
 /* 明暗模式, 强调色, 界面字体 reach the page in the box */
 const follow=await ev(`(async()=>{const form=document.querySelector('[data-ap-preview]').closest('form'),set=(name,value)=>{const el=form.elements[name];el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};
  set('themeMode','light');set('accent','#2e7d6b');set('fontFamily','Meiryo');
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))),read=e=>({theme:e.dataset.theme,accent:e.style.getPropertyValue('--accent'),font:e.style.getPropertyValue('--g-zh')});
  await frame();const first=read(__frame().documentElement);await __sleep(400);
  /* a save answering meanwhile may redraw the window from what is saved so far; the preview shows whatever the window shows */
  return {first,mirror:JSON.stringify(read(__frame().documentElement))===JSON.stringify(read(document.documentElement))};})()`);
 assert.deepEqual(follow,{first:{theme:'light',accent:'#2e7d6b',font:'"Meiryo",sans-serif'},mirror:true},'the preview follows 明暗模式, 强调色 and 界面字体 at once, and keeps showing what the window shows');
 /* 界面尺寸: while 特大 is chosen and not yet applied, the page in the box is laid out for a window 1/1.3 as wide, then drawn into the
    same box. Read in the same task as the input event: once the choice is saved the real window zooms itself (set_ui_zoom, which
    headless Edge does not have), and the preview is back to the window's own width */
 const zoom=await ev(`(()=>{const frame=document.querySelector('[data-ap-preview] iframe'),field=document.querySelector('[data-ap-preview]').closest('form').elements.homeFontScale,before=frame.offsetWidth;
  field.value='1.3';field.dispatchEvent(new Event('input',{bubbles:true}));return {before,after:frame.offsetWidth};})()`);
 assert.ok(Math.abs(zoom.after-zoom.before/1.3)<=2,`界面尺寸 特大 narrows the page the preview lays out: ${JSON.stringify(zoom)}`);
});

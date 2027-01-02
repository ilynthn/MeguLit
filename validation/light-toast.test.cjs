// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 浅色主题的提示条：底色写死成深色、字色跟着主题，成了深字压深底。真页面在无头 Edge 里量对比度；服务不联网、不读用户目录。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test('提示条在每个主题里都看得清',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-light-toast-')),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='off';
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const real=startService(root);let browser,server;
 t.after(async()=>{await browser?.stop();server?.close();await real.stop();if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(real);browser=await startEdge(path.join(root,'edge'));
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 for(const theme of ['dark','light']){
  const ratio=await browser.evaluate(`(()=>{document.documentElement.dataset.theme=${JSON.stringify(theme)};const s=getComputedStyle(document.querySelector('#toast'));
   const light=c=>{const [r,g,b]=c.match(/[\\d.]+/g).map(Number).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
   const [hi,lo]=[light(s.color),light(s.backgroundColor)].sort((a,b)=>b-a);return (hi+.05)/(lo+.05);})()`);
  assert.ok(ratio>=4.5,`${theme}：字和底的对比度 ${ratio.toFixed(2)}，至少要 4.5`);
 }
});

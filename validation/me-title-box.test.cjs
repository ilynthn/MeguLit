// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* megulit.com/me/ 的大标题是红底白字：中日文字形比西文高，字顶戳出红底，看着像被切掉。
   按页面算出来的字体和基线，量每个字的墨迹是不是都在红底里。请求不出本机。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const PUB=path.join(__dirname,'..','site','public'),MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.woff2':'font/woff2'};

test('网页「个人中心」标题的字都在红底里',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs');
 const server=http.createServer((q,r)=>{let p=decodeURIComponent(new URL(q.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';const file=path.resolve(PUB,'.'+p);
  if(p==='/me/sw.js'||!file.startsWith(PUB+path.sep)||!fs.existsSync(file)){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});r.end(fs.readFileSync(file));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-me-title-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-lang','zh');const real=fetch.bind(window);window.fetch=(u,i)=>new URL(u,location.href).origin===location.origin?real(u,i):Promise.resolve(new Response('{}'));"});
 await browser.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/me/`});
 for(const width of [1440,390]){
  await browser.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
  const seen=await browser.evaluate(`(async()=>{let box;for(let i=0;i<200&&!(box=document.querySelector('.me-title .ht-gal'));i++)await new Promise(r=>setTimeout(r,50));await document.fonts.ready;
   return ['个人中心','登录','マイページ','ログイン','Sign in','MeguLit'].map(text=>{box.textContent=text;const s=getComputedStyle(box),pin=document.createElement('i');pin.style.cssText='display:inline-block;width:0;height:0';box.append(pin);
    const r=box.getBoundingClientRect(),base=pin.getBoundingClientRect().bottom,c=document.createElement('canvas').getContext('2d');c.font=s.fontStyle+' '+s.fontWeight+' '+s.fontSize+' '+s.fontFamily;const m=c.measureText(text);
    return {text,top:Math.round(base-m.actualBoundingBoxAscent-r.top),bottom:Math.round(r.bottom-base-m.actualBoundingBoxDescent)};});})()`);
  for(const {text,top,bottom} of seen)assert.ok(top>=1&&bottom>=1,`${width} 宽「${text}」离红底上沿 ${top}px、下沿 ${bottom}px：${JSON.stringify(seen)}`);
  t.diagnostic(JSON.stringify(seen));
 }
});

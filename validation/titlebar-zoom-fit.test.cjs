// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 11-30 (#1509): at 界面尺寸 1.3 the window buttons at the top right were pushed out of the window. The main window
   zooms the whole page, so a 1280 px window at 1.3 lays out at about 985 CSS px. Loads the real index.html in headless
   Edge at the widths each size gives a 1280 px and a 1100 px window, and checks that the minimise / maximise / close
   buttons and every top tab stay inside the window and can be reached. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const {startEdge}=require('./library-views-perf.cjs');
const WEB=path.join(__dirname,'..','web');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml',
 '.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
function serveWeb(){
 const server=http.createServer((req,res)=>{const p=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));
  if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);return res.end();}
  res.writeHead(200,{'content-type':MIME[path.extname(file).toLowerCase()]||'application/octet-stream'});res.end(fs.readFileSync(file));});
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
test('the window buttons and every top tab stay inside the window at every interface size',{skip:!hasEdge&&'Edge not installed',timeout:180000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-titlebar-fit-'));
 let server,cdp;
 try{
  server=await serveWeb();cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__MEGULIT_TEST_TRANSPORT__=async(command,args)=>{if(command!=='service')return {};
   switch(args?.request?.action){case 'home':return {games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}};
   case 'preferences':return {language:'zh',accent:'#ad1539'};default:return {};}};`});
  const seen=[];
  for(const [win,zoom] of [[1280,1],[1280,1.15],[1280,1.3],[1100,1.3]]){
   const width=Math.floor(win/zoom);
   await cdp.send('Emulation.setDeviceMetricsOverride',{width,height:Math.floor(800/zoom),deviceScaleFactor:1,mobile:false});
   await cdp.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
   const end=Date.now()+30000;while(Date.now()<end&&!await cdp.evaluate("window.__MEGULIT_READY__===true&&!!document.querySelector('.titlebar [data-window=\"close\"]')").catch(()=>false))await new Promise(r=>setTimeout(r,50));
   await new Promise(r=>setTimeout(r,300));
   seen.push(await cdp.evaluate(`(()=>{const W=innerWidth,box=e=>e.getBoundingClientRect();
    const buttons=[...document.querySelectorAll('.titlebar [data-window]')].map(b=>({w:b.dataset.window,right:Math.round(box(b).right),left:Math.round(box(b).left)}));
    /* a tab counts as reachable when it is inside the window, or inside a tab strip the user can scroll */
    const tabs=[...document.querySelectorAll('.titlebar .top-tab')].map(t=>{const r=box(t),strip=t.closest('.top-tabs');const s=strip?box(strip):r;
     const scrollable=strip&&strip.scrollWidth>strip.clientWidth+1&&getComputedStyle(strip).overflowX!=='hidden'&&getComputedStyle(strip).overflowX!=='visible';
     return {t:t.textContent.trim(),ok:(r.left>=-1&&r.right<=W+1)||(scrollable&&s.left>=-1&&s.right<=W+1)};});
    const bar=document.querySelector('.titlebar');
    return {W,${'zoom:'+'0'},buttons,hidden:tabs.filter(t=>!t.ok).map(t=>t.t),barOverflow:bar.scrollWidth>bar.clientWidth+1};})()`).then(r=>({...r,win,zoom})));
  }
  for(const s of seen){
   const label=`${s.win}px window at ${s.zoom}`;
   assert.equal(s.buttons.length,3,label+': three window buttons');
   for(const b of s.buttons)assert.ok(b.left>=0&&b.right<=s.W,`${label}: ${b.w} button inside the window ${JSON.stringify(s.buttons)} W=${s.W}`);
   assert.deepEqual(s.hidden,[],`${label}: every top tab can be reached`);
  }
 }finally{
  await cdp?.stop();server?.close();
  for(let i=0;i<5;i++){try{fs.rmSync(temp,{recursive:true,force:true});break;}catch{await new Promise(r=>setTimeout(r,30));}}
 }
});

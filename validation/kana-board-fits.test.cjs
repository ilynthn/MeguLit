// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner: the 五十音 board on 学习 was so big that its last rows sat below the window. At 1366×768 (and the
   other common sizes) the whole board — every cell of the 清音 table — is inside the window without scrolling. Real app
   page in headless Edge, service stubbed; nothing is read from or written to a user directory.
   2026-12-22 「任何分辨率」: below 1200px wide (1366×768 at 125%, 1080p at 175%) the board ran a whole board-height past
   the bottom and the progress strip squeezed 平假名 into one character per line. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},update_required_status:null};

test('学习 · 五十音: the whole board fits the window from 1024×640 up to 2560×1440',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-kana-fit-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`const STUB=${JSON.stringify(STUB)};
  window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};return q.action in STUB?structuredClone(STUB[q.action]):{};};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 await ev("document.querySelector('[data-route=\"learning\"]').click(),1");
 const findBoard="(()=>{const walk=n=>{if(!n)return null;const b=n.querySelector?.('.v-index .mastery[data-board]');if(b)return b;for(const e of n.querySelectorAll?.('*')||[])if(e.shadowRoot){const x=walk(e.shadowRoot);if(x)return x;}return null;};return walk(document);})()";
 await until(`!!document.querySelector('[data-learn-tab=kana],[data-tab=kana],[data-study-tab=kana]')||${findBoard}!==null||[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='五十音')`,'学习 tabs');
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
 await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await ev(`(()=>{window.boardFrames=[];function sample(){
   const board=${findBoard},last=board?.querySelector('button:last-of-type');
   if(last){const r=last.getBoundingClientRect();if(r.width)boardFrames.push([r.width,r.height]);}
   if(boardFrames.length<90)requestAnimationFrame(sample);
 };requestAnimationFrame(sample);return 1;})()`);
 await ev("([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='五十音')?.click(),1)");
 await until(`(${findBoard})?.querySelectorAll('button').length>=46`,'五十音 board');
 await until("boardFrames.length>=30",'initial kana frames');
 const frames=JSON.parse(await ev('JSON.stringify(boardFrames)'));
 const widths=frames.map(row=>row[0]);
 const heights=frames.map(row=>row[1]);
 assert.ok(Math.max(...heights)-Math.min(...heights)<=1,'last kana cell changes height on entry');
 assert.ok(Math.max(...widths)-Math.min(...widths)<=1,'last kana cell changes size on entry: '+JSON.stringify([Math.min(...widths),Math.max(...widths)]));
 for(const [w,h] of [[1366,768],[1920,1080],[2560,1440],[1280,720],[1093,574],[1024,640]]){
  await browser.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
  await new Promise(r=>setTimeout(r,1500));
  const r=JSON.parse(await ev(`JSON.stringify((()=>{const b=${findBoard},cells=[...b.querySelectorAll('button')].map(c=>c.getBoundingClientRect());return {bottom:Math.max(...cells.map(c=>c.bottom)),right:Math.max(...cells.map(c=>c.right)),top:Math.min(...cells.map(c=>c.top)),cell:Math.round(cells[0].width),h:innerHeight,w:innerWidth};})())`));
  assert.ok(r.top>=0&&r.bottom<=r.h,`${w}×${h}: the last row ends at ${Math.round(r.bottom)}px, inside the ${r.h}px window`);
  assert.ok(r.right<=r.w,`${w}×${h}: no cell past the right edge`);
  assert.ok(r.cell>=28,`${w}×${h}: cells stay readable (${r.cell}px)`);
  const hud=JSON.parse(await ev(`JSON.stringify((()=>{const b=${findBoard},s=b.getRootNode(),h=s.querySelector('.kn-hud').getBoundingClientRect();
   return {labels:[...s.querySelectorAll('.kn-prog>span,.kn-prog>small')].map(e=>[e.textContent,e.getBoundingClientRect().height,parseFloat(getComputedStyle(e).lineHeight)||parseFloat(getComputedStyle(e).fontSize)*1.4]),
    out:[...s.querySelector('.kn-hud').children].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.getBoundingClientRect()).filter(e=>e.left<h.left-1||e.right>h.right+1).length};})())`));
  for(const [text,height,line] of hud.labels)assert.ok(height<=line*1.5,`${w}×${h}: 「${text}」 in the progress strip stays on one line (${Math.round(height)}px tall)`);
  assert.equal(hud.out,0,`${w}×${h}: nothing in the progress strip sticks out of it`);
  if(process.env.MEGULIT_SHOT_DIR){const p=await browser.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(process.env.MEGULIT_SHOT_DIR,`kana-${w}x${h}.png`),Buffer.from(p.data,'base64'));}
 }
});

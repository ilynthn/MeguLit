// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (owner, 12-18 test pack: 「滚动条没用我们之前设计好的」, the reading-layer part): the backlog list drew its own 10px
   round grey bar and the lookup card hid its bar, so in a game the two panels did not look like the rest of MeguLit. Every scroller
   of the reading layer that the user scrolls (the Alt+T menu, the backlog list, the lookup card) uses the one app scrollbar from
   web/scrollbar.css: a 12px gutter, a grey thumb with the red #c8323c top edge. This opens the real panels in panel-preview.html
   (the same modules and stylesheets as the game overlay) in a headless Edge and reads the computed scrollbar of each.
   The capsule's tip also stops explaining that it can be dragged (owner: 「谁还能不知道放上去可以调整啊」). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {setTimeout:sleep}=require('node:timers/promises');
const {startEdge}=require('./library-views-perf.cjs');
const web=path.join(__dirname,'../web');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png'};

test('the Alt+T menu, the backlog list and the lookup card scroll with the app scrollbar',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 const server=http.createServer((req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.join(web,rel);
  if(!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));
 });
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-reader-scrollbar-'));
 let cdp;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/reader/panel-preview.html`});
  for(let i=0;i<200&&!await cdp.evaluate('!!window.__megulitPanelPreview?.ready').catch(()=>false);i++)await sleep(100);
  const seen={};
  for(const [kind,selector] of [['menu','.megulit-menu-content'],['log','.megulit-backlog .megulit-log-list'],['card','.megulit-selection-card']]){
   assert.equal(await cdp.evaluate(`window.__megulitPanelPreview.show(${JSON.stringify(kind)})`),true,kind);
   for(let i=0;i<50&&!await cdp.evaluate(`!!document.querySelector(${JSON.stringify(selector)})?.checkVisibility()`);i++)await sleep(100);
   seen[kind]=await cdp.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;
    const bar=getComputedStyle(el,'::-webkit-scrollbar'),thumb=getComputedStyle(el,'::-webkit-scrollbar-thumb'),cs=getComputedStyle(el);
    return {scrollbarWidth:cs.scrollbarWidth,bar:bar.display+' '+bar.width,radius:thumb.borderTopLeftRadius,edge:thumb.boxShadow};})()`);
  }
  for(const [kind,s] of Object.entries(seen)){
   assert.ok(s,kind+' panel opened');
   assert.equal(s.scrollbarWidth,'auto',kind+': no thin or hidden standard scrollbar');
   assert.equal(s.bar,'block 12px',kind+': the app 12px scrollbar');
   assert.equal(s.radius,'0px',kind+': square thumb like the app');
   assert.match(s.edge,/rgb\(200, 50, 60\)/,kind+': red top edge of the app thumb');
  }
 }finally{
  await cdp?.stop();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch{}
 }
});

test('the capsule tip says what a click does, not that it can be dragged',()=>{
 const js=fs.readFileSync(path.join(web,'reader/modules/capsule.js'),'utf8');
 const tips=[...js.matchAll(/menuTip(?:Host)?:'([^']*)'/g)].map(m=>m[1]);
 assert.equal(tips.length,6,'menuTip and menuTipHost in zh, en and ja');
 for(const tip of tips)assert.doesNotMatch(tip,/按住拖动|Drag to move|ドラッグで移動/,tip);
});

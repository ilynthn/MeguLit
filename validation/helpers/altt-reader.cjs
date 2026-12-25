// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage}=require('./edge-page-ready.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const {startEdge}=require('../library-views-perf.cjs');

const web=path.join(__dirname,'..','..','web');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const menu='.megulit-cn-dialog[open]';
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
function readerStub(fixture){
 return `<script>(${function({state,home}){
  localStorage.clear();
  window.__TAURI_INTERNALS__={transformCallback:fn=>{window.__hostEvent=payload=>fn({payload});return 1;},invoke:async(cmd,args)=>{
   if(cmd!=='service')return null;
   const {action,message}=args.request;
   if(action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
   if(action==='ui_state')return state;
   if(action==='reader_bootstrap')return {engines:[],native:{}};
   if(action==='reader_message'){
    if(message.type==='loadGalPreferences'&&window.__galPreferences)return window.__galPreferences;
    if(message.type==='v4'){const result=message.action==='backgroundGet'?{image:message.args.slot==='game'?'':home}:{};return {replies:[{method:'v4Deliver',args:[message.id,result,'']}]};}
    return {replies:[]};
   }
   return {};
  }};
 }.toString()})(${JSON.stringify(fixture)});</script>`;
}

async function waitFor(cdp,condition,timeout=8000){
 const deadline=performance.now()+timeout;
 do{if(await cdp.evaluate(condition).catch(()=>false))return;await sleep(50);}while(performance.now()<deadline);
 assert.fail(`${condition} did not become true`);
}

async function withReader(run){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-altt-precision-'));
 let fixture,cdp,page=0;
 const server=http.createServer((req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.join(web,rel);
  if(!file.startsWith(web+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
  const content=fs.readFileSync(file);
  res.writeHead(200,{'content-type':types[path.extname(file)]||'application/octet-stream'});
  res.end(rel==='/reader/index.html'?String(content).replace('<head>','<head>'+readerStub(fixture)):content);
 });
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  cdp=await startEdge(path.join(temp,'edge'));
  async function load({home,panels={},surfaces={}}={}){
   fixture={home,state:{'megulit-menu-background':JSON.stringify({panels,surfaces})}};
   await cdp.send('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false,screenWidth:1366,screenHeight:768});
   await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
   await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html?fixture=${++page}`);
   await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
    b.galLayout({clientX:0,clientY:0,clientWidth:innerWidth,clientHeight:innerHeight,surfaceWidth:innerWidth,surfaceHeight:innerHeight});})()`);
   if(home)await waitFor(cdp,`getComputedStyle(document.documentElement).getPropertyValue('--megulit-menu-image').startsWith('url(')`,15000);
  }
  await run(cdp,load);
 }finally{
  await cdp?.stop();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}
 }
}

async function openMenu(cdp,tab){
 if(!await cdp.evaluate(`!!document.querySelector('${menu}')`)){
  await cdp.evaluate(`window.__megulitChinese.toggleGalMenu()`);
  await waitFor(cdp,`!!document.querySelector('${menu} [data-menu-key=misc]')`);
  await waitFor(cdp,`(()=>{const d=document.querySelector('${menu}');return d&&d.style.opacity!=='0'&&!d.classList.contains('megulit-menu-enter');})()`);
 }
 await cdp.evaluate(`document.querySelector('${menu} [data-menu-key=${tab}]').click()`);
 await waitFor(cdp,`!!document.querySelector('${menu} [data-menu-category=${tab}]')?.checkVisibility()`);
 await sleep(400);
}

module.exports={withReader,openMenu,waitFor,hasEdge,menu};

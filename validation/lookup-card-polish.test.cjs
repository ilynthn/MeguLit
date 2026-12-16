/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-12-15（店主：点读卡「大体还好但是各种小细节简直是设计地狱」）：
   1. 界面是英文或日文时，卡片正文里的界面标签（异表记、其他同形词条）仍是中文：i18n 跳过了整个词典正文，连标签一起跳过了。
      词典内容（释义、读音）照旧不翻，只翻标签。
   2. 顶栏按钮改成统一的毛玻璃胶囊后更宽，英文标签最长：三种语言下顶栏的每个按钮都要完整在卡片里、互不重叠。
   真实阅读层页面跑在无头 Edge 里，Tauri 传输用桩。没有 Edge 时跳过。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB=`<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}
const ENTRIES={surface:'聞く',morphology:{base:'聞く',reading:'きく',wordClass:'五段动词'},entries:[
 {id:1591110,spellings:['聞く','聴く'],readings:['きく'],pos:['五段动词'],definitions:['听到；听见','听从；接受']},
 {id:1591100,spellings:['効く'],readings:['きく'],pos:['五段动词'],definitions:['有效']}]};
const OPEN=lang=>`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=window.__megulitChinese;b.closeLocalSelection?.();await w(200);
 window.__megulitI18n.set(${JSON.stringify(lang)});await w(100);
 b.localLookup=async()=>(${JSON.stringify(ENTRIES)});b.openLocalSelection({text:'音楽を聞く',start:3,end:5},document.getElementById('w'));await w(1200);
 const c=document.querySelector('.megulit-selection-card'),r=c.getBoundingClientRect(),text=n=>n?[...n.childNodes].filter(x=>x.nodeType===3).map(x=>x.textContent).join('').trim():null;
 const buttons=[...c.querySelectorAll('header button')].filter(x=>x.getClientRects().length).map(x=>{const q=x.getBoundingClientRect();return {t:(x.textContent.trim()||x.getAttribute('aria-label')||x.title||'').slice(0,20),l:q.left,r:q.right,t0:q.top,b:q.bottom};});
 return {spellings:text(c.querySelector('.megulit-spellings')),alternative:text(c.querySelector('.megulit-alternative')),
  card:{l:r.left,r:r.right,t:r.top,b:r.bottom},buttons};})()`;
const overlap=(a,b)=>Math.min(a.r,b.r)-Math.max(a.l,b.l)>1&&Math.min(a.b,b.b)-Math.max(a.t0,b.t0)>1;

test('lookup card: labels follow the interface language and the header buttons never overlap',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-lookup-polish-'));let server,cdp;
 try{server=await serve();cdp=await startEdge(path.join(temp,'edge'));
  await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await cdp.evaluate(`(()=>{window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');
   const s=document.createElement('div');s.className='sentence-text';s.innerHTML='音楽を<span id=w class=char-token>聞く</span>';
   s.style.cssText='position:fixed;left:220px;top:560px;font:32px/1.5 Meiryo;color:#fff';document.body.append(s);
   window.__megulitChinese.gameArea=()=>({left:0,top:0,width:1280,height:720});return 1})()`);
  const want={zh:['异表记','其他同形词条'],en:['Other spellings','Same spelling, other entries'],ja:['異表記','同表記の別項目']};
  for(const lang of ['zh','en','ja']){
   const c=await cdp.evaluate(OPEN(lang));
   assert.equal(c.spellings,want[lang][0],lang+': 异表记 label');
   assert.equal(c.alternative,want[lang][1],lang+': 其他同形词条 label');
   assert.ok(c.buttons.length>=5,lang+': header buttons '+JSON.stringify(c.buttons.map(b=>b.t)));
   for(const b of c.buttons)assert.ok(b.l>=c.card.l&&b.r<=c.card.r+0.5,lang+': 「'+b.t+'」 inside the card: '+JSON.stringify(b));
   for(let i=0;i<c.buttons.length;i++)for(let j=i+1;j<c.buttons.length;j++)
    assert.ok(!overlap(c.buttons[i],c.buttons[j]),lang+': 「'+c.buttons[i].t+'」 and 「'+c.buttons[j].t+'」 overlap: '+JSON.stringify([c.buttons[i],c.buttons[j]]));
  }
 }finally{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});

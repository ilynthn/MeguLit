// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Pictures of the 新手引导 (web/assets/onboarding/<name>[-en|-ja].webp, 960x540), all taken from the real pages in headless Edge:
   - the in-game steps: the real reader page over MeguLit's own default background with a sample line of our own, the tour
     walked to each step (the act done for real where the step has one), its card hidden, and a 16:9 frame cut around the
     lit place. The ring the tour draws is the annotation.
   - the bookshelf and library pages: the real bookshelf page, connection form and storage browser with a stand-in service
     (books long out of copyright, made-up web novels and servers), the control the page talks about ringed the same way.
   Run again after the capsule, the Alt+T menu, the bookshelf or the steps change:
     node tools/onboarding-shots.cjs --lang all            (or --lang zh / en / ja; --only game / main)
   --png <dir> also saves each picture as PNG; --full <dir> saves the whole screen of every in-game step with its card
   (the PR's screenshots). */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge}=require('../validation/library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const O=require(path.join(WEB,'onboarding-steps.js'));
const arg=(k,d)=>{const i=process.argv.indexOf('--'+k);return i>0?process.argv[i+1]:d;};
const LANGS=arg('lang','zh')==='all'?['zh','en','ja']:[arg('lang','zh')],ONLY=arg('only',''),OUT=path.resolve(arg('out',path.join(WEB,'assets','onboarding'))),PNG=arg('png',''),FULL=arg('full','');
const TYPES={'.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json','.webp':'image/webp'};
/* every page is served from web/; extra maps a path to text of our own */
function serve(extra){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname);
 if(extra[rel]!==undefined){const body=typeof extra[rel]==='function'?extra[rel]():extra[rel];res.writeHead(200,{'content-type':TYPES[path.extname(rel)]||'text/html; charset=utf-8'});return res.end(body);}
 const file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}
async function save(cdp,name,lang,clip){
 const scale=960/clip.width,file=O.image(name,lang);
 const shot=await cdp.send('Page.captureScreenshot',{format:'webp',quality:82,clip:{...clip,scale}});fs.writeFileSync(path.join(OUT,file),Buffer.from(shot.data,'base64'));
 if(PNG){const png=await cdp.send('Page.captureScreenshot',{format:'png',clip:{...clip,scale}});fs.writeFileSync(path.join(PNG,file.replace(/\.webp$/,'.png')),Buffer.from(png.data,'base64'));}
 console.log(file,Math.round(clip.width)+'x'+Math.round(clip.height));
}

/* ---- the in-game steps ---- */
const LINE={zh:['今日は、いい天気ですね。','今天天气真好呢。'],en:['今日は、いい天気ですね。','Nice weather today, isn’t it.'],ja:['今日は、いい天気ですね。','今日は、いい天気ですね。']};
async function game(lang){
 const STUB=`<script>try{localStorage.clear();}catch{}window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:${JSON.stringify(lang)},themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{new_game_tip:false}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tour-shots-'));
 const server=await serve({'/reader/index.html':()=>fs.readFileSync(path.join(WEB,'reader','index.html'),'utf8').replace('<head>','<head>'+STUB)});const cdp=await startEdge(path.join(temp,'edge'));
 try{await cdp.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/reader/index.html`});
  let ready=false;for(let i=0;i<160&&!ready;i++){await sleep(250);ready=await cdp.evaluate('!!window.__MEGULIT_READER_READY__').catch(()=>false);}
  if(!ready)throw Error('reader did not load');
  const [ja,tr]=LINE[lang];
  await cdp.evaluate(`(()=>{window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');/* no real game here: keep the page bound */setInterval(()=>document.body.classList.add('megulit-gal-bound'),50);
   const line=document.querySelector('.sentence-window .sentence-text');line.innerHTML=${JSON.stringify(ja)}.split(/(?<=[、。])/).map(s=>'<span class="char-token">'+s+'</span>').join('');
   const bg=document.createElement('div');bg.style.cssText='position:fixed;inset:0;z-index:-1;background:#120b0d url(/assets/default-background-dark.webp) center/cover no-repeat';document.body.prepend(bg);
   const tr=document.createElement('div');tr.className='mg-shot-tr';tr.textContent=${JSON.stringify(tr)};line.after(tr);
   const st=document.createElement('style');st.textContent='.sentence-window{padding:22px 32px!important;border-radius:14px!important;background:rgba(14,8,10,.62)!important;backdrop-filter:blur(8px);height:auto!important}.sentence-window .sentence-text{font:500 34px/1.5 "Noto Serif JP","Yu Mincho",serif!important;color:#fff!important;display:block!important;visibility:visible!important;opacity:1!important}.mg-shot-hand{position:fixed;z-index:2147483000;display:none;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))}body[data-shot-hand] .mg-shot-hand{display:block}.mg-shot-tr{font:22px/1.5 "Microsoft YaHei UI",sans-serif;color:#f3d9c9;margin-top:6px}.mg-tour{--mg-tour-dim:.4}.sentence-window .megulit-cn-output{display:none!important}'+(${JSON.stringify(!FULL)}?'.mg-tour-card,.mg-tour-skip{visibility:hidden!important}':'');document.head.append(st);
   /* the reader puts an unbound line where its calibration says; for the picture it sits low in the middle like a game's text box */
   const box=document.querySelector('.sentence-window');const pin=()=>{if(document.body.classList.contains('megulit-box-dragging'))return;for(const [k,v] of Object.entries({position:'fixed',left:'16%',right:'16%',top:'auto',bottom:'8%',width:'auto',transform:'none',translate:'none',margin:'0'}))box.style.setProperty(k,v,'important');};pin();setInterval(pin,100);
   /* a pointer for the pictures of clicking and dragging on the line */const hand=document.createElement('div');hand.className='mg-shot-hand';hand.innerHTML='<svg viewBox="0 0 24 24" width="34" height="34"><path d="M5 3l13 7.5-6 1.6 3.6 6.4-2.6 1.5-3.6-6.4L5 18z" fill="#fff" stroke="#1a0d10" stroke-width="1.4" stroke-linejoin="round"/></svg>';document.body.append(hand);
   setTimeout(()=>dispatchEvent(new CustomEvent('megulit-region-applied',{detail:{surfaceWidth:innerWidth*devicePixelRatio,surfaceHeight:innerHeight*devicePixelRatio}})),0);return 1;})()`);
  await sleep(1500);
  await cdp.evaluate(`window.__megulitTour.start()`);await sleep(600);
  for(let i=0;i<O.STEPS.length;i++){const s=O.STEPS[i];
   await cdp.evaluate(`(()=>{delete document.body.dataset.shotHand;window.getSelection().removeAllRanges();window.__megulitTour.show(${i},false);return 1;})()`);await sleep(1500);
   /* a step that moves the light once its act is done is pictured after the act, done the way the user does it */
   if(s.after&&['tab','sub','click'].includes(s.act)){await cdp.evaluate(`(()=>{const h=document.querySelector('.mg-tour-hole');document.querySelector(h.dataset.target)?.click();return 1;})()`);await sleep(1600);}
   /* the capsule opens into its quick bar when it is pointed at: show it open for the hotkey step */
   if(s.id==='hotkey'){const r=await cdp.evaluate(`(()=>{const b=document.querySelector('#mg-cap .mg-cap-brand,#mg-cap .mg-cap-s').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})()`);
    await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:r.x,y:r.y});await sleep(900);await cdp.evaluate('window.dispatchEvent(new Event("resize"))');await sleep(500);}
   if(s.act==='lookup'||s.act==='select')await cdp.evaluate(`(()=>{const ts=[...document.querySelectorAll('.sentence-text .char-token')],tok=ts.pop(),h=document.querySelector('.mg-shot-hand'),r=tok.getBoundingClientRect();
    if(${JSON.stringify(s.act==='select')}){const range=document.createRange();range.setStartBefore(ts[0]);range.setEndAfter(tok);getSelection().addRange(range);h.style.left=(r.right-18)+'px';}else h.style.left=(r.left+r.width*.3)+'px';
    h.style.top=(r.top+r.height*.55)+'px';document.body.dataset.shotHand='';return 1;})()`);
   await sleep(400);
   if(FULL){fs.mkdirSync(FULL,{recursive:true});const full=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:86});fs.writeFileSync(path.join(FULL,String(i+1).padStart(2,'0')+'-'+s.id+'-'+lang+'.jpg'),Buffer.from(full.data,'base64'));console.log(s.id,'full');continue;}
   const box=await cdp.evaluate(`(()=>{const h=document.querySelector('.mg-tour-hole');if(!h||h.hidden)return null;const r=h.getBoundingClientRect();return {x:r.left,y:r.top,r:r.right,b:r.bottom,W:innerWidth,H:innerHeight};})()`);
   let clip={x:0,y:0,width:1920,height:1080};
   if(box){const cx=(box.x+box.r)/2,cy=(box.y+box.b)/2;let w=Math.max(760,(box.r-box.x)*1.22,(box.b-box.y)*1.18*16/9);w=Math.min(box.W,w);const h=w*9/16;
    clip={x:Math.min(Math.max(0,cx-w/2),box.W-w),y:Math.min(Math.max(0,cy-h/2),box.H-h),width:w,height:h};}
   await save(cdp,s.image,lang,clip);
  }
 }finally{await cdp.stop();server.close();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
}

/* ---- the bookshelf and library pages ---- */
const SHEETS=[...fs.readFileSync(path.join(WEB,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>m[1]);
const PAGE=`<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">${SHEETS.map(f=>`<link rel="stylesheet" href="/${f}">`).join('')}
<style>body [hidden]{display:none!important}.mg-shot-ring{position:fixed;z-index:2147483000;pointer-events:none;box-sizing:border-box;border-radius:12px;box-shadow:0 0 0 1.5px rgba(255,196,178,.9),0 0 0 3px rgba(220,70,80,.55),0 0 22px 5px rgba(200,50,60,.5)}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div><div id="reader-host"></div><script type="module" src="/shots.mjs"></script>`;
/* the stand-in service: books long out of copyright on the shelf, made-up web novels, a made-up server */
const FIXTURE=`import { mountNovel } from '/novel-page.js';import { openReader } from '/novel-reader.js';import { openConnections } from '/remote-connections.js';import { openRemoteGames } from '/remote-games.js';
const kind={kind:'novel',manual:'',sub:'',genres:[],themes:[],status:''};
const mk=(n,title,author,format)=>({id:'novel-00000000000000'+n,title,author,format,languages:'ja',chapterCount:3,chars:75000,cover:'',source:'local',addedAt:1,classification:kind,progress:null});
const shelf=[mk('a1','人間失格','太宰治','epub'),mk('a2','吾輩は猫である','夏目漱石','epub'),mk('a3','銀河鉄道の夜','宮沢賢治','txt'),mk('a4','羅生門','芥川龍之介','txt'),mk('a5','走れメロス','太宰治','epub')];
const works=[{source:'syosetu',id:'n0000aa',title:'星を読む図書館',author:'見本 太郎',intro:'町はずれの図書館で、少女は星の読み方を教わる。',episodes:120,finished:false,short:false},
 {source:'syosetu',id:'n0001aa',title:'雨の日の喫茶店',author:'見本 花子',intro:'雨の日だけ開く喫茶店の話。',episodes:36,finished:true,short:false}];
const text=['ある朝、少女は町はずれの図書館の扉を開けた。高い窓から差しこむ光のなかで、古い本の匂いがゆっくりと立ちのぼっていた。','「星の読み方を知りたいのです」と少女は言った。司書は眼鏡の奥で目を細め、いちばん上の棚を指さした。','その本は思ったよりも軽く、表紙には小さな星がひとつだけ描かれていた。'];
const api=async(action,p={})=>{
 if(action==='novel_shelf')return {books:shelf,collections:[],totals:{},categoryLabels:{}};
 if(action==='novel_website_sources')return {sites:[]};
 if(action==='novel_discover'||action==='novel_search')return {provider:'bangumi',catalog:true,books:[{id:'c1',title:'こころ',author:'夏目漱石',japanese:true,year:1914},{id:'c2',title:'雪国',author:'川端康成',japanese:true,year:1948}]};
 if(action==='novel_web_search')return {items:works.map(item=>({...item,shelfId:''}))};
 if(action==='novel_import_folders')return {lastDirectory:'',watched:p.operation==='list'&&window.watched?['D:\\\\Books']:[]};
 if(action==='novel_hosted_library'){if(p.operation==='list')return {libraries:[{id:'one',name:'Komga',protocol:'komga'}]};if(p.operation==='groups')return {groups:['books','games']};
  if(p.operation==='browse')return {items:[{id:'b1',title:'坊っちゃん',author:'夏目漱石',format:'epub'},{id:'b2',title:'山月記',author:'中島敦',format:'epub'},{id:'b3',title:'注文の多い料理店',author:'宮沢賢治',format:'epub'}],cursor:null};return {};}
 if(action==='remote_game_library'){switch(p.operation){case 'groups':return {groups:['books','games']};case 'list':return {libraries:[{id:'drive',protocol:'webdav',name:'NAS'}]};
  case 'browse':return {items:[{path:'/Games',name:'Games',dir:true,kind:'folder'},{path:'/Sample Game.zip',name:'Sample Game.zip',dir:false,size:734003200,kind:'archive'},{path:'/Another Sample.7z',name:'Another Sample.7z',dir:false,size:1288490188,kind:'archive'}],cursor:null};
  case 'state':return {jobs:[],destination:'D:\\\\Games'};}return {};}
 if(action==='novel_history_status')return {enabled:false};if(action==='novel_detail')return {book:{languages:'ja',chapterCount:1},editions:[]};if(action==='novel_bookmarks')return [];
 if(action==='novel_chapter')return {idx:0,title:'星を読む図書館',paragraphs:text,images:[]};
 return {};};
const esc=value=>String(value??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
window.shelfPage=async locale=>{window.disposeNovel?.();document.documentElement.lang=locale;window.disposeNovel=await mountNovel(document.querySelector('#main'),{api,invoke:async()=>{},esc,locale,toast:()=>{},isCurrent:()=>true,openSettings:()=>{}});};
window.connections=(group,locale)=>openConnections(group,null,{api:(action,values)=>api(action,values),locale});
window.storage=locale=>openRemoteGames({api,locale,invoke:async()=>['D:\\\\Games']});
window.book=async()=>{const h=document.querySelector('#reader-host');h.style.cssText='position:fixed;inset:0;z-index:50';const w=new Proxy({},{get:(_x,k)=>k==='chapters'?n=>n:''});
 localStorage.setItem('megulit-novel-reader',JSON.stringify({turn:'scroll',spread:'single'}));window.reader=await openReader(h,{api,esc,w,id:'fixture',toast:()=>{},onExit:()=>h.replaceChildren()});};
window.ring=(...sels)=>{document.querySelectorAll('.mg-shot-ring').forEach(n=>n.remove());const rs=sels.flatMap(s=>[...document.querySelectorAll(s)]).map(e=>e.getBoundingClientRect()).filter(r=>r.width>2&&r.height>2);if(!rs.length)return false;
 const x=Math.min(...rs.map(r=>r.left))-6,y=Math.min(...rs.map(r=>r.top))-6,r=Math.max(...rs.map(r=>r.right))+6,b=Math.max(...rs.map(r=>r.bottom))+6,d=document.createElement('div');d.className='mg-shot-ring';
 d.style.cssText='left:'+x+'px;top:'+y+'px;width:'+(r-x)+'px;height:'+(b-y)+'px';document.body.append(d);return true;};
window.shotsReady=true;`;
async function main(lang){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-guide-shots-'));
 const server=await serve({'/':PAGE,'/shots.mjs':FIXTURE});const cdp=await startEdge(path.join(temp,'edge'));
 try{
  await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await cdp.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  let ready=false;for(let i=0;i<120&&!ready;i++){await sleep(250);ready=await cdp.evaluate('window.shotsReady===true').catch(()=>false);}
  if(!ready)throw Error('bookshelf page did not load');
  const run=code=>cdp.evaluate(`(async()=>{${code};return 1;})()`),whole={x:0,y:0,width:1280,height:720};
  const until=async expr=>{for(let i=0;i<80;i++){if(await cdp.evaluate(`Boolean(${expr})`).catch(()=>false))return;await sleep(150);}throw Error('waited for '+expr);};
  const tall=async on=>{const [width,height]=on?[1600,900]:[1280,720];whole.width=width;whole.height=height;await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(300);};
  const shot=async(name,...ring)=>{await sleep(500);if(ring.length&&!(await cdp.evaluate(`window.ring(${ring.map(s=>JSON.stringify(s)).join(',')})`)))throw Error(name+': nothing to ring '+ring);await sleep(150);await save(cdp,name,lang,whole);await cdp.evaluate(`window.ring()`);};
  const L=JSON.stringify(lang),shelfPage=async()=>{await run(`await shelfPage(${L})`);await until('document.querySelector("body > .nv-toolbar [data-nv-discover]")');};
  const hub=async source=>{await shelfPage();await run('document.querySelector("body > .nv-toolbar [data-nv-discover]").click()');await until('document.querySelector(".nv-hub-sources")');
   if(source){await run(`document.querySelector('.nv-hub-sources input[value="${source}"]').click()`);await sleep(600);}};
  /* 书架：加书、监视文件夹 */
  await shelfPage();await run('document.querySelector("body > .nv-toolbar [data-nv-add]").click()');await until('document.querySelector("[data-nv-import]")');
  await shot('shelf-add','.nv-drop,[data-nv-drop]','[data-nv-pick-folder],[data-nv-folder]');
  await run('window.watched=true');await shelfPage();await run('document.querySelector("body > .nv-toolbar [data-nv-add]").click()');await until('document.querySelector("[data-nv-import]")');
  await shot('shelf-watch','[data-nv-folders],.nv-folders');
  /* 发现、网文 */
  await hub('');await until('document.querySelector(".nv-discover-book")');await shot('shelf-discover','.nv-hub-sources');
  await hub('syosetu');await run(`const form=document.querySelector('[data-hub-search]');form.elements.q.value='星';form.requestSubmit()`);await until('document.querySelector("[data-nw-shelf]")');await shot('shelf-web','[data-nw-shelf]');
  /* 读书 */
  await run('await book()');await until('document.querySelector(".novel-reader p")');await sleep(900);await shot('shelf-read');
  await run('await window.reader.exit()');
  /* 我的书库：连接、浏览 */
  await hub('hosted');await until('document.querySelector(".nv-hosted-source")');await run(`window.cd=await connections('books',${L})`);await until('document.querySelector("dialog.remote-connections-dialog form")');
  await run(`const f=document.querySelector('.remote-connections-dialog form').elements;f.protocol.value='komga';f.protocol.dispatchEvent(new Event('change'));f.name.value='Komga';f.address.value='https://books.example.net';f.auth.value='basic';f.auth.dispatchEvent(new Event('change'));f.username.value='reader'`);
  await tall(true);await shot('cloud-connect');await tall(false);await run('window.cd.close?.();document.querySelector("dialog.remote-connections-dialog")?.remove()');
  await run('document.querySelector(".nv-hosted-source").click()');await until('document.querySelector(".nv-hosted-item")');await shot('cloud-books','.nv-hosted-item [data-read],.nv-hosted-item [data-download]');
  /* 我的网盘 / NAS：连接、下载（这两个对话框开在游戏库上，不在书架上） */
  await run('window.disposeNovel?.();window.disposeNovel=null;document.querySelector("#main").replaceChildren();document.querySelectorAll("body > .nv-toolbar").forEach(n=>n.remove())');
  await run(`window.gd=await connections('games',${L})`);await until('document.querySelector("dialog.remote-connections-dialog form")');
  await run(`const f=document.querySelector('.remote-connections-dialog form').elements;f.protocol.value='webdav';f.protocol.dispatchEvent(new Event('change'));f.name.value='NAS';f.address.value='https://nas.example.net/dav';f.auth.value='basic';f.auth.dispatchEvent(new Event('change'));f.username.value='player'`);
  await tall(true);await shot('cloud-nas');await tall(false);await run('window.gd.close?.();document.querySelector("dialog.remote-connections-dialog")?.remove()');
  await run(`window.rg=await storage(${L})`);await until('document.querySelector(".remote-entries li")');await shot('cloud-download');
 }finally{await cdp.stop();server.close();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
}
(async()=>{fs.mkdirSync(OUT,{recursive:true});if(PNG)fs.mkdirSync(PNG,{recursive:true});
 for(const lang of LANGS){if(ONLY!=='main')await game(lang);if(ONLY!=='game'&&!FULL)await main(lang);}
})().catch(e=>{console.error(e);process.exit(1);});

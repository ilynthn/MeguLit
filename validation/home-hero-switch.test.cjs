// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页主角牌（web/home-cards.js）2026-12-19 店主实测：
   - 换牌、换截图慢：取图慢（每张 300ms），翻到一张时前后两张的截图已经取回并解码好；点「下一部」，新的那张大图立刻有，不再去取它的图；点小图换大图也立刻换。
   - 悬停倾斜和点下去下沉都减到之前的 30%：悬停最多倾约 1°，按下缩得不超过 1.5%。
   - 预览图按界面语言取：中文界面先给中文版的截图，然后才是其他的（web/shot-language.js 一处决定）。
   在无头 Edge 里打开真实 web/ 界面，联网的回答都是假的，不联网。 */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const dataUrl=(w,h,a,b)=>'data:image/png;base64,'+png(w,h,a,b).toString('base64');
/* 每部四张截图：第 0、1 张是日文版的，第 2 张中文版，第 3 张英文版（发行版语言，home-feed 从 VNDB 带来） */
const LANGS=[['ja'],['ja'],['zh-Hans'],['en']];
const shots=id=>Array.from({length:4},(_,i)=>({url:`https://t.vndb.org/sf/${id}${i}.jpg`,thumb:`https://t.vndb.org/st/${id}${i}.jpg`,langs:LANGS[i]}));
const work=(vndb,title)=>({vndb,title,latin:title,zh:'',dev:'',devLatin:'',year:2015,released:'2015-04-01',rating:8,votes:800,chinese:false,genres:['drama'],themes:[],cover:`https://t.vndb.org/cv/${vndb}.jpg`,shots:shots(vndb),seed:false});

test('首页主角牌：换牌换图不等网络，悬停倾斜和按下下沉都是之前的 30%',{timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-home-hero-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{}});
 const works=['v1','v2','v3','v4','v5'].map((id,i)=>work(id,'作品 '+(i+1)));
 const feed={spotlight:works,hot:works,fresh:[],top:works,offline:false,manga:[]};
 const tall=dataUrl(120,160,[110,60,70],[230,200,170]),pics=new Map(),pic=url=>{if(!pics.has(url)){const n=pics.size;pics.set(url,dataUrl(320,180,[40+n*9%200,60+n*23%160,110],[230,200,170]));}return pics.get(url);};
 const asked=[];
 const call=service.call;
 service.call=(r,ms)=>{const a=r?.action||'';
  if(a==='home_feed')return Promise.resolve(r.genres?.length?{genre:[],offline:false}:feed);
  if(a==='home_image'){asked.push({url:r.url,at:Date.now()});return sleep(300).then(()=>/\/cv\//.test(r.url)?tall:pic(r.url));}
  if(a==='home_synopsis')return Promise.resolve({text:'',lang:'ja'});
  if(a==='sentences')return Promise.resolve([]);
  if(a==='charts_view')return Promise.resolve({state:'ok',items:[]});
  if(a==='novel_search_sources')return Promise.resolve({sources:[]});
  if(a==='detail_banner')return Promise.resolve(null);
  if(a==='remote_game_library')return Promise.resolve(r.operation==='state'?{jobs:[]}:{});
  return call(r,ms);};
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 await send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const until=async(js,label)=>{const deadline=Date.now()+60000;while(!await evaluate(js).catch(()=>false)){assert.ok(Date.now()<deadline,label);await sleep(200);}};
 await until(`!!document.querySelector('.hc-card.is-info .hc-shot.in')&&!document.querySelector('.hc-table').getAnimations({subtree:true}).some(x=>x.playState==='running')`,'第一张翻开、大图出来');
 await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();})`);
 /* 中文界面：主角牌的大图和第一个小图都是中文版那张 */
 {const first=await evaluate(`(()=>{const c=document.querySelector('.hc-card.is-info');return {big:c.querySelector('.hc-shot').dataset.url,id:c.dataset.hc};})()`);
  assert.equal(first.big,`https://t.vndb.org/sf/${first.id}2.jpg`,'中文界面先给中文版的截图');}
 /* 看第一张的时候，后台把前后两张备好 */
 await sleep(3000);
 const next=await evaluate(`(()=>{const c=[...document.querySelectorAll('.hc-card')],i=c.findIndex(x=>x.classList.contains('is-info'));return c[(i+1)%c.length].dataset.hc;})()`);
 const shown=async id=>evaluate(`(()=>{const i=document.querySelector('.hc-card[data-hc="${id}"] .hc-shot');return {src:!!i?.getAttribute('src'),decoded:!!i&&i.complete&&i.naturalWidth>0,url:i?.dataset.url||''};})()`);
 /* 换牌：点「下一部」，50ms 内新的那张大图已经在、已解码，点下以后没有再去取这张大图和小图（其余三张大图这时才开始备，给点小图用） */
 const mark=Date.now();
 await evaluate(`document.querySelector('.hc-nav[data-hc-step="1"]').click()`);await sleep(50);
 const quick=await shown(next),late=asked.filter(x=>x.at>=mark&&x.url.includes('/'+next)&&(x.url===quick.url||x.url.includes('/st/')));
 t.diagnostic('换牌 '+JSON.stringify({next,quick,late:late.map(x=>x.url)}));
 assert.deepEqual({src:quick.src,decoded:quick.decoded},{src:true,decoded:true},'点下一部 50ms 内，新的那张大图已经在、已解码');
 assert.deepEqual(late.map(x=>x.url),[],'点下一部以后不再去取那张牌显示的大图和小图');
 /* 换截图：翻开的这张四张大图都备好了，点第三张小图，大图立刻换 */
 await until(`document.querySelector('.hc-card[data-hc="${next}"]').classList.contains('is-info')&&!document.querySelector('.hc-table').getAnimations({subtree:true}).some(x=>x.playState==='running')`,'翻到下一部');
 await sleep(2000);
 const mark2=Date.now();
 const before=await evaluate(`document.querySelector('.hc-card.is-info .hc-shot').getAttribute('src')`);
 await evaluate(`document.querySelector('.hc-card.is-info .hc-thumb[data-hc-shot="2"]').click()`);await sleep(30);
 const swapped=await evaluate(`(()=>{const i=document.querySelector('.hc-card.is-info .hc-shot');return {changed:i.getAttribute('src')!==${JSON.stringify(before)},url:i.dataset.url,decoded:i.complete&&i.naturalWidth>0};})()`);
 t.diagnostic('换截图 '+JSON.stringify(swapped));
 assert.equal(swapped.changed&&swapped.decoded,true,'点小图 30ms 内大图换好');
 assert.deepEqual(asked.filter(x=>x.at>=mark2).map(x=>x.url),[],'点小图不去取图');
 /* 倾斜和下沉：指在主角牌左上角里面一点，倾角不超过约 1°；按下去缩小不超过 1.5%（首次启动的弹窗晚到，先关掉） */
 await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();})`);await sleep(300);
 const at=JSON.parse(await evaluate(`(()=>{const r=document.querySelector('.hc-card.is-info').getBoundingClientRect();return JSON.stringify([r.left+6,r.top+6]);})()`));
 const tilt=()=>evaluate(`(()=>{const f=document.querySelector('.hc-card.is-info .tv-face').style.transform,n=k=>Math.abs(parseFloat((f.match(new RegExp(k+'\\\\(([-\\\\d.]+)'))||[])[1]||0));return {rx:n('rotateX'),ry:n('rotateY'),scale:parseFloat((f.match(/scale\\(([\\d.]+)/)||[])[1]||1)};})()`);
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:at[0],y:at[1]});await sleep(700);
 const hover=await tilt();
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:at[0],y:at[1],button:'left',clickCount:1});await sleep(700);
 const press=await tilt();
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:at[0],y:at[1],button:'left',clickCount:1});
 t.diagnostic('倾斜 '+JSON.stringify({hover,press}));
 assert.ok(hover.rx>.5&&hover.rx<=1.2&&hover.ry<=1.2,'悬停在角上倾约 1°（之前 3.5°）：'+JSON.stringify(hover));
 assert.ok(press.scale>=.985&&press.scale<1&&press.rx<=1.4,'按下缩小不超过 1.5%、倾角不超过 1.4°（之前缩 4%、倾 5.6°）：'+JSON.stringify(press));
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 11-30: the game page opens 批評空間's reviews by default; when 批評空間 has none it falls back in order to VNDB,
   Steam, 2DFan, Bangumi. Loads the real game-reception.js in headless Edge with the order the game page passes and checks
   which platform's reviews get loaded and shown without any click. */
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {startEdge}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test('the game page opens the first platform with reviews in the order 批評空間, VNDB, Steam, 2DFan, Bangumi',{skip:!hasEdge},async t=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-review-default-'));
 let browser;
 t.after(async()=>{
  await browser?.stop();
  await fs.promises.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});
 });
 browser=await startEdge(profile);
 const reception=fs.readFileSync(path.join(__dirname,'../web/game-reception.js'),'base64');
 const detail=fs.readFileSync(path.join(__dirname,'../web/game-detail.js'),'utf8');
 const order=JSON.parse(detail.match(/bindReception\(target,\{[^}]*openFirst:(\[[^\]]*\])/)[1].replace(/'/g,'"'));
 const result=await browser.evaluate(`(async()=>{
  const {bindReception,receptionHTML}=await import('data:text/javascript;base64,${reception}');
  const all=['bangumi','twodfan','egs','vndb','steam'];
  let n=0;
  async function opened(available,empty=[]){
   const id='g'+(++n);
   const loaded=[];
   const api=async(action,request)=>{
    if(action==='game_reviews_summary')return {platforms:all.map(key=>({key,name:key,available:available.includes(key)}))};
    if(action==='game_reviews'){loaded.push(request.platform);if(empty.includes(request.platform))return {available:true,items:[],page:1,pages:0,total:0};return {available:true,items:[{id:'r',text:'Review from '+request.platform}],page:1,pages:1,total:1};}
    return {};
   };
   document.body.innerHTML=receptionHTML({},'zh',String,id);
   bindReception(document.body,{api,id,locale:'zh',esc:String,value:{},openFirst:${JSON.stringify(order)}});
   for(let i=0;i<50&&!document.querySelector('.review-list');i++)await new Promise(r=>setTimeout(r,20));
   const open=document.querySelector('[data-review-platform][aria-expanded="true"]')?.dataset.reviewPlatform||'';
   return {loaded,open,shown:document.querySelector('.review-list')?.textContent.trim()||''};
  }
  return {
   all:await opened(['bangumi','twodfan','egs','vndb','steam']),
   noEgs:await opened(['bangumi','twodfan','vndb','steam']),
   egsNoText:await opened(['bangumi','twodfan','egs','vndb','steam'],['egs']),
   onlyChinese:await opened(['bangumi','twodfan']),
   onlyBangumi:await opened(['bangumi']),
   none:await opened([]),
  };
 })()`);
 assert.deepEqual(order,['egs','vndb','steam','twodfan','bangumi']);
 assert.deepEqual(result.all.loaded,['egs'],'批評空間 opens first when it has reviews');
 assert.equal(result.all.open,'egs');
 assert.match(result.all.shown,/Review from egs/);
 assert.deepEqual(result.noEgs.loaded,['vndb'],'without 批評空間, VNDB opens');
 assert.deepEqual(result.egsNoText.loaded,['egs','vndb'],'批評空間 listed with a score but no written reviews falls back to VNDB');
 assert.equal(result.egsNoText.open,'vndb');
 assert.match(result.egsNoText.shown,/Review from vndb/);
 assert.deepEqual(result.onlyChinese.loaded,['twodfan'],'2DFan before Bangumi');
 assert.deepEqual(result.onlyBangumi.loaded,['bangumi']);
 assert.deepEqual(result.none.loaded,[],'nothing opens when no platform has reviews');
 assert.equal(result.none.open,'');
});

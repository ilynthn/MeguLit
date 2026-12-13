// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-13 (owner: 「右下角多放点游戏啊」) the cover strip at the bottom right of the home page holds as many covers as fit its
   width at full size, up to 12, on one line. In headless Edge on the real web/ UI with 14 games: a wide window shows more than 6
   covers, a narrow one shows fewer, and every shown cover sits inside the strip at the same size (none shrunk, wrapped or cut).
   Screenshots: MEGULIT_SHOTS=<dir> node --test validation/home-rail-fit.test.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SHOTS=process.env.MEGULIT_SHOTS||'';

const PROBE=`(()=>{const rail=document.querySelector('.tv-rail'),r=rail.getBoundingClientRect(),chips=[...rail.querySelectorAll('.tv-chip')];
 const shown=chips.filter(c=>getComputedStyle(c).display!=='none').map(c=>{const b=c.getBoundingClientRect();return {l:b.left,r:b.right,t:c.offsetTop,w:c.offsetWidth};});
 return {rail:{l:r.left,r:r.right},total:chips.length,shown,rows:new Set(shown.map(s=>s.t)).size,
  widths:chips.filter(c=>!c.classList.contains('on')&&getComputedStyle(c).display!=='none').map(c=>c.getBoundingClientRect().width)};})()`;

test('the home cover strip fills its width with full-size covers, up to 12, and drops the rest when narrow',{timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-rail-fit-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{}});
 for(let i=0;i<14;i++){const dir=path.join(temp,'games','g'+i);fs.mkdirSync(dir,{recursive:true});const exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'MZ');
  await service.call({action:'save_game',title:'テストゲーム '+(i+1),executable:exe});}
 const home=await service.call({action:'home'});
 for(const [i,g] of (home.games||[]).entries()){const file=path.join(temp,'c'+i+'.png');fs.writeFileSync(file,png(240,320,[60+i*12,90,200-i*9],[240,230,210]));
  await service.call({action:'game_cover',id:g.id,path:file});}
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 await send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
 const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
 await size(1920,1080);
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const deadline=Date.now()+60000;
 while(!await evaluate(`document.querySelectorAll('.tv-rail .tv-chip').length`).catch(()=>0)){assert.ok(Date.now()<deadline,'home page with its cover strip');await sleep(200);}
 await evaluate(`document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();})`);await sleep(800);
 const shot=async name=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,name+'.png'),Buffer.from(r.data,'base64'));};
 const check=(p,label)=>{assert.equal(p.rows,1,label+': one row '+JSON.stringify(p));assert.ok(Math.max(...p.widths)-Math.min(...p.widths)<1,label+': every cover the same width '+JSON.stringify(p));
  for(const s of p.shown)assert.ok(s.l>=p.rail.l-1&&s.r<=p.rail.r+1,label+': covers stay inside the strip '+JSON.stringify(p));};
 const wide=await evaluate(PROBE);await shot('wide-1920');
 assert.equal(wide.total,12,'the strip holds up to 12 of the 14 games');
 assert.ok(wide.shown.length>6,'a wide window shows more than 6 covers: '+wide.shown.length);check(wide,'1920');
 await size(1100,700);await sleep(800);
 const narrow=await evaluate(PROBE);await shot('narrow-1100');
 assert.ok(narrow.shown.length>=1&&narrow.shown.length<wide.shown.length,'a narrow window shows fewer covers: '+narrow.shown.length);check(narrow,'1100');
 assert.ok(Math.min(...narrow.widths)>=Math.min(...wide.widths)-1,'covers drop out instead of shrinking: '+JSON.stringify({wide:wide.widths,narrow:narrow.widths}));
 await size(1920,1080);await sleep(800);
 assert.equal((await evaluate(PROBE)).shown.length,wide.shown.length,'widening the window brings the covers back');
});

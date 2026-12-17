// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

/* 2026-12-17 (main CI: the library switch lost its arrival on slow runners, #2526). With the card wall on screen, inserting any
   element anywhere in the page and reading a style restyled the whole document: 211 ms on a fast desktop, every time the
   wall built a cover, every frame it did. The cause was a :has() on the root in web/titlebar-rows.css (taken out by #2507);
   validation/root-has-guard.test.cjs keeps any such rule out. This measures what a user pays for one inserted element while
   the wall is shown, against the same page with the wall's covers taken out of the document. */

async function openWall(t){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-has-recalc-')),data=path.join(temp,'data');fs.mkdirSync(data);
 let service,server,edge;
 t.after(async()=>{await edge?.stop();server?.close();await service?.stop();fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 try{edge=await startEdge(path.join(temp,'browser'));}catch(error){if(error.message==='EDGE_NOT_FOUND'){t.skip('Edge unavailable');return null;}throw error;}
 service=startService(data);
 for(let i=0;i<30;i++){
  const folder=path.join(temp,'games',String(i));fs.mkdirSync(folder,{recursive:true});const executable=path.join(folder,'game.exe');fs.writeFileSync(executable,'MZ');
  await service.call({action:'save_game',title:'Recalc fixture #'+i,executable});
 }
 for(const [i,game] of (await service.call({action:'home'})).games.entries()){
  const file=path.join(temp,'cover'+i+'.png');fs.writeFileSync(file,png(80,120,[40+i*7,60,200],[220,80+i*5,60]));
  await service.call({action:'game_cover',id:game.id,path:file});
 }
 server=await startWeb(service);const {send,evaluate}=edge;
 const wait=async(expression,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(expression))return;await sleep(25);}throw Error('Timed out: '+expression);};
 await send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await openAppPage(edge,'home',`http://127.0.0.1:${server.address().port}/#%7B%7D`);
 await evaluate(`document.documentElement.classList.remove('app-boot-pre');document.querySelectorAll('dialog').forEach(d=>{d.close();d.remove()});
  localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','wall');window.__megulitTest.navigate('library');1`);
 await wait("document.querySelectorAll('#library-results mg-cell:not([data-parked]) .library-card').length>=20");
 // the wall warms its spare covers in idle time; let that finish so the page is at rest
 await sleep(4000);
 await evaluate(`window.__insertCost=(runs=7)=>{const a=[];for(let k=0;k<runs;k++){const c=document.createElement('div');document.body.append(c);
  const t=performance.now();getComputedStyle(c).opacity;a.push(performance.now()-t);c.remove();getComputedStyle(document.body).opacity;}
  a.sort((x,y)=>x-y);return Math.round(a[runs>>1]*10)/10;};1`);
 return {evaluate};
}

test('with the card wall shown, inserting an element costs no more than on the same page without the wall', {timeout:180000}, async t=>{
 const page=await openWall(t);if(!page)return;const {evaluate}=page;
 const r=await evaluate(`(()=>{__insertCost(3);const wall=__insertCost();const plane=document.querySelector('#library-results .field-plane'),home=plane.parentNode;
  plane.remove();getComputedStyle(document.body).opacity;__insertCost(3);const bare=__insertCost();home.append(plane);getComputedStyle(document.body).opacity;
  return {wall,bare,elements:document.getElementsByTagName('*').length};})()`);
 t.diagnostic(JSON.stringify(r));
 assert.ok(r.elements>2000,'the wall is on screen with its covers: '+JSON.stringify(r));
 // Without the bug both are the cost of styling one element (a few ms on a runner); with it, the wall's is 10-30 times the other.
 assert.ok(r.wall<=r.bare*2+6,`one inserted element cost ${r.wall} ms with the wall shown against ${r.bare} ms without it (${r.elements} elements)`);
});

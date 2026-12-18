// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

/* Library view switch and library entrance, in the real web UI in headless Edge on fake data.
   2026-11-29 (owner recordings of 1.4.26): #1085 had replaced the switch with "fade the old view out completely, render,
   fade the new one in", so every switch painted frames with no library at all for the whole render, and the list and the
   wall lost their own motion; opening the library from another page showed the list or the tracks all at once. The test
   that came with #1085 only read DOM state at the replacement (and required the old view to be fully faded there), so it
   passed while the screen was empty. These tests look at what is presented: screencast frames for blank frames, and card
   positions over time for motion. */

// Saturated covers: the page chrome is dark and grey, so coloured pixels on screen are covers.
const COLOURS=[[[235,40,60],[60,70,235]],[[240,200,40],[220,50,160]],[[40,200,90],[40,90,230]],[[230,110,30],[150,40,220]],[[40,190,220],[230,50,90]]];

async function openLibrary(t,{games=5,view='list',slowCovers=false}={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-library-switch-')),data=path.join(temp,'data');fs.mkdirSync(data);
 let service,server,edge;
 t.after(async()=>{await edge?.stop();server?.close();await service?.stop();fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 try{edge=await startEdge(path.join(temp,'browser'));}catch(error){if(error.message==='EDGE_NOT_FOUND'){t.skip('Edge unavailable');return null;}throw error;}
 service=startService(data);
 for(let i=0;i<games;i++){
  const folder=path.join(temp,'games',String(i));fs.mkdirSync(folder,{recursive:true});const executable=path.join(folder,'game.exe');fs.writeFileSync(executable,'MZ');
  // "Name 2", "Name 3" read as one series and share a 合集 card (services/series-relations.cjs); "#2" keeps every game its own card
  await service.call({action:'save_game',title:'Switch fixture #'+i,executable});
 }
 for(const [i,game] of (await service.call({action:'home'})).games.entries()){
  const file=path.join(temp,'cover'+i+'.png');fs.writeFileSync(file,png(80,120,...COLOURS[i%COLOURS.length]));
  await service.call({action:'game_cover',id:game.id,path:file});
 }
 server=await startWeb(service);const {send,evaluate}=edge;
 const wait=async(expression,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(expression))return;await sleep(25);}throw Error('Timed out: '+expression);};
 await send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
 await evaluate(`document.documentElement.classList.remove('app-boot-pre');document.querySelectorAll('dialog').forEach(d=>{d.close();d.remove()});
  localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view',${JSON.stringify(view)});window.__megulitTest.navigate('home');`);
 // The motion module loads on idle; the entrance under test is the one a running app plays.
 await wait("(async()=>{try{await import('/library-switch-motion.js');return true;}catch{return false;}})()");
 await sleep(600);
 if(slowCovers){
  // Covers answer late, so the library arrives before them.
  await send('Fetch.enable',{patterns:[{urlPattern:'*cover*',requestStage:'Request'}]});
  edge.onEvent=m=>{if(m.method==='Fetch.requestPaused')setTimeout(()=>send('Fetch.continueRequest',{requestId:m.params.requestId}).catch(()=>{}),900);};
 }
 const settled="(async()=>!(await import('/library-switch-motion.js')).isBusy())()";
 return {edge,send,evaluate,wait,settled};
}

// Share of coloured pixels (any cover above ~15 % opacity on the dark page) below the top bar of a screencast frame,
// decoded in the page itself. The capsule (its coloured lamps) is masked out: mask is a page rectangle.
const COVER_SHARE=`window.__coverShare=async(data,mask)=>{const image=new Image();image.src='data:image/jpeg;base64,'+data;await image.decode();
 const w=image.naturalWidth,h=image.naturalHeight,c=new OffscreenCanvas(w,h),g=c.getContext('2d');g.drawImage(image,0,0);
 const k=w/innerWidth,top=Math.round(h*.1),px=g.getImageData(0,top,w,h-top).data;let hit=0;
 for(let i=0;i<px.length;i+=4){const x=(i/4)%w/k,y=(Math.floor(i/4/w)+top)/k;
  if(mask&&x>=mask.left&&x<=mask.right&&y>=mask.top&&y<=mask.bottom)continue;
  const hi=Math.max(px[i],px[i+1],px[i+2]),lo=Math.min(px[i],px[i+1],px[i+2]);if(hi>48&&hi-lo>26)hit++;}
 return hit/(px.length/4);};1`;
const BAR="(()=>{const r=document.querySelector('.field-search').getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};})()";

// What the page shows, sampled on every frame it paints for `ms` after `trigger` runs: how many covers are visible (loaded, in the
// window, not faded out) and where every card is. A frame is only painted after its animation-frame callback, so a frame without
// covers cannot reach the screen without a sample seeing it, however few frames a busy runner manages per second.
// Sampling goes on past `ms` while the expression `more` holds.
// 2026-12-18: the sample runs inside the frame it measures, so its own cost stretches that frame. It used to read the opacity of
// every ancestor of every cover (about 450 getComputedStyle calls on the wall, half of a frame's time at 20x throttling); the
// covers share most of their ancestors, so each element is read once per sample. Own opacity at or under .02 already decides.
const WATCH=(trigger,ms=1500,more='false')=>`(async()=>{window.__watch=[];const host=()=>document.querySelector('#library-results');
 const ids=new WeakMap();let made=0;const id=el=>{if(!ids.has(el))ids.set(el,++made);return ids.get(el);};
 const look=()=>{const h=host();if(!h)return {n:0,cards:[]};let n=0;const vw=innerWidth,vh=innerHeight;
  const seen=new Map(),opacity=e=>{if(!e||e===document.body)return 1;let o=seen.get(e);
   if(o===undefined){o=+getComputedStyle(e).opacity;if(o>.02)o*=opacity(e.parentElement);seen.set(e,o);}return o;};
  for(const img of h.querySelectorAll('img.cover')){const r=img.getBoundingClientRect();if(r.width<8||r.height<8||r.right<=0||r.bottom<=0||r.left>=vw||r.top>=vh||!img.complete||!img.naturalWidth)continue;
   if(opacity(img)>.02)n++;}
  return {n,cards:[...h.querySelectorAll('.library-card')].slice(0,40).map(c=>{const r=c.getBoundingClientRect();return [Math.round(r.left*10)/10,Math.round(r.top*10)/10,Math.round(r.width*10)/10,id(c)];})};};
 const t0=performance.now();${trigger};
 await new Promise(res=>{const tick=()=>{const t=performance.now()-t0,s=look();window.__watch.push({t,n:s.n,cards:s.cards});if(t<${ms}||(${more}))requestAnimationFrame(tick);else res();};requestAnimationFrame(tick);});
 return window.__watch.length;})()`;
// Waits (up to 4 s) for the page to paint at a reasonable rate, 20 fps or more (other tests may be hogging the runner), before sampling.
const CALM="(async()=>{const end=performance.now()+4000;for(;;){let n=0;const t0=performance.now();await new Promise(res=>{const f=()=>{n++;if(performance.now()-t0<400)requestAnimationFrame(f);else res();};requestAnimationFrame(f);});if(n>=8||performance.now()>end)return n;}})()";
// Samples in which some card is somewhere else than in the sample before it.
const movers=w=>w.filter((f,i)=>i&&f.cards.length&&f.cards.length===w[i-1].cards.length&&
 f.cards.some((c,k)=>Math.abs(c[0]-w[i-1].cards[k][0])+Math.abs(c[1]-w[i-1].cards[k][1])+Math.abs(c[2]-w[i-1].cards[k][2])>.5));
// The covers travel over a stretch of time, not in one jump: at least two samples caught them moving, spread over 100 ms or more.
const travelled=w=>{const m=movers(w);return m.length>=2&&m.at(-1).t-m[0].t>=100;};
// The same, counting only the view that arrives (the cards of the last sample): not the cut from one view to the next, and not
// the old view's own motion before it (the tracks drift).
const arrivers=w=>{const last=w.at(-1)?.cards.map(c=>c[3]).join()??'';return w.filter((f,i)=>i&&f.cards.length&&f.cards.map(c=>c[3]).join()===last&&
 w[i-1].cards.map(c=>c[3]).join()===last&&f.cards.some((c,k)=>Math.abs(c[0]-w[i-1].cards[k][0])+Math.abs(c[1]-w[i-1].cards[k][1])+Math.abs(c[2]-w[i-1].cards[k][2])>.5));};
const arrived=w=>{const m=arrivers(w);return m.length>=2&&m.at(-1).t-m[0].t>=100;};
const describe=w=>{const m=movers(w);return `${w.length} samples, ${m.length} with movement, over ${m.length?Math.round(m.at(-1).t-m[0].t):0} ms`;};
// An empty library on screen: three or more painted frames in a row without a visible cover (about 50 ms at 60 fps; counting
// frames rather than milliseconds keeps a slow runner's long gaps between frames from reading as an empty library).
// With `fromStart` the first sample counts too: a switch starts with covers on screen, so a blank first sample is the cut itself.
const emptyRun=(w,fromStart=false)=>{const first=fromStart?0:w.findIndex(f=>f.n>0);let run=[],worst=[];for(const f of w.slice(Math.max(0,first))){if(f.n===0)run.push(f);else run=[];if(run.length>worst.length)worst=[...run];}
 return {frames:worst.length,ms:worst.length?Math.round(worst.at(-1).t-worst[0].t):0};};
// 2026-12-18 (main CI on f57b8abdb, also 12-17 22:33, 22:59 and 23:25 UTC, and once when retried alone on a quiet runner: "covers
// move while the wall arrives on a slow machine (8 samples, 1 with the new view moving, over 0 ms): [63,249,1553,1815,...]"):
// CPU throttling slows the host down, so a fixed rate of 6 was a different machine on every host. On a Windows runner (software
// raster, a slower core) it painted one frame every 250 ms even with the switch over, slower than any PC MeguLit runs on, and no
// arrival of a few hundred ms can show motion there; 117259cf0 fails the same way on a developer PC throttled 40x. The machine
// is now the same everywhere: before each switch the host times a fixed piece of DOM and script work, and the rate is set so
// that this work takes SLOW_MS, 6x what it takes on the developer PC the test was written on (about 65 ms there). A host slower
// than that runs unthrottled.
const HOST_WORK=`(()=>{const box=document.createElement('div');box.style.cssText='position:fixed;left:-20000px;top:0;width:1200px;height:900px;contain:strict';
 document.body.append(box);const html='<div class="library-card"><span class="cover-frame"><img class="cover" alt=""></span><b>title</b><small>sub</small></div>'.repeat(300);
 const run=()=>{const t=performance.now();box.innerHTML=html;box.offsetHeight;for(const c of box.children)c.getBoundingClientRect();
  const a=[];for(let i=0;i<60000;i++)a.push((i*7919)%1013);a.sort((p,q)=>p-q);box.textContent='';box.offsetHeight;return performance.now()-t;};
 run();const times=[];for(let i=0;i<9;i++)times.push(run());box.remove();times.sort((p,q)=>p-q);return times[4];})()`;
const SLOW_MS=390;
async function slowMachine(t,send,evaluate){
 await send('Emulation.setCPUThrottlingRate',{rate:1});
 const host=await evaluate(HOST_WORK),rate=Math.min(20,Math.max(1,SLOW_MS/host));
 await send('Emulation.setCPUThrottlingRate',{rate});
 t.diagnostic(`host work ${Math.round(host)} ms, CPU slowed ${Math.round(rate*10)/10}x`);
}

// TEMPORARY CI PROBE (removed before merge): what a Windows runner measures, and how the switch fares at each throttle rate.
test('ci probe: host work and the arrival at each rate', {timeout:900000}, async t=>{
 const page=await openLibrary(t,{games:30});if(!page)return;const {send,evaluate,wait,settled}=page;
 await evaluate("window.__megulitTest.navigate('library');1");
 await wait("document.querySelectorAll('.library-grid .library-card').length===30");await sleep(1200);await wait(settled);
 for(const rate of [1,2,3,4,6,1,2,3,4,6]){
  for(const view of ['tracks','wall','list']){
   await send('Emulation.setCPUThrottlingRate',{rate:1});const host=await evaluate(HOST_WORK);
   await send('Emulation.setCPUThrottlingRate',{rate});await sleep(600);
   await evaluate(WATCH(`window.__switched=0;import('/library-switch-motion.js').then(async motion=>{while(!motion.isBusy())await new Promise(requestAnimationFrame);
    while(motion.isBusy())await new Promise(requestAnimationFrame);window.__switched=performance.now();});document.querySelector('.library-wall-toggle').click()`,
    300,'(!window.__switched||performance.now()-window.__switched<300)&&t<30000'));
   await send('Emulation.setCPUThrottlingRate',{rate:1});
   await wait(settled);await sleep(300);
   const w=await evaluate('window.__watch'),m=arrivers(w),gaps=w.slice(1).map((f,i)=>f.t-w[i].t).sort((x,y)=>x-y);
   console.log('CIPROBE '+JSON.stringify({rate,view,host:Math.round(host),samples:w.length,movers:m.length,span:m.length?Math.round(m.at(-1).t-m[0].t):0,ok:view==='tracks'||arrived(w),medianGap:Math.round(gaps[gaps.length>>1]||0),t:w.map(f=>Math.round(f.t))}));
  }
 }
});

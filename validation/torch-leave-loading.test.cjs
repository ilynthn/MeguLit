// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-11-28 user: 现在点传火碑会卡住强制加载 不让切走.
   Hold the first build slice after the renderer exists. Verify 首页 opens with that slice still pending,
   then resume the slice and check that the unfinished hall releases its WebGL context. */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const {renderTemp}=require('./helpers/render-temp.cjs');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const CI=!!process.env.CI;

const TRACK=`
 window.__gl=[];
 const getContext=HTMLCanvasElement.prototype.getContext;
 let holdNextSlice=false;
 HTMLCanvasElement.prototype.getContext=function(type,...rest){
  const context=getContext.call(this,type,...rest);
  if(context&&/webgl/.test(type)&&this.classList.contains('tm-canvas')&&!__gl.includes(context)){
   __gl.push(context);
   holdNextSlice=!!window.__holdBuild;
  }
  return context;
 };
 const later=setTimeout;
 window.setTimeout=function(fn,ms,...rest){
  if(ms!==0||!holdNextSlice||typeof fn!=='function')return later.call(this,fn,ms,...rest);
  holdNextSlice=false;
  return later.call(this,()=>{
   window.__resumeBuild=()=>{
    window.__resumeBuild=null;
    window.__holdBuild=false;
    return fn(...rest);
   };
  },ms);
 };
`;
const HOME=`!!document.querySelector('[data-route="home"][aria-current="page"]')&&!document.querySelector(".torch-monument, main.torch-page")`;
const HALL_READY='!!document.querySelector(".torch-monument .tm-canvas:not([inert])")';
const BUILD_HELD='typeof window.__resumeBuild==="function"';
const RELEASED='__gl.length>0&&__gl.every(context=>context.isContextLost())';
async function waitForHeldBuild(wait){
 const state=await wait(`(${BUILD_HELD})?'held':(${HALL_READY})?'ready':document.querySelector('main #retry')?'retry':null`);
 assert.equal(state,'held','hall must yield after creating its renderer, before it is ready');
}

async function session(run){
 const temp=renderTemp('megulit-torch-leave-');
 const service=startService(temp.dir);
 let web,cdp;
 try{
  web=await startWeb({warm:service.warm,call:request=>{
   if(request.action==='torch_page')return {ok:true,total:2,items:[{torchNo:1,name:'First',game:'Public work fixture'},{torchNo:2,name:'Second'}]};
   if(request.action.startsWith('torch_'))return {ok:true,items:[],available:false};
   return service.call(request);
  }});
  cdp=await startEdge(path.join(temp.dir,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await cdp.send('Page.addScriptToEvaluateOnNewDocument',{source:TRACK});
  await openAppPage(cdp, 'home', 'http://127.0.0.1:'+web.address().port+'/');
  const evaluate=expression=>cdp.evaluate(expression);
  async function wait(expression,ms=CI?180000:30000){
   const deadline=Date.now()+ms;
   for(;;){const value=await evaluate(expression);if(value)return value;if(Date.now()>deadline)throw Error('timed out: '+expression);await pause(40);}
  }
  await evaluate('document.querySelector("#reader-notice")?.remove();document.querySelectorAll("dialog[open]").forEach(d=>d.close());');
  const home=await evaluate('(()=>{const r=document.querySelector("[data-route=home]").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
  /* A real mouse click checks that the top bar remains usable while the hall is loading. */
  const clickHome=async()=>{for(const type of ['mousePressed','mouseReleased'])await cdp.send('Input.dispatchMouseEvent',{type,x:home.x,y:home.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});};
  const hallState=`(async()=>{const m=await import('./torch-monument.js');return {kept:['zh','en','ja'].some(l=>m.hasTorchMonument(l)),
   live:__gl.filter(c=>!c.isContextLost()).length,contexts:__gl.length,builds:performance.getEntriesByName('torch:build-scene').length};})()`;
  await run({evaluate,wait,clickHome,hallState});
 }finally{
  try{await cdp?.stop();}catch{}
  web?.close();
  await service.stop();
  temp.remove();
 }
}

test('leaving 传火碑 switches home before the hall can finish loading and releases its WebGL context',{timeout:CI?400000:120000},async()=>{
 await session(async({evaluate,wait,clickHome,hallState})=>{
  await evaluate('window.__holdBuild=true;(async()=>{document.querySelector("[data-route=library]").click();for(let i=0;i<200&&!document.querySelector("#torch-entry");i++)await new Promise(r=>setTimeout(r,50));document.querySelector("#torch-entry").click();})()');
  await waitForHeldBuild(wait);
  assert.equal(await evaluate(HALL_READY),false);
  assert.equal((await evaluate(hallState)).live,1);
  await clickHome();
  await wait(HOME);
  // The partial renderer is still local to buildScene. Its slice performs the cleanup after resuming.
  assert.equal(await evaluate(BUILD_HELD),true);
  assert.equal((await evaluate(hallState)).live,1);
  await evaluate('window.__resumeBuild()');
  await wait(RELEASED);
  const after=await evaluate(hallState);
  assert.deepEqual({kept:after.kept,builds:after.builds,live:after.live},{kept:false,builds:0,live:0},JSON.stringify(after));
 });
});

const openHall='(async()=>{document.querySelector("[data-route=library]").click();for(let i=0;i<200&&!document.querySelector("#torch-entry");i++)await new Promise(r=>setTimeout(r,50));document.querySelector("#torch-entry").click();})()';
const hallReady='document.querySelector(".tm-canvas")?.inert === false';
const hallResult=hallReady+' ? "3D" : document.querySelector("main #retry") ? "retry" : document.querySelector(".tm-simple") ? "list" : ""';

test('35 texture decodes tolerate transient failures and open the 3D hall',{timeout:CI?400000:120000},async()=>{
 await session(async({evaluate,wait})=>{
  await evaluate(`(()=>{
   const decode=HTMLImageElement.prototype.decode, attempts=new Map();
   let pending=0;
   window.__decodeStats={peak:0,unique:0,retried:0};
   HTMLImageElement.prototype.decode=async function(){
    if(!this.src.includes('/assets/torch/'))return decode.call(this);
    const count=(attempts.get(this.src)||0)+1;
    attempts.set(this.src,count);
    const intermittent=count===1 && [3,8,17,23,34].includes(attempts.size);
    if(count===2)window.__decodeStats.retried++;
    window.__decodeStats.unique=attempts.size;
    window.__decodeStats.peak=Math.max(window.__decodeStats.peak,++pending);
    try{
     await new Promise(resolve=>setTimeout(resolve,0));
     if(pending>2 || intermittent)throw Error('transient decode failure');
     return await decode.call(this);
    }finally{pending--;}
   };
  })()`);
  await evaluate(openHall);
  assert.equal(await wait(hallResult),'3D');
  assert.deepEqual(await evaluate('window.__decodeStats'),{peak:2,unique:35,retried:5});
  await wait('performance.getEntriesByName("torch:first-frame").length');
 });
});

for(const [failure,injection] of [
 ['missing asset',`const fetchOriginal=fetch;window.fetch=(url,...args)=>String(url).endsWith('/ao.bin')?Promise.resolve(new Response('',{status:404})):fetchOriginal(url,...args);`],
 ['version mismatch',`const fetchOriginal=fetch;window.fetch=async(url,...args)=>{const r=await fetchOriginal(url,...args);if(!String(url).endsWith('/assets/torch/manifest.json'))return r;return Response.json({...await r.json(),hash:'old'});};`],
 ['persistent decode failure',`const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=function(){return this.src.includes('/assets/torch/')?Promise.reject(Error('bad texture')):decode.call(this);};`],
 ['WebGL2 creation failure',`const getContext=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:getContext.call(this,type,...args);};`],
 ['scene construction failure',`WebGL2RenderingContext.prototype.drawElements=function(){throw Error('scene build draw failed');};`],
 ['shader failure',`const shaderSource=WebGL2RenderingContext.prototype.shaderSource;WebGL2RenderingContext.prototype.shaderSource=function(shader,source){return shaderSource.call(this,shader,source.includes('uAoVol')?'invalid shader':source);};`]
]){
 test('torch route offers retry after '+failure,{timeout:CI?400000:120000},async()=>{
  await session(async({evaluate,wait,hallState})=>{
   await evaluate('(()=>{'+injection+'})()');
   await evaluate(openHall);
   assert.equal(await wait(hallResult),'retry');
   assert.equal(await evaluate('document.querySelector(".tm-list")'),null);
   assert.equal((await evaluate(hallState)).live,0);
  });
 });
}

test('after ten seconds the hall still shows progress without a switch to a list',{timeout:CI?400000:120000},async()=>{
 await session(async({evaluate,wait,clickHome})=>{
  await evaluate('window.__holdBuild=true;'+openHall);
  await waitForHeldBuild(wait);
  await pause(10100);
  assert.equal(await evaluate('document.querySelector(".tm-simple-go")?.hidden !== false'),true);
  assert.match(await evaluate('document.querySelector(".tm-status").textContent'),/\d+%/);
  await clickHome();
  await wait(HOME);
  await evaluate('window.__resumeBuild()');
  await wait(RELEASED);
 });
});

test('a hall that has finished loading is kept when 传火碑 is left and shown again without a rebuild',{timeout:CI?400000:120000},async()=>{
 await session(async({evaluate,wait,clickHome,hallState})=>{
  await evaluate('(async()=>{document.querySelector("[data-route=library]").click();for(let i=0;i<200&&!document.querySelector("#torch-entry");i++)await new Promise(r=>setTimeout(r,50));document.querySelector("#torch-entry").click();})()');
  await wait(HALL_READY);
  await clickHome();
  await wait(HOME);
  const left=await evaluate(hallState);
  assert.deepEqual({kept:left.kept,builds:left.builds,live:left.live},{kept:true,builds:1,live:1},JSON.stringify(left));
  await evaluate('(async()=>{document.querySelector("[data-route=library]").click();for(let i=0;i<200&&!document.querySelector("#torch-entry");i++)await new Promise(r=>setTimeout(r,50));document.querySelector("#torch-entry").click();})()');
  await wait(HALL_READY);
  const back=await evaluate(hallState);
  assert.equal(back.builds,1);
  /* no new WebGL context: the same hall came back */
  assert.equal(back.contexts,left.contexts);
  assert.equal(back.live,1);
 });
});

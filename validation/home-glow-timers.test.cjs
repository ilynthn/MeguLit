// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (owner: 一打开 MeguLit 风扇就开始疯狂转) the home glow steps its six blurred blobs GLOW_FPS times a second from one
   timer (web/grimoire.js). A blob whose drift finished started its next drift during the step, found no timer and started a second
   chain; every finished drift added a chain that never stopped, so after a few minutes on the home page the blobs were redrawn
   thousands of times a second (owner's copy: renderer about one core, WebView GPU process about one core).
   This test opens the real grimoire.js in headless Edge (focused, in view, so the glow plays), lets dozens of drifts finish and checks
   that the blobs keep moving, never more than one step timer is pending, and the page steps about GLOW_FPS times a second. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {launch}=require('../services/cardinal/cdp.cjs');
const web=path.join(__dirname,'../web');
const origin='https://home-glow.invalid';
const types={'.css':'text/css','.js':'text/javascript','.json':'application/json'};

function png(w,h){
 const rows=[];for(let y=0;y<h;y++){const row=Buffer.alloc(1+w*3);for(let x=0;x<w;x++){row[1+x*3]=x<w/2?200:40;row[2+x*3]=y<h/2?60:170;row[3+x*3]=90;}rows.push(row);}
 const crc=b=>{let c=~0;for(const v of b){c^=v;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return ~c>>>0;};
 const chunk=(type,data)=>{const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const td=Buffer.concat([Buffer.from(type),data]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([len,td,c]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(Buffer.concat(rows))),chunk('IEND',Buffer.alloc(0))]);
}
/* fast drifts (--glow-speed 8: 0.3-0.7 s each), so many finish within the test */
const html='<!doctype html><html lang="zh-CN" data-theme="dark" style="--glow-speed:8"><head><meta charset="utf-8"><link rel="stylesheet" href="'+origin+'/grimoire.css"></head><body><div class="grimoire-glow"></div></body></html>';
/* counts the glow's step timers before the module loads: pending now, the most ever pending, and steps run */
const COUNT=`(()=>{const live=new Set(),P=window.__glowTimers={max:0,steps:0,live};const st=window.setTimeout,ct=window.clearTimeout;
 window.setTimeout=function(fn,ms,...a){if(typeof fn!=='function'||fn.name!=='stepDrifts')return st.call(this,fn,ms,...a);let id;
  id=st.call(this,()=>{live.delete(id);P.steps++;fn();},ms);live.add(id);P.max=Math.max(P.max,live.size);return id;};
 window.clearTimeout=function(id){live.delete(id);return ct.call(this,id);};})()`;

test('home glow: one step timer however many drifts finish; the blobs keep drifting about GLOW_FPS steps a second',async()=>{
 const browser=await launch({viewport:{width:1280,height:800}}),page=browser.page;
 try{
  page.route(url=>{const u=new URL(url);if(u.origin!==origin)return 'abort';if(u.pathname==='/probe.html')return {body:Buffer.from(html),headers:{'content-type':'text/html; charset=utf-8'}};
   const file=path.resolve(web,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return {status:404,body:''};
   return {body:fs.readFileSync(file),headers:{'content-type':types[path.extname(file)]||'application/octet-stream'}};});
  await page.c.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await page.addInitScript(COUNT);
  await page.goto(origin+'/probe.html');
  const cover='data:image/png;base64,'+png(48,72).toString('base64');
  await page.evaluate(`(async()=>{const m=await import('${origin}/grimoire.js');m.paintGlow(${JSON.stringify(cover)});return true;})()`);
  await page.waitForFunction(()=>document.querySelectorAll('.grimoire-glow .ember').length===6&&document.documentElement.dataset.ui==='active',undefined,{timeout:10000});
  const where=()=>[...document.querySelectorAll('.grimoire-glow .ember')].map(b=>b.style.transform).join('|');
  const before=await page.evaluate(where);
  await new Promise(r=>setTimeout(r,5000));
  const start=await page.evaluate(()=>window.__glowTimers.steps);
  await new Promise(r=>setTimeout(r,3000));
  const {steps,max,pending,moved}=await page.evaluate(`(()=>{const P=window.__glowTimers;return {steps:P.steps-${start},max:P.max,pending:P.live.size,moved:(${where})()!==${JSON.stringify(before)}};})()`);
  assert.ok(moved,'the glow blobs keep drifting');
  assert.equal(pending,1,'one step timer is pending while the glow plays');
  assert.equal(max,1,'never more than one step timer pending (each finished drift used to start another chain)');
  // GLOW_FPS is 30: 3 s of playing is about 90 steps; timer clamping only makes it fewer
  assert.ok(steps>=30&&steps<=100,'about GLOW_FPS steps a second, got '+steps+' in 3 s');
 }finally{await browser.close();}
});

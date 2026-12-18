// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');

test('切页和缩放在同一帧只定位一次顶栏，正文选中状态不触发测量',async t=>{
  const browser=await launch();
  t.after(()=>browser.close());
  const page=browser.page,origin='https://ink.invalid';
  const html='<!doctype html><div class="titlebar" style="position:relative;padding-left:24px">'+
    '<button class="top-tab" aria-current="page">首页</button><button class="top-tab">作品库</button>'+
    '<span class="tab-ink" style="position:absolute;left:0"></span></div><main><button>作品</button></main>';
  page.route(url=>{
    const u=new URL(url);
    if(u.origin!==origin)return 'abort';
    if(u.pathname==='/')return {body:Buffer.from(html),headers:{'content-type':'text/html; charset=utf-8'}};
    if(!/^\/[\w-]+\.js$/.test(u.pathname))return 'abort';
    return {body:fs.readFileSync(path.join(__dirname,'../web',u.pathname)),headers:{'content-type':'text/javascript'}};
  });
  await page.goto(origin+'/');
  const result=await page.evaluate(async()=>{
    const {moveTabInk}=await import('/grimoire.js');
    const [first,last]=document.querySelectorAll('.top-tab'),ink=document.querySelector('.tab-ink');
    const frame=()=>new Promise(requestAnimationFrame);
    const rect=Element.prototype.getBoundingClientRect;
    let reads=0;
    for(const tab of [first,last])tab.getBoundingClientRect=function(){reads++;return rect.call(this);};
    moveTabInk();
    await document.fonts.ready;await frame();await frame();
    reads=0;
    document.querySelector('main button').setAttribute('aria-current','true');
    await Promise.resolve();await frame();
    const unrelated=reads;
    reads=0;
    first.removeAttribute('aria-current');
    last.setAttribute('aria-current','page');
    moveTabInk();moveTabInk();
    dispatchEvent(new Event('resize'));
    const sync=reads;
    await frame();
    const changes=reads;
    const r=rect.call(last),centered=Math.abs(rect.call(ink).left-r.left-r.width/2)<.1;
    first.style.width='144px';
    document.fonts.dispatchEvent(new Event('loadingdone'));
    await frame();
    const shifted=rect.call(last),fontAligned=Math.abs(rect.call(ink).left-shifted.left-shifted.width/2)<.1;
    last.removeAttribute('aria-current');
    await Promise.resolve();await frame();
    return {unrelated,sync,changes,centered,fontAligned,hidden:ink.style.opacity==='0'};
  });
  assert.deepEqual(result,{unrelated:0,sync:0,changes:1,centered:true,fontAligned:true,hidden:true});
});

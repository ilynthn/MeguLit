// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01: with the start notice open, pressing the window's × opened 「关闭 MeguLit」 under the notice: nothing seemed to happen.
   Real windows with every stylesheet of web/index.html in headless Edge, real mouse and keys: whichever window opened last is on
   top and takes the clicks. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const web=path.join(__dirname,'../web'),origin='https://close-top.invalid';
const styles=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>m[1]);
const types={'.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const html='<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="utf-8">'+styles.map(f=>`<link rel="stylesheet" href="${origin}/${f}">`).join('')+'</head><body><main class="main"></main></body></html>';

test('「关闭 MeguLit」 opens above a window that is already open, can be clicked there, and Esc closes only it',async t=>{
 const browser=await launch({viewport:{width:1280,height:820}}),page=browser.page;t.after(()=>browser.close());
 page.route(url=>{const u=new URL(url);if(u.origin!==origin)return 'abort';if(u.pathname==='/probe.html')return {body:Buffer.from(html),headers:{'content-type':'text/html; charset=utf-8'}};
  const file=path.resolve(web,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return {status:404,body:''};return {body:fs.readFileSync(file),headers:{'content-type':types[path.extname(file)]||'application/octet-stream'}};});
 await page.goto(origin+'/probe.html');
 const run=js=>page.evaluate(new Function('return (async()=>{'+js+'})()')),settle=()=>new Promise(r=>setTimeout(r,500));
 const click=async sel=>{const at=await run(`const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}`);
  for(const type of ['mousePressed','mouseReleased'])await page.c.send('Input.dispatchMouseEvent',{type,...at,button:'left',clickCount:1});};
 const top=sel=>run(`const d=document.querySelector(${JSON.stringify(sel)}),r=d.getBoundingClientRect(),e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return d.contains(e)`);
 const ask=`window.__choice='open';(await import('${origin}/grimoire.js')).closeDialog('zh').then(v=>{window.__choice=v;});`;
 await run(`(await import('${origin}/feedback-ui.js')).mountDevNotice({api:async()=>[],locale:'zh',esc:s=>String(s),version:'1.4.49',force:true});`);
 await run(ask);await settle();
 assert.equal(await top('.grimoire-modal'),true,'the close choice is the window on top');
 await click('.grimoire-modal .opt:nth-child(2)');await click('.grimoire-modal [data-x=ok]');await settle();
 assert.deepEqual(await run('return window.__choice'),{tray:false,remember:false},'彻底退出 then 确定 is what was clicked');
 assert.equal(await run("return !!document.querySelector('.grimoire-modal')"),false,'it is gone afterwards');
 assert.equal(await top('dialog.dev-notice'),true,'the notice is usable again');
 await run(ask);await settle();
 for(const type of ['rawKeyDown','keyUp'])await page.c.send('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await settle();
 assert.deepEqual(await run("return [window.__choice,!!document.querySelector('.grimoire-modal'),document.querySelector('dialog.dev-notice')?.open===true]"),[null,false,true],'Esc cancels the close choice and leaves the notice');
 /* the other way round: a window opened over the close choice is the one on top */
 await run(ask);await run(`(await import('${origin}/nsfw.js')).confirmAdult({locale:'zh',esc:s=>String(s)});`);await settle();
 assert.equal(await top('dialog.nsfw-ask'),true,'the later window is on top');
});

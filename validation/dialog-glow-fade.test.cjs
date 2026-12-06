// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-07 (user: 这个地方的发光边缘渐变有无问题): hovering the glass pill in a window's foot row (使用教程 完成, the start
   notice 下一步, the close and adult confirms, first run, 我的网盘) lit a red glow 12px below the pill with a 32px blur. The window
   clips its content, so the glow was cut off in a straight line along the window's bottom edge and its corner; and the pill's top
   rim was a white sheen over the red line while the bottom rim was red only. This test opens the real windows (every stylesheet
   of web/index.html, headless Edge with its own temporary profile), hovers each primary with the mouse and checks that its whole
   glow ends inside the window with room to spare, and that the hot rim's top highlight is red, not white.
   MEGULIT_SHOT_DIR=<folder> saves the before / after hover crops used for the PR. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const web=path.join(__dirname,'../web');
const origin='https://glow-fade.invalid';
const styles=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>m[1]);
const types={'.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const html=theme=>'<!doctype html><html lang="zh-CN" data-theme="'+theme+'"><head><meta charset="utf-8">'+styles.map(f=>`<link rel="stylesheet" href="${origin}/${f}">`).join('')+'</head><body><main class="main"></main></body></html>';
const ROOM=4;

/* each window: open it, return the selector of the primary to hover */
const WINDOWS={
 tutorial:`const m=await import(o+'/feedback-ui.js');m.mountDevNotice({api:async()=>[],locale:'zh',esc,version:'1.4.37',force:true});
  const d=document.querySelector('dialog.dev-notice');d.querySelectorAll('.dev-notice-page').forEach(p=>p.hidden=p.dataset.page!=='2');return '.dev-notice-page[data-page="2"] [data-ok]';`,
 notice:`const m=await import(o+'/feedback-ui.js');m.mountDevNotice({api:async()=>[],locale:'zh',esc,version:'1.4.37',force:true});return '.dev-notice-page[data-page="1"] [data-next]';`,
 close:`(await import(o+'/grimoire.js')).closeDialog('zh');return '.grimoire-modal [data-x=ok]';`,
 adult:`(await import(o+'/nsfw.js')).confirmAdult({locale:'zh',esc});return 'dialog.nsfw-ask [data-yes]';`,
 first:`(await import(o+'/first-run.js')).maybeFirstRun({gamesCount:0,api,invoke:async()=>null,locale:'zh',esc,toast:()=>{}});const b=document.querySelector('dialog.first-run [data-scan]');b.disabled=false;return 'dialog.first-run [data-scan]';`,
 nas:`(await import(o+'/remote-connections.js')).openConnections('books',null,{api,locale:'zh'});return 'dialog.remote-connections-dialog .rc-actions button[type=submit]';`,
};
/* sRGB channels 0-255 of a computed colour, whether it reads rgb(...) or color(srgb 0-1 ...) */
const channels=c=>{const n=(c.match(/-?\d+(\.\d+)?/g)||[]).map(Number);return /^color\(srgb/.test(c)?n.slice(0,3).map(v=>v*255):n.slice(0,3);};

/* the glow of the hovered pill against every box between it and the window that clips (the window itself included) */
const MEASURE=sel=>`(()=>{
 const el=document.querySelector(${JSON.stringify(sel)}),s=getComputedStyle(el),r=el.getBoundingClientRect(),btnR=Math.min(parseFloat(s.borderTopLeftRadius)||0,r.height/2);
 const parts=[];let depth=0,cur='';for(const ch of s.boxShadow){if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&!depth){parts.push(cur.trim());cur='';}else cur+=ch;}if(cur.trim())parts.push(cur.trim());
 const shadows=parts.filter(p=>p!=='none').map(p=>{const color=(p.match(/(?:rgba?|color|oklab|lab)\\([^)]*\\)/)||[''])[0],n=p.replace(color,'').match(/-?[\\d.]+px/g).map(parseFloat);
  const a=color.match(/,\\s*([\\d.]+)\\)$/)||color.match(/\\/\\s*([\\d.]+)\\)$/);return {inset:/inset/.test(p),color,alpha:a?Number(a[1]):1,x:n[0]||0,y:n[1]||0,blur:n[2]||0,spread:n[3]||0};});
 const outer=shadows.filter(v=>!v.inset&&v.alpha>0);
 const ext={top:0,right:0,bottom:0,left:0};for(const v of outer){ext.top=Math.max(ext.top,-v.y+v.spread+v.blur);ext.bottom=Math.max(ext.bottom,v.y+v.spread+v.blur);ext.left=Math.max(ext.left,-v.x+v.spread+v.blur);ext.right=Math.max(ext.right,v.x+v.spread+v.blur);}
 const glow={left:r.left-ext.left,top:r.top-ext.top,right:r.right+ext.right,bottom:r.bottom+ext.bottom},glowR=btnR+Math.max(ext.top,ext.right,ext.bottom,ext.left);
 const inside=(x,y,b,rad)=>{if(x<b.left||x>b.right||y<b.top||y>b.bottom)return false;const cx=Math.min(Math.max(x,b.left+rad),b.right-rad),cy=Math.min(Math.max(y,b.top+rad),b.bottom-rad);return Math.hypot(x-cx,y-cy)<=rad+.01;};
 const outline=[];const gr=Math.min(glowR,(glow.right-glow.left)/2,(glow.bottom-glow.top)/2);
 for(const [cx,cy,a0] of [[glow.left+gr,glow.top+gr,180],[glow.right-gr,glow.top+gr,270],[glow.right-gr,glow.bottom-gr,0],[glow.left+gr,glow.bottom-gr,90]])for(let a=a0;a<=a0+90;a+=5)outline.push([cx+gr*Math.cos(a*Math.PI/180),cy+gr*Math.sin(a*Math.PI/180)]);
 const clips=[];for(let n=el.parentElement;n&&n!==document.documentElement;n=n.parentElement){const c=getComputedStyle(n);if(c.overflowX==='visible'&&c.overflowY==='visible'&&n.tagName!=='DIALOG')continue;
  const b=n.getBoundingClientRect(),bl=parseFloat(c.borderLeftWidth),bt=parseFloat(c.borderTopWidth),br=parseFloat(c.borderRightWidth),bb=parseFloat(c.borderBottomWidth);
  const box={left:b.left+bl+${ROOM},top:b.top+bt+${ROOM},right:b.right-br-${ROOM},bottom:b.bottom-bb-${ROOM}},rad=Math.max(0,(parseFloat(c.borderBottomRightRadius)||0)-Math.max(br,bb));
  const out=outline.filter(([x,y])=>!inside(x,y,box,rad));
  clips.push({who:n.tagName.toLowerCase()+'.'+[...n.classList].join('.'),gapBottom:+(b.bottom-bb-glow.bottom).toFixed(1),gapRight:+(b.right-br-glow.right).toFixed(1),out:out.length});
  if(n.tagName==='DIALOG'||n.classList.contains('grimoire-modal'))break;}
 const top=shadows.find(v=>v.inset&&v.y>0);
 return {hover:el.matches(':hover'),boxShadow:s.boxShadow,ext,clips,topRim:top?top.color:'',rect:{x:r.left,y:r.top,w:r.width,h:r.height}};})()`;

for(const theme of ['dark','light'])test(`foot-row pill glow (${theme}): fades out inside the window on hover, the hot rim lights red`,async()=>{
 const browser=await launch({viewport:{width:1360,height:900}}),page=browser.page;
 const shots=process.env.MEGULIT_SHOT_DIR||'';
 try{
  page.route(url=>{const u=new URL(url);if(u.origin!==origin)return 'abort';if(u.pathname==='/probe.html')return {body:Buffer.from(html(theme)),headers:{'content-type':'text/html; charset=utf-8'}};const file=path.resolve(web,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return {status:404,body:''};return {body:fs.readFileSync(file),headers:{'content-type':types[path.extname(file)]||'application/octet-stream'}};});
  await page.goto(origin+'/probe.html');
  const problems=[];
  for(const [name,open] of Object.entries(WINDOWS)){
   const sel=await page.evaluate(new Function('o',`return (async()=>{document.querySelectorAll('dialog,.grimoire-modal').forEach(d=>{try{d.close?.();}catch{}(d.closest('.grimoire-modal')?.parentElement||d).remove();});localStorage.clear();const esc=s=>String(s),api=async()=>[];${open}})()`),origin);
   await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>setTimeout(r,450));});
   const box=await page.evaluate(new Function(`return ${MEASURE(sel)}`));
   const crop=async tag=>{if(!shots)return;fs.mkdirSync(shots,{recursive:true});const clip={x:Math.max(0,box.rect.x-60),y:Math.max(0,box.rect.y-40),width:box.rect.w+120,height:box.rect.h+100,scale:2};const d=await page.c.send('Page.captureScreenshot',{format:'png',clip});fs.writeFileSync(path.join(shots,`${name}-${theme}-${tag}.png`),Buffer.from(d.data,'base64'));};
   await new Promise(r=>setTimeout(r,350));await crop('rest');
   await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:box.rect.x+box.rect.w/2,y:box.rect.y+box.rect.h/2});
   await new Promise(r=>setTimeout(r,450));
   const hot=await page.evaluate(new Function(`return ${MEASURE(sel)}`));await crop('hover');
   for(const c of box.clips)if(c.out)problems.push(`${name}: resting shadow (${box.boxShadow}) reaches within ${ROOM}px of ${c.who}: ${c.gapBottom}px below, ${c.gapRight}px right`);
   if(!hot.hover){problems.push(`${name}: the mouse is not over the pill`);continue;}
   if(!hot.clips.length)problems.push(`${name}: no clipping window found above the pill`);
   for(const c of hot.clips)if(c.out)problems.push(`${name}: hover glow (${hot.boxShadow}) reaches within ${ROOM}px of ${c.who}: ${c.gapBottom}px below, ${c.gapRight}px right`);
   if(theme==='dark'){const m=channels(hot.topRim);if(!(m.length===3&&m[0]>m[1]+40&&m[0]>m[2]+40))problems.push(`${name}: the hot rim's top highlight is ${hot.topRim||'missing'}, not red`);}
  }
  assert.deepEqual(problems,[]);
 }finally{await browser.close();}
});

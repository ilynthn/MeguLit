'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 (owner, light-theme screenshots of 书本详情, 历史 and 学习 → 复习: the gold line could not be read, captions too faint, the top
   bar stayed dark) the light theme reads through its own ink tokens, web/theme-light.css:
   - every ink role meets WCAG on the light paper and panels (body text and accents 4.5:1, captions 3:1 on the darkest tint)
   - the older token families (--mgc-*, --g-*, --t-*, --lb-*) read those inks in light, and keep their own colours in dark
   - in the real main window (headless Edge, the real service) the top bar turns to paper in light and stays dark in dark, and the
     复习 page's Anki-offline note reads at 4.5:1 */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const CSS=path.join(__dirname,'..','web','theme-light.css');

const lin=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4;};
const lum=([r,g,b])=>.2126*lin(r)+.7152*lin(g)+.0722*lin(b);
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const hex=h=>{const v=h.replace('#','');const f=v.length===3?v.split('').map(c=>c+c).join(''):v;return [0,2,4].map(i=>parseInt(f.slice(i,i+2),16));};
const rgb=s=>{const m=String(s).match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?/);if(m)return {c:[+m[1],+m[2],+m[3]],a:m[4]===undefined?1:+m[4]};
 const c=String(s).match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/);return c?{c:[+c[1]*255,+c[2]*255,+c[3]*255],a:c[4]===undefined?1:+c[4]}:null;};
const over=(top,a,under)=>top.map((v,i)=>v*a+under[i]*(1-a));
/* the light surfaces text sits on: the paper, the panels and the darkest warm tint used under rows */
const PAPER='#f5ede2',PANEL='#fffaf5',TINT='#ebe0d4';

test('the light inks meet WCAG on the light paper, panels and tints',()=>{
 const css=fs.readFileSync(CSS,'utf8'),block=css.match(/:root\[data-theme=light\]\{([^}]*)\}/)?.[1]||'';
 const ink=name=>block.match(new RegExp(`--${name}:(#[0-9a-f]{3,6})`,'i'))?.[1];
 const inks={body:ink('ink-1'),secondary:ink('ink-2'),caption:ink('ink-3'),gold:ink('ink-gold'),red:ink('ink-red')};
 for(const [role,value] of Object.entries(inks))assert.ok(value,`--${role} is set for light`);
 for(const role of ['body','secondary','gold','red'])for(const ground of [PAPER,PANEL,TINT]){const r=ratio(hex(inks[role]),hex(ground));assert.ok(r>=4.5,`${role} ${inks[role]} on ${ground}: ${r.toFixed(2)}`);}
 for(const ground of [PAPER,PANEL]){const r=ratio(hex(inks.caption),hex(ground));assert.ok(r>=4.5,`caption on ${ground}: ${r.toFixed(2)}`);}
 assert.ok(ratio(hex(inks.caption),hex(TINT))>=3,'caption on the darkest tint');
 /* the families pages already use read the inks in light */
 for(const [token,role] of [['mgc-ink-3','ink-3'],['mgc-red-ink','ink-red'],['g-gold','ink-gold'],['t-gold','ink-gold'],['lb-gold','ink-gold'],['g-t2','ink-2'],['t-text-2','ink-2']])
  assert.match(block,new RegExp(`--${token}:var\\(--${role}\\)`),`--${token} follows --${role} in light`);
 /* dark keeps its own colours: the defaults point back at the dark theme's tokens */
 const dark=css.match(/(?:^|\n):root\{([^}]*)\}/)?.[1]||'';
 assert.match(dark,/--ink-1:var\(--text,/);assert.match(dark,/--ink-2:var\(--muted,/);assert.match(dark,/--ink-gold:var\(--gold-accent,/);
 assert.ok(!/(?:^|\n)(?:html|:root|body)\s*\{|(?:^|\n)\.[\w-]+\s*\{/.test(css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/:root\{[^}]*\}/,'')),'every other rule is scoped to the light theme');
});

test('the top bar follows the theme and the Anki-offline note reads in light',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-light-contrast-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'settings_save',scope:'anki',values:{ankiUrl:'http://127.0.0.1:9/',ankiAutoStart:false,ankiPath:''}});
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 const until=async(what,expr,ms=30000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(expr).catch(()=>false);if(v)return v;assert.ok(Date.now()<end,what);await sleep(200);}};
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);await sleep(1200);
 const bar=`(()=>{const b=document.querySelector('.app-frame .titlebar'),s=getComputedStyle(b);return {image:s.backgroundImage,color:s.backgroundColor,tab:(()=>{const tab=b.querySelector('.top-tab');const leaf=[tab,...tab.querySelectorAll('*')].reverse().find(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))||tab;return getComputedStyle(leaf).color;})()};})()`;
 const theme=async name=>{await service.call({action:'save_preferences',values:{themeMode:name}});await evaluate(`(()=>{document.documentElement.dataset.theme=${JSON.stringify(name)};return 1;})()`);await sleep(1000);};
 await theme('dark');
 const dark=await evaluate(bar);
 const darkTop=rgb(dark.image)||rgb(dark.color);assert.ok(darkTop&&lum(darkTop.c)<.1,`the dark top bar stays dark: ${JSON.stringify(dark)}`);
 await theme('light');
 const light=await evaluate(bar);const top=rgb(light.image);
 assert.ok(top&&lum(top.c)>.8,`the top bar turns to paper in light: ${JSON.stringify(light)}`);
 assert.ok(ratio(rgb(light.tab).c,top.c)>=4.5,`its tabs read on it: ${light.tab}`);
 /* 学习 → 复习 with Anki not reachable */
 await evaluate(`(async()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});await window.__megulitTest.navigate('learning','review');return 1;})()`);
 const note=await until('the offline note',`(()=>{const card=document.querySelector('.review-page #review-content .ad-off');if(!card)return false;
  const line=card.querySelector('[data-anki-reason],p.muted'),title=card.querySelector('h2,h3,strong,b');
  return {bg:(getComputedStyle(card.closest('#review-content')).borderImageSource.match(/(?:rgba?|color)\\([^)]*\\)/g)||['']).pop(),line:line&&getComputedStyle(line).color,title:title&&getComputedStyle(title).color,button:card.querySelector('[data-reconnect]').getBoundingClientRect().height,radius:getComputedStyle(card.querySelector('[data-reconnect]')).borderTopLeftRadius};})()`);
 const fill=rgb(note.bg);assert.ok(fill,`the page behind it has a light plate: ${note.bg}`);
 const plate=over(fill.c,fill.a,hex(PAPER));
 assert.ok(note.line&&ratio(rgb(note.line).c,plate)>=4.5,`the AnkiConnect line reads: ${note.line} on ${plate.map(Math.round)}`);
 if(note.title)assert.ok(ratio(rgb(note.title).c,plate)>=4.5,`the note's title reads: ${note.title}`);
 assert.ok(parseFloat(note.radius)>=12,`the reconnect button is a rounded pill, not a square: ${note.radius}`);
});

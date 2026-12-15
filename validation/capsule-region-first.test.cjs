/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Owner 12-15: 「有的时候放上胶囊那边是显示一半 然后卡一下或者拖动一下窗口胶囊才正常显示」. The overlay's window region clips what it paints, and
   it reaches the window through the service and the bridge's loop. The island used to grow into its quick bar at once, so for as
   long as the bridge took (12-30 ms on an idle game in the live test, much longer while it was busy) the user saw only the part
   inside the old region: the middle pill with square cut sides. A stub bridge here applies every region after a delay and says
   when it did (regionShown); every frame, what the capsule paints must lie inside the region that is on the window. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');

test('the region number goes page → service → bridge, and the bridge answers once the region is on the window',()=>{
 const service=read('services/reader.cjs'),bridge=read('native/GalWindowBridge.cs'),gal=read('web/reader/modules/gal.js'),relay=read('core/gal-native.cjs');
 assert.match(service,/case 'galHitRegions':[\s\S]{0,1400}seq:r\.seq/,'the service passes the page’s number on');
 assert.match(bridge,/RegionSeq=\(long\)[^;]*Num\(d,"seq",0\)/,'the bridge reads it with the regions');
 assert.match(bridge,/if\(key==RegionKey\)\{RegionShown\(\);return;\}/,'a region already in place is answered at once');
 assert.match(bridge,/SetWindowRgn\(Overlay,region,true\)!=0\)\{RegionKey=key;RegionShown\(\);\}/,'a new region is answered after SetWindowRgn took it');
 assert.match(relay,/message\.type === 'regionShown'/,'the answer reaches the page');
 assert.match(gal,/type==='regionShown'\)\{window\.dispatchEvent\(new CustomEvent\('megulit-region-shown'/);
});

let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const BASE='http://megulit.test/web/reader/index.html';
/* lag: ms the stub bridge takes to put a region on the window; ack: whether it answers (a bridge from before this fix does not) */
function harness(lag,ack){return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#3a5a8a}.sentence-window{position:fixed;left:80px;right:80px;bottom:36px;height:150px}
.sentence-text{font:28px sans-serif;color:#fff;padding:24px}</style></head>
<body class="megulit-ui-translation megulit-gal-bound"><div class="sentence-window"><div class="sentence-text"><span class="char-token">今日は、いい天気ですね。</span></div></div>
<script>window.__applied=[];window.__megulitTranslateRequest=s=>{const m=JSON.parse(s);if(m.type!=='galHitRegions')return;
 setTimeout(()=>{window.__applied=m.regions;if(${ack}&&m.seq)dispatchEvent(new CustomEvent('megulit-region-shown',{detail:{type:'regionShown',seq:m.seq}}));},${lag});};
window.__megulitChinese={toggleBacklog(){},toggleGalMenu(){}};
/* every frame: the capsule's painted box (its surface cut by its clip, when not transparent) against the region on the window */
window.__cut=[];(function frame(){const s=document.querySelector('#mg-cap .mg-cap-s'),w=document.querySelector('#mg-cap .mg-cap-b'),c=document.getElementById('mg-cap');
 if(s&&w&&c&&!c.hidden&&Number(getComputedStyle(w).opacity)>.02){const b=s.getBoundingClientRect(),m=/inset\\(([^)]*?)(?: round[^)]*)?\\)/.exec(s.style.clipPath||'');
  /* the browser writes the inset back in its short form: one to four lengths, as for margin */
  const v=(m?m[1].trim().split(/\\s+/):['0']).map(parseFloat),t=v[0],r=v[1]??t,bo=v[2]??t,l=v[3]??r,box={x:b.left+l,y:b.top+t,w:b.width-l-r,h:b.height-t-bo};
  if(box.w>1&&box.h>1){const ok=window.__applied.some(g=>g.x<=box.x+1&&g.y<=box.y+1&&g.x+g.width>=box.x+box.w-1&&g.y+g.height>=box.y+box.h-1);
   if(!ok)window.__cut.push({at:Math.round(performance.now()),box:{x:Math.round(box.x),w:Math.round(box.w)},state:c.dataset.state});}}
 requestAnimationFrame(frame);})();</script></body></html>`;}
const page=(name,{lag=90,ack=true,style='a',reduce=false}={},fn)=>test(name,{skip:!chromium&&'no playwright-core'},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const p=await browser.newPage({viewport:{width:1280,height:720},reducedMotion:reduce?'reduce':'no-preference'});
  await p.route('http://megulit.test/**',route=>{const u=new URL(route.request().url());if(u.pathname==='/web/reader/index.html')return route.fulfill({contentType:'text/html',body:harness(lag,ack)});
   const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404,body:''});});
  await p.goto(BASE,{waitUntil:'load'});
  await p.evaluate(v=>localStorage.setItem('megulit-capsule',JSON.stringify(v)),{style});
  for(const m of ['interaction','tip','capsule'])await p.addScriptTag({content:read('web/reader/modules/'+m+'.js')});
  await p.waitForFunction(()=>window.__megulitCapsule?.state().visible);await p.waitForFunction(()=>window.gsap,null,{timeout:5000}).catch(()=>{});
  await p.waitForTimeout(lag+400);await p.evaluate(()=>{window.__cut=[];});await fn(p);}
 finally{await browser.close();}
});
const cut=p=>p.evaluate(()=>window.__cut);
/* the open shape is on screen whole: open, and its full box inside the region on the window */
const wholeOpen=p=>p.evaluate(()=>{const s=document.querySelector('#mg-cap .mg-cap-s').getBoundingClientRect(),st=window.__megulitCapsule.state().state;
 return st==='open'&&window.__applied.some(g=>g.x<=s.left+1&&g.y<=s.top+1&&g.x+g.width>=s.right-1&&g.y+g.height>=s.bottom-1);});
async function hoverOpen(p,times=6){
 for(let i=0;i<times;i++){
  const r=await p.evaluate(()=>window.__megulitCapsule.rect());
  await p.mouse.move(r.x+r.w/2,r.y+r.h+80);await p.mouse.move(r.x+r.w/2,r.y+r.h/2,{steps:4});await p.waitForTimeout(800);
  assert.equal(await wholeOpen(p),true,'pass '+(i+1)+': the island is open and shown whole');
  await p.mouse.move(640,400,{steps:4});await p.waitForTimeout(700);
 }
}

page('the top island opens only as far as the window region already reaches: never cut while the bridge is slow',{lag:90},async p=>{
 await hoverOpen(p);
 assert.deepEqual(await cut(p),[],'frames where part of the capsule was painted outside the window region');
});

page('a very busy bridge (400 ms) delays the island, it is still never shown cut',{lag:400},async p=>{
 const r=await p.evaluate(()=>window.__megulitCapsule.rect());
 await p.mouse.move(r.x+r.w/2,r.y+r.h+80);await p.mouse.move(r.x+r.w/2,r.y+r.h/2,{steps:4});await p.waitForTimeout(1200);
 assert.equal(await wholeOpen(p),true);assert.deepEqual(await cut(p),[]);
});

page('reduced motion: the island appears at once, still only inside the region',{lag:90,reduce:true},async p=>{
 await hoverOpen(p,3);assert.deepEqual(await cut(p),[]);
});

page('the side rail widens to its labels only inside the region',{lag:90,style:'b'},async p=>{
 await hoverOpen(p,3);assert.deepEqual(await cut(p),[]);
});

page('the corner card unfolds only inside the region',{lag:90,style:'c'},async p=>{
 for(let i=0;i<3;i++){
  const r=await p.evaluate(()=>window.__megulitCapsule.rect());await p.mouse.click(r.x+r.w/2,r.y+r.h/2);await p.waitForTimeout(700);
  assert.equal(await wholeOpen(p),true,'the card is open and whole');
  await p.keyboard.press('Escape');await p.mouse.move(640,400);await p.waitForTimeout(600);
 }
 assert.deepEqual(await cut(p),[]);
});

page('a bridge that never answers (older build) still opens the island as before',{lag:0,ack:false},async p=>{
 const r=await p.evaluate(()=>window.__megulitCapsule.rect());
 await p.mouse.move(r.x+r.w/2,r.y+r.h+80);await p.mouse.move(r.x+r.w/2,r.y+r.h/2,{steps:4});await p.waitForTimeout(800);
 assert.equal(await wholeOpen(p),true);
});

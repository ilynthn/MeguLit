// SPDX-License-Identifier: GPL-3.0-or-later
/* SetWindowRgn clips paint as well as input. Hold the actual hit reports until the hover has
   settled, then release them. Every visible frame must fit the currently applied rectangle. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');

test('the reader sends the paint request number with its bounds for every engine',async()=>{
 const {Reader}=require('../services/reader.cjs'),{profileFor}=require('../core/profiles/index.cjs');
 const regions=[{x:120,y:10,width:480,height:44}];
 for(const engine of ['artemis','kirikiri','bgi']){
  let sent;
  const reader={active:()=>true,gal:{hooks:{profile:profileFor({engine})},send:m=>{sent=m;}}};
  for(const seq of [Date.now()*100,undefined,-1,1.5]){
   await Reader.prototype.message.call(reader,{type:'galHitRegions',regions,seq});
   assert.equal(sent.type,'hitRegions');assert.deepEqual(sent.regions,regions);
   assert.equal(sent.seq,Number.isSafeInteger(seq)&&seq>0?seq:undefined);
  }
 }
});

let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const BASE='http://megulit.test/web/reader/index.html';
function harness(ack){return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#3a5a8a}.sentence-window{position:fixed;left:80px;right:80px;bottom:36px;height:150px}
.sentence-text{font:28px sans-serif;color:#fff;padding:24px}</style></head>
<body class="megulit-ui-translation megulit-gal-bound"><div class="sentence-window"><div class="sentence-text"><span class="char-token">今日は、いい天気ですね。</span></div></div>
<script>
window.__megulitChinese={regionAck:${ack},toggleBacklog(){},toggleGalMenu(){}};
window.__applied=[];window.__hold=false;
window.__apply=m=>{
 window.__applied=m.regions;
 if(window.__megulitChinese.regionAck&&m.seq)dispatchEvent(new CustomEvent('megulit-region-shown',{detail:m}));
};
window.__megulitTranslateRequest=s=>{
 const m=JSON.parse(s);if(m.type!=='galHitRegions')return;
 window.__latest=m;if(!window.__hold)window.__apply(m);
};
window.__covers=box=>window.__applied.some(g=>g.x<=box.x*devicePixelRatio+1&&g.y<=box.y*devicePixelRatio+1
 &&g.x+g.width>=(box.x+box.w)*devicePixelRatio-1&&g.y+g.height>=(box.y+box.h)*devicePixelRatio-1);
/* every frame: the capsule's painted box (its surface cut by its clip, when not transparent) against the region on the window */
window.__cut=[];(function frame(){const s=document.querySelector('#mg-cap .mg-cap-s'),w=document.querySelector('#mg-cap .mg-cap-b'),c=document.getElementById('mg-cap');
 if(s&&w&&c&&!c.hidden&&Number(getComputedStyle(w).opacity)>.02){const b=s.getBoundingClientRect(),m=/inset\\(([^)]*?)(?: round[^)]*)?\\)/.exec(s.style.clipPath||'');
  /* the browser writes the inset back in its short form: one to four lengths, as for margin */
  const v=(m?m[1].trim().split(/\\s+/):['0']).map(parseFloat),t=v[0],r=v[1]??t,bo=v[2]??t,l=v[3]??r,k=parseFloat(getComputedStyle(s).scale)||1,
    box={x:b.left+l*k,y:b.top+t*k,w:b.width-(l+r)*k,h:b.height-(t+bo)*k};
  if(box.w>1&&box.h>1&&!window.__covers(box)&&window.__cut.length<4)
   window.__cut.push({state:c.dataset.state,paintedWidth:Math.round(box.w),applied:window.__applied});}
 requestAnimationFrame(frame);})();</script></body></html>`;}
const page=(name,{ack=true,style='a',reduce=false,dpr=1,size='m',first=false}={},fn)=>test(name,{skip:!chromium&&'no playwright-core'},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:dpr,reducedMotion:reduce?'reduce':'no-preference'});
  await p.route('http://megulit.test/**',route=>{const u=new URL(route.request().url());if(u.pathname==='/web/reader/index.html')return route.fulfill({contentType:'text/html',body:harness(ack)});
   const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404,body:''});});
  await p.goto(BASE,{waitUntil:'load'});
  await p.evaluate(({style,size})=>{localStorage.setItem('megulit-capsule',JSON.stringify({style}));window.__megulitReaderLayout={capsule:{capsuleSize:size}};},{style,size});
  if(first)await p.evaluate(()=>{window.__hold=true;});
  for(const m of ['interaction','tip','capsule'])await p.addScriptTag({content:read('web/reader/modules/'+m+'.js')});
  await p.waitForFunction(()=>window.__megulitCapsule?.state().visible&&window.gsap&&window.__latest);
  if(!first)await p.waitForFunction(()=>window.__covers(window.__megulitCapsule.rect()));
  await fn(p);}
 finally{await browser.close();}
});
const cut=p=>p.evaluate(()=>window.__cut);
const release=p=>p.evaluate(()=>{window.__hold=false;window.__apply(window.__latest);});
const point=async p=>{
 const r=await p.evaluate(()=>window.__megulitCapsule.rect());
 return [r.x+r.w/2,r.y+r.h/2];
};
async function show(p,card=false){
 const [x,y]=await point(p);
 if(card)await p.mouse.click(x,y);else await p.mouse.move(x,y);
 await p.waitForFunction(()=>window.__megulitCapsule.state().state==='open');
 /* Let every frame of an unguarded expansion run. No artificial wall-clock latency is needed. */
 await p.waitForFunction(()=>!window.gsap.globalTimeline.getChildren().some(t=>t.isActive()));
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
}
async function wholeOpen(p){
 await p.waitForFunction(()=>{
  const s=document.querySelector('#mg-cap .mg-cap-s'),b=s.getBoundingClientRect();
  const opacity=getComputedStyle(s.parentElement).opacity;
  const insets=s.style.clipPath.split(' round')[0].match(/-?[\d.]+px/g);
  return window.__megulitCapsule.state().state==='open'&&+opacity>.9&&insets?.every(x=>Math.abs(parseFloat(x))<.1)&&
   window.__covers({x:b.x,y:b.y,w:b.width,h:b.height})&&
   document.querySelectorAll('#mg-cap [data-show="open"]').length>0&&
   [...document.querySelectorAll('#mg-cap [data-show="open"]')].every(n=>Number(getComputedStyle(n).opacity)>.95);
 },null,{timeout:5000});
 assert.deepEqual(await cut(p),[],'no painted frame may protrude outside the applied window region');
}
for(const [name,options] of [
 ['the top island grows only inside the applied region',{}],
 ['reduced motion still waits for the applied region at 125%',{reduce:true,dpr:1.25}],
 ['a large capsule at 150% display scaling grows inside its confirmed region',{size:'l',dpr:1.5}],
 ['the side rail widens to its labels at 150%',{style:'b',dpr:1.5}],
 ['the corner card unfolds without cut edges',{style:'c'}]
])page(name,options,async p=>{
 await p.evaluate(()=>{window.__hold=true;});
 await show(p,options.style==='c');
 assert.deepEqual(await cut(p),[],'the old region still shows a complete pill while expansion is pending');
 await release(p);await wholeOpen(p);
});

page('the first bind does not paint even one frame outside the initial region',{first:true},async p=>{
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const early=await cut(p);
 await release(p);
 await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.mg-cap-b')).opacity)>.9);
 assert.deepEqual(early,[],'no cut frame before the first native reply');
});

/* The real reader starts in normal mode. Its mode cover hides the hit target while binding.
   Immediately acknowledge reports without the capsule, as the bridge would, and hold the first
   report that can paint it. Acknowledging the empty region must not reveal it under the cover. */
test('first bind on the full reader keeps the capsule hidden until its own rectangle is applied',
 {skip:!chromium&&'no playwright-core'},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  for(const [style,dpr,reduce] of [['a',1,false],['a',1.25,true],['b',1.5,false],['c',1,false]]){
   await t.test(style+' at '+dpr*100+'%'+(reduce?' with reduced motion':''),async()=>{
    const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:dpr,reducedMotion:reduce?'reduce':'no-preference'});
    try{
     await p.route('**/*',route=>{
      const url=new URL(route.request().url()),f=path.join(root,decodeURIComponent(url.pathname));
      return url.origin===new URL(BASE).origin&&f.startsWith(path.join(root,'web')+path.sep)&&fs.existsSync(f)
       ?route.fulfill({path:f}):route.fulfill({status:404,body:''});
     });
     await p.addInitScript(style=>{
      const callbacks=[];
      let lastSeq;
      window.applyRegion=m=>{
       if(m.seq&&lastSeq!==m.seq){lastSeq=m.seq;window.readerEvent({payload:{type:'regionShown',seq:m.seq}});}
      };
      window.__TAURI_INTERNALS__={transformCallback:f=>callbacks.push(f),invoke:async(cmd,args)=>{
       if(args?.event==='reader-event')window.readerEvent=callbacks[args.handler-1];
       if(cmd!=='service')return;
       const {action,message:m}=args.request;
       if(action==='home')return {preferences:{language:'zh'},games:[]};
       if(action==='ui_state')return {'megulit-capsule':JSON.stringify({style})};
       if(action==='reader_bootstrap')return {engines:[],native:{}};
       if(action!=='reader_message')return {};
       if(m.type==='galHitRegions'&&document.body.classList.contains('megulit-gal-bound')){
        const r=window.__megulitCapsule.rect(),d=devicePixelRatio;
        if(r&&m.regions.some(g=>g.x<=r.x*d&&g.y<=r.y*d&&g.x+g.width>=(r.x+r.w)*d&&g.y+g.height>=(r.y+r.h)*d))window.heldRegion=m;
        else{
         if(!m.regions.length&&document.documentElement.classList.contains('megulit-mode-cover'))window.appliedEmpty=true;
         window.applyRegion(m);
        }
       }
       return {replies:[]};
      }};
     },style);
     await p.goto(BASE);
     await p.waitForFunction(()=>window.__MEGULIT_READER_READY__);
     await p.evaluate(()=>window.readerEvent({payload:{type:'bound',regionAck:true,bound:true,interfaceMode:'translation',activateGame:true}}));
     await p.waitForFunction(()=>window.heldRegion&&getComputedStyle(document.querySelector('.mg-cap-b')).visibility==='visible');
     const early=await p.evaluate(async()=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      return {appliedEmpty:window.appliedEmpty,opacity:Number(getComputedStyle(document.querySelector('.mg-cap-b')).opacity)};
     });
     assert.equal(early.appliedEmpty,true,'first bind really applied an empty region under the mode cover');
     assert.equal(early.opacity,0,'no capsule pixels before the region containing the capsule is applied');
     await p.evaluate(()=>window.applyRegion(window.heldRegion));
     await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.mg-cap-b')).opacity)>.9);
     assert.equal(await p.evaluate(()=>window.__megulitCapsule.state().style),style);
    }finally{await p.close();}
   });
  }
 }finally{await browser.close();}
});

page('a dialogue-only reply cannot release the capsule, even if an older covering reply arrives late',{first:true,dpr:1.25},async p=>{
 const early=await p.evaluate(async()=>{
  const hit=document.querySelector('.mg-cap-hit'),pill=document.querySelector('.mg-cap-b'),word=document.querySelector('.char-token');
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const previous=window.__latest;
  hit.style.visibility='hidden';
  // The dialogue can be ready while the capsule's target is excluded from the report.
  word.style.opacity='0.5';
  window.__megulitRegion?.after(()=>{word.style.opacity='1';},word.getBoundingClientRect());
  await frame();
  const line=window.__latest;
  window.__apply(line);
  if(previous.seq)dispatchEvent(new CustomEvent('megulit-region-shown',{detail:{seq:previous.seq}}));
  const result={boxes:line.regions.filter(r=>!r.empty).length,word:Number(getComputedStyle(word).opacity),pill:Number(getComputedStyle(pill).opacity)};
  hit.style.visibility='';
  await frame();
  return result;
 });
 assert.equal(early.boxes,1,'only the dialogue is inside the current window region');
 assert.equal(early.pill,0,'neither the dialogue reply nor the stale reply can reveal the capsule');
 assert.equal(early.word,1,'the dialogue need not wait for the capsule');
 await release(p);
 await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.mg-cap-b')).opacity)>.9);
 assert.deepEqual(await cut(p),[]);
});

for(const [from,to,keys] of [['a','b','.mg-cap-k'],['b','c','.mg-cap-card button'],['c','a','.mg-cap-g button']]){
 for(const size of ['s','m','l'])page('folding '+from+' and expanding '+to+' before the region reply shows every action on the first frame ('+size+')',{style:from,size},async p=>{
  await p.evaluate(()=>window.__megulitCapsule.set({on:false}));
  await p.waitForFunction(()=>window.__megulitCapsule.state().folded&&!window.gsap.isTweening(document.querySelector('.mg-cap-b')));
  await p.evaluate(style=>{
   window.__hold=true;
   const cap=window.__megulitCapsule;
   cap.set({style,on:true});
   cap.hold('open');
  },to);
  await p.waitForFunction(()=>{
   const r=window.__megulitCapsule.rect(),m=window.__latest;
   return m.seq&&m.regions.some(g=>g.x<=r.x&&g.y<=r.y&&g.x+g.width>=r.x+r.w&&g.y+g.height>=r.y+r.h);
  });
  const first=await p.evaluate(keys=>{
   const wrap=document.querySelector('.mg-cap-b'),surface=document.querySelector('.mg-cap-s');
   const before=Number(getComputedStyle(wrap).opacity);
   // A hidden window can receive both requests before it applies the latest one. Advance
   // any reveal to its first 60 Hz frame. No button should inherit the previous style's clip.
   const clock=window.gsap.globalTimeline;clock.pause();
   window.__hold=false;window.__apply(window.__latest);
   clock.time(clock.time()+1/60,false);
   const visible=[...surface.querySelectorAll(keys)].map(k=>{
    const r=k.getBoundingClientRect();
    return k.closest('button').contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   });
   const frame={before,opacity:Number(getComputedStyle(wrap).opacity),visible,size:document.querySelector('#mg-cap').dataset.size};
   clock.resume();return frame;
  },keys);
  assert.equal(first.size,size);
  assert.equal(first.before,0,'do not display a new surface under the old native region');
  assert.ok(first.opacity>0,'the applied region reveals the capsule');
  assert.ok(first.visible.length>=5&&first.visible.every(Boolean),'every action is visible on the first frame: '+JSON.stringify(first));
  await wholeOpen(p);
 });
}

page('leaving before the intent delay cancels the expansion, even if the stale answer arrives later',{},async p=>{
 const stale=await p.evaluate(()=>{
  window.__hold=true;
  document.querySelector('.mg-cap-hit').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
  return new Promise(resolve=>requestAnimationFrame(()=>resolve(window.__latest)));
 });
 await p.evaluate(m=>{
  document.querySelector('.mg-cap-hit').dispatchEvent(new PointerEvent('pointerout',{bubbles:true}));
  window.__apply(m);
 },stale);
 await release(p);
 await p.waitForFunction(()=>window.__latest.regions.some(r=>r.y<50&&r.width<260));
 assert.equal(await p.evaluate(()=>window.__megulitCapsule.state().state),'rest');
 assert.deepEqual(await cut(p),[]);
});

page('an older bridge without acknowledgements still opens the island',{ack:false},async p=>{
 await show(p);
 await wholeOpen(p);
});

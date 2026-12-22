// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」) TyranoScript with draw.webUiHide: while the
   original is hidden, the name area and the glink choice buttons show no text of their own from the moment they exist, and the
   reader draws their text in place. Independently authored DOM (the class names TyranoScript gives these elements), the real
   page script, and its reports through the real WebTextPath -> HookNative.charRects -> OverlayPlacement chain. */
const test=require('node:test'),assert=require('node:assert/strict');
let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const domTest=(name,fn)=>test(name,{skip:!chromium&&'playwright-core unavailable'},fn);
const W=require('../core/text-paths-web.cjs'),{HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
let browser;
test.before(async()=>{if(chromium)browser=await chromium.launch({channel:'msedge',headless:true});});
test.after(async()=>{await browser?.close();});
const html=`<!doctype html><style>body{margin:0}.tyrano_base{position:relative;width:1200px;height:720px}
.message_outer{position:absolute;left:100px;top:500px;width:1000px;height:200px}
.chara_name_area{position:absolute;left:100px;top:450px;font:24px/1 monospace;color:rgb(255,255,255);text-shadow:0 0 2px #000;width:240px;height:30px}
.message_inner{position:absolute;left:120px;top:520px;font:28px/1.5 monospace;color:rgb(240,230,220);width:960px}
.glink_button{position:absolute;left:400px;width:400px;height:48px;font:28px/48px monospace;color:rgb(250,250,250);text-align:center;background:#468;cursor:pointer}
</style><div class="tyrano_base"><div class="chara_name_area"></div><div class="message_inner" id="active"></div></div>`;

async function rig(cfg){
 const page=await browser.newPage({viewport:{width:1200,height:720}});
 await page.setContent(html);
 await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(s);
  window.TYRANO={kag:{stat:{is_adding_text:false},getMessageInnerLayer(){return [document.querySelector('#active')];},chara:{getCharaNameArea(){return document.querySelectorAll('.chara_name_area');}}}};});
 await page.addScriptTag({content:W.PAGE_SCRIPT});
 await page.evaluate(c=>{__megulitText.config(c);__megulitText.hide(true);},cfg);
 const sent=[],ui=[],placement=new OverlayPlacement({send:m=>sent.push(m)});placement.on=true;placement.client=[1200,720];
 const hook=Object.assign(Object.create(HookNative.prototype),{state:{},textPathActive:true,drawLog(){},engineDrawLine(){},nativeLineRuby(){},now:()=>1,
  emit:m=>{if(m.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);else if(m.type==='hookDrawUi')ui.push(m);else placement.hook(m);}});
 const web=new W.WebTextPath({port:1,onChars:wire=>HookNative.prototype.charRects.call(hook,wire)});
 const pump=async()=>{for(const s of await page.evaluate(()=>reports.splice(0)))web.report(s);};
 const extras=()=>(sent.filter(m=>m.type==='textPlaceExtra').at(-1)||{items:[]}).items.map(i=>({kind:i.kind,text:i.text,first:i.rects[0].map(Math.round)}));
 /* the scene: a speaker, a line, then two choices appear (inserted the way the engine adds them) */
 const say=()=>page.evaluate(()=>{document.querySelector('.chara_name_area').textContent='あかね';document.querySelector('#active').textContent='ここはどこ';});
 /* the colours the choices have in the very task that inserts them: before any scan or timer of the page script */
 const choose=()=>page.evaluate(()=>{const base=document.querySelector('.tyrano_base');const out=[];['行く','残る'].forEach((t,i)=>{const b=document.createElement('div');b.className='glink_button';b.style.top=(200+i*70)+'px';b.textContent=t;base.append(b);const cs=getComputedStyle(b);out.push([cs.color,cs.webkitTextFillColor]);});return out;});
 /* the page script scans on its own timers (40 ms after a change, every 300 ms): wait on a timer of the page itself, queued after
    them, so a loaded machine that runs the page late still runs its scans first (a Node-side sleep returned before them on CI) */
 const settle=async()=>{await page.evaluate(()=>new Promise(r=>setTimeout(r,450)));await pump();};
 return {page,sent,ui,pump,extras,say,choose,settle,colour:sel=>page.evaluate(q=>getComputedStyle(document.querySelector(q)).webkitTextFillColor,sel),close:()=>page.close()};
}
const clear='rgba(0, 0, 0, 0)';

domTest('V5 backlog includes narration, respects the scroll clip and releases rows on close and role changes',async()=>{
 const r=await rig({log:true});
 try{
  await r.page.evaluate(()=>{
   TYRANO.kag.version=500;
   const menu=document.createElement('div');menu.style.cssText='position:absolute;inset:0';
   menu.innerHTML='<div class="log_body" style="position:absolute;top:100px;left:80px;width:400px;height:100px;overflow:auto;font:20px/30px monospace"><div class="backlog_chara_name">空</div><div class="backlog_text">出発だ</div><div class="backlog_text_nameless">朝が来た</div><div class="backlog_text">次の頁</div><div style="height:60px"></div></div>';
   document.body.append(menu);TYRANO.kag.layer={getMenuLayer:()=>[menu]};
  });
  await r.settle();
  assert.deepEqual(r.extras().map(e=>[e.kind,e.text]),[['b','空'],['b','出発だ'],['b','朝が来た']]);
  assert.equal(await r.colour('.backlog_text_nameless'),clear);
  await r.page.evaluate(()=>document.querySelector('.log_body').scrollTop=40);await r.settle();
  assert.deepEqual(r.extras().map(e=>e.text),['朝が来た','次の頁']);
  assert.notEqual(await r.colour('.backlog_text'),clear);
  await r.page.evaluate(()=>__megulitText.config({log:false}));await r.settle();
  assert.deepEqual(r.extras(),[]);assert.notEqual(await r.colour('.backlog_text_nameless'),clear);
  await r.page.evaluate(()=>{TYRANO.kag.version=600;__megulitText.config({log:true});});await r.settle();
  assert.deepEqual(r.extras(),[]);
  await r.page.evaluate(()=>{TYRANO.kag.version=510;});await r.settle();assert.equal(r.extras().length,2);
  await r.page.evaluate(()=>{
   const rects=Range.prototype.getClientRects;
   Range.prototype.getClientRects=function(){if(this.startContainer.parentElement.matches('.backlog_text_nameless'))throw Error('missing range');return rects.call(this);};
  });await r.settle();
  assert.deepEqual(r.extras().map(e=>e.text),['次の頁']);assert.notEqual(await r.colour('.backlog_text_nameless'),clear);
  await r.page.evaluate(()=>TYRANO.kag.layer.getMenuLayer()[0].style.display='none');await r.settle();
  assert.deepEqual(r.extras(),[]);assert.notEqual(await r.colour('.backlog_text_nameless'),clear);
 }finally{await r.close();}
});

domTest('Tyrano name only leaves choices painted and clickable',async()=>{
 const r=await rig({roles:true,names:true});
 try{
  await r.say();await r.choose();await r.settle();
  assert.equal(await r.colour('.chara_name_area'),clear);
  assert.notEqual(await r.colour('.glink_button'),clear);
  assert.deepEqual(r.extras().map(e=>e.kind),['n']);
  await r.page.evaluate(()=>__megulitText.config({roles:true,uiHide:true}));await r.settle();
  assert.notEqual(await r.colour('.chara_name_area'),clear);
  assert.deepEqual(r.extras().map(e=>e.kind),['o','o']);
 }finally{await r.close();}
});

domTest('V4 backlog draws the visible rows in place, moves with scrolling and restores the native menu',async()=>{
 const r=await rig({log:true});
 try{
  await r.page.evaluate(()=>{
   TYRANO.kag.version=460;
   const menu=document.createElement('div');
   menu.innerHTML='<div class="log_body" style="position:absolute;left:100px;top:80px;height:70px;overflow:auto;width:400px;font:20px/30px monospace"><b class="backlog_chara_name">あや</b>：<span class="backlog_text">最初の台詞</span><br><span class="backlog_text">次の台詞</span><br><span class="backlog_text">最後の台詞</span><br><br></div>';
   menu.style.cssText='position:absolute;inset:0';document.body.append(menu);
   TYRANO.kag.layer={getMenuLayer:()=>[menu]};
  });
  await r.settle();
  assert.deepEqual(r.extras().map(e=>[e.kind,e.text]),[['b','あや'],['b','最初の台詞'],['b','次の台詞']]);
  assert.equal(await r.colour('.backlog_text'),clear);
  await r.page.evaluate(()=>document.querySelector('.log_body').scrollTop=45);await r.settle();
  assert.ok(r.extras().some(e=>e.text==='最後の台詞'));
  assert.ok(!r.extras().some(e=>e.text==='最初の台詞'));
  await r.page.evaluate(()=>__megulitText.hide(false));await r.settle();
  assert.deepEqual(r.extras(),[]);
  assert.notEqual(await r.colour('.backlog_text'),clear);
 }finally{await r.close();}
});

domTest('Tyrano V4 image-backed glink and inline link keep their click targets while the reader owns their labels',async()=>{
 const r=await rig({roles:true,uiHide:true,names:true});
 try{
  await r.page.evaluate(()=>{
   TYRANO.kag.version=460;
   const base=document.querySelector('.tyrano_base'),line=document.querySelector('#active');
   line.innerHTML='行き先：<span data-event-tag="link">駅前</span>';
   const button=document.createElement('div');button.className='button_graphic';button.dataset.eventTag='glink';
   button.textContent='帰宅';button.style.cssText='position:absolute;left:100px;top:50px;width:160px;height:32px;background:red';
   button.onclick=()=>window.chosen=true;base.append(button);
  });
  await r.settle();
  assert.deepEqual(r.extras().filter(e=>e.kind==='o').map(e=>e.text).sort(),['帰宅','駅前']);
  assert.equal(await r.colour('.button_graphic'),clear);
  await r.page.locator('.button_graphic').click();
  assert.equal(await r.page.evaluate(()=>chosen),true);
  await r.page.evaluate(()=>__megulitText.hide(false));await r.settle();
  assert.notEqual(await r.colour('.button_graphic'),clear);
  assert.deepEqual(r.extras(),[]);
 }finally{await r.close();}
});

domTest('hidden original: the name area and the choices show no text from their first frame; the reader draws them in place',async()=>{
 const r=await rig({roles:true,uiHide:true,names:true});
 try{
  await r.say();const first=await r.choose();
  assert.deepEqual(first,[[clear,clear],[clear,clear]],'a choice is transparent in the task that inserts it');
  assert.equal(await r.colour('.chara_name_area'),clear);
  await r.settle();assert.equal(await r.colour('#active'),clear,'the line itself stays hidden as before');
  assert.deepEqual(r.extras().map(e=>[e.kind,e.text]),[['n','あかね'],['o','行く'],['o','残る']]);
  const n=r.extras()[0].first;assert.ok(Math.abs(n[0]-100)<=1&&n[1]>=440&&n[1]<480,'the name sits where the game lays it out: '+n);
  const boxes=r.sent.filter(m=>m.type==='placeChoiceBoxes').at(-1);assert.deepEqual(boxes.items.map(i=>i.text),['行く','残る']);
  assert.equal(r.ui.filter(m=>(m.role==='name'||m.role==='choice')&&m.text).length,0,'not annotated beside a blank');
 }finally{await r.close();}
});

/* 2026-12-22 (塩味の夢の中（在咸味的梦中）: its choice buttons fade every colour, transition all .4s) the colour read with the hide lifted
   was the transition's start, transparent, and the reader drew the option in its default near-white on the game's light button */
domTest('a choice whose colour the game transitions is drawn in the game\'s colour, and its own text never fades in',async()=>{
 const r=await rig({roles:true,uiHide:true,names:true});
 try{
  await r.page.addStyleTag({content:'.tyrano_base .glink_button{transition:all .4s ease;color:rgb(206,166,222)}'});
  await r.say();await r.choose();await r.settle();
  const options=(r.sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[]).filter(i=>i.kind==='o');
  assert.deepEqual(options.map(i=>[i.text,i.accent]),[['行く','#cea6de'],['残る','#cea6de']]);
  /* sampled across the transition's length while the page keeps scanning: the game's text stays transparent */
  for(let k=0;k<6;k++){assert.equal(await r.colour('.glink_button'),clear);await r.page.waitForTimeout(100);}
 }finally{await r.close();}
});

/* 2026-12-22 (塩味の夢の中（在咸味的梦中）: the option 「……………………」 next to 「わからない」 drawn nearly invisible) two things the reader
   guessed from the boxes the page knows. Its font draws 「…」 about half as wide as the font size, and the reader sized the glyphs
   from the boxes' width: 17 px dots under a 30 px font. On hover the game's button text is transparent and only its text-shadow
   shows; the colour read was transparent, so the reader drew its default near-white on the game's pale button. Drawn at the full
   size, the reader's own 「…」 is wider than the game's box and is pressed into it. Monospace (Consolas)
   draws 「…」 at about half its size here as well; the kana fall back to a full-width font. */
domTest('an option of nothing but dots is drawn at the game\'s font size, in the colour the player sees on hover',async()=>{
 const r=await rig({roles:true,uiHide:true,names:true});let reader;
 try{
  await r.page.addStyleTag({content:'.tyrano_base .glink_button{font:30px/48px monospace;color:rgb(255,166,184)}.tyrano_base .glink_button.hover{color:transparent;text-shadow:2px 2px 7px #ff859d}'});
  await r.say();
  await r.page.evaluate(()=>{const base=document.querySelector('.tyrano_base');[['……………………','hover'],['わからない','']].forEach(([t,c],i)=>{const b=document.createElement('div');b.className=('glink_button '+c).trim();b.style.top=(200+i*70)+'px';b.textContent=t;base.append(b);});});
  await r.settle();
  const items=(r.sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[]).filter(i=>i.kind==='o');
  assert.deepEqual(items.map(i=>[i.text,i.accent]),[['……………………','#ff859d'],['わからない','#ffa6b8']]);
  assert.ok(items[0].rects[0][2]<24,'the dots\' boxes are narrower than the font: '+items[0].rects[0][2]);
  reader=await browser.newPage({viewport:{width:1200,height:720}});
  await reader.setContent('<!doctype html><meta charset="utf-8"><body><script>window.__megulitChinese={};</script></body>');
  await reader.addScriptTag({content:require('node:fs').readFileSync(require('node:path').join(__dirname,'..','web','reader','modules','text-place.js'),'utf8')});
  const drawn=await reader.evaluate(items=>{const b=window.__megulitChinese;b.textPlaceMode({on:true});b.textPlaceExtra({client:[1200,720],items});
   return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done([...document.querySelectorAll('.megulit-place-choice')].map(g=>{const cs=getComputedStyle(g.querySelector('span'));const fits=[...g.querySelectorAll('span')].every(s=>{const r=document.createRange();r.selectNodeContents(s);return r.getBoundingClientRect().width<=parseFloat(s.style.width)*1.05;});return [g.textContent,Math.round(parseFloat(cs.fontSize)),cs.color,fits];})))));},items);
  assert.deepEqual(drawn,[['……………………',30,'rgb(255, 133, 157)',true],['わからない',30,'rgb(255, 166, 184)',true]],'each glyph stays inside its own box: dots do not run into each other');
 }finally{await reader?.close();await r.close();}
});

domTest('the choices removed after a click take the reader\'s copies away; showing the original gives the game its colours back',async()=>{
 const r=await rig({roles:true,uiHide:true,names:true});
 try{
  await r.say();await r.choose();await r.settle();assert.equal(r.extras().length,3);
  await r.page.evaluate(()=>document.querySelectorAll('.glink_button').forEach(b=>b.remove()));await r.settle();
  assert.deepEqual(r.extras().map(e=>e.text),['あかね']);
  await r.choose();await r.settle();
  await r.page.evaluate(()=>__megulitText.hide(false));await r.settle();
  assert.equal(await r.colour('.glink_button'),'rgb(250, 250, 250)');assert.equal(await r.colour('.chara_name_area'),'rgb(255, 255, 255)');
  assert.deepEqual(r.extras(),[],'nothing drawn over the game\'s own text');
 }finally{await r.close();}
});

domTest('default (no draw.webUiHide): names and choices keep the game\'s text and are annotated beside, as before',async()=>{
 const r=await rig({roles:true});
 try{
  await r.say();const first=await r.choose();
  assert.deepEqual(first,[['rgb(250, 250, 250)','rgb(250, 250, 250)'],['rgb(250, 250, 250)','rgb(250, 250, 250)']]);
  assert.equal(await r.colour('.chara_name_area'),'rgb(255, 255, 255)');
  await r.settle();assert.deepEqual(r.extras(),[]);
  assert.ok(r.ui.some(m=>m.role==='choice'&&m.text==='行く'),'choice annotated beside');
 }finally{await r.close();}
});

domTest('名字牌也换成 MeguLit 的字 off (no cfg.names): the name area keeps the game\'s text, the choices are still hidden and placed',async()=>{
 const r=await rig({roles:true,uiHide:true});
 try{
  await r.say();const first=await r.choose();
  assert.deepEqual(first,[[clear,clear],[clear,clear]],'the choices are transparent from their first frame');
  assert.equal(await r.colour('.chara_name_area'),'rgb(255, 255, 255)','the game shows its own name');
  await r.settle();
  assert.deepEqual(r.extras().map(e=>[e.kind,e.text]),[['o','行く'],['o','残る']],'the reader draws no name over the game\'s');
  assert.ok(r.ui.some(m=>m.role==='name'&&m.text==='あかね'),'the visible name is annotated beside as before');
  await r.page.evaluate(()=>__megulitText.config({roles:true,uiHide:true,names:true}));await r.settle();
  assert.equal(await r.colour('.chara_name_area'),clear,'switched on: the name hides');assert.deepEqual(r.extras().map(e=>e.text).sort(),['あかね','残る','行く'].sort());
 }finally{await r.close();}
});

domTest('legacy NW.js reports Tyrano dialogue and lookup rectangles without Array.from',async()=>{
 const page=await browser.newPage();
 try{
  await page.setContent(html);
  await page.evaluate(()=>{
   window.reports=[];window.__megulitReport=s=>reports.push(JSON.parse(s));
   document.querySelector('#active').textContent='雨が降る𠮷';
   Array.from=undefined;
  });
  await page.addScriptTag({content:W.PAGE_SCRIPT});
  const [shown,hidden,restored]=await page.evaluate(()=>[false,true,false].map(on=>{
   reports.length=0;__megulitText.hide(on);__megulitText.scan();
   return reports.find(r=>r.text==='雨が降る𠮷');
  }));
  assert.equal(shown?.text,'雨が降る𠮷');
  assert.equal(hidden.hidden,true);assert.equal(hidden.rects.length,5);
  assert.deepEqual(restored.rects,shown.rects);assert.equal(restored.hidden,false);
 }finally{await page.close();}
});

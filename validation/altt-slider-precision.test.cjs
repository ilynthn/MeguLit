// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Alt+T 菜单 (2026-12-14, owner: 「滑条精准到小数点后两位就可以了 并且现在调整alt+t菜单非常卡」, 「背景图……绝对是被什么效果叠上去了」,
   「log这边……下半部分设计简直是灾难」, 「文字这边也是灾难 莫名其妙四个按钮一个一行」). The real reader page in headless Edge with a
   stub Tauri transport:
   - every slider shows and keeps at most two decimals: the bubble over the thumb, its value box and the saved setting;
   - dragging a 外观 slider previews live without drawing the panel picture again on every move: no long tasks while the pointer is
     held, the picture is drawn once after it is let go;
   - the 背景图 surface is opaque: the game behind does not show through it, and nothing dark is drawn outside its rounded corners;
   - the pages share one row grid: paired switches on the left, one row of sub-tabs, value boxes on one right edge, the
     记录 shortcut on one line; the header keeps the save state on its own line and 教程 / × on one centre line. */
const {withReader,openMenu,waitFor,hasEdge,menu}=require('./helpers/altt-reader.cjs');
const assert=require('node:assert/strict');
const zlib=require('node:zlib');
const test=require('node:test');
const {setTimeout:sleep}=require('node:timers/promises');
const TWO=/^-?\d+(\.\d{1,2})?$/;

/* a PNG data URL: a bright diagonal gradient with fine detail, like a home picture */
function picture(w,h){
 const raw=Buffer.alloc((w*3+1)*h);
 for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;for(let x=0;x<w;x++){const o=y*(w*3+1)+1+x*3,t=(x/w+y/h)/2;
  raw[o]=Math.round(250-60*t);raw[o+1]=Math.round(170+60*t+((x*7+y*3)%17)-8);raw[o+2]=Math.round(120+120*t);}}
 const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
 const crc=buf=>{let c=0xffffffff;for(const byte of buf)c=crcTable[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
 const chunk=(type,data)=>{const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const td=Buffer.concat([Buffer.from(type),data]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([len,td,c]);};
 const ih=Buffer.alloc(13);ih.writeUInt32BE(w);ih.writeUInt32BE(h,4);ih[8]=8;ih[9]=2;
 return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64');
}

/* the centre of a slider's track at fraction f, scrolled into view */
async function track(cdp,selector,f){
 return cdp.evaluate(`(()=>{const i=document.querySelector(${JSON.stringify(selector)});i.scrollIntoView({block:'center'});const r=i.getBoundingClientRect();return {x:r.left+7+(r.width-14)*${f},y:r.top+r.height/2};})()`);
}
const mouse=(cdp,type,{x,y},buttons=1)=>cdp.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons,clickCount:type==='mouseMoved'?0:1});

/* drag a slider from fraction a to b in n moves, gap ms apart; returns what probe() saw before the button went up */
async function drag(cdp,selector,a,b,n,gap,probe){
 const from=await track(cdp,selector,a),to=await track(cdp,selector,b);
 await mouse(cdp,'mouseMoved',from,0);await mouse(cdp,'mousePressed',from);
 for(let k=1;k<=n;k++){await mouse(cdp,'mouseMoved',{x:from.x+(to.x-from.x)*k/n,y:from.y});if(gap)await sleep(gap);}
 const seen=probe?await cdp.evaluate(probe):null;
 await mouse(cdp,'mouseReleased',to,0);
 return seen;
}

test('Alt+T sliders show and keep at most two decimals',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  await load({home:picture(1200,700),panels:{menu:{blur:0,dim:0,saturate:100,alpha:76}},surfaces:{menu:'image'}});
  /* 外观 背景模糊: the bubble over the thumb, the range and its number box */
  await openMenu(cdp,'misc');
  const blur=`${menu} [data-menu-category=misc] input[type=range][data-game-key=blur]`;
  const seen=await drag(cdp,blur,0.1,0.4713,7,30,`(()=>{const i=document.querySelector(${JSON.stringify(blur)});const b=document.querySelector('.mg-bubble.mg-on');
   return {range:i.value,bubble:b?b.textContent:null,box:i.closest('.megulit-look-row').querySelector('input[type=number]').value};})()`);
  assert.ok(seen.bubble!==null,'the bubble shows while dragging');
  for(const [k,v] of Object.entries(seen))assert.match(v,TWO,`外观 ${k} has at most two decimals: ${JSON.stringify(seen)}`);
  await sleep(600);
  const saved=await cdp.evaluate(`localStorage.getItem('megulit-menu-background')||''`);
  const long=[...saved.matchAll(/-?\d+\.\d{3,}/g)].map(m=>m[0]);
  assert.deepEqual(long,[],`the saved 外观 setting keeps at most two decimals: ${saved.slice(0,300)}`);
  /* 文字 速度 and 校准 文本框左边距: their value boxes and ranges */
  for(const [tab,name] of [['text','galTypewriterSpeed'],['calibrate','galX']]){
   await openMenu(cdp,tab);
   const sel=`${menu} [data-menu-category=${tab}] input[type=range][name=${name}]`;
   const v=await drag(cdp,sel,0.2,0.6187,7,30,`(()=>{const i=document.querySelector(${JSON.stringify(sel)});return {range:i.value,box:i.closest('label').querySelector('output').textContent.trim()};})()`);
   assert.match(v.range,TWO,`${tab} ${name} range: ${JSON.stringify(v)}`);
   assert.match(v.box.replace(/[^\d.-]/g,''),TWO,`${tab} ${name} value box: ${JSON.stringify(v)}`);
  }
 });
});

test('dragging a 外观 slider previews live and draws the panel picture only after letting go',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  await load({home:picture(1600,900),panels:{menu:{blur:0,dim:0,saturate:100,alpha:76}},surfaces:{menu:'image'}});
  await openMenu(cdp,'misc');
  await sleep(1500);
  await cdp.evaluate(`(()=>{window.__encodes=0;const t=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(...a){window.__encodes++;return t.apply(this,a);};
   window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__long.push(Math.round(e.duration));}).observe({type:'longtask'});})()`);
  /* the panels' first pictures are drawn after the menu opens: start once nothing has been drawn for a second */
  for(let last=-1,t=performance.now();performance.now()-t<20000;await sleep(1000)){const n=await cdp.evaluate('window.__encodes');if(n===last)break;last=n;}
  await cdp.evaluate(`window.__encodes=0;window.__long=[];`);
  const blur=`${menu} [data-menu-category=misc] input[type=range][data-game-key=blur]`;
  /* a slow drag: 30 moves 80 ms apart, the way a hand moves a slider */
  const during=await drag(cdp,blur,0.05,0.6,30,80,`({encodes:window.__encodes,long:window.__long.slice(),value:document.querySelector(${JSON.stringify(blur)}).value})`);
  /* before the fix every move drew the picture again (about 2 s of long tasks for one slow drag) and rebuilt the slider under the pointer */
  assert.equal(during.encodes,0,`no picture is drawn while the slider is held: ${JSON.stringify(during)}`);
  const total=during.long.reduce((a,b)=>a+b,0);
  assert.ok(total<=500,`no long work while dragging (long tasks ${JSON.stringify(during.long)}, ${total} ms in all)`);
  assert.ok(Number(during.value)>5,`the slider follows the pointer: ${during.value}`);
  await waitFor(cdp,`window.__encodes>0`,8000);
 });
});

/* the average colour of a box of the page, from a screenshot drawn back into the page */
async function shot(cdp,clip){
 const {data}=await cdp.send('Page.captureScreenshot',{format:'png',clip:{...clip,scale:1}});
 return cdp.evaluate(`(async()=>{const i=new Image();await new Promise((ok,no)=>{i.onload=ok;i.onerror=no;i.src='data:image/png;base64,${data}';});
  const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);return Array.from(x.getImageData(0,0,c.width,c.height).data);})()`);
}
const backdrop=(cdp,css)=>cdp.evaluate(`(()=>{let f=document.getElementById('test-game');if(!f){f=document.createElement('div');f.id='test-game';document.body.prepend(f);}
 f.style.cssText='position:fixed;inset:0;z-index:-2147483647;pointer-events:none;background:${css}';})()`);

test('the 背景图 surface is opaque and draws nothing outside its rounded corners',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  await load({home:picture(1200,700),panels:{menu:{blur:0,dim:0,saturate:100,alpha:76,radius:20}},surfaces:{menu:'image'}});
  await openMenu(cdp,'hotkeys');
  const r=await cdp.evaluate(`(()=>{const r=document.querySelector('${menu}').getBoundingClientRect();return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)};})()`);
  /* the same panel over a white and over a black game: an opaque panel looks the same over both */
  const inner={x:r.x+30,y:r.y+r.h-40,width:60,height:24};
  await backdrop(cdp,'#fff');await sleep(300);const white=await shot(cdp,inner);
  await backdrop(cdp,'#000');await sleep(300);const black=await shot(cdp,inner);
  let diff=0;for(let i=0;i<white.length;i+=4)for(let k=0;k<3;k++)diff+=Math.abs(white[i+k]-black[i+k]);diff/=white.length/4*3;
  assert.ok(diff<2,`the game does not show through the picture: mean difference ${diff.toFixed(1)} between a white and a black game`);
  /* over a white game, the pixels just outside each rounded corner are the game's */
  await backdrop(cdp,'#fff');await sleep(300);
  for(const [cx,cy] of [[r.x,r.y],[r.x+r.w-4,r.y],[r.x,r.y+r.h-4],[r.x+r.w-4,r.y+r.h-4]]){
   const px=await shot(cdp,{x:cx,y:cy,width:4,height:4});
   const corner=[cx===r.x?0:3,cy===r.y?0:3],o=(corner[1]*4+corner[0])*4;
   assert.ok(px[o]>=250&&px[o+1]>=250&&px[o+2]>=250,`nothing dark outside the corner at ${cx},${cy}: ${px.slice(o,o+3)}`);
  }
 });
});

test('Alt+T pages share one row grid and the header keeps its parts apart',{skip:!hasEdge,timeout:180000},async()=>{
 await withReader(async(cdp,load)=>{
  await load({home:picture(1200,700),panels:{menu:{blur:0,dim:0,saturate:100,alpha:76}},surfaces:{menu:'image'}});
  /* Each short switch leads its label. Two equal columns share the same grid on 文字 and 记录. */
  await openMenu(cdp,'text');
  const text=await cdp.evaluate(`(()=>{
   const d=document.querySelector('${menu}'),rect=n=>n.getBoundingClientRect();
   const rows=['galTranslationInline','galJapaneseOneLine','galAutoScale','galTranslationAutoShrink'].map(name=>{
    const i=d.querySelector('[name='+name+']'),l=i.closest('label'),r=rect(l),g=rect(l.parentElement);
    return {x:r.left-g.left,y:r.top,w:r.width,h:r.height,area:g.width,switchX:rect(i).left-r.left};
   });
   const bar=d.querySelector('[data-ac-id=text]');
   return {rows,tops:[...new Set([...bar.children].map(b=>rect(b).top))],overflow:bar.scrollWidth-bar.clientWidth};
  })()`);
  for(const [i,row] of text.rows.entries()){
   assert.ok(Math.abs(row.switchX)<1&&row.h>=40,'the switch leads its clickable label');
   assert.ok(Math.abs(2*row.w+12-row.area)<1,'two equal cells with a 12px gutter');
   assert.ok(Math.abs(row.x-(i%2)*(row.w+12))<1,'each column starts on the grid');
   assert.equal(row.y,text.rows[i-i%2].y,'paired switches line up');
  }
  assert.ok(text.rows[2].y>text.rows[0].y);
  assert.equal(text.tops.length,1,'one row of sub-tabs');
  assert.ok(text.overflow<=1,'all Chinese sub-tabs fit at the default width');
  /* 记录 keeps the same two columns, aligned value boxes and one-line shortcut. */
  await openMenu(cdp,'log');
  const log=await cdp.evaluate(`(()=>{const c=document.querySelector('${menu} .megulit-menu-content'),cr=c.getBoundingClientRect(),right=Math.round(cr.right-parseFloat(getComputedStyle(c).paddingRight)-(c.offsetWidth-c.clientWidth));
   const s=document.querySelector('${menu} .megulit-log-settings');
   const toggles=[...s.querySelectorAll('.megulit-log-toggles input[type=checkbox]')].map(i=>Math.round(i.getBoundingClientRect().left-s.getBoundingClientRect().left));
   const outputs=[...s.querySelectorAll('.megulit-log-row>output')].map(o=>{const r=o.getBoundingClientRect();return {right:Math.round(r.right),w:Math.round(r.width)};});
   const hk=s.querySelector('.megulit-log-hotkey').closest('.megulit-log-row').getBoundingClientRect();
   return {right,width:s.getBoundingClientRect().width,toggles:[...new Set(toggles)],outputs,hotkeyRow:Math.round(hk.height),max:[...s.querySelectorAll('select')].pop().selectedOptions[0].textContent};})()`);
  assert.deepEqual(log.toggles,[0,Math.round((log.width+12)/2)],`记录: the switches occupy two columns: ${JSON.stringify(log)}`);
  for(const o of log.outputs)assert.equal(o.right,log.right,`记录: the value boxes end on the right edge: ${JSON.stringify(log.outputs)}`);
  assert.equal(new Set(log.outputs.map(o=>o.w)).size,1,`记录: the value boxes are one width: ${JSON.stringify(log.outputs)}`);
  assert.ok(log.hotkeyRow<=44,`记录: the shortcut row is one line: ${log.hotkeyRow}px`);
  /* 外观 uses the same value column */
  await openMenu(cdp,'misc');
  const look=await cdp.evaluate(`[...document.querySelectorAll('${menu} [data-menu-category=misc] .megulit-look-num')].filter(n=>n.checkVisibility()).map(n=>{const r=n.getBoundingClientRect();return {right:Math.round(r.right),w:Math.round(r.width)};})`);
  for(const n of look)assert.deepEqual(n,{right:log.right,w:log.outputs[0].w},`外观 and 记录 share the value column: ${JSON.stringify({look,log:log.outputs[0]})}`);
  /* header: the save state on its own line; 教程 and × on one centre line inside the header; the save button is a capsule */
  const head=await cdp.evaluate(`(()=>{const d=document.querySelector('${menu}'),r=e=>e.getBoundingClientRect(),h=r(d.querySelector('.megulit-menu-header')),t=d.querySelector('.megulit-menu-header h3'),s=r(t.querySelector('[data-calibration-current]'));
   const range=document.createRange();range.selectNodeContents(t);const title=[...range.getClientRects()][0];
   const tour=r(d.querySelector('#mg-menu-tour')),close=r(d.querySelector('.megulit-menu-close')),save=d.querySelector('footer button[type=submit]');
   return {statusTop:s.top,titleBottom:title.bottom,tourMid:tour.top+tour.height/2,closeMid:close.top+close.height/2,buttonsBottom:Math.max(tour.bottom,close.bottom),headerBottom:h.bottom,contentTop:r(d.querySelector('.megulit-menu-content')).top,
    saveRadius:parseFloat(getComputedStyle(save).borderTopLeftRadius),saveHeight:r(save).height,status:t.querySelector('[data-calibration-current]').textContent};})()`);
  assert.ok(head.statusTop>=head.titleBottom-1,`the save state is on its own line under the title: ${JSON.stringify(head)}`);
  assert.ok(Math.abs(head.tourMid-head.closeMid)<=1,`教程 and × share a centre line: ${JSON.stringify(head)}`);
  assert.ok(head.buttonsBottom<=head.headerBottom&&head.contentTop>=head.headerBottom-1,`header and content do not overlap: ${JSON.stringify(head)}`);
  assert.ok(head.saveRadius>=head.saveHeight/2-1,`保存本作品设置 is a capsule: ${JSON.stringify(head)}`);
 });
});

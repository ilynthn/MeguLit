// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 特效 / 主页背景 / 常规与外观的颜色 (2026-12-07, owner on 1.4.36: 「逗我呢这一个这么大位置 而且我需要预览啊 这特效谁知道是啥」
   「主页背景这边也是」「这恢复默认太丑了 而且背景那个横细线根本不知道在哪调」「可以压暗但是不知道为什么根本调不亮了」). The real web/
   UI in headless Edge: each effect's strength is one short line inside its card and the card has a demo that plays on
   click (not with 全部关闭 or reduced motion); 主页背景 has a live home preview that follows its sliders, and holds 首页光效 and
   the line texture, still found by the search and saved to the same preferences; a colour's reset is an icon that only
   shows while the colour is not the default; and 背景变暗 at 0 shows the picture as it is. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

/* a flat one-colour PNG */
function flatPng(w,h,rgb){const zlib=require('node:zlib'),chunk=(type,data)=>{const len=Buffer.alloc(4),sum=Buffer.alloc(4),body=Buffer.concat([Buffer.from(type),data]);len.writeUInt32BE(data.length);sum.writeUInt32BE(zlib.crc32(body));return Buffer.concat([len,body,sum]);};
 const row=Buffer.concat([Buffer.from([0]),Buffer.alloc(w*3).map((_,i)=>rgb[i%3])]),head=Buffer.alloc(13);head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(Buffer.concat(Array(h).fill(row)))),chunk('IEND',Buffer.alloc(0))]);}

/* home: [r,g,b] saves a flat picture of that colour as the home background, the way 主页背景 → 选择图片 does, before the page opens */
async function openApp(t,section='general',{home=null}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-settings-visual-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 if(home){const file=path.join(root,'home.png');fs.writeFileSync(file,flatPng(320,180,home));await service.call({action:'asset_set',slot:'home',path:file});}
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 /* a headless page counts as an unfocused window, which MeguLit draws dimmed */
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('megulit-settings-section',${JSON.stringify(section)})`});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+60000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  window.__quiet=()=>document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  window.__open=async id=>{__quiet();(await __wait(()=>id==='fx'?document.querySelector('[data-fx-panel]'):document.querySelector('.settings-nav [data-section="'+id+'"]'),'the '+id+' button')).click();
   await __wait(()=>id==='fx'?document.querySelector('.fx-panel'):document.querySelector('.settings-nav [data-section="'+id+'"].active')&&document.querySelector('.settings-content form'),id);await __sleep(400);__quiet();};
  return 1;})()`);
 const prefs=()=>JSON.parse(fs.readFileSync(path.join(root,'data','preferences.json'),'utf8'));
 return {root,browser,prefs};
}
const settle=async(read,ok,ms=8000)=>{const end=Date.now()+ms;let v=read();while(!ok(v)&&Date.now()<end){await new Promise(r=>setTimeout(r,100));v=read();}return v;};

test('特效: each strength is one short line in its card, and each card shows what its effect looks like',{skip:!hasEdge,timeout:180000},async t=>{
 const {browser}=await openApp(t);
 await browser.evaluate(`(async()=>{await __megulitTest.navigate('settings');await __wait(()=>document.querySelector('[data-fx-panel]'),'特效');await __open('fx');return 1;})()`);
 const seen=await browser.evaluate(`(async()=>{const c=document.querySelector('.fx-panel');c.querySelector('details.fx-strength')?.setAttribute('open','');await __sleep(200);
  const lines=[...c.querySelectorAll('[data-fx-k]')].map(x=>({id:x.dataset.fxK,h:Math.round(x.getBoundingClientRect().height),inCard:x.closest('[data-fx]')?.dataset.fx===x.dataset.fxK}));
  const demos=[...c.querySelectorAll('[data-fx] .fx-demo')].map(d=>({id:d.closest('[data-fx]').dataset.fx,w:Math.round(d.getBoundingClientRect().width),h:Math.round(d.getBoundingClientRect().height),pieces:d.querySelectorAll('.fx-stage>*').length}));
  return {lines,demos};})()`);
 assert.equal(seen.lines.length,8);
 for(const line of seen.lines){assert.ok(line.h<60,`${line.id}: the strength line is ${line.h} px tall`);assert.ok(line.inCard,`${line.id}: its strength sits in its own card`);}
 assert.equal(seen.demos.length,8);
 for(const demo of seen.demos)assert.ok(demo.w>=80&&demo.h>=40&&demo.pieces>0,`${demo.id} has a visible demo: ${JSON.stringify(demo)}`);
 const play=await browser.evaluate(`(async()=>{const c=document.querySelector('.fx-panel'),blast=c.querySelector('[data-fx="explosion"] .fx-demo');blast.click();await __wait(()=>blast.classList.contains('is-playing')&&blast.getAnimations({subtree:true}).length>0,'demo playing');
  return {playing:blast.classList.contains('is-playing'),moving:blast.getAnimations({subtree:true}).length>0,panel:Math.round(c.getBoundingClientRect().height)};})()`);
 assert.ok(play.playing&&play.moving,'a click plays the demo');
 assert.ok(play.panel<900,`the 特效 page is ${play.panel} px tall`);
 /* 全部关闭 and reduced motion: nothing plays */
 const quiet=await browser.evaluate(`(async()=>{const c=document.querySelector('.fx-panel');c.querySelector('[data-fx-preset="off"]').click();await __sleep(100);
  const d=document.querySelector('[data-fx="explosion"] .fx-demo');d.click();await __sleep(250);const off=d.classList.contains('is-playing');
  document.querySelector('[data-fx-preset="all"]').click();await __sleep(100);return {off};})()`);
 await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 const reduced=await browser.evaluate(`(async()=>{const d=document.querySelector('[data-fx="explosion"] .fx-demo');d.click();await __sleep(250);return d.classList.contains('is-playing');})()`);
 assert.deepEqual({off:quiet.off,reduced},{off:false,reduced:false});
});

test('主页背景: a live home preview follows the sliders; 首页光效 and the line texture live here and save as before',{skip:!hasEdge,timeout:180000},async t=>{
 const {browser,prefs}=await openApp(t,'background');
 const hasPreview=await browser.evaluate(`(async()=>{await __megulitTest.navigate('settings');await __open('background');await __sleep(600);return !!document.querySelector('[data-hb-preview]');})()`);
 assert.ok(hasPreview,'主页背景 shows a live preview of the home page');
 /* what the preview shows and how it follows each control: validation/home-background-preview.test.cjs */
 const look=await browser.evaluate(`(async()=>{const p=document.querySelector('[data-hb-preview]'),box=p.getBoundingClientRect();await __wait(()=>p.dataset.ready,'the home preview');
  const set=(el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));};set(document.querySelector('[data-search-key="homeLines"] input'),40);await __sleep(200);
  return {size:[Math.round(box.width),Math.round(box.height)],general:[...(document.querySelector('#settings-form')?.elements||[])].map(e=>e.name).filter(n=>/glow/i.test(n))};})()`);
 assert.ok(look.size[0]>=400&&look.size[1]>=220,`the preview is ${look.size}`);
 /* the lines are one value for every page (validation/glass-lines.test.cjs); the page glass settings stay as they were */
 const veil=await settle(prefs,p=>p.glassLines===.4);
 assert.deepEqual({lines:veil.glassLines,own:veil.pageVeilOwn,preset:veil.pageVeilPreset??'standard'},{lines:.4,own:[],preset:'standard'});

 /* 首页光效: found by the search on this page, the row is shown, and it saves glow / glowSpeed as before */
 const glow=await browser.evaluate(`(async()=>{const s=document.querySelector('.settings-search');s.value='首页光效';s.dispatchEvent(new Event('input'));
  const hit=[...document.querySelectorAll('.settings-search-results [data-result]')].find(b=>b.querySelector('span').textContent.startsWith('首页光效'));
  const where=hit?.querySelector('small').textContent,old=document.querySelector('[data-search-key="glow"] input');hit.click();
  const box=await __wait(()=>{const b=document.querySelector('[data-search-key="glow"] input');return b&&b!==old&&b.isConnected&&b;},'the glow switch');await __sleep(300);
  const visible=box.closest('.settings-row').checkVisibility();box.checked=false;box.dispatchEvent(new Event('change',{bubbles:true}));
  const speed=document.querySelector('[data-search-key="glowSpeed"] input');speed.value='2';speed.dispatchEvent(new Event('input',{bubbles:true}));
  s.value='细线';s.dispatchEvent(new Event('input'));const lines=[...document.querySelectorAll('.settings-search-results [data-result] span')].map(x=>x.textContent).filter(x=>x.includes('细线')).sort();
  s.value='';s.dispatchEvent(new Event('input'));
  return {where,visible,lines,off:(await __wait(()=>{const p=document.querySelector('[data-hb-preview]');return p?.dataset.ready&&p;},'the home preview')).querySelector('iframe').contentDocument.documentElement.dataset.glow==='off'};})()`);
 assert.deepEqual(glow,{where:'外观 › 主页背景',visible:true,lines:['所有页面的背景细线 背景细线纹理 横线 黑线 条纹 扫描线 细线'],off:true});
 const saved=await settle(prefs,p=>p.glow===false&&p.glowSpeed===2);
 assert.deepEqual({glow:saved.glow,glowSpeed:saved.glowSpeed},{glow:false,glowSpeed:2});
 assert.deepEqual(look.general,[],'常规与外观 no longer has the glow controls');
});

test('常规与外观: a colour reset is a small icon that only shows while the colour is not the default',{skip:!hasEdge,timeout:180000},async t=>{
 const {browser,prefs}=await openApp(t);
 await browser.evaluate(`(async()=>{await __megulitTest.navigate('settings');await __open('general');document.querySelector('[data-more-appearance]').open=true;await __sleep(300);return 1;})()`);
 const seen=await browser.evaluate(`(async()=>{const form=document.querySelector('#settings-form'),shown=k=>!!form.querySelector('[data-'+k+'-reset]')?.checkVisibility();
  const fresh={bar:shown('bar'),glass:shown('glass'),gold:shown('gold')};
  const gold=form.elements.goldColor;gold.value='#33aa55';gold.dispatchEvent(new Event('input',{bubbles:true}));gold.dispatchEvent(new Event('change',{bubbles:true}));await __sleep(100);
  const b=form.querySelector('[data-gold-reset]'),r=b.getBoundingClientRect(),swatch=gold.getBoundingClientRect();
  const icon={visible:shown('gold'),text:b.textContent.trim(),svg:!!b.querySelector('svg'),label:b.getAttribute('aria-label'),title:b.title,round:getComputedStyle(b).borderRadius,w:Math.round(r.width),h:Math.round(r.height),
   beside:Math.abs((r.top+r.bottom)/2-(swatch.top+swatch.bottom)/2)<4&&r.right<=swatch.left+1,pill:getComputedStyle(gold).borderRadius};
  return {fresh,icon};})()`);
 assert.deepEqual(seen.fresh,{bar:false,glass:false,gold:false});
 assert.deepEqual({...seen.icon,pill:undefined},{visible:true,text:'',svg:true,label:'恢复默认',title:'恢复默认',round:'50%',w:28,h:28,beside:true,pill:undefined});
 assert.equal(seen.icon.pill,'999px');
 assert.equal((await settle(prefs,p=>p.goldColor==='#33aa55')).goldColor,'#33aa55');
 const after=await browser.evaluate(`(async()=>{const form=document.querySelector('#settings-form');form.querySelector('[data-gold-reset]').click();await __sleep(100);return !!form.querySelector('[data-gold-reset]').checkVisibility();})()`);
 assert.equal(after,false);
 assert.equal((await settle(prefs,p=>p.goldColor==='')).goldColor,'');
});

test('背景变暗 at 0 shows the home picture at its own brightness, and 71 darkens it',{skip:!hasEdge,timeout:180000},async t=>{
 /* a flat picture of known brightness is the home background. 2026-12-14 (CI #2325): the test used to paint its own picture
    1.5 s after opening home; on a slow runner the page's own background (the default picture, loaded and painted when it
    arrives) landed after that and covered it, so both 背景变暗 values measured the dark default picture (19.1 / 22.2).
    Now the page paints the saved picture itself, and the test waits for that paint */
 const {browser}=await openApp(t,'general',{home:[190,170,150]});
 await browser.evaluate(`(async()=>{await __megulitTest.navigate('home');__quiet();
  await __wait(()=>(document.querySelector('.app-backdrop')?.style.getPropertyValue('--home-image')||'').startsWith('url('),'the home picture');return 1;})()`);
 const luma=async(dim,glass)=>{await browser.evaluate(`(async()=>{dispatchEvent(new CustomEvent('megulit-background-preview',{detail:{dim:${dim}}}));
   ${glass?"document.documentElement.style.setProperty('--glass-a','0');document.documentElement.style.setProperty('--glass-b','0px');":''}await __sleep(700);__quiet();await __sleep(300);return 1;})()`);
  const shot=await browser.send('Page.captureScreenshot',{format:'png',clip:{x:600,y:450,width:500,height:300,scale:1}});
  return browser.evaluate(`(async()=>{const img=new Image();img.src='data:image/png;base64,${shot.data}';await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);
   const d=x.getImageData(0,0,c.width,c.height).data;let t=0;for(let i=0;i<d.length;i+=4)t+=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];return t/(d.length/4);})()`);};
 const picture=.2126*190+.7152*170+.0722*150;
 const dim0=await luma(0),dim71=await luma(71),bare=await luma(0,true);
 assert.ok(dim0-dim71>40,`背景变暗 0 is ${dim0.toFixed(1)}, 71 is ${dim71.toFixed(1)}: they should differ clearly`);
 assert.ok(Math.abs(bare-picture)<6,`with the page glass cleared, 背景变暗 0 shows ${bare.toFixed(1)}; the picture is ${picture.toFixed(1)}`);
});

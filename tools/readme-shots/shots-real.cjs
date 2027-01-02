'use strict';
/* README screenshots from the real library: needs README_REAL_FROM=<install dir> README_REAL_ALL=1 (see lib.cjs). Pages that need the network
   (community, daily, torch) use the real interfaces. node tools/readme-shots/shots-real.cjs [community|daily|torch|novel|kana|grammar ...] */
const {openDemo,sleep}=require('./lib.cjs');
const want=process.argv.slice(2).filter(a=>['community','daily','torch','novel','kana','grammar'].includes(a));const on=n=>!want.length||want.includes(n);
const waitFor=async(d,js,ms=60000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await d.evaluate(js).catch(()=>false))return true;await sleep(500);}return false;};
(async()=>{
 const d=await openDemo({fixtures:{}});
 try{
  await d.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  if(on('community')){await d.go('leaderboard','',30000);await d.evaluate(`document.querySelector('[data-lb-tab="${process.env.README_LB_TAB||'gal'}"]')?.click()`);await sleep(25000);
   /* other readers' names and levels are not ours to show: blur the ranking grid */
   await d.evaluate(`(()=>{for(const g of document.querySelectorAll('main *')){const k=[...g.children];if(k.length>=6&&k.filter(c=>/Lv\\.\\d+/.test(c.textContent)).length>=6)g.style.filter='blur(9px)';}})()`);await sleep(500);
   console.log(await d.shot('community'));}
  if(on('daily')){await d.go('leaderboard','',20000);await d.evaluate(`document.querySelector('button[data-lb-tab="front"]')?.click()`);await sleep(1500);await d.evaluate(`document.querySelector('[data-cf-refresh]')?.click()`);await sleep(20000);console.log(await d.shot('daily'));}
  if(on('novel')){await d.go('novel','shelf',4000);console.log(await d.shot('novel'));}
  if(on('kana')){await d.go('learning','kana',3500);
   const click=sel=>d.evaluate(`(()=>{const h=document.querySelector('.kana-host');if(!h)return 'no host';const e=h.shadowRoot.querySelector(${JSON.stringify(sel)});if(!e)return 'missing '+${JSON.stringify(sel)};e.click();return 'ok';})()`);
   console.log(await click('[data-go="gojuon.html"]'));await sleep(1800);console.log(await click('#cat [data-v="yoon"]'));await sleep(900);await d.clean();console.log(await d.shot('learning-kana'));}
  if(on('grammar')){await d.go('learning','grammar',7000);await d.clean();console.log(await d.shot('learning-grammar'));}
  if(on('torch')){await d.send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__TORCH_HOUR=19;'}).catch(()=>{});
   await d.go('torch','',2000);await waitFor(d,`!!document.querySelector('.torch-monument')?.__torch&&!document.querySelector('.tm-canvas')?.inert`,120000);await sleep(5000);
   for(let i=0;i<3;i++){await d.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:800,y:480,deltaX:0,deltaY:-100});await sleep(350);}await sleep(3000);await d.clean();console.log(await d.shot('torch'));}
 }finally{await d.close();}
})().catch(e=>{console.error(e);process.exit(1);});

'use strict';
/* community.jpg (社区 · 作品榜) and torch.jpg (传火碑) with invented data. Usage: node shots-community-torch.cjs [community|torch] */
const {openDemo,sleep}=require('./lib.cjs');
const which=process.argv[2]||'all';
const WORKS=[
 ['星降る丘の約束','星落山丘的约定',2021,8.41,5120,232],['白鷺と硝子の街','白鹭与玻璃之街',2019,8.37,4388,190],['紅茶と夜明け前','红茶与黎明之前',2023,8.29,3901,12],
 ['潮騒のレター','潮声的信',2018,8.22,3544,200],['花冠のアルカナ','花冠的奥秘',2022,8.18,3120,320],['雨宿りの停留所','避雨的车站',2020,8.11,2877,160],
 ['月灯りの図書室','月光下的图书室',2017,8.05,2650,265],['猫とオルゴール','猫与八音盒',2024,7.98,2410,35],['夏空コンチェルト','夏空协奏曲',2016,7.93,2233,205],
 ['終電のあとで','末班车之后',2025,7.88,2019,250],['琥珀色の航海日誌','琥珀色的航海日志',2015,7.84,1842,28],['硝子細工のワルツ','玻璃工艺的华尔兹',2021,7.79,1710,300]];
const NICKS=['小夜灯','Rin_a','雾岛','Aoi','白茶','somnia','夜航船','Kirara','柚子汽水','ふゆの','Noct','晨雾','Haru','星屑','Lumi','月见团子','遥','Sora','灯火','rainy_k'];
/* paints a cover in the page and returns a small JPEG data URI */
const paint=(d,title,hue)=>d.evaluate(`(async()=>{const W=120,H=170,c=new OffscreenCanvas(W,H),x=c.getContext('2d');const h=${hue},s=55;const hs=(a,b,l)=>'hsl('+(((a%360)+360)%360)+','+b+'%,'+l+'%)';
 const k=x.createLinearGradient(0,0,0,H);k.addColorStop(0,hs(h,s,72));k.addColorStop(.6,hs(h+28,s,55));k.addColorStop(1,hs(h+60,s,24));x.fillStyle=k;x.fillRect(0,0,W,H);
 x.fillStyle='rgba(255,255,255,.85)';x.beginPath();x.arc(W*.7,H*.3,16,0,7);x.fill();
 for(let n=0;n<3;n++){x.fillStyle=hs(h+30+n*10,s-8,34-n*8);x.beginPath();x.moveTo(0,H*(.62+n*.08));for(let i=0;i<=6;i++)x.lineTo(W*i/6,H*(.62+n*.08)-9*Math.sin(i*1.3+n));x.lineTo(W,H);x.lineTo(0,H);x.fill();}
 x.fillStyle='rgba(10,5,10,.5)';x.fillRect(0,H*.74,W,H*.26);x.fillStyle='#fff';x.textAlign='center';const t=${JSON.stringify(title)},m=Math.ceil(t.length/2);x.font='700 13px serif';
 (t.length>6?[t.slice(0,m),t.slice(m)]:[t]).forEach((l,i,a)=>x.fillText(l,W/2,H*.86+i*15-(a.length-1)*7));
 const b=await c.convertToBlob({type:'image/jpeg',quality:.8}),u=new Uint8Array(await b.arrayBuffer());let s2='';for(let i=0;i<u.length;i+=8192)s2+=String.fromCharCode(...u.subarray(i,i+8192));return 'data:image/jpeg;base64,'+btoa(s2);})()`);

async function community(){
 let covers=null;
 const d=await openDemo({fixtures:{
  charts_view:async req=>{covers||=await Promise.all(WORKS.map(w=>paint(d,w[0],w[5])));
   const src=req.source||'vndb';
   const items=WORKS.map((w,i)=>({rank:i+1,title:w[0],zh:w[1],year:w[2],score:w[3]-i*0+(src==='vndb'?0:-.2),votes:w[4],cover:covers[i],url:'https://example.invalid/'+i}));
   return {ok:true,state:'ok',board:req.board,source:src,updatedAt:'2026-11-28T02:00:00Z',items};},
  charts_open:async()=>({ok:true})}});
 try{
  await d.send('Emulation.setFocusEmulationEnabled',{enabled:true});await d.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await d.go('leaderboard','',3000);
  await d.evaluate(`document.querySelector('[data-lb-tab="gal"]')?.click()`);
  await sleep(3500);await d.clean();
  console.log(await d.shot('community'));
 }finally{await d.close();}
}

async function torch(){
 const games=WORKS.map(w=>w[0]);
 const T0=Date.parse('2026-03-02T10:00:00Z')/1000,N=236;
 const items=Array.from({length:N},(_,i)=>{const at=Math.floor(T0+i*(250*86400/N)+((i*7919)%40000));const nick=NICKS[i%NICKS.length]+(i>=NICKS.length?String(10+(i*37)%90):'');
  return {torchNo:i+1,name:nick,at,game:games[(i*5+i%3)%games.length],month:new Date(at*1000).toISOString().slice(0,7)};});
 const months={};for(const it of items)months[it.month]=(months[it.month]||0)+1;
 let cover=null;
 const d=await openDemo({fixtures:{
  torch_page:async req=>{const m=req.month||'',list=m?items.filter(x=>x.month===m):items,c=Number(req.cursor)||0;
   if(req.before){const b=Number(req.before),prev=list.filter(x=>x.torchNo<b).slice(-req.limit);return {ok:true,total:list.length,month:m||null,items:prev,hasPrevious:prev.length>0&&prev[0].torchNo>1};}
   const from=list.findIndex(x=>x.torchNo>c),slice=from<0?[]:list.slice(from,from+(req.limit||300));
   return {ok:true,total:list.length,month:m||null,items:slice,next:slice.length&&from+slice.length<list.length?String(slice[slice.length-1].torchNo):null};},
  torch_months:async()=>({ok:true,available:true,total:N,months:Object.keys(months).sort().map(k=>({month:k,n:months[k]}))}),
  torch_find:async()=>({ok:true,available:true,items:[]}),
  torch_me:async()=>({ok:true,available:true,items:[]}),
  seed_cover:async()=>cover||(cover=await paint(d,'星降る丘の約束',232))}});
 try{
  await d.send('Emulation.setFocusEmulationEnabled',{enabled:true});await d.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await d.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__TORCH_HOUR=19;`}).catch(()=>{});
  await d.go('torch','',2000);
  for(let i=0;i<120;i++){if(await d.evaluate(`!!document.querySelector('.torch-monument')?.__torch&&!document.querySelector('.tm-canvas')?.inert`).catch(()=>false))break;await sleep(500);}
  await sleep(4000);
  const dolly=+(process.env.DOLLY||3);for(let i=0;i<dolly;i++){await d.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:800,y:480,deltaX:0,deltaY:(+process.env.DY||-100)});await sleep(350);}
  await sleep(3000);await d.clean();
  console.log(await d.evaluate(`JSON.stringify({status:document.querySelector('.tm-status')?.textContent,count:document.querySelector('.tm-count')?.textContent,canvas:!!document.querySelector('.tm-canvas')})`));
  console.log(await d.shot('torch'));
 }finally{await d.close();}
}
(async()=>{if(which==='all'||which==='community')await community();if(which==='all'||which==='torch')await torch();})().catch(e=>{console.error(e);process.exit(1);});

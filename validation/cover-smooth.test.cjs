// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 店主：封面锐度高、锯齿感强。封面原图常是显示尺寸的好几倍（2022×2852 显示成 157×219），浏览器一次缩这么多用带锐化的
   三次插值，细线断成锯齿，看着发硬。web/cover-smooth.js 在 document 上统一处理：显示得比原图小一半以上的图，先按面积平均缩到
   显示尺寸再给 <img>。这里用一张画满 3px 细曲线（像线稿、发丝）的 1600×2000 图，显示成 157×219。
   断言画在屏幕上的像素：起伏要小（和面积平均的参照接近）；图片之后放大显示时换回原图，不会糊。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('大图缩成小封面时按面积平均缩，画出来平滑；放大显示时换回原图',{skip:!hasEdge&&'Edge not installed',timeout:120000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-cover-smooth-'));let server,cdp;
 const page=`<!doctype html><meta charset="utf-8"><body style="margin:0;background:#000">
<div class="lm-cover" id="box" style="position:absolute;left:20px;top:20px;width:157px;height:219px;border-radius:12px;overflow:hidden"><img id="cover" alt="" style="width:100%;height:100%;object-fit:cover;display:block"></div>
<script type="module">
const c=document.createElement('canvas');c.width=1600;c.height=2000;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,1600,2000);
x.fillStyle='#ddd';x.fillRect(0,0,1600,2000);x.strokeStyle='rgb(30,30,30)';x.lineWidth=3;let r=7;const rnd=()=>(r=(r*1103515245+12345)%2147483648)/2147483648;for(let i=0;i<400;i++){x.beginPath();x.moveTo(rnd()*1600,rnd()*2000);x.bezierCurveTo(rnd()*1600,rnd()*2000,rnd()*1600,rnd()*2000,rnd()*1600,rnd()*2000);x.stroke();}
window.__ready=true;window.__src=c.toDataURL('image/png');
const mod=await import('/web/cover-smooth.js');mod.smoothImages(document);
window.__original=im=>mod.originalCoverSource?.(im)??im.getAttribute('src');
const extra=document.createElement('div');extra.className='lo-thumb';document.body.append(extra);
const adult=new Image();adult.width=100;adult.height=125;adult.id='adult';extra.append(adult);adult.src=window.__src+'#r18';
const detached=new Image();detached.width=100;detached.height=125;detached.id='detached';
detached.onload=()=>{detached.onload=null;extra.append(detached);mod.observeCover?.(detached);};
detached.src=window.__src;
document.querySelector('#cover').src=window.__src;window.__loaded=true;</script>`;
 try{
  server=await new Promise(r=>{const s=http.createServer((req,res)=>{const u=new URL(req.url,'http://x').pathname;if(u==='/'){res.writeHead(200,{'content-type':'text/html'});return res.end(page);}
   const f=path.join(ROOT,u);if(!f.startsWith(path.join(ROOT,'web'))||!fs.existsSync(f)){res.writeHead(404);return res.end();}
   res.writeHead(200,{'content-type':'text/javascript'});res.end(fs.readFileSync(f));});s.listen(0,'127.0.0.1',()=>r(s));});
  cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:400,height:300,deviceScaleFactor:1,mobile:false});
  await openAppPage(cdp,'fixture',`http://127.0.0.1:${server.address().port}/`);
  const until=async(js,label)=>{const end=Date.now()+20000;while(!await cdp.evaluate(js).catch(()=>false)){assert.ok(Date.now()<end,label);await sleep(100);}};
  await until(`window.__loaded===true&&document.querySelector('#cover').complete&&document.querySelector('#cover').naturalWidth>0`,'图片加载');
  await until(`document.querySelector('#cover').naturalWidth<=320`,'大图换成了缩好的图');
  await sleep(300);
  /* 屏幕上画出来的图：去掉圆角附近，量高频能量（每个像素和上下左右四邻的亮度差，取平均）。一次缩十倍时浏览器是隔着取样，细线断成一截一截的锯齿，高频能量高；面积平均缩出来平滑 */
  const shot=await cdp.send('Page.captureScreenshot',{format:'png',clip:{x:20,y:20,width:157,height:219,scale:1}});
  const drawn=JSON.parse(await cdp.evaluate(`(async()=>{const im=new Image();im.src=${JSON.stringify('data:image/png;base64,'+shot.data)};await im.decode();
   const c=document.createElement('canvas');c.width=157;c.height=219;const x=c.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(16,16,128,168).data;
   const W=128,g=(i,j)=>{const k=(j*W+i)*4;return (d[k]+d[k+1]+d[k+2])/3;};let e=0,n=0;for(let j=1;j<167;j++)for(let i=1;i<W-1;i++){e+=Math.abs(4*g(i,j)-g(i-1,j)-g(i+1,j)-g(i,j-1)-g(i,j+1));n++;}
   const img=document.querySelector('#cover');return JSON.stringify({lap:Math.round(e/n*100)/100,natural:img.naturalWidth});})()`));
  t_diag(drawn);
  assert.ok(await cdp.evaluate("document.querySelector('#adult').getAttribute('src')===window.__src+'#r18'"),'保留原有遮挡和揭示标识');
  assert.ok(await cdp.evaluate("window.__original(document.querySelector('#cover'))===window.__src"),'刷新时仍能认出原图');
  await until("document.querySelector('#detached')?.naturalWidth===100",'离线载入后才放入搜索页的缩略图也得到平滑处理');
  assert.ok(drawn.natural<=320,'换成显示尺寸附近的图：'+JSON.stringify(drawn));
  assert.ok(drawn.lap<=120,'画出来是平滑的，没有锯齿（高频能量不超过 120；直接交给浏览器缩是 257）：'+JSON.stringify(drawn));
  /* 放大显示（翻开、详情页大封面）：换回原图，不拿小图去放大 */
  await cdp.evaluate(`(()=>{const b=document.querySelector('#box');b.style.width='800px';b.style.height='1000px';return 1;})()`);
  await until(`document.querySelector('#cover').naturalWidth>=1600||document.querySelector('#cover').naturalWidth>=800`,'放大后换回足够大的图');
 }finally{await cdp?.stop();server?.close();await new Promise(r=>setTimeout(r,400));try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
 function t_diag(v){process.stdout.write('# 画出来的封面 '+JSON.stringify(v)+'\n');}
});

// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 店主：翻卡背面的 CG 太锐（缩小后线条发硬、锯齿）；CG 慢慢平移时，慢-快-慢里两头慢的地方一帧一帧地卡。
   真实的 web/detail-flip.js 和 detail-tv.css 在无头 Edge 里跑：卡翻到背面，截屏量看得到的像素：
   - 一张 1px 黑白竖纹的 CG 缩进卡里，好的缩小是一片均匀的灰；锯齿就是一条条黑白杂纹（相邻像素差很大）。
   - 平移开头的慢段，按 25ms 一步取画面：每一步亮条都往左挪一点（亚像素），不能有几步原地不动再跳一整像素。没装 Edge 时跳过。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startWeb, startEdge } = require('./library-views-perf.cjs');

const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

/* mounts a detail card (the game detail head's markup) whose only CG is drawn by `paint` on a w×h canvas, turns it over and waits */
const MOUNT = (w, h, paint) => `(async()=>{
  document.body.innerHTML='';document.body.style.cssText='margin:0;background:#000';
  if(!document.querySelector('link[href="/detail-tv.css"]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/detail-tv.css';document.head.append(l);await new Promise(r=>l.onload=r);}
  const c=document.createElement('canvas');c.width=${w};c.height=${h};const g=c.getContext('2d');(${paint})(g,${w},${h});
  const data=c.toDataURL('image/png').split(',')[1];
  document.body.insertAdjacentHTML('beforeend','<div class="detail-cover tv-card tv-holo dtv-flipcard" style="position:absolute;left:40px;top:40px;width:168px;height:224px;perspective:900px"><div class="tv-face dtv-tilt" style="width:100%;height:100%"><div class="dtv-flip"><div class="dtv-side dtv-front"></div><div class="dtv-side dtv-back"><div class="dtv-back-art"></div></div></div></div></div>');
  const card=document.querySelector('.dtv-flipcard');
  const api=async a=>a==='game_cgs'?{items:['cg.png']}:a==='game_cg'?{mime:'image/png',data}:{};
  const {flipCard}=await import('/detail-flip.js');flipCard(card,{api,id:'g',esc:String,game:{title:'霧'},locale:'zh'});
  await new Promise(r=>setTimeout(r,100));card.click();
  for(let i=0;i<100&&!(document.querySelector('.dtv-back-art.is-cg')&&!card.classList.contains('is-flipping')&&card.getAttribute('aria-pressed')==='true');i++)await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,1200));
  const pan=document.querySelector('.dtv-back-art').firstElementChild.getAnimations()[0];pan.pause();pan.currentTime=0;
  window.__pan=pan;return true;})()`;

test('翻卡背面的 CG：缩小不起锯齿，慢慢平移时每一小步都在动', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-detail-card-cg-'));
  const web = await startWeb(), browser = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { await browser.stop(); web.close(); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });
  await browser.send('Page.navigate', { url: 'http://127.0.0.1:' + web.address().port + '/detail-tv.css' });
  await new Promise(r => setTimeout(r, 500));
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 400, height: 400, deviceScaleFactor: 1, mobile: false });
  /* the card's inner area (inside the 8px gold frame and away from the caption), as luminance rows */
  const shot = async () => {
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { x: 40 + 20, y: 40 + 40, width: 128, height: 100, scale: 1 } });
    return browser.evaluate(`(async()=>{const i=new Image();i.src='data:image/png;base64,${data}';await i.decode();const c=new OffscreenCanvas(i.naturalWidth,i.naturalHeight),g=c.getContext('2d');g.drawImage(i,0,0);
      const d=g.getImageData(0,0,c.width,c.height).data,rows=[];for(let y=0;y<c.height;y++){const r=[];for(let x=0;x<c.width;x++){const k=(y*c.width+x)*4;r.push(.2126*d[k]+.7152*d[k+1]+.0722*d[k+2]);}rows.push(r);}return rows;})()`);
  };

  /* 1600×900 CG of 1px black and white columns: about a 4× downscale into the card */
  assert.equal(await browser.evaluate(MOUNT(1600, 900, `(g,w,h)=>{g.fillStyle='#000';g.fillRect(0,0,w,h);g.fillStyle='#fff';for(let x=0;x<w;x+=2)g.fillRect(x,0,1,h);}`)), true);
  const stripes = await shot();
  let jag = 0, n = 0;
  for (const row of stripes) for (let x = 1; x < row.length; x++) { jag += Math.abs(row[x] - row[x - 1]); n++; }
  jag /= n;
  assert.ok(jag < 1.5, `1px 细纹缩进卡里应是一片均匀的灰，相邻像素平均差 ${jag.toFixed(2)}（实测：高质量缩小 0.19，直接拿原图缩 4.99）`);

  /* a dark CG with one bright 3px column near the left; the pan's slow start, 25ms apart */
  assert.equal(await browser.evaluate(MOUNT(1600, 900, `(g,w,h)=>{g.fillStyle='#202020';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.fillRect(500,0,12,h);}`)), true);
  const centres = [];
  for (let ms = 600; ms <= 1100; ms += 25) {
    await browser.evaluate(`(window.__pan.currentTime=${ms},new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))`);
    const rows = await shot(), col = rows[50];
    let sum = 0, at = 0;
    col.forEach((v, x) => { const w = Math.max(0, v - 40); sum += w; at += w * x; });
    centres.push(at / sum);
  }
  const steps = centres.slice(1).map((c, i) => centres[i] - c);
  const still = steps.filter(s => Math.abs(s) < .02).length;
  assert.ok(centres.every(Number.isFinite), '亮条在画面里');
  assert.ok(centres[0] - centres[centres.length - 1] > 1, `慢段里亮条往左挪了（${centres[0].toFixed(2)} → ${centres[centres.length - 1].toFixed(2)}）`);
  assert.equal(still, 0, `慢段每 25ms 都该挪一点，原地不动的步数 ${still}/${steps.length}：${steps.map(s => s.toFixed(2)).join(' ')}`);
});

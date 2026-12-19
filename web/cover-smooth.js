// SPDX-License-Identifier: GPL-3.0-or-later
/* 封面平滑（2026-12-19 店主：封面锐度高、锯齿感强）。
   根因：封面和截图是原图直接给 <img> 的（data: 地址），常是显示尺寸的 3～13 倍（2022×2852 的图显示成 157×219，库的列表小图 20×20）。
   浏览器一次缩这么多用的是带锐化的三次插值，线稿、发丝和小字缩出来发硬、有锯齿。查过的其他几项都不是原因：没有 image-rendering
   和锐化滤镜，canvas 绘制处都设了 imageSmoothingQuality，will-change 和变换层在同尺寸下画出来和普通 <img> 一样。
   做法：document 上一个 load 监听，库、首页、详情页、搜索结果的图片都经过这里；显示得比原图小一半以上的，先一半一半地缩
   （每步双线性，相当于面积平均），缩到显示尺寸 × 设备像素比再换给 <img>。之后显示变大（翻开、放大）到超过缩好的尺寸，换回原图重新缩。
   不处理：矢量图、image-rendering 不是 auto 的（二维码）、带 data-sharp 的、跨域读不了像素的。 */

const SHRINK = 2;
const queue = [];
const made = new Map();
const original = new Map();
let running = false;
let sizes = null;

const key = (src, w, h) => `${w}x${h}:${src.length}:${src.slice(0, 64)}:${src.slice(-64)}`;
const skip = img => img.hasAttribute('data-sharp') || /^data:image\/svg|\.svg(\?|#|$)/i.test(img.currentSrc || img.src) || getComputedStyle(img).imageRendering !== 'auto';

/* 要多大：屏幕上实际画多大（算上 transform 的缩放：首页一手牌缩到 0.34，按布局尺寸缩还是会在合成时再缩三倍），留 1/4 余量给悬停微微放大；
   不超过布局尺寸。object-fit 是 cover 时取两边里大的那个比例 */
const HEADROOM = 1.25;
function target(img) {
  let w = img.clientWidth, h = img.clientHeight;
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!w || !h || !nw || !nh) return null;
  const box = img.getBoundingClientRect(), k = Math.min(1, Math.max(box.width / w, box.height / h) * HEADROOM);
  w *= k; h *= k;
  const dpr = window.devicePixelRatio || 1, fit = getComputedStyle(img).objectFit;
  const s = (fit === 'contain' || fit === 'scale-down' ? Math.min : Math.max)(w * dpr / nw, h * dpr / nh);
  return { s, w: Math.max(1, Math.round(nw * s)), h: Math.max(1, Math.round(nh * s)) };
}

export function shrinkImage(source, nw, nh, tw, th, doc = document) {
  let canvas = doc.createElement('canvas'), w = nw, h = nh;
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(source, 0, 0);
  while (w / 2 >= tw && h / 2 >= th) {
    const next = doc.createElement('canvas');
    next.width = Math.round(w / 2); next.height = Math.round(h / 2);
    const ctx = next.getContext('2d');
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(canvas, 0, 0, next.width, next.height);
    canvas = next; w = next.width; h = next.height;
  }
  const out = doc.createElement('canvas');
  out.width = tw; out.height = th;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(canvas, 0, 0, tw, th);
  return out;
}

/* 自己或上层正在动（翻牌、详情页封面飞过去）时量到的是半路的大小，等停下再量 */
function moving(img) {
  for (let el = img; el && el.nodeType === 1; el = el.parentElement) if (el.getAnimations().some(a => a.playState === 'running')) return true;
  return false;
}

async function smooth(img) {
  const src = img.currentSrc || img.src;
  if (!src || !img.isConnected || skip(img)) return;
  if (moving(img)) { setTimeout(() => enqueue(img), 400); return; }
  const base = original.get(src) || src, t = target(img);
  if (!t) { sizes?.observe(img); return; }
  sizes?.observe(img);
  if (original.has(src)) { if (t.w > img.naturalWidth * 1.05) img.src = base; return; }
  if (t.s * SHRINK > 1) return;
  const id = key(base, t.w, t.h);
  let job = made.get(id);
  if (!job) {
    job = (async () => {
      await img.decode().catch(() => {});
      const canvas = shrinkImage(img, img.naturalWidth, img.naturalHeight, t.w, t.h, img.ownerDocument);
      const blob = await new Promise(done => canvas.toBlob(done, /^data:image\/png/i.test(base) ? 'image/png' : 'image/jpeg', 0.92));
      if (!blob) return '';
      const url = URL.createObjectURL(blob);
      original.set(url, base);
      return url;
    })().catch(() => '');
    made.set(id, job);
  }
  const url = await job;
  if (url && (img.currentSrc || img.src) === src) img.src = url;
}

function pump() {
  if (running) return;
  running = true;
  const step = async () => {
    const img = queue.shift();
    if (!img) { running = false; return; }
    await smooth(img);
    setTimeout(step, 0);
  };
  setTimeout(step, 0);
}
const enqueue = img => { if (!queue.includes(img)) queue.push(img); pump(); };

/* 装一次：之后页面里任何 <img> 加载完都会经过这里 */
export function smoothImages(doc = document) {
  if (doc.__megulitSmooth) return doc.__megulitSmooth;
  sizes = new ResizeObserver(list => { for (const e of list) if (e.target.complete && e.target.naturalWidth) enqueue(e.target); });
  const onLoad = event => { if (event.target instanceof HTMLImageElement) enqueue(event.target); };
  doc.addEventListener('load', onLoad, true);
  doc.querySelectorAll('img').forEach(img => { if (img.complete && img.naturalWidth) enqueue(img); });
  doc.__megulitSmooth = { originalOf: url => original.get(url) || url, stop() { doc.removeEventListener('load', onLoad, true); sizes.disconnect(); doc.__megulitSmooth = null; } };
  return doc.__megulitSmooth;
}

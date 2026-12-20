// SPDX-License-Identifier: GPL-3.0-or-later
/* Size from layout so the mid-point of a flip never becomes the permanent resolution.
   Keep the source on the element only. Discarding a search page releases its images. */
function target(img) {
  const w = img.clientWidth, h = img.clientHeight;
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!w || !h || !nw || !nh) return null;
  const dpr = window.devicePixelRatio || 1, fit = getComputedStyle(img).objectFit;
  const s = (fit === 'contain' || fit === 'scale-down' ? Math.min : Math.max)(w * dpr / nw, h * dpr / nh);
  return { s, w: Math.max(1, Math.round(nw * s)), h: Math.max(1, Math.round(nh * s)) };
}

export function shrinkImage(source, nw, nh, tw, th, doc = document) {
  let canvas = source, w = nw, h = nh;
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

const originals = new WeakMap(), loaders = new WeakMap();
export function originalCoverSource(img) {
  const src = img.getAttribute('src'), old = originals.get(img);
  return old && old.small === src ? old.full : src;
}

// A detached Image can finish loading before a search result mounts it.
export function observeCover(img) {
  loaders.get(img.ownerDocument)?.(img);
}

export function smoothImages(doc = document) {
  if (loaders.has(doc)) return;
  const pending = new Set();
  let scheduled = false;
  function process(img) {
    if (!img.isConnected || !img.complete || !img.naturalWidth) return;
    const src = img.getAttribute('src');
    // The full tagged URL is also the per-image reveal key in nsfw.js.
    if (!src || src.endsWith('#r18') || (img.currentSrc && img.currentSrc !== src)) return;
    const old = originals.get(img);
    const t = target(img);
    if (!t) return;
    if (old && old.small === src) {
      if (t.s > 1.05) { originals.delete(img); img.src = old.full; }
      return;
    }
    originals.delete(img);
    if (t.s > .5 || t.w * t.h > 512000 || img.naturalWidth * img.naturalHeight > 16000000) return;
    if (!/^data:image\/(?:jpeg|png);base64,/i.test(src) || img.srcset || img.hasAttribute('data-sharp')) return;
    if (getComputedStyle(img).imageRendering !== 'auto') return;
    const canvas = shrinkImage(img, img.naturalWidth, img.naturalHeight, t.w, t.h, doc);
    const small = canvas.toDataURL('image/png');
    if (small.length < 30) return;
    originals.set(img, { full:src, small });
    img.src = small;
  }
  function next() {
    const img = pending.values().next().value;
    pending.delete(img);
    try { process(img); } catch { /* Leave the original when canvas conversion fails. */ }
    scheduled = false;
    schedule();
  }
  function schedule() {
    if (scheduled || !pending.size) return;
    scheduled = true;
    if (window.requestIdleCallback) window.requestIdleCallback(next, { timeout: 120 });
    else setTimeout(next, 16);
  }
  const sizes = new ResizeObserver(list => {
    for (const {target} of list) pending.add(target);
    schedule();
  });
  function loaded(img) {
    if (!img.matches?.('img') || !img.closest('.lm-side,.lm-cover,.hc-cover,.hc-thumb,.tv-face,.dh-sticky-work,.hd-cap-img,.lo-thumb,.lm-spine,.dh-cover')) return;
    if (img.closest('picture,[data-sharp]')) return;
    sizes.observe(img);
    pending.add(img);
    schedule();
  }
  loaders.set(doc, loaded);
  doc.addEventListener('load', e => loaded(e.target), true);
  doc.querySelectorAll('img').forEach(loaded);
}
